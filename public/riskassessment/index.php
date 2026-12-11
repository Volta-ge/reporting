<?php

declare(strict_types=1);

// reporting.volta.ge/riskassessment/ -- the page's old address: it moved to /argus/ when it was renamed ARGUS
// (2026-12-10). Saved links land on the new address, with their ?query (the #tab is kept by the browser).
$q = $_SERVER['QUERY_STRING'] ?? '';
header('Location: /argus/' . ($q !== '' ? '?' . $q : ''), true, 301);
