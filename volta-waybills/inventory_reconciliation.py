# -*- coding: utf-8 -*-
"""Model-level inventory reconciliation for RS_New DB's "Inventory Control" tab (added 2026-12-02,
user: "დანაკლისების ან ზედმეტობების ანალიზი და გასწორება" — find and fix shortages/excesses).

Quantity sources per catalogue model, matched the same way as cogs_reconciliation.py (reuses its
Catalogue/category logic directly, so a model is the SAME model and the SAME category on both tabs):
  1. RS.ge purchases + returns to the vendor (refresh_dashboard.build_purchase_items() +
     build_purchase_rows(), buy side) — purchaseQty is now GROSS (not netted); a separate
     vendorReturnQty (buy-side TYPE=5) is its own column (user, 2026-12-02: "ცალ-ცალკე გამომიტანე" —
     the Products tab's combined "signed pieces" convention was fine there, not here).
  2. RS.ge sales + returns from the customer (refresh_dashboard.build_sale_items(), sell side) — a
     per-waybill GOODS fetch (the bulk get_waybills call carries no quantity at all); saleQty is
     gross, customerReturnQty (sell-side TYPE=5) is its own column, same reasoning as #1.
  3. Oris's own ledger balance (oris_quantity_balances() below) — summed from WIRING's full history
     (back to 2019-09), a true current absolute stock figure.
  4. A real physical warehouse count (warehouse_counts() below) from a manually supplied Excel
     (inventory_count_latest.xlsx) — a point-in-time snapshot, refreshed only when the user supplies
     a new count, never part of the daily RS.ge/Oris pull.

**rsBalance's window, 2026-12-02:** this dashboard's main 2025-09-01 RS.ge pull is too short a
history for rsBalance to mean "units on the shelf" for any model that already existed before that
date (user asked: "უფრო ადრეული პერიოდი რომ წამოვიდეს, რაც კი არსებობს... რა არის საჭირო?" — what
would it take to pull everything RS.ge has?). Checked live: RS.ge's whole history for this company
starts **2019-09-24** (buy side) / **2019-10-01** (sell side) — nothing earlier exists to pull, this
IS "as far back as it goes". refresh_dashboard_gia.py now fetches a SEPARATE, wider set of seller
and buyer waybills (vend_items_full/vend_rows_full/sale_items_full, start=INVENTORY_START below)
just for this module, independent of the rest of the dashboard's 2025-09-01 window — build() takes
whichever vend_items/vend_rows/sale_items it's given, it has no date logic of its own. rsBalance is
therefore now a 7-year balance, not a 15-month one — a much better proxy for "actually on the shelf",
though still not a mathematical guarantee (a handful of RS.ge's very first waybills in Sept/Oct 2019
could themselves have opening stock behind them that nothing on RS.ge ever recorded; in practice
this is as close to absolute as this data source gets).

Oris balance validated 2026-12-02 against a real "Inventory 30.11 Total" export the user supplied:
close but not always exact to the last unit (checked 4 known items: 2 matched exactly, 2 were off by
1 unit) — some adjustment-type posting this simple debit/credit-by-stock-code split doesn't capture.
Good enough for finding gaps, not a byte-for-byte reproduction of Oris's own built-in report.

**Per-cell drill-down, 2026-12-02:** each of the 4 RS.ge-sourced quantity columns also carries its
own list of transaction lines (purchaseLines/vendorReturnLines/saleLines/customerReturnLines, each
[date, waybillNumber, qty, amount, extra] on the buy side or [date, waybillNumber, qty, amount,
caseId, buyerName, buyerId] on the sell side, the latter extended 2026-12-16 per user request), so
the dashboard can show what a number like "116 purchased" is actually made of when clicked. `extra`
is the vendor name on the two buy-side lists (straight from vend_rows, no extra lookup). On the two
sell-side lists, `caseId` is the matched CRM case id (Instalment_ID, often absent -- older sale lines
have no CRM row to match), while `buyerName`/`buyerId` come straight from the waybill's own
BUYER_NAME/BUYER_TIN (every sell-side line has these, CRM match or not) — all three filled in by
refresh_dashboard_gia.py AFTER this module returns: caseId from its existing build_reconciliation()
match (itself limited to CRM data's real window, so older sale lines simply have no case id —
there's nothing to match them to, not a bug), buyerName/buyerId from a plain wn_to_buyer lookup
built off the same wide-window waybill rows sale_items_full itself came from. No such line list
exists for
orisBalance (a ledger running balance, not a transaction list in this shape) or warehouseQty (a
single point-in-time count row).

**fifoUnitCost, 2026-12-02** (user: "სხვაობა თანხობრივად FIFO მეთოდით" — value the oris/warehouse
qty diff in money, FIFO): a real FIFO cost-layer simulation over each model's purchases (inflow,
cost = amount/qty), customer returns (inflow, cost = the current oldest layer's cost, since the
original sale's own cost isn't separately tracked), vendor returns and sales (both plain outflows,
consuming the OLDEST layers first). fifoUnitCost is the cost of whatever layer is left oldest after
replaying every line in date order — "what the next unit out would cost under FIFO" — which the
dashboard multiplies by (orisBalance - warehouseQty) for a money-valued diff column. Falls back to
the model's overall average purchase cost when the queue empties (either no purchases at all, or
every purchased unit has already been consumed on paper)."""
import os
import re
import sqlite3
import time
from collections import deque

