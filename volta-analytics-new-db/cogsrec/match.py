"""Finance > Sales/COGS Reconciliation (CRM <-> Oris), 2026-12-25: links every 2026 CRM sale of Sales Monthly to its sales
document in the Oris accounting copy and compares the sales amount and the cost of goods.

Population = SALES_JSON.drill of the target page (the very lines Sales Monthly adds up), one row per application.
Oris sales document = one document number (WIRING.DOC, else the operation TREE_POINT; the cost of a sale is often a
separate operation under the same number): revenue 6 1 + VAT 3 3 30, cost 7 2 per posting month, buyer = the 1 4 10 sub-account -> Too.INDCODE. There is no shared order number, so a sale is linked by the buyer's ID, the amount
(incl. VAT) and the date (+-45 days; an exact amount may be booked up to 120 days late). CRM cost is VAT-inclusive, Oris cost is net: Oris x 1.18 is compared (x 1.00 where
that is what matches, i.e. a supplier without VAT). Buyer IDs stay in this process: the output holds no personal data.

RS.ge (the revenue service) side: the sales waybill of an application is found by its number (the Oris document number
is the waybill number), otherwise by buyer, amount and date like the Oris document; return waybills follow their sale."""
import json, re, sys
from collections import defaultdict
from datetime import date
from itertools import combinations

VAT = 1.18
MATCH_DAYS = 45
LATE_DAYS = 120         # a sale booked late: same buyer and exact amount, up to 120 days after the sale (last pass)
S_FOUND, S_CRM_MISSING, S_ORIS_NOCOST, S_NO_ORIS, S_REVERSED, S_PENDING = range(6)   # found = compared on the page
R_OTHER_STATUS, R_OTHER_AMOUNT, R_LEGAL, R_NOT_IN_CRM, R_NO_REVENUE, R_NO_BUYER, R_ADJUSTMENT = range(7)
SALE_STATUSES = (5, 99, 18)


def dn(s):
    return date.fromisoformat(str(s)[:10]).toordinal()


def close(a, b, rel=0.01, abs_=2.0):
    return abs(a - b) <= max(abs_, rel * max(abs(a), abs(b)))


def add(into, costs):
    for month, v in costs.items():
        into[month] = into.get(month, 0.0) + v


def add_rev(into, rev):
    for month, (gross, net) in rev.items():
        cur = into.setdefault(month, [0.0, 0.0])
        cur[0] += gross
        cur[1] += net


