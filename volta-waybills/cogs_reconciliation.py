"""Purchase cost reconciliation for the RS_New DB dashboard's "COGS (RS.ge <-> Oris)" tab.

v1 2026-11-30 (built in another session). v2 2026-12-01, per the user: "შესყიდვები (რაც ახლაა, ოღონდ სწორი
კატეგორიებით და მოდელებით)", "მონაცემები წამოიღე 2026 წლის 1 იანვრიდან", tab stays on Volta Trade Registers
(Gia's DB). Compares, by month, category and MODEL, what RS.ge's purchase waybill lines say Volta paid
vendors against what Oris books for the same goods.

RS.ge side: refresh_dashboard.build_purchase_items()'s [waybill_number, product_name, qty, amount] rows
(amount = the line's FULL_AMOUNT, VAT included), dated by each waybill's own date (build_purchase_rows()'s
'n'/'d').

Oris side: WIRING buys/returns on the same account pattern as oris_reconciliation.py's _oris_side('buy')
(Kredit '3 1 10 x' vs goods / VAT / expense / asset accounts; a return is the reverse, negated), keyed by
the STOCK code at the end of the inventory account ("1 6 10 1 00003" -> STOCK.POINT '00003' -> STOCK.NAME).
Item lines are NET of VAT; the VAT sits on its own line of the same DOC without a stock code, so each doc's
item lines are grossed up by (net + vat) / net (verified 2026-11-30: doc 1011508809, 466.10 + 911.02 net +
247.88 VAT = RS.ge's 1625.00).

Models (v2): neither side has a product id, only free text typed independently in two systems, so each
line is tied to a VoltaStoreDB catalogue product by its MODEL CODE: every catalogue product contributes
keys (its SKU with and without the brand prefix, alphanumeric tokens of its ka/en names, and "series +
number" token pairs like "HONOR X8d" / "GKS 190"), compared with spaces/hyphens/dots removed; a line gets
the product of the LONGEST key found anywhere in its text. Keys must mix letters and digits (or be 7+
digits); unit and colour tokens ("1700W", "92AH", "2WHITE") and generic pair words ("TYPE 1") are not
keys, since they matched unrelated products. 2026 coverage when built: ~88% of the amount on each side
(the rest is mostly furniture with no model code - "საწოლი", "დივანი პუფით" - and a company car).
A line with no catalogue match keeps its own text as the model (identical texts on both sides still pair).

Categories (v2): exactly Sales Monthly's rule (volta-analytics-new-db/build_sales.js): the product's
catalogue category path -> src/product_mapping.json -> categoryEn. When that gives nothing (catalogue
category not in the mapping sheet, or no catalogue match), the v1 keyword fallback (substring of a mapping
key in the product name) is tried before "Uncategorized".
"""
import collections
import json
import os
import re
import sqlite3

import pymysql

ORIS_DATA = os.environ.get('VOLTA_FIN_DATA', 'D:/all/volta/Volta_Accounting')
HERE = os.path.dirname(os.path.abspath(__file__))
# a local copy, else the reporting repo's copy (read only), same fallback as build_sales.js
MAPPING_PATH = next((p for p in (os.path.join(HERE, 'product_mapping.json'),
                                 os.path.join(HERE, '..', 'reporting', 'src', 'product_mapping.json'),
                                 os.path.join(HERE, '..', '..', 'reporting', 'src', 'product_mapping.json'))
                     if os.path.exists(p)), os.path.join(HERE, 'product_mapping.json'))

COGS_START = '2026-01-01'   # user 2026-12-01: "მონაცემები წამოიღე 2026 წლის 1 იანვრიდან"
UNCAT = 'Uncategorized'

_STOCK_CODE_RE = re.compile(r'(\d{4,})$')
_CTRL_RE = re.compile('[' + chr(0) + '-' + chr(31) + chr(127) + '-' + chr(159) + ']')   # C0/C1 control characters
_UNIT_RE = re.compile(r'^\d+(?:W|KW|V|L|ML|MM|CM|M|AH|MAH|GB|TB|HZ|KG|G|BTU|SM|FT|LTR|INCH|PCS|X)$')
_COLOUR_RE = re.compile(r'^\d+(?:BLACK|WHITE|SILVER|GRAY|GREY|BLUE|RED|GOLD|GREEN|PINK|BEIGE|BROWN)$')
_PAIR_STOP = {'TYPE', 'SIZE', 'NO', 'NR', 'MODEL', 'VER', 'VERSION', 'GEN', 'PART', 'SERIES', 'CLASS', 'DIN',
              'AGM', 'HDMI', 'USB', 'WIFI', 'SET', 'PACK', 'DIA', 'MAX', 'MINI', 'PLUS', 'LITE'}


