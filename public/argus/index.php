<?php

declare(strict_types=1);

namespace Volta\Funnel;

// reporting.volta.ge/argus/ -- ARGUS, Application Risk & Graph Unified Screening (until 2026-12-10 "Risk Assessment" at /riskassessment/, which now redirects here): every application of the last 3 months
// with a risk verdict, plus the clusters of people tied together by shared phones / contact persons / account / e-mail /
// browser / address (fraud rings). Computed live from VoltaStoreDB (src/RiskAssessmentReport.php), same page as the
// private claude.ai Artifact XXaxett4rxPqVQesSamV5V (template: riskassessment/riskassessment.html, a copy of
// Desktop\Volta_Waybills\clusters\clusters_template.html -- any UI change must hit both).
//
// Behind its own login (requireOwnAuth, config 'basic_auth_riskassessment' -- 2026-12-09, shared with people who must
// not open the rest of the site; falls back to the site-wide login until that block is filled in): it carries names,
// personal numbers and phones. The repo is public, so
// nothing in it holds data; each build is written to sys_get_temp_dir() under a random id and served by data.php,
// which checks the same password.
//
// Opens at once on the newest finished build, then refreshes itself (2026-12-09, the user: no refresh button, update about
// every minute, invisibly, mark the applications that came in with an update as NEW): the page asks poll.php every 20 s
// while its tab is visible; poll.php builds fresh data when the newest build is over RiskAssessmentLive::FRESH s old
// (~45 s, one build at a time for everyone) and the page loads that build's data in the background and swaps it in
// (template __raSwap: no reload; filters, rows and scroll stay; applications newer than what this tab first saw are
// marked NEW). With a dialog open, or within 15 s of the last keystroke, it waits. ?b=<id> still serves a given build.
// Only the very first build on a server (no earlier build on disk) runs inside this request, with a loading note.

ini_set('memory_limit', '1536M');
set_time_limit(240);

require __DIR__ . '/../../src/Database.php';
require __DIR__ . '/../../src/RiskAssessmentSource.php';
require __DIR__ . '/../../src/RiskAssessmentReport.php';
require __DIR__ . '/../../src/RiskAssessmentLive.php';
require __DIR__ . '/../../src/BasicAuth.php';

$configPath = __DIR__ . '/../../config.php';
$config = is_file($configPath) ? require $configPath : [];
requireOwnAuth($config, 'basic_auth_riskassessment', 'Volta ARGUS');   // its own login, see config.example.php

$page = @file_get_contents(__DIR__ . '/../../riskassessment/riskassessment.html');
if ($page === false) {
    http_response_code(500);
    exit('ARGUS page not found: riskassessment/riskassessment.html');
}
$page = str_replace("\r\n", "\n", $page);
$marker = "<script>\nconst CLU = __DATA__;";
$at = strpos($page, $marker);
if ($at === false) {
    http_response_code(500);
    exit('ARGUS page has no data placeholder');
}
$head = substr($page, 0, $at);
$tail = "<script>\nconst CLU = window.CLU_DATA;" . substr($page, $at + strlen($marker));
// the Customer 360 data frame's page on this server (Artifact: c360/index.html) -- set before the page script, which
// loads it right after opening
$head .= "<script>window.__raC360Src = 'c360.php';</script>\n";

$dataTag = static fn (string $id): string => '<script src="data.php?b=' . $id . '" charset="utf-8"></script>' . "\n";

// first build only: a bar at the bottom while the page waits for its data (KA/EN by the page's language)
$bar = <<<'HTML'
<div id="raLive" style="position:fixed;left:50%;bottom:14px;transform:translateX(-50%);z-index:50;background:#1a1a34;color:#fff;border-radius:10px;padding:9px 16px;font:500 14px/1.4 'Noto Sans Georgian','Noto Sans',sans-serif;box-shadow:0 4px 18px rgba(0,0,0,.25);white-space:nowrap;max-width:calc(100vw - 24px)"></div>
<script>
window.__raState = function (st, arg) {
  var en = document.documentElement.lang === 'en', el = document.getElementById('raLive');
  if (!el) return;
  if (st === 'first') el.textContent = en ? 'Building the data from the database for the first time (about a minute)…' : 'მონაცემები პირველად იწყობა ბაზიდან (დაახლოებით 1 წუთი)…';
  else if (st === 'error') { el.style.background = '#a33a2b'; el.textContent = (en ? 'Could not load the data: ' : 'მონაცემები ვერ ჩაიტვირთა: ') + arg; }
  else el.remove();
};
</script>
HTML;

