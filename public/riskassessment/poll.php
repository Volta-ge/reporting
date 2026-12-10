<?php

declare(strict_types=1);

namespace Volta\Funnel;

// reporting.volta.ge/riskassessment/poll.php?have=<build> -- the page's automatic refresh (2026-12-09: the user asked for
// the data to refresh itself about every minute, not on a button). The open page calls this every 20 seconds while its
// tab is visible. Answers JSON:
//   {"id": "<newer build>"}  -> the page reloads onto it (keeping its filters) and marks new applications NEW
//   {"same": true}           -> nothing newer yet
//   {"building": true}       -> another request is building right now
//   {"error": "..."}
// When the newest build is older than RiskAssessmentLive::FRESH seconds and nobody else is building, THIS request starts
// a build (~60 s) right after answering {"building": true}. One build at a time however many pages are open (a lock), and nothing runs while no
// page is open and visible.

ini_set('memory_limit', '1536M');
set_time_limit(240);
ignore_user_abort(true);   // a build started here finishes even if the page goes away meanwhile

require __DIR__ . '/../../src/Database.php';
require __DIR__ . '/../../src/RiskAssessmentSource.php';
require __DIR__ . '/../../src/RiskAssessmentReport.php';
require __DIR__ . '/../../src/RiskAssessmentLive.php';
require __DIR__ . '/../../src/BasicAuth.php';

$configPath = __DIR__ . '/../../config.php';
$config = is_file($configPath) ? require $configPath : [];
requireOwnAuth($config, 'basic_auth_riskassessment', 'Volta Risk Assessment');   // its own login, see config.example.php

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

$have = (string) ($_GET['have'] ?? '');
$out = static function (array $a): void {
    echo json_encode($a, JSON_UNESCAPED_UNICODE);
    exit;
};

// ?cron=1: the server's own once-a-minute request (2026-12-10, the user: refresh every minute whether or not anyone has the
// page open) -- only builds when the newest build is stale, answers like a page's poll; see config.example.php
$cron = isset($_GET['cron']);

// ?diag=1 (2026-12-10): what the server says about the builds -- for finding out why the page stops refreshing
if (isset($_GET['diag'])) {
    $n = RiskAssessmentLive::newest();
    echo json_encode(['newest_build' => $n === null ? null : ['id' => $n[0], 'seconds_ago' => $n[1]],
        'progress' => RiskAssessmentLive::progress(), 'failure' => RiskAssessmentLive::lastFailure(), 'lock' => RiskAssessmentLive::lockState(),
        'disk' => RiskAssessmentLive::diskState(),
        'php' => ['sapi' => PHP_SAPI, 'version' => PHP_VERSION, 'memory_limit' => ini_get('memory_limit'),
            'max_execution_time' => ini_get('max_execution_time'), 'fastcgi_finish_request' => function_exists('fastcgi_finish_request')],
        'now' => date('c')], JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT);
    exit;
}

$n = RiskAssessmentLive::newest();
if (!$cron && $n !== null && $n[0] !== $have && RiskAssessmentLive::age($have) > $n[1]) {
    $out(['id' => $n[0]]);
}
if ($n !== null && $n[1] < RiskAssessmentLive::FRESH) {
    $out(['same' => true]);
}
// Build AFTER answering (2026-12-10): with the Customer 360 parts a build takes ~60 s, which is nginx's default
// fastcgi_read_timeout -- a request that waited for its build was cut off with a 504 and the page showed "refresh
// failed". Now the page gets {"building": true} at once and finds the new build on one of its next polls. A failed
// build leaves its message in error.txt; polls report it (the page shows "refresh failed") until a build succeeds.
$errFile = RiskAssessmentLive::base() . '/error.txt';
$err = RiskAssessmentLive::lastFailure();
// a full /tmp leaves no trace at all (no file can be written, not even error.txt) -- say so here (2026-12-10)
$free = RiskAssessmentLive::freeMb();
if ($free !== null && $free < RiskAssessmentLive::MIN_FREE_MB) {
    RiskAssessmentLive::cleanup();
    $free = RiskAssessmentLive::freeMb();
    if ($free !== null && $free < RiskAssessmentLive::MIN_FREE_MB) {
        $out(['error' => RiskAssessmentLive::diskFullText($free)]);
    }
}
$body = json_encode($err !== '' ? ['error' => $err] : ['building' => true], JSON_UNESCAPED_UNICODE);
header('Content-Length: ' . strlen($body));
header('Connection: close');
echo $body;
if (function_exists('fastcgi_finish_request')) {
    fastcgi_finish_request();
} else {
    while (ob_get_level() > 0) {
        ob_end_flush();
    }
    flush();
}
try {
    if (RiskAssessmentLive::build($config, null, false) !== null) {
        @unlink($errFile);
    }
} catch (\Throwable $e) {
    @file_put_contents($errFile, RiskAssessmentLive::why($e));
}
exit;
