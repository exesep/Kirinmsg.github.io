<?php
// api/auth.php — login, register, logout
$body = json_in();

// POST /auth/check-phone — cek apakah nomor sudah terdaftar
if ($method === 'POST' && $id === 'check-phone') {
    $body  = json_in();
    $phone = $body['phone'] ?? '';
    if (!$phone) json_out(['exists' => false]);

    $stmt = db()->prepare('SELECT id, display_name FROM users WHERE phone = ?');
    $stmt->execute([$phone]);
    $user = $stmt->fetch();
    if ($user) {
        json_out(['exists' => true, 'name' => $user['display_name']]);
    } else {
        json_out(['exists' => false]);
    }
}

if ($method === 'POST' && $id === 'register') {
    $required = ['username', 'phone', 'display_name', 'password'];
    foreach ($required as $f) {
        if (empty($body[$f])) json_out(['error' => "Missing: $f"], 400);
    }
    $hash = password_hash($body['password'], PASSWORD_BCRYPT, ['cost' => 12]);
    try {
        $stmt = db()->prepare(
            'INSERT INTO users (username, phone, display_name, bio, password_hash)
             VALUES (?,?,?,?,?)'
        );
        $stmt->execute([
            $body['username'], $body['phone'],
            $body['display_name'], $body['bio'] ?? '',
            $hash
        ]);
        $uid = db()->lastInsertId();
        $token = _create_session($uid);
        json_out(['token' => $token, 'user_id' => $uid]);
    } catch (PDOException $e) {
        $dup = str_contains($e->getMessage(), 'Duplicate');
        json_out(['error' => $dup ? 'Username or phone taken' : 'DB error'], 409);
    }
}

if ($method === 'POST' && $id === 'login') {
    if (empty($body['username']) || empty($body['password']))
        json_out(['error' => 'Missing credentials'], 400);

    $stmt = db()->prepare('SELECT * FROM users WHERE username = ? OR phone = ?');
    $stmt->execute([$body['username'], $body['username']]);
    $user = $stmt->fetch();

    if (!$user || !password_verify($body['password'], $user['password_hash']))
        json_out(['error' => 'Invalid credentials'], 401);

    db()->prepare('UPDATE users SET is_online = 1 WHERE id = ?')->execute([$user['id']]);
    $token = _create_session($user['id']);
    unset($user['password_hash']);
    json_out(['token' => $token, 'user' => $user]);
}

if ($method === 'POST' && $id === 'logout') {
    $user = require_auth();
    $token = $_COOKIE['session'] ?? ($_SERVER['HTTP_X_SESSION'] ?? '');
    db()->prepare('DELETE FROM sessions WHERE id = ?')->execute([$token]);
    db()->prepare('UPDATE users SET is_online = 0, last_seen = NOW() WHERE id = ?')->execute([$user['id']]);
    json_out(['ok' => true]);
}

if ($method === 'GET' && $id === 'me') {
    $user = require_auth();
    unset($user['password_hash']);
    json_out($user);
}

json_out(['error' => 'Not found'], 404);

function _create_session(int $uid): string {
    $token   = bin2hex(random_bytes(32));
    $expires = date('Y-m-d H:i:s', time() + SESSION_LIFETIME);
    db()->prepare('INSERT INTO sessions (id, user_id, expires_at) VALUES (?,?,?)')->execute([$token, $uid, $expires]);
    return $token;
}
