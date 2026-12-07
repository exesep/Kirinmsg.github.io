<?php
// router.php — untuk PHP built-in server
// Jalankan: php -S localhost:3250 router.php

$uri = parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH);

// Static files
if ($uri !== '/' && file_exists(__DIR__ . $uri) && !is_dir(__DIR__ . $uri)) {
    return false; // serve as-is
}

// API routes
if (str_starts_with($uri, '/api')) {
    require __DIR__ . '/api/index.php';
    return;
}

// SPA fallback
readfile(__DIR__ . '/index.html');
