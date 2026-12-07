<?php
// ws/ChatServer.php — KirimMsg Ratchet WebSocket handler
// Language: PHP | Namespace: ChatApp
// Handles: message broadcast, typing indicator, read receipts, presence

namespace ChatApp;

use Ratchet\MessageComponentInterface;
use Ratchet\ConnectionInterface;
use PDO;

class ChatServer implements MessageComponentInterface
{
    /** @var \SplObjectStorage<ConnectionInterface, null> */
    private \SplObjectStorage $clients;

    /** @var array<int, array{user_id:int, display_name:string, conversations:int[]}> */
    private array $meta = [];

    /** @var array<int, int[]> user_id => [conn_id, ...] */
    private array $userConns = [];

    /** @var array<int, array<int, bool>> conv_id => {user_id: true} */
    private array $convUsers = [];

    private PDO $db;

    public function __construct()
    {
        $this->clients = new \SplObjectStorage();
        $this->db      = $this->makeDb();
        echo "[WS] ChatServer ready\n";
    }

    // ── Ratchet interface ────────────────────────────────────────────────────

    public function onOpen(ConnectionInterface $conn): void
    {
        $this->clients->attach($conn);
        $oid = spl_object_id($conn);

        // auth via ?session=TOKEN in query string
        parse_str($conn->httpRequest->getUri()->getQuery(), $params);
        $user = $this->resolveSession($params['session'] ?? '');

        if (!$user) {
            $conn->send(json_encode(['type' => 'error', 'message' => 'Unauthorized']));
            $conn->close();
            return;
        }

        $uid = (int)$user['id'];
        $convs = $this->getUserConversations($uid);

        $this->meta[$oid] = [
            'user_id'       => $uid,
            'display_name'  => $user['display_name'],
            'conversations' => $convs,
        ];

        $this->userConns[$uid][] = $oid;

        foreach ($convs as $cid) {
            $this->convUsers[$cid][$uid] = true;
        }

        // mark online
        $this->db->prepare('UPDATE users SET is_online=1 WHERE id=?')->execute([$uid]);

        $conn->send(json_encode([
            'type'          => 'connected',
            'user_id'       => $uid,
            'conversations' => $convs,
        ]));

        $this->broadcastPresence($uid, true);
        echo "[WS] + uid={$uid} oid={$oid}\n";
    }

    public function onMessage(ConnectionInterface $from, $raw): void
    {
        $msg = json_decode($raw, true);
        if (!$msg || !isset($msg['type'])) return;

        $oid  = spl_object_id($from);
        $meta = $this->meta[$oid] ?? null;
        if (!$meta) return;

        $uid = $meta['user_id'];

        match($msg['type']) {
            'message' => $this->handleMessage($msg, $uid),
            'typing'  => $this->handleTyping($msg, $uid),
            'read'    => $this->handleRead($msg, $uid),
            'ping'    => $from->send(json_encode(['type' => 'pong'])),
            default   => null,
        };
    }

    public function onClose(ConnectionInterface $conn): void
    {
        $oid  = spl_object_id($conn);
        $meta = $this->meta[$oid] ?? null;

        if ($meta) {
            $uid = $meta['user_id'];

            $this->userConns[$uid] = array_values(array_filter(
                $this->userConns[$uid] ?? [],
                fn($id) => $id !== $oid
            ));

            if (empty($this->userConns[$uid])) {
                unset($this->userConns[$uid]);
                $this->db->prepare(
                    'UPDATE users SET is_online=0, last_seen=NOW() WHERE id=?'
                )->execute([$uid]);

                foreach ($meta['conversations'] as $cid) {
                    unset($this->convUsers[$cid][$uid]);
                }

                $this->broadcastPresence($uid, false);
            }

            unset($this->meta[$oid]);
        }

        $this->clients->detach($conn);
        echo "[WS] - oid={$oid}\n";
    }

    public function onError(ConnectionInterface $conn, \Exception $e): void
    {
        echo "[WS] Error: " . $e->getMessage() . "\n";
        $conn->close();
    }

    // ── Handlers ─────────────────────────────────────────────────────────────

