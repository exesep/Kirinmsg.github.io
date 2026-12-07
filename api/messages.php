<?php
// api/messages.php — send, fetch, delete, read receipt
$user = require_auth();

// GET /messages/:conversation_id?before=&limit=
if ($method === 'GET' && $id) {
    // verify membership
    $stmt = db()->prepare('SELECT id FROM conversation_members WHERE conversation_id=? AND user_id=?');
    $stmt->execute([$id, $user['id']]);
    if (!$stmt->fetch()) json_out(['error' => 'Forbidden'], 403);

    $limit  = min((int)($_GET['limit'] ?? 50), 100);
    $before = $_GET['before'] ?? null;

    if ($before) {
        $stmt = db()->prepare("
            SELECT m.*, u.display_name AS sender_name, u.avatar AS sender_avatar,
                   r.content AS reply_content, ru.display_name AS reply_sender
            FROM messages m
            JOIN users u ON u.id = m.sender_id
            LEFT JOIN messages r ON r.id = m.reply_to
            LEFT JOIN users ru ON ru.id = r.sender_id
            WHERE m.conversation_id = ? AND m.id < ? AND m.is_deleted = 0
            ORDER BY m.id DESC LIMIT ?
        ");
        $stmt->execute([$id, $before, $limit]);
    } else {
        $stmt = db()->prepare("
            SELECT m.*, u.display_name AS sender_name, u.avatar AS sender_avatar,
                   r.content AS reply_content, ru.display_name AS reply_sender
            FROM messages m
            JOIN users u ON u.id = m.sender_id
            LEFT JOIN messages r ON r.id = m.reply_to
            LEFT JOIN users ru ON ru.id = r.sender_id
            WHERE m.conversation_id = ? AND m.is_deleted = 0
            ORDER BY m.id DESC LIMIT ?
        ");
        $stmt->execute([$id, $limit]);
    }

    $msgs = array_reverse($stmt->fetchAll());

    // mark as read
    if (!empty($msgs)) {
        $ids = array_column($msgs, 'id');
        $ph  = implode(',', array_fill(0, count($ids), '(?,?)'));
        $vals = [];
        foreach ($ids as $mid) { $vals[] = $mid; $vals[] = $user['id']; }
        db()->prepare("INSERT IGNORE INTO message_reads (message_id, user_id) VALUES $ph")->execute($vals);
    }

    json_out($msgs);
}

// POST /messages — send message
if ($method === 'POST') {
    $body = json_in();
    $cid  = (int)($body['conversation_id'] ?? 0);
    if (!$cid) json_out(['error' => 'Missing conversation_id'], 400);

    $stmt = db()->prepare('SELECT id FROM conversation_members WHERE conversation_id=? AND user_id=?');
    $stmt->execute([$cid, $user['id']]);
    if (!$stmt->fetch()) json_out(['error' => 'Forbidden'], 403);

    $type        = $body['type'] ?? 'text';
    $content     = $body['content'] ?? null;
    $file        = $body['file_path'] ?? null;
    $reply_to    = !empty($body['reply_to']) ? (int)$body['reply_to'] : null;
    $is_encrypted= !empty($body['is_encrypted']) ? 1 : 0;

    if (!$content && !$file) json_out(['error' => 'Empty message'], 400);

    $stmt = db()->prepare(
        'INSERT INTO messages (conversation_id, sender_id, type, content, file_path, reply_to, is_encrypted)
         VALUES (?,?,?,?,?,?,?)'
    );
    $stmt->execute([$cid, $user['id'], $type, $content, $file, $reply_to, $is_encrypted]);
    $mid = db()->lastInsertId();

    $stmt = db()->prepare("
        SELECT m.*, u.display_name AS sender_name, u.avatar AS sender_avatar
        FROM messages m JOIN users u ON u.id = m.sender_id WHERE m.id = ?
    ");
    $stmt->execute([$mid]);
    json_out($stmt->fetch(), 201);
}

// DELETE /messages/:id — soft delete
if ($method === 'DELETE' && $id) {
    $stmt = db()->prepare('SELECT * FROM messages WHERE id = ?');
    $stmt->execute([$id]);
    $msg = $stmt->fetch();
    if (!$msg || $msg['sender_id'] !== $user['id']) json_out(['error' => 'Forbidden'], 403);
    db()->prepare('UPDATE messages SET is_deleted = 1 WHERE id = ?')->execute([$id]);
    json_out(['ok' => true]);
}

json_out(['error' => 'Not found'], 404);
