<?php
// api/chats.php — conversations list, create, details
$user = require_auth();

// GET /chats — list all conversations for current user
if ($method === 'GET' && !$id) {
    $stmt = db()->prepare("
        SELECT
            c.id, c.type, c.name, c.avatar,
            m.content AS last_message,
            m.type AS last_message_type,
            m.created_at AS last_message_time,
            u2.display_name AS other_name,
            u2.avatar AS other_avatar,
            u2.is_online AS other_online,
            u2.id AS other_id,
            (SELECT COUNT(*) FROM messages mx
             WHERE mx.conversation_id = c.id AND mx.sender_id != ?
             AND mx.id NOT IN (SELECT message_id FROM message_reads WHERE user_id = ?)) AS unread
        FROM conversations c
        JOIN conversation_members cm ON cm.conversation_id = c.id AND cm.user_id = ?
        LEFT JOIN (
            SELECT conversation_id, MAX(id) AS max_id FROM messages GROUP BY conversation_id
        ) lm ON lm.conversation_id = c.id
        LEFT JOIN messages m ON m.id = lm.max_id
        LEFT JOIN conversation_members cm2 ON cm2.conversation_id = c.id AND cm2.user_id != ?
        LEFT JOIN users u2 ON u2.id = cm2.user_id AND c.type = 'private'
        ORDER BY m.created_at DESC
    ");
    $stmt->execute([$user['id'], $user['id'], $user['id'], $user['id']]);
    json_out($stmt->fetchAll());
}

// POST /chats — create or get private chat
if ($method === 'POST' && !$id) {
    $body = json_in();

    if (!empty($body['user_id'])) {
        // private chat
        $other = (int)$body['user_id'];
        // check existing
        $stmt = db()->prepare("
            SELECT c.id FROM conversations c
            JOIN conversation_members cm1 ON cm1.conversation_id = c.id AND cm1.user_id = ?
            JOIN conversation_members cm2 ON cm2.conversation_id = c.id AND cm2.user_id = ?
            WHERE c.type = 'private' LIMIT 1
        ");
        $stmt->execute([$user['id'], $other]);
        $existing = $stmt->fetch();
        if ($existing) json_out(['id' => $existing['id']]);

        db()->beginTransaction();
        db()->prepare('INSERT INTO conversations (type, created_by) VALUES (?,?)')->execute(['private', $user['id']]);
        $cid = db()->lastInsertId();
        db()->prepare('INSERT INTO conversation_members (conversation_id, user_id, role) VALUES (?,?,?),(?,?,?)')->execute([
            $cid, $user['id'], 'admin',
            $cid, $other, 'member',
        ]);
        db()->commit();
        json_out(['id' => $cid]);
    }

    if (!empty($body['name'])) {
        // group chat
        $members = $body['members'] ?? [];
        db()->beginTransaction();
        db()->prepare('INSERT INTO conversations (type, name, created_by) VALUES (?,?,?)')->execute(['group', $body['name'], $user['id']]);
        $cid = db()->lastInsertId();
        $all = array_unique(array_merge([$user['id']], array_map('intval', $members)));
        $placeholders = implode(',', array_fill(0, count($all), '(?,?,?)'));
        $vals = [];
        foreach ($all as $uid) {
            $vals[] = $cid;
            $vals[] = $uid;
            $vals[] = ($uid === $user['id']) ? 'admin' : 'member';
        }
        db()->prepare("INSERT INTO conversation_members (conversation_id, user_id, role) VALUES $placeholders")->execute($vals);
        db()->commit();
        json_out(['id' => $cid]);
    }

    json_out(['error' => 'Missing user_id or name'], 400);
}

// GET /chats/:id — conversation detail + members
if ($method === 'GET' && $id) {
    $stmt = db()->prepare("
        SELECT c.*, u.display_name AS owner_name
        FROM conversations c
        JOIN users u ON u.id = c.created_by
        JOIN conversation_members cm ON cm.conversation_id = c.id AND cm.user_id = ?
        WHERE c.id = ?
    ");
    $stmt->execute([$user['id'], $id]);
    $conv = $stmt->fetch();
    if (!$conv) json_out(['error' => 'Not found'], 404);

    $stmt = db()->prepare(
        'SELECT u.id, u.display_name, u.avatar, u.is_online, cm.role
         FROM conversation_members cm JOIN users u ON u.id = cm.user_id
         WHERE cm.conversation_id = ?'
    );
    $stmt->execute([$id]);
    $conv['members'] = $stmt->fetchAll();
    json_out($conv);
}

json_out(['error' => 'Not found'], 404);
