"""Portfolio > Provision Statement NBG (2026-12-08): raw VoltaStoreDB extracts for the month-end classification
(loan / customer ids and amounts only). Credentials: Volta_Waybills/config.py (GIA_DB_*), read in place, never copied.
The extracts go to the local data folder NBG_DIR (default Desktop/Volta_Waybills/nbg_provision), never into git."""
import os, sys, time
from pathlib import Path
import pymysql
HERE = Path(os.environ.get('NBG_DIR', r'C:\Users\Lenovo\Desktop\Volta_Waybills\nbg_provision'))
HERE.mkdir(parents=True, exist_ok=True)
sys.path.insert(0, r'C:\Users\Lenovo\Desktop\Volta_Waybills')
from config import GIA_DB_HOST, GIA_DB_PORT, GIA_DB_USER, GIA_DB_PASS, GIA_DB_NAME

# the loan book = the Portfolio tab's PF_BOOK (crm_order_status 1/5, crm_active 0/1, disbursed)
QUERIES = {
    'book.tsv': """SELECT o.id, COALESCE(o.customer_id,0) cid, DATE(o.crm_creator_date) disb, o.base_grand_total price,
        COALESCE(o.crm_advance_amount,0) adv, o.crm_active act, COALESCE(o.crm_close_type,0) ct,
        CASE WHEN o.crm_active = 1 THEN NULL WHEN o.crm_close_type IN (1, 2) AND o.crm_close_date >= o.crm_creator_date AND YEAR(o.crm_close_date) >= 2019 THEN DATE(o.crm_close_date)
             ELSE DATE(COALESCE(p.last_pay, o.crm_close_date, o.crm_creator_date)) END closed_at, o.grand_total gt
        FROM orders o LEFT JOIN (SELECT installment_id, MAX(payment_date) last_pay FROM crm_payments WHERE reversed_at IS NULL GROUP BY installment_id) p ON p.installment_id = o.id
        WHERE o.crm_order_status IN (1, 5) AND o.crm_active IN (0, 1) AND o.crm_creator_date IS NOT NULL
        UNION ALL
        -- issued, then cancelled (status 18): on the book from disbursement until the cancellation (crm_close_date); the CRM deletes
        -- their schedule, so the balance is grand_total; ct = 18 marks them
        SELECT o.id, COALESCE(o.customer_id,0), DATE(o.crm_creator_date), o.base_grand_total, COALESCE(o.crm_advance_amount,0), 0, 18,
        DATE(COALESCE(o.crm_close_date, o.updated_at)), o.grand_total FROM orders o WHERE o.crm_order_status = 18 AND o.crm_creator_date IS NOT NULL""",
    'sched.tsv': """SELECT s.installment_id, s.schedule_date, s.schedule_amount, s.paid_amount, s.active, s.created_at, s.month
        FROM crm_installment_schedules s JOIN orders o ON o.id = s.installment_id WHERE o.crm_order_status IN (1, 5) AND o.crm_active IN (0, 1)""",
    'pays.tsv': """SELECT p.installment_id, p.payment_date, p.amount, COALESCE(p.principal_part,0) pr, COALESCE(p.penalty_part,0) pen,
        COALESCE(p.advance,0) adv, COALESCE(p.payment_source,'') src FROM crm_payments p
        WHERE p.reversed_at IS NULL AND p.amount < 1000000 ORDER BY p.installment_id, p.payment_date, p.id""",
    'restr.tsv': """SELECT installment_id, decided_at, previous_schedule FROM crm_restructure_requests WHERE status='approved' ORDER BY installment_id, decided_at""",
    # accrued unpaid penalty as the CRM recorded it: the 1st of a month = the previous month-end, today = the live point
    'pen.tsv': """SELECT snapshot_date, order_id, penalty FROM crm_loan_snapshots WHERE penalty > 0 AND (DAYOFMONTH(snapshot_date) = 1 OR snapshot_date = CURDATE())""",
}

def cell(v):
    return 'NULL' if v is None else str(v).replace('\t', ' ').replace('\r', ' ').replace('\n', ' ')

con = pymysql.connect(host=GIA_DB_HOST, port=int(GIA_DB_PORT), user=GIA_DB_USER, password=GIA_DB_PASS, database=GIA_DB_NAME, charset='utf8mb4', read_timeout=600)
with con.cursor() as cur:
    cur.execute("SELECT CURDATE()"); today = cur.fetchone()[0]
    (HERE / 'today.txt').write_text(str(today))
    for fn, q in QUERIES.items():
        t = time.time(); cur.execute(q); rows = cur.fetchall(); cols = [d[0] for d in cur.description]
        with open(HERE / fn, 'w', encoding='utf-8', newline='\n') as f:
            f.write('\t'.join(cols) + '\n')
            for r in rows: f.write('\t'.join(cell(v) for v in r) + '\n')
        print(fn, len(rows), round(time.time() - t, 1), 's')
print('today', today)
