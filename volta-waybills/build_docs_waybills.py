# -*- coding: utf-8 -*-
"""
Builds the public GitHub Pages copies of the waybill dashboards and pushes
them to `main` of Volta-ge/reporting:

  waybill_dashboard.html     -> docs/waybills.html      (RS_Old DB, myvolta.info CRM)
  waybill_dashboard_gia.html -> docs/waybills-new.html  (RS_New DB, VoltaStoreDB CRM)
  volta-analytics-new-db/deals_amount_migration.html (committed on
  main)                      -> docs/analytics-new.html (Volta_Analytics_New DB)
  for-sales/for_sales.html (committed on main)
                             -> docs/for-sales.html     (For Sales, application pipeline)
  for-marketing/for_marketing.html (committed on main)
                             -> docs/for-marketing.html (For Marketing, good-payers list)

Each source is an Artifact-style body fragment (no <!DOCTYPE>/<html>/<head>/
<body>); it is wrapped into a standalone document here. Only pages whose
content actually changed are committed, so a quiet day produces no commit.

Runs in its own detached-HEAD worktree (PAGES_WORKTREE), re-pinned to
origin/main on every run, and pushes with `git push origin HEAD:main` — so it
no longer depends on which branch the shared Desktop\\reporting clone happens
to have checked out. That clone flips between `main` and
`perf/stream-dashboard` as other sessions work in it, and on 2026-09-08 the
daily docs commit (7b310a8) landed on perf/stream-dashboard, leaving GitHub
Pages stale, for exactly that reason. Detached HEAD (not a checkout of `main`)
is deliberate: a worktree holding `main` would make `git checkout main` fail
in the shared clone for whoever uses it next.

docs/waybills-new.html is published without personal numbers (mask_personal_numbers
below); the full ones are only in the private Artifact.

Deliberately NOT done for docs/index.html (Volta_Analytics) — the user asked
that one stay manual, only updated on explicit request.
"""
import hashlib
import json
import re
import subprocess
import sys
from pathlib import Path

LIVE = Path(r"C:\Users\Lenovo\Desktop\Volta_Waybills")
REPO = Path(r"C:\Users\Lenovo\Desktop\reporting")
PAGES_WORKTREE = Path(r"C:\Users\Lenovo\Desktop\reporting-pages")
PAGES = [
    (LIVE / "waybill_dashboard.html", "docs/waybills.html"),
    (LIVE / "waybill_dashboard_gia.html", "docs/waybills-new.html"),
    # Ad Channels (Meta/Google Ads/GA4): generated daily by refresh_ad_channels.py inside this same
    # worktree (volta-ad-channels/ is committed on main; the html output itself is untracked).
    (PAGES_WORKTREE / "volta-ad-channels" / "ad_channels_standalone.html", "docs/ad-channels.html"),
    # Volta Sales & Logistics (Artifact 9XXicEds3pXSESBxunbpTc, 2026-10-23): the Sales Analyze + Logistics tabs
    # of Volta_Analytics_New DB, derived from that same build by build_sales_logistics.py (local file, untracked).
    (LIVE / "volta_sales_logistics.html", "docs/sales-logistics.html"),
]
# Volta_Analytics_New DB (Artifact c743a673) is built by another session's
# project, volta-analytics-new-db/, which lives on the main branch (CHANGED
# 2026-09-16 -- was perf/stream-dashboard until reporting.volta.ge's production
# branch moved to main on 2026-09-14/15; this entry silently kept reading the
# old branch for two more days, republishing stale content to GitHub Pages
# until caught alongside the same bug in refresh_analytics_new_db.py, see the
# volta_analytics_new_db Claude memory) — it is only present in the shared
# clone's working tree while that branch is checked out, so the page is read
# from the COMMITTED copy on the remote branch (git show), never from a path.
# It is a snapshot refreshed on request in that other session; this just
# republishes whatever was last committed there, at
# https://volta-ge.github.io/reporting/analytics-new.html.
GIT_PAGES = [
    ("main", "volta-analytics-new-db/deals_amount_migration.html", "docs/analytics-new.html"),
    # Volta_Finance is NOT here since 2026-12-29 (user): the page is only at https://reporting.volta.ge/finance/ with its
    # own login; docs/finance.html is a small redirect to it. Never add it back, it would publish the financials again.
    # For Sales (Artifact SygwWtTsVKKPrX7wCfTRtA): application/committee/sales-by-manager pipeline,
    # rebuilt daily by Part 4 of the volta-waybill-dashboard-refresh scheduled task (bin/for_sales_dump.php,
    # then committed here) on main (this report has no perf/stream-dashboard counterpart — it never lived there).
    ("main", "for-sales/for_sales.html", "docs/for-sales.html"),
    # For Marketing (Artifact 8X47Cm6LDzw6ewbLsD1Ci9): good-payers list, rebuilt daily by
    # bin/for_marketing_dump.php, then committed here on main (no perf/stream-dashboard counterpart).
    ("main", "for-marketing/for_marketing.html", "docs/for-marketing.html"),
]

