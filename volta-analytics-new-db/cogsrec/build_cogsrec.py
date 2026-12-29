# Finance > Sales/COGS Reconciliation (2026-12-25): sales without cost of goods, cost without a sale, and the per-sale
# comparison of the sales amount and the cost. Run AFTER the sales builders (it reads SALES_JSON.drill of the page it injects into) and before ui/.
#   python build_cogsrec.py [dashboard.html ...]     (default ../deals_amount_migration.html; every file is injected in place)
# Needs the local Oris copy (ORIS_DATA, default D:/all/volta/Volta_Accounting/oris.sqlite) and VoltaStoreDB
# (Volta_Waybills\config.py, read in place). Without either the run fails and the page keeps what it had
# (cogsrec_data.json is re-injected with --no-pull). Output holds application numbers and amounts, no personal data.
import datetime, json, os, re, sqlite3, sys
from collections import defaultdict
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import match  # noqa: E402
import rsge  # noqa: E402

WB = Path(os.environ.get("VOLTA_WAYBILLS_DIR", r"C:\Users\Lenovo\Desktop\Volta_Waybills"))
ORIS = Path(os.environ.get("ORIS_DATA", r"D:\all\volta\Volta_Accounting")) / "oris.sqlite"
DATA = HERE / "cogsrec_data.json"
args = [a for a in sys.argv[1:] if not a.startswith("--")]
TARGETS = [Path(a).resolve() for a in args] or [HERE.parent / "deals_amount_migration.html"]


def drill_of(page):
    m = re.search(r"^const SALES_JSON = (.*);$", page.read_text(encoding="utf-8"), re.M)
    if not m:
        sys.exit("no SALES_JSON in " + str(page))
    return json.loads(m.group(1))["drill"]


def db_orders():
    import pymysql
    sys.path.insert(0, str(WB))
    from config import GIA_DB_HOST, GIA_DB_PORT, GIA_DB_USER, GIA_DB_PASS, GIA_DB_NAME
    con = pymysql.connect(host=GIA_DB_HOST, port=int(GIA_DB_PORT), user=GIA_DB_USER, password=GIA_DB_PASS,
                          database=GIA_DB_NAME, charset="utf8mb4", read_timeout=600)
    with con.cursor() as cur:
        cur.execute("""SELECT o.id, o.my_volta_installment_id, NULLIF(TRIM(c.id_number), ''), ap.pid, o.crm_order_status,
                   DATE(COALESCE(o.crm_order_date, o.crm_creator_date, o.created_at)), o.base_grand_total, it.total
            FROM orders o LEFT JOIN customers c ON c.id = o.customer_id
            LEFT JOIN (SELECT order_id, MAX(NULLIF(TRIM(field_value), '')) pid FROM volta_application_data
                       WHERE field_code = 'personal_ID' GROUP BY order_id) ap ON ap.order_id = o.id
            LEFT JOIN (SELECT order_id, SUM(crm_installment_total) total FROM order_items WHERE parent_id IS NULL
                       GROUP BY order_id) it ON it.order_id = o.id
            WHERE COALESCE(o.crm_order_date, o.crm_creator_date, o.created_at) >= '2025-12-01'
               OR o.my_volta_installment_id IS NOT NULL""")
        rows = cur.fetchall()
        cur.execute("SELECT CURDATE()")
        today = str(cur.fetchone()[0])
    con.close()
    frozen_path = WB / "pid_by_case_frozen_2026-09-29.json"
    frozen = json.loads(frozen_path.read_text(encoding="utf-8")) if frozen_path.is_file() else {}
    out = {}
    for oid, old, cpid, apid, status, day, total, inst in rows:
        pid = cpid or frozen.get(str(old or oid)) or apid
        out[int(oid)] = dict(pid=str(pid).strip() if pid else None, status=int(status or 0), day=str(day),
                             amounts=[float(a) for a in (inst, total) if a and float(a) > 0],
                             site=float(total) if total and inst and abs(float(total) - float(inst)) > 0.01 else None)
    return today, out


