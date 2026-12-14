<?php

declare(strict_types=1);

namespace Volta\Funnel;

// reporting.volta.ge/funnel-comments.php -- the staff comments behind the Full Sales Funnel's lists (2026-12-14, the user:
// the Comments column on the live site too), as the script window.FUNNEL_COM = {...}; the page loads it the first time a
// list opens (build_funnel.js, FUNNEL_COM_SRC set by index.php and for_sales.php). Free text with customers' phones and names in it: same
// login as the page, never served when no login is configured, and only to this site's own pages -- a browser sends the
// saved login with a <script src> on any other website too.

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
$auth = $config['basic_auth'] ?? null;
if (!$auth || empty($auth['username']) || empty($auth['password']) || !in_array($_SERVER['HTTP_SEC_FETCH_SITE'] ?? 'same-origin', ['same-origin', 'none'], true)) {
    http_response_code(403);
    exit("/* not available */\n");
}
try {
    ini_set('memory_limit', '512M');
    $report = new NewDbReport(Database::connect($config['voltastoredb']), __DIR__ . '/../volta-analytics-new-db', __DIR__ . '/../src/product_mapping.json');
    $js = 'window.FUNNEL_COM=' . json_encode($report->funnelComments(), JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_INVALID_UTF8_SUBSTITUTE | JSON_THROW_ON_ERROR) . ";\n";
} catch (\Throwable $e) {
    error_log('funnel-comments: ' . $e->getMessage());
    http_response_code(500);   // the list then says "Comments did not load"
    exit("/* failed, see the server log */\n");
}
if (str_contains((string) ($_SERVER['HTTP_ACCEPT_ENCODING'] ?? ''), 'gzip') && function_exists('gzencode')) {
    @ini_set('zlib.output_compression', '0');
    header('Content-Encoding: gzip');
    header('Vary: Accept-Encoding');
    $js = gzencode($js, 6);   // ~4 MB -> under 1 MB
}
header('Content-Length: ' . strlen($js));
echo $js;
