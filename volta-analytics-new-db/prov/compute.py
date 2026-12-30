"""NBG provision statement (2026-12-08) — month-end classification of the instalment book under NBG order 142/04
(microfinance organisations, Annex 1, unsecured = "საბლანკო" column) and the resulting required reserve.

Point-in-time reconstruction for every month-end D:
  book      = the Portfolio tab's book: disbursed by the end of D, not closed by then (closed_at > D)
  balance_D = remaining balance today + principal paid after D (the Portfolio tab's balance rule, so totals tie to pf_frozen)
  schedule  = the schedule in force on D: rows of today's schedule, except a loan restructured in the CRM after D, whose
              replaced rows come back from the request's previous_schedule (rows created by the restructuring are dropped)
  DPD_D     = days from the oldest instalment not covered by payments made by D (payment-vs-schedule waterfall,
              same as Collections Monthly) to D
Rules applied on top of the pure DPD band (each shown separately):
  borrower  — Art. 3(4): all claims of one borrower get one category (the worst); borrower = personal number (Customer 360)
  restr     — Art. 4(7): a restructured loan is classified negatively: at least "watch" (10%) for 6 months after the
              restructuring, and while it is overdue (CRM requests from 2026-09 + legacy "new schedule" rebuilds)
  cure      — Art. 4(9): a loan only moves to a better category after 6 consecutive payments: modelled as the worst
              category of the current and previous 5 month-ends
Output: prov_data.json (aggregates only, no PII)."""
import json, pickle, csv, subprocess, sys, bisect
from collections import defaultdict
from datetime import date, timedelta
from pathlib import Path
HERE = Path(__file__).resolve().parent
import os
DATA = Path(os.environ.get('NBG_DIR', r'C:\Users\Lenovo\Desktop\Volta_Waybills\nbg_provision'))   # extracts (local, never git)
csv.field_size_limit(10**9)

def tsv(fn):
    with open(DATA / fn, encoding='utf-8') as f:
        r = csv.reader(f, delimiter='\t', quoting=csv.QUOTE_NONE); h = next(r)
        return [dict(zip(h, row)) for row in r]
N = lambda v: None if v in ('NULL', '', None) else v
D0 = date(1970, 1, 1)
dn = lambda s: (date.fromisoformat(s[:10]) - D0).days
ds = lambda n: (D0 + timedelta(days=n)).isoformat()
TODAY = (DATA / 'today.txt').read_text().strip()

# ---- month-ends: from 2025-07 (the cure rule looks back 5 month-ends before Jan 2026) to the last closed month, + today
def month_ends(first, today):
    out = []; y, m = first
    while True:
        nm = date(y + (m == 12), m % 12 + 1, 1); end = nm - timedelta(days=1)
        if end.isoformat() >= today: break
        out.append(end.isoformat()); y, m = nm.year, nm.month
    return out
ENDS = month_ends((2025, 7), TODAY)
POINTS = ENDS + [TODAY]                    # last point = today (current month, MTD, live)
PD = [dn(p) for p in POINTS]

book = tsv('book.tsv')
sched = defaultdict(list)
for r in tsv('sched.tsv'):
    sched[int(r['installment_id'])].append((dn(r['schedule_date']), float(r['schedule_amount']), float(r['paid_amount']), r['created_at']))
pays = defaultdict(list)
for r in tsv('pays.tsv'):
    amt, pr, pen = float(r['amount']), float(r['pr']), float(r['pen'])
    pays[int(r['installment_id'])].append((dn(r['payment_date']), pr if pr > 0 else (0 if pen > 0 else amt), pr))
restr = defaultdict(list)                  # loan -> [(decided day, decided_at, previous rows)]
for r in tsv('restr.tsv'):
    prev = [(dn(x['schedule_date']), float(x['schedule_amount'])) for x in json.loads(r['previous_schedule'] or '[]')]
    restr[int(r['installment_id'])].append((dn(r['decided_at']), r['decided_at'], prev))
penBy = defaultdict(dict)                  # snapshot date -> {loan: accrued unpaid penalty}; never part of the balance
for r in tsv('pen.tsv'):
    penBy[r['snapshot_date']][int(r['order_id'])] = float(r['penalty'])
