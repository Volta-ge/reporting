# -*- coding: utf-8 -*-
"""
Fetches Volta Group's seller-side waybills AND invoices from RS.ge
(2025-09-01 to now — see START below), applies validated corrections, and bakes both
datasets into template.html to produce waybill_dashboard.html (which now
covers both the waybills and invoices tabs) in this same folder.

Credentials and field-mapping quirks are documented in the Claude memory
files volta_rsge_api.md / volta_waybill_dashboard.md.
"""
import json
import os
import re
import sys
import time
import urllib.parse
import urllib.request
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime
from pathlib import Path

import pymysql
from lxml import etree
from openpyxl import Workbook
from openpyxl.styles import Font, Alignment, PatternFill
from openpyxl.utils import get_column_letter
from zeep import Client

HERE = Path(__file__).resolve().parent
GEOCODE_CACHE_PATH = HERE / "geo_cache.json"
NOMINATIM_USER_AGENT = "VoltaGroupInternalReporting/1.0 (contact: %s)" % os.environ.get(
    "NOMINATIM_CONTACT", "reporting@volta.ge")
# Live Nominatim lookups are OFF by default (2026-08-31: too slow/costly for
# the daily pipeline per explicit user request — a 1,400+ address backfill at
# Nominatim's mandatory 1 req/sec ate 30+ minutes of session time twice in a
# row). geo_cache.json is kept and still consulted (cache hits are free,
# instant, no network) — only brand-new lookups are capped to 0 so no waybill
# ever triggers a live network call during a normal run. Bump this back up
# (and rerun backfill_geocode.py directly, not through the daily pipeline) if
# a future session decides the tradeoff is worth it again.
GEOCODE_MAX_NEW_PER_RUN = 0
sys.path.insert(0, str(HERE))
try:
    from config import SU, SP, INVOICE_USER_ID, INVOICE_UN_ID, DB_HOST, DB_PORT, DB_USER, DB_PASS, DB_NAME
except ImportError:
    sys.exit("Missing config.py — copy config.example.py to config.py and fill in real credentials.")

WAYBILL_WSDL = "http://services.rs.ge/WayBillService/WayBillService.asmx?WSDL"
INVOICE_WSDL = "https://www.revenue.mof.ge/ntosservice/ntosservice.asmx?WSDL"
INVOICE_ENDPOINT = "https://www.revenue.mof.ge/ntosservice/ntosservice.asmx"

START = datetime(2025, 9, 1)

# Inventory Control's RS-side quantity window (2026-12-02): RS.ge's whole history for this company
# starts 2019-09-24 (buy side) / 2019-10-01 (sell side) — checked live, nothing earlier exists to
# pull. Used only by inventory_reconciliation.py's wide fetch, so rsBalance there is a 7-year
# balance instead of being capped at the main dashboard's 2025-09-01 START.
INVENTORY_START = datetime(2019, 9, 1)

RECON_DATE_TOL_DAYS = 45

# Best-effort geographic classification of each waybill's free-text delivery
# address (END_ADDRESS from RS.ge — courier-entered, no fixed format, no
# separate city/district field). Keyword lists below were tuned against a
# real sample of ~5,800 unique addresses (2026-08-27): plain substring
# matching on full city names already covers ~90%; the remainder is mostly
# either a bare street name with no city/district mention at all (very
# common for Tbilisi buyers, who often don't bother naming the city), or a
# village name with no larger municipality mentioned — neither is
# recoverable without a full address-to-municipality gazetteer, which is out
# of scope. Those fall into an honest "unclassified" bucket rather than
# being guessed into Tbilisi. `(?<!\w)` (a negative lookbehind, not a full
# \b) is used before each keyword so a match can't start mid-word — this
# matters for short names like "ონი" (Oni) that would otherwise trigger
# inside unrelated words.
TBILISI_DISTRICT_KEYWORDS = [
    ("ვაკე", "ვაკე"),
    ("საბურთალო", "საბურთალო"),
    ("ვერა", "ვერა"),
    ("სოლოლაკი", "სოლოლაკი"),
    ("მთაწმინდა", "მთაწმინდა"),
    ("ჩუღურეთი", "ჩუღურეთი"),
    ("ნახალოვკა", "ჩუღურეთი"),
    ("კუკია", "ჩუღურეთი"),
    ("დიდუბე", "დიდუბე"),
    ("ნაძალადევი", "ნაძალადევი"),
    ("გლდანულა", "გლდანი"),
    ("გლდან", "გლდანი"),
    ("თემქა", "თემქა"),
    ("ზაჰესი", "ზაჰესი"),
    ("ავჭალა", "ავჭალა"),
    ("დიდი დიღომი", "დიდი დიღომი"),
    ("დიღმის", "დიღომი"),
    ("დიღომი", "დიღომი"),
    ("ვაშლიჯვარი", "ვაშლიჯვარი"),
    ("ნუცუბიძ", "ნუცუბიძის ფერდობი"),
    ("ოქროყანა", "ნუცუბიძის ფერდობი"),
    ("დელისი", "დელისი"),
    ("ვაზისუბ", "ვაზისუბანი"),
    ("სამგორი", "ისანი-სამგორი"),
    ("ისანი", "ისანი-სამგორი"),
    ("ავლაბარი", "ავლაბარი"),
    ("ორთაჭალა", "ორთაჭალა"),
    ("ფონიჭალა", "ფონიჭალა"),
    ("ლილო", "ლილო"),
    ("ვარკეთილი", "ვარკეთილი"),
    ("აფრიკა", "ვარკეთილი-აფრიკა"),
    ("მუხიანი", "მუხიანი"),
    ("კრწანისი", "კრწანისი"),
    ("წყნეთი", "წყნეთი"),
    ("ლოტკინი", "ლოტკინი"),
    ("ზღვის უბანი", "ზღვის უბანი"),
    ("გლდანი", "გლდანი"),
]

REGIONAL_CITY_KEYWORDS = [
    "ბათუმი", "ქუთაისი", "ზუგდიდი", "რუსთავი", "გორი", "ფოთი", "ხაშური",
    "სამტრედია", "წყალტუბო", "ოზურგეთი", "ზესტაფონი", "თელავი", "მარნეული",
    "საგარეჯო", "ახალციხე", "ახალქალაქი", "ბორჯომი", "გურჯაანი", "სენაკი",
    "წალენჯიხა", "ცაგერი", "ამბროლაური", "მესტია", "ლანჩხუთი", "ჩოხატაური",
    "ხობი", "აბაშა", "ვანი", "ბაღდათი", "ხონი", "თერჯოლა", "საჩხერე",
    "ჭიათურა", "კასპი", "მცხეთა", "დუშეთი", "თიანეთი", "ყვარელი", "ლაგოდეხი",
    "სიღნაღი", "დედოფლისწყარო", "ხელვაჩაური", "ქობულეთი", "შუახევი", "ხულო",
    "ქედა", "გარდაბანი", "წალკა", "დმანისი", "ბოლნისი", "თეთრიწყარო",
    "ასპინძა", "ადიგენი", "ონი", "ლენტეხი", "ტყიბული", "ხარაგაული",
    "გუდაური", "სტეფანწმინდა", "ყაზბეგი", "ცხინვალი", "ჩხოროწყუ", "მარტვილი",
    "წნორი", "ქარელი", "მაღლაკი", "ურეკი", "სურამი",
]

# Street-level fallback, checked only when the address already explicitly
# says "თბილისი" (so there's zero risk of misattributing a same-named street
# in a different town — a real concern for common street names, which is
# exactly why this tier is NOT applied to addresses with no city mentioned at
# all). Two sources, kept together deliberately: (1) live-geocoded ground
# truth gathered 2026-08-31 while testing OpenStreetMap/Nominatim before that
# approach was dropped as too slow/costly for routine use — these are REAL
# confirmed results, not guesses, pulled from addresses that already said
# "თბილისი" and got geocoded successfully; (2) a short list of well-known
# single-district avenues added from general knowledge, kept deliberately
# small — long avenues that cross multiple districts (გურამიშვილის გამზირი,
# აღმაშენებლის გამზირი/ხეივანი, კოსტავას) were tested/considered and
# EXCLUDED on purpose after confirming via real geocode results that they
# don't resolve to one consistent district. Extend this list only with
# streets you're genuinely confident are confined to one district — a wrong
# entry here is worse than leaving an address in "სხვა რაიონი".
TBILISI_STREET_KEYWORDS = [
    # confirmed via live geocoding (2026-08-31)
    ("არაყიშვილის", "ვაკე"),
    ("ჭავჭავაძის გამზირი", "ვაკე"),
    ("ალექსანდრე გრიბოედოვის", "სოლოლაკი"),
    ("ნინოშვილის", "ჩუღურეთი"),
    ("ცოტნე დადიანის", "ჩუღურეთი"),
    ("პეტრე ბაგრატიონის", "ჩუღურეთი"),
    ("წერეთლის", "დიდუბე"),
    ("ვლადიმერ ჯანჯღავას", "გლდანი"),
    ("რეზო გაბაშვილის", "მუხიანი"),
    ("გახოკიძის", "ისანი-სამგორი"),
    ("ბერი გაბრიელ სალოსის", "ისანი-სამგორი"),
    ("ჯაფარიძის", "ვერა"),
    ("ბოგვის ქუჩა", "ნაძალადევი"),
    ("გვაზაურის ხევი", "ნაძალადევი"),
    # well-known single-district avenues (general knowledge, not geocoded)
    ("ვაჟა-ფშაველას გამზირი", "საბურთალო"),
    ("ვაჟა ფშაველას გამზირი", "საბურთალო"),
    ("პეკინის გამზირი", "საბურთალო"),
    ("რუსთაველის გამზირი", "მთაწმინდა"),
    ("პუშკინის", "მთაწმინდა"),
]


