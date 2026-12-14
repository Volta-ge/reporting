<?php

declare(strict_types=1);

namespace Volta\Funnel;

// reporting.volta.ge/riskassessment/c360.php -- Risk Assessment's Customer 360 data (2026-12-10), loaded by the page in
// a hidden iframe right after opening; the application and person windows show each customer's profile from it. The same page as customer360/ (a copy: riskassessment/c360.html, = the Artifact's
// c360/index.html), on the data of Risk Assessment's own newest build: RiskAssessmentLive writes the six window.C360_*
// scripts next to data.js, from the same read of the source tables (RiskAssessmentSource) -- nothing from Customer 360.
// While the page is open, Risk Assessment's auto refresh hands newer builds to the tab (window.__c360Live, about every
// 10 minutes). Behind Risk Assessment's own login: this page carries every customer's personal data.

require __DIR__ . '/../../src/BasicAuth.php';
require __DIR__ . '/../../src/RiskAssessmentLive.php';

$configPath = __DIR__ . '/../../config.php';
$config = is_file($configPath) ? require $configPath : [];
requireOwnAuth($config, 'basic_auth_riskassessment', 'Volta ARGUS');   // its own login, see config.example.php

$page = @file_get_contents(__DIR__ . '/../../riskassessment/c360.html');
if ($page === false) {
    http_response_code(500);
    exit('Customer 360 tab not found: riskassessment/c360.html');
}
$page = str_replace("\r\n", "\n", $page);

// the seven static script tags of the Artifact copy -> this server's newest build (none yet: the tab shows "loading" and
// the parent page hands it the first build when it is ready)
$tags = "<script>window.C360_DATA_URL='c360data.php';</script>\n";
$n = RiskAssessmentLive::newest();
if ($n !== null && is_file(RiskAssessmentLive::base() . '/' . $n[0] . '/loans.js')) {
    // 'hist' (payments + staff comments, 2026-12-11) is missing from builds made before it: skipped then
    foreach (['meta', 'analysis', 'cust1', 'cust2', 'apps', 'loans', 'hist'] as $p) {
        if ($p === 'hist' && !is_file(RiskAssessmentLive::base() . '/' . $n[0] . '/hist.js')) {
            continue;
        }
        $tags .= '<script src="c360data.php?b=' . $n[0] . '&amp;p=' . $p . '" charset="utf-8"></script>' . "\n";
    }
}
$page = preg_replace('#<script src="c360_meta\.js" charset="utf-8"></script>\n(?:<script src="c360_[a-z0-9]+\.js" charset="utf-8"></script>\n){6}#',
    str_replace('\\', '\\\\', $tags), $page, 1, $count);
if ($count !== 1) {
    http_response_code(500);
    exit('Customer 360 tab has no data placeholders');
}

header('Content-Type: text/html; charset=utf-8');
header('Cache-Control: no-store');
echo $page;
