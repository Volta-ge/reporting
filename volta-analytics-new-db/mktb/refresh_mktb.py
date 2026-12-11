# Weekly refresh of Marketing > Marketing Budget 2027 (called by the local daily task refresh_analytics_new_db.py on
# Mondays, after the dashboard builders, so SALES_JSON in ../deals_amount_migration.html is already today's).
# Usage: python refresh_mktb.py [dashboard.html ...]   (default ../deals_amount_migration.html). Every file given is
# re-injected in place (pass the gitignored deals_amount_migration_private.html too -- it is the Artifact copy and
# build_funnel.js has already written it); the first one is the SALES_JSON (margin) source.
# Credentials are read in place (Volta_Waybills\config.py, D:\all\volta\Marketing\Meta_Google Ads) and never copied.
import os, subprocess, sys

HERE = os.path.dirname(os.path.abspath(__file__))
TARGETS = [os.path.abspath(a) for a in sys.argv[1:]] or [os.path.abspath(os.path.join(HERE, "..", "deals_amount_migration.html"))]
DASH = TARGETS[0]
PY = sys.executable
ENV = dict(os.environ, MKTB_DASH=DASH, PYTHONIOENCODING="utf-8")


def run(*args, out=None):
    print("$", " ".join(args), flush=True)
    r = subprocess.run([PY, "-X", "utf8", *args], cwd=HERE, env=ENV, capture_output=True, text=True, encoding="utf-8", errors="replace")
    if r.returncode != 0:
        sys.stderr.write(r.stderr[-3000:])
        raise SystemExit("FAILED: " + " ".join(args))
    if out:  # written by Python, not a shell redirect, so the TSV is always UTF-8
        open(os.path.join(HERE, out), "w", encoding="utf-8", newline="").write(r.stdout)
    else:
        print(r.stdout[-1500:])


run("q.py", "funnel.sql", out="funnel.tsv")
run("q.py", "ltv.sql", out="ltv.tsv")
run("pull_ext.py")
run("build_data.py")
run("build_xlsx.py")
for t in TARGETS:
    run("inject_mktb.py", t, t)
print("mktb refreshed")
