@echo off
echo ============================================
echo  ChatApp — PHP + Ratchet WebSocket
echo  HTTP : http://localhost:3250
echo  WS   : ws://localhost:3251
echo ============================================
echo.
echo Setup pertama kali:
echo   1. composer install
echo   2. mysql -u root -p ^< schema.sql
echo   3. php seed_marko.php
echo   4. Edit config.php: DB_USER, DB_PASS, SECRET_KEY
echo.

:: Jalankan WS server di window terpisah
start "ChatApp WS" cmd /k "php ws/server.php"

:: Tunggu 1 detik biar WS siap
timeout /t 1 /nobreak >nul

:: Buka browser
start "" http://localhost:3250

:: Jalankan HTTP server di window ini
php -S localhost:3250 router.php
pause
