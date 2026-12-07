# Marketing > Marketing Budget 2027

2026 funnel and acquisition-cost diagnostics plus the interactive 2027 backwards budget model (from the marketing brief of 2026-12-04).
Aggregates only, no customer data. The block lives in `../deals_amount_migration.html` between the `mktb-nav`, `mktb-page`
and `mktb-script` markers, outside every generator's marker block, so the daily builders leave it untouched (verified by
running merge/build_report_data/build_sales/patch_sales_tabs/build_logistics/build_funnel on an injected copy).

**Refreshed weekly, automatically:** the local daily task (Volta_Waybillsefresh_analytics_new_db.py, not in the repo) runs
`refresh_mktb.py` on Mondays (or whenever `mktb_data.json` is 7+ days old), after the dashboard builders, re-injects the
block into the public and private pages and commits `mktb_data.json`. Non-fatal: on failure the tab keeps last week's data.
December 2026 is a forecast (avg of Oct+Nov) until the year closes; from January 2027 the data stops at 31 Dec 2026 and
every month is actual (`forecastIdx` = null).

Manual refresh (same steps as `python refresh_mktb.py`; GA4 credentials and Oris stay outside the repo):

    python q.py funnel.sql > funnel.tsv        # VoltaStoreDB (credentials: Volta_Waybills\config.py, gitignored)
    python q.py ltv.sql > ltv.tsv
    python pull_ext.py                         # GA4 by channel + NBG USD rates -> ext.json
    python build_data.py                       # + Ad Channels TSVs, SALES_JSON margin, Oris -> mktb_data.json
    python build_xlsx.py                       # Excel model (Inputs / 2026 Funnel / 2026 CAC / 2027 Plan / Scenarios)
    python inject_mktb.py ../deals_amount_migration.html ../deals_amount_migration.html

Files: funnel.sql / ltv.sql (DB extracts), pull_ext.py, build_data.py, build_xlsx.py, inject_mktb.py (idempotent),
mktb_page.html (markup), mktb_script.js (rendering + 2027 model), mktb_data.json (current data snapshot).