    private function handleMessage(array $msg, int $uid): void
    {
        $cid          = (int)($msg['conversation_id'] ?? 0);
        $content      = trim($msg['content'] ?? '');
        $type         = $msg['msg_type'] ?? 'text';
        $file         = $msg['file_path'] ?? null;
        $replyTo      = !empty($msg['reply_to']) ? (int)$msg['reply_to'] : null;
        $isEncrypted  = !empty($msg['is_encrypted']) ? 1 : 0;

        if (!$cid || (!$content && !$file)) return;
        if (!$this->isMember($uid, $cid)) return;

        $stmt = $this->db->prepare(
            'INSERT INTO messages
             (conversation_id, sender_id, type, content, file_path, reply_to, is_encrypted)
             VALUES (?,?,?,?,?,?,?)'
        );
        $stmt->execute([$cid, $uid, $type, $content ?: null, $file, $replyTo, $isEncrypted]);
        $mid = (int)$this->db->lastInsertId();

        $stmt = $this->db->prepare("
            SELECT m.*, u.display_name AS sender_name, u.avatar AS sender_avatar,
                   r.content AS reply_content, ru.display_name AS reply_sender
            FROM messages m
            JOIN users u ON u.id = m.sender_id
            LEFT JOIN messages r ON r.id = m.reply_to
            LEFT JOIN users ru ON ru.id = r.sender_id
            WHERE m.id = ?
        ");
        $stmt->execute([$mid]);
        $row = $stmt->fetch(PDO::FETCH_ASSOC);

        $packet = json_encode([
            'type'            => 'message',
            'conversation_id' => $cid,
            'data'            => $row,
        ]);

        foreach ($this->getConvMembers($cid) as $memberId) {
            $this->sendToUser($memberId, $packet);
        }

        // auto-read for sender
        $this->db->prepare('INSERT IGNORE INTO message_reads (message_id, user_id) VALUES (?,?)')
                 ->execute([$mid, $uid]);
    }

    private function handleTyping(array $msg, int $uid): void
    {
        $cid = (int)($msg['conversation_id'] ?? 0);
        if (!$cid || !$this->isMember($uid, $cid)) return;

        $packet = json_encode([
            'type'            => 'typing',
            'conversation_id' => $cid,
            'user_id'         => $uid,
        ]);

        foreach ($this->getConvMembers($cid) as $mid) {
            if ($mid !== $uid) $this->sendToUser($mid, $packet);
        }
    }

    private function handleRead(array $msg, int $uid): void
    {
        $cid = (int)($msg['conversation_id'] ?? 0);
        if (!$cid) return;

        $this->db->prepare("
            INSERT IGNORE INTO message_reads (message_id, user_id)
            SELECT id, ? FROM messages
            WHERE conversation_id = ? AND sender_id != ?
        ")->execute([$uid, $cid, $uid]);

        $packet = json_encode([
            'type'            => 'read',
            'conversation_id' => $cid,
            'user_id'         => $uid,
        ]);

        foreach ($this->getConvMembers($cid) as $mid) {
            if ($mid !== $uid) $this->sendToUser($mid, $packet);
        }
    }

    // ── Presence ──────────────────────────────────────────────────────────────

    private function broadcastPresence(int $uid, bool $online): void
    {
        $packet = json_encode([
            'type'      => 'presence',
            'user_id'   => $uid,
            'is_online' => $online,
        ]);

        $seen  = [];
        foreach ($this->getUserConversations($uid) as $cid) {
            foreach ($this->getConvMembers($cid) as $mid) {
                if ($mid !== $uid && !isset($seen[$mid])) {
                    $this->sendToUser($mid, $packet);
                    $seen[$mid] = true;
                }
            }
        }
    }

    // ── Helpers ───────────────────────────────────────────────────────────────

    private function sendToUser(int $uid, string $packet): void
    {
        foreach ($this->userConns[$uid] ?? [] as $oid) {
            foreach ($this->clients as $conn) {
                if (spl_object_id($conn) === $oid) {
                    try { $conn->send($packet); } catch (\Throwable) {}
                    break;
                }
            }
        }
    }

    private function isMember(int $uid, int $cid): bool
    {
        $stmt = $this->db->prepare(
            'SELECT 1 FROM conversation_members WHERE conversation_id=? AND user_id=?'
        );
        $stmt->execute([$cid, $uid]);
        return (bool)$stmt->fetch();
    }

    private function getConvMembers(int $cid): array
    {
        $stmt = $this->db->prepare(
            'SELECT user_id FROM conversation_members WHERE conversation_id=?'
        );
        $stmt->execute([$cid]);
        return array_column($stmt->fetchAll(PDO::FETCH_ASSOC), 'user_id');
    }

    private function getUserConversations(int $uid): array
    {
        $stmt = $this->db->prepare(
            'SELECT conversation_id FROM conversation_members WHERE user_id=?'
        );
        $stmt->execute([$uid]);
        return array_column($stmt->fetchAll(PDO::FETCH_ASSOC), 'conversation_id');
    }

    private function resolveSession(string $token): ?array
    {
        if (!$token) return null;
        $stmt = $this->db->prepare(
            'SELECT u.* FROM sessions s JOIN users u ON s.user_id = u.id
             WHERE s.id = ? AND s.expires_at > NOW()'
        );
        $stmt->execute([$token]);
        return $stmt->fetch(PDO::FETCH_ASSOC) ?: null;
    }

    private function makeDb(): PDO
    {
        $dsn = sprintf(
            'mysql:host=%s;port=%d;dbname=%s;charset=%s',
            DB_HOST, DB_PORT, DB_NAME, DB_CHARSET
        );
        return new PDO($dsn, DB_USER, DB_PASS, [
            PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES   => false,
        ]);
    }
}
