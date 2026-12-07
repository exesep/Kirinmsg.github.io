#!/bin/bash
echo "============================================"
echo " ChatApp — PHP + Ratchet WebSocket"
echo " HTTP : http://localhost:3250"
echo " WS   : ws://localhost:3251"
echo "============================================"
echo ""
echo "Setup pertama kali:"
echo "  composer install"
echo "  mysql -u root -p < schema.sql"
echo "  php seed_marko.php"
echo "  edit config.php: DB_USER, DB_PASS, SECRET_KEY"
echo ""

# WS server di background
php ws/server.php &
WS_PID=$!
echo "[OK] WS server PID=$WS_PID"

# Trap Ctrl+C untuk kill keduanya
trap "kill $WS_PID 2>/dev/null; exit" SIGINT SIGTERM

# HTTP server
php -S localhost:3250 router.php