def classify_address(addr):
    """Returns (kind, canonical_name) where kind is 'tbilisi', 'region',
    'empty', or 'other' (non-empty but no recognized city/district)."""
    if not addr or not addr.strip():
        return ("empty", None)
    for kw, canon in TBILISI_DISTRICT_KEYWORDS:
        if re.search(r'(?<!\w)' + re.escape(kw), addr):
            return ("tbilisi", canon)
    if "თბილის" in addr:
        for kw, canon in TBILISI_STREET_KEYWORDS:
            if re.search(r'(?<!\w)' + re.escape(kw), addr):
                return ("tbilisi", canon)
        return ("tbilisi", "სხვა რაიონი")
    for city in REGIONAL_CITY_KEYWORDS:
        if re.search(r'(?<!\w)' + re.escape(city), addr):
            return ("region", city)
    return ("other", None)


def load_geocode_cache():
    if GEOCODE_CACHE_PATH.is_file():
        return json.loads(GEOCODE_CACHE_PATH.read_text(encoding="utf-8"))
    return {}


def save_geocode_cache(cache):
    GEOCODE_CACHE_PATH.write_text(
        json.dumps(cache, ensure_ascii=False, indent=1, sort_keys=True), encoding="utf-8"
    )


UNIT_MARKER_RE = re.compile(r'(ბინა|სართ|სადარბაზო|კორპ|ოთახ)')


def clean_for_geocoding(addr):
    """Strips the apartment/floor/entrance/corpus tail (ბინა 41, სართ.3,
    კორპუსი 2, etc.) and '#' characters before a house number — both
    confuse Nominatim's parser into returning zero results even when the
    street+number alone resolves cleanly. Found by testing directly: e.g.
    "არაყიშვილის 3, ბინა 2" → nothing, "არაყიშვილის 3" → a clean match one
    street over. These unit-level details never affect which
    city/district an address is in anyway, so dropping them costs nothing
    here."""
    cleaned = addr.replace("#", " ")
    m = UNIT_MARKER_RE.search(cleaned)
    if m:
        cleaned = cleaned[:m.start()]
    cleaned = cleaned.rstrip(" ,.")
    return cleaned or addr


def geocode_locality(addr, hint_tbilisi):
    """One live Nominatim (OpenStreetMap) lookup for a single address string.
    Returns a locality string built from the most specific fields available
    (neighbourhood/quarter beat the official city_district/suburb — this is
    what lets a colloquial name like "ვარკეთილი" surface instead of only the
    coarser official "ისანი-სამგორის რაიონი"), or None if nothing was found.
    Caller is responsible for rate-limiting between calls.

    `hint_tbilisi` controls whether a ", საქართველო" (Georgia) suffix is
    appended. Counterintuitively, addresses that already contain "თბილისი"
    (which is every address reaching this function with hint_tbilisi=True —
    that substring is exactly why classify_address() flagged it "tbilisi,
    unknown district") parse WORSE with the suffix appended: found by
    testing directly against Nominatim — a "ქ. თბილისი, [street]" address
    that resolved correctly on its own returned zero results once
    ", საქართველო" was tacked onto the end, apparently because a city name
    appearing before the street confuses the parser when a country token
    follows it. Passing the address unchanged avoids that. For the no-known-
    city ("other") case there's no such conflict, and the country suffix
    genuinely helps disambiguate an otherwise bare street name."""
    addr = clean_for_geocoding(addr)
    query = addr if hint_tbilisi else addr + ", საქართველო"
    params = {"q": query, "format": "jsonv2", "addressdetails": 1, "accept-language": "ka,en", "limit": 1}
    url = "https://nominatim.openstreetmap.org/search?" + urllib.parse.urlencode(params)
    req = urllib.request.Request(url, headers={"User-Agent": NOMINATIM_USER_AGENT})
    with urllib.request.urlopen(req, timeout=15) as resp:
        results = json.loads(resp.read().decode("utf-8"))
    if not results:
        return None
    a = results[0].get("address", {})
    parts = [a.get(k) for k in (
        "neighbourhood", "quarter", "suburb", "city_district",
        "city", "town", "village", "municipality",
    )]
    locality = " ".join(p for p in parts if p)
    return locality or None


def resolve_ambiguous_addresses(addr_texts, cache):
    """For addresses that plain keyword-matching couldn't place (Tbilisi-but-
    unknown-district, or no recognized city at all), try OpenStreetMap
    geocoding — real map data beats guessing from an LLM's general knowledge
    of Tbilisi street names, which is exactly the kind of thing that's often
    subtly wrong and unverifiable at scale. Persistent JSON cache means only
    genuinely new addresses ever hit the network on subsequent daily runs.
    Returns {addr_text: (kind, canon)} for entries a geocode lookup actually
    improved on — callers should fall back to the original classification for
    anything not in the returned dict."""
    resolved = {}
    new_lookups = 0
    dirty = False
    for addr, hint_tbilisi in addr_texts:
        if addr in cache:
            locality = cache[addr]
        else:
            if new_lookups >= GEOCODE_MAX_NEW_PER_RUN:
                continue
            try:
                locality = geocode_locality(addr, hint_tbilisi)
            except Exception as e:
                print(f"  geocode failed for {addr!r}: {e}", file=sys.stderr)
                continue  # transient failure — not cached, retried next run
            cache[addr] = locality
            dirty = True
            new_lookups += 1
            # A full backfill can be thousands of requests at 1/sec (an hour
            # or more) — save every 25 so an interruption partway through
            # doesn't throw away everything geocoded so far.
            if new_lookups % 25 == 0:
                save_geocode_cache(cache)
                print(f"  ...{new_lookups} geocoded so far", file=sys.stderr)
            time.sleep(1.1)  # Nominatim usage policy: max 1 request/second
        if locality:
            kind, canon = classify_address(locality)
            if kind in ("tbilisi", "region"):
                resolved[addr] = (kind, canon)
    if dirty:
        save_geocode_cache(cache)
    if new_lookups:
        print(f"  geocoded {new_lookups} new addresses via Nominatim", file=sys.stderr)
    return resolved


def build_geo_summary(wb_rows):
    """Aggregates delivery-address geography across all non-cancelled
    waybills (STATUS=-2 excluded — a cancelled waybill never delivered
    anywhere). Returns are kept (their address was still a real delivery
    destination before the return), so amounts are signed the same way as
    everywhere else in this pipeline (return amounts already negated in
    build_waybill_rows).

    Two-pass classification: plain keyword matching first (fast, no
    network), then anything that landed as "Tbilisi but unknown district" or
    "has an address but no recognized city at all" gets a second attempt via
    live OpenStreetMap geocoding (see resolve_ambiguous_addresses) — real map
    data instead of guessing street-to-district mappings from memory."""
    live_rows = [r for r in wb_rows if r.get("s") != "-2"]
    first_pass = [(r, classify_address(r.get("e") or "")) for r in live_rows]

    ambiguous_addrs = {}
    for r, (kind, canon) in first_pass:
        if (kind == "tbilisi" and canon == "სხვა რაიონი") or kind == "other":
            ambiguous_addrs[r.get("e") or ""] = (kind == "tbilisi")
    cache = load_geocode_cache()
    resolved = resolve_ambiguous_addresses(list(ambiguous_addrs.items()), cache)

    tbilisi = defaultdict(lambda: {"count": 0, "amount": 0.0})
    regions = defaultdict(lambda: {"count": 0, "amount": 0.0})
    # Split "couldn't classify" into two honest buckets: no address recorded
    # at all (nothing to classify — most of this bucket in practice) vs. an
    # address that IS present but doesn't mention a recognized city/district
    # even after the geocoding pass (a genuine gap).
    no_address_count = 0
    no_address_amount = 0.0
    other_count = 0
    other_amount = 0.0
    total = 0
    for r, (kind, canon) in first_pass:
        total += 1
        amt = r.get("a") or 0.0
        addr = r.get("e") or ""
        if addr in resolved:
            kind, canon = resolved[addr]
        if kind == "tbilisi":
            tbilisi[canon]["count"] += 1
            tbilisi[canon]["amount"] += amt
        elif kind == "region":
            regions[canon]["count"] += 1
            regions[canon]["amount"] += amt
        elif kind == "empty":
            no_address_count += 1
            no_address_amount += amt
        else:
            other_count += 1
            other_amount += amt

    def to_sorted_list(d):
        return sorted(
            [{"name": k, "count": v["count"], "amount": round(v["amount"], 2)} for k, v in d.items()],
            key=lambda x: -x["count"],
        )

    tbilisi_list = to_sorted_list(tbilisi)
    regions_list = to_sorted_list(regions)
    return {
        "total": total,
        "tbilisi": tbilisi_list,
        "regions": regions_list,
        "tbilisiTotal": sum(x["count"] for x in tbilisi_list),
        "regionsTotal": sum(x["count"] for x in regions_list),
        "noAddressCount": no_address_count,
        "noAddressAmount": round(no_address_amount, 2),
        "otherCount": other_count,
        "otherAmount": round(other_amount, 2),
    }