def _norm(s):
    return re.sub(r'[^A-Z0-9]', '', (s or '').upper())


def _is_key(k):
    if _UNIT_RE.match(k) or _COLOUR_RE.match(k):
        return False
    if len(k) >= 7 and k.isdigit():
        return True
    return len(k) >= 5 and bool(re.search(r'\d', k)) and bool(re.search(r'[A-Z]', k))


# ---------------- mapping sheet (same lookup as build_sales.js) ----------------
_MAP = None
_KEYWORDS = None


def _mapping():
    global _MAP
    if _MAP is None:
        _MAP = {k.strip(): v for k, v in json.load(open(MAPPING_PATH, encoding='utf-8')).items()}
    return _MAP


def _label(v):
    s = str(v or '').strip()
    return None if not s or s.lower() == 'none' else s


def _lookup(raw):
    m = _mapping()
    raw = (raw or '').strip()
    if not raw or raw == 'none':
        return None
    if raw in m:
        return m[raw]
    for part in reversed([p.strip() for p in raw.split(',') if p.strip()]):
        if part in m:
            return m[part]
    return None


def _keyword_category(name):
    """v1 fallback: the category of the longest mapping-key segment found inside the text, else None."""
    global _KEYWORDS
    if _KEYWORDS is None:
        seen = {}
        for key, v in _mapping().items():
            cat = _label(v.get('categoryEn'))
            if not cat:
                continue
            for part in (p.strip() for p in key.split(',')):
                if len(part) >= 4 and part not in seen:
                    seen[part] = cat
        _KEYWORDS = sorted(seen.items(), key=lambda kv: -len(kv[0]))
    name = name or ''
    for kw, cat in _KEYWORDS:
        if kw in name:
            return cat
    return None


