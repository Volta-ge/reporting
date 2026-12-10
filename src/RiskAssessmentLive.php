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
            $pdo = Database::connect($config['voltastoredb']);
            $id = bin2hex(random_bytes(8));
            // + the Customer 360 tab's six scripts (c360.php / c360data.php), from the same read of the tables
            $data = (new RiskAssessmentReport($pdo, $tick))->withCustomer360($base . '/' . $id)->build();
            RiskAssessmentReport::writeScript($data, $base . '/' . $id);
            unset($data);
            @touch($base . '/' . $id . '/done');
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
