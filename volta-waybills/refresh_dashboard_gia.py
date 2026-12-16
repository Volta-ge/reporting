# -*- coding: utf-8 -*-
"""
Copy of refresh_dashboard.py that sources the CRM side from VoltaStoreDB
("Volta Database Gia's" in MySQL Workbench — the new Volta database
replacing myvolta.info) instead of myvolta.info. Everything else — RS.ge
waybill/invoice fetching, the reconciliation algorithm, geography
classification, logistics status — is untouched, reused directly from
refresh_dashboard.py.

Field mapping (verified against a known ground-truth case, see
volta_voltastoredb_schema.md memory):
  Instalment_ID -> orders.my_volta_installment_id
  PID           -> customers.id_number, via orders.customer_id ONLY
                    (a real FK, ID-to-ID) — deliberately NOT via email or
                    any other fuzzy match (see below)
  Order_Date    -> orders.crm_order_date
  Full_Cost     -> orders.base_grand_total (NOT grand_total — see below)
  Manager_Name  -> crm_users (via orders.crm_sales_manager_id)
  Product_Name  -> order_items.name (concatenated if an order has >1 item —
                    the old DB was always exactly one product per row, the
                    new schema allows more)

IMPORTANT — matching is ID-only, never email (2026-09-02, per explicit user
requirement): an earlier version of this script fell back to `orders.
customer_email = customers.email` for guest orders (orders.customer_id IS
NULL). That was removed — email is not an identifier, it's contact info,
and matching on it risks pulling in the wrong customer (e.g. a shared
family email, a typo, a reused address). Every PID here now comes from one
of exactly two ID-based bridges: (1) `orders.customer_id = customers.id`
(a real FK) when VoltaStoreDB has it, or (2) `orders.
my_volta_installment_id = <old Instalment_ID>` -> myvolta.info's
`instalments.Customer_ID = customers.Customer_ID` -> `customers.PID` for
everything else. Verified 2026-09-02: this ID-only path still recovers
100% of the ~17% of orders VoltaStoreDB alone can't resolve (1,812/1,812
on the 2025-09-01+ window) — losing the email fallback cost nothing, the
old-DB bridge alone was already sufficient. Only an order with no
`my_volta_installment_id` at all (never existed in the old system — ~0.7%
of all orders per the schema memory) would still be unrecoverable; none
observed in this window.

Sale amount is `base_grand_total`, not `grand_total` (2026-09-04): on
2026-09-04, between the 10:15Z scheduled build and a 14:35 local rebuild,
`orders.grand_total` was lowered for 275 status-5 orders in this window
(mostly to ~0.90x, some far lower) by a direct DB update — `updated_at` was
not touched — while `base_grand_total`, `sub_total`, `order_items.total`
and myvolta's `Full_Cost` all kept the original full price. The effect on
this dashboard was 204 buyers flipping from "matched" to a false "აკლია
გაყიდვა" (their sale now looked smaller than their waybill). Checked
against the old DB over the whole window: base_grand_total == Full_Cost
for 99.7% of orders (grand_total only 96.1% after the change), and the
waybill FULL_AMOUNT is the goods value, i.e. the full price — so
base_grand_total is the right field for this comparison regardless of what
grand_total now means (unknown: not a discount, down payment, loan
principal or current catalog price — ask the developer).
"""
import sys
from pathlib import Path

import pymysql

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

# Reuse everything except CRM fetching from the myvolta.info pipeline.
from refresh_dashboard import (
    START, INVENTORY_START, OWN_TIN, fetch_waybills, build_waybill_rows, fetch_invoices, build_invoice_rows,
    build_reconciliation, build_geo_summary, load_logistics_status,
    fetch_purchase_waybills, build_purchase_rows,
    fetch_purchase_goods, build_purchase_items, fetch_buyer_invoices,
    build_sale_items,
)
import oris_reconciliation
import cogs_reconciliation
import inventory_reconciliation