# ---------------- content rules for what the mapping sheet leaves Uncategorized ----------------
# User 2026-12-01: "Uncategorized-ში რაც არის, ეგ მოდელები შინაარსის მიხედვით გადაანაწილე სხვა კატეგორიებში".
# Applied ONLY when neither the mapping sheet (catalogue path -> product_mapping.json) nor its keyword fallback
# gives a category: first against the catalogue category path (when the line is tied to a catalogue product),
# then against the product text. Ordered, first match wins; placements follow the mapping sheet's own choices
# for similar products (pools / trampolines / bathroom / cookware -> Home & Garden, kids' electric cars -> Toys,
# gas heaters / boilers / convectors -> Large Appliances, headphones -> Mobiles & Accessories, garden tools -> Tools).
# "Non-merchandise" = what Volta bought for its own use, not for resale (the company car, advertising and print,
# office supplies, food and drinks, services, building materials) - purchases on both sides, so they stay in the
# comparison, but not inside a goods category.
_CONTENT_RULES = [
    ('Non-merchandise', r'ავტომობილი|სარეკლამო|პლაკატ|ბანერ|როლაფ|ლაითბოქს|ფლაერ|სავიზიტო|ბრენდირებულ|ბუშტ|ჰელოუ[ი]?ნ|'
                        r'სტიკერ|სერთიფიკატი ჩარჩოთი|დისპენსერ|(^|\s)ყავა(\s|$)|ყავა (ხსნადი|დაფქვილი)|jacobs|მარცვალი ყავა|'
                        r'ჩაი "|შაქარი|ტორტი|ნამცხვარ|ხაჭაპურ|ლობიან|კაპრიჩიოზა|კვატრო ფორმაჯ|რუსტიკა|არაყი|დრაჟე|წყალი სნო|'
                        r'19ლ წყალი|ჭიქა ერთჯერადი|ჭიქა ქაღალდ|ხელსახოცი სველი|საპონი|ნაგვის პარკ|საშრობი პირსახოც|'
                        r'ქაღალდი a4|საბეჭდი\)?ქაღალდ|ჩასანიშნი|კალამი|ბლოკნოტ|სტეპლერ|კონვერტი|სკოჩი|ლენტა სტრეტჩ|'
                        r'შესაფუთი პარკ|კარტრიჯ|ურნა საოფისე|სატრანსპორტო მომსახურება|საგარანტიო|^ორისი$|ცეცხლმაქრ|'
                        r'საწმენდი სითხე|ღრუბელი|მართკ\. მილი|კარბოლუქს|დაფის სადგამ|ტუალეტის ქაღალდ|ელემენტი "duracell|არომატიზატორ|'
                        r'კოკა-კოლა|ხელსახოცი|პაკეტი ნაგვის|აქანდაზ|ცოცხ|მაკარონ|წყალი "|ხელთათმან|სანთელ|ყუთი \d|'
                        r'ფაილი a4|შტამპ|კალკულატორ|სიროფ|საწმენდი|რულეტ|სალფეთქ|თვითწებვადი ქაღალდ|ტილო|ბარათი$|'
                        r'მოცვი|ურნა–საფერფლე|საფერფლე'),
    ('Home & Garden', r'pool|ბასეინ|აუზ'),
    ('Beauty', r'თმის|ფენ-|სავარცხ|hair|shaver|trimmer|straight|dyson.*hs0|სილამაზე|საკრეჭ|ტრიმერ|epilat|ეპილატ|'
               r'^mg\d|\smg\d{4}|multigroom|მრავალფუნქციური საჭრელი'),
    ('Home & Garden', r'^k ?\d|^k silent|მაღალი წნევ|pressure washer'),                     # Kärcher K-series pressure washers
    ('Small Appliances', r'^(fcv|rvc|cvh|vcs|kva|sc|vc|wv|fc) ?\d|^vc |\*eu|vacuum|მტვერსასრუტ|wet ?& ?dry|უთო|^dst|^iron|'
                         r'air fryer|აეროგრილ|ბლენდერ|მიქსერ|წვენსაწურ|ტოსტერ|ყავის აპარატ|ყავის მომზადება|ყავის მადუღარა|'
                         r'coffee maker|coffe maker|coffee grinder|grinder|chopper|meat grinder|ხორცსაკეპ|დეჰიდრატ|ვაკუუმის აპარატ|'
                         r'ორთქლის|ქსოვილის მოვლა|სახლის მოვლა|ჩაიდან|kettle|blender|^grill/|^eta\d'),
    ('Large Appliances', r'კომბი|გამათბობ|gasheater|gas heater|გათბობის ქვაბ|წყლის გამაცხ|წყლის ელ\.? ?გამაცხ|ლიტრიანი უჟანგავი|'
                         r'ბოილერ|კონვექტორ|convector|საკვამურ|კოაქსალ|კოაქსიალური|'
                         r'კონდიციონ|air conditioner|refrigerator|^ref |ref ardesto|მაცივარ|freezer|საყინულე|dishwasher|ჭურჭლის სარეცხ|'
                         r'სარეცხი მანქანა|washing|hood|^hob|ინდუქც|გამწოვ|საცხობი ღუმელ|ღუმელ|გაზქურ|ქურა|oven'),
    ('Computers & Accessories', r'ნოუთბუქ|notebook|laptop|macbook|მონიტორ|monitor|პრინტერ|printer|სკანერ|scanner|'
                                r'კვების წყარო|access point|router|როუტერ|კომპიუტერ|grandstream|poe|switch|მყარი დისკი|hdd|'
                                r'mouse|keyboard|სვიჩი|ac adapter|bnc|კაბელის|usb-c hub|usb to rj45|ethernet|f/utp|cat\.?5|^vt2000'),
    ('Gaming', r'playstation|xbox|dualsense|gaming|გეიმინგ|სათამაშო კონსოლ|nintendo'),
    ('Televisions & Audio', r'tv set|ტელევიზორ|home audio|აუდიო სისტემ|დინამიკ|speaker|soundbar|პროექტორ|projector|^vox|'
                            r'turntable|ფირსაკრავ|კრონშტეინ|tv mount'),
    ('Mobiles & Accessories', r'სმარტფონ|smartphone|მობილურ|ტელეფონ|motorola|moto g|headphone|ყურსასმენ|airpods|earbud|'
                              r'marshall major|გარე ბატარეა(?!.*ninebot)|power ?bank|microsd|memory card'),
    ('Smart Home', r'ჭკვიანი საკეტ|ჭკვიანი სახლ|smart lock|კონტროლი & ავტომატიზაცია|xvr|ჩამწერი|cctv|ვიდეოთვალ'),
    ('Photo & Video', r'დრონ|dji|კამერ|camera|instax|ინსტანტ|ექშენ|ფირი|microphone|მიკროფონ'),
    ('Toys', r'ელ\.? ?მანქან|el\.?manqana|ელექტრო მანქანა|ელ\.? ?მოტო|ბავშვის მოტოციკლ|მოტო მუსიკით|ძრავიანი|მანეჟ|'
             r'სამთვლიან|ჭოჭინა|ჭოჭიანა|ეტლი|თვითგორიალა|გასართობი ცენტრი|გასაბერი რგოლ|სათამაშო|ბავშვთა|violin|ვიოლინო'),
    ('Sport & Fitness', r'scooter|სკუტერ|ninebot|treadmil|walkingpad|სარბენ|ველოსიპედ|(^|\s)ველო(\s|$)|bicycle|ტრენაჟორ|'
                        r'ბიცეპ|ჰანტელ|skates|scates|პალატკა|კარავ'),
    ('Auto Accessories', r'ტრანსმისიის ზეთ|atf|ძრავის|dzravis|zeti|ზეთი|adblue|antifreeze|ანტიფრიზ|სამუხრუჭე|საწვავის სისტემ|'
                         r'ფარსონკ'),
    ('Accessories', r'სამკ[ა]*ული|სამაული|საათ|casio|კასიო|claude bernard|ronda|watch|leather|საფულე|^ჩანთა \d'),
    ('Flooring & Coverings', r'ლამინ|კერამოგრანიტ|ლინოლეუმ|ლინოლიუმ|იატაკი & საფარები|ფილა'),
    ('Doors-Windows & Fittings', r'შიდა კარ|კარ-ფანჯარა|^კარი |ფურნიტურა'),
    ('Paints & Varnishes', r'საღებავ|საღ\. |ლაქი|ლაქები'),
    ('Tools', r'ხერხ|პერფორატ|სახეხ|ფრეზ|ხრახნ|გენერატორ|დაზგ|sand blaster|ქვიშის|თარაზო|საზომი|მანძილმზომ|ელექტრო ტექნიკა|'
              r'სამშენებლო|ბაღის ხელსაწყო|ბაღის მტვერსასრუტ|ბუჩქის საჭრელ|მაკრატელი ბალახის|სეკატორ|შლანგი|garden hose|'
              r'ურიკა|კიბე|შედუღების|საჭრელი დისკი|დამაგრძელებელ|გარდამქმნელ|გარდამქნელ|'
              r'dewalt|scheppach|bosch gsb|makita|crown|ინსტრუმენტ'),
    ('Home & Garden', r'ნაძვის ხე|ნაძვის ხის|საახალწლო|ბატუტ|trampoline|უნიტაზ|აბაზან|საშხაპე|ხელსაბან|ნიჟარ|ონკან|განათება|სანათ|ბრა |'
                      r'chandelier|საკიდელი|pendent|ხელოვნური ხე|cake mould|დანა ხის ტარით|ჭიქა მქრქ|დეკორატიული პანელ|დაუნლაით|როლეტ|პლისელ|ჭურჭელ|cookware|ქვაბების ნაკრები|ტაფა|fry ?pan|frypan|casserole|'
                      r'knives|დანა ჩანგლ|თეფში|grill pan|დაფა საჭრელი|შეიკერ|კოქტეილ|საშრობი ჭურჭლ|მოპი|ნაგვის ურნა|ურნა მეტალ|'
                      r'სურათი|საბანი|გადასაფარებ|ქსოვილის დეკორაც|ცისტერნ|თავსაფარი|სპირტის სახდელ|ღვინ|ბარბექიუ|'
                      r'ეზო & გარე სივრცე|სახლი & დეკორი|სამზარეულო & ჭურჭელი|^6 pcs set ardesto'),
    ('Furniture', r'კუთხე|კუთხის|დივან|სავარძ|საწოლ|მატრას|მატრაც|ლეიბ|ზამბარ|ბუბკა|ორთოპედ|კარადა|ტუმბო|კომოდ|მაგიდა|სკამ|'
                  r'თარო|სტელაჟ|ტანსაცმლის საკიდ|კონსოლი|ორგანაიზერ|სამზარეულო ქვედა|სამზარეულოს ავეჯ|ავეჯ|პუფ|შეზლონგ|chair|pedestal|wardrobe'),
]
_CONTENT_RULES = [(c, re.compile(rx, re.I)) for c, rx in _CONTENT_RULES]


