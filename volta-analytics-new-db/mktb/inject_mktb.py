# Injects Marketing > Marketing Budget 2027 into a built Volta_Analytics_New DB page (idempotent: re-running
# replaces the previous block). Usage: inject_mktb.py <in.html> <out.html>
import base64, json, os, re, sys

HERE = os.path.dirname(os.path.abspath(__file__))
src, dst = sys.argv[1], sys.argv[2]
h = open(src, encoding="utf-8").read()
data = json.load(open(os.path.join(HERE, "mktb_data.json"), encoding="utf-8"))
xlsx = base64.b64encode(open(os.path.join(HERE, "Volta_Marketing_Budget_2027.xlsx"), "rb").read()).decode()
page = open(os.path.join(HERE, "mktb_page.html"), encoding="utf-8").read()
code = open(os.path.join(HERE, "mktb_script.js"), encoding="utf-8").read()


def strip(h, tag):
    return re.sub(r"<!-- %s-start -->.*?<!-- %s-end -->\n?" % (tag, tag), "", h, flags=re.S)


for t in ("mktb-nav", "mktb-page", "mktb-script"):
    h = strip(h, t)

anchor = '<button data-page="leads">Leads</button>'
assert h.count(anchor) == 1, "nav anchor"
h = h.replace(anchor, anchor + '\n<!-- mktb-nav-start --><button data-page="mktbudget">Marketing Budget 2027</button><!-- mktb-nav-end -->', 1)

anchor = '<!-- ops-page-start -->'  # outside every generator's marker block (build_logistics.js rewrites mkt-/ops-page regions)
assert h.count(anchor) == 1, "page anchor"
h = h.replace(anchor, "<!-- mktb-page-start -->\n" + page + "<!-- mktb-page-end -->\n" + anchor, 1)

blob = ("<!-- mktb-script-start -->\n<script>\nconst MKTB_JSON = " + json.dumps(data, ensure_ascii=False, separators=(",", ":")) + ";\n"
        "const MKTB_XLSX = \"" + xlsx + "\";\n" + code + "\n</script>\n<!-- mktb-script-end -->\n")
assert "</script" not in json.dumps(data, ensure_ascii=False)
i = h.rfind("</body>")
assert i > 0
h = h[:i] + blob + h[i:]
open(dst, "w", encoding="utf-8", newline="").write(h)
print("wrote", dst, os.path.getsize(dst), "bytes")
