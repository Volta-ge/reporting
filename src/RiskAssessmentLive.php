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

    /**
     * A build holding the lock longer than this is hung (2026-12-10: one hung from 12:30 and blocked every later build --
     * PHP's max_execution_time does not count time spent waiting on the database). The builds then move on to a new lock
     * file (build.lock.<n>, the number in build.gen) and leave the hung one behind; the hung process is ended when
     * posix_kill is available.
     */
    public const HUNG = 300;

    /** builds older than this are deleted (the newest finished one is always kept); a page loads a build seconds after it
     *  is announced. Was 15 minutes -- with the Customer 360 parts (~52 MB a build, one a minute) that is ~800 MB of /tmp */
    public const KEEP = 300;

    /** below this much free space in /tmp no build is started (a build writes ~52 MB) */
    public const MIN_FREE_MB = 250;

    /** longest a build may run (wall clock, checked before every query) */
    public const MAX_SECONDS = 200;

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
        $lock = fopen(self::lockPath(), 'c');
        if ($lock === false) {
            throw new \RuntimeException('cannot open the build lock');
        }
        if (!flock($lock, LOCK_EX | LOCK_NB)) {
            $owner = self::owner();
            $n = self::newest();
            // since when the lock is held: the holder's own note, else (a build from before the note existed) the end of
            // the newest build
            $since = $owner['since'] ?? ($n === null ? 0 : time() - $n[1]);
            if ($since > 0 && time() - $since > self::HUNG) {
                if (($owner['pid'] ?? 0) > 0 && function_exists('posix_kill')) {
                    @posix_kill((int) $owner['pid'], 9);
                }
                fclose($lock);
                @file_put_contents($base . '/build.gen', (string) (self::gen() + 1));
                @unlink($base . '/build.owner');
                $lock = fopen(self::lockPath(), 'c');
                if ($lock === false || !flock($lock, LOCK_EX | LOCK_NB)) {
                    return null;
                }
            } elseif (!$wait || !flock($lock, LOCK_EX)) {
                fclose($lock);
                return null;
            }
        }
        self::cleanup();
        $free = self::freeMb();
        if ($free !== null && $free < self::MIN_FREE_MB) {
            flock($lock, LOCK_UN);
            fclose($lock);
            throw new \RuntimeException(self::diskFullText($free));
        }
        @file_put_contents($base . '/build.owner', json_encode(['pid' => getmypid(), 'since' => time()]));
        try {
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
            $stepTick = static function () use ($tick, $save, &$step, $t0): void {
                $step++;
                $save('running');
                if (microtime(true) - $t0 > self::MAX_SECONDS) {
                    throw new \RuntimeException(sprintf('the build took longer than %d s (step %d)', self::MAX_SECONDS, $step));
                }
                if ($tick) {
                    $tick();
                }
            };
            // never wait on the database for ever: mysqlnd's read timeout (default a day) and the server's own statement limit
            @ini_set('mysqlnd.net_read_timeout', '150');
            $pdo = Database::connect($config['voltastoredb']);
            try {
                $pdo->exec('SET SESSION MAX_EXECUTION_TIME=150000');
            } catch (\Throwable) {
            }
            $id = bin2hex(random_bytes(8));
            // + the Customer 360 tab's six scripts (c360.php / c360data.php), from the same read of the tables
            $data = (new RiskAssessmentReport($pdo, $stepTick))->withCustomer360($base . '/' . $id)->build();
            RiskAssessmentReport::writeScript($data, $base . '/' . $id);
            unset($data);
            @touch($base . '/' . $id . '/done');
            $finished = true;
            $save('done');
            self::cleanup();
            return $id;
        } finally {
            if ((self::owner()['pid'] ?? null) === getmypid()) {
                @unlink($base . '/build.owner');
            }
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

    /**
     * Deletes builds older than KEEP seconds, finished or not (a build that died half-way leaves a folder without "done"),
     * always keeping the newest finished one.
     */
    public static function cleanup(): void
    {
        clearstatcache();
        $n = self::newest();
        foreach (glob(self::base() . '/*', GLOB_ONLYDIR) ?: [] as $dir) {
            if (($n === null || basename($dir) !== $n[0]) && (int) @filemtime($dir) < time() - self::KEEP) {
                array_map('unlink', glob($dir . '/*') ?: []);
                @rmdir($dir);
            }
        }
    }

    /** free space where the builds are written, in MB (null when PHP cannot tell) */
    public static function freeMb(): ?int
    {
        $f = @disk_free_space(is_dir(self::base()) ? self::base() : sys_get_temp_dir());
        return $f === false ? null : (int) ($f / 1048576);
    }

    public static function diskFullText(int $free): string
    {
        return sprintf('the server\'s temporary folder (%s) is almost full: %d MB free, a build needs about %d MB', sys_get_temp_dir(), $free, self::MIN_FREE_MB);
    }

    /** for poll.php?diag=1: free space and what the builds (and Customer 360's) take */
    public static function diskState(): array
    {
        $size = static function (string $root): array {
            $n = 0;
            $b = 0;
            foreach (glob($root . '/*', GLOB_ONLYDIR) ?: [] as $dir) {
                $n++;
                foreach (glob($dir . '/*') ?: [] as $file) {
                    $b += (int) @filesize($file);
                }
            }
            return ['folders' => $n, 'mb' => (int) ($b / 1048576)];
        };
        $t = @disk_total_space(sys_get_temp_dir());
        return ['tmp' => sys_get_temp_dir(), 'free_mb' => self::freeMb(), 'total_mb' => $t === false ? null : (int) ($t / 1048576),
            'risk_builds' => $size(self::base()), 'customer360_builds' => $size(sys_get_temp_dir() . '/volta-c360'),
            'tmp_writable' => is_writable(sys_get_temp_dir()), 'risk_writable' => is_dir(self::base()) && is_writable(self::base())];
    }

    /** the running build's note: ['pid' => .., 'since' => unix time], or null */
    public static function owner(): ?array
    {
        $f = self::base() . '/build.owner';
        $o = is_file($f) ? json_decode((string) @file_get_contents($f), true) : null;
        return is_array($o) ? $o : null;
    }

    private static function gen(): int
    {
        return (int) @file_get_contents(self::base() . '/build.gen');
    }

    /** the current lock file: build.lock, then build.lock.1, .2 ... after each hung build */
    private static function lockPath(): string
    {
        $g = self::gen();
        return self::base() . '/build.lock' . ($g > 0 ? '.' . $g : '');
    }

    /** for poll.php?diag=1: is the build lock held right now, by whom, and how many hung builds were left behind */
    public static function lockState(): array
    {
        $f = self::lockPath();
        $held = false;
        if (is_file($f) && ($h = @fopen($f, 'c')) !== false) {
            $held = !flock($h, LOCK_EX | LOCK_NB);
            if (!$held) {
                flock($h, LOCK_UN);
            }
            fclose($h);
        }
        return ['held' => $held, 'owner' => self::owner(), 'hung_left_behind' => self::gen(),
            'posix_kill' => function_exists('posix_kill')];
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