restr_days = defaultdict(list)             # every restructuring date (CRM + legacy) for the Art. 4(7) rule
for lid, rs in restr.items(): restr_days[lid] += [d for d, _, _ in rs]
legacy = (HERE.parent / 'coll_restr_legacy.tsv').read_text(encoding='utf-8').splitlines()   # frozen legacy restructurings (Restructured Installments tab)
for line in legacy[1:]:
    c = line.split('\t'); restr_days[int(c[0])].append(dn(c[1]))

# ---- borrower = personal number (Customer 360 key) of the loan's application; fallback customer id, then the loan itself
C360 = Path(r'C:\Users\Lenovo\Desktop\Volta_Waybills\customer360\c360.pkl')   # local Customer 360 build (PII): only order id -> person key is read
c360 = pickle.load(open(C360, 'rb')) if C360.is_file() else {'apps': {'id': [], 'key': []}}
if not C360.is_file(): print('WARNING: c360.pkl missing, borrower = customer id')
keyOf = {}
for i, k in zip(c360['apps']['id'], c360['apps']['key']):
    k = str(k or '')
    if len(k) == 11 and k.isdigit() and len(set(k)) > 2: keyOf[int(i)] = k

# Annex 1 columns: secured (LTV within limits), not firmly secured, unsecured ("blank" — Volta's real case; the other two are what-ifs)
RATES = {'blank':   {'d0': 0, 'd31': .30, 'd61': .50, 'd91': .50, 'd121': 1.0, 'd151': 1.0, 'd181': 1.0},
         'unsec':   {'d0': 0, 'd31': .10, 'd61': .30, 'd91': .30, 'd121': .50, 'd151': .50, 'd181': 1.0},
         'secured': {'d0': 0, 'd31': .10, 'd61': .10, 'd91': .30, 'd121': .30, 'd151': .50, 'd181': 1.0}}
RATE = RATES['blank']
BANDS = list(RATE)
def band(d): return 'd0' if d <= 30 else 'd31' if d <= 60 else 'd61' if d <= 90 else 'd91' if d <= 120 else 'd121' if d <= 150 else 'd151' if d <= 180 else 'd181'
CATS = [0, .10, .30, .50, 1.0]             # standard / watch / substandard / doubtful / loss

# ---- per loan, per point: balance, principal-basis balance, DPD, restructured flag
loans = {}
for b in book:
    lid = int(b['id']); disb = dn(b['disb']); closed = N(b['closed_at']); closed = dn(closed) if closed else None
    rows = sched.get(lid, [])
    rem_now = sum(a - p for _, a, p, _ in rows) if rows else float(b['gt'] or 0)
    tot = sum(a for _, a, _, _ in rows); adv = float(b['adv']); price = float(b['price'] or 0)
    contract = tot + adv if (rows and tot + adv <= price + 0.01) else (tot if rows else price)
    full = tot + adv if rows else price          # the whole amount the customer pays, advance included (sales line only; the balance never holds the advance)
    ratio = min(1.0, price / contract) if contract > 0 and price > 0 else 1.0
    ps = pays.get(lid, [])
    pd_ = [p[0] for p in ps]; cov = []; prc = []; c1 = c2 = 0
    for _, c, pr in ps: c1 += c; c2 += pr; cov.append(c1); prc.append(c2)
    pr_total = c2
    rs = restr.get(lid, [])
    pts = {}
    for i, D in enumerate(PD):
        if disb > D or (closed is not None and closed <= D): continue
        q = bisect.bisect_right(pd_, D)
        paid_by = cov[q - 1] if q else 0.0
        bal = max(0.0, rem_now + pr_total - (prc[q - 1] if q else 0.0))
        # schedule in force on D
        later = [r for r in rs if r[0] > D]
        if later:
            first = later[0]
            srows = sorted([(d, a) for d, a, _, c in rows if c < first[1]] + first[2])
        else:
            srows = sorted((d, a) for d, a, _, _ in rows)
        dpd = 0; run = 0.0
        for d, a in srows:
            run += a
            if run > paid_by + 0.01:
                if d < D: dpd = D - d
                break
        rd = [x for x in restr_days.get(lid, []) if x <= D]
        rflag = bool(rd) and (D - max(rd) < 183 or dpd > 0)
        pts[i] = (bal, bal * ratio, dpd, rflag)
    loans[lid] = dict(key=keyOf.get(lid) or (('C' + b['cid']) if b['cid'] not in ('0', 'NULL') else ('L' + str(lid))), pts=pts,
                      wo=(b['ct'] == '2'), closed=closed, rem_close=rem_now + pr_total - (prc[bisect.bisect_right(pd_, closed) - 1] if closed is not None and bisect.bisect_right(pd_, closed) else 0.0) if closed is not None else 0,
                      ratio=ratio, pd=pd_, prc=prc, disb=disb, full=full, adv=adv if rows else 0.0, price=price, cancelled=(b['ct'] == '18'))

