<?php

declare(strict_types=1);

namespace Volta\Funnel;

// reporting.volta.ge/riskassessment/data.php?b=<build> -- serves the window.CLU_DATA script that index.php wrote for its
// build. Same password as the page: this file IS the customer data.

require __DIR__ . '/../../src/BasicAuth.php';

$configPath = __DIR__ . '/../../config.php';
$config = is_file($configPath) ? require $configPath : [];
requireBasicAuth($config);

$b = (string) ($_GET['b'] ?? '');
if (!preg_match('/^[a-f0-9]{16}$/', $b)) {
    http_response_code(400);
    exit('bad request');
}
$file = sys_get_temp_dir() . '/volta-risk/' . $b . '/data.js';
header('Content-Type: application/javascript; charset=utf-8');
if (!is_file($file)) {
    http_response_code(404);
    exit("/* build expired -- reload the page */\n");
}
header('Cache-Control: private, max-age=7200');
header('Content-Length: ' . (string) filesize($file));
readfile($file);
