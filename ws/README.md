# ws/ — KirimMsg WebSocket Server

Ratchet-based real-time server. Jalan terpisah dari HTTP server.

## File

| File | Fungsi |
|------|--------|
| `server.php` | Entry point — jalankan ini |
| `ChatServer.php` | Handler utama (Ratchet `MessageComponentInterface`) |

## Cara jalankan

```bash
# dari root folder kirinmsg/
php ws/server.php
```

## Event yang di-handle

| Dari client | Arah | Keterangan |
|-------------|------|-----------|
| `message` | client → server → semua member conv | Kirim pesan, persist ke DB |
| `typing` | client → member lain | Indikator mengetik |
| `read` | client → pengirim | Tanda pesan dibaca (blue tick) |
| `ping` | client → server | Keepalive |
| `pong` | server → client | Respons ping |
| `connected` | server → client | Ack setelah handshake |
| `presence` | server → kontak | Online/offline status |

## Dependensi

```
composer install
```

Butuh: `cboden/ratchet ^0.4`, `react/event-loop ^1.4`

## Port

Default: **3251** (set di `config.php` → `WS_PORT`)
