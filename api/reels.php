<?php
// api/reels.php — TikTok/IG-style reels
$user = require_auth();

// GET /reels — feed (all public reels)
if ($method === 'GET' && !$id) {
    $offset = (int)($_GET['offset'] ?? 0);
    $stmt = db()->prepare("
        SELECT r.*, u.display_name, u.avatar,
               (SELECT COUNT(*) FROM reel_likes rl WHERE rl.reel_id = r.id) AS like_count,
               (SELECT COUNT(*) FROM reel_comments rc WHERE rc.reel_id = r.id) AS comment_count,
               (SELECT COUNT(*) FROM reel_likes rl WHERE rl.reel_id = r.id AND rl.user_id = ?) AS liked_by_me
        FROM reels r JOIN users u ON u.id = r.user_id
        ORDER BY r.created_at DESC LIMIT 20 OFFSET ?
    ");
    $stmt->execute([$user['id'], $offset]);
    json_out($stmt->fetchAll());
}

// GET /reels/:id — single reel
if ($method === 'GET' && $id && $sub !== 'comments') {
    db()->prepare('UPDATE reels SET views = views + 1 WHERE id = ?')->execute([$id]);
    $stmt = db()->prepare("
        SELECT r.*, u.display_name, u.avatar,
               (SELECT COUNT(*) FROM reel_likes rl WHERE rl.reel_id = r.id) AS like_count,
               (SELECT COUNT(*) FROM reel_comments rc WHERE rc.reel_id = r.id) AS comment_count,
               (SELECT COUNT(*) FROM reel_likes rl WHERE rl.reel_id = r.id AND rl.user_id = ?) AS liked_by_me
        FROM reels r JOIN users u ON u.id = r.user_id WHERE r.id = ?
    ");
    $stmt->execute([$user['id'], $id]);
    $reel = $stmt->fetch();
    if (!$reel) json_out(['error' => 'Not found'], 404);
    json_out($reel);
}

// GET /reels/:id/comments
if ($method === 'GET' && $id && $sub === 'comments') {
    $stmt = db()->prepare(
        'SELECT rc.*, u.display_name, u.avatar
         FROM reel_comments rc JOIN users u ON u.id = rc.user_id
         WHERE rc.reel_id = ? ORDER BY rc.created_at DESC LIMIT 50'
    );
    $stmt->execute([$id]);
    json_out($stmt->fetchAll());
}

// POST /reels — upload reel
if ($method === 'POST' && !$id) {
    $body = json_in();
    if (empty($body['file_path'])) json_out(['error' => 'Missing file_path'], 400);
    $stmt = db()->prepare(
        'INSERT INTO reels (user_id, file_path, thumbnail, caption) VALUES (?,?,?,?)'
    );
    $stmt->execute([$user['id'], $body['file_path'], $body['thumbnail'] ?? null, $body['caption'] ?? null]);
    json_out(['id' => db()->lastInsertId()], 201);
}

// POST /reels/:id/like — toggle like
if ($method === 'POST' && $id && $sub === 'like') {
    $stmt = db()->prepare('SELECT id FROM reel_likes WHERE reel_id=? AND user_id=?');
    $stmt->execute([$id, $user['id']]);
    if ($stmt->fetch()) {
        db()->prepare('DELETE FROM reel_likes WHERE reel_id=? AND user_id=?')->execute([$id, $user['id']]);
        json_out(['liked' => false]);
    } else {
        db()->prepare('INSERT INTO reel_likes (reel_id, user_id) VALUES (?,?)')->execute([$id, $user['id']]);
        json_out(['liked' => true]);
    }
}

// POST /reels/:id/comments — add comment
if ($method === 'POST' && $id && $sub === 'comments') {
    $body = json_in();
    if (empty($body['content'])) json_out(['error' => 'Empty comment'], 400);
    $stmt = db()->prepare('INSERT INTO reel_comments (reel_id, user_id, content) VALUES (?,?,?)');
    $stmt->execute([$id, $user['id'], $body['content']]);
    json_out(['id' => db()->lastInsertId()], 201);
}

// DELETE /reels/:id
if ($method === 'DELETE' && $id) {
    $stmt = db()->prepare('SELECT user_id FROM reels WHERE id = ?');
    $stmt->execute([$id]);
    $r = $stmt->fetch();
    if (!$r || $r['user_id'] !== $user['id']) json_out(['error' => 'Forbidden'], 403);
    db()->prepare('DELETE FROM reels WHERE id = ?')->execute([$id]);
    json_out(['ok' => true]);
}

json_out(['error' => 'Not found'], 404);
