<?php
// reporting.volta.ge/for_sales.php — "For Sales": application pipeline, live.
//
// Serves for-sales/for_sales.html with its data consts (APPS/COMMITTEE/COMMITTEE_BY_MANAGER/
// SALES_BY_MANAGER/GENERATED_AT) recomputed from VoltaStoreDB on EVERY request (src/ForSalesReport.php) —
// a plain browser refresh always shows the current moment's data, per the user's 2026-09-25 standing rule
// (see feedback_prefer_live_refresh_over_static_snapshots), not just a manual "?refresh=1". The per-day
// JSON file in data/ is kept only as a fallback the live query can fall back to if the DB is briefly
// unreachable — it is written every time but never trusted as "fresh enough" on its own. If config.php has
// no 'voltastoredb' block, the last committed static build is served instead (kept fresh daily by
// bin/for_sales_dump.php), with a note.
declare(strict_types=1);

namespace Volta\Funnel;

// Normally ~1-2s, but this now runs on EVERY visit (no more cache-serve, see above) — a modest safety
// margin against a slow moment on the DB connection, same reasoning as for_marketing.php/index.php.
set_time_limit(60);

require __DIR__ . '/../src/Database.php';
require __DIR__ . '/../src/ForSalesReport.php';
require __DIR__ . '/../src/BasicAuth.php';
require __DIR__ . '/../src/VoltaUi.php';

$page = __DIR__ . '/../for-sales/for_sales.html';
$html = @file_get_contents($page);
if ($html === false) {
    http_response_code(500);
    exit('For Sales build not found: for-sales/for_sales.html');
}
// Volta look (2026-12-08): light + Georgian by default (ქარ / EN), full width, navy / lime - src/VoltaUi.php
$html = VoltaUi::apply($html, 'pages/for_sales.ka.json');

$fallbackNote = null;
$configPath = __DIR__ . '/../config.php';
$config = is_file($configPath) ? require $configPath : [];
requireBasicAuth($config);

// Full Sales Funnel tab (also here since 2026-12-14, next to the dashboard's Daily Mail): the page opens with the numbers of the last committed
// build and loads the current ones from funnel-data.php when the tab opens; the staff comments in its lists only with a
// login configured (funnel-comments.php refuses without one).
if (isset($config['voltastoredb'])) {
    $com = !empty($config['basic_auth']['username']) && !empty($config['basic_auth']['password']);
    $html = "<script>var FUNNEL_DATA_SRC = 'funnel-data.php';" . ($com ? " var FUNNEL_COM_SRC = 'funnel-comments.php';" : '') . "</script>\n" . $html;
}

if (!isset($config['voltastoredb'])) {
    $fallbackNote = 'config.php has no voltastoredb block — showing the last committed build';
} else {
    $today = (new \DateTimeImmutable('today'))->format('Y-m-d');
    $cacheDir = __DIR__ . '/../data';
    $cacheFile = $cacheDir . '/for_sales_' . $today . '.json';
    // Always recompute live — the cache file below is written every time only as an emergency fallback
    // for the catch block (DB briefly unreachable), never read as if it were "fresh enough" to serve.
    $cached = null;
    try {
        $pdo = Database::connect($config['voltastoredb']);
        $cached = (new ForSalesReport($pdo))->build();
        if (!is_dir($cacheDir)) {
            @mkdir($cacheDir, 0775, true);
        }
        @file_put_contents($cacheFile, json_encode($cached, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES), LOCK_EX);
        foreach (glob($cacheDir . '/for_sales_*.json') ?: [] as $old) {
            if ($old !== $cacheFile) {
                @unlink($old);
            }
        }
    } catch (\Throwable $e) {
        $root = $e;
        while ($root->getPrevious() !== null) {
            $root = $root->getPrevious();
        }
        $why = $root === $e ? $e->getMessage() : ($e->getMessage() . ' Driver said: ' . $root->getMessage());
        $stale = is_file($cacheFile) ? json_decode((string) file_get_contents($cacheFile), true) : null;
        if (is_array($stale) && isset($stale['apps'], $stale['committee'], $stale['committeeByManager'], $stale['salesByManager'])) {
            $cached = $stale;
            $fallbackNote = 'live refresh failed (' . $why . ') — showing the last cached numbers from ' . ($stale['generatedAt'] ?? '?');
        } else {
            $cached = null;
            $fallbackNote = 'live refresh failed (' . $why . ') — showing the last committed build';
        }
    }

    if (is_array($cached) && isset($cached['apps'], $cached['committee'], $cached['committeeByManager'], $cached['salesByManager'])) {
        $html = ForSalesReport::applyToHtml($html, $cached);
    }
}

// the funnel's per-application rows make the page ~3 MB: send it compressed (~0.6 MB)
if (!ini_get('zlib.output_compression') && function_exists('ob_gzhandler')) {
    ob_start('ob_gzhandler');
}
header('Content-Type: text/html; charset=utf-8');
header('Cache-Control: no-cache, must-revalidate');
echo "<!doctype html>\n<html lang=\"ka\">\n<head>\n<meta charset=\"utf-8\">\n<meta name=\"viewport\" content=\"width=device-width,initial-scale=1\">\n</head>\n<body>\n";
if ($fallbackNote !== null) {
    echo '<div style="background:#fff2cc;color:#6b6b6b;font:12px -apple-system,sans-serif;padding:6px 20px;">For Sales: ' . htmlspecialchars($fallbackNote, ENT_QUOTES) . "</div>\n";
}
echo $html;
echo "\n</body>\n</html>\n";