def _content_category(path, text):
    for src in (path or '', text or ''):
        s = src.lower()
        for cat, rx in _CONTENT_RULES:
            if rx.search(s):
                return cat
    return None


# ---------------- catalogue (VoltaStoreDB) ----------------
class Catalogue:
    def __init__(self, db):
        cur = db.cursor()
        cur.execute("""SELECT p.id, p.sku, MAX(CASE WHEN pf.locale='ka_GE' THEN pf.name END),
                              MAX(CASE WHEN pf.locale='en' THEN pf.name END), COALESCE(MAX(ao.admin_name),'')
                       FROM products p LEFT JOIN product_flat pf ON pf.product_id=p.id
                       LEFT JOIN product_attribute_values pb ON pb.product_id=p.id AND pb.attribute_id=25
                       LEFT JOIN attribute_options ao ON ao.id=pb.integer_value
                       GROUP BY p.id, p.sku""")
        prods = cur.fetchall()
        cur.execute("SELECT c.id, c.parent_id, ct.name FROM categories c "
                    "LEFT JOIN category_translations ct ON ct.category_id=c.id AND ct.locale='ka_GE'")
        cats = {i: (p, (n or '').strip()) for i, p, n in cur.fetchall()}
        cur.execute("SELECT product_id, category_id FROM product_categories")
        pcs = collections.defaultdict(list)
        for p, c in cur.fetchall():
            pcs[p].append(c)

        def depth(i):
            d, c = 0, cats.get(i)
            while c and c[0] and c[0] in cats:
                d += 1
                c = cats[c[0]]
            return d

        self.name, self.category, self.path = {}, {}, {}
        key2p = collections.defaultdict(set)
        for pid, sku, ka, en, brand in prods:
            self.name[pid] = (ka or en or sku or str(pid)).strip()
            raw = ','.join(n for n in (cats[i][1] for i in sorted(pcs[pid], key=depth) if i in cats) if n and n != 'none')
            self.path[pid] = raw
            v = _lookup(raw) or {}
            self.category[pid] = _label(v.get('categoryEn')) or _keyword_category(self.name[pid])
            keys = set()
            s, b = _norm(sku), _norm(brand)
            keys.add(s)
            if b and s.startswith(b):
                keys.add(s[len(b):])
            for nm in (ka, en):
                for tok in re.findall(r'[A-Za-z0-9][A-Za-z0-9\-\./]*[A-Za-z0-9]', nm or ''):
                    keys.add(_norm(tok))
                toks = re.findall(r'[A-Za-z0-9]+', nm or '')
                for a, c2 in zip(toks, toks[1:]):
                    if a.isalpha() and len(a) >= 2 and a.upper() not in _PAIR_STOP and re.search(r'\d', c2):
                        keys.add(_norm(a + c2))
            for k in keys:
                if _is_key(k):
                    key2p[k].add(pid)
        # one product per key: prefer one whose category resolves, then the lowest id (colour variants share a code)
        self.key2p = {k: min(ps, key=lambda p: (self.category[p] is None, p)) for k, ps in key2p.items()}
        self._idx = collections.defaultdict(list)
        for k in sorted(self.key2p, key=len, reverse=True):
            self._idx[k[:3]].append(k)
        self._cache = {}

    def match(self, text):
        """-> product id of the longest catalogue key inside the text, or None."""
        if text in self._cache:
            return self._cache[text]
        n, best = _norm(text), None
        for i in range(len(n) - 4):
            for k in self._idx.get(n[i:i + 3], ()):
                if best is not None and len(k) <= len(best):
                    break
                if n.startswith(k, i):
                    best = k
                    break
        pid = self.key2p[best] if best else None
        self._cache[text] = pid
        return pid


