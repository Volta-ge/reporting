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
// When the newest build is older than RiskAssessmentLive::FRESH seconds and nobody else is building, THIS request builds
// (~45 s) and answers with it. One build at a time however many pages are open (a lock), and nothing runs while no
// page is open and visible.

ini_set('memory_limit', '1536M');
set_time_limit(240);
ignore_user_abort(true);   // a build started here finishes even if the page goes away meanwhile

require __DIR__ . '/../../src/Database.php';
require __DIR__ . '/../../src/Customer360Report.php';
require __DIR__ . '/../../src/RiskAssessmentReport.php';
require __DIR__ . '/../../src/RiskAssessmentLive.php';
require __DIR__ . '/../../src/BasicAuth.php';

$configPath = __DIR__ . '/../../config.php';
$config = is_file($configPath) ? require $configPath : [];
requireBasicAuth($config);

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

$have = (string) ($_GET['have'] ?? '');
$out = static function (array $a): void {
    echo json_encode($a, JSON_UNESCAPED_UNICODE);
    exit;
};

$n = RiskAssessmentLive::newest();
if ($n !== null && $n[0] !== $have && RiskAssessmentLive::age($have) > $n[1]) {
    $out(['id' => $n[0]]);
}
if ($n !== null && $n[1] < RiskAssessmentLive::FRESH) {
    $out(['same' => true]);
}
try {
    $id = RiskAssessmentLive::build($config, null, false);
} catch (\Throwable $e) {
    $out(['error' => RiskAssessmentLive::why($e)]);
}
if ($id === null) {
    $out(['building' => true]);
}
$out($id === $have ? ['same' => true] : ['id' => $id]);
