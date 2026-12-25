# Portfolio > Provision Statement NBG (2026-12-08): loan-loss reserve under NBG order 142/04 (Annex 1) by month-end.
#   python build_prov.py [dashboard.html ...]     (default ../deals_amount_migration.html; every file is injected in place)
#   --no-pull   reuse the extracts already in NBG_DIR (no database call)
# Steps: pull.py (VoltaStoreDB extracts into the local NBG_DIR, never git; credentials Volta_Waybills\config.py, read in place)
#        -> compute.py (point-in-time month-end reconstruction, aggregates only) -> freeze -> inject.
# Freeze: a month-end is pinned into prov_frozen.json the first run at least GRACE days after it (late postings land first)
# and is never recomputed again; only unpinned month-ends and today's point come from the fresh computation.
# Run daily by the local refresh_analytics_new_db.py after the builders; idempotent (markers prov-nav / prov-page / prov-script).
import datetime, json, os, re, subprocess, sys

HERE = os.path.dirname(os.path.abspath(__file__))
args = [a for a in sys.argv[1:] if not a.startswith("--")]
TARGETS = [os.path.abspath(a) for a in args] or [os.path.abspath(os.path.join(HERE, "..", "deals_amount_migration.html"))]
NBG_DIR = os.environ.get("NBG_DIR", r"C:\Users\Lenovo\Desktop\Volta_Waybills\nbg_provision")
FIRST = "2025-12-31"          # opening point of 2026 (January's opening reserve)
GRACE = 3                     # days after a month-end before it is pinned
FROZEN = os.path.join(HERE, "prov_frozen.json")

env = dict(os.environ, NBG_DIR=NBG_DIR)
steps = ([] if "--no-pull" in sys.argv else ["pull.py"]) + ["compute.py"]
for s in steps:
    r = subprocess.run([sys.executable, "-X", "utf8", os.path.join(HERE, s)], cwd=HERE, env=env, capture_output=True, text=True,
                       encoding="utf-8", errors="replace")
    print(s, "rc", r.returncode, (r.stdout or "").strip()[-400:])
    if r.returncode:
        print(r.stderr[-2000:])
        sys.exit("%s failed" % s)

fresh = json.load(open(os.path.join(NBG_DIR, "prov_data.json"), encoding="utf-8"))
today = datetime.date.fromisoformat(fresh["generatedAt"])
frozen = json.load(open(FROZEN, encoding="utf-8")) if os.path.isfile(FROZEN) else {"points": {}}
pinned = []
for p in fresh["points"]:
    if p.get("live") or p["d"] < FIRST or p["d"] in frozen["points"]:
        continue
    if (today - datetime.date.fromisoformat(p["d"])).days >= GRACE:
        frozen["points"][p["d"]] = p
        pinned.append(p["d"])
# closed months pinned before the forecast existed get their movement table once (the pinned figures stay as they are)
# the same for the accrued penalty (a CRM month-end record, shown outside the balance)
fill = {p["d"]: p for p in fresh["points"]}
filled = [(d, k) for d, p in frozen["points"].items() for k in ("flow", "pen", "cur") if not p.get(k) and fill.get(d, {}).get(k)]
for d, k in filled:
    frozen["points"][d][k] = fill[d][k]
if filled:
    print("movement / penalty / not-overdue added to pinned", len(filled))
if pinned or filled:
    frozen["points"] = dict(sorted(frozen["points"].items()))
    frozen["frozenThrough"] = max(frozen["points"])
    frozen["rates"] = fresh["rates"]
    json.dump(frozen, open(FROZEN, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
print("pinned", pinned or "nothing new", "| frozen through", frozen.get("frozenThrough"))

pts = dict(frozen["points"])
for p in fresh["points"]:                     # unpinned month-ends (inside the grace window) + today
    if p["d"] >= FIRST and (p.get("live") or p["d"] not in pts):
        pts[p["d"]] = dict(p, live=bool(p.get("live")))
points = [pts[d] for d in sorted(pts)]
data = {"generatedAt": fresh["generatedAt"], "frozenThrough": frozen.get("frozenThrough"), "rates": fresh["rates"], "points": points}
json.dump(data, open(os.path.join(HERE, "prov_data.json"), "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
print("points", [p["d"] + ("*" if p.get("live") else "") for p in points])

# ---------------- inject ----------------
page = open(os.path.join(HERE, "prov_page.html"), encoding="utf-8").read()
code = open(os.path.join(HERE, "prov_script.js"), encoding="utf-8").read()
blob = json.dumps(data, ensure_ascii=False, separators=(",", ":"))
assert "</script" not in blob


def strip(h, tag):
    return re.sub(r"<!-- %s-start -->.*?<!-- %s-end -->\n?" % (tag, tag), "", h, flags=re.S)


for t in TARGETS:
    h = open(t, encoding="utf-8").read()
    for tag in ("prov-nav", "prov-page", "prov-script"):
        h = strip(h, tag)
    nav = '<button data-page="portfolio">Portfolio Analyze</button>'
    assert h.count(nav) == 1, "nav anchor"
    h = h.replace(nav, nav + '\n<!-- prov-nav-start --><button data-page="provnbg">Provision Statement NBG</button><!-- prov-nav-end -->', 1)
    anchor = "<!-- coll-page-start -->"   # outside every generator's marker block
    assert h.count(anchor) == 1, "page anchor"
    h = h.replace(anchor, "<!-- prov-page-start -->\n" + page + "<!-- prov-page-end -->\n" + anchor, 1)
    i = h.rfind("</body>")
    assert i > 0
    h = h[:i] + "<!-- prov-script-start -->\n<script>\nconst PROV_JSON = " + blob + ";\n" + code + "\n</script>\n<!-- prov-script-end -->\n" + h[i:]
    open(t, "w", encoding="utf-8", newline="").write(h)
    print("injected", t)