def build_data(drill):
    today, orders = db_orders()
    rs = rsge.RsGe(WB)
    periods = drill["periods"]
    cases = {}
    for p, bucket, product, case_id, old_id, single, sales, cogs, qty, unknown, ret in drill["lines"]:
        key = case_id or -old_id
        c = cases.get(key)
        if c is None:
            c = cases[key] = dict(key=key, old=old_id, per=p, single=single, sales=0.0, crm=0.0, qty=0, ret=0,
                                  crm_missing=False, detail=[], show=True)
        c["sales"] += sales
        c["crm"] += cogs
        c["qty"] += qty
        c["ret"] += ret
        c["detail"].append((bucket, product, sales, cogs, qty, ret))
        # no cost, or a placeholder typed instead of one (1 GEL per unit, or 1 / 11 ... in the old DB),
        # or an amount under 5% of the price
        if unknown > 0 or cogs <= max(qty, 1) * 1.0 or cogs < 0.05 * sales:
            c["crm_missing"] = True
    for c in cases.values():
        o = orders.get(c["key"])
        month = periods[c["per"]]
        c["pid"] = o["pid"] if o else None
        day = o["day"] if o and o["day"][:7] == month else month + "-15"
        c["day"] = match.dn(day)
        c["date"] = day
        c["site"] = o["site"] if o and o["site"] and abs(o["site"] - c["sales"]) > 0.01 else None      # the catalogue price: second choice
        c["amounts"] = [a for a in [c["sales"]] + (o["amounts"] if o else []) if a > 0]
    others, early = [], []
    for oid, o in orders.items():
        if oid in cases:
            continue
        entry = dict(key=oid, pid=o["pid"], day=match.dn(o["day"]), amounts=o["amounts"])
        if o["status"] in match.SALE_STATUSES and o["day"] < "2026-01-01":
            early.append(dict(entry, show=False, crm=0.0, crm_missing=False, qty=0, ret=0))
        elif o["status"] not in match.SALE_STATUSES and o["day"] >= "2025-12-01":
            others.append(entry)
    con = sqlite3.connect("file:%s?mode=ro" % ORIS.as_posix(), uri=True)
    asof, rows, only, ledger, ledger_rev = match.reconcile(list(cases.values()) + early, others, con, today, rs.waybills)
    con.close()

    buckets, products = drill["buckets"], drill["products"]
    items, item_idx = [], {}

    def iid(name):
        if name not in item_idx:
            item_idx[name] = len(items)
            items.append(name)
        return item_idx[name]

    midx = {p: i for i, p in enumerate(periods)}

    def months(cost):
        return [[midx[m], round(v, 2)] for m, v in sorted(cost.items()) if m in midx and abs(v) > 0.004]

    def revs(rev):
        return [[midx[m], round(g, 2), round(n, 2)] for m, (g, n) in sorted(rev.items())
                if m in midx and (abs(g) > 0.004 or abs(n) > 0.004)]

    def wbs(ids):
        by = defaultdict(float)
        for i in ids:
            by[rs.waybills[i]["d"][:7]] += rs.waybills[i]["a"]
        return [[midx.get(m, -1), round(v, 2)] for m, v in sorted(by.items()) if abs(v) > 0.004]   # -1: outside 2026

    def rs_cost(ids):                   # RS.ge purchase cost of the listed goods; None when a line has no purchase price
        by = defaultdict(float)
        sold = min((rs.waybills[i]["d"][:10] for i in ids if rs.waybills[i]["a"] > 0), default=None)
        for i in ids:           # returned goods go back at the cost they were sold at
            v = rs.waybill_cost(rs.waybills[i], sold if rs.waybills[i]["a"] < 0 else None)
            if v is None:
                return None
            by[rs.waybills[i]["d"][:7]] += v
        return [[midx.get(m, -1), round(v, 2)] for m, v in sorted(by.items()) if abs(v) > 0.004]

    def rs_flags(ids):                  # 8 = has a waybill, 16 = one of them is a return
        return (8 if ids else 0) | (16 if any(rs.waybills[i]["a"] < 0 for i in ids) else 0)

    out_rows, out_lines = [], []
    for r in rows:
        c = r["c"]
        flags = (1 if c["crm_missing"] else 0) | (2 if r["f"] == 1.0 else 0) | (4 if r["weak"] else 0)
        if not c["show"]:            # a Dec 2025 sale: only the cost it posts in 2026 matters (the "other month" line)
            if months(r["cost"]) or revs(r["rev"]) or any(m >= 0 for m, _v in wbs(r["wb"])):
                out_rows.append([-1, c["key"], 0, -1, flags, r["doc"], r["odate"], "", months(r["cost"]), revs(r["rev"]), wbs(r["wb"]), rs_cost(r["wb"])])
            continue
        out_rows.append([c["per"], c["key"], c["single"], r["st"], flags, r["doc"], r["odate"], c["date"], months(r["cost"]), revs(r["rev"]), wbs(r["wb"]), rs_cost(r["wb"])])
        out_rows[-1][4] |= rs_flags(r["wb"])
        # an application with several items: the accounting cost is split by CRM cost, or by sales where a cost is missing
        weights = [x[3] for x in c["detail"]] if not c["crm_missing"] else [x[2] for x in c["detail"]]
        total = sum(weights) or 1.0
        for (bucket, product, sales, cogs, qty, ret), w in zip(c["detail"], weights):
            out_lines.append([len(out_rows) - 1, bucket, iid(products[product]), round(sales, 2), round(cogs, 2), qty, ret,
                              round(w / total if sum(weights) else 1.0 / len(weights), 6)])
    out_only = [[midx.get(o["d"][:7], -1), o["d"], o["doc"], round(o["gross"], 2), round(o["net"], 2),
                 iid(", ".join(o["items"][:2]) + (" +%d" % (len(o["items"]) - 2) if len(o["items"]) > 2 else "")),
                 o["why"], o["oid"], months(o["cost"]), revs(o["rev"]), wbs(o["wb"]), rs_cost(o["wb"])]
                for o in only if months(o["cost"]) or revs(o["rev"]) or any(m >= 0 for m, _v in wbs(o["wb"]))]
    rs_total = [0.0] * len(periods)
    for w in rs.waybills:
        if w["d"][:7] in midx:
            rs_total[midx[w["d"][:7]]] += w["a"]
    # every 2026 waybill sits exactly once on an application or on the 'only' list
    seen = [0.0] * len(periods)
    for x in [r[10] for r in out_rows] + [o[10] for o in out_only]:
        for m, v in x:
            if m >= 0:
                seen[m] += v
    if max(abs(a - b) for a, b in zip(seen, rs_total)) > 1:
        sys.exit("RS.ge waybills do not add up (assigned, total): %s" % list(zip(seen, rs_total)))
    return {"generatedAt": today, "orisAsOf": asof, "periods": periods, "buckets": [buckets[i] for i in range(len(buckets))],
            "items": items, "rows": out_rows, "lines": out_lines, "only": out_only,
            "ledger": [round(ledger.get(p, 0.0), 2) for p in periods],
            "salesLedger": [[round(v, 2) for v in ledger_rev.get(p, [0.0, 0.0])] for p in periods],
            "rsAsOf": rs.as_of, "rsTotal": [round(v, 2) for v in rs_total]}