def fetch_waybills(start=None):
    client = Client(WAYBILL_WSDL)
    end = datetime.now()
    result = client.service.get_waybills(
        su=SU, sp=SP,
        itypes=None, buyer_tin=None, statuses=None, car_number=None,
        begin_date_s=start or START, begin_date_e=end,
        create_date_s=None, create_date_e=None,
        driver_tin=None,
        delivery_date_s=None, delivery_date_e=None,
        full_amount=None, waybill_number=None,
        close_date_s=None, close_date_e=None,
        s_user_ids=None, comment=None,
    )
    waybills = []
    for wb in result.findall("WAYBILL"):
        row = {child.tag: (child.text or "") for child in wb if child.tag not in ("SUB_WAYBILLS", "GOODS_LIST")}
        waybills.append(row)
    return waybills


def build_waybill_rows(raw):
    rows = []
    skipped = 0
    for r in raw:
        if not r.get("WAYBILL_NUMBER"):
            skipped += 1
            continue
        amount = float(r["FULL_AMOUNT"]) if r.get("FULL_AMOUNT") else 0.0
        if r.get("TYPE") == "5":
            amount = -amount
        rows.append({
            "i": r.get("ID", ""),
            "n": r.get("WAYBILL_NUMBER", ""),
            "d": r.get("BEGIN_DATE") or "",
            "b": r.get("BUYER_NAME") or "დაუდგენელი",
            "t": r.get("BUYER_TIN", ""),
            "a": amount,
            "s": r.get("STATUS", ""),
            "y": r.get("TYPE", ""),
            "c": r.get("CAR_NUMBER") or "",
            "e": r.get("END_ADDRESS") or "",
        })
    return rows, skipped


OWN_TIN = SU.split(":")[-1]  # "API:402145362" -> company TIN, see volta_rsge_api.md


def fetch_purchase_waybills(start=None):
    """
    Buyer-side register: every waybill where Volta is the BUYER (i.e. Volta's
    purchases from its suppliers), via get_buyer_waybills. Two quirks found by
    testing directly against the live API (2026-09-04):
      - the buyer-side call ignores begin_date_s/e entirely (returned 0 rows
        for any begin_date window) and only filters on create_date_s/e — so
        the window is passed as create_date here. In practice CREATE_DATE ==
        BEGIN_DATE for every one of the ~4,900 rows in the current window, so
        the dashboard still displays BEGIN_DATE for consistency with the
        seller-side tab.
      - the response schema differs from get_waybills: the counterparty is
        SELLER_NAME/SELLER_TIN (BUYER_* is always Volta itself), plus extra
        IS_CONFIRMED / INVOICE_ID / WAYBILL_COMMENT fields.
    """
    client = Client(WAYBILL_WSDL)
    end = datetime.now()
    result = client.service.get_buyer_waybills(
        su=SU, sp=SP,
        itypes=None, seller_tin=None, statuses=None, car_number=None,
        begin_date_s=None, begin_date_e=None,
        create_date_s=start or START, create_date_e=end,
        driver_tin=None,
        delivery_date_s=None, delivery_date_e=None,
        full_amount=None, waybill_number=None,
        close_date_s=None, close_date_e=None,
        s_user_ids=None, comment=None,
    )
    waybills = []
    for wb in result.findall("WAYBILL"):
        row = {child.tag: (child.text or "") for child in wb if child.tag not in ("SUB_WAYBILLS", "GOODS_LIST")}
        waybills.append(row)
    return waybills


def build_purchase_rows(raw):
    """
    Compact rows for the Vendors (მომწოდებლები) tab. Excluded up front, not
    just filtered client-side, because the tab is a purchases pivot and none
    of these are purchases: cancelled waybills (STATUS=-2 — never delivered),
    unnumbered ones (same rule as the seller-side register), and Volta→Volta
    internal transfers (SELLER_TIN == own TIN, TYPE=1, zero amount — warehouse
    moves that happen to show up on the buyer side too). TYPE=5 (goods
    return) rows here are issued by the VENDOR with Volta as buyer — i.e.
    Volta sending goods back to the supplier — so the amount is negated
    (purchase reduction), mirroring the validated sign convention for Volta's
    own customer returns on the seller-side tab. Checked 2026-09-04: every
    TYPE=5 seller in the window is one of the known suppliers, none are
    retail customers, so negating them is a pure vendor-netting effect.
    """
    rows = []
    skipped = 0
    for r in raw:
        if not r.get("WAYBILL_NUMBER") or r.get("STATUS") == "-2" or r.get("SELLER_TIN") == OWN_TIN:
            skipped += 1
            continue
        amount = float(r["FULL_AMOUNT"]) if r.get("FULL_AMOUNT") else 0.0
        if r.get("TYPE") == "5":
            amount = -amount
        rows.append({
            "i": r.get("ID", ""),
            "n": r.get("WAYBILL_NUMBER", ""),
            "d": r.get("BEGIN_DATE") or r.get("CREATE_DATE") or "",
            "v": (r.get("SELLER_NAME") or "დაუდგენელი").strip(),
            "t": r.get("SELLER_TIN", ""),
            "a": amount,
            "s": r.get("STATUS", ""),
            "y": r.get("TYPE", ""),
            "c": (r.get("WAYBILL_COMMENT") or "").strip(),
        })
    return rows, skipped


def fetch_purchase_goods(start=None):
    """
    Line items for every buyer-side waybill in one call —
    get_buyer_waybilll_goods_list (sic, RS.ge's own triple-l spelling) returns
    one <WAYBILL> element PER GOODS LINE (waybill header fields repeated on
    each, plus W_NAME/QUANTITY/PRICE/AMOUNT), so unlike the seller side no
    per-waybill get_waybill() loop is needed. Same create_date-only filtering
    quirk as fetch_purchase_waybills(). Verified 2026-09-04 on the full
    window: every waybill's SUM(AMOUNT) equals its FULL_AMOUNT exactly
    (0 mismatches over 4,931 waybills / 9,966 lines).
    """
    client = Client(WAYBILL_WSDL)
    end = datetime.now()
    result = client.service.get_buyer_waybilll_goods_list(
        su=SU, sp=SP,
        itypes=None, seller_tin=None, statuses=None, car_number=None,
        begin_date_s=None, begin_date_e=None,
        create_date_s=start or START, create_date_e=end,
        driver_tin=None,
        delivery_date_s=None, delivery_date_e=None,
        full_amount=None, waybill_number=None,
        close_date_s=None, close_date_e=None,
        s_user_ids=None, comment=None,
    )
    items = []
    for el in result.findall("WAYBILL"):
        items.append({child.tag: (child.text or "") for child in el})
    return items


def build_purchase_items(raw_items, vend_rows):
    """
    Compact [waybill_number, product_name, qty, amount] lines for the Vendors
    tab's per-product breakdown, restricted to waybills that survived
    build_purchase_rows() (so cancelled/internal lines never leak in) and
    with the amount sign following the waybill's (negative for TYPE=5
    returns to the vendor). Product names are trimmed with inner whitespace
    collapsed — RS.ge free text, the same product often arrives with a
    stray double space.
    """
    sign_by_wb = {r["n"]: (-1.0 if r["a"] < 0 else 1.0) for r in vend_rows}
    out = []
    for it in raw_items:
        n = it.get("WAYBILL_NUMBER") or ""
        if n not in sign_by_wb:
            continue
        name = " ".join((it.get("W_NAME") or "").split()) or "—"
        qty = float(it["QUANTITY"]) if it.get("QUANTITY") else 0.0
        amount = float(it["AMOUNT"]) if it.get("AMOUNT") else 0.0
        out.append([n, name, qty, sign_by_wb[n] * amount])
    return out


