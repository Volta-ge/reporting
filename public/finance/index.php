<?php

declare(strict_types=1);

namespace Volta\Funnel;

// reporting.volta.ge/finance/ -- Volta_Finance (financial statements from the Oris accounting copy), behind its own
// login (config 'basic_auth_finance'): the people who get it can open this page and nothing else on the site. Until
// that block is filled in, the page asks for the site-wide login; with neither login set it stays closed.
//
// The page itself comes from volta-finance/, which refresh.py / sync_and_publish.py keep up to date. The repo is
// public, so it is committed encrypted: Volta_Finance.enc (tools/encrypt_page.py). It needs no key of its own in
// config.php: the key is derived from the 'voltastoredb' password that is already there.

ini_set('memory_limit', '256M');

require __DIR__ . '/../../src/BasicAuth.php';

$fail = static function (string $message): never {
    http_response_code(503);
    header('Content-Type: text/plain; charset=utf-8');
    header('Cache-Control: no-store');
    exit($message);
};
$filled = static fn (mixed $a): bool => is_array($a) && !empty($a['username']) && !empty($a['password'])
    && $a['password'] !== 'CHANGE_ME';

$configPath = __DIR__ . '/../../config.php';
$config = is_file($configPath) ? require $configPath : [];
if (!$filled($config['basic_auth_finance'] ?? null) && !$filled($config['basic_auth'] ?? null)) {
    $fail('Volta Finance: no login is set in config.php.');   // requireBasicAuth() alone would leave the page open
}
requireOwnAuth($config, 'basic_auth_finance', 'Volta Finance');

$dir = __DIR__ . '/../../volta-finance/';
$page = false;
$why = 'page file not found.';
if (is_file($dir . 'Volta_Finance.enc')) {
    // "VFIN2\0" + salt(16) + nonce(12) + tag(16) + AES-256-GCM of the gzipped page
    $secret = (string) ($config['voltastoredb']['password'] ?? '');
    if ($secret === '' || $secret === 'CHANGE_ME') {
        $why = "the 'voltastoredb' block is missing in config.php.";
    } elseif (!function_exists('openssl_decrypt')) {
        $why = 'the PHP openssl extension is not installed.';
    } else {
        $raw = (string) file_get_contents($dir . 'Volta_Finance.enc');
        $gz = str_starts_with($raw, "VFIN2\0") && strlen($raw) > 50
            ? openssl_decrypt(substr($raw, 50), 'aes-256-gcm',
                hash_pbkdf2('sha256', $secret, 'volta-finance-page' . substr($raw, 6, 16), 300000, 32, true),
                OPENSSL_RAW_DATA, substr($raw, 22, 12), substr($raw, 34, 16), "VFIN2\0")
            : false;
        $page = $gz === false ? false : gzdecode($gz);
        $why = "the page was encrypted with another 'voltastoredb' password; run volta-finance/tools/encrypt_page.py again.";
    }
}
header('X-Volta-Finance: ' . ($page === false ? 'plain' : 'encrypted'));
if ($page === false) {
    $page = @file_get_contents($dir . 'Volta_Finance.html');   // the plain copy, only while it is still in the repo
}
if ($page === false) {
    $fail('Volta Finance: ' . $why);
}

// the built file starts at <title>; same wrapper as the GitHub Pages copy (build_docs_waybills.py)
$cut = strpos($page, '</style>');
$cut = $cut === false ? 0 : $cut + strlen('</style>');
$page = "<!DOCTYPE html>\n<html lang=\"ka\">\n<head>\n<meta charset=\"utf-8\">\n"
    . "<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">\n<meta name=\"robots\" content=\"noindex\">\n"
    . substr($page, 0, $cut) . "\n</head>\n<body>\n" . substr($page, $cut) . "\n</body>\n</html>\n";

header('Content-Type: text/html; charset=utf-8');
header('Cache-Control: private, no-store');
header('Vary: Accept-Encoding');
if (str_contains($_SERVER['HTTP_ACCEPT_ENCODING'] ?? '', 'gzip') && !ini_get('zlib.output_compression')) {
    header('Content-Encoding: gzip');
    $page = gzencode($page, 6);
}
echo $page;