def _fetch_retry(fetch_fn, label, tries=3, **kwargs):
    """RS.ge's SOAP endpoint, checked live 2026-12-02, occasionally returns an empty result with no
    error for the wide (INVENTORY_START, ~7yr) Inventory Control fetches -- 1 of 3 tries came back
    with 0 rows in ~3.6s while the other 2 returned ~28,900 rows in ~8s each. Never observed on the
    narrower main-window fetches, so only used here."""
    result = []
    for attempt in range(1, tries + 1):
        result = fetch_fn(**kwargs)
        if result:
            return result
        print(f"  {label}: got 0 rows on attempt {attempt}/{tries} (RS.ge SOAP flake on wide date range)"
              + ("" if attempt == tries else " -- retrying"), file=sys.stderr)
    return result
import json
from datetime import datetime

from config import (
    GIA_DB_HOST, GIA_DB_PORT, GIA_DB_USER, GIA_DB_PASS, GIA_DB_NAME,
)


# VoltaStoreDB only (2026-10-02, myvolta.info is being switched off):
# - PID = the customer account's id_number; else the PID the old myvolta.info backfill gave that case
#   (frozen from the 2026-09-29 build: pid_by_case_frozen_2026-09-29.json — the old CRM's PID was staff-
#   corrected, the applicant-typed one has single-digit typos on ~25 people); else the personal ID typed on
#   the application (volta_application_data.personal_ID), which covers every sold order;
# - case id = the old CRM's Instalment_ID where the order was migrated, else the new CRM's own order id —
#   orders created after the old CRM stopped (from 2026-09-30) have no legacy id and were silently left out.
FROZEN_PID_PATH = HERE / "pid_by_case_frozen_2026-09-29.json"


def fetch_crm_sales_gia():
    conn = pymysql.connect(
        host=GIA_DB_HOST, port=GIA_DB_PORT, user=GIA_DB_USER, password=GIA_DB_PASS,
        database=GIA_DB_NAME, connect_timeout=15,
    )
    cur = conn.cursor(pymysql.cursors.DictCursor)
    cur.execute("""
        SELECT
            COALESCE(o.my_volta_installment_id, o.id) AS Instalment_ID,
            ANY_VALUE(NULLIF(TRIM(c1.id_number), '')) AS PID,
            ANY_VALUE(ap.pid) AS App_PID,
            ANY_VALUE(COALESCE(
                NULLIF(TRIM(CONCAT(c1.first_name, ' ', c1.last_name)), ''),
                CONCAT(o.customer_first_name, ' ', o.customer_last_name)
            )) AS FullName,
            ANY_VALUE(o.crm_order_date) AS Order_Date,
            ANY_VALUE(o.base_grand_total) AS Full_Cost,
            ANY_VALUE(NULLIF(TRIM(CONCAT(cu.first_name, ' ', cu.last_name)), '')) AS Manager_Name,
            GROUP_CONCAT(DISTINCT oi.name SEPARATOR '; ') AS Product_Name
        FROM orders o
        LEFT JOIN customers c1 ON o.customer_id = c1.id
        LEFT JOIN crm_users cu ON o.crm_sales_manager_id = cu.id
        LEFT JOIN order_items oi ON oi.order_id = o.id
        LEFT JOIN (SELECT order_id, MAX(NULLIF(TRIM(field_value), '')) AS pid
                   FROM volta_application_data WHERE field_code = 'personal_ID' GROUP BY order_id) ap
               ON ap.order_id = o.id
        WHERE o.crm_order_status = 5
          AND o.crm_order_date >= %s
        GROUP BY o.id
    """, (START,))
    rows = cur.fetchall()
    conn.close()

    for r in rows:
        r["Instalment_ID"] = int(r["Instalment_ID"])
        r["Manager_Name"] = r["Manager_Name"] or "—"
        r["Product_Name"] = r["Product_Name"] or "—"

    frozen = json.loads(FROZEN_PID_PATH.read_text(encoding="utf-8")) if FROZEN_PID_PATH.is_file() else {}
    from_frozen = from_app = 0
    for r in rows:
        if not r["PID"] and str(r["Instalment_ID"]) in frozen:
            r["PID"] = frozen[str(r["Instalment_ID"])]
            from_frozen += 1
        elif not r["PID"] and r["App_PID"]:
            r["PID"] = r["App_PID"]
            from_app += 1
        del r["App_PID"]
    print(f"  PID from the frozen old-DB map for {from_frozen} orders, from the application form for {from_app}",
          file=sys.stderr)

    # an order with no PID in any source can't be matched to a waybill at all — exclude, same as before
    still_missing = sum(1 for r in rows if not r["PID"])
    if still_missing:
        print(f"  {still_missing} orders have no PID in VoltaStoreDB — excluded", file=sys.stderr)
    return [r for r in rows if r["PID"]]


