# Customers > Risk Management: FROZEN pre-cutover part (old DB myvolta.info, applications 2026-01-01 .. 2026-08-30).
# Run once (already done 2026-12-07); rerun only if old_risk_month.tsv is lost. Credentials: Volta_Waybills\config.py (gitignored).
# Applications = instalments with a real product (Product_ID > 1, same rule as Daily Mail) minus single-payment sales
# (Type_Of_Sales = 99, never risk-rated), by Aplication_Date month x Risk_Status (Georgian labels in the old CRM).
import os, sys
sys.path.insert(0, r"C:\Users\Lenovo\Desktop\Volta_Waybills")
import config, pymysql

HERE = os.path.dirname(os.path.abspath(__file__))
RISK = {"დაბალი": "low", "საშუალო": "medium", "მაღალი": "high"}
c = pymysql.connect(host=config.DB_HOST, port=int(getattr(config, "DB_PORT", 3306)), user=config.DB_USER, password=config.DB_PASS,
                    database=config.DB_NAME, charset="utf8mb4", connect_timeout=20, read_timeout=300)
cur = c.cursor()
cur.execute("""SELECT DATE_FORMAT(Aplication_Date,'%Y-%m') m, COALESCE(Risk_Status,'') risk, COUNT(*) apps,
               SUM(UnderWriter_Status_ID=16) appr, SUM(UnderWriter_Status_ID=6) rej, SUM(Order_Status=5) signed
               FROM instalments WHERE Product_ID > 1 AND COALESCE(Type_Of_Sales,0) <> 99
               AND Aplication_Date >= '2026-01-01' AND Aplication_Date < '2026-08-31' GROUP BY m, risk ORDER BY m, risk""")
agg = {}
for m, risk, apps, appr, rej, signed in cur.fetchall():
    k = (m, RISK.get((risk or "").strip(), "none"))
    a = agg.setdefault(k, [0, 0, 0, 0])
    for i, v in enumerate((apps, appr, rej, signed)):
        a[i] += int(v or 0)
with open(os.path.join(HERE, "old_risk_month.tsv"), "w", encoding="utf-8", newline="") as f:
    f.write("m\trisk\tapps\tappr\trej\tsigned\n")
    for (m, r), a in sorted(agg.items()):
        f.write("\t".join([m, r] + [str(x) for x in a]) + "\n")
print("rows", len(agg), "apps", sum(a[0] for a in agg.values()))