def _wb_key(n):
    """waybill-number key shared by RS.ge and Oris: digits only, leading zeros dropped (same as
    oris_reconciliation._key - Oris's DOC holds the RS.ge waybill number, sometimes with a quote/prefix)."""
    d = re.sub(r'\D', '', n or '')
    return d.lstrip('0') or d


def _oris_items(con, names, acc_names):
    """-> (out, returns).
    out: [(date, stock_name, amount, doc, vendor)], amount grossed up to VAT-inclusive (see module doc);
    doc = the posting's DOC (the RS.ge waybill number when the accountant entered one, else ''), vendor =
    ACC_NAME of the vendor account (3 1 10 x). A document = DOC + vendor account; postings with an empty DOC
    are grouped by date + vendor instead (v1 pooled ALL of them into one document, so they all got one averaged
    VAT ratio).
    returns: {doc: {'date','amount','vendor'}} - purchase returns to the vendor (the reverse posting: DEBET
    '3 1 10 x' instead of KREDIT). Found 2026-12-02 (user: "ვფიქრობ რომ ეგენი არ მოდის ამ ტაბზე და ეგ იძლევა
    სხვაობას"): unlike forward purchases, Oris books every one of these straight against a cost/expense
    account ('7 x' or '3 3 40'), never back through the inventory account with a stock code - so they can
    never resolve to a product via `names.get(stock_code)` and were silently dropped (113,527.50 GEL since
    2026-01-01, confirmed before this fix). Returned separately, keyed by DOC, for build() to resolve by
    waybill number instead (see the call site) - every return's DOC is the SAME waybill number as the
    separately-issued RS.ge TYPE=5 return waybill, which does carry the product name."""
    c0 = "DEBET LIKE '1 6%' OR DEBET LIKE '3 3 40%' OR DEBET LIKE '7%' OR DEBET LIKE '2 1%' OR DEBET LIKE '2 5%'"
    c1 = "KREDIT LIKE '1 6%' OR KREDIT LIKE '3 3 40%' OR KREDIT LIKE '7%' OR KREDIT LIKE '2 1%' OR KREDIT LIKE '2 5%'"
    q_fwd = f"SELECT DOC, DATE, DEBET, KREDIT, MONEY FROM WIRING WHERE KREDIT LIKE '3 1 10 %' AND ({c0})"
    q_rev = f"SELECT DOC, DATE, KREDIT, DEBET, -MONEY FROM WIRING WHERE DEBET LIKE '3 1 10 %' AND ({c1})"
    docs = {}
    for doc, date, acc, party, money in con.execute(q_fwd):
        doc = (doc or '').strip().lstrip("'")
        k = (doc, party) if doc else ('', party, date)
        d = docs.setdefault(k, {'doc': doc, 'items': [], 'net': 0.0, 'vat': 0.0, 'party': party})
        m = _STOCK_CODE_RE.search(acc or '')
        if m and names.get(m.group(1)):
            d['items'].append((date, names[m.group(1)], money))
            d['net'] += money
        else:
            d['vat'] += money
    out = []
    for d in docs.values():
        ratio = (d['net'] + d['vat']) / d['net'] if d['net'] else 1.0
        vendor = (acc_names.get(d['party']) or d['party'] or '').strip()
        for date, stock_name, money in d['items']:
            out.append((date, stock_name, money * ratio, d['doc'], vendor))
    returns = {}
    for doc, date, acc, party, money in con.execute(q_rev):
        doc = (doc or '').strip().lstrip("'")
        if not doc:
            continue
        r = returns.setdefault(doc, {'date': date, 'amount': 0.0, 'vendor': (acc_names.get(party) or party or '').strip()})
        r['amount'] += money
        if date < r['date']:
            r['date'] = date
    for r in returns.values():
        r['amount'] = round(r['amount'], 2)
    return out, returns


