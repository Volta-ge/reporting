# -*- coding: utf-8 -*-
"""Split waybill_dashboard_gia.html for the RS_New DB Artifact (16 MB page limit).

User 2026-12-01: "კი, დაამატე" - add the split to the daily task. The full page is ~18.8 MB, over the Artifact
tool's 16 MB page limit (first hit 2026-11-30), so the daily publish of the whole file failed and the Artifact
stayed stale. The CRM <-> RS.ge reconciliation data (`const RAW_RECON = {...};`, ~9 MB) is moved into its own
file, raw_recon.js, loaded by a <script src> at the same spot - the same split done by hand on 2026-11-30 and
2026-12-01 (const declarations in classic scripts share one global scope, so the rest of the page sees it).

2026-12-02: Inventory Control's per-line drill-down data (`const INV_CTRL = {...};`) pushed index.html alone
back up to 14.4 MB (only ~1.6 MB of headroom left under the 16 MB cap), so it gets the same treatment, into
inv_ctrl.js -- generalized the single RAW_RECON split into EXTRACT below so adding a third one later is a
one-line change, not a copy-paste of the whole function.

Writes (overwrites) C:\\Users\\Lenovo\\Desktop\\Volta_Waybills\\artifact_gia\\index.html + one .js file per
entry in EXTRACT; publish index.html with files={name: <that file>, ...}. The GitHub Pages copy is unaffected
(build_docs_waybills.py still wraps the full single file).
"""
import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
SRC = HERE / "waybill_dashboard_gia.html"
OUT = HERE / "artifact_gia"
LIMIT = 16 * 1000 * 1000
EXTRACT = [("RAW_RECON", "raw_recon.js"), ("INV_CTRL", "inv_ctrl.js")]


def extract_one(html, var_name, out_name):
    marker = f"const {var_name} = "
    start = html.index(marker)
    js = start + len(marker)
    _, end = json.JSONDecoder().raw_decode(html, js)
    if html[end] != ";":
        sys.exit(f"unexpected text after {var_name}: {html[end:end+20]!r}")
    chunk = f"const {var_name} = " + html[js:end] + ";"
    rest = html[:start] + f'</script><script src="{out_name}"></script><script>' + html[end + 1:]
    return rest, chunk


def main():
    html = SRC.read_text(encoding="utf-8")
    OUT.mkdir(exist_ok=True)
    sizes = []
    for var_name, out_name in EXTRACT:
        html, chunk = extract_one(html, var_name, out_name)
        (OUT / out_name).write_text(chunk, encoding="utf-8")
        sizes.append((out_name, len(chunk.encode("utf-8"))))
    (OUT / "index.html").write_text(html, encoding="utf-8")
    sizes.insert(0, ("index.html", len(html.encode("utf-8"))))
    print(", ".join(f"{name} {n/1e6:.2f} MB" for name, n in sizes) + f" -> {OUT}")
    if any(n > LIMIT for _, n in sizes):
        sys.exit("a part is still over 16 MB - do not publish; report this")


if __name__ == "__main__":
    main()