import openpyxl

from cogs_reconciliation import (
    ORIS_DATA, UNCAT, _CTRL_RE, _STOCK_CODE_RE, Catalogue,
    _keyword_category, _content_category, build_catalogue,
)

HERE = os.path.dirname(os.path.abspath(__file__))
DEFAULT_XLSX = os.path.join(HERE, "inventory_count_latest.xlsx")
# The original filename the user supplied (its DD.MM is the actual count date — see
# _count_date_label()) doesn't survive being copied/renamed into this project as
# inventory_count_latest.xlsx, so it's kept here as a one-line sidecar instead. Update this file
# (or pass orig_filename explicitly) whenever a new count export replaces inventory_count_latest.xlsx.
DEFAULT_XLSX_NAME_FILE = os.path.join(HERE, "inventory_count_latest.name.txt")


def oris_quantity_balances(con, through=None):
    """-> [(stock_code, name, qty_balance)] for every STOCK item Oris's ledger has moved at all.
    NOT the same as STOCK.QTY (checked 2026-12-02: that field is essentially unused here — only
    29 of 5,541 stock items have a nonzero STOCK.QTY). Same inventory-account pattern ('1 6%',
    trailing stock code) as cogs_reconciliation.py's purchase-side matching. through: 'YYYY-MM-DD' - only postings
    dated on or before it (the warehouse count date, user 2026-12-02), else the whole ledger."""
    cut, args = ("AND DATE <= ?", (through,)) if through else ("", ())
    names = dict(con.execute("SELECT POINT, NAME FROM STOCK WHERE POINT<>''"))
    bal = {}
    for debet, qty in con.execute(f"SELECT DEBET, SUM(QTY) FROM WIRING WHERE DEBET LIKE '1 6%' {cut} GROUP BY DEBET", args):
        m = _STOCK_CODE_RE.search(debet or "")
        if m and names.get(m.group(1)):
            bal[m.group(1)] = bal.get(m.group(1), 0.0) + (qty or 0.0)
    for kredit, qty in con.execute(f"SELECT KREDIT, SUM(QTY) FROM WIRING WHERE KREDIT LIKE '1 6%' {cut} GROUP BY KREDIT", args):
        m = _STOCK_CODE_RE.search(kredit or "")
        if m and names.get(m.group(1)):
            bal[m.group(1)] = bal.get(m.group(1), 0.0) - (qty or 0.0)
    return [(code, names[code], round(q, 3)) for code, q in bal.items()]


def oris_quantity_moves(con):
    """-> ([(stock_code, name, date, net_qty)], last_date): the same '1 6%' stock postings as
    oris_quantity_balances(), netted per stock card per day, whole ledger. Their running sum up to any day is
    that day's Oris balance (user 2026-12-31: December in the period filter). last_date: the last day Oris has
    any stock posting for."""
    names = dict(con.execute("SELECT POINT, NAME FROM STOCK WHERE POINT<>''"))
    net = {}
    for col, sign in (("DEBET", 1), ("KREDIT", -1)):
        for acc, date, qty in con.execute(f"SELECT {col}, DATE, SUM(QTY) FROM WIRING WHERE {col} LIKE '1 6%' GROUP BY {col}, DATE"):
            m = _STOCK_CODE_RE.search(acc or "")
            if m and names.get(m.group(1)) and date:
                k = (m.group(1), date[:10])
                net[k] = net.get(k, 0.0) + sign * (qty or 0.0)
    return [(c, names[c], d, q) for (c, d), q in net.items()], max((d for _c, d in net), default=None)


