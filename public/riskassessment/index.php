<?php

declare(strict_types=1);

namespace Volta\Funnel;

// reporting.volta.ge/riskassessment/ -- "Risk Assessment" (რისკის შეფასება): every application of the last 3 months
// with a risk verdict, plus the clusters of people tied together by shared phones / contact persons / account / e-mail /
// browser / address (fraud rings). Computed live from VoltaStoreDB (src/RiskAssessmentReport.php), same page as the
// private claude.ai Artifact XXaxett4rxPqVQesSamV5V (template: riskassessment/riskassessment.html, a copy of
// Desktop\Volta_Waybills\clusters\clusters_template.html -- any UI change must hit both).
//
// Behind requireBasicAuth() like customer360/: it carries names, personal numbers and phones. The repo is public, so
// nothing in it holds data; each build is written to sys_get_temp_dir() under a random id and served by data.php,
// which checks the same password.
//
// Opens at once: the page goes out immediately on the newest finished build (an earlier visit's data) while a fresh
// build runs (~1 min); when it is done the page switches to it by itself (?b=<id>, which serves that build without
// rebuilding; the parameter is then dropped from the address bar so a later reload builds fresh again -- 2026-12-09:
// with ?b= left in the address, every F5 re-served the same old build). If a dialog is open or a search is typed, a bar
// offers the switch instead. With no earlier build on the server yet, a loading note shows until the first build is done.

ini_set('memory_limit', '1536M');
set_time_limit(240);

require __DIR__ . '/../../src/Database.php';
require __DIR__ . '/../../src/Customer360Report.php';
require __DIR__ . '/../../src/RiskAssessmentReport.php';
require __DIR__ . '/../../src/BasicAuth.php';

$configPath = __DIR__ . '/../../config.php';
$config = is_file($configPath) ? require $configPath : [];
requireBasicAuth($config);

$page = @file_get_contents(__DIR__ . '/../../riskassessment/riskassessment.html');
if ($page === false) {
    http_response_code(500);
    exit('Risk Assessment page not found: riskassessment/riskassessment.html');
}
$page = str_replace("\r\n", "\n", $page);
$marker = "<script>\nconst CLU = __DATA__;";
$at = strpos($page, $marker);
if ($at === false) {
    http_response_code(500);
    exit('Risk Assessment page has no data placeholder');
}
$head = substr($page, 0, $at);
$tail = "<script>\nconst CLU = window.CLU_DATA;" . substr($page, $at + strlen($marker));

$base = sys_get_temp_dir() . '/volta-risk';
$isBuild = static fn (string $id): bool => (bool) preg_match('/^[a-f0-9]{16}$/', $id) && is_file($base . '/' . $id . '/done');
$dataTag = static fn (string $id): string => '<script src="data.php?b=' . $id . '" charset="utf-8"></script>' . "\n";

// the bar at the bottom: "loading fresh data" -> "new data ready, switch" / error (KA/EN by the page's language)
$bar = <<<'HTML'
<div id="raLive" style="position:fixed;left:50%;bottom:14px;transform:translateX(-50%);z-index:50;background:#1a1a34;color:#fff;border-radius:10px;padding:9px 16px;font:500 14px/1.4 'Noto Sans Georgian','Noto Sans',sans-serif;box-shadow:0 4px 18px rgba(0,0,0,.25);display:flex;gap:12px;align-items:center;white-space:nowrap;max-width:calc(100vw - 24px)"></div>
<script>
window.__raState = function (st, arg) {
  var en = document.documentElement.lang === 'en', el = document.getElementById('raLive');
  if (!el) return;
  if (st === 'loading') el.textContent = en ? 'Loading fresh data from the database (about a minute)…' : 'ბაზიდან ახალი მონაცემები იტვირთება (დაახლოებით 1 წუთი)…';
  else if (st === 'first') el.textContent = en ? 'Building the data from the database for the first time (about a minute)…' : 'მონაცემები პირველად იწყობა ბაზიდან (დაახლოებით 1 წუთი)…';
  else if (st === 'ready') {
    var dlg = document.getElementById('dlg'), q1 = document.getElementById('aq'), q2 = document.getElementById('q');
    if ((!dlg || dlg.hidden) && !(q1 && q1.value) && !(q2 && q2.value)) { location.replace('?b=' + arg); return; }
    el.innerHTML = '';
    var s = document.createElement('span'); s.textContent = en ? 'Fresh data is ready.' : 'ახალი მონაცემები მზადაა.';
    var a = document.createElement('a'); a.href = '?b=' + arg; a.textContent = en ? 'Show it' : 'ჩვენება';
    a.style.cssText = 'background:#c2ff00;color:#1a1a34;border-radius:7px;padding:3px 12px;text-decoration:none;font-weight:700';
    el.appendChild(s); el.appendChild(a);
  } else if (st === 'error') { el.style.background = '#a33a2b'; el.textContent = (en ? 'Could not load fresh data: ' : 'ახალი მონაცემები ვერ ჩაიტვირთა: ') + arg; }
  else el.remove();
};
</script>
HTML;