def fetch_invoices():
    """
    get_seller_invoices returns a DataTable as an ADO.NET diffgram whose row
    element is named "invoices" (matches msdata:MainDataTable in the schema)
    under a <DocumentElement> root. zeep's automatic xsd:any binding chokes
    on this shape (LookupError: no element 'DocumentElement'), so the raw
    SOAP envelope is built with zeep and posted/parsed manually instead.
    """
    client = Client(INVOICE_WSDL)
    end = datetime.now()
    node = client.create_message(
        client.service, "get_seller_invoices",
        user_id=INVOICE_USER_ID, un_id=INVOICE_UN_ID,
        s_dt=START, e_dt=end,
        op_s_dt=START, op_e_dt=end,
        invoice_no="", sa_ident_no="", desc="", doc_mos_nom="",
        su=SU, sp=SP,
    )
    envelope = etree.tostring(node)
    headers = {"Content-Type": "text/xml; charset=utf-8", "SOAPAction": "http://tempuri.org/get_seller_invoices"}
    response = client.transport.post(INVOICE_ENDPOINT, envelope, headers)
    root = etree.fromstring(response.content)

    rows = []
    for el in root.iter():
        if etree.QName(el).localname == "invoices":
            row = {etree.QName(child).localname: child.text for child in el}
            rows.append(row)
    return rows


def fetch_buyer_invoices():
    """
    Received (buyer-side) invoices — get_buyer_invoices on the same
    ntosservice, identical parameter list and identical diffgram row shape
    as get_seller_invoices (ORG_NAME/SA_IDENT_NO are the SELLER here), so
    build_invoice_rows() is reused as-is. Same zeep-can't-bind quirk, same
    raw-POST workaround as fetch_invoices(). Probed 2026-09-04: 2,758 rows /
    126 sellers since 2025-09-01; TANXA is VAT-inclusive (VAT == TANXA*18/118).
    """
    client = Client(INVOICE_WSDL)
    end = datetime.now()
    node = client.create_message(
        client.service, "get_buyer_invoices",
        user_id=INVOICE_USER_ID, un_id=INVOICE_UN_ID,
        s_dt=START, e_dt=end,
        op_s_dt=START, op_e_dt=end,
        invoice_no="", sa_ident_no="", desc="", doc_mos_nom="",
        su=SU, sp=SP,
    )
    envelope = etree.tostring(node)
    headers = {"Content-Type": "text/xml; charset=utf-8", "SOAPAction": "http://tempuri.org/get_buyer_invoices"}
    response = client.transport.post(INVOICE_ENDPOINT, envelope, headers)
    root = etree.fromstring(response.content)
    rows = []
    for el in root.iter():
        if etree.QName(el).localname == "invoices":
            rows.append({etree.QName(child).localname: child.text for child in el})
    return rows


def build_invoice_rows(raw):
    rows = []
    for r in raw:
        f_series = r.get("F_SERIES") or ""
        f_number = r.get("F_NUMBER") or ""
        rows.append({
            "d": r.get("OPERATION_DT") or "",
            "reg": r.get("REG_DT") or "",
            "f": f"{f_series}-{f_number}".strip("-"),
            "b": r.get("ORG_NAME") or "დაუდგენელი",
            "t": r.get("SA_IDENT_NO") or "",
            "a": float(r["TANXA"]) if r.get("TANXA") else 0.0,
            "v": float(r["VAT"]) if r.get("VAT") else 0.0,
            "s": r.get("STATUS") or "",
        })
    return rows


def fetch_crm_sales():
    """
    "Real" CRM sales since START: Order_Status=5 (the business's own
    established real-sale filter, see volta_sales_monthly.md), Product_ID>1
    (excludes placeholder lead rows). Joined to customers for PID (personal
    ID / TIN, the only field shared with RS.ge waybill data) and to users
    for the sales manager's name.
    """
    conn = pymysql.connect(
        host=DB_HOST, port=DB_PORT, user=DB_USER, password=DB_PASS,
        database=DB_NAME, connect_timeout=15,
    )
    cur = conn.cursor(pymysql.cursors.DictCursor)
    cur.execute("""
        SELECT i.Instalment_ID, c.PID, c.FullName, i.Order_Date, i.Full_Cost,
               u.User_FullName AS Manager_Name, p.Model AS Product_Name
        FROM instalments i
        JOIN customers c ON i.Customer_ID = c.Customer_ID
        LEFT JOIN users u ON i.Sales_Manager = u.User_ID
        LEFT JOIN products p ON i.Product_ID = p.Product_ID
        WHERE i.Order_Status = 5
          AND i.Product_ID > 1
          AND i.Order_Date >= %s
          AND c.PID IS NOT NULL AND c.PID <> ''
    """, (START,))
    rows = cur.fetchall()
    conn.close()
    return rows


def amount_tolerance(amount):
    return max(50.0, 0.05 * amount)


import threading
_thread_local = threading.local()


def _thread_client():
    c = getattr(_thread_local, "client", None)
    if c is None:
        c = Client(WAYBILL_WSDL)
        _thread_local.client = c
    return c


def fetch_waybill_goods_names(waybill_id):
    """
    get_waybills (the bulk register call) does not include GOODS_LIST at
    all; only the singular get_waybill(waybill_id) returns it. One zeep
    Client per worker thread (via threading.local) so the WSDL is only
    parsed once per thread, not once per call.
    """
    try:
        client = _thread_client()
        result = client.service.get_waybill(su=SU, sp=SP, waybill_id=int(waybill_id))
        names = [g.findtext("W_NAME") for g in result.findall("GOODS_LIST/GOODS")]
        names = [n for n in names if n]
        return ", ".join(names) if names else ""
    except Exception:
        return ""


def fetch_goods_names_bulk(waybill_ids, max_workers=25):
    """Fetch product names for many waybills concurrently (one SOAP call each — see fetch_waybill_goods_names)."""
    cache = {}
    ids = list(dict.fromkeys(waybill_ids))
    with ThreadPoolExecutor(max_workers=max_workers) as ex:
        futures = {ex.submit(fetch_waybill_goods_names, wid): wid for wid in ids}
        for fut in as_completed(futures):
            wid = futures[fut]
            try:
                cache[wid] = fut.result()
            except Exception:
                cache[wid] = ""
    return cache


def fetch_waybill_goods_items(waybill_id):
    """Like fetch_waybill_goods_names, but keeps every GOODS line separately with its quantity
    (and, since 2026-12-02, its AMOUNT — for the Inventory Control tab's per-line drill-down) instead
    of joining names into one display string — for the Inventory Control tab's per-model
    sales/returns quantity, which needs real line-level qty, not just a name."""
    try:
        client = _thread_client()
        result = client.service.get_waybill(su=SU, sp=SP, waybill_id=int(waybill_id))
        items = []
        for g in result.findall("GOODS_LIST/GOODS"):
            name = g.findtext("W_NAME")
            if not name:
                continue
            qty = g.findtext("QUANTITY")
            amount = g.findtext("AMOUNT")
            items.append((name, float(qty) if qty else 0.0, float(amount) if amount else 0.0))
        return items
    except Exception:
        return []


def fetch_sale_items_bulk(waybill_ids, max_workers=25):
    """Fetch line items (product, qty) for many seller waybills concurrently (one SOAP call each —
    see fetch_waybill_goods_items). Measured 2026-12-02: ~10,400 waybills in well under a minute at
    25 workers — fine to run for every non-cancelled seller waybill, not just the reconciliation-
    relevant subset fetch_goods_names_bulk is normally called with."""
    cache = {}
    ids = list(dict.fromkeys(waybill_ids))
    with ThreadPoolExecutor(max_workers=max_workers) as ex:
        futures = {ex.submit(fetch_waybill_goods_items, wid): wid for wid in ids}
        for fut in as_completed(futures):
            wid = futures[fut]
            try:
                cache[wid] = fut.result()
            except Exception:
                cache[wid] = []
    return cache


def build_sale_items(wb_rows):
    """[waybill_number, date, product_name, qty, amount, type] for every non-cancelled seller
    waybill's line items — the sell-side counterpart of build_purchase_items(), for the Inventory
    Control tab (inventory_reconciliation.py). `type` is the waybill's own TYPE string ('5' = a
    return from a customer back to Volta; anything else is an outgoing sale/delivery) so the caller
    can split sales from returns without a second lookup. `amount` is negated for TYPE=5 lines, same
    manual sign convention build_purchase_rows() uses on the buy side (RS.ge's own AMOUNT is always
    a positive magnitude, regardless of type)."""
    ids = [r["i"] for r in wb_rows if r["s"] != "-2"]
    goods = fetch_sale_items_bulk(ids)
    by_id = {r["i"]: r for r in wb_rows}
    out = []
    for wid, items in goods.items():
        r = by_id.get(wid)
        if not r:
            continue
        for name, qty, amount in items:
            if r["y"] == "5":
                amount = -amount
            out.append([r["n"], r["d"], name, qty, amount, r["y"]])
    return out


