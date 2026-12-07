# ChatApp

WhatsApp-clone: Chat, Status, Reels, Saluran — PHP + MySQL, port 3250.

## Setup (5 menit)

### 1. Syarat
- PHP 8.1+ (cek: `php -v`)
- MySQL 8+ / MariaDB 10.6+

### 2. Import database
```bash
mysql -u root -p < schema.sql
```

### 3. Edit config
Buka `config.php`, ubah:
```php
define('DB_USER', 'root');   // MySQL user kamu
define('DB_PASS', '');       // MySQL password kamu
define('SECRET_KEY', 'isi_32_char_random'); // php -r "echo bin2hex(random_bytes(16));"
```

### 4. Jalankan
**Windows:**
```
start.bat
```

**Linux / Mac:**
```bash
chmod +x start.sh && ./start.sh
```

**Manual:**
```bash
php -S localhost:3250 router.php
```

### 5. Buka browser
```
http://localhost:3250
```

Demo akun: `kindmops` / `alice` / `bob`  
Password semua: belum di-set, daftar baru lewat UI.

## Fitur
- 💬 **Chat** — private & grup, reply, hapus, gambar/video, unread badge
- ⭕ **Status** — 24 jam, teks + warna, foto, video, viewer count
- 🎬 **Reels** — upload video, like, komentar, scroll snap
- 📡 **Saluran** — buat, subscribe, posting konten
- ⚙️ **Settings** — ubah nama, bio, foto profil
- 🔍 **Search** — cari kontak, mulai chat baru

## Struktur file
```
chatapp/
├── index.html      ← SPA entry
├── style.css       ← UI dark theme (WA-inspired)
├── app.js          ← Frontend logic
├── config.php      ← DB config
├── router.php      ← PHP built-in server router
├── schema.sql      ← MySQL schema + demo data
├── api/
│   ├── index.php   ← Router
│   ├── auth.php    ← Login / register / logout
│   ├── users.php   ← Profile, search, contacts
│   ├── chats.php   ← Conversations
│   ├── messages.php← Send / fetch / delete
│   ├── status.php  ← Stories
│   ├── reels.php   ← Short videos
│   ├── channels.php← Broadcast channels
│   └── upload.php  ← File upload handler
└── uploads/        ← Media storage (auto-created)
    ├── avatars/
    ├── reels/
    ├── status/
    └── media/
```

## Real-time
App polling setiap 3 detik.  
WebSocket opsional (port 3251) — bisa tambah Ratchet nanti.