header('Content-Type: text/html; charset=utf-8');
header('X-Accel-Buffering: no');
header('Cache-Control: no-store');

// drop ?b= from the address bar, so reloading the page always builds fresh data
$clean = "<script>if (location.search) history.replaceState(null, '', location.pathname);</script>\n";

// ?b=<id>: show that finished build as it is (the page's own switch to fresh data), no rebuild -- only while it is
// fresh (10 minutes); an older or unknown id falls through to the normal open-and-rebuild below
$want = (string) ($_GET['b'] ?? '');
if ($want !== '' && $isBuild($want) && (int) @filemtime($base . '/' . $want . '/done') > time() - 600) {
    echo $head, $dataTag($want), $tail, $clean;
    exit;
}

@ini_set('zlib.output_compression', '0');
@ini_set('output_buffering', '0');
while (ob_get_level() > 0) {
    ob_end_flush();
}
ob_implicit_flush(true);

// newest finished build (finished = its "done" marker exists, written after data.js)
$prev = null;
$prevAt = 0;
foreach (glob($base . '/*/done') ?: [] as $m) {
    $t = (int) @filemtime($m);
    $id = basename(dirname($m));
    if ($t > $prevAt && preg_match('/^[a-f0-9]{16}$/', $id)) {
        $prev = $id;
        $prevAt = $t;
    }
}

if ($prev !== null) {
    echo $head, $dataTag($prev), $tail, $bar, $clean, "<script>__raState('loading');</script>\n";
} else {
    // the page script needs the data, so it waits below the build; only the header and the bar show meanwhile
    echo $head, $bar, $clean, "<script>__raState('first');</script>\n";
}
echo str_repeat(' ', 4096), "\n";   // push past proxy / browser buffering so the page paints now
flush();

try {
    if (!isset($config['voltastoredb'])) {
        throw new \RuntimeException('config.php has no voltastoredb block');
    }
    $pdo = Database::connect($config['voltastoredb']);
    // a few bytes before every query, so a proxy never sees the connection silent for the whole minute and drops it
    $tick = static function (): void {
        echo "<!-- -->\n";
        flush();
    };
    $data = (new RiskAssessmentReport($pdo, $tick))->build();
    $id = bin2hex(random_bytes(8));
    RiskAssessmentReport::writeScript($data, $base . '/' . $id);
    unset($data);
    @touch($base . '/' . $id . '/done');
    // keep the last couple of hours of builds (a page someone still has open may need its data) and the newest one
    foreach (glob($base . '/*', GLOB_ONLYDIR) ?: [] as $dir) {
        if (basename($dir) !== $id && filemtime($dir) < time() - 7200) {
            array_map('unlink', glob($dir . '/*') ?: []);
            @rmdir($dir);
        }
    }
    if ($prev !== null) {
        echo "<script>__raState('ready', '" . $id . "');</script>\n";
    } else {
        echo $dataTag($id), $tail, "<script>__raState('done');</script>\n";
    }
} catch (\Throwable $e) {
    $root = $e;
    while ($root->getPrevious() !== null) {
        $root = $root->getPrevious();
    }
    $why = $e->getMessage() . ($root !== $e ? ' Driver said: ' . $root->getMessage() : '');
    echo "<script>__raState('error', " . json_encode($why, JSON_UNESCAPED_UNICODE | JSON_HEX_TAG) . ");</script>\n";
    if ($prev === null) {
        echo "</body></html>\n";
    }
}