// the automatic refresh, invisible (2026-12-09, the user: the refresh must not show, new applications should just appear):
// poll.php every 20 s while the tab is visible; on a newer build its data.js is loaded in the background and handed to
// the page's __raSwap() -- no reload, the table keeps its filters, rows and scroll and new applications appear marked
// NEW. While a dialog is open or the user is typing it waits. Only a failure shows (a red note next to "updated …").
$live = static function (string $id): string {
    return <<<HTML
<script>
(function (cur) {
  var pending = null, busy = false, failed = false, why = '';
  function note() {
    var el = document.getElementById('stampLive');
    if (!el) return;
    var t = failed ? (document.documentElement.lang === 'en' ? ' · refresh failed, retrying' : ' · განახლება ვერ მოხერხდა, ვცდი ისევ') : '';
    if (el.textContent !== t) { el.textContent = t; el.style.color = '#a33a2b'; }
    el.title = failed ? why : '';   // the server's reason, on hover
  }
  function swap(id) {
    if (window.__raBusy && window.__raBusy()) { pending = id; return; }
    pending = null;
    if (!window.__raSwap) { location.replace(location.pathname + '?b=' + id + location.hash); return; }
    busy = true;
    var s = document.createElement('script');
    s.src = 'data.php?b=' + id; s.charset = 'utf-8';
    s.onload = function () {
      var d = window.CLU_DATA; window.CLU_DATA = null; s.remove();
      try { window.__raSwap(d); cur = id; failed = false; } catch (e) { failed = true; }
      c360Next = id; c360Since = Date.now(); c360Tick();
      busy = false; note();
    };
    s.onerror = function () { s.remove(); busy = false; failed = true; note(); };
    document.head.appendChild(s);
  }
  function poll() {
    if (busy || pending) return;   // also in a background tab (2026-12-10, the user: every minute, whatever is on screen)
    busy = true;
    fetch('poll.php?have=' + cur, { cache: 'no-store', credentials: 'same-origin' })
      .then(function (r) { return r.json(); })
      .then(function (j) { busy = false; failed = !!j.error; why = j.error || ''; note(); if (j.id && j.id !== cur) swap(j.id); })
      .catch(function (e) { busy = false; failed = true; why = String(e); note(); });
  }
  // the Customer 360 data frame (2026-12-10; hidden since the same day -- the application and person windows take each
  // customer's profile from it): gets every new build (~29MB, ~6MB gzip, about a second of work in the browser), waits
  // while a previous load is still running.
  var c360Next = null, c360Since = 0, c360Loading = false, c360Key = 0;
  function c360Tick() {
    var f = document.getElementById('c360f');
    if (!c360Next || c360Loading || !f || !f.getAttribute('src')) return;
    if ((window.__raC360At || 0) > c360Since) { c360Next = null; return; }   // the tab itself opened on this build or a newer one
    var w;
    try { w = f.contentWindow; } catch (e) { return; }
    if (!w || !w.__c360Live || !w.document) return;
    if (!w.__raKeyHook) {
      w.__raKeyHook = true;
      ['keydown', 'input', 'change'].forEach(function (ev) { w.document.addEventListener(ev, function () { c360Key = Date.now(); }, true); });
    }
    if (Date.now() - c360Key < 5000) return;
    var id = c360Next; c360Next = null; c360Loading = true;
    w.__c360Live(id, function () { c360Loading = false; window.__raC360At = Date.now(); });
  }
  // shared NEW marks (2026-12-10): seen.php holds which new applications someone has opened, for every user of the page;
  // told at once when this tab opens one, read every 2 s while the tab is on screen (the user: as close to live as
  // possible -- a tiny file, no database) and every 15 s in a background tab. Not a held-open connection (SSE/long poll):
  // each would keep a PHP worker busy for as long as the page is open, and the workers serve the whole site.
  var seenBusy = false;
  function seen(q) {
    if (!window.__raShared || (!q && seenBusy)) return;
    if (!q) seenBusy = true;
    fetch('seen.php' + (q ? '?' + q : ''), { method: q ? 'POST' : 'GET', cache: 'no-store', credentials: 'same-origin' })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        if (!q) seenBusy = false;
        if (j && j.base === 0 && window.__raMaxId) { seen('base=' + window.__raMaxId()); return; }   // the list starts now
        window.__raShared(j);
      })
      .catch(function () { if (!q) seenBusy = false; });
  }
  window.__raSeenPost = function (id) { seen('open=' + id); };
  var seenLast = 0;
  setInterval(function () { if (!document.hidden || Date.now() - seenLast > 15000) { seenLast = Date.now(); seen(''); } }, 2000);
  seen('');
  setInterval(poll, 20000);
  setInterval(c360Tick, 1000);
  setInterval(function () { if (pending && !(window.__raBusy && window.__raBusy())) swap(pending); note(); }, 2000);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) { poll(); seen(''); } });
  poll();
})('$id');
</script>

HTML;
};

header('Content-Type: text/html; charset=utf-8');
header('X-Accel-Buffering: no');
header('Cache-Control: no-store');

// drop ?b= from the address bar (keep the #tab), so a manual reload opens the newest data
$clean = "<script>if (location.search) history.replaceState(null, '', location.pathname + location.hash);</script>\n";

// ?b=<id>: the page's own switch to a newer build -- served as it is, while it is fresh (10 minutes)
$want = (string) ($_GET['b'] ?? '');
if ($want !== '' && RiskAssessmentLive::age($want) < 600) {
    echo $head, $dataTag($want), $tail, $clean, $live($want);
    exit;
}

// normal open: the newest finished build at once; the refresh above fetches newer data right away if it is stale
$n = RiskAssessmentLive::newest();
if ($n !== null) {
    echo $head, $dataTag($n[0]), $tail, $clean, $live($n[0]);
    exit;
}

// first build on this server: the page script needs the data, so only the header and a note show until it is done
@ini_set('zlib.output_compression', '0');
@ini_set('output_buffering', '0');
while (ob_get_level() > 0) {
    ob_end_flush();
}
ob_implicit_flush(true);
echo $head, $bar, $clean, "<script>__raState('first');</script>\n";
echo str_repeat(' ', 4096), "\n";   // push past proxy / browser buffering so the note paints now
flush();
try {
    // a few bytes before every query, so a proxy never sees the connection silent for the whole minute and drops it
    $tick = static function (): void {
        echo "<!-- -->\n";
        flush();
    };
    $id = RiskAssessmentLive::build($config, $tick, true);
    echo $dataTag((string) $id), $tail, "<script>__raState('done');</script>\n", $live((string) $id);
} catch (\Throwable $e) {
    echo "<script>__raState('error', " . json_encode(RiskAssessmentLive::why($e), JSON_UNESCAPED_UNICODE | JSON_HEX_TAG) . ");</script>\n</body></html>\n";
}