def lift(c):  # smallest NBG category >= c
    return min(x for x in CATS if x >= c - 1e-9)

# ---- the three adjustments, cumulatively: pure DPD -> + cure (loan) -> + restructured (loan) -> + borrower (worst), per Annex 1 column
res = []
for i, P in enumerate(POINTS):
    agg = {k: dict(n=0, bal=0.0, pri=0.0) for k in BANDS}
    tot = dict(n=0, bal=0.0, pri=0.0)
    live = [(lid, L) for lid, L in loans.items() if i in L['pts']]
    for lid, L in live:
        bal, pri, dpd, rflag = L['pts'][i]
        a = agg[band(dpd)]; a['n'] += 1; a['bal'] += bal; a['pri'] += pri
        tot['n'] += 1; tot['bal'] += bal; tot['pri'] += pri
    # loans with nothing overdue on that day (days past due = 0): the Portfolio Analyze bucket table splits 0-30 by it
    nd = [L['pts'][i] for _, L in live if not L['pts'][i][2]]
    cur = [len(nd), round(sum(x[0] for x in nd), 2), round(sum(x[1] for x in nd), 2)]
    byCol = {}
    for col, RT in RATES.items():
        per = {}
        for lid, L in live:
            bal, pri, dpd, rflag = L['pts'][i]
            c_pure = RT[band(dpd)]
            # cure: worst pure category over this and the previous 5 month-ends (only month-end points look back)
            back = [L['pts'][j][2] for j in range(max(0, i - 5), i) if j in L['pts'] and j < len(ENDS)]
            c_cure = max([c_pure] + [RT[band(x)] for x in back])
            c_restr = max(c_cure, .10) if rflag else c_cure
            per[lid] = (bal, pri, c_pure, c_cure, c_restr)
        worst = defaultdict(float)
        for lid, v in per.items(): worst[loans[lid]['key']] = max(worst[loans[lid]['key']], v[4])
        R = {k: [0.0, 0.0] for k in ('pure', 'cure', 'restr', 'borrower')}        # [gross base, principal base]
        catT = {c: dict(n=0, bal=0.0, pri=0.0) for c in CATS}
        nAdj = dict(cure=0, restr=0, borrower=0)
        for lid, (bal, pri, cp, cc, cr) in per.items():
            cb = lift(worst[loans[lid]['key']])
            for k, c in (('pure', cp), ('cure', cc), ('restr', cr), ('borrower', cb)):
                R[k][0] += bal * c; R[k][1] += pri * c
            nAdj['cure'] += cc > cp; nAdj['restr'] += cr > cc; nAdj['borrower'] += cb > cr
            t = catT[cb]; t['n'] += 1; t['bal'] += bal; t['pri'] += pri
        byCol[col] = dict(reserve={k: [round(v[0], 2), round(v[1], 2)] for k, v in R.items()},
                          cats={str(c): [v['n'], round(v['bal'], 2), round(v['pri'], 2)] for c, v in catT.items()}, adjN=nAdj)
    # write-offs (crm_close_type 2) and recoveries on written-off loans within the period (month, or MTD for today)
    lo = dn(POINTS[i - 1]) if i else -10**9; hi = PD[i]
    wo = dict(n=0, bal=0.0, pri=0.0); rec = [0.0, 0.0]
    for lid, L in loans.items():
        if L['wo'] and L['closed'] is not None and lo < L['closed'] <= hi:
            wo['n'] += 1; wo['bal'] += L['rem_close']; wo['pri'] += L['rem_close'] * L['ratio']
        if L['wo'] and L['closed'] is not None:
            a = bisect.bisect_right(L['pd'], max(lo, L['closed'])); b2 = bisect.bisect_right(L['pd'], hi)
            if b2 > a:
                v = L['prc'][b2 - 1] - (L['prc'][a - 1] if a else 0.0); rec[0] += v; rec[1] += v * L['ratio']
    dis = [0, 0.0, 0.0, 0.0]                      # loans sold in the period: n, full amount, product price, advance paid on them
    for L in loans.values():
        if not L['cancelled'] and lo < L['disb'] <= hi: dis[0] += 1; dis[1] += L['full']; dis[2] += L['price']; dis[3] += L['adv']
    # movement between DPD bands from the previous month-end, the input of the 2027 forecast (2026-12-24):
    # m[base][from][to] = balance at this month-end of loans that sat in band `from` a month earlier (repaid / closed loans
    # drop out); a loan written off in between counts as if it had stayed on the book one more month, because the forecast
    # assumes no write-offs. nw = balance at this month-end of the loans disbursed during the month (later-cancelled ones too:
    # they are on the book now and leave next month as closed). base: 0 gross, 1 principal
    flow = None
    if i:                                         # today too: the page uses December 2026 before it closes (2026-12-30)
        M = [[[0.0] * len(BANDS) for _ in BANDS] for _ in (0, 1)]; base = [[0.0] * len(BANDS) for _ in (0, 1)]; nw = [0.0, 0.0]
        for L in loans.values():
            if i - 1 in L['pts']:
                bal0, pri0, dpd0, _ = L['pts'][i - 1]; a = BANDS.index(band(dpd0))
                base[0][a] += bal0; base[1][a] += pri0
                if i in L['pts']:
                    bal, pri, dpd, _ = L['pts'][i]; c = BANDS.index(band(dpd)); M[0][a][c] += bal; M[1][a][c] += pri
                elif L['wo'] and L['closed'] is not None and lo < L['closed'] <= hi:
                    c = BANDS.index(band(dpd0 + hi - lo)); M[0][a][c] += bal0; M[1][a][c] += pri0
            if lo < L['disb'] <= hi and i in L['pts']:
                nw[0] += L['pts'][i][0]; nw[1] += L['pts'][i][1]
        flow = dict(m=[[[round(v) for v in row] for row in M[b]] for b in (0, 1)], b=[[round(v) for v in base[b]] for b in (0, 1)], nw=[round(v) for v in nw])
    snap = TODAY if P == TODAY else (date.fromisoformat(P) + timedelta(days=1)).isoformat()
    pen = None
    if snap in penBy:
        pen = dict(n=0, total=0.0, bands={k: 0.0 for k in BANDS})
        for lid, L in live:
            v = penBy[snap].get(lid, 0.0)
            if v: pen['n'] += 1; pen['total'] += v; pen['bands'][band(L['pts'][i][2])] += v
        pen = dict(n=pen['n'], total=round(pen['total'], 2), bands={k: round(v, 2) for k, v in pen['bands'].items()})
    res.append(dict(d=P, cur=cur, pen=pen, flow=flow, live=(P == TODAY), disb=[dis[0], round(dis[1], 2), round(dis[2], 2), round(dis[3], 2)], bands={k: [v['n'], round(v['bal'], 2), round(v['pri'], 2)] for k, v in agg.items()},
                    total=[tot['n'], round(tot['bal'], 2), round(tot['pri'], 2)], cols=byCol,
                    wo=[wo['n'], round(wo['bal'], 2), round(wo['pri'], 2)], rec=[round(rec[0], 2), round(rec[1], 2)]))

out = dict(generatedAt=TODAY, rates=RATES, points=res)
(DATA / 'prov_data.json').write_text(json.dumps(out, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
for r in res:
    if r['d'] < '2025-12': continue
    print(r['d'], 'n', r['total'][0], 'pri', round(r['total'][2]), '| req blank/unsec/secured', *[round(r['cols'][c]['reserve']['borrower'][1]) for c in RATES], '| wo', r['wo'][0], round(r['wo'][2]))
