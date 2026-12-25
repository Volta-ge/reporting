<?php

declare(strict_types=1);

namespace Volta\Funnel;

// reporting.volta.ge/finance/ -- Volta_Finance (financial statements from the Oris accounting copy), behind its own
// login (config 'basic_auth_finance'): the people who get it can open this page and nothing else on the site. Until
// that block is filled in, the page asks for the site-wide login; with neither login set it stays closed.
//
// The page itself comes from volta-finance/, which refresh.py / sync_and_publish.py keep up to date. The repo is
// public, so the committed copy can be encrypted: Volta_Finance.enc (tools/encrypt_page.py), opened here with
// config 'finance_page_key'. While there is no .enc, the plain Volta_Finance.html is served.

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
if (is_file($dir . 'Volta_Finance.enc')) {
    // "VFIN1" + 12-byte nonce + 16-byte tag + AES-256-GCM of the gzipped page
    $key = base64_decode((string) ($config['finance_page_key'] ?? ''), true);
    if ($key === false || strlen($key) !== 32) {
        $fail("Volta Finance: 'finance_page_key' is missing in config.php.");
    }
    if (!function_exists('openssl_decrypt')) {
        $fail('Volta Finance: the PHP openssl extension is not installed.');
    }
    $raw = (string) file_get_contents($dir . 'Volta_Finance.enc');
    $gz = str_starts_with($raw, 'VFIN1')
        ? openssl_decrypt(substr($raw, 33), 'aes-256-gcm', $key, OPENSSL_RAW_DATA, substr($raw, 5, 12), substr($raw, 17, 16), 'VFIN1')
        : false;
    $page = $gz === false ? false : gzdecode($gz);
    if ($page === false) {
        $fail("Volta Finance: the page could not be opened with this 'finance_page_key'.");
    }
} else {
    $page = @file_get_contents($dir . 'Volta_Finance.html');
    if ($page === false) {
        $fail('Volta Finance: page file not found.');
    }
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
