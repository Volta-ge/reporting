<?php

declare(strict_types=1);

namespace Volta\Funnel;

// reporting.volta.ge/argus/seen.php -- ARGUS's shared NEW marks (2026-12-10, the user: when one person opens a new
// application, its NEW goes away for everyone). One small JSON file next to the builds:
//   {"base": <case id>, "seen": {"<case id>": <unix time it was first opened>, ...}}
// base = the highest case id when the list was started (applications above it can be NEW); it is set once, by the
// first page that finds none (POST ?base=<id>). POST ?open=<id> records an opened application. GET returns the list.
// Kept in /tmp like the builds: a server restart starts a new list (nothing is NEW until new applications arrive).
// Entries older than 4 days are dropped (NEW only covers the last 3 days).

require __DIR__ . '/../../src/BasicAuth.php';
require __DIR__ . '/../../src/RiskAssessmentLive.php';

$configPath = __DIR__ . '/../../config.php';
$config = is_file($configPath) ? require $configPath : [];
requireOwnAuth($config, 'basic_auth_riskassessment', 'Volta ARGUS');   // its own login, see config.example.php

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

$post = ($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'POST';
$base = RiskAssessmentLive::base();
if (!is_dir($base)) {
    @mkdir($base, 0700, true);
}
$h = @fopen($base . '/seen.json', 'c+');
if ($h === false) {
    http_response_code(500);
    exit(json_encode(['error' => 'cannot open the list']));
}
flock($h, $post ? LOCK_EX : LOCK_SH);
$d = json_decode((string) stream_get_contents($h), true);
if (!is_array($d)) {
    $d = [];
}
$d = ['base' => (int) ($d['base'] ?? 0), 'seen' => is_array($d['seen'] ?? null) ? $d['seen'] : []];

if ($post) {
    $now = time();
    $b = (int) ($_GET['base'] ?? 0);
    if ($d['base'] === 0 && $b > 0) {
        $d['base'] = $b;
    }
    $id = (int) ($_GET['open'] ?? 0);
    if ($id > 0 && $d['base'] > 0 && $id > $d['base'] && !isset($d['seen'][(string) $id])) {
        $d['seen'][(string) $id] = $now;
    }
    $d['seen'] = array_filter($d['seen'], static fn ($t) => (int) $t > $now - 4 * 86400);
    if (count($d['seen']) > 20000) {
        $d['seen'] = array_slice($d['seen'], -20000, null, true);
    }
    ftruncate($h, 0);
    rewind($h);
    fwrite($h, json_encode(['base' => $d['base'], 'seen' => (object) $d['seen']]));
    fflush($h);
}
flock($h, LOCK_UN);
fclose($h);
echo json_encode(['base' => $d['base'], 'seen' => (object) $d['seen'], 'now' => time()]);
