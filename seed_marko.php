<?php
// seed_marko.php — jalankan sekali: php seed_marko.php
// Tambah akun Marko (pw: 0123456) + update demo accounts
require_once __DIR__ . '/config.php';

$accounts = [
    ['marko',   '+628999000001', 'Marko',  '',            '0123456'],
    ['kindmops','+628123456789', 'kindmops','builder',    'kindmops'],
    ['alice',   '+628111111111', 'Alice',  'hey there!',  'alice123'],
    ['bob',     '+628222222222', 'Bob',    'available',   'bob123'],
];

foreach ($accounts as [$username, $phone, $name, $bio, $pw]) {
    $hash = password_hash($pw, PASSWORD_BCRYPT, ['cost' => 12]);

    // upsert: insert or update hash
    $stmt = db()->prepare(
        'INSERT INTO users (username, phone, display_name, bio, password_hash)
         VALUES (?,?,?,?,?)
         ON DUPLICATE KEY UPDATE
           display_name = VALUES(display_name),
           bio          = VALUES(bio),
           password_hash= VALUES(password_hash)'
    );
    $stmt->execute([$username, $phone, $name, $bio, $hash]);
    echo "✓ $username ($pw)\n";
}

echo "\nSelesai. Sekarang bisa login:\n";
echo "  marko    / 0123456\n";
echo "  kindmops / kindmops\n";
echo "  alice    / alice123\n";
echo "  bob      / bob123\n";
