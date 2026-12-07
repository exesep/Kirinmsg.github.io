<?php
// ws/server.php — KirimMsg WebSocket Server (Ratchet)
// Language: PHP | Runtime: ReactPHP + Ratchet | Port: 3251
// Run from project root: php ws/server.php

// Load from project root
require_once __DIR__ . '/../config.php';
require_once __DIR__ . '/../vendor/autoload.php';

use Ratchet\Server\IoServer;
use Ratchet\Http\HttpServer;
use Ratchet\WebSocket\WsServer;
use ChatApp\ChatServer;

$port = defined('WS_PORT') ? WS_PORT : 3251;

echo "============================================\n";
echo " KirimMsg WebSocket Server\n";
echo " ws://localhost:{$port}\n";
echo " E2E encrypted messaging\n";
echo "============================================\n";

$server = IoServer::factory(
    new HttpServer(
        new WsServer(
            new ChatServer()
        )
    ),
    $port,
    '0.0.0.0'
);

echo "[WS] Listening on port {$port}...\n";
$server->run();
