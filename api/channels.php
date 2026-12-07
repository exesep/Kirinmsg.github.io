<?php
// api/channels.php — broadcast channels
$user = require_auth();

// GET /channels — discover + subscribed
if ($method === 'GET' && !$id) {
    $stmt = db()->prepare("
        SELECT c.*, u.display_name AS owner_name, u.avatar AS owner_avatar,
               (SELECT COUNT(*) FROM channel_subscribers cs WHERE cs.channel_id = c.id) AS sub_count,
               (SELECT COUNT(*) FROM channel_subscribers cs WHERE cs.channel_id = c.id AND cs.user_id = ?) AS is_subscribed
        FROM channels c JOIN users u ON u.id = c.owner_id
        ORDER BY sub_count DESC, c.created_at DESC LIMIT 50
    ");
    $stmt->execute([$user['id']]);
    json_out($stmt->fetchAll());
}

// GET /channels/:id — channel detail
if ($method === 'GET' && $id && !$sub) {
    $stmt = db()->prepare("
        SELECT c.*, u.display_name AS owner_name, u.avatar AS owner_avatar,
               (SELECT COUNT(*) FROM channel_subscribers cs WHERE cs.channel_id = c.id) AS sub_count,
               (SELECT COUNT(*) FROM channel_subscribers cs WHERE cs.channel_id = c.id AND cs.user_id = ?) AS is_subscribed
        FROM channels c JOIN users u ON u.id = c.owner_id WHERE c.id = ?
    ");
    $stmt->execute([$user['id'], $id]);
    $ch = $stmt->fetch();
    if (!$ch) json_out(['error' => 'Not found'], 404);
    json_out($ch);
}

// GET /channels/:id/posts
if ($method === 'GET' && $id && $sub === 'posts') {
    $offset = (int)($_GET['offset'] ?? 0);
    $stmt = db()->prepare(
        'SELECT * FROM channel_posts WHERE channel_id = ?
         ORDER BY created_at DESC LIMIT 20 OFFSET ?'
    );
    $stmt->execute([$id, $offset]);
    json_out($stmt->fetchAll());
}

// POST /channels — create channel
if ($method === 'POST' && !$id) {
    $body = json_in();
    if (empty($body['name'])) json_out(['error' => 'Missing name'], 400);
    $stmt = db()->prepare(
        'INSERT INTO channels (name, description, owner_id, is_public) VALUES (?,?,?,?)'
    );
    $stmt->execute([$body['name'], $body['description'] ?? '', $user['id'], $body['is_public'] ?? 1]);
    $cid = db()->lastInsertId();
    // auto-subscribe creator
    db()->prepare('INSERT IGNORE INTO channel_subscribers (channel_id, user_id) VALUES (?,?)')->execute([$cid, $user['id']]);
    json_out(['id' => $cid], 201);
}

// POST /channels/:id/subscribe — toggle
if ($method === 'POST' && $id && $sub === 'subscribe') {
    $stmt = db()->prepare('SELECT id FROM channel_subscribers WHERE channel_id=? AND user_id=?');
    $stmt->execute([$id, $user['id']]);
    if ($stmt->fetch()) {
        db()->prepare('DELETE FROM channel_subscribers WHERE channel_id=? AND user_id=?')->execute([$id, $user['id']]);
        json_out(['subscribed' => false]);
    } else {
        db()->prepare('INSERT IGNORE INTO channel_subscribers (channel_id, user_id) VALUES (?,?)')->execute([$id, $user['id']]);
        json_out(['subscribed' => true]);
    }
}

// POST /channels/:id/posts — publish post
if ($method === 'POST' && $id && $sub === 'posts') {
    $stmt = db()->prepare('SELECT owner_id FROM channels WHERE id = ?');
    $stmt->execute([$id]);
    $ch = $stmt->fetch();
    if (!$ch || $ch['owner_id'] !== $user['id']) json_out(['error' => 'Forbidden'], 403);

    $body = json_in();
    $stmt = db()->prepare(
        'INSERT INTO channel_posts (channel_id, content, file_path, type) VALUES (?,?,?,?)'
    );
    $stmt->execute([$id, $body['content'] ?? null, $body['file_path'] ?? null, $body['type'] ?? 'text']);
    json_out(['id' => db()->lastInsertId()], 201);
}

json_out(['error' => 'Not found'], 404);
