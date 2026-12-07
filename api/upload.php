<?php
// api/upload.php — file upload handler
$user = require_auth();

if ($method !== 'POST') json_out(['error' => 'Method not allowed'], 405);

$type = $id ?? 'media'; // avatar | reels | status | media

$allowed = [
    'avatar' => ['image/jpeg','image/png','image/webp'],
    'reels'  => ['video/mp4','video/webm','video/quicktime'],
    'status' => ['image/jpeg','image/png','image/webp','video/mp4'],
    'media'  => ['image/jpeg','image/png','image/webp','video/mp4','application/pdf'],
];

if (!isset($_FILES['file'])) json_out(['error' => 'No file'], 400);

$file     = $_FILES['file'];
$mime     = mime_content_type($file['tmp_name']);
$allowed_mimes = $allowed[$type] ?? $allowed['media'];

if (!in_array($mime, $allowed_mimes)) json_out(['error' => 'File type not allowed'], 415);
if ($file['size'] > MAX_FILE_SIZE)    json_out(['error' => 'File too large'], 413);

$dir = UPLOAD_DIR . $type . '/';
if (!is_dir($dir)) mkdir($dir, 0755, true);

$ext      = pathinfo($file['name'], PATHINFO_EXTENSION);
$filename = bin2hex(random_bytes(16)) . '.' . strtolower($ext);
$dest     = $dir . $filename;

if (!move_uploaded_file($file['tmp_name'], $dest))
    json_out(['error' => 'Upload failed'], 500);

$url = UPLOAD_URL . $type . '/' . $filename;

// update avatar if that type
if ($type === 'avatar') {
    db()->prepare('UPDATE users SET avatar = ? WHERE id = ?')->execute([$url, $user['id']]);
}

json_out(['url' => $url, 'path' => $url]);
