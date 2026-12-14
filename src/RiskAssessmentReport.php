<?php

declare(strict_types=1);

namespace Volta\Funnel;

use PDO;

/**
 * "Risk Assessment" (რისკის შეფასება): application assessment + fraud-ring finder for reporting.volta.ge/riskassessment/.
 * People are tied together by shared phones (own, or typed as a contact person), website account, e-mail, browser or
 * address -- rings that list each other as contacts and don't pay.
 *
 * PHP port of Desktop\Volta_Waybills\clusters\{pull,build}.py (which feed the private claude.ai Artifact
 * XXaxett4rxPqVQesSamV5V); people, applications and loans come from RiskAssessmentSource::raw() -- Risk Assessment's own
 * read of the source tables (2026-12-10: nothing comes from Customer 360 any more), as the Python build reads its own
 * c360/c360.pkl. Keep the two in step: same keys, same arrays (window.CLU_DATA).
 *
 * Model: a "link key" is one shared value with the people attached to it and each one's role (own / contact, with the
 * relation and name typed on the form). Keys with 2+ people link them; a key with more than HUB[type] people is a hub
 * (shop / manager phones, placeholders...): listed on its own, never used to join clusters. Clusters are built on the
 * page (union-find), so link types can be switched on/off there.
 *
 * The output holds customer PII (names, personal numbers, phones): only ever served behind requireBasicAuth(), never
 * committed.
 */
final class RiskAssessmentReport
{
    private const HUB = ['phone' => 10, 'account' => 6, 'email' => 6, 'device' => 6, 'address' => 8];
    private const PCOLS = ['pid', 'name', 'phones', 'apps', 'loans', 'active', 'outstanding', 'curDpd', 'maxDelay', 'rejected',
        'fraudRej', 'registryRej', 'work', 'addr', 'lastApp', 'cases', 'pos', 'nums'];
    private const POS_RE = '/პოლიც|პატრულ|მართლწესრიგ|დეტექტივ|ჯარისკაც|სამხედრ|კაპრალ|ოცეულ|მეომარ/u';
    private const RCOLS = ['id', 'date', 'st', 'person', 'amount', 'product', 'rc', 'risk', 'uw', 'dup', 'reason', 'comment', 'manager', 'tm'];
    private const REL = ['family' => 'ოჯახის წევრი', 'friend' => 'მეგობარი', 'coworker' => 'კოლეგა'];
    private const OWN_SRC = ['contact' => 'განაცხადის ტელეფონი', 'order_billing' => 'გადამხდელის ტელეფონი', 'order_shipping' => 'მიწოდების ტელეფონი'];

    /** @var array<string, array<string, array>> "type\x1Fvalue" => [person key => role] */
    private array $keys = [];

    /** @var (callable(): void)|null called between steps (keeps a streaming page's connection alive) */
    private $tick;

    /** where to write the Customer 360 tab's scripts (null = skip them) */
    private ?string $c360Dir = null;

    public function __construct(private readonly PDO $pdo, ?callable $tick = null)
    {
        $this->tick = $tick;
    }

    /** Also write the Customer 360 tab's data (window.C360_*) into $dir, from the same read of the source tables. */
    public function withCustomer360(string $dir): self
    {
        $this->c360Dir = $dir;
        return $this;
    }