def oris_docs(con, first):
    """one dict per Oris document with revenue or cost of goods dated from `first` on"""
    pin = {str(p).strip(): str(i).strip() for p, i in con.execute('select POINT, INDCODE from "Too"') if p is not None and i}
    stock = {str(p).strip(): str(n).strip() for p, n in con.execute("select POINT, NAME from STOCK where POINT<>''")}
    docs = {}
    q = ("select TREE_POINT, DOC, DATE, DEBET, KREDIT, MONEY from WIRING where DATE>=? and "
         "(KREDIT like '6 1%' or DEBET like '6 1%' or KREDIT like '3 3 30%' or DEBET like '3 3 30%' or DEBET like '7 2%' or KREDIT like '7 2%')")
    for tp, doc, d, deb, kre, money in con.execute(q, (first,)):
        deb, kre, money, doc, d = str(deb or ''), str(kre or ''), float(money or 0), str(doc or '').strip(), str(d)[:10]
        if deb.startswith('5') or kre.startswith('5'):     # period closing
            continue
        key = doc or 'tp%s' % tp
        x = docs.get(key)
        if x is None:
            x = docs[key] = dict(doc=doc, d=d, sale_d=None, pos=0.0, neg=0.0, cost={}, rev={}, pid=None, items=[], reversed=False)
        x['d'] = min(x['d'], d)
        buyer_acc = None
        month = d[:7]
        if kre.startswith('6 1') or (kre.startswith('3 3 30') and deb.startswith('1 4')):
            x['pos'] += money
            add_rev(x['rev'], {month: (money, money if kre.startswith('6 1') else 0.0)})
            buyer_acc = deb
            if kre.startswith('6 1') and money > 0:
                x['sale_d'] = min(x['sale_d'] or d, d)
        elif deb.startswith('6 1') or (deb.startswith('3 3 30') and kre.startswith('1 4')):
            x['neg'] += money
            add_rev(x['rev'], {month: (-money, -money if deb.startswith('6 1') else 0.0)})
            buyer_acc = kre
        if deb.startswith('7 2'):
            x['cost'][month] = x['cost'].get(month, 0.0) + money
            if kre.startswith('1 6'):
                name = stock.get(kre.split()[-1])
                if name and name not in x['items']:
                    x['items'].append(name)
        if kre.startswith('7 2'):
            x['cost'][month] = x['cost'].get(month, 0.0) - money
        if buyer_acc and buyer_acc.startswith('1 4 10'):
            code = buyer_acc.split()[-1]
            x['pid'] = pin.get(code) or pin.get(code.lstrip('0')) or x['pid']
    for x in docs.values():
        x['d'] = x['sale_d'] or x['d']
        x['net'] = sum(x['cost'].values())
        if x['pos'] > 0.005 and x['neg'] >= 0.99 * x['pos']:        # sold and reversed under one number
            x['reversed'] = True
    return list(docs.values())


def returned(c):
    """the whole application was returned (cancelled) in CRM"""
    return c['qty'] > 0 and c['ret'] >= c['qty']


def link(cases, docs, by_pid, fresh=None):
    """Every document goes to at most one application. A sale that stands in CRM comes before a returned one: when a sale is
    cancelled and entered again, the document belongs to the new application. A returned sale takes a reversed document first,
    and otherwise only what no standing sale needs. A sale from day `fresh` on is newer than the books: a document dated before it
    belongs to another sale (`too_early`)."""
    def too_early(c, x):
        return fresh is not None and c['day'] >= fresh and dn(x['d']) < c['day']

    taken_case, taken_doc = {}, {}
    back, live = [c for c in cases if returned(c)], [c for c in cases if not returned(c)]
    undone = {p: [k for k in ks if docs[k].get('reversed')] for p, ks in by_pid.items()}
    _passes(back, docs, undone, taken_case, taken_doc, (0.01,), MATCH_DAYS, too_early)
    for group in (live, back):
        _passes(group, docs, by_pid, taken_case, taken_doc, (0.01,), MATCH_DAYS, too_early)
        pair_split(group, docs, by_pid, taken_case, taken_doc, too_early)
        pair_late(group, docs, by_pid, taken_case, taken_doc)
        _passes(group, docs, by_pid, taken_case, taken_doc, (0.30,), MATCH_DAYS, too_early)      # approximate, after everything exact
    return taken_case, taken_doc


def pair_late(cases, docs, by_pid, taken_case, taken_doc):
    """what is still free on both sides: same buyer, exact amount (0.1%), booked up to LATE_DAYS after the sale,
    as one document or in parts that add up to the sale (1 GEL)"""
    _passes(cases, docs, by_pid, taken_case, taken_doc, (0.001,), LATE_DAYS, lambda c, x: dn(x['d']) < c['day'])
    for c in cases:
        if c['key'] in taken_case or not c['pid']:
            continue
        free = sorted((k for k in by_pid.get(c['pid'], ()) if k not in taken_doc and 0 <= dn(docs[k]['d']) - c['day'] <= LATE_DAYS),
                      key=lambda k: docs[k]['d'])[:5]
        hit = next((ks for size in range(2, len(free) + 1) for ks in combinations(free, size)
                    if any(abs(sum(docs[k]['pos'] for k in ks) - a) <= 1 for a in c['amounts'])), None)
        if hit:
            taken_case[c['key']] = dict(docs=list(hit), weak=False)
            for k in hit:
                taken_doc[k] = c['key']


