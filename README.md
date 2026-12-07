# KirimMsg 💬

Aplikasi pesan terenkripsi end-to-end. PHP + MySQL + Ratchet WebSocket.

![PHP](https://img.shields.io/badge/PHP-8.1+-777BB4?logo=php) ![MySQL](https://img.shields.io/badge/MySQL-8.0+-4479A1?logo=mysql) ![WebSocket](https://img.shields.io/badge/WebSocket-Ratchet-00a884)

## Fitur
- 💬 Chat privat & grup — reply, hapus, gambar/video
- ⭕ Status 24 jam — teks, foto, video
- 🎬 Reels — scroll snap, like, komentar
- 📡 Saluran — broadcast, subscribe
- 🔒 **End-to-End Encryption** — ECDH P-256 + AES-GCM-256
- ⚡ Real-time — Ratchet WebSocket (port 3251)
- 🎨 Liquid glass bottom nav, animasi smooth

## Instalasi

### 1. Clone
```bash
git clone https://github.com/USERNAME/kirinmsg.git
cd kirinmsg
```

### 2. Install dependensi
```bash
composer install
```

### 3. Konfigurasi
```bash
cp config.example.php config.php
# Edit config.php: DB_USER, DB_PASS, SECRET_KEY
```

### 4. Database
```bash
mysql -u root -p < schema.sql
php seed_marko.php
```

### 5. Jalankan

**Windows:**
```
start.bat
```

**Linux / Mac:**
```bash
chmod +x start.sh && ./start.sh
```

**Manual (2 terminal):**
```bash
# Terminal 1 — HTTP
php -S localhost:3250 router.php

# Terminal 2 — WebSocket
php ws/server.php
```

### 6. Buka
```
http://localhost:3250
```

## Akun demo
Jalankan `php seed_marko.php` lalu login dengan:

| Username | Password |
|----------|----------|
| marko | 0123456 |
| kindmops | kindmops |
| alice | alice123 |
| bob | bob123 |

## Struktur
```
kirinmsg/
├── index.html          ← SPA entry
├── style.css           ← Dark UI + liquid glass
├── app.js              ← Frontend logic
├── crypto.js           ← E2E encryption (Web Crypto API)
├── config.php          ← DB config (tidak di-push)
├── config.example.php  ← Template config
├── router.php          ← PHP built-in server router
├── schema.sql          ← MySQL schema
├── seed_marko.php      ← Seed akun demo
├── composer.json       ← Ratchet dependency
├── api/                ← REST endpoints
│   ├── auth.php
│   ├── users.php
│   ├── chats.php
│   ├── messages.php
│   ├── status.php
│   ├── reels.php
│   ├── channels.php
│   └── upload.php
├── ws/                 ← WebSocket server
│   ├── server.php      ← Entry point
│   ├── ChatServer.php  ← Ratchet handler
│   └── README.md
└── uploads/            ← Media (tidak di-push)
```

## E2E Encryption
- Key exchange: **ECDH P-256** per device
- Session key: **HKDF-SHA256 → AES-GCM-256**
- IV: 96-bit random per pesan
- Private key: tersimpan di **IndexedDB device**, tidak pernah dikirim ke server
- Public key: upload ke server saat login, diambil saat buka chat

## Lisensi
MIT