def main():
    print(f"[{datetime.now()}] fetching waybills from RS.ge...", file=sys.stderr)
    raw_wb = fetch_waybills()
    wb_rows, skipped = build_waybill_rows(raw_wb)
    print(f"waybills: fetched {len(raw_wb)}, kept {len(wb_rows)}, skipped {skipped} unnumbered", file=sys.stderr)

    print(f"[{datetime.now()}] fetching invoices from RS.ge...", file=sys.stderr)
    raw_inv = fetch_invoices()
    inv_rows = build_invoice_rows(raw_inv)
    print(f"invoices: fetched {len(inv_rows)}", file=sys.stderr)

    print(f"[{datetime.now()}] fetching purchase (buyer-side) waybills from RS.ge...", file=sys.stderr)
    raw_pur = fetch_purchase_waybills()
    vend_rows, pur_skipped = build_purchase_rows(raw_pur)
    print(f"purchases: fetched {len(raw_pur)}, kept {len(vend_rows)}, skipped {pur_skipped} "
          f"(cancelled/unnumbered/internal); {len({r['t'] for r in vend_rows})} vendors, "
          f"net {sum(r['a'] for r in vend_rows):,.0f} GEL", file=sys.stderr)
    raw_goods = fetch_purchase_goods()
    vend_items = build_purchase_items(raw_goods, vend_rows)
    print(f"purchase goods lines: fetched {len(raw_goods)}, kept {len(vend_items)}, "
          f"{len({it[1] for it in vend_items})} distinct products", file=sys.stderr)

    print(f"[{datetime.now()}] fetching received (buyer-side) invoices from RS.ge...", file=sys.stderr)
    binv_rows = build_invoice_rows(fetch_buyer_invoices())
    print(f"received invoices: {len(binv_rows)}, {len({r['t'] for r in binv_rows})} sellers, "
          f"{sum(r['a'] for r in binv_rows):,.0f} GEL incl. VAT", file=sys.stderr)

    print(f"[{datetime.now()}] fetching CRM sales from VoltaStoreDB (Gia's)...", file=sys.stderr)
    crm_rows = fetch_crm_sales_gia()
    print(f"CRM sales (crm_order_status=5, PID resolvable): {len(crm_rows)}", file=sys.stderr)

    print(f"[{datetime.now()}] joining Oris <-> RS.ge waybills...", file=sys.stderr)
    oris_wb = oris_reconciliation.build(raw_wb, raw_pur, OWN_TIN, START.strftime("%Y-%m-%d"), inv_rows, binv_rows)
    print(f"  sell: RS {len(oris_wb['sell'])} rows, buy: RS {len(oris_wb['buy'])} rows "
          f"(fx rows sell/buy: {oris_wb['meta']['oris_fx_rows']})", file=sys.stderr)

    db_conf = dict(host=GIA_DB_HOST, port=GIA_DB_PORT, user=GIA_DB_USER, password=GIA_DB_PASS, database=GIA_DB_NAME)
    catalogue = cogs_reconciliation.build_catalogue(db_conf)  # shared by COGS and Inventory Control below

    print(f"[{datetime.now()}] computing COGS (purchase cost) reconciliation...", file=sys.stderr)
    cogs_rc = cogs_reconciliation.build(vend_items, vend_rows, db_conf, cat=catalogue)
    cm = cogs_rc['meta']
    print(f"  {len(cogs_rc['categories'])} categories, {sum(len(c['models']) for c in cogs_rc['categories'])} models, "
          f"{len(cogs_rc['months'])} months from {cm['start']}: RS {cm['rs']:,.0f} GEL "
          f"({100*cm['rsMatched']/(cm['rs'] or 1):.1f}% tied to a catalogue model), "
          f"Oris {cm['oris']:,.0f} GEL ({100*cm['orisMatched']/(cm['oris'] or 1):.1f}%)", file=sys.stderr)

    print(f"[{datetime.now()}] fetching RS.ge's FULL history (since {INVENTORY_START.date()}) for Inventory Control...",
          file=sys.stderr)
    raw_wb_full = _fetch_retry(fetch_waybills, "seller waybills (full history)", start=INVENTORY_START)
    wb_rows_full, _skip_full = build_waybill_rows(raw_wb_full)
    raw_pur_full = _fetch_retry(fetch_purchase_waybills, "buyer waybills (full history)", start=INVENTORY_START)
    vend_rows_full, _ = build_purchase_rows(raw_pur_full)
    raw_goods_full = _fetch_retry(fetch_purchase_goods, "purchase goods (full history)", start=INVENTORY_START)
    vend_items_full = build_purchase_items(raw_goods_full, vend_rows_full)
    print(f"  {len(wb_rows_full)} seller + {len(vend_rows_full)} buyer waybills (vs {len(wb_rows)}/{len(vend_rows)} "
          f"in the main {START.date()} window)", file=sys.stderr)
    sale_items_full = build_sale_items(wb_rows_full)
    print(f"  {len(sale_items_full)} sale/return lines fetched for the full window", file=sys.stderr)

    # Waybills tab line-item drill-down (user 2026-12-16: "ზედნადებების ჩაშლა ... რა პროდუქცია რა ფასად
    # რა რაოდენობა"): sale_items_full already covers every seller waybill in the wide INVENTORY_START
    # window, a superset of the main dashboard's RAW_WB -- just regroup it by waybill number, no new fetch.
    wb_items = {}
    for wn, _date, name, qty, amount, _typ in sale_items_full:
        wb_items.setdefault(wn, []).append([name, qty, amount])
    print(f"  {len(wb_items)} waybills with line items for the register drill-down", file=sys.stderr)

    print(f"[{datetime.now()}] computing Inventory Control (quantity) reconciliation...", file=sys.stderr)
    inv_rc = inventory_reconciliation.build(vend_items_full, vend_rows_full, sale_items_full, db_conf, cat=catalogue)
    print(f"  {len(inv_rc['models'])} models; warehouse count as of {inv_rc['meta']['warehouseAsOf']}", file=sys.stderr)

    logistics_status = load_logistics_status()
    print(f"logistics status snapshot: {len(logistics_status)} case_ids", file=sys.stderr)
    recon = build_reconciliation(crm_rows, raw_wb, logistics_status)
    s = recon["summary"]
    print(f"reconciliation (person-level): matched {s['matchedPeople']}, "
          f"missing waybill {s['missingWbPeople']} people ({s['riskAmountWb']:.0f} GEL), "
          f"missing sale {s['missingSalePeople']} people ({s['riskAmountSale']:.0f} GEL)", file=sys.stderr)

    # Inventory Control's sale/customerReturn lines get a case id (CRM Instalment_ID) wherever this
    # SAME match already paired that waybill to a CRM sale -- reused, not recomputed, since recon's
    # own crm_rows/raw_wb window already covers all the history where VoltaStoreDB could possibly
    # have a CRM record (older full-history sale lines legitimately have no case id: there's no CRM
    # row from before this DB existed to match them to). Buyer name/ID (user 2026-12-16: "სახელი
    # გვარი და ID დაამატე") need no match at all -- every seller waybill already carries its own
    # buyer, straight off wb_rows_full (the same wide-window rows sale_items_full itself came from).
    wb_to_case = {m["wbNumber"]: m["id"] for m in recon["matched"] if m.get("wbNumber")}
    wn_to_buyer = {r["n"]: (r["b"], r["t"]) for r in wb_rows_full}
    for mdl in inv_rc["models"]:
        for ln in mdl["saleLines"] + mdl["customerReturnLines"]:
            ln[4] = wb_to_case.get(ln[1])
            ln[5], ln[6] = wn_to_buyer.get(ln[1], (None, None))

    geo = build_geo_summary(wb_rows)
    print(f"geography: {geo['tbilisiTotal']} თბილისი, {geo['regionsTotal']} რეგიონები, "
          f"{geo['noAddressCount']} მისამართის გარეშე, {geo['otherCount']} დაუზუსტებელი "
          f"(სულ {geo['total']})", file=sys.stderr)

    wb_json = json.dumps(wb_rows, ensure_ascii=False, separators=(",", ":"))
    inv_json = json.dumps(inv_rows, ensure_ascii=False, separators=(",", ":"))
    recon_json = json.dumps(recon, ensure_ascii=False, separators=(",", ":"), default=str)
    geo_json = json.dumps(geo, ensure_ascii=False, separators=(",", ":"))
    vend_json = json.dumps(vend_rows, ensure_ascii=False, separators=(",", ":"))
    vend_items_json = json.dumps(vend_items, ensure_ascii=False, separators=(",", ":"))
    binv_json = json.dumps(binv_rows, ensure_ascii=False, separators=(",", ":"))
    oris_wb_json = json.dumps(oris_wb, ensure_ascii=False, separators=(",", ":"))
    cogs_json = json.dumps(cogs_rc, ensure_ascii=False, separators=(",", ":"))
    invctrl_json = json.dumps(inv_rc, ensure_ascii=False, separators=(",", ":"))
    wb_items_json = json.dumps(wb_items, ensure_ascii=False, separators=(",", ":"))

    template = (HERE / "template.html").read_text(encoding="utf-8")
    out_html = (template
                .replace("__DATA_WB__", wb_json)
                .replace("__DATA_INV__", inv_json)
                .replace("__DATA_RECON__", recon_json)
                .replace("__DATA_GEO__", geo_json)
                .replace("__DATA_VEND__", vend_json)
                .replace("__DATA_VEND_ITEMS__", vend_items_json)
                .replace("__DATA_BINV__", binv_json)
                .replace("__DATA_ORIS_WB__", oris_wb_json)
                .replace("__DATA_COGS__", cogs_json)
                .replace("__DATA_INVCTRL__", invctrl_json)
                .replace("__DATA_WBITEMS__", wb_items_json)
                # The <title> tag is what names the Artifact in the gallery —
                # every republish overwrote the user's manual rename until the
                # tag itself was set (2026-09-04). Keep in sync with the name
                # the user chose: "RS_New DB".
                .replace("<title>ვოლტას ზედნადებები და ფაქტურები</title>", "<title>RS_New DB</title>")
                .replace("ვოლტას სავაჭრო რეესტრები", "ვოლტას სავაჭრო რეესტრები (Gia's DB)")
                .replace("Volta Trade Registers", "Volta Trade Registers (Gia's DB)")
                # Reconciliation footer: template.html names the old source (shared
                # with the frozen RS_Old DB build); this build reads VoltaStoreDB only.
                .replace("myvolta.info CRM (instalments, Order_Status=5)",
                         "VoltaStoreDB CRM (orders, crm_order_status=5)"))
    out_path = HERE / "waybill_dashboard_gia.html"
    out_path.write_text(out_html, encoding="utf-8")
    print("wrote", out_path, f"({len(out_html)} bytes)", file=sys.stderr)


if __name__ == "__main__":
    main()
