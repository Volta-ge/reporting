# -*- coding: utf-8 -*-
# Sales Analyze > "Signed, Not Active" (user, 2026-12-25): the orders whose contract is signed (crm_order_status = 11)
# but which are not yet active. Builds signed_data.json and injects the tab into the dashboard page(s).
#   python -X utf8 signed/build_signed.py [page.html ...] [--no-pull]
# reporting.volta.ge computes the same data live (NewDbReport::signedNotActive, same SQL). Application numbers,
# products, amounts and the staff member who marked the signature -- no customer data.
import json, re, sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
DATA = HERE / "signed_data.json"
WB = Path(r"C:\Users\Lenovo\Desktop\Volta_Waybills")
TARGETS = [Path(a).resolve() for a in sys.argv[1:] if not a.startswith("--")] or [HERE.parent / "deals_amount_migration.html"]
SINCE = "2026-09-01"          # the CRM's status log starts here

# entity_id is text in crm_activity_log, hence the CONVERT ... COLLATE
ID = "CONVERT(CAST(o.id AS CHAR) USING utf8mb4) COLLATE utf8mb4_unicode_ci"
ROWS_SQL = """SELECT o.id, o.crm_origin origin, o.crm_is_duplicate dup, o.base_grand_total site, o.crm_advance_amount advance,
  COALESCE((SELECT l.created_at FROM crm_activity_log l WHERE l.action='installment.status_change' AND l.entity_id=%(id)s
              AND JSON_EXTRACT(l.metadata,'$.to')=11 ORDER BY l.id DESC LIMIT 1), o.crm_status_changed_at) signed_at,
  (SELECT l.actor_name FROM crm_activity_log l WHERE l.action='installment.status_change' AND l.entity_id=%(id)s
              AND JSON_EXTRACT(l.metadata,'$.to')=11 ORDER BY l.id DESC LIMIT 1) signed_by,
  (SELECT l.summary FROM crm_activity_log l WHERE l.action='application.prices_frozen' AND l.entity_id=%(id)s ORDER BY l.id DESC LIMIT 1) frozen,
  (SELECT GROUP_CONCAT(i.name ORDER BY i.id SEPARATOR ' | ') FROM order_items i WHERE i.order_id=o.id AND i.parent_id IS NULL) items
  FROM orders o WHERE o.crm_order_status=11 ORDER BY signed_at, o.id""" % {"id": ID}
# how quickly signed orders normally become active: of those signed since SINCE and activated, the share within 24 hours
USUAL_SQL = """SELECT COUNT(*) n, COALESCE(SUM(TIMESTAMPDIFF(MINUTE, s.t, a.t) <= 1440), 0) day1
  FROM (SELECT entity_id, MIN(created_at) t FROM crm_activity_log WHERE action='installment.status_change'
          AND JSON_EXTRACT(metadata,'$.to')=11 AND created_at >= '%s' GROUP BY entity_id) s
  JOIN (SELECT entity_id, MIN(created_at) t FROM crm_activity_log WHERE action='installment.status_change'
          AND JSON_EXTRACT(metadata,'$.to') IN (1,5) AND created_at >= '%s' GROUP BY entity_id) a ON a.entity_id = s.entity_id""" % (SINCE, SINCE)


def pull():
    import pymysql
    sys.dont_write_bytecode = True
    sys.path.insert(0, str(WB))
    from config import GIA_DB_HOST, GIA_DB_PORT, GIA_DB_USER, GIA_DB_PASS, GIA_DB_NAME
    con = pymysql.connect(host=GIA_DB_HOST, port=int(GIA_DB_PORT), user=GIA_DB_USER, password=GIA_DB_PASS,
                          database=GIA_DB_NAME, charset="utf8mb4", cursorclass=pymysql.cursors.DictCursor)
    with con, con.cursor() as cur:
        cur.execute("SELECT DATE_FORMAT(UTC_TIMESTAMP(), '%Y-%m-%dT%H:%i:%sZ') t")
        as_of = cur.fetchone()["t"]
        cur.execute(ROWS_SQL)
        rows = []
        for r in cur.fetchall():
            m = re.search(r"goods ([0-9.]+) GEL", r["frozen"] or "")
            rows.append({"id": int(r["id"]), "at": r["signed_at"].strftime("%Y-%m-%dT%H:%M:%SZ"), "by": r["signed_by"] or "",
                         "crm": r["origin"] == "crm", "dup": bool(r["dup"]), "items": r["items"] or "",
                         "site": float(r["site"] or 0), "price": float(m.group(1)) if m else None,
                         "advance": float(r["advance"] or 0)})
        cur.execute(USUAL_SQL)
        u = cur.fetchone()
    return {"asOf": as_of, "rows": rows, "usual": {"n": int(u["n"]), "day1": int(u["day1"])}}


def strip(h, tag):
    return re.sub(r"<!-- %s-start -->.*?<!-- %s-end -->\n?" % (tag, tag), "", h, flags=re.S)


def main():
    if "--no-pull" in sys.argv:
        data = json.loads(DATA.read_text(encoding="utf-8"))
    else:
        data = pull()
        DATA.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    live = [r for r in data["rows"] if not r["dup"]]
    print("signed, not active:", len(live), "| agreed GEL", round(sum(r["price"] or r["site"] for r in live)),
          "| duplicates", len(data["rows"]) - len(live), "| as of", data["asOf"])

    # "<" escaped so a product name can never close the script tag; one line -- public/index.php replaces it
    blob = json.dumps(data, ensure_ascii=False, separators=(",", ":")).replace("<", "\\u003c")
    block = "<!-- signed-script-start -->\n<script>\nconst SIGNED_JSON = %s;\n%s</script>\n<!-- signed-script-end -->\n" % (
        blob, (HERE / "signed_script.js").read_text(encoding="utf-8"))
    page = (HERE / "signed_page.html").read_text(encoding="utf-8")
    nav = '<button data-page="productsales">Product Sales</button>'
    for t in TARGETS:
        h = t.read_bytes().decode("utf-8")
        for tag in ("signed-nav", "signed-page", "signed-script"):
            h = strip(h, tag)
        anchor = "<!-- coll-page-start -->"          # outside every generator's marker block
        if h.count(nav) != 1 or h.count(anchor) != 1:
            sys.exit("nav / page anchor not found in " + str(t))
        h = h.replace(nav, nav + "\n<!-- signed-nav-start --><button data-page=\"signedinactive\">Signed, Not Active</button><!-- signed-nav-end -->", 1)
        h = h.replace(anchor, "<!-- signed-page-start -->\n" + page + "<!-- signed-page-end -->\n" + anchor, 1)
        i = h.rfind("</body>")
        if i < 0:
            sys.exit("no </body> in " + str(t))
        t.write_bytes((h[:i] + block + h[i:]).encode("utf-8"))
        print("injected", t.name)


main()
