# Customers > Risk Management (2026-12-07): risk level written on the application, by month, 2026 only, and how many
# were approved / not approved / became a loan within each risk level. Aggregates only, no customer data.
#   python build_risk.py [dashboard.html ...]     (default ../deals_amount_migration.html; every file is injected in place)
# Hybrid like Daily Mail: applications before 2026-08-31 from the frozen old-DB extract old_risk_month.tsv (pull_old_risk.py),
# from 2026-08-31 live from VoltaStoreDB (credentials: Volta_Waybills\config.py, read in place, never copied).
# Run daily by the local refresh_analytics_new_db.py after the builders; idempotent (markers risk-nav / risk-page / risk-script).
import csv, datetime, json, os, re, sys
sys.path.insert(0, r"C:\Users\Lenovo\Desktop\Volta_Waybills")
import config, pymysql

HERE = os.path.dirname(os.path.abspath(__file__))
TARGETS = [os.path.abspath(a) for a in sys.argv[1:]] or [os.path.abspath(os.path.join(HERE, "..", "deals_amount_migration.html"))]
CUTOVER = "2026-08-31"
TODAY = datetime.date.today()
END = min(TODAY, datetime.date(2027, 1, 1))          # applications up to yesterday, 2026 only
RISKS = ["low", "medium", "high", "none"]
KEYS = ["apps", "appr", "rej", "signed"]

# ---------------- data ----------------
months = ["2026-%02d" % m for m in range(1, 13) if "2026-%02d-01" % m < END.isoformat()]
D = {m: {r: {k: 0 for k in KEYS} for r in RISKS} for m in months}


def add(m, r, vals):
    if m in D:
        for k in KEYS:
            D[m][r][k] += int(vals[k] or 0)


for row in csv.DictReader(open(os.path.join(HERE, "old_risk_month.tsv"), encoding="utf-8"), delimiter="\t"):
    add(row["m"], row["risk"], row)

c = pymysql.connect(host=config.GIA_DB_HOST, port=int(getattr(config, "GIA_DB_PORT", 3306)), user=config.GIA_DB_USER, password=config.GIA_DB_PASS,
                    database=config.GIA_DB_NAME, charset="utf8mb4", read_timeout=600)
cur = c.cursor()
# risk = orders.crm_risk_status (low / medium / high; migrated rows carry the old Georgian labels, '0' / '' = none).
# Approved = underwriting approved (crm_underwriter_status_id 16), rejected = 6, loan = signed (crm_order_status 1 / 5 / 11).
# Single-payment sales (99) are not loans and are never risk-rated: excluded.
cur.execute("""SELECT DATE_FORMAT(o.created_at,'%%Y-%%m') m,
                 CASE WHEN o.crm_risk_status IN ('low','დაბალი') THEN 'low' WHEN o.crm_risk_status IN ('medium','საშუალო') THEN 'medium'
                      WHEN o.crm_risk_status IN ('high','მაღალი') THEN 'high' ELSE 'none' END risk,
                 COUNT(*) apps, SUM(o.crm_underwriter_status_id=16) appr, SUM(o.crm_underwriter_status_id=6) rej,
                 SUM(o.crm_order_status IN (1,5,11)) signed
               FROM orders o
               WHERE o.created_at >= %s AND o.created_at < %s AND COALESCE(o.crm_order_status,0) <> 99
               GROUP BY m, risk""", (CUTOVER, END.isoformat()))
for m, r, apps, appr, rej, signed in cur.fetchall():
    add(m, r, dict(apps=apps, appr=appr, rej=rej, signed=signed))

data = {"generatedAt": datetime.datetime.now().strftime("%Y-%m-%d %H:%M"), "through": (END - datetime.timedelta(days=1)).isoformat(),
        "cutover": CUTOVER, "months": months, "risks": RISKS, "d": D}
json.dump(data, open(os.path.join(HERE, "risk_data.json"), "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
tot = {r: sum(D[m][r]["apps"] for m in months) for r in RISKS}
print("risk data through", data["through"], "apps by risk", tot)

# ---------------- inject ----------------
page = open(os.path.join(HERE, "risk_page.html"), encoding="utf-8").read()
code = open(os.path.join(HERE, "risk_script.js"), encoding="utf-8").read()
blob = json.dumps(data, ensure_ascii=False, separators=(",", ":"))
assert "</script" not in blob


def strip(h, tag):
    return re.sub(r"<!-- %s-start -->.*?<!-- %s-end -->\n?" % (tag, tag), "", h, flags=re.S)


for t in TARGETS:
    h = open(t, encoding="utf-8").read()
    for tag in ("risk-nav", "risk-page", "risk-script"):
        h = strip(h, tag)
    nav = '<button data-page="customers">Customers Analyze</button>'
    assert h.count(nav) == 1, "nav anchor"
    h = h.replace(nav, nav + '\n<!-- risk-nav-start --><button data-page="riskmgmt">Risk Management</button><!-- risk-nav-end -->', 1)
    anchor = "<!-- coll-page-start -->"   # outside every generator's marker block (build_logistics.js rewrites cust-/coll-page regions)
    assert h.count(anchor) == 1, "page anchor"
    h = h.replace(anchor, "<!-- risk-page-start -->\n" + page + "<!-- risk-page-end -->\n" + anchor, 1)
    i = h.rfind("</body>")
    assert i > 0
    h = h[:i] + "<!-- risk-script-start -->\n<script>\nconst RISK_JSON = " + blob + ";\n" + code + "\n</script>\n<!-- risk-script-end -->\n" + h[i:]
    open(t, "w", encoding="utf-8", newline="").write(h)
    print("injected", t)