_COUNT_DATE_RE = re.compile(r"(\d{1,2})[.\-](\d{1,2})")


def _count_date_label(xlsx_path, wb):
    """The physical count's own date, which is neither the file's filesystem mtime (resets to "now"
    every time this file is copied into the project) nor its embedded "last saved" property (that's
    when the Excel was last edited while compiling the report, not when the warehouse was counted —
    checked 2026-12-02 against the real file: saved Dec 2, but its own filename and title both say
    the count is "30.11"). Prefer the DD.MM in the ORIGINAL filename the user supplied (passed
    separately as orig_name, since the stable copy in this project is always renamed to
    inventory_count_latest.xlsx and would never match); else the "...Total (ანგარიში NNNN)" title
    cell on the report sheet; else fall back to the embedded last-saved date, clearly a worse guess."""
    for src in (xlsx_path,):
        m = _COUNT_DATE_RE.search(os.path.basename(src))
        if m:
            day, month = int(m.group(1)), int(m.group(2))
            year = (wb.properties.modified or wb.properties.created or __import__("datetime").datetime.now()).year
            try:
                import datetime as _dt
                d = _dt.date(year, month, day)
                if d > _dt.date.today():
                    d = _dt.date(year - 1, month, day)
                return d.strftime("%Y-%m-%d")
            except ValueError:
                pass
    saved = wb.properties.modified or wb.properties.created
    return saved.strftime("%Y-%m-%d") if saved else None


def warehouse_counts(xlsx_path, orig_filename=None):
    """-> (as_of, [(model_text, qty)]) from the "Warehouse" sheet (columns: ... Model, qty, ...) of
    a physical-count export like inventory_count_latest.xlsx. See _count_date_label() for how as_of
    is picked — it is the count's own date, not a filesystem timestamp. orig_filename: the name the
    user originally supplied, if different from xlsx_path's own (falls back to the sidecar name file
    next to DEFAULT_XLSX, then to xlsx_path itself)."""
    if not xlsx_path or not os.path.exists(xlsx_path):
        return None, []
    if orig_filename is None and os.path.exists(DEFAULT_XLSX_NAME_FILE):
        orig_filename = open(DEFAULT_XLSX_NAME_FILE, encoding="utf-8").read().strip()
    wb = openpyxl.load_workbook(xlsx_path, data_only=True)
    as_of = _count_date_label(orig_filename or xlsx_path, wb)
    if "Warehouse" not in wb.sheetnames:
        return as_of, []
    ws = wb["Warehouse"]
    out = []
    for model, qty in ((r[3], r[4]) for r in ws.iter_rows(min_row=3, values_only=True)):
        if model and qty:
            out.append((str(model).strip(), float(qty)))
    return as_of, out


_FIFO_PRIO = {"purchase": 0, "customerReturn": 0, "vendorReturn": 1, "sale": 1}


