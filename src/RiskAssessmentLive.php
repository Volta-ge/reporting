<?php

declare(strict_types=1);

namespace Volta\Funnel;

/**
 * Risk Assessment builds on disk, shared by public/riskassessment/index.php (the page) and poll.php (its once-a-minute
 * auto refresh, 2026-12-09). Each build is sys_get_temp_dir()/volta-risk/<16 hex>/data.js plus a "done" marker
 * written after it, and the Customer 360 tab's {meta,analysis,cust1,cust2,apps,loans}.js. Only ONE build runs at a time (a lock file), however many people have the page open: a request
 * that finds a build already running does not start another one.
 */
final class RiskAssessmentLive
{
    /** a finished build younger than this many seconds is fresh enough -- no new build is started */
    public const FRESH = 20;

    public static function base(): string
    {
        return sys_get_temp_dir() . '/volta-risk';
    }

    public static function isBuild(string $id): bool
    {
        return (bool) preg_match('/^[a-f0-9]{16}$/', $id) && is_file(self::base() . '/' . $id . '/done');
    }

    /** seconds since the build finished (PHP_INT_MAX when it does not exist) */
    public static function age(string $id): int
    {
        $t = self::isBuild($id) ? (int) @filemtime(self::base() . '/' . $id . '/done') : 0;
        return $t > 0 ? time() - $t : PHP_INT_MAX;
    }

    /** the newest finished build: [id, seconds since it finished], or null when there is none yet */
    public static function newest(): ?array
    {
        clearstatcache();
        $best = null;
        $bestAt = 0;
        foreach (glob(self::base() . '/*/done') ?: [] as $m) {
            $t = (int) @filemtime($m);
            $id = basename(dirname($m));
            if ($t > $bestAt && preg_match('/^[a-f0-9]{16}$/', $id)) {
                $best = $id;
                $bestAt = $t;
            }
        }
        return $best === null ? null : [$best, time() - $bestAt];
    }

    /**
     * Builds fresh data and returns the new build's id. If another request is building right now: with $wait it waits
     * for that build and returns it, without $wait it returns null at once. A build that finished in the last FRESH
     * seconds is returned as it is, no new build.
     */
    public static function build(array $config, ?callable $tick, bool $wait): ?string
    {
        $base = self::base();
        if (!is_dir($base) && !@mkdir($base, 0700, true) && !is_dir($base)) {
            throw new \RuntimeException('cannot create ' . $base);
        }
        $lock = fopen($base . '/build.lock', 'c');
        if ($lock === false) {
            throw new \RuntimeException('cannot open the build lock');
        }
        try {
            if (!flock($lock, $wait ? LOCK_EX : LOCK_EX | LOCK_NB)) {
                return null;
            }
            $n = self::newest();
            if ($n !== null && $n[1] < self::FRESH) {
                return $n[0];
            }
            if (!isset($config['voltastoredb'])) {
                throw new \RuntimeException('config.php has no voltastoredb block');
            }
            // progress.json (2026-12-10): how far the running build got -- step, seconds, memory -- rewritten before every
            // query. If the server ends the build (a time limit or out of memory) nothing else is left behind; poll.php
            // reads this to say where it stopped (and ?diag=1 shows it). A PHP fatal error goes to error.txt.
            $prog = $base . '/progress.json';
            $t0 = microtime(true);
            $step = 0;
            $finished = false;
            $save = static function (string $state) use ($prog, $t0, &$step): void {
                @file_put_contents($prog, json_encode(['state' => $state, 'step' => $step, 'seconds' => (int) round(microtime(true) - $t0),
                    'mb' => memory_get_usage(true) >> 20, 'peak_mb' => memory_get_peak_usage(true) >> 20, 'pid' => getmypid(),
                    'at' => date('c')]));
            };
            register_shutdown_function(static function () use ($base, $t0, &$step, &$finished): void {
                $e = error_get_last();
                if (!$finished && $e !== null && in_array($e['type'], [E_ERROR, E_CORE_ERROR, E_COMPILE_ERROR, E_USER_ERROR], true)) {
                    @file_put_contents($base . '/error.txt', sprintf('build stopped at step %d after %d s, peak %d MB: %s', $step,
                        (int) round(microtime(true) - $t0), memory_get_peak_usage(true) >> 20, $e['message']));
                }
            });
            $save('started');
            $stepTick = static function () use ($tick, $save, &$step): void {
                $step++;
                $save('running');
                if ($tick) {
                    $tick();
                }
            };
            $pdo = Database::connect($config['voltastoredb']);
            $id = bin2hex(random_bytes(8));
            // + the Customer 360 tab's six scripts (c360.php / c360data.php), from the same read of the tables
            $data = (new RiskAssessmentReport($pdo, $stepTick))->withCustomer360($base . '/' . $id)->build();
            RiskAssessmentReport::writeScript($data, $base . '/' . $id);
            unset($data);
            @touch($base . '/' . $id . '/done');
            $finished = true;
            $save('done');
            // keep the last 15 minutes of builds (a page loads its build right after it is announced; with a build about
            // every minute, two hours of them would be ~2GB) and the newest
            foreach (glob($base . '/*', GLOB_ONLYDIR) ?: [] as $dir) {
                if (basename($dir) !== $id && filemtime($dir) < time() - 900) {
                    array_map('unlink', glob($dir . '/*') ?: []);
                    @rmdir($dir);
                }
            }
            return $id;
        } finally {
            flock($lock, LOCK_UN);
            fclose($lock);
        }
    }

    /**
     * Why the last build did not finish, or '' when it did / is still running: error.txt (an exception or a PHP fatal
     * error), else a progress.json that stopped moving (the server ended the process: time limit or out of memory).
     */
    public static function lastFailure(): string
    {
        clearstatcache();
        $n = self::newest();
        $since = $n === null ? PHP_INT_MAX : $n[1];               // seconds since the newest finished build
        $err = self::base() . '/error.txt';
        if (is_file($err) && time() - (int) @filemtime($err) < $since) {
            return trim((string) @file_get_contents($err));
        }
        $p = self::progress();
        if ($p !== null && $p['state'] !== 'done' && $p['idle'] > 90 && $p['idle'] < $since) {
            return sprintf('the server stopped the build at step %d after %d s (memory %d MB, peak %d MB); no error was left behind -- a time limit or out of memory',
                $p['step'], $p['seconds'], $p['mb'], $p['peak_mb']);
        }
        return '';
    }

    /** progress.json plus 'idle' = seconds since it was last written, or null */
    public static function progress(): ?array
    {
        $f = self::base() . '/progress.json';
        $p = is_file($f) ? json_decode((string) @file_get_contents($f), true) : null;
        if (!is_array($p)) {
            return null;
        }
        $p['idle'] = time() - (int) @filemtime($f);
        return $p + ['state' => '', 'step' => 0, 'seconds' => 0, 'mb' => 0, 'peak_mb' => 0];
    }

    /** the error text to show: the message plus the driver's own words when PDO wrapped them */
    public static function why(\Throwable $e): string
    {
        $root = $e;
        while ($root->getPrevious() !== null) {
            $root = $root->getPrevious();
        }
        return $e->getMessage() . ($root !== $e ? ' Driver said: ' . $root->getMessage() : '');
    }
}
