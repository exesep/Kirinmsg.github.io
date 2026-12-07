<?php
// ws_server.php — Ratchet WebSocket server
// Language: PHP | Runtime: ReactPHP + Ratchet | Port: WS_PORT (3251)
// Run: php ws_server.php

require_once __DIR__ . '/config.php';
require_once __DIR__ . '/vendor/autoload.php';

use Ratchet\Server\IoServer;
use Ratchet\Http\HttpServer;
use Ratchet\WebSocket\WsServer;
use ChatApp\ChatServer;

echo "============================================\n";
echo " ChatApp WebSocket Server\n";
echo " ws://localhost:" . WS_PORT . "\n";
echo "============================================\n";

$server = IoServer::factory(
    new HttpServer(
        new WsServer(
            new ChatServer()
        )
    ),
    WS_PORT,
    '0.0.0.0'
);

echo "[WS] Listening...\n";
$server->run();
