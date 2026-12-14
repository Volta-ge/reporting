<?php

declare(strict_types=1);

namespace Volta\Funnel;

// reporting.volta.ge/funnel-data.php -- the current numbers of For Sales > Full Sales Funnel (NewDbReport::fullFunnel()) as the
// script window.FUNNEL_LIVE = {...}; for_sales.php's page loads it the first time the tab opens (build_funnel.js,
// FUNNEL_DATA_SRC). Case data only, no customer data; same login as the page, and only to this site's own pages.

require __DIR__ . '/../src/Database.php';
require __DIR__ . '/../src/NewDbReport.php';
require __DIR__ . '/../src/BasicAuth.php';

$configPath = __DIR__ . '/../config.php';
$config = is_file($configPath) ? require $configPath : [];
requireBasicAuth($config);

header('Content-Type: application/javascript; charset=utf-8');
header('Cache-Control: private, no-store');
header('Cross-Origin-Resource-Policy: same-origin');
header('X-Content-Type-Options: nosniff');
if (!in_array($_SERVER['HTTP_SEC_FETCH_SITE'] ?? 'same-origin', ['same-origin', 'none'], true)) {
    http_response_code(403);
    exit("/* not available */\n");
}
try {
    set_time_limit(120);
    ini_set('memory_limit', '512M');
    $report = new NewDbReport(Database::connect($config['voltastoredb']), __DIR__ . '/../volta-analytics-new-db', __DIR__ . '/../src/product_mapping.json');
    $js = 'window.FUNNEL_LIVE=' . json_encode($report->fullFunnel(), JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_INVALID_UTF8_SUBSTITUTE | JSON_THROW_ON_ERROR) . ";\n";
} catch (\Throwable $e) {
    error_log('funnel-data: ' . $e->getMessage());
    http_response_code(500);   // the tab then keeps the committed numbers and says so
    exit("/* failed, see the server log */\n");
}
if (str_contains((string) ($_SERVER['HTTP_ACCEPT_ENCODING'] ?? ''), 'gzip') && function_exists('gzencode')) {
    @ini_set('zlib.output_compression', '0');
    header('Content-Encoding: gzip');
    header('Vary: Accept-Encoding');
    $js = gzencode($js, 6);
}
header('Content-Length: ' . strlen($js));
echo $js;