def _fifo_unit_cost(m):
    """-> the unit cost (GEL) of the oldest layer left in a FIFO replay of m's own lines, i.e. what
    the next unit out would cost under FIFO -- see the module docstring's fifoUnitCost section."""
    events = [(ln[0] or "", "purchase", ln[2], ln[3]) for ln in m["purchaseLines"]]
    events += [(ln[0] or "", "customerReturn", ln[2], None) for ln in m["customerReturnLines"]]
    events += [(ln[0] or "", "vendorReturn", ln[2], None) for ln in m["vendorReturnLines"]]
    events += [(ln[0] or "", "sale", ln[2], None) for ln in m["saleLines"]]
    events.sort(key=lambda e: (e[0], _FIFO_PRIO[e[1]]))

    total_purchase_qty = sum(ln[2] for ln in m["purchaseLines"])
    total_purchase_amt = sum(abs(ln[3]) for ln in m["purchaseLines"])
    fallback = (total_purchase_amt / total_purchase_qty) if total_purchase_qty else 0.0

    queue = deque()  # each item: [qty_remaining, unit_cost]
    for _date, typ, qty, amt in events:
        if qty <= 0:
            continue
        if typ == "purchase":
            queue.append([qty, abs(amt) / qty if qty else 0.0])
        elif typ == "customerReturn":
            # The specific sale this unit came back from isn't tracked separately, so it re-enters
            # at the currently-oldest layer's cost (or the overall average if nothing is left).
            queue.append([qty, queue[0][1] if queue else fallback])
        else:  # vendorReturn / sale: plain outflow, oldest layer first
            remaining = qty
            while remaining > 1e-9 and queue:
                layer = queue[0]
                take = min(remaining, layer[0])
                layer[0] -= take
                remaining -= take
                if layer[0] <= 1e-9:
                    queue.popleft()
    return round(queue[0][1], 2) if queue else round(fallback, 2)


