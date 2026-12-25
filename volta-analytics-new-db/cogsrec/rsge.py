"""RS.ge data for the Sales/COGS reconciliation, read from the RS_New DB page the daily waybill task builds
(Volta_Waybills\\waybill_dashboard_gia.html) -- no RS.ge request of its own. Sales waybills (cancelled and internal moves
left out) and purchase lines; a sold product's cost is the unit price of its latest purchase up to the sale date.

The purchase of a sold line is found by the very same name; failing that by the same model code (with the same indoor /
outdoor unit, memory and screen size). The catalogue match of the other tabs is NOT used: it joins different products."""
import bisect, json, re, sys
from collections import defaultdict
from datetime import date


def bare(name):
    """the name without case, spacing and punctuation"""
    return re.sub(r"[^a-z0-9\u10d0-\u10f0]+", "", str(name or "").lower())


def codes(name):
    """model codes (letters and digits, 5+ characters) and barcodes in a product name"""
    out = set()
    for tok in re.findall(r"[A-Za-z0-9]+(?:-[A-Za-z0-9]+)*", str(name or "")):
        t = tok.replace("-", "").upper()
        if (len(t) >= 5 and re.search(r"[A-Z]", t) and re.search(r"\d", t)) or (len(t) >= 8 and t.isdigit()):
            if not re.fullmatch(r"\d+(GB|TB|BTU|HZ|MM|CM|RPM|MAH|W|KW|V)", t):
                out.add(t)
    return out


def variant(name):
    """(indoor/outdoor unit, memory sizes, screen size) -- what a shared model code does not tell apart"""
    n = str(name or "").lower()
    unit = "in" if "indoor" in n or "შიდა" in n else "out" if "outdoor" in n or "გარე ბლოკ" in n else ""
    memory = tuple(sorted(re.findall(r"(\d+)\s*(?:gb|tb)", n)))
    screen = tuple(sorted(set(re.findall(r'(\d{2})\s*(?:"|”|inch|დიუმ)', n))))
    return unit, memory, screen


def same_variant(a, b):
    return a[0] == b[0] and (not a[1] or not b[1] or a[1] == b[1]) and (not a[2] or not b[2] or a[2] == b[2])


class RsGe:
    def __init__(self, waybills_dir):
        page = waybills_dir / "waybill_dashboard_gia.html"
        h = page.read_text(encoding="utf-8")

        def const(name):
            m = re.search(r"^\s*const %s = (.*);\s*$" % name, h, re.M)
            if not m:
                sys.exit("no %s in %s" % (name, page))
            return json.loads(m.group(1))

        self.as_of = const("ORIS_WB")["meta"]["rs_fetched"][:10]
        items = const("WB_ITEMS")
        self.waybills = [dict(n=w["n"], d=w["d"], a=float(w["a"] or 0), t=str(w["t"] or "").strip() or None,
                              items=[x[0] for x in items.get(w["n"], [])][:2], lines=items.get(w["n"], []))
                         for w in const("RAW_WB") if w["s"] != "-2" and w["y"] != "1"]

        # purchase lines: since 2025-09 from the purchases register, older ones from Inventory Control's full history
        bought = {w["n"]: w for w in const("RAW_VEND")}
        lines = []
        for n, name, qty, amount in const("RAW_VEND_ITEMS"):
            w = bought.get(n)
            if w and w["y"] != "5":
                lines.append((w["d"][:10], name, qty, amount))
        first = min(x[0] for x in lines)
        for m in const("INV_CTRL")["models"]:
            for d, _n, qty, amount, *_ in m["purchaseLines"]:
                if d[:10] < first:
                    lines.append((d[:10], m["name"], qty, amount))
        self.by_name, self.by_code = defaultdict(list), defaultdict(list)
        for d, name, qty, amount in lines:
            if not qty or qty <= 0 or not amount or amount <= 0:
                continue
            price = (d, amount / qty)
            if bare(name):
                self.by_name[bare(name)].append(price)
            for code in codes(name):
                self.by_code[code].append(price + (variant(name),))
        for v in list(self.by_name.values()) + list(self.by_code.values()):
            v.sort(key=lambda x: x[0])

    def unit_cost(self, name, day):
        """latest purchase price up to the sale date (else the first one within 45 days after), incl. VAT; None if unknown"""
        v = self.by_name.get(bare(name))
        if not v:
            code = max(codes(name), key=lambda c: (len(c), c), default=None)
            own = variant(name)
            v = [x for x in self.by_code.get(code, ()) if same_variant(own, x[2])]
        if not v:
            return None
        i = bisect.bisect_right([x[0] for x in v], day)
        if i:
            return v[i - 1][1]
        if (date.fromisoformat(v[0][0]) - date.fromisoformat(day)).days <= 45:
            return v[0][1]
        return None

    def waybill_cost(self, w, day=None):
        """RS.ge purchase cost of what one sales waybill lists (negative for a return); None unless every line has a price"""
        if not w["lines"]:
            return None
        total = 0.0
        for name, qty, _amount in w["lines"]:
            u = self.unit_cost(name, day or w["d"][:10])
            if u is None:
                return None
            total += u * abs(qty or 0)
        return -total if w["a"] < 0 else total