LOGISTICS_STATUS_PATH = HERE / "logistics_status_by_case.json"


def load_logistics_status():
    """Case_id (== CRM Instalment_ID) -> logistics status, manually extracted
    from the "შეკვეთები" sheet of the separate Volta Order Management Google
    Sheet (see extract_logistics_status.py) — NOT a live connection, this
    file is a point-in-time snapshot refreshed by re-running that script
    whenever a fresh pull is needed. Missing file just means no logistics
    data is shown, not a pipeline error."""
    if not LOGISTICS_STATUS_PATH.is_file():
        return {}
    return json.loads(LOGISTICS_STATUS_PATH.read_text(encoding="utf-8"))


def build_reconciliation(crm_rows, waybill_raw, logistics_status=None):
    logistics_status = logistics_status or {}
    """
    Per-PID bipartite match: each CRM sale is paired with at most one
    waybill on the same buyer TIN, within RECON_DATE_TOL_DAYS days and a
    5%-or-50-GEL amount tolerance, greedily assigning the closest pairs
    first (by combined normalized date+amount distance) so one waybill
    can't double-count against two different sales. Cancelled (-2) and
    return (TYPE=5) waybills are excluded from the matching pool — they
    don't represent a valid "goods delivered for this sale" event.

    Returns three views (embedded together so the dashboard tab can filter
    client-side without re-fetching):
    - "matched": one row per matched CRM sale, with its actual paired waybill.
    - "missing": one row per unmatched CRM sale, with the nearest same-TIN
      waybill (regardless of tolerance) as a diagnostic, since the amount
      tolerance can legitimately miss cases where one CRM sale's goods were
      delivered as two separate partial waybills (see "byPerson" below).
    - "byPerson": every CRM sale and every waybill for every buyer TIN that
      has at least one CRM sale in the period, grouped by TIN and sorted by
      date, so a person's full timeline can be eyeballed manually — this is
      the fallback for exactly the split-delivery case the amount-tolerance
      matching can't handle on its own (one sale, two partial waybills).
    """
    valid_wb = [
        w for w in waybill_raw
        if w.get("WAYBILL_NUMBER") and w.get("STATUS") != "-2" and w.get("TYPE") != "5" and w.get("BEGIN_DATE")
    ]
    # Permissive sibling of valid_wb: same filters minus the TYPE=5 (return)
    # exclusion, amount pre-negated for returns to match the main waybills
    # tab's own sign convention (see build_waybill_rows). Used ONLY for the
    # byPerson display/total — a return still can't be a *match candidate*
    # for a new CRM sale (valid_wb/wb_by_tin stay unchanged for that), but
    # hiding it entirely from a person's card was a real bug: a delivery
    # that was later returned looks identical to "staff never issued a
    # waybill" if the return itself is invisible. Found 2026-08-27 via PID
    # 13001011126 — an iPhone 16 waybill (+4,060) had no CRM sale behind it
    # (flagged "აკლია გაყიდვა"), but RS.ge also shows a -4,060 return for the
    # same buyer that never appeared anywhere in the tab; including it flips
    # that person's netDiff to ~0 (correctly matched, nothing missing).
    all_wb = [
        w for w in waybill_raw
        if w.get("WAYBILL_NUMBER") and w.get("STATUS") != "-2" and w.get("BEGIN_DATE")
    ]
    crm_by_pid = defaultdict(list)
    for r in crm_rows:
        crm_by_pid[r["PID"]].append(r)
    wb_by_tin = defaultdict(list)
    for w in valid_wb:
        wb_by_tin[w["BUYER_TIN"]].append(w)
    wb_by_tin_all = defaultdict(list)
    for w in all_wb:
        wb_by_tin_all[w["BUYER_TIN"]].append(w)

    # Product names require one SOAP call per waybill (get_waybills, the bulk
    # register call, has no GOODS_LIST at all) — prefetch concurrently for
    # every waybill belonging to a buyer who has at least one CRM sale in the
    # period (matching pool AND the fuller display list, so returns get a
    # product name too), so matched/missing/byPerson can all reuse the cache.
    relevant_wb_ids = [w["ID"] for pid in crm_by_pid for w in wb_by_tin_all.get(pid, [])]
    print(f"  prefetching product names for {len(set(relevant_wb_ids))} waybills...", file=sys.stderr)
    goods_cache = fetch_goods_names_bulk(relevant_wb_ids)

    matched = []
    missing = []
    by_person = []

    for pid, sales in crm_by_pid.items():
        candidates = wb_by_tin.get(pid, [])
        pairs = []
        for ci, c in enumerate(sales):
            c_amt = float(c["Full_Cost"])
            c_date = c["Order_Date"]
            tol = amount_tolerance(c_amt)
            for wi, w in enumerate(candidates):
                w_amt = float(w["FULL_AMOUNT"]) if w.get("FULL_AMOUNT") else 0.0
                w_date = datetime.fromisoformat(w["BEGIN_DATE"])
                date_diff = abs((w_date - c_date).days)
                amt_diff = abs(w_amt - c_amt)
                if date_diff <= RECON_DATE_TOL_DAYS and amt_diff <= tol:
                    score = date_diff / RECON_DATE_TOL_DAYS + amt_diff / tol
                    pairs.append((score, ci, wi))
        pairs.sort(key=lambda x: x[0])
        used_ci, used_wi = set(), set()
        for score, ci, wi in pairs:
            if ci in used_ci or wi in used_wi:
                continue
            used_ci.add(ci)
            used_wi.add(wi)
            c = sales[ci]
            w = candidates[wi]
            c_amt = float(c["Full_Cost"])
            w_amt = float(w["FULL_AMOUNT"]) if w.get("FULL_AMOUNT") else 0.0
            matched.append({
                "d": c["Order_Date"].isoformat(),
                "id": c["Instalment_ID"],
                "b": c["FullName"] or "",
                "t": pid,
                "mgr": c.get("Manager_Name") or "—",
                "prodDb": c.get("Product_Name") or "—",
                "amtDb": c_amt,
                "prodWb": goods_cache.get(w["ID"], "") or "—",
                "amtWb": w_amt,
                "dateWb": w["BEGIN_DATE"],
                "wbNumber": w.get("WAYBILL_NUMBER", ""),
                "diff": w_amt - c_amt,
            })

        for ci, c in enumerate(sales):
            if ci in used_ci:
                continue
            c_amt = float(c["Full_Cost"])
            c_date = c["Order_Date"]
            if not candidates:
                wb_prod, wb_amt, wb_date, wb_number = None, None, None, None
            else:
                nearest = min(candidates, key=lambda w: abs((datetime.fromisoformat(w["BEGIN_DATE"]) - c_date).days))
                wb_number = nearest.get("WAYBILL_NUMBER", "")
                wb_date = nearest["BEGIN_DATE"]
                wb_amt = float(nearest["FULL_AMOUNT"]) if nearest.get("FULL_AMOUNT") else 0.0
                wb_prod = goods_cache.get(nearest["ID"], "")
            missing.append({
                "d": c_date.isoformat(),
                "id": c["Instalment_ID"],
                "b": c["FullName"] or "",
                "t": pid,
                "mgr": c.get("Manager_Name") or "—",
                "prodDb": c.get("Product_Name") or "—",
                "amtDb": c_amt,
                "prodWb": wb_prod or "—",
                "amtWb": wb_amt,
                "dateWb": wb_date,
                "wbNumber": wb_number,
                "diff": (wb_amt - c_amt) if wb_amt is not None else None,
            })

        matched_wb_ids = {candidates[wi]["ID"] for wi in used_wi}
        all_candidates = sorted(wb_by_tin_all.get(pid, []), key=lambda w: w["BEGIN_DATE"])
        name = sales[0]["FullName"] or ""
        by_person.append({
            "t": pid,
            "b": name,
            "sales": [
                {
                    "d": c["Order_Date"].isoformat(),
                    "id": c["Instalment_ID"],
                    "prod": c.get("Product_Name") or "—",
                    "a": float(c["Full_Cost"]),
                    "mgr": c.get("Manager_Name") or "—",
                    "matched": ci in used_ci,
                    "logi": logistics_status.get(str(c["Instalment_ID"])),
                }
                for ci, c in enumerate(sales)
            ],
            "waybills": [
                {
                    "d": w["BEGIN_DATE"],
                    "n": w.get("WAYBILL_NUMBER", ""),
                    "prod": goods_cache.get(w["ID"], "") or "—",
                    "a": (-float(w["FULL_AMOUNT"]) if w.get("TYPE") == "5" else float(w["FULL_AMOUNT"])) if w.get("FULL_AMOUNT") else 0.0,
                    "matched": w["ID"] in matched_wb_ids,
                    "isReturn": w.get("TYPE") == "5",
                }
                for w in all_candidates
            ],
        })

    # Person-level net-difference: the trustworthy "is something actually
    # wrong here?" signal, matching the dashboard's computePeopleForRange()
    # logic exactly (see volta_sales_waybill_reconciliation.md). A person's
    # individual sale<->waybill pairwise match can fail the ±45d/±5%
    # tolerance while their totals still net to ~0 (goods delivered via
    # split/partial waybills) — that's not a real gap, so status is judged
    # by (CRM total - waybill total) per PID, never by counting sale-level
    # match flags. The SIGN of that difference tells us which of two very
    # different problems it is: positive means a real CRM sale has no
    # waybill ("აკლია ზედნადები" — compliance risk); negative means a
    # waybill exists for goods that were never recorded as a CRM sale
    # ("აკლია გაყიდვა" — an unrecorded sale). Lumping both into one
    # "missing" bucket hid the second failure mode entirely (see the
    # "positive vs negative net-diff" fix note).
    NET_TOL = 1.0
    for p in by_person:
        sales_total = sum(s["a"] for s in p["sales"])
        wb_total = sum(w["a"] for w in p["waybills"])
        p["salesTotal"] = sales_total
        p["wbTotal"] = wb_total
        p["netDiff"] = sales_total - wb_total

    missing_wb_people = [p for p in by_person if p["netDiff"] >= NET_TOL]
    missing_sale_people = [p for p in by_person if p["netDiff"] <= -NET_TOL]
    matched_people = [p for p in by_person if abs(p["netDiff"]) < NET_TOL]
    risk_amount_wb = sum(p["netDiff"] for p in missing_wb_people)
    risk_amount_sale = sum(-p["netDiff"] for p in missing_sale_people)

    total = len(crm_rows)
    missing_amount = sum(m["amtDb"] for m in missing)
    return {
        "summary": {
            # sale-level flat counts — kept for reference only, NOT the
            # number to show/export as "missing". Use the people.* fields.
            "total": total,
            "matched": len(matched),
            "missing": len(missing),
            "missingAmount": missing_amount,
            # person-level (net-diff) counts — these are the trustworthy numbers.
            "totalPeople": len(by_person),
            "matchedPeople": len(matched_people),
            "missingWbPeople": len(missing_wb_people),
            "missingSalePeople": len(missing_sale_people),
            "riskAmountWb": risk_amount_wb,
            "riskAmountSale": risk_amount_sale,
            "riskAmount": risk_amount_wb + risk_amount_sale,
        },
        "matched": matched,
        "missing": missing,
        "byPerson": by_person,
    }


