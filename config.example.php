<?php
// config.example.php — salin ke config.php lalu isi
// JANGAN push config.php ke GitHub (sudah di .gitignore)

define('DB_HOST', 'localhost');
define('DB_PORT', 3306);
define('DB_NAME', 'kirinmsg');       // nama database
define('DB_USER', 'root');           // MySQL user
define('DB_PASS', '');               // MySQL password
define('DB_CHARSET', 'utf8mb4');

define('APP_PORT', 3250);
define('WS_PORT',  3251);
define('UPLOAD_DIR', __DIR__ . '/uploads/');
define('UPLOAD_URL', '/uploads/');
define('MAX_FILE_SIZE', 50 * 1024 * 1024); // 50MB
define('SESSION_LIFETIME', 86400 * 30);     // 30 hari

// Generate: php -r "echo bin2hex(random_bytes(16));"
define('SECRET_KEY', 'GANTI_DENGAN_32_KARAKTER_RANDOM');

// ── jangan ubah di bawah ini ──

function db(): PDO {
    static $pdo = null;
    if ($pdo === null) {
        $dsn = sprintf('mysql:host=%s;port=%d;dbname=%s;charset=%s', DB_HOST, DB_PORT, DB_NAME, DB_CHARSET);
        $pdo = new PDO($dsn, DB_USER, DB_PASS, [
            PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES   => false,
        ]);
    }
    return $pdo;
}

function auth(): ?array {
    $token = $_COOKIE['session'] ?? ($_SERVER['HTTP_X_SESSION'] ?? '');
    if (!$token) return null;
    $stmt = db()->prepare('SELECT u.* FROM sessions s JOIN users u ON s.user_id=u.id WHERE s.id=? AND s.expires_at>NOW()');
    $stmt->execute([$token]);
    return $stmt->fetch() ?: null;
}

function require_auth(): array {
    $user = auth();
    if (!$user) { http_response_code(401); echo json_encode(['error'=>'Unauthorized']); exit; }
    return $user;
}

function json_out(mixed $data, int $code = 200): void {
    http_response_code($code);
    header('Content-Type: application/json');
    echo json_encode($data);
    exit;
}

function json_in(): array {
    return json_decode(file_get_contents('php://input'), true) ?? [];
}

header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST, PUT, DELETE, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, X-Session');
if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') { http_response_code(204); exit; }
