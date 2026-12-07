<?php
// api/status.php — WA-style status/stories
$user = require_auth();

// GET /status — all active statuses from contacts
if ($method === 'GET' && !$id) {
    $stmt = db()->prepare("
        SELECT s.*, u.display_name, u.avatar,
               (SELECT COUNT(*) FROM status_views sv WHERE sv.status_id = s.id) AS view_count,
               (SELECT COUNT(*) FROM status_views sv WHERE sv.status_id = s.id AND sv.viewer_id = ?) AS viewed_by_me
        FROM status_updates s
        JOIN users u ON u.id = s.user_id
        WHERE s.expires_at > NOW()
        AND (s.user_id = ? OR s.user_id IN (
            SELECT contact_id FROM contacts WHERE user_id = ?
        ))
        ORDER BY s.user_id = ? DESC, s.created_at DESC
    ");
    $stmt->execute([$user['id'], $user['id'], $user['id'], $user['id']]);
    $rows = $stmt->fetchAll();

    // group by user
    $grouped = [];
    foreach ($rows as $row) {
        $uid = $row['user_id'];
        if (!isset($grouped[$uid])) {
            $grouped[$uid] = [
                'user_id'      => $uid,
                'display_name' => $row['display_name'],
                'avatar'       => $row['avatar'],
                'is_mine'      => $uid === $user['id'],
                'statuses'     => [],
            ];
        }
        $grouped[$uid]['statuses'][] = $row;
    }
    json_out(array_values($grouped));
}

// GET /status/views/:id — who viewed a status (owner only)
if ($method === 'GET' && $id === 'views' && $sub) {
    $stmt = db()->prepare('SELECT user_id FROM status_updates WHERE id = ?');
    $stmt->execute([$sub]);
    $s = $stmt->fetch();
    if (!$s || $s['user_id'] !== $user['id']) json_out(['error' => 'Forbidden'], 403);

    $stmt = db()->prepare(
        'SELECT u.id, u.display_name, u.avatar, sv.viewed_at
         FROM status_views sv JOIN users u ON u.id = sv.viewer_id
         WHERE sv.status_id = ? ORDER BY sv.viewed_at DESC'
    );
    $stmt->execute([$sub]);
    json_out($stmt->fetchAll());
}

// POST /status — create
if ($method === 'POST' && !$id) {
    $body    = json_in();
    $type    = $body['type'] ?? 'text';
    $content = $body['content'] ?? null;
    $file    = $body['file_path'] ?? null;
    $bg      = $body['bg_color'] ?? '#128C7E';
    $expires = date('Y-m-d H:i:s', time() + 86400); // 24h

    if (!$content && !$file) json_out(['error' => 'Empty status'], 400);

    $stmt = db()->prepare(
        'INSERT INTO status_updates (user_id, type, content, file_path, bg_color, expires_at)
         VALUES (?,?,?,?,?,?)'
    );
    $stmt->execute([$user['id'], $type, $content, $file, $bg, $expires]);
    json_out(['id' => db()->lastInsertId()], 201);
}

// POST /status/view/:id — mark viewed
if ($method === 'POST' && $id === 'view' && $sub) {
    try {
        db()->prepare('INSERT IGNORE INTO status_views (status_id, viewer_id) VALUES (?,?)')->execute([$sub, $user['id']]);
    } catch (PDOException) {}
    json_out(['ok' => true]);
}

// DELETE /status/:id
if ($method === 'DELETE' && $id) {
    $stmt = db()->prepare('SELECT user_id FROM status_updates WHERE id = ?');
    $stmt->execute([$id]);
    $s = $stmt->fetch();
    if (!$s || $s['user_id'] !== $user['id']) json_out(['error' => 'Forbidden'], 403);
    db()->prepare('DELETE FROM status_updates WHERE id = ?')->execute([$id]);
    json_out(['ok' => true]);
}

json_out(['error' => 'Not found'], 404);