def build_excel_report(recon, wb_rows, inv_rows):
    """
    Full "Accounting" export (fixed filename, overwritten daily) — every tab
    of the merged Accounting nav-group (see volta_analytics_merge memory),
    not just reconciliation: the raw ზედნადებები/ანგარიშ-ფაქტურები registers
    plus the full person-level reconciliation. Mirrors everything the
    dashboard holds so the underlying data can be audited/filtered/corrected
    directly in Excel rather than only spot-checked in the browser. A person
    counts as "აკლია ზედნადები" only if their CRM-sales total and waybill
    total don't net out (|diff| >= 1 GEL), never by a raw per-sale
    match-flag count — see the "KPI/chart consistency fix" note in
    volta_sales_waybill_reconciliation.md. Six sheets: ზედნადებები (full
    waybill register), ანგარიშ-ფაქტურები (full invoice register), შეჯამება
    (reconciliation summary), პირები (one row per buyer — ALL of them,
    matched and missing alike, with a status column + AutoFilter), დეტალები
    (every sale + waybill line item for every one of those buyers),
    გაყიდვები პირადობის მიხედვით (person-card format).
    """
    summary = recon["summary"]
    by_person = recon["byPerson"]
    NET_TOL = 1.0
    all_people = sorted(by_person, key=lambda p: abs(p["netDiff"]), reverse=True)

    def person_status(p):
        if p["netDiff"] >= NET_TOL:
            return "აკლია ზედნადები"
        if p["netDiff"] <= -NET_TOL:
            return "აკლია გაყიდვა"
        return "დაწყვილებული"

    base_font = "Arial"
    header_fill = PatternFill(start_color="1B2224", end_color="1B2224", fill_type="solid")
    header_font = Font(name=base_font, bold=True, color="FFFFFF", size=11)
    title_font = Font(name=base_font, bold=True, size=14)
    note_font = Font(name=base_font, italic=True, size=9, color="5B6B6E")
    cell_font = Font(name=base_font, size=10)
    bold_font = Font(name=base_font, bold=True, size=10)

    wb = Workbook()

    STATUS_MAP_WB = {
        "2": "დასრულებული", "1": "აქტიური", "8": "გადამზიდავთან",
        "-2": "გაუქმებული", "0": "შენახული", "-1": "წაშლილი",
    }
    TYPE_MAP_WB = {
        "1": "შიდა გადაზიდვა", "2": "მიწოდება ტრანსპორტირებით", "3": "მიწოდება ტრანსპორტირების გარეშე",
        "4": "დისტრიბუცია", "5": "საქონლის დაბრუნება", "6": "ქვე-ზედნადები",
    }
    STATUS_MAP_INV = {
        "0": "ახალი", "1": "დასადასტურებელი", "2": "დადასტურებული", "3": "კორექტირებული (პირველადი)",
        "4": "ახალი კორექტირება", "5": "კორექტ. დასადასტურებელი", "8": "კორექტ. დადასტურებული",
    }

    def naive_dt(s):
        # REG_DT (invoices) comes back with a timezone offset; BEGIN_DATE/OPERATION_DT
        # don't. openpyxl refuses to write a tz-aware datetime at all, so always strip it.
        if not s:
            return None
        return datetime.fromisoformat(s).replace(tzinfo=None)

    ws0 = wb.active
    ws0.title = "ზედნადებები"
    headers0 = ["თარიღი", "ზედნადების №", "მყიდველი", "პ/ნ", "თანხა (₾)", "სტატუსი", "ტიპი", "ავტომობილი", "მისამართი"]
    for col, h in enumerate(headers0, start=1):
        c = ws0.cell(row=1, column=col, value=h)
        c.font = header_font
        c.fill = header_fill
        c.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
    for i, r in enumerate(sorted(wb_rows, key=lambda r: r["d"], reverse=True), start=2):
        ws0.cell(row=i, column=1, value=naive_dt(r["d"])).number_format = "DD.MM.YYYY HH:MM"
        ws0.cell(row=i, column=2, value=r["n"])
        ws0.cell(row=i, column=3, value=r["b"])
        ws0.cell(row=i, column=4, value=r["t"])
        ws0.cell(row=i, column=5, value=r["a"]).number_format = "#,##0"
        ws0.cell(row=i, column=6, value=STATUS_MAP_WB.get(r["s"], r["s"]))
        ws0.cell(row=i, column=7, value=TYPE_MAP_WB.get(r["y"], r["y"]))
        ws0.cell(row=i, column=8, value=r["c"])
        ws0.cell(row=i, column=9, value=r["e"])
        for col in range(1, 10):
            ws0.cell(row=i, column=col).font = cell_font
    last_row0 = len(wb_rows) + 1
    widths0 = [18, 14, 34, 13, 12, 14, 24, 12, 40]
    for col, w in enumerate(widths0, start=1):
        ws0.column_dimensions[get_column_letter(col)].width = w
    ws0.freeze_panes = "A2"
    ws0.auto_filter.ref = f"A1:I{last_row0}"

    ws00 = wb.create_sheet("ანგარიშ-ფაქტურები")
    headers00 = ["პერიოდი", "რეგისტრაციის თარიღი", "ფაქტურის №", "მყიდველი", "პ/ნ", "თანხა (₾)", "დღგ (₾)", "სტატუსი"]
    for col, h in enumerate(headers00, start=1):
        c = ws00.cell(row=1, column=col, value=h)
        c.font = header_font
        c.fill = header_fill
        c.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
    for i, r in enumerate(sorted(inv_rows, key=lambda r: r["d"], reverse=True), start=2):
        ws00.cell(row=i, column=1, value=naive_dt(r["d"])).number_format = "DD.MM.YYYY"
        ws00.cell(row=i, column=2, value=naive_dt(r["reg"])).number_format = "DD.MM.YYYY HH:MM"
        ws00.cell(row=i, column=3, value=r["f"])
        ws00.cell(row=i, column=4, value=r["b"])
        ws00.cell(row=i, column=5, value=r["t"])
        ws00.cell(row=i, column=6, value=r["a"]).number_format = "#,##0"
        ws00.cell(row=i, column=7, value=r["v"]).number_format = "#,##0"
        ws00.cell(row=i, column=8, value=STATUS_MAP_INV.get(r["s"], r["s"]))
        for col in range(1, 9):
            ws00.cell(row=i, column=col).font = cell_font
    last_row00 = len(inv_rows) + 1
    widths00 = [14, 18, 14, 34, 13, 12, 12, 22]
    for col, w in enumerate(widths00, start=1):
        ws00.column_dimensions[get_column_letter(col)].width = w
    ws00.freeze_panes = "A2"
    ws00.auto_filter.ref = f"A1:H{last_row00}"

    ws = wb.create_sheet("შეჯამება")
    ws["A1"] = "ვოლტა — გაყიდვა ↔ ზედნადები შედარება"
    ws["A1"].font = title_font
    ws["A2"] = ("წყარო: myvolta.info CRM (instalments, Order_Status=5) + RS.ge WayBillService · "
                "გენერირებულია: " + datetime.now().strftime("%d.%m.%Y %H:%M"))
    ws["A2"].font = note_font

    labels = [
        ("სულ მყიდველი (2025-09-01-დან, PID-ით)", summary["totalPeople"]),
        ("დაწყვილებული მყიდველი (სხვაობა < 1₾)", summary["matchedPeople"]),
        ("აკლია ზედნადები (მყიდველი — გაყიდვაა, ზედნადები არა)", summary["missingWbPeople"]),
        ("რისკის ქვეშ თანხა — აკლია ზედნადები (₾)", summary["riskAmountWb"]),
        ("აკლია გაყიდვა (მყიდველი — ზედნადებია, გაყიდვა CRM-ში არა)", summary["missingSalePeople"]),
        ("რისკის ქვეშ თანხა — აკლია გაყიდვა (₾)", summary["riskAmountSale"]),
    ]
    row = 4
    for label, val in labels:
        ws.cell(row=row, column=1, value=label).font = cell_font
        c = ws.cell(row=row, column=2, value=val)
        c.font = bold_font
        if "თანხა" in label:
            c.number_format = "#,##0"
        row += 1

    ws.cell(row=row, column=1, value="დაფარვის % (=B5/B4)").font = cell_font
    cov = ws.cell(row=row, column=2, value="=B5/B4")
    cov.font = bold_font
    cov.number_format = "0.0%"
    row += 2

    ws.cell(row=row, column=1, value="მეთოდოლოგია:").font = bold_font
    row += 1
    methodology = [
        "დაშვება არის პირზე (პ/ნ = TIN) დაფუძნებული: შედარებულია მისი CRM გაყიდვების ჯამური თანხა და",
        "ამავე პერიოდის ზედნადებების ჯამური თანხა. თუ სხვაობა 1₾-ზე ნაკლებია, პირი ითვლება დაწყვილებულად —",
        "თუნდაც ცალკეული გაყიდვა-ზედნადები წყვილმა ვერ გაიაროს ±45-დღიანი/±5%-იანი ტოლერანტობა",
        "(მაგ. ერთი გაყიდვა მიტანილია ორი ცალკეული ზედნადებით). სხვაობის ნიშანი განსაზღვრავს პრობლემის ტიპს:",
        "დადებითი სხვაობა (CRM > ზედნადები) ნიშნავს 'აკლია ზედნადები'-ს — რეალური გაყიდვაა გატარებული,",
        "მაგრამ ზედნადები არ გამოწერილა (საგადასახადო რისკი). უარყოფითი სხვაობა (ზედნადები > CRM) ნიშნავს",
        "'აკლია გაყიდვა'-ს — ზედნადები გამოწერილია, მაგრამ CRM-ში შესაბამისი გაყიდვა არ ჩანს (შემოსავალი",
        "შეიძლება არასწორად აღრიცხულა). 'პირები' გვერდზე ყველა მყიდველია — გამოიყენე 'სტატუსი' სვეტის",
        "ფილტრი (AutoFilter, C სვეტი) ბრაუზერის ყველა/დაწყვილებული/აკლია ზედნადები/აკლია გაყიდვა ფილტრების",
        "იმეორებლად. 'დეტალები' გვერდზე ყველა ამ მყიდველის ცალკეული გაყიდვა და ზედნადები ცალ-ცალკეა —",
        "ეს არის ზუსტად ის, რასაც დეშბორდზე პირის ბარათი აჩვენებს.",
        "გაუქმებული ზედნადებები არცერთ ჯამში არ ითვლება. 'უკან დაბრუნება' ტიპის ზედნადებები",
        "ჩართულია პირის ჯამში (თანხა უარყოფითად, RS.ge-ის საკუთარი კონვენციის მიხედვით) — ისინი",
        "მხოლოდ ახალი გაყიდვის დამწყვილებელ კანდიდატებად არ განიხილება, დაბრუნება ხომ არ ადასტურებს",
        "ახალ მიწოდებას; მაგრამ პირის საერთო სხვაობის (და სტატუსის) გამოთვლაში სრულად ჩართულია.",
    ]
    for line in methodology:
        ws.cell(row=row, column=1, value=line).font = note_font
        row += 1

    ws.column_dimensions["A"].width = 62
    ws.column_dimensions["B"].width = 16

    ws2 = wb.create_sheet("პირები")
    headers = [
        "მყიდველი", "პ/ნ", "სტატუსი", "CRM ჯამი (₾)", "ზედნადებების ჯამი (₾)", "სხვაობა (₾)",
        "გაყიდვების რაოდ.", "ზედნადებების რაოდ.",
    ]
    for col, h in enumerate(headers, start=1):
        c = ws2.cell(row=1, column=col, value=h)
        c.font = header_font
        c.fill = header_fill
        c.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)

    for i, p in enumerate(all_people, start=2):
        status = person_status(p)
        ws2.cell(row=i, column=1, value=p["b"])
        ws2.cell(row=i, column=2, value=p["t"])
        ws2.cell(row=i, column=3, value=status)
        ws2.cell(row=i, column=4, value=p["salesTotal"]).number_format = "#,##0"
        ws2.cell(row=i, column=5, value=p["wbTotal"]).number_format = "#,##0"
        ws2.cell(row=i, column=6, value=p["netDiff"]).number_format = "#,##0;(#,##0)"
        ws2.cell(row=i, column=7, value=len(p["sales"]))
        ws2.cell(row=i, column=8, value=len(p["waybills"]))
        for col in range(1, 9):
            ws2.cell(row=i, column=col).font = cell_font

    last_row = len(all_people) + 1
    total_row = last_row + 2
    ws2.cell(row=total_row, column=1, value="სულ:").font = bold_font
    for col, letter in ((4, "D"), (5, "E"), (6, "F")):
        tc = ws2.cell(row=total_row, column=col, value=f"=SUM({letter}2:{letter}{last_row})")
        tc.font = bold_font
        tc.number_format = "#,##0"

    widths = [26, 14, 18, 16, 18, 14, 14, 16]
    for col, w in enumerate(widths, start=1):
        ws2.column_dimensions[get_column_letter(col)].width = w
    ws2.freeze_panes = "A2"
    ws2.auto_filter.ref = f"A1:H{last_row}"

    ws3 = wb.create_sheet("დეტალები")
    headers3 = [
        "მყიდველი", "პ/ნ", "სტატუსი", "პირის სხვაობა (₾)", "ტიპი", "თარიღი",
        "საბუთის №", "პროდუქტი", "თანხა (₾)", "დაწყვილებული",
    ]
    for col, h in enumerate(headers3, start=1):
        c = ws3.cell(row=1, column=col, value=h)
        c.font = header_font
        c.fill = header_fill
        c.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)

    r = 2
    for p in all_people:
        status = person_status(p)
        items = (
            [("გაყიდვა", s["d"], s["id"], s["prod"], s["a"], s["matched"]) for s in p["sales"]]
            + [("დაბრუნება" if w.get("isReturn") else "ზედნადები", w["d"], w["n"], w["prod"], w["a"], w["matched"]) for w in p["waybills"]]
        )
        items.sort(key=lambda x: x[1])
        for kind, d, doc_no, prod, amt, matched in items:
            ws3.cell(row=r, column=1, value=p["b"])
            ws3.cell(row=r, column=2, value=p["t"])
            ws3.cell(row=r, column=3, value=status)
            ws3.cell(row=r, column=4, value=p["netDiff"]).number_format = "#,##0;(#,##0)"
            ws3.cell(row=r, column=5, value=kind)
            ws3.cell(row=r, column=6, value=datetime.fromisoformat(d)).number_format = "DD.MM.YYYY HH:MM"
            ws3.cell(row=r, column=7, value=doc_no)
            ws3.cell(row=r, column=8, value=prod)
            ws3.cell(row=r, column=9, value=amt).number_format = "#,##0"
            ws3.cell(row=r, column=10, value="კი" if matched else "არა")
            for col in range(1, 11):
                ws3.cell(row=r, column=col).font = cell_font
            r += 1

    last_row3 = r - 1
    widths3 = [26, 14, 18, 16, 12, 16, 14, 34, 14, 14]
    for col, w in enumerate(widths3, start=1):
        ws3.column_dimensions[get_column_letter(col)].width = w
    ws3.freeze_panes = "A2"
    ws3.auto_filter.ref = f"A1:J{last_row3}"

    # ---- "გაყიდვები პირადობის მიხედვით" — the dashboard's person-card view,
    # reproduced block-by-block: CRM sales and waybills side by side per
    # person, in the same newest-sale-first order as the dashboard.
    green = Font(name=base_font, size=10, color="1F7A3D")
    red = Font(name=base_font, size=10, color="B23A3A")
    gray_font = Font(name=base_font, size=10, color="808080")
    amber_font = Font(name=base_font, size=10, color="B8631F")
    empty_font = Font(name=base_font, italic=True, size=9, color="8A9598")
    group_header_font = Font(name=base_font, bold=True, size=9, color="5B6B6E")
    status_color = {"დაწყვილებული": "1F7A3D", "აკლია ზედნადები": "B23A3A", "აკლია გაყიდვა": "B08A16"}

    ws4 = wb.create_sheet("გაყიდვები პირადობის მიხედვით")
    ws4["A1"] = "ვოლტა — გაყიდვები პირადობის მიხედვით (დეშბორდის ბარათების ფორმატი)"
    ws4["A1"].font = title_font
    ws4["A2"] = "დალაგებულია მყიდველის უახლესი CRM გაყიდვის თარიღით (ჯერ უახლესი) — ისევე, როგორც დეშბორდზე."
    ws4["A2"].font = note_font

    def latest_sale_date(p):
        return max((s["d"] for s in p["sales"]), default="")

    people_by_recency = sorted(all_people, key=latest_sale_date, reverse=True)

    r = 4
    for p in people_by_recency:
        status = person_status(p)
        sc = status_color[status]
        head = (f'{p["b"]}  ·  პ/ნ {p["t"]}  ·  CRM {p["salesTotal"]:,.0f}₾ / '
                f'ზედნადები {p["wbTotal"]:,.0f}₾  ·  {status}')
        ws4.cell(row=r, column=1, value=head).font = Font(name=base_font, bold=True, size=11, color=sc)
        dc = ws4.cell(row=r, column=7, value=p["netDiff"])
        dc.number_format = "#,##0;(#,##0)"
        dc.font = Font(name=base_font, bold=True, size=10, color=sc)
        r += 1

        sales_sorted = sorted(p["sales"], key=lambda s: s["d"])
        wbs_sorted = sorted(p["waybills"], key=lambda w: w["d"])
        ws4.cell(row=r, column=1, value="თარიღი").font = group_header_font
        ws4.cell(row=r, column=2, value=f"CRM გაყიდვები ({len(sales_sorted)})").font = group_header_font
        ws4.cell(row=r, column=3, value="თანხა (₾)").font = group_header_font
        ws4.cell(row=r, column=5, value="თარიღი").font = group_header_font
        ws4.cell(row=r, column=6, value=f"ზედნადებები ({len(wbs_sorted)})").font = group_header_font
        ws4.cell(row=r, column=7, value="თანხა (₾)").font = group_header_font
        r += 1

        n = max(len(sales_sorted), len(wbs_sorted), 1)
        for i in range(n):
            if i < len(sales_sorted):
                s = sales_sorted[i]
                fnt = green if s["matched"] else red
                ws4.cell(row=r, column=1, value=datetime.fromisoformat(s["d"])).number_format = "DD.MM.YYYY"
                ws4.cell(row=r, column=1).font = fnt
                ws4.cell(row=r, column=2, value=s["prod"]).font = fnt
                c = ws4.cell(row=r, column=3, value=s["a"])
                c.number_format = "#,##0"
                c.font = fnt
            elif i == 0:
                ws4.cell(row=r, column=2, value="ამ პერიოდში გაყიდვა არ არის").font = empty_font
            if i < len(wbs_sorted):
                w = wbs_sorted[i]
                fnt = amber_font if w.get("isReturn") else (green if w["matched"] else gray_font)
                prod_label = w["prod"] + (" · დაბრუნება" if w.get("isReturn") else "")
                ws4.cell(row=r, column=5, value=datetime.fromisoformat(w["d"])).number_format = "DD.MM.YYYY"
                ws4.cell(row=r, column=5).font = fnt
                ws4.cell(row=r, column=6, value=prod_label).font = fnt
                c = ws4.cell(row=r, column=7, value=w["a"])
                c.number_format = "#,##0"
                c.font = fnt
            elif i == 0:
                ws4.cell(row=r, column=6, value="ამ პერიოდში ზედნადები არ არის").font = empty_font
            r += 1
        r += 1  # spacer row between person blocks

    widths4 = [14, 36, 12, 3, 14, 36, 12]
    for col, w in enumerate(widths4, start=1):
        ws4.column_dimensions[get_column_letter(col)].width = w

    out_path = HERE / "Volta_აკლია_ზედნადები.xlsx"
    wb.save(out_path)
    return out_path