def strip(h, tag):
    return re.sub(r"<!-- %s-start -->.*?<!-- %s-end -->\n?" % (tag, tag), "", h, flags=re.S)


def main():
    if "--no-pull" in sys.argv:
        data = json.loads(DATA.read_text(encoding="utf-8"))
    else:
        if not ORIS.is_file():
            sys.exit("no Oris copy at %s" % ORIS)
        data = build_data(drill_of(TARGETS[0]))
        DATA.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    by = defaultdict(int)
    for r in data["rows"]:
        by[r[3]] += 1
    print("oris as of", data["orisAsOf"], "| sales", sum(1 for r in data["rows"] if r[0] >= 0), "| by status", dict(sorted(by.items())),
          "| oris only", len(data["only"]))

    code = (HERE / "cogsrec_script.js").read_text(encoding="utf-8")
    blob = json.dumps(data, ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/")
    page = (HERE / "cogsrec_page.html").read_text(encoding="utf-8")
    nav = '<button data-page="profitmargins">Profit Margins</button>'
    block = "<!-- cogsrec-script-start -->\n<script>\nconst COGSREC_JSON = %s;\n%s</script>\n<!-- cogsrec-script-end -->\n" % (blob, code)
    for t in TARGETS:
        h = t.read_bytes().decode("utf-8")
        for tag in ("cogsrec-nav", "cogsrec-page", "cogsrec-script"):
            h = strip(h, tag)
        anchor = "<!-- coll-page-start -->"          # outside every generator's marker block
        if h.count(nav) != 1 or h.count(anchor) != 1:
            sys.exit("nav / page anchor not found in " + str(t))
        h = h.replace(nav, nav + "\n<!-- cogsrec-nav-start --><button data-page=\"cogsrec\">Sales/COGS Reconciliation</button><!-- cogsrec-nav-end -->", 1)
        h = h.replace(anchor, "<!-- cogsrec-page-start -->\n" + page + "<!-- cogsrec-page-end -->\n" + anchor, 1)
        i = h.rfind("</body>")
        if i < 0:
            sys.exit("no </body> in " + str(t))
        t.write_bytes((h[:i] + block + h[i:]).encode("utf-8"))
        print("injected", t.name)


if __name__ == "__main__":
    main()