def _passes(cases, docs, by_pid, taken_case, taken_doc, tols, days, too_early):
    for tol in tols:
        cand = []
        for c in cases:
            if c['key'] in taken_case or not c['pid'] or not c['amounts']:
                continue
            for k in by_pid.get(c['pid'], ()):
                x = docs[k]
                gap = abs(dn(x['d']) - c['day'])
                if k in taken_doc or gap > days or too_early(c, x):
                    continue
                gross = x['pos']
                rel = min(abs(gross - a) / a for a in c['amounts'])
                if rel <= tol:
                    cand.append((bool(x.get('reversed')), gap // 7, rel, gap, c['day'], str(c['key']), c, k))   # a document in force first
        for *_, c, k in sorted(cand, key=lambda t: t[:6]):
            if c['key'] not in taken_case and k not in taken_doc:
                taken_case[c['key']] = dict(docs=[k], weak=tol > 0.01)
                taken_doc[k] = c['key']


def pair_split(cases, docs, by_pid, taken_case, taken_doc, too_early):
    """one application booked as several Oris documents (their sum equals the sale)"""
    for c in cases:
        if c['key'] in taken_case or not c['pid']:
            continue
        free = sorted((k for k in by_pid.get(c['pid'], ()) if k not in taken_doc and abs(dn(docs[k]['d']) - c['day']) <= MATCH_DAYS and not too_early(c, docs[k])),
                      key=lambda k: abs(dn(docs[k]['d']) - c['day']))[:8]
        for size in (2, 3, len(free)):
            if size < 2 or size > len(free):
                continue
            ks = free[:size]
            total = sum(docs[k]['pos'] for k in ks)
            if any(close(total, a) for a in c['amounts']):
                taken_case[c['key']] = dict(docs=ks, weak=False)
                for k in ks:
                    taken_doc[k] = c['key']
                break


def wb_key(n):
    d = re.sub(r'\D', '', n or '')
    return d.lstrip('0') or d


def cancelled_waybills(wb):
    """{sale waybill: the return waybill that cancels it}, as indices of wb. RS.ge gives the exact time and the goods, so when a
    waybill is cancelled and issued again, the return goes to the first one: same buyer and amount, issued before the return,
    with the same goods if there is a choice, else the latest"""
    sales, out = defaultdict(list), {}
    for i, w in enumerate(wb):
        if w['a'] > 0 and w['t']:
            sales[w['t']].append(i)
    for i, w in sorted(enumerate(wb), key=lambda t: t[1]['d']):
        cand = [k for k in sales.get(w['t'], ()) if k not in out and wb[k]['d'] <= w['d'] and close(wb[k]['a'], -w['a'])] if w['a'] < 0 else ()
        if cand:
            out[max(cand, key=lambda k: (wb[k]['items'] == w['items'], wb[k]['d']))] = i
    return out


def link_waybills(rows, only, wb, classify, cancelled):
    """puts every RS.ge sales waybill (wb: dicts n, d, a, t) on exactly one application or on the 'only' list"""
    by_no = defaultdict(list)
    for i, w in enumerate(wb):
        by_no[wb_key(w['n'])].append(i)
    used = set()

    def claim(numbers):
        got = []
        for n in numbers:
            for i in by_no.get(wb_key(n), ()) if n else ():
                if i not in used:
                    used.add(i)
                    got.append(i)
        return got

    for r in rows:
        r['wb'] = claim(r['docs'])
    for o in only:
        o['wb'] = claim(o['docs'])
    # applications whose waybill number is unknown: buyer + amount + date, the same passes as for Oris
    free = {i: dict(d=w['d'][:10], pos=w['a'], pid=w['t']) for i, w in enumerate(wb) if i not in used and w['a'] > 0}
    for i, x in free.items():
        x['reversed'] = i in cancelled
    by_pid = defaultdict(list)
    for i, x in free.items():
        if x['pid']:
            by_pid[x['pid']].append(i)
    cases = [r['c'] for r in rows if not r['wb']]
    taken_case, taken_doc = link(cases, free, by_pid)
    for r in rows:
        hit = taken_case.get(r['c']['key']) if not r['wb'] else None
        if hit:
            r['wb'] = list(hit['docs'])
            used.update(hit['docs'])
    # a return waybill stays with the sale waybill it cancels
    for r in rows + only:
        for i in list(r['wb']):
            if i in cancelled and cancelled[i] not in used:
                r['wb'].append(cancelled[i])
                used.add(cancelled[i])
    # the sale stands in CRM, but its waybill was cancelled and issued again: the new waybill belongs to the same sale
    for r in rows:
        if returned(r['c']) or not r['wb'] or abs(sum(wb[i]['a'] for i in r['wb'])) > 0.5:
            continue
        gone, amount = max(wb[i]['d'] for i in r['wb']), max(wb[i]['a'] for i in r['wb'])
        again = [i for i, w in enumerate(wb) if i not in used and i not in cancelled and w['a'] > 0 and w['t'] == r['c']['pid']
                 and w['d'] >= gone and dn(w['d']) - dn(gone) <= MATCH_DAYS and close(w['a'], amount)]
        if again:
            i = min(again, key=lambda i: wb[i]['d'])
            r['wb'].append(i)
            used.add(i)
    # returned in CRM, but the waybill still stands: smaller return waybills of the same buyer belong to it too (as in Oris)
    for r in rows:
        for k in [k for k in r['wb'] if wb[k]['a'] > 0 and k not in cancelled] if returned(r['c']) else ():
            left = wb[k]['a'] * 1.01 + 2
            for i, w in enumerate(wb):
                if i not in used and w['a'] < 0 and w['t'] == wb[k]['t'] and w['d'] >= wb[k]['d'] and -w['a'] <= left:
                    r['wb'].append(i)
                    left += w['a']
                    used.add(i)
    for i, w in sorted(enumerate(wb), key=lambda t: t[1]['a'] <= 0):
        if i in used or w['d'] < '2026-01-01':
            continue
        both = [i, cancelled[i]] if i in cancelled and cancelled[i] not in used else [i]        # issued and cancelled: one record, nothing left
        used.update(both)
        why, oid = (R_ADJUSTMENT, 0) if w['a'] <= 0 or len(both) > 1 else classify(w['t'], w['a'], w['d'][:10])
        only.append(dict(d=w['d'][:10], doc=w['n'], gross=0.0, net=0.0, cost={}, rev={}, items=w['items'], why=why, oid=oid,
                         docs=[w['n']], wb=both))


def reconcile(cases, others, con, today, wb=()):
    """cases: the 2026 sales + Dec 2025 ones (show=False, they only take their documents); others: non-sale applications.
    Every cost posting of the accounting copy ends up exactly once: on a sale (with its reversal) or on the 'only' list."""
    asof = con.execute("select max(DATE) from WIRING where KREDIT like '6 1%' and DATE<=?", (today,)).fetchone()[0][:10]
    alld = oris_docs(con, '2025-12-01')
    docs = {i: x for i, x in enumerate(alld) if x['pos'] > 0.005}                   # sale documents
    by_pid = defaultdict(list)
    for k, x in docs.items():
        if x['pid']:
            by_pid[x['pid']].append(k)

    # a return document (its own number) cancels one same-buyer sale of the same amount: its cost goes back onto that sale.
    # With several such sales it is the one whose waybill the return waybill of those days cancels, else the latest
    cancelled = cancelled_waybills(wb)
    gone = defaultdict(list)
    for i, j in cancelled.items():
        gone[wb[j]['t']].append((wb[j], wb_key(wb[i]['n'])))

    def cancels(r):
        near = [(wb_key(w['n']) != wb_key(r['doc']), abs(dn(w['d']) - dn(r['d'])), n) for w, n in gone.get(r['pid'], ())
                if close(-w['a'], r['neg']) and abs(dn(w['d']) - dn(r['d'])) <= 7]
        return min(near)[2] if near else None

    used_returns = set()
    for i, r in sorted(((i, x) for i, x in enumerate(alld) if x['pos'] <= 0.005 and x['neg'] > 0.005 and x['pid']),
                       key=lambda t: t[1]['d']):
        cand = [k for k in by_pid.get(r['pid'], ()) if not docs[k]['reversed'] and docs[k]['d'] <= r['d']
                and close(docs[k]['pos'], r['neg'])]
        if cand:
            number = cancels(r)
            k = max(cand, key=lambda k: (number is not None and wb_key(docs[k]['doc']) == number, docs[k]['d']))
            add(docs[k]['cost'], r['cost'])
            add_rev(docs[k]['rev'], r['rev'])
            docs[k]['net'] = sum(docs[k]['cost'].values())
            docs[k]['reversed'] = True
            docs[k].setdefault('ret_docs', []).append(r['doc'])
            used_returns.add(i)

    cases = sorted(cases, key=lambda c: (c['day'], str(c['key'])))
    pending_from = dn(asof) - 3
    taken_case, taken_doc = link(cases, docs, by_pid, fresh=pending_from)
    # returned in CRM, but the document still stands: a free return document of the same buyer that is a little smaller
    # (delivery not refunded, a part returned) belongs to it too
    for c in cases:
        hit = taken_case.get(c['key']) if returned(c) else None
        for k in hit['docs'] if hit else ():
            x = docs[k]
            for i, back in enumerate(alld):
                if (i not in used_returns and not x['reversed'] and back['pid'] == c['pid'] and back['pos'] <= 0.005 and back['neg'] > 0.005
                        and back['d'] >= x['d'] and x['neg'] + back['neg'] <= x['pos'] * 1.01 + 2):
                    add(x['cost'], back['cost'])
                    add_rev(x['rev'], back['rev'])
                    x['neg'] += back['neg']
                    x['net'] = sum(x['cost'].values())
                    x['reversed'] = x['neg'] >= 0.99 * x['pos']
                    x.setdefault('ret_docs', []).append(back['doc'])
                    used_returns.add(i)

    rows = []
    for c in cases:
        hit = taken_case.get(c['key'])
        crm = c['crm']
        row = dict(c=c, st=S_NO_ORIS, cost={}, rev={}, f=VAT, doc='', odate='', weak=False, docs=[])
        if not hit:
            if not c['show']:
                continue
            if c['day'] >= pending_from:
                row['st'] = S_PENDING
        else:
            ds = [docs[k] for k in hit['docs']]
            for x in ds:
                add(row['cost'], x['cost'])
                add_rev(row['rev'], x['rev'])
            net = sum(row['cost'].values())
            row.update(doc=ds[0]['doc'], odate=min(x['d'] for x in ds), weak=hit['weak'],
                       docs=[n for x in ds for n in [x['doc']] + x.get('ret_docs', [])])
            if c['show'] and not c['crm_missing'] and net > 0.005 and close(crm, net) and not close(crm, net * VAT):
                row['f'] = 1.0
            if all(x['reversed'] for x in ds):
                row['st'] = S_REVERSED
            elif net <= 0.005:
                row['st'] = S_ORIS_NOCOST
            elif c['crm_missing']:
                row['st'] = S_CRM_MISSING
            else:
                row['st'] = S_FOUND
        rows.append(row)

    # sales or cost in Oris with no CRM sale behind it, and corrections / returns not tied to a sale
    crm_sale_pids, other_by_pid = {c['pid'] for c in cases if c['pid']}, defaultdict(list)
    for o in others:
        if o['pid']:
            other_by_pid[o['pid']].append(o)
    def classify(pid, gross, d):
        """why a sale of the books / of RS.ge has no CRM sale behind it"""
        if not pid:
            return R_NO_BUYER, 0
        near = [o for o in other_by_pid.get(pid, ()) if abs(dn(d) - o['day']) <= MATCH_DAYS
                and any(close(gross, a) for a in o['amounts'])]
        if near:
            return R_OTHER_STATUS, near[0]['key']
        if pid in crm_sale_pids:
            return R_OTHER_AMOUNT, 0
        return (R_LEGAL if len(pid) == 9 else R_NOT_IN_CRM), 0

    only = []
    for i, x in enumerate(alld):
        if i in taken_doc or i in used_returns or not (x['cost'] or x['rev']):
            continue
        oid = 0
        if x['reversed'] or x['net'] < -0.005 or (x['pos'] <= 0.005 and x['net'] <= 0.005):
            why = R_ADJUSTMENT
        elif x['pos'] <= 0.005:
            why = R_NO_REVENUE
        else:
            why, oid = classify(x['pid'], x['pos'], x['d'])
        only.append(dict(d=x['d'], doc=x['doc'], gross=x['pos'], net=x['net'], cost=x['cost'], rev=x['rev'], items=x['items'], why=why,
                         oid=oid, docs=[x['doc']] + x.get('ret_docs', [])))
    link_waybills(rows, only, wb, classify, cancelled)
    only.sort(key=lambda o: (o['d'], o['doc']))

    # the ledger itself, read separately: the bridge on the page must end on these figures
    ledger = defaultdict(float)
    for month, v in con.execute("select substr(DATE,1,7), sum(case when DEBET like '7 2%' then MONEY else 0 end) - "
                                "sum(case when KREDIT like '7 2%' then MONEY else 0 end) from WIRING where DATE>='2026-01-01' "
                                "and DATE<'2027-01-01' and (DEBET like '7 2%' or KREDIT like '7 2%') and DEBET not like '5%' "
                                "and KREDIT not like '5%' group by 1"):
        ledger[month] += float(v or 0)
    seen = defaultdict(float)
    for r in rows:
        add(seen, r['cost'])
    for o in only:
        add(seen, o['cost'])
    bad = {m: (round(seen.get(m, 0.0), 2), round(v, 2)) for m, v in ledger.items() if abs(seen.get(m, 0.0) - v) > 1}
    if bad:
        raise SystemExit('cost postings do not add up to the ledger (assigned, ledger): %s' % bad)
    # the same check for sales: revenue 6 1 (net) and revenue + VAT (gross)
    ledger_rev = {}
    for month, gross, net in con.execute(
            "select substr(DATE,1,7), "
            "sum(case when KREDIT like '6 1%' or (KREDIT like '3 3 30%' and DEBET like '1 4%') then MONEY "
            "when DEBET like '6 1%' or (DEBET like '3 3 30%' and KREDIT like '1 4%') then -MONEY else 0 end), "
            "sum(case when KREDIT like '6 1%' then MONEY when DEBET like '6 1%' then -MONEY else 0 end) "
            "from WIRING where DATE>='2026-01-01' and DATE<'2027-01-01' and DEBET not like '5%' and KREDIT not like '5%' group by 1"):
        ledger_rev[month] = [float(gross or 0), float(net or 0)]
    seen_rev = {}
    for r in rows + only:
        add_rev(seen_rev, r['rev'])
    bad = {m: (seen_rev.get(m), v) for m, v in ledger_rev.items()
           if max(abs(a - b) for a, b in zip(seen_rev.get(m, [0.0, 0.0]), v)) > 1}
    if bad:
        raise SystemExit('revenue postings do not add up to the ledger (assigned, ledger): %s' % bad)
    return asof, rows, only, dict(ledger), ledger_rev