MARKER = "</style>\n"

# Personal numbers are hidden on the public RS_New page (user 2026-12-31: "მხოლოდ პირადი ნომრები რომ დაბლარო და ისე
# ატვირთო"); names stay. The private Artifact keeps the full numbers. The digits are REMOVED from the published file, not
# just blurred on screen: each number becomes MASK, the same mark the For Sales comments use. The page groups people by
# this number, so every person keeps a value of their own: a serial made of zero-width characters inside the mark, which
# nobody sees and which says nothing about the number.
#
# Masked by FIELD, not by what the value looks like (audit 2026-12-31: foreign passports and 9-digit foreign IDs slipped
# through a pattern): everything in a buyer/seller ID field that is not a Georgian company code goes. On top of that,
# numbers written into names, addresses and comments are looked for by pattern.
MASK_PAGES = {"docs/waybills-new.html"}
MASK = ("▒▒▒", "▒▒")
_INVISIBLE = "\u200b\u200c\u200d\u2060\u2061\u2062\u2063\u2064"
_MASKED_RE = re.compile(MASK[0] + "[" + _INVISIBLE + "]{6}" + MASK[1])
_COMPANY_RE = re.compile(r"[24]\d{8}")
# any 11 digits in a row, anywhere; the few supplier product codes (followed by "*" or "SERT") only inside product names
_ID11_RE = re.compile(r"(?<!\d)\d{11}(?!\d)")
_PRODUCT_ID11_RE = re.compile(r"(?<!\d)\d{11}(?!\d)(?!\*|\s+SERT)")
# names, addresses, comments: 11 digits also with single separators, 12 digits unless a phone (995...), passport numbers
_TEXT_ID_RE = re.compile(r"(?<!\d)\d(?:[ .\-/]?\d){10}(?!\d)|(?<!\d)(?!995)\d{12}(?!\d)|(?<![A-Za-z0-9])[A-Z]{1,2}\d{6,8}(?![A-Za-z0-9])")
_DATA_RE = re.compile(r"\bconst ([A-Z][A-Z_]+) = (?=[\[{])")
_PRODUCT_KEYS = {"prod", "prodDb", "prodWb", "name", "p"}
_TEXT_KEYS = {"b", "v", "c", "e"}


def _kind(block, path):
    """What the string at this place in a data block is: 'id' (buyer/seller ID), 'text', 'product' or 'other'."""
    keys = [k for k in path if isinstance(k, str)]
    key, last = (keys[-1] if keys else None), path[-1]
    if block == "ORIS_WB" and key in ("sell", "buy"):
        return {2: "text", 3: "id"}.get(last, "other")
    if block == "INV_CTRL" and key in ("saleLines", "customerReturnLines"):
        return {5: "text", 6: "id"}.get(last, "other")
    if block == "INV_CTRL" and key in ("purchaseLines", "vendorReturnLines"):
        return {4: "text"}.get(last, "other")
    if block in ("WB_ITEMS", "RAW_VEND_ITEMS", "COGS_RC") or key in _PRODUCT_KEYS:
        return "product"
    if last == "t":
        return "id"
    return "text" if last in _TEXT_KEYS else "other"


