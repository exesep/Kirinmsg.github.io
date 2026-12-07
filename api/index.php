<?php
// api/index.php — REST router
require_once __DIR__ . '/../config.php';

$path   = trim(parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH), '/');
$parts  = explode('/', $path);
// strip leading "api" segment if present
if ($parts[0] === 'api') array_shift($parts);

$resource = $parts[0] ?? '';
$id       = $parts[1] ?? null;
$sub      = $parts[2] ?? null;
$method   = $_SERVER['REQUEST_METHOD'];

match($resource) {
    'auth'     => require __DIR__ . '/auth.php',
    'users'    => require __DIR__ . '/users.php',
    'chats'    => require __DIR__ . '/chats.php',
    'messages' => require __DIR__ . '/messages.php',
    'status'   => require __DIR__ . '/status.php',
    'reels'    => require __DIR__ . '/reels.php',
    'channels' => require __DIR__ . '/channels.php',
    'upload'   => require __DIR__ . '/upload.php',
    default    => json_out(['error' => 'Not found'], 404),
};
