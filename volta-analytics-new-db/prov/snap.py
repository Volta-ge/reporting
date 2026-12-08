"""Rebuild the pull.py extracts from a daily archive zip (raw VoltaStoreDB tables as recorded that day) — used to check the
reconstruction against the state actually recorded at a month-end. Usage: snap.py <zip> <data date>"""
import sys, zipfile, io, json
from pathlib import Path
import pandas as pd
z = zipfile.ZipFile(sys.argv[1]); day = sys.argv[2]
out = Path(r'C:\Users\Lenovo\Desktop\Volta_Waybills\nbg_provision') / ('snap_' + day); out.mkdir(exist_ok=True)
def load(t):
    parts = sorted(n for n in z.namelist() if n.startswith('db-raw/' + t + '__'))
    return pd.concat([pd.read_csv(z.open(n), sep='\t', dtype=str, keep_default_na=False, quoting=3) for n in parts], ignore_index=True)
nz = lambda s: s.where(~s.isin(['', 'NULL', r'\N']), None)
o = load('orders'); s = load('crm_installment_schedules'); p = load('crm_payments'); r = load('crm_restructure_requests')
for c in o.columns: o[c] = nz(o[c])
for c in p.columns: p[c] = nz(p[c])
p = p[p.reversed_at.isna()].copy(); p['amount'] = p.amount.astype(float); p = p[p.amount < 1000000]
last = p.groupby('installment_id').payment_date.max()
o['st'] = o.crm_order_status.fillna('0').astype(int); o['act'] = o.crm_active.fillna('-9').astype(int)
b = o[(o.st.isin([1, 5]) & o.act.isin([0, 1]) & o.crm_creator_date.notna()) | ((o.st == 18) & o.crm_creator_date.notna())].copy()
b['disb'] = b.crm_creator_date.str[:10]; b['ct'] = b.crm_close_type.fillna('0')
V = lambda a: a if isinstance(a, str) else None
def closed(x):
    cd, cr = V(x.crm_close_date), V(x.crm_creator_date)
    if x.st == 18: return (cd or V(x.updated_at))[:10]
    if x.act == 1: return None
    if x.ct in ('1', '2') and cd and cd >= cr and cd[:4] >= '2019': return cd[:10]
    lp = V(last.get(x.id)); return (lp or cd or cr)[:10]
b['closed_at'] = b.apply(closed, axis=1)
b.loc[b.st == 18, 'ct'] = '18'; b.loc[b.st == 18, 'act'] = 0
bk = pd.DataFrame(dict(id=b.id, cid=b.customer_id.fillna('0'), disb=b.disb, price=b.base_grand_total, adv=b.crm_advance_amount.fillna('0'), act=b.act, ct=b.ct, closed_at=b.closed_at.fillna('NULL'), gt=b.grand_total))
bk.to_csv(out / 'book.tsv', sep='\t', index=False)
ids = set(b[b.st.isin([1, 5])].id)
s[s.installment_id.isin(ids)][['installment_id', 'schedule_date', 'schedule_amount', 'paid_amount', 'active', 'created_at', 'month']].to_csv(out / 'sched.tsv', sep='\t', index=False)
p['pr'] = p.principal_part.fillna('0'); p['pen'] = p.penalty_part.fillna('0'); p['adv'] = p.advance.fillna('0'); p['src'] = p.payment_source.fillna('')
p = p.sort_values(['installment_id', 'payment_date', 'id'], key=lambda c: c.astype(int) if c.name in ('installment_id', 'id') else c)
p[['installment_id', 'payment_date', 'amount', 'pr', 'pen', 'adv', 'src']].to_csv(out / 'pays.tsv', sep='\t', index=False)
r = r[r.status == 'approved'].copy(); r['previous_schedule'] = nz(r.previous_schedule).fillna('')
with open(out / 'restr.tsv', 'w', encoding='utf-8', newline='\n') as f:
    f.write('installment_id\tdecided_at\tprevious_schedule\n')
    for a, b2, c in zip(r.installment_id, r.decided_at, r.previous_schedule): f.write(f'{a}\t{b2}\t{c}\n')
(out / 'today.txt').write_text(day)
print('book', len(bk), 'sched', (s.installment_id.isin(ids)).sum(), 'pays', len(p), 'restr', len(r))