def _walk(node, fn, path=()):
    """Rebuild a parsed data block with fn(path, string) applied to every string value."""
    if isinstance(node, str):
        return fn(path, node)
    if isinstance(node, list):
        return [_walk(x, fn, path + (i,)) for i, x in enumerate(node)]
    if isinstance(node, dict):
        return {k: _walk(x, fn, path + (k,)) for k, x in node.items()}
    return node


def _data_blocks(html):
    """-> [(name, start, end, parsed)] of the page's embedded data constants."""
    out, dec, at = [], json.JSONDecoder(), 0
    while True:
        m = _DATA_RE.search(html, at)
        if not m:
            return out
        try:
            value, end = dec.raw_decode(html, m.end())
        except ValueError:  # a constant of the page's own code, not data
            at = m.end()
            continue
        out.append((m.group(1), m.end(), end, value))
        at = end


def _is_open_id(value):
    return bool(value.strip()) and not _COMPANY_RE.fullmatch(value.strip()) and not _MASKED_RE.fullmatch(value)


def mask_personal_numbers(html: str) -> str:
    serial = {}

    def mark(value):
        n = serial.setdefault(value.strip(), len(serial))
        code = ""
        for _ in range(6):
            code, n = _INVISIBLE[n % 8] + code, n // 8
        return MASK[0] + code + MASK[1]

    def hide(block):
        def fn(path, text):
            kind = _kind(block, path)
            if kind == "id":
                return mark(text) if _is_open_id(text) else text
            rx = {"text": _TEXT_ID_RE, "product": _PRODUCT_ID11_RE}.get(kind, _ID11_RE)
            return rx.sub(lambda m: mark(re.sub(r"[ .\-/]", "", m.group())), text)
        return fn

    parts, at = [], 0
    for name, start, end, value in _data_blocks(html):
        parts += [html[at:start], json.dumps(_walk(value, hide(name)), ensure_ascii=False, separators=(",", ":"))]
        at = end
    html = "".join(parts + [html[at:]])
    # the search boxes no longer find anyone by personal number, so their hints stop offering it
    html = html.replace('ka:"ძებნა: მყიდველი, ს/ნ', 'ka:"ძებნა: მყიდველი').replace('en:"Search: buyer, ID', 'en:"Search: buyer')

    # read the finished page back; anything left means it must not be published
    left, ids = [], 0
    blocks = _data_blocks(html)

    def look(block):
        def fn(path, text):
            nonlocal ids
            kind = _kind(block, path)
            ids += kind == "id"
            if (_is_open_id(text) if kind == "id" else (_TEXT_ID_RE if kind == "text" else _PRODUCT_ID11_RE).search(text)):
                left.append((block, path))
            return text
        return fn

    at, code = 0, []
    for name, start, end, value in blocks:
        _walk(value, look(name))
        code.append(html[at:start])
        at = end
    if _ID11_RE.search("\n".join(code + [html[at:]])):
        left.append(("page code", ()))
    missing = {"RAW_WB", "RAW_RECON", "RAW_INV", "RAW_VEND", "RAW_BINV", "ORIS_WB", "INV_CTRL"} - {b[0] for b in blocks}
    if left or missing or not ids:
        raise ValueError(f"{len(left)} personal numbers left (first: {left[:3]}), data blocks not found: {sorted(missing)}")
    print(f"personal numbers hidden: {len(serial)}")
    return html


def build_wrapped_html(content: str) -> str:
    idx = content.index(MARKER) + len(MARKER)
    head_part = content[:idx]
    body_part = content[idx:]
    return (
        "<!DOCTYPE html>\n<html lang=\"ka\">\n<head>\n"
        "<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">\n"
        + head_part
        + "</head>\n<body>\n"
        + body_part
        + "\n</body>\n</html>\n"
    )


