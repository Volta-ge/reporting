# -*- coding: utf-8 -*-
"""Split waybill_dashboard_gia.html for the RS_New DB Artifact (16 MB page limit).

User 2026-12-01: "კი, დაამატე" - add the split to the daily task. The full page is ~18.8 MB, over the Artifact
tool's 16 MB page limit (first hit 2026-11-30), so the daily publish of the whole file failed and the Artifact
stayed stale. The CRM <-> RS.ge reconciliation data (`const RAW_RECON = {...};`, ~9 MB) is moved into its own
file, raw_recon.js, loaded by a <script src> at the same spot - the same split done by hand on 2026-11-30 and
2026-12-01 (const declarations in classic scripts share one global scope, so the rest of the page sees it).

Writes (overwrites) C:\\Users\\Lenovo\\Desktop\\Volta_Waybills\\artifact_gia\\index.html + raw_recon.js;
publish index.html with files={"raw_recon.js": <that raw_recon.js>}. The GitHub Pages copy is unaffected
(build_docs_waybills.py still wraps the full single file).
"""
import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
SRC = HERE / "waybill_dashboard_gia.html"
OUT = HERE / "artifact_gia"
LIMIT = 16 * 1000 * 1000


def main():
    html = SRC.read_text(encoding="utf-8")
    marker = "const RAW_RECON = "
    start = html.index(marker)
    js = start + len(marker)
    _, end = json.JSONDecoder().raw_decode(html, js)
    if html[end] != ";":
        sys.exit(f"unexpected text after RAW_RECON: {html[end:end+20]!r}")
    OUT.mkdir(exist_ok=True)
    raw = "const RAW_RECON = " + html[js:end] + ";"
    page = html[:start] + '</script><script src="raw_recon.js"></script><script>' + html[end + 1:]
    (OUT / "raw_recon.js").write_text(raw, encoding="utf-8")
    (OUT / "index.html").write_text(page, encoding="utf-8")
    pb, rb = len(page.encode("utf-8")), len(raw.encode("utf-8"))
    print(f"index.html {pb/1e6:.2f} MB, raw_recon.js {rb/1e6:.2f} MB -> {OUT}")
    if pb > LIMIT or rb > LIMIT:
        sys.exit("a part is still over 16 MB - do not publish; report this")


if __name__ == "__main__":
    main()
