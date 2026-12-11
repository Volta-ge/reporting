# Volta look + language layer for Volta_Analytics_New DB (2026-12-08): ui.css (full width, larger numbers, navy / lime
# palette) and i18n.js with the Georgian dictionary ka.json (Georgian by default, ქარ / EN switch), injected into <head>.
#   python build_ui.py [page.html ...]     (default ../deals_amount_migration.html; every file is injected in place)
# Idempotent (markers ui-style / ui-script). Run daily by refresh_analytics_new_db.py after the builders.
import base64, gzip, json, os, re, sys

# Other Volta pages (Ad Channels, For Sales, For Marketing, Customer 360, RS_New DB ..) share the same class names, so
# they take the same ui.css; each has its own dictionary:  python build_ui.py --dict pages/<page>.ka.json page.html
# --collect adds window.__i18nCollect (misses gathered in window.__i18nMiss) for building a dictionary.
HERE = os.path.dirname(os.path.abspath(__file__))
args = sys.argv[1:]
DICT, COLLECT = os.path.join(HERE, "ka.json"), False
if "--dict" in args:
    i = args.index("--dict"); DICT = os.path.abspath(args[i + 1]); del args[i:i + 2]
if "--collect" in args:
    args.remove("--collect"); COLLECT = True
TARGETS = [os.path.abspath(a) for a in args] or [os.path.abspath(os.path.join(HERE, "..", "deals_amount_migration.html"))]
css = open(os.path.join(HERE, "ui.css"), encoding="utf-8").read()
js = open(os.path.join(HERE, "i18n.js"), encoding="utf-8").read()
if COLLECT:
    js = "window.__i18nCollect=true;" + js
ka = json.load(open(DICT, encoding="utf-8")) if os.path.exists(DICT) else {}
ka = {k: v for k, v in ka.items() if v}
blob = json.dumps(ka, ensure_ascii=False, separators=(",", ":"))
assert "</script" not in blob and "</style" not in css
js = js.replace("__KA__", '"' + base64.b64encode(gzip.compress(blob.encode("utf-8"), 9, mtime=0)).decode("ascii") + '"', 1)
LIGHT_OLD = "    if (t === 'dark' || t === 'light') document.documentElement.setAttribute('data-theme', t);\n"
LIGHT_NEW = "    document.documentElement.setAttribute('data-theme', t === 'dark' ? 'dark' : 'light');   // default light (standing rule 2026-12-08)\n"


def strip(h, tag):
    return re.sub(r"<!-- %s-start -->.*?<!-- %s-end -->\n?" % (tag, tag), "", h, flags=re.S)


for t in TARGETS:
    h = open(t, encoding="utf-8").read()
    for tag in ("ui-style", "ui-script"):
        h = strip(h, tag)
    h = h.replace(LIGHT_OLD, LIGHT_NEW)
    i = h.find("</head>")                   # language layer early, so the first paint is already Georgian
    if i < 0:                               # head-less artifact fragment: right after the theme script, else at the top
        m = re.search(r"<script>\s*\(function \(\) \{\s*try \{\s*var t = localStorage\.getItem\('voltaTheme'\).*?</script>\n?", h, re.S)
        if not m:                           # never before <meta charset> (must stay in the first 1024 bytes)
            m = re.search(r"</title>\n?", h) or re.search(r"<meta charset=[^>]*>\n?", h, re.I)
        i = m.end() if m else 0
    h = h[:i] + "<!-- ui-script-start -->\n<script>\n" + js + "</script>\n<!-- ui-script-end -->\n" + h[i:]
    i = h.rfind("</body>")                  # style last, after every tab's own <style>, so it wins
    if i < 0:
        i = len(h)
    h = h[:i] + "<!-- ui-style-start -->\n<style id=\"ui-style\">\n" + css + "</style>\n<!-- ui-style-end -->\n" + h[i:]
    open(t, "w", encoding="utf-8", newline="").write(h)
    print("ui injected", t, "| dictionary", len(ka))