def main():
    print(f"[{datetime.now()}] fetching waybills from RS.ge...", file=sys.stderr)
    raw_wb = fetch_waybills()
    wb_rows, skipped = build_waybill_rows(raw_wb)
    print(f"waybills: fetched {len(raw_wb)}, kept {len(wb_rows)}, skipped {skipped} unnumbered", file=sys.stderr)

    print(f"[{datetime.now()}] fetching invoices from RS.ge...", file=sys.stderr)
    raw_inv = fetch_invoices()
    inv_rows = build_invoice_rows(raw_inv)
    print(f"invoices: fetched {len(inv_rows)}", file=sys.stderr)

    print(f"[{datetime.now()}] fetching CRM sales from MySQL...", file=sys.stderr)
    crm_rows = fetch_crm_sales()
    print(f"CRM sales (Order_Status=5, Product_ID>1): {len(crm_rows)}", file=sys.stderr)

    logistics_status = load_logistics_status()
    print(f"logistics status snapshot: {len(logistics_status)} case_ids", file=sys.stderr)
    recon = build_reconciliation(crm_rows, raw_wb, logistics_status)
    s = recon["summary"]
    print(f"reconciliation (person-level): matched {s['matchedPeople']}, "
          f"missing waybill {s['missingWbPeople']} people ({s['riskAmountWb']:.0f} GEL), "
          f"missing sale {s['missingSalePeople']} people ({s['riskAmountSale']:.0f} GEL)", file=sys.stderr)

    xlsx_path = build_excel_report(recon, wb_rows, inv_rows)
    print(f"wrote {xlsx_path}", file=sys.stderr)

    geo = build_geo_summary(wb_rows)
    print(f"geography: {geo['tbilisiTotal']} თბილისი, {geo['regionsTotal']} რეგიონები, "
          f"{geo['noAddressCount']} მისამართის გარეშე, {geo['otherCount']} დაუზუსტებელი "
          f"(სულ {geo['total']})", file=sys.stderr)

    wb_json = json.dumps(wb_rows, ensure_ascii=False, separators=(",", ":"))
    inv_json = json.dumps(inv_rows, ensure_ascii=False, separators=(",", ":"))
    recon_json = json.dumps(recon, ensure_ascii=False, separators=(",", ":"), default=str)
    geo_json = json.dumps(geo, ensure_ascii=False, separators=(",", ":"))

    template = (HERE / "template.html").read_text(encoding="utf-8")
    out_html = (template
                .replace("__DATA_WB__", wb_json)
                .replace("__DATA_INV__", inv_json)
                .replace("__DATA_RECON__", recon_json)
                .replace("__DATA_GEO__", geo_json)
                # Vendors (purchases) tab is only built for the Gia's-DB copy
                # (refresh_dashboard_gia.py) per the 2026-09-04 request; null
                # here makes template.html hide that tab entirely.
                .replace("__DATA_VEND__", "null")
                .replace("__DATA_VEND_ITEMS__", "null")
                .replace("__DATA_BINV__", "null")
                # Oris <-> RS.ge reconciliation tab is only built for the Gia's-DB copy
                # (refresh_dashboard_gia.py) per the 2026-09-10 request; null here
                # makes the new tab hide itself, same as Vendors/Binv above.
                .replace("__DATA_ORIS_WB__", "null")
                # COGS (RS.ge <-> Oris) tab, same story, 2026-11-30.
                .replace("__DATA_COGS__", "null")
                # Inventory Control tab, same story, 2026-12-02.
                .replace("__DATA_INVCTRL__", "null")
                # Waybill line-item drill-down (Waybills tab), same story, 2026-12-16.
                .replace("__DATA_WBITEMS__", "null")
                # <title> names the Artifact in the gallery; the user renamed
                # this one "RS_Old DB" (2026-09-04) — keep the tag in sync so a
                # daily republish doesn't revert the name.
                .replace("<title>ვოლტას ზედნადებები და ფაქტურები</title>", "<title>RS_Old DB</title>"))
    out_path = HERE / "waybill_dashboard.html"
    out_path.write_text(out_html, encoding="utf-8")
    print(f"wrote {out_path} ({len(out_html.encode('utf-8'))} bytes)", file=sys.stderr)


if __name__ == "__main__":
    main()