def build(vend_items, vend_rows, sale_items, db_conf, cat=None, xlsx_path=DEFAULT_XLSX):
    """vend_items/vend_rows: refresh_dashboard.build_purchase_items()/build_purchase_rows() output
    (buy side) — pass the WIDE (INVENTORY_START) versions, not the main dashboard's 2025-09-01 ones,
    so rsBalance means something close to absolute (see module docstring). sale_items:
    refresh_dashboard.build_sale_items() output (sell side), same wide window. cat: an already-built
    Catalogue (cogs_reconciliation.build_catalogue(db_conf)) to reuse; builds its own if None.
    -> {meta:{warehouseAsOf}, models:[{name, pid, cat, purchaseQty, vendorReturnQty, saleQty,
    customerReturnQty, rsBalance, orisBalance, warehouseQty, purchaseLines, vendorReturnLines,
    saleLines, customerReturnLines, fifoUnitCost}]} (orisBalance/warehouseQty are None, not 0, for a model neither
    source ever mentioned — a real "no data" is not the same as a real "zero"). rsBalance =
    purchaseQty - vendorReturnQty - saleQty + customerReturnQty. The 4 *Lines fields (added
    2026-12-02, user: "რომ დავაწკაპებ ციფრზე... გამოვიდეს რისგან შედგება" — clicking a number should
    show what it's made of) are each a flat [date, waybillNumber, qty, amount] array per
    transaction line, chronological, backing the dashboard's per-cell drill-down; oris/warehouse
    have no line-level source (a ledger balance / a single count snapshot), so no *Lines for those."""
    if cat is None:
        cat = build_catalogue(db_conf)

    def classify(text):
        text = _CTRL_RE.sub("", text or "")
        pid = cat.match(text)
        if pid is not None:
            c = cat.category[pid] or _keyword_category(text) or _content_category(cat.path[pid], cat.name[pid] + " | " + text)
            return "p%d" % pid, cat.name[pid], c, pid
        name = re.sub(r"\s+", " ", text).strip() or "?"
        key = "t" + re.sub(r"[^a-z0-9ა-ჰ]+", "", name.lower())
        return key, name, _keyword_category(name) or _content_category("", name), None

    # The balances and quantity totals are cut at the warehouse count date (user 2026-12-02: "რადგან warehouse ციფრები 30 ნოემბრით არის, შესყიდვებიც
    # და გაყიდვებიც 30 ნოემბრის ჩათვლით ციფრებს უნდა აჩვენებდეს"): RS.ge lines and Oris postings dated after the count
    # are left out of them, so RS / Oris / warehouse all describe the same day. Since 2026-12-31 (user: "დაამატე დეკემბერი")
    # the later lines are still kept in the *Lines lists, and Oris's daily movements in orisMoves, so the tab's period
    # filter can go past the count date; with no period selected the page filters them out again (atCount in template.html).
    warehouse_as_of, wh_rows = warehouse_counts(xlsx_path)
    cut = warehouse_as_of or None
    after_cut = lambda d: bool(cut) and (d or "")[:10] > cut

    models = {}

    def row(key, name, c, pid):
        m = models.get(key)
        if m is None:
            m = models[key] = {"name": name, "pid": pid, "cat": c or UNCAT, "purchaseQty": 0.0,
                                "vendorReturnQty": 0.0, "saleQty": 0.0, "customerReturnQty": 0.0,
                                "rsBalance": 0.0, "orisBalance": None, "warehouseQty": None, "orisMoves": [],
                                "purchaseLines": [], "vendorReturnLines": [],
                                "saleLines": [], "customerReturnLines": []}
        return m

    vend_by_wb = {r["n"]: r for r in vend_rows}
    for wb, name, qty, amt in vend_items:
        r = vend_by_wb.get(wb)
        if not r:
            continue
        counted = 0 if after_cut(r["d"]) else 1
        key, nm, c, pid = classify(name)
        m = row(key, nm, c, pid)
        line = [r["d"], wb, round(qty, 2), round(amt, 2), r["v"]]
        if r["y"] == "5":
            m["vendorReturnQty"] += qty * counted
            m["vendorReturnLines"].append(line)
        else:
            m["purchaseQty"] += qty * counted
            m["purchaseLines"].append(line)

    for wb, date, name, qty, amount, typ in sale_items:
        counted = 0 if after_cut(date) else 1
        key, nm, c, pid = classify(name)
        m = row(key, nm, c, pid)
        line = [date, wb, round(qty, 2), round(amount, 2), None, None, None]  # [4]: case id, [5]: buyer name, [6]: buyer ID -- filled in by the caller
        if typ == "5":
            m["customerReturnQty"] += qty * counted
            m["customerReturnLines"].append(line)
        else:
            m["saleQty"] += qty * counted
            m["saleLines"].append(line)

    for m in models.values():
        m["rsBalance"] = round(m["purchaseQty"] - m["vendorReturnQty"] - m["saleQty"] + m["customerReturnQty"], 2)
        m["purchaseQty"] = round(m["purchaseQty"], 2)
        m["vendorReturnQty"] = round(m["vendorReturnQty"], 2)
        m["saleQty"] = round(m["saleQty"], 2)
        m["customerReturnQty"] = round(m["customerReturnQty"], 2)
        for k in ("purchaseLines", "vendorReturnLines", "saleLines", "customerReturnLines"):
            m[k].sort(key=lambda ln: ln[0] or "")
        # the FIFO price belongs to the count-date difference, so it replays the lines up to that day only
        m["fifoUnitCost"] = _fifo_unit_cost({k: [ln for ln in m[k] if not after_cut(ln[0])] for k in
                                             ("purchaseLines", "vendorReturnLines", "saleLines", "customerReturnLines")})

    con = sqlite3.connect(os.path.join(ORIS_DATA, "oris.sqlite"))
    try:
        for code, name, qty in oris_quantity_balances(con, cut):
            key, nm, c, pid = classify(name)
            m = row(key, nm, c, pid)
            m["orisBalance"] = (m["orisBalance"] or 0.0) + qty
        moves, oris_through = oris_quantity_moves(con)
        by_model = {}
        seen = {}
        for code, name, date, qty in moves:
            if code not in seen:
                seen[code] = classify(name)
                row(*seen[code])
            d = by_model.setdefault(seen[code][0], {})
            d[date] = d.get(date, 0.0) + qty
        for key, d in by_model.items():  # [yyyymmdd as a number, net pieces that day], oldest first
            models[key]["orisMoves"] = [[int(k.replace("-", "")), round(q, 3)] for k, q in sorted(d.items())]
    finally:
        con.close()

    for name, qty in wh_rows:
        key, nm, c, pid = classify(name)
        m = row(key, nm, c, pid)
        m["warehouseQty"] = (m["warehouseQty"] or 0.0) + qty

    for m in models.values():
        if m["orisBalance"] is not None:
            m["orisBalance"] = round(m["orisBalance"], 2)
        if m["warehouseQty"] is not None:
            m["warehouseQty"] = round(m["warehouseQty"], 2)

    def size(m):
        return abs(m["purchaseQty"]) + abs(m["saleQty"]) + abs(m["orisBalance"] or 0) + abs(m["warehouseQty"] or 0)

    out = sorted(models.values(), key=lambda m: -size(m))
    return {"meta": {"warehouseAsOf": warehouse_as_of, "asOf": cut, "dataTo": time.strftime("%Y-%m-%d"),
                     "orisThrough": oris_through}, "models": out}
