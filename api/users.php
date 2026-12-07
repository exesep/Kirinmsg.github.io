<?php
// api/users.php — user search, profile, contacts
$user = require_auth();

// GET /users/search?q=...
if ($method === 'GET' && $id === 'search') {
    $q = '%' . ($_GET['q'] ?? '') . '%';
    $stmt = db()->prepare(
        'SELECT id, username, display_name, avatar, bio, is_online
         FROM users WHERE (display_name LIKE ? OR username LIKE ? OR phone LIKE ?)
         AND id != ? LIMIT 20'
    );
    $stmt->execute([$q, $q, $q, $user['id']]);
    json_out($stmt->fetchAll());
}

// GET /users/:id
if ($method === 'GET' && $id) {
    $stmt = db()->prepare(
        'SELECT id, username, display_name, avatar, bio, is_online, last_seen, public_key FROM users WHERE id = ?'
    );
    $stmt->execute([$id]);
    $u = $stmt->fetch();
    if (!$u) json_out(['error' => 'Not found'], 404);
    json_out($u);
}

// GET /users — list contacts
if ($method === 'GET') {
    $stmt = db()->prepare(
        'SELECT u.id, u.username, u.display_name, u.avatar, u.bio, u.is_online, u.last_seen, c.nickname
         FROM contacts c JOIN users u ON c.contact_id = u.id
         WHERE c.user_id = ? ORDER BY u.display_name'
    );
    $stmt->execute([$user['id']]);
    json_out($stmt->fetchAll());
}

// PUT /users/me — update profile
if ($method === 'PUT' && $id === 'me') {
    $body = json_in();
    $fields = [];
    $vals   = [];
    foreach (['display_name','bio','public_key'] as $f) {
        if (isset($body[$f])) { $fields[] = "$f = ?"; $vals[] = $body[$f]; }
    }
    if (empty($fields)) json_out(['error' => 'Nothing to update'], 400);
    $vals[] = $user['id'];
    db()->prepare('UPDATE users SET ' . implode(',', $fields) . ' WHERE id = ?')->execute($vals);
    json_out(['ok' => true]);
}

// POST /users/contacts — add contact
if ($method === 'POST' && $id === 'contacts') {
    $body = json_in();
    if (empty($body['contact_id'])) json_out(['error' => 'Missing contact_id'], 400);
    try {
        db()->prepare('INSERT INTO contacts (user_id, contact_id) VALUES (?,?)')->execute([$user['id'], $body['contact_id']]);
        json_out(['ok' => true]);
    } catch (PDOException $e) {
        json_out(['error' => 'Already added'], 409);
    }
}

json_out(['error' => 'Not found'], 404);