def build_catalogue(db_conf):
    """Builds the VoltaStoreDB product Catalogue once, so callers that need it for more than one
    reconciliation (COGS and, since 2026-12-02, Inventory Control - see inventory_reconciliation.py)
    don't each open their own MySQL connection and re-run/re-index the same product query."""
    db = pymysql.connect(connect_timeout=15, charset='utf8mb4', **db_conf)
    try:
        return Catalogue(db)
    finally:
        db.close()


def build(vend_items, vend_rows, db_conf, cat=None):
    """vend_items / vend_rows: refresh_dashboard.build_purchase_items() / build_purchase_rows() output.
    db_conf: dict(host, port, user, password, database) for VoltaStoreDB (the catalogue).
    cat: an already-built Catalogue (build_catalogue(db_conf)) to reuse; builds its own if None.
    -> {months, vendors:[name], categories:[{name, months:{m:[rs,oris]}, models:[{name, pid, months:{m:[rs,oris]},
        buys:[[number, vendorIdx, rsDate, orisDate, qty, rs, oris, otherModel]]}]}], meta}

    buys (drill-down, user 2026-12-01: "ჩაშლა დაამატე, მაგალითად რომელი შესყიდვიდან მოდის სხვაობა"): one row per
    purchase of the model - the RS.ge lines and the Oris lines with the same waybill number, summed and paired;
    an Oris line without a waybill number stays its own row. otherModel: for a purchase seen on one side only,
    the model the OTHER side booked that same waybill under (e.g. RS.ge "FB-326NFDWDSS" vs Oris "FT-326NFDWDSS"),
    else ''."""
    if cat is None:
        cat = build_catalogue(db_conf)
    con = sqlite3.connect(os.path.join(ORIS_DATA, 'oris.sqlite'))
    stock_names = dict(con.execute("SELECT POINT, NAME FROM STOCK WHERE POINT<>''"))
    acc_names = dict(con.execute("SELECT COUNT, NAME FROM ACC_NAME"))
    oris_items, oris_returns = _oris_items(con, stock_names, acc_names)
    con.close()

    models = {}   # model key -> {'name','pid','cat','months':{m:[rs,oris]}, 'buys':{buyKey: {...}}}
    meta = {'start': COGS_START, 'rs': 0.0, 'oris': 0.0, 'rsMatched': 0.0, 'orisMatched': 0.0}
    vendors, vidx = [], {}
    models_by_wb = collections.defaultdict(lambda: ({}, {}))   # wb key -> ({rs model key: name}, {oris model key: name})

    def vendor_index(v):
        v = v or ''
        if v not in vidx:
            vidx[v] = len(vendors)
            vendors.append(v)
        return vidx[v]

    def add(side, date, text, amt, number, vendor, qty, seq):
        month = date[:7]
        text = _CTRL_RE.sub('', text or '')   # Oris's export leaves C1 control bytes (e.g. U+0095) in some names
        pid = cat.match(text)
        if pid is not None:
            key, name, c = 'p%d' % pid, cat.name[pid], cat.category[pid] or _keyword_category(text) \
                or _content_category(cat.path[pid], cat.name[pid] + ' | ' + text)
            meta[side + 'Matched'] += amt
        else:
            name = re.sub(r'\s+', ' ', text or '').strip() or '?'
            # only Latin/Georgian letters and digits compared (case, spaces, punctuation ignored), so the two systems'
            # near-identical texts pair - Oris's export also turns symbols like "°С" into "??"
            key, c = 't' + re.sub(r'[^a-z0-9ა-ჰ]+', '', name.lower()), \
                _keyword_category(name) or _content_category('', name)
        meta[side] += amt
        si = 0 if side == 'rs' else 1
        m = models.setdefault(key, {'name': name, 'pid': pid, 'cat': c or UNCAT, 'months': {}, 'buys': {}})
        m['months'].setdefault(month, [0.0, 0.0])[si] += amt
        wk = _wb_key(number)
        bk = wk or ('o%d' % seq)          # an Oris line without a waybill number is its own purchase row
        b = m['buys'].get(bk)
        if b is None:
            b = m['buys'][bk] = {'n': number, 'wk': wk, 'v': vendor_index(vendor), 'd': ['', ''], 'q': 0.0, 'a': [0.0, 0.0]}
        if side == 'rs':
            b['n'] = number                 # RS.ge's own spelling of the number wins
            b['v'] = vendor_index(vendor)   # and its vendor name (the RS.ge legal name)
            b['q'] += qty
        if not b['d'][si] or date < b['d'][si]:
            b['d'][si] = date
        b['a'][si] += amt
        if wk:
            models_by_wb[wk][si][key] = name

    wb_products = collections.defaultdict(list)   # wb key -> [(product name, RS.ge amount), ...] on that waybill
    vend_by_wb = {r['n']: r for r in vend_rows}
    for wb, name, qty, amt in vend_items:
        r = vend_by_wb.get(wb)
        if r and r['d'] and r['d'] >= COGS_START:
            add('rs', r['d'][:10], name, amt, wb, r['v'], qty, 0)
            wb_products[_wb_key(wb)].append((name, amt))
    for seq, (date, name, amt, doc, vendor) in enumerate(oris_items):
        if date >= COGS_START:
            add('oris', date[:10], name, amt, doc, vendor, 0.0, seq)

    # Resolve the returns _oris_items() couldn't name-match (see its docstring): the SAME waybill number
    # is an RS.ge TYPE=5 return waybill already in vend_items with the real product name(s) - split this
    # Oris return across those lines by their own RS.ge share (almost always just one line). A return
    # whose waybill never reached RS.ge at all (not observed in this period, 131/131 matched 2026-12-02)
    # still counts toward the total under its own vendor name rather than being silently dropped again.
    for i, (doc, r) in enumerate(oris_returns.items()):
        if r['date'] < COGS_START:
            continue
        lines = wb_products.get(_wb_key(doc))
        if not lines:
            add('oris', r['date'][:10], r['vendor'] or doc, r['amount'], doc, r['vendor'], 0.0, -(i + 1))
            continue
        total = sum(a for _, a in lines) or 1
        for name, amt in lines:
            add('oris', r['date'][:10], name, r['amount'] * (amt / total), doc, r['vendor'], 0.0, -(i + 1))

    def buys_of(key, m):
        rows = []
        for b in m['buys'].values():
            rs, orv = round(b['a'][0], 2), round(b['a'][1], 2)
            other = ''
            if b['wk'] and (abs(rs) < 0.5) != (abs(orv) < 0.5):
                side_other = 1 if abs(orv) < 0.5 else 0
                # only the other side's models on this waybill that this side does NOT have (i.e. the unpaired ones),
                # not every other item that happens to be on the same multi-item waybill
                mine, theirs = models_by_wb[b['wk']][1 - side_other], models_by_wb[b['wk']][side_other]
                names = sorted({n for k, n in theirs.items() if k != key and k not in mine})
                other = '; '.join(names[:2])
            rows.append([b['n'], b['v'], b['d'][0], b['d'][1], round(b['q'], 3), rs, orv, other])
        rows.sort(key=lambda r: (min(x for x in (r[2], r[3]) if x), r[0]))
        return rows

    cats = {}
    for key, m in models.items():
        c = cats.setdefault(m['cat'], {'name': m['cat'], 'months': {}, 'models': []})
        for mo, (rs, orv) in m['months'].items():
            cm = c['months'].setdefault(mo, [0.0, 0.0])
            cm[0] += rs
            cm[1] += orv
        c['models'].append({'name': m['name'], 'pid': m['pid'],
                            'months': {mo: [round(v[0], 2), round(v[1], 2)] for mo, v in m['months'].items()},
                            'buys': buys_of(key, m)})
    size = lambda months: sum(abs(v[0]) + abs(v[1]) for v in months.values())
    out = []
    for c in cats.values():
        c['models'].sort(key=lambda x: -size(x['months']))
        c['months'] = {mo: [round(v[0], 2), round(v[1], 2)] for mo, v in c['months'].items()}
        out.append(c)
    out.sort(key=lambda c: (c['name'] == UNCAT, -size(c['months'])))
    for k in ('rs', 'oris', 'rsMatched', 'orisMatched'):
        meta[k] = round(meta[k], 2)
    months = sorted({mo for c in out for mo in c['months']})
    return {'months': months, 'vendors': vendors, 'categories': out, 'meta': meta}