# This script is called from windowless (pythonw.exe) scheduled-task pipelines (e.g. Volta_Finance's
# sync_and_publish.py --watch) that have no console of their own - without CREATE_NO_WINDOW, Windows
# pops up a fresh console window for every git.exe child process (2026-10-01, this was the black
# "git.exe" window flashing on screen each time any of those pipelines ran). Windows-only flag; this
# only ever runs on Windows.
_NO_WINDOW = subprocess.CREATE_NO_WINDOW if hasattr(subprocess, 'CREATE_NO_WINDOW') else 0


def git(args, cwd):
    # utf-8 explicitly: `git show` of the Georgian-text HTML would otherwise be
    # decoded with the Windows locale codepage and silently mangled.
    return subprocess.run(["git", *args], cwd=cwd, check=True, capture_output=True, text=True, encoding="utf-8", creationflags=_NO_WINDOW)


def ensure_worktree():
    """Create the pages worktree on first use; on every run re-pin it to the
    freshly fetched origin/main so the commit is always built on top of the
    live branch tip (no local branch, no merge, no rebase needed)."""
    if not (PAGES_WORKTREE / ".git").exists():
        git(["worktree", "prune"], REPO)
        git(["fetch", "-q", "origin", "main"], REPO)
        git(["worktree", "add", "--detach", str(PAGES_WORKTREE), "origin/main"], REPO)
    git(["fetch", "-q", "origin", "main"], PAGES_WORKTREE)
    git(["checkout", "-q", "--detach", "origin/main"], PAGES_WORKTREE)


def main():
    ensure_worktree()
    changed = []
    refused = []  # pages held back because a personal number was left in them

    def emit(rel, content):
        if rel in MASK_PAGES:
            try:
                content = mask_personal_numbers(content)
            except ValueError as e:  # keep the page that is online now, and still publish the others
                print(f"NOT PUBLISHED {rel}: {e}", file=sys.stderr)
                refused.append(rel)
                return
        (PAGES_WORKTREE / rel).write_text(build_wrapped_html(content), encoding="utf-8")
        if git(["status", "--porcelain", "--", rel], PAGES_WORKTREE).stdout.strip():
            changed.append(rel)

    for src, rel in PAGES:
        if not src.is_file():
            print(f"skipping {rel}: source missing ({src})", file=sys.stderr)
            continue
        emit(rel, src.read_text(encoding="utf-8"))

    for branch, path, rel in GIT_PAGES:
        try:
            git(["fetch", "-q", "origin", branch], PAGES_WORKTREE)
            content = git(["show", f"origin/{branch}:{path}"], PAGES_WORKTREE).stdout
        except subprocess.CalledProcessError as e:
            print(f"skipping {rel}: cannot read {path} from origin/{branch} ({e.stderr.strip()})", file=sys.stderr)
            continue
        # For Sales: the staff comments of the funnel list, the public version (2026-12-14, user's request): names,
        # personal numbers and phones are masked in it (volta-analytics-new-db/public_comments.js). Built by build_funnel.js.
        com = PAGES_WORKTREE / "docs" / "funnel_comments_public.js"
        if rel == "docs/for-sales.html" and com.is_file():
            v = hashlib.sha256(com.read_bytes()).hexdigest()[:10]
            content = content.replace(MARKER, MARKER + f"<script>var FUNNEL_COM_SRC = 'funnel_comments_public.js?v={v}';</script>\n", 1)
        emit(rel, content)

    if not changed:
        print("GitHub Pages copies unchanged, nothing to commit.")
        sys.exit(1 if refused else 0)

    git(["add", *changed], PAGES_WORKTREE)
    git(["commit", "-q", "-m", "Daily refresh: waybills dashboards static build (" + ", ".join(changed) + ")"], PAGES_WORKTREE)
    git(["push", "-q", "origin", "HEAD:main"], PAGES_WORKTREE)
    print("pushed to main: " + ", ".join(changed))
    if refused:
        sys.exit(1)


if __name__ == "__main__":
    main()