    public function build(): array
    {
        $src = (new RiskAssessmentSource($this->pdo))->onProgress($this->tick);
        $raw = $src->raw();
        if ($this->c360Dir !== null) {
            // first, while the raw arrays are untouched; written and freed before the link graph is built (memory)
            RiskAssessmentSource::writeScripts($src->customer360($raw), $this->c360Dir);
            if ($this->tick) {
                ($this->tick)();
            }
        }
        ['O' => $O, 'cust' => $cust] = $raw;
        unset($raw, $src);
        foreach ($O as &$o) {
            unset($o['f']);
        }
        unset($o);

        $appPerson = [];   // order id => person key
        $cidPersons = [];  // customer account id => [person key => true]
        foreach ($O as $i => $o) {
            $appPerson[$o['id']] = $o['key'];
        }
        foreach ($cust as $k => $u) {
            foreach ($u['cids'] as $cid => $_) {
                $cidPersons[(string) $cid][(string) $k] = true;
            }
        }

        // ---------------- own phones ----------------
        // Customer 360 keeps ONE number per order (crm_contact_phone, else billing, else account phone); an application
        // usually carries more (user, 2026-12-08), so every own-number source is added and remembers where it was seen.
        foreach ($cust as $k => $u) {
            foreach ($u['phones'] as $ph => $_) {
                foreach (self::phonesIn((string) $ph) as $p) {
                    $this->addOwn($p, (string) $k, 'განაცხადი');
                }
            }
        }
        foreach ($this->q("SELECT o.id order_id, 'contact' src, o.crm_contact_phone phone FROM orders o WHERE o.crm_contact_phone<>''
                UNION ALL SELECT a.order_id, a.address_type, a.phone FROM addresses a WHERE a.phone IS NOT NULL AND a.phone<>'' AND a.order_id IS NOT NULL") as $r) {
            $k = $appPerson[(string) $r['order_id']] ?? null;
            if ($k !== null) {
                foreach (self::phonesIn($r['phone']) as $p) {
                    $this->addOwn($p, $k, self::OWN_SRC[(string) $r['src']] ?? 'მისამართის ტელეფონი', $r['order_id']);
                }
            }
        }
        // website account phone and the consent (GDPR) form phone -- only when exactly one person ever applied from that
        // account (shared shop / operator accounts would otherwise hand one number to hundreds of people)
        foreach ($this->q("SELECT id customer_id, 'account' src, phone FROM customers WHERE phone<>''
                UNION ALL SELECT customer_id, CONCAT('gdpr_', source), phone FROM gdpr_approvals WHERE customer_id IS NOT NULL AND phone<>''") as $r) {
            $ps = $cidPersons[(string) $r['customer_id']] ?? [];
            if (count($ps) === 1) {
                foreach (self::phonesIn($r['phone']) as $p) {
                    $this->addOwn($p, (string) array_key_first($ps), $r['src'] === 'account' ? 'საიტის ანგარიში' : 'თანხმობის ფორმა (GDPR)');
                }
            }
        }
        // call interview (operator's verification call): an extra own number + two references (contact persons)
        foreach ($this->q('SELECT installment_id order_id, foreign_phone_actual own_extra, ref1_name, ref1_phone, ref1_relation,
                ref2_name, ref2_phone, ref2_relation FROM crm_call_interviews') as $r) {
            $k = $appPerson[(string) $r['order_id']] ?? null;
            if ($k === null) {
                continue;
            }
            foreach (self::phonesIn($r['own_extra']) as $p) {
                $this->addOwn($p, $k, 'ზარის ინტერვიუ', $r['order_id']);
            }
            foreach (['1', '2'] as $j) {
                $rel = (string) ($r['ref' . $j . '_relation'] ?? '');
                foreach (self::phonesIn($r['ref' . $j . '_phone']) as $p) {
                    $this->add('phone', $p, $k, ['r' => 'contact', 'rel' => 'ზარის ინტერვიუ' . ($rel !== '' ? ': ' . self::cut($rel, 40) : ''),
                        'nm' => self::cut((string) ($r['ref' . $j . '_name'] ?? ''), 60), 'o' => [(int) $r['order_id']]]);
                }
            }
        }

        // ---------------- contact persons typed on the application form ----------------
        $W = [];
        foreach ($this->q("SELECT order_id, field_code, field_value v FROM volta_application_data WHERE field_code IN
                ('family_phone','friend_phone','coworker_phone','family_contact','friend_contact','coworker_info','family_membertype','foreign_number')") as $r) {
            $oid = (string) $r['order_id'];
            if (isset($appPerson[$oid])) {
                $W[$oid][$r['field_code']] ??= (string) ($r['v'] ?? '');
            }
        }
        ksort($W);
        foreach ($W as $oid => $f) {
            $k = $appPerson[$oid];
            foreach (['family' => 'family_contact', 'friend' => 'friend_contact', 'coworker' => 'coworker_info'] as $kind => $nmField) {
                $mt = $f['family_membertype'] ?? '';
                $rel = self::REL[$kind] . ($kind === 'family' && !in_array($mt, ['', 'null', 'NULL', 'სხვა'], true) ? ' (' . $mt . ')' : '');
                foreach (self::phonesIn($f[$kind . '_phone'] ?? '') as $p) {
                    $this->add('phone', $p, $k, ['r' => 'contact', 'rel' => $rel, 'nm' => self::cut(trim($f[$nmField] ?? '', ' ,'), 60), 'o' => [(int) $oid]]);
                }
            }
            // foreign_number = the applicant's own additional number (872 of 982 equal the same order's own phone), not a contact
            foreach (self::phonesIn($f['foreign_number'] ?? '') as $p) {
                $this->addOwn($p, $k, 'დამატებითი ნომერი', $oid);
            }
        }
        unset($W);

        // old-CRM profile contacts (phone1..4 with the relation typed next to them)
        foreach ($this->q('SELECT customer_id, phone1, rel1, phone2, rel2, phone3, rel3, phone4, rel4 FROM crm_customer_profile') as $r) {
            foreach ($cidPersons[(string) $r['customer_id']] ?? [] as $person => $_) {
                for ($i = 1; $i <= 4; $i++) {
                    $rel = trim((string) ($r['rel' . $i] ?? ''));
                    foreach (self::phonesIn($r['phone' . $i]) as $p) {
                        $this->add('phone', $p, (string) $person, ['r' => 'contact', 'rel' => 'CRM პროფილი' . ($rel !== '' ? ': ' . self::cut($rel, 50) : ''), 'nm' => '']);
                    }
                }
            }
        }
        // CRM customer contacts (relation 'self' = the customer's own number)
        foreach ($this->q("SELECT customer_id, value, relation, label FROM crm_customer_contacts WHERE kind='phone' AND (active=1 OR active IS NULL)") as $r) {
            foreach ($cidPersons[(string) $r['customer_id']] ?? [] as $person => $_) {
                foreach (self::phonesIn($r['value']) as $p) {
                    if ($r['relation'] === 'self') {
                        $this->addOwn($p, (string) $person, 'CRM კონტაქტები');
                    } else {
                        $this->add('phone', $p, (string) $person, ['r' => 'contact', 'rel' => 'CRM: ' . ($r['relation'] ?? 'კონტაქტი'),
                            'nm' => self::cut((string) ($r['label'] ?? ''), 60)]);
                    }
                }
            }
        }

        // one website account used by several people
        foreach ($cidPersons as $cid => $ps) {
            foreach ($ps as $person => $_) {
                $this->add('account', (string) $cid, (string) $person, ['r' => 'own']);
            }
        }
        // e-mail
        foreach ($this->q("SELECT o.id order_id, o.customer_id, o.customer_email e FROM orders o WHERE o.customer_email IS NOT NULL AND o.customer_email<>''
                UNION ALL SELECT NULL, c.id, c.email FROM customers c WHERE c.email IS NOT NULL AND c.email<>''") as $r) {
            $e = self::normEmail($r['e']);
            if ($e === '') {
                continue;
            }
            $oid = $r['order_id'] === null ? '' : (string) $r['order_id'];
            $ps = isset($appPerson[$oid]) ? [$appPerson[$oid] => true] : ($cidPersons[(string) $r['customer_id']] ?? []);
            foreach ($ps as $person => $_) {
                $this->add('email', $e, (string) $person, ['r' => 'own']);
            }
        }
        // browser (first-party cookie id from the site's UTM sessions; only logged-in visits carry customer_id)
        foreach ($this->q("SELECT DISTINCT customer_id, browser_id FROM utm_sessions WHERE customer_id IS NOT NULL AND browser_id IS NOT NULL AND browser_id<>''") as $r) {
            foreach ($cidPersons[(string) $r['customer_id']] ?? [] as $person => $_) {
                $this->add('device', (string) $r['browser_id'], (string) $person, ['r' => 'own']);
            }
        }
        // address: residence (CRM profile, "fact") and delivery address -- weak, family members share it legitimately
        foreach ($cust as $k => $u) {
            foreach ([[$u['fact_addr'] ?? '', 'საცხოვრებელი'], [$u['ship_addr'] ?? '', 'მიწოდების']] as [$a, $src]) {
                foreach (preg_split('/\s*\|\s*|;\s*/u', (string) $a) ?: [] as $part) {
                    $n = self::normAddr($part);
                    if ($n !== '') {
                        $this->add('address', $n, (string) $k, ['r' => 'own', 'src' => $src, 'txt' => self::cut(trim($part), 90)]);
                    }
                }
            }
        }

        // ---------------- people ----------------
        $fraudApps = $regApps = [];
        foreach ($this->q("SELECT id, crm_reason_code rc, crm_reason r FROM orders WHERE crm_order_status=6") as $r) {
            $rc = (string) ($r['rc'] ?? '');
            if ($rc === '6' || preg_match('/ხიშნიკ|თაღლით/u', (string) ($r['r'] ?? ''))) {
                $fraudApps[(string) $r['id']] = true;
            }
            if ($rc === '1') {
                $regApps[(string) $r['id']] = true;
            }
        }

        $used = [];
        foreach ($this->keys as $m) {
            if (count($m) >= 2) {
                $used += $m;
            }
        }
        // Application assessment tab: every application of the last ~3 months -- its applicant is kept even when unlinked
        $rec = [];
        foreach ($this->q("SELECT o.id, o.crm_risk_status risk, o.crm_underwriter_status_id uw, COALESCE(o.crm_is_duplicate,0) dup,
                LEFT(REPLACE(REPLACE(REPLACE(COALESCE(o.crm_reason,''),CHAR(10),' '),CHAR(13),' '),CHAR(9),' '),200) reason,
                LEFT(REPLACE(REPLACE(REPLACE(COALESCE(ad.field_value,''),CHAR(10),' '),CHAR(13),' '),CHAR(9),' '),300) comment,
                COALESCE(NULLIF(TRIM(CONCAT(COALESCE(u.first_name,''),' ',COALESCE(u.last_name,''))),''),'') manager,
                DATE_FORMAT(o.created_at,'%H:%i') tm
                FROM orders o LEFT JOIN crm_users u ON u.id=o.crm_sales_manager_id
                LEFT JOIN volta_application_data ad ON ad.order_id=o.id AND ad.field_code='comment'
                WHERE o.created_at >= CURDATE() - INTERVAL 92 DAY") as $r) {
            $id = (string) $r['id'];
            if (isset($appPerson[$id]) && !isset($rec[$id])) {
                $rec[$id] = $r;
                $used[$appPerson[$id]] = true;
            }
        }
        // Black List tab (2026-12-09): every bad client is kept too, linked or not -- overdue 30+ days now or ever, or a
        // fraud rejection (criteria on the page)
        $black = [];
        foreach ($cust as $k => $c) {
            if (self::f0($c['cur_dpd']) >= 30 || self::f0($c['max_delay']) >= 30) {
                $black[(string) $k] = true;
            }
        }
        foreach ($fraudApps as $id => $_) {
            if (isset($appPerson[$id])) {
                $black[$appPerson[$id]] = true;
            }
        }
        $used += $black;
        // workplace clusters (2026-12-14): the page groups people by employer, so everyone with a workplace is kept
        foreach ($cust as $k => $c) {
            if (trim((string) $c['work_place']) !== '') {
                $used[(string) $k] = true;
            }
        }
        $people = array_map('strval', array_keys($used));
        sort($people, SORT_STRING);
        $pidx = array_flip($people);

        $oById = [];
        $appsOf = [];
        $fr = $rg = [];
        foreach ($O as $i => $o) {
            $oById[$o['id']] = $i;
            if (!isset($pidx[$o['key']])) {
                continue;
            }
            $appsOf[$o['key']][] = $i;
            if (isset($fraudApps[$o['id']])) {
                $fr[$o['key']] = ($fr[$o['key']] ?? 0) + 1;
            }
            if (isset($regApps[$o['id']])) {
                $rg[$o['key']] = ($rg[$o['key']] ?? 0) + 1;
            }
        }

        $P = [];
        foreach ($people as $p) {
            $c = $cust[$p];
            $cases = $appsOf[$p] ?? [];
            usort($cases, fn ($a, $b) => [$O[$b]['created'] ?? -1, (int) $O[$b]['id']] <=> [$O[$a]['created'] ?? -1, (int) $O[$a]['id']]);
            $P[] = [
                $c['key_type'] === 'პირადი ნომერი' ? $p : '', (string) $c['name'], '',   // phones: the page derives them from 'nums'
                (int) $c['apps_n'], (int) $c['loans_n'], (int) $c['active_n'], self::f0($c['active_outstanding']),
                self::f0($c['cur_dpd']), self::f0($c['max_delay']), (int) $c['rejected_n'], $fr[$p] ?? 0, $rg[$p] ?? 0,
                self::cut((string) $c['work_place'], 60), self::cut((string) ($c['fact_addr'] !== '' ? $c['fact_addr'] : $c['ship_addr']), 90),
                self::ymd($c['last_app']),
                array_map(fn ($i) => [(int) $O[$i]['id'], self::ymd($O[$i]['created']), ctype_digit($O[$i]['st']) ? (int) $O[$i]['st'] : 0], $cases),
                // only where it names the police or the army: it decides for a vague workplace
                preg_match(self::POS_RE, (string) $c['position']) ? self::cut((string) $c['position'], 40) : '',
            ];
        }
        unset($appsOf);

        // every number on the person's applications, linked or not: [number, 1 own / 0 contact, index into RELS, name]
        $relIx = [];
        $numsOf = [];
        foreach ($this->keys as $tk => $m) {
            [$t, $v] = explode("\x1F", $tk, 2);
            if ($t !== 'phone') {
                continue;
            }
            foreach ($m as $person => $r) {
                if (isset($pidx[$person])) {
                    $rl = (string) ($r['rel'] ?? '');
                    $relIx[$rl] ??= count($relIx);
                    $numsOf[$person][] = [$v, ($r['r'] ?? '') === 'own' ? 1 : 0, $relIx[$rl], self::cut((string) ($r['nm'] ?? ''), 40)];
                }
            }
        }
        $recentPeople = [];
        foreach ($rec as $id => $_) {
            $recentPeople[$appPerson[$id]] = true;
        }
        foreach ($people as $i => $p) {
            $ns = array_values(array_filter($numsOf[$p] ?? [], fn ($x) => $x[1] === 1 || isset($recentPeople[$p]) || isset($black[$p])));
            usort($ns, fn ($a, $b) => [$b[1], $a[0]] <=> [$a[1], $b[0]]);
            $P[$i][] = array_slice($ns, 0, 20);
        }
        unset($numsOf);

        $linked = [];
        foreach ($this->keys as $tk => $m) {
            if (count($m) >= 2) {
                [$t, $v] = explode("\x1F", $tk, 2);
                $linked[] = [$t, $v, $m];
            }
        }
        usort($linked, fn ($a, $b) => [$a[0], -count($a[2])] <=> [$b[0], -count($b[2])]);
        $K = [];
        foreach ($linked as [$t, $v, $m]) {
            $mem = [];
            foreach ($m as $person => $r) {
                $os = $r['o'] ?? [];
                rsort($os);
                $mem[] = [$pidx[$person], ($r['r'] ?? '') === 'own' ? 1 : 0, (string) ($r['rel'] ?? $r['src'] ?? ''), (string) ($r['nm'] ?? $r['txt'] ?? ''), array_slice($os, 0, 3)];
            }
            if ($t === 'address') {
                $first = reset($m);
                $v = (string) ($first['txt'] ?? $v);
            }
            $K[] = [$t, $v, count($m) > self::HUB[$t] ? 1 : 0, $mem];
        }
        unset($linked);
        $this->keys = [];

        $prodIx = $manIx = [];
        $R = [];
        foreach ($rec as $id => $r) {
            $a = $O[$oById[$id]];
            $pr = self::cut((string) $a['product'], 70);
            $prodIx[$pr] ??= count($prodIx);
            $man = (string) ($r['manager'] ?? '');
            $manIx[$man] ??= count($manIx);
            $R[] = [(int) $id, self::ymd($a['created']), ctype_digit($a['st']) ? (int) $a['st'] : 0, $pidx[$appPerson[$id]],
                self::f0($a['price']), $prodIx[$pr], ctype_digit($a['rc']) ? (int) $a['rc'] : 0,
                (string) ($r['risk'] ?? ''), (string) ($r['uw'] ?? ''), (string) $r['dup'] === '1' ? 1 : 0,
                (string) ($r['reason'] ?? ''), in_array((string) $r['comment'], ['NULL', 'null'], true) ? '' : (string) $r['comment'],
                $manIx[$man], (string) ($r['tm'] ?? '')];   // created_at is stored in Tbilisi time
        }
        usort($R, fn ($a, $b) => [$b[1], $b[13], $b[0]] <=> [$a[1], $a[13], $a[0]]);

        $now = new \DateTimeImmutable('now', new \DateTimeZone('Asia/Tbilisi'));
        return ['generatedAt' => $now->format('Y-m-d H:i'), 'hub' => self::HUB, 'rels' => array_map('strval', array_keys($relIx)),
            'pcols' => self::PCOLS, 'people' => $P, 'keys' => $K, 'rcols' => self::RCOLS, 'apps' => $R,
            'products' => array_map('strval', array_keys($prodIx)), 'managers' => array_map('strval', array_keys($manIx))];
    }

    /** Writes the build as one script (window.CLU_DATA = {...}) into $dir; data.php serves it behind the password. */
    public static function writeScript(array $data, string $dir): void
    {
        if (!is_dir($dir) && !mkdir($dir, 0700, true) && !is_dir($dir)) {
            throw new \RuntimeException('cannot create ' . $dir);
        }
        $json = json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_HEX_TAG | JSON_INVALID_UTF8_SUBSTITUTE);
        if ($json === false) {
            throw new \RuntimeException('json_encode: ' . json_last_error_msg());
        }
        $js = 'window.CLU_DATA=' . $json . ";\n";
        unset($json);
        if (file_put_contents($dir . '/data.js', $js) === false) {
            throw new \RuntimeException('cannot write ' . $dir . '/data.js');
        }
        // gzip copy for data.php (the live page fetches a build about every minute)
        if (function_exists('gzencode')) {
            $gz = gzencode($js, 6);
            if ($gz !== false) {
                @file_put_contents($dir . '/data.js.gz', $gz);
            }
        }
    }

    private function add(string $t, string $v, string $person, array $role): void
    {
        if ($v === '' || $person === '') {
            return;
        }
        $tk = $t . "\x1F" . $v;
        $cur = $this->keys[$tk][$person] ?? null;
        if ($cur === null || (($cur['r'] ?? '') !== 'own' && ($role['r'] ?? '') === 'own')) {   // 'own' wins over 'contact'
            $this->keys[$tk][$person] = $role;
        } elseif (($cur['r'] ?? '') === ($role['r'] ?? '') && !empty($role['o'])) {
            // same role seen on another application: remember every case id the number was given on (2026-12-09: the
            // page shows pid + case id next to each linked person so they can be identified)
            foreach ($role['o'] as $o) {
                if (!in_array($o, $this->keys[$tk][$person]['o'] ?? [], true)) {
                    $this->keys[$tk][$person]['o'][] = $o;
                }
            }
        }
    }

    private function addOwn(string $p, string $person, string $src, $oid = null): void
    {
        $this->add('phone', $p, $person, ['r' => 'own', 'rel' => $src, 'o' => $oid ? [(int) $oid] : []]);
    }

    private function q(string $sql): array
    {
        if ($this->tick !== null) {
            ($this->tick)();
        }
        return $this->pdo->query($sql)->fetchAll(PDO::FETCH_ASSOC);
    }

    /** every Georgian mobile number typed in a field (some fields hold 'მამა, 5xx…' or two numbers) */
    private static function phonesIn($v): array
    {
        $out = [];
        if ($v === null || $v === '') {
            return $out;
        }
        preg_match_all('/(*UCP)\d[\d\s\-]{7,15}\d/u', str_replace('+', ' ', (string) $v), $m);
        foreach ($m[0] as $d) {
            $d = preg_replace('/\D/', '', $d);
            if (str_starts_with($d, '995')) {
                $d = substr($d, 3);
            }
            if (strlen($d) === 9 && $d[0] === '5' && count(array_unique(str_split(substr($d, 1)))) > 2
                && !in_array($d, ['512345678', '598765432', '501234567'], true)) {
                $out[] = $d;
            }
        }
        return $out;
    }

    private static function normEmail($e): string
    {
        $e = strtolower(trim((string) $e));
        if (!str_contains($e, '@') || str_ends_with($e, '@volta.ge') || preg_match('/^(test|no|none|noemail|example)@/', $e)) {
            return '';
        }
        return $e;
    }

    private static function normAddr($a): string
    {
        $a = self::lower((string) $a);
        $a = preg_replace('/(ქ\.|ქალაქი|ქუჩა|ქ |გამზ\.|გამზირი|ბინა|ბ\.|კორპ\.|კორპუსი|სართ\.|სართული|შენობა|N|№|#)/u', ' ', $a);
        $a = preg_replace('/[^0-9a-zა-ჰ]+/u', '', (string) $a);
        return (preg_match('/\d/', (string) $a) && preg_match_all('/./su', (string) $a) >= 12) ? (string) $a : '';
    }

    /** lowercase like Python's str.lower() for what matters here: ASCII + Georgian Mtavruli capitals (U+1C90-U+1CBF ->
     *  U+10D0-U+10FF), which old forms sometimes use (no mbstring on the server) */
    private static function lower(string $s): string
    {
        static $map = null;
        if ($map === null) {
            $map = [];
            for ($i = 0; $i <= 0x2F; $i++) {
                $map[json_decode(sprintf('"\u%04x"', 0x1C90 + $i))] = json_decode(sprintf('"\u%04x"', 0x10D0 + $i));
            }
        }
        return strtr(strtolower($s), $map);
    }

    /** first $n characters (UTF-8; the server has no mbstring) */
    private static function cut(string $s, int $n): string
    {
        return preg_match('/^.{0,' . $n . '}/su', $s, $m) ? $m[0] : $s;
    }

    private static function f0($x): int
    {
        return is_numeric($x) ? (int) round((float) $x) : 0;
    }

    private static function ymd(?int $day): string
    {
        return $day === null ? '' : gmdate('Y-m-d', $day * 86400);
    }
}
