// Adds the "Sales Analyze" nav group + 4 pages (Sales Monthly / Brand Analyze / Subcategory Analyze /
// Category-Brand) to deals_amount_migration.html, in the original Volta_Analytics markup, CSS and render
// code (ported from the original artifact verbatim, plus the "cogs unknown" handling the new DB needs).
// Idempotent: re-running replaces the injected data const; markup/CSS/JS are inserted only once.
const fs = require('fs');
const path = require('path');
const htmlPath = path.join(__dirname, 'deals_amount_migration.html');
let html = fs.readFileSync(htmlPath, 'utf8');
const salesJson = fs.readFileSync(path.join(__dirname, 'sales_data.json'), 'utf8').trim();

const must = (needle, what) => { if (!html.includes(needle)) throw new Error('anchor not found: ' + what); };

// ---------- 1. CSS (once) ----------
const CSS_MARK = '/* --- sales analyze (ported) --- */';
if (!html.includes(CSS_MARK)) {
  const css = `
${CSS_MARK}
.page-nav { display: inline-flex; background: var(--surface-1); border: 1px solid var(--border); border-radius: 8px; padding: 3px; gap: 2px; }
.page-nav button {
  border: none; background: transparent; color: var(--text-secondary); font: inherit; font-size: 13px; font-weight: 600;
  padding: 7px 16px; border-radius: 6px; cursor: pointer;
}
.page-nav button.active { background: var(--text-primary); color: var(--surface-1); }
table.sm-table col.sm-name { width: 190px; }
table.sm-table tr.sm-grandtotal td { background: var(--rpt-section-strong-bg); color: var(--rpt-ink); font-weight: 700; }
table.sm-table tr.sm-row:nth-child(even) td { background: var(--rpt-plain-bg); color: var(--rpt-ink); }
table.sm-table tr.sm-uncategorized td { font-style: italic; color: var(--rpt-muted); background: var(--rpt-plain-bg); }
table.sm-table td.sm-total-col { border-left: 2px solid var(--rpt-border); font-weight: 600; }
table.sm-table tr.rpt-colhead td.sm-total-col { border-left: 2px solid var(--rpt-border); font-weight: 700; }
`;
  must('.report-scroll-top > div { height: 1px; }', 'css end');
  html = html.replace('.report-scroll-top > div { height: 1px; }', '.report-scroll-top > div { height: 1px; }' + css);
}

// ---------- 2. Nav group (once) ----------
if (!html.includes('data-page="salesmonthly"')) {
  const navAnchor = `        <button data-page="dailystats">Daily Statistics</button>
      </div>
    </div>`;
  must(navAnchor, 'nav anchor');
  html = html.replace(navAnchor, navAnchor + `
    <div class="nav-group">
      <div class="nav-group-title">Sales Analyze</div>
      <div class="nav-group-items">
        <button data-page="salesmonthly">Sales Monthly</button>
        <button data-page="brandanalyze">Brand Analyze</button>
        <button data-page="subcategoryanalyze">Subcategory Analyze</button>
        <button data-page="categorybrand">Category / Brand</button>
        <button class="soon">Income/Delinq: Category, Subcategory, Brand, Product (soon)</button>
      </div>
    </div>`);
}

// ---------- 3. Pages (once) ----------
if (!html.includes('id="page-salesmonthly"')) {
  const dealNav = id => `    <div class="page-nav" id="${id}" style="margin-bottom:-8px;">
      <button data-deal="all" class="active">All</button>
      <button data-deal="installment">Installment</button>
      <button data-deal="single">Single Payment</button>
    </div>`;
  const pages = `
<div class="page" data-page="salesmonthly" id="page-salesmonthly">
<div class="wrap">
  <p class="section-title">Sales Monthly &mdash; by product category</p>
  <p class="note">One column-group (Sales / Cogs / Margin / Qty) per calendar month of 2026, plus Q1 and Q2 quarterly summary groups (each with that row's share of the quarter's total Sales) and an overall Total group (share of the whole window). Installment sales use the "real sale" status (<code>Order_Status = 5</code> / <code>crm_order_status = 5</code>); single-payment sales use <code>Type_Of_Sales = 99</code> / <code>crm_order_status = 99</code>, keyed to the application date since they have no order date. Rows are sorted by total Sales, highest first. Sales = SUM(Final_Price), Cogs = SUM(Start_Price), both raw and unmodified &mdash; same convention the business's own report uses.</p>
  <div class="banner" id="salesHybridBanner"></div>
${dealNav('salesMonthlyDealTypeNav')}
  <div class="report-card">
    <div class="report-scroll-top" id="salesMonthlyScrollTop"><div></div></div>
    <div class="report-scroll" id="salesMonthlyScrollBody">
      <table class="rpt rpt-pivot sm-table" id="salesMonthlyTable"><tbody></tbody></table>
    </div>
  </div>
  <p class="note" id="salesMonthlyFooterNote"></p>
</div>
</div>

<div class="page" data-page="brandanalyze" id="page-brandanalyze">
<div class="wrap">
  <p class="section-title">Brand Analyze &mdash; by brand</p>
  <p class="note">Same layout as Sales Monthly, grouped by brand instead of product category. On the old DB the brand link is fully populated; on the new DB brand is a product attribute that is missing on part of the catalog, so the "No Brand" row grows from the cutover on (see the note below the table). Three "no real brand" spellings (<code>none</code>, <code>N/A</code>, <code>ბრენდის გარეშე</code>) are combined into one "No Brand" row at the bottom.</p>
${dealNav('brandDealTypeNav')}
  <div class="report-card">
    <div class="report-scroll-top" id="brandScrollTop"><div></div></div>
    <div class="report-scroll" id="brandScrollBody">
      <table class="rpt rpt-pivot sm-table" id="brandTable"><tbody></tbody></table>
    </div>
  </div>
  <p class="note" id="brandFooterNote"></p>
</div>
</div>

<div class="page" data-page="subcategoryanalyze" id="page-subcategoryanalyze">
<div class="wrap">
  <p class="section-title">Subcategory Analyze &mdash; by broader product group</p>
  <p class="note">Same layout as Sales Monthly, but one level broader &mdash; e.g. Air Fryer / Blender / Toaster (separate rows on Sales Monthly) all roll up into one "Small Kitchen Appliances" row here. Same mapping-sheet lookup as Sales Monthly, just reading its Subcategory(EN) field instead of Product(EN).</p>
${dealNav('subcategoryDealTypeNav')}
  <div class="report-card">
    <div class="report-scroll-top" id="subcategoryScrollTop"><div></div></div>
    <div class="report-scroll" id="subcategoryScrollBody">
      <table class="rpt rpt-pivot sm-table" id="subcategoryTable"><tbody></tbody></table>
    </div>
  </div>
  <p class="note" id="subcategoryFooterNote"></p>
</div>
</div>

<div class="page" data-page="categorybrand" id="page-categorybrand">
<div class="wrap">
  <p class="section-title">Category / Brand &mdash; brand breakdown within each category</p>
  <p class="note">One block per product category, brands broken down within it &mdash; same layout as the business's own reference report's "Top 4 &mdash; Brands" sheet, built here for every category found in the window instead of a hand-picked top 4. Q1/Q2 Sales are date-bounded quarterly columns; Total Sales/COGS/Margin/Qty are for the whole window (Jan 1&ndash;yesterday), matching the reference sheet's own formulas. Categories and brands within them are sorted by Total Sales, highest first (Uncategorized/No Brand always last).</p>
${dealNav('categoryBrandDealTypeNav')}
  <div class="report-card">
    <div class="report-scroll">
      <table class="rpt rpt-pivot sm-table" id="categoryBrandTable"><tbody></tbody></table>
    </div>
  </div>
</div>
</div>
`;
  const pagesAnchor = `</div><!-- /page dailystats -->`;
  if (!html.includes(pagesAnchor)) {
    // the dailystats page ends right before the <script>; mark it so the anchor is stable
    must(`      <table class="rpt rpt-pivot" id="dailyStatsTable"><tbody></tbody></table>
    </div>
  </div>
</div>
</div>

<script>`, 'dailystats page end');
    html = html.replace(`      <table class="rpt rpt-pivot" id="dailyStatsTable"><tbody></tbody></table>
    </div>
  </div>
</div>
</div>

<script>`, `      <table class="rpt rpt-pivot" id="dailyStatsTable"><tbody></tbody></table>
    </div>
  </div>
</div>
</div><!-- /page dailystats -->

<script>`);
  }
  html = html.replace(pagesAnchor, pagesAnchor + pages);
}

// ---------- 4. Data const (idempotent) ----------
const dataLine = 'const SALES_JSON = ' + salesJson + ';';
if (/^const SALES_JSON = .*;$/m.test(html)) html = html.replace(/^const SALES_JSON = .*;$/m, dataLine);
else {
  must('const generatedAt = REPORT_JSON.generatedAt;', 'report json consts');
  html = html.replace('const generatedAt = REPORT_JSON.generatedAt;', 'const generatedAt = REPORT_JSON.generatedAt;\n' + dataLine);
}

// ---------- 4b. Banner text (idempotent, independent of JS_MARK below) ----------
// This one line gets hand-edited far more often than the rest of the Sales Analyze render code (it's
// the only part describing the current Cogs/cost-source caveat in prose), so - unlike the JS_MARK block
// right after it, which is a true one-time insert - it gets its own always-replace regex here, the same
// pattern as SALES_JSON above. Without this, editing the banner text in this file (as on 2026-10-15, to
// describe crm_line_fulfillment.vendor_price replacing the old "no cost data" wording) would silently
// never reach deals_amount_migration.html on any future run, since JS_MARK is already present from the
// very first build and its whole block - banner included - is skipped from then on.
const bannerRe = /^document\.getElementById\('salesHybridBanner'\)\.innerHTML = '.*';$/m;
const bannerLine = `document.getElementById('salesHybridBanner').innerHTML = '<b>Source:</b> before ' + SALES_CUTOVER + ', the old database (myvolta.info: <code>instalment_products</code>); from ' + SALES_CUTOVER + ' on, the new database (VoltaStoreDB: <code>order_items</code>, category via the new catalog\\'s category tree, same mapping sheet). <b>Sales</b> is the installment total price (the CRM\\'s &ldquo;განვადების ჯამური ფასი&rdquo;): from 2026-09-01 per line, the amount the CRM stored on the sale itself; single-payment sales and the months before (0% installments then) = the price. <b>Cogs from ' + SALES_CUTOVER + ' on</b> is, per order line, the first available of: the price typed into logistics for that line (<code>crm_line_fulfillment.vendor_price</code>, "ასაღები ფასი"), the vendor\\'s price list (<code>crm_product_vendors.price</code>), and the product\\'s cost in the catalog (attribute <code>cost</code>) &mdash; times the quantity. <b>Past sales do not move:</b> a price-list or catalog cost is taken as it was when the sale first appeared here and is replaced only by the price recorded on the line itself; 3 days after a month ends, its sale prices and recorded costs are locked, so later discounts and price changes affect new sales only. Lines with none of the three are cost-unknown, so months with unpriced lines show Mrg marked * computed only over the Cogs-known part of that cell\\'s sales, same convention as a mixed month like August. The brand attribute is also only partially filled in the new catalog &mdash; &ldquo;No Brand&rdquo; grows from ' + SALES_CUTOVER + ' on.';`;
if (bannerRe.test(html)) html = html.replace(bannerRe, bannerLine);

// ---------- 5. Render code (once), inserted before the page-nav handler ----------
const JS_MARK = '/* ---------- Sales Analyze (ported from Volta_Analytics) ---------- */';
if (!html.includes(JS_MARK)) {
  const js = String.raw`
${JS_MARK}
const salesMonthlyStats = SALES_JSON.salesMonthlyStats, brandStats = SALES_JSON.brandStats, subcategoryStats = SALES_JSON.subcategoryStats, categoryBrandBreakdown = SALES_JSON.categoryBrandBreakdown;
const SALES_CUTOVER = SALES_JSON.cutover;
document.getElementById('salesHybridBanner').innerHTML = '<b>Source:</b> before ' + SALES_CUTOVER + ', the old database (myvolta.info: <code>instalment_products</code>); from ' + SALES_CUTOVER + ' on, the new database (VoltaStoreDB: <code>order_items</code>, category via the new catalog\'s category tree, same mapping sheet). <b>Cogs from ' + SALES_CUTOVER + ' on</b> is the CRM\'s own per-line vendor pickup price (<code>crm_line_fulfillment.vendor_price</code>, "ასაღები ფასი" on the Logistics → Deliveries page), filled in by staff as each line is collected from the vendor &mdash; still partial for recent months (growing daily), so months with unpriced lines show Mrg marked * computed only over the Cogs-known part of that cell\'s sales, same convention as a mixed month like August. The brand attribute is also only partially filled in the new catalog &mdash; &ldquo;No Brand&rdquo; grows from ' + SALES_CUTOVER + ' on.';

function bucketedColHead(rowLabel, periods, q1Periods, q2Periods) {
  const cells = [];
  const subCells = [];
  const summaryHead = label => '<td colspan="5" class="sm-total-col">' + label + '</td>';
  const summarySub = () => '<td class="sm-total-col">Sales</td><td>Cogs</td><td>Mrg</td><td>Qty</td><td>Share</td>';
  periods.forEach(p => {
    cells.push('<td colspan="4">' + monthLabel(p) + '</td>');
    subCells.push('<td>Sales</td><td>Cogs</td><td>Mrg</td><td>Qty</td>');
    if (q1Periods.length && p === q1Periods[q1Periods.length - 1]) { cells.push(summaryHead('Q1 Total')); subCells.push(summarySub()); }
    if (q2Periods.length && p === q2Periods[q2Periods.length - 1]) { cells.push(summaryHead('Q2 Total')); subCells.push(summarySub()); }
  });
  cells.push(summaryHead('Total'));
  subCells.push(summarySub());
  return '<tr class="rpt-colhead"><td>' + rowLabel + '</td>' + cells.join('') + '</tr><tr class="rpt-colhead"><td></td>' + subCells.join('') + '</tr>';
}
// Cogs is unavailable for new-DB lines: a cell whose sales are entirely cogs-unknown shows "–" for Cogs and Mrg;
// a mixed cell (August) shows the known Cogs and a margin computed over the cogs-known part of its sales only.
function bucketedCells(cell, isSummary) {
  const unknown = cell.cogsUnknownSales || 0;
  const known = cell.sales - unknown;
  const allUnknown = cell.sales > 0 && known <= 0.005;
  const margin = known > 0 ? (known - cell.cogs) / known : null;
  const cls = isSummary ? ' sm-total-col' : '';
  const cogsTxt = allUnknown ? '&ndash;' : fmt(cell.cogs);
  const mrgTxt = (margin === null || allUnknown) ? '&ndash;' : (pct(margin) + (unknown > 0 ? '*' : ''));
  let html = '<td class="' + cls + '">' + fmt(cell.sales) + '</td><td>' + cogsTxt + '</td><td>' + mrgTxt + '</td><td>' + fmt(cell.qty) + '</td>';
  if (isSummary) html += '<td>' + pct(cell.share || 0) + '</td>';
  return html;
}
function bucketedRowCells(row, periods, q1Periods, q2Periods) {
  let html = '';
  periods.forEach(p => {
    html += bucketedCells(row.byPeriod[p], false);
    if (q1Periods.length && p === q1Periods[q1Periods.length - 1]) html += bucketedCells(row.q1, true);
    if (q2Periods.length && p === q2Periods[q2Periods.length - 1]) html += bucketedCells(row.q2, true);
  });
  html += bucketedCells(row.total, true);
  return html;
}
function renderBucketedTable(tableId, footerId, stats, titleText, rowLabel, fallbackBucket, fallbackNoteHtml, garbageNoteHtml) {
  const table = document.getElementById(tableId);
  if (!stats || !stats.rows) { table.querySelector('tbody').innerHTML = '<tr><td>No data.</td></tr>'; return; }
  const { periods, q1Periods, q2Periods, rows, grandTotal, grandQ1, grandQ2, uncategorized, garbage, cogsUnknown } = stats;
  const summaryGroups = 1 + (q1Periods.length ? 1 : 0) + (q2Periods.length ? 1 : 0);
  const colspan = 1 + periods.length * 4 + summaryGroups * 5;

  let html = rptPivotPlainSpan('rpt-title', titleText, colspan);
  html += bucketedColHead(rowLabel, periods, q1Periods, q2Periods);

  html += '<tr class="sm-grandtotal"><td>TOTAL (all)</td>';
  html += bucketedRowCells({
    byPeriod: Object.fromEntries(periods.map(p => [p, rows.reduce((acc, r) => {
      const c = r.byPeriod[p]; acc.sales += c.sales; acc.cogs += c.cogs; acc.qty += c.qty; acc.cogsUnknownSales += (c.cogsUnknownSales || 0); return acc;
    }, { sales: 0, cogs: 0, qty: 0, cogsUnknownSales: 0 })])),
    q1: { ...grandQ1, share: 1 }, q2: { ...grandQ2, share: 1 }, total: { ...grandTotal, share: 1 },
  }, periods, q1Periods, q2Periods);
  html += '</tr>';

  rows.forEach(row => {
    const rowCls = row.bucket === fallbackBucket ? 'sm-row sm-uncategorized' : 'sm-row';
    html += '<tr class="' + rowCls + '"><td>' + row.bucket + '</td>' + bucketedRowCells(row, periods, q1Periods, q2Periods) + '</tr>';
  });
  table.querySelector('tbody').innerHTML = html;

  const note = document.getElementById(footerId);
  const uncatPct = grandTotal.sales > 0 ? (100 * uncategorized.sales / grandTotal.sales).toFixed(1) : '0';
  const garbagePct = garbage.total > 0 ? (100 * garbage.count / garbage.total).toFixed(1) : '0';
  const garbageSalesPct = grandTotal.sales > 0 ? (100 * garbage.salesAffected / grandTotal.sales).toFixed(1) : '0';
  const unknownPct = grandTotal.sales > 0 ? (100 * (cogsUnknown ? cogsUnknown.sales : 0) / grandTotal.sales).toFixed(1) : '0';
  note.innerHTML = fallbackNoteHtml
    .replace('{count}', fmt(uncategorized.count)).replace('{sales}', fmt(uncategorized.sales)).replace('{pct}', uncatPct)
    + ' ' + garbageNoteHtml
      .replace('{gcount}', fmt(garbage.count)).replace('{gtotal}', fmt(garbage.total)).replace('{gpct}', garbagePct)
      .replace('{gsales}', fmt(garbage.salesAffected)).replace('{gsalespct}', garbageSalesPct)
    + (cogsUnknown && cogsUnknown.count ? ' <strong>Cogs unavailable (new DB):</strong> ' + fmt(cogsUnknown.count) + ' line items / ' + fmt(cogsUnknown.sales) + ' GEL (' + unknownPct + '% of sales) sold from ' + SALES_CUTOVER + ' on have no cost recorded in VoltaStoreDB, so their Cogs is excluded and any Mrg marked * is computed over the cogs-known part of that cell only.' : '');
}

const GARBAGE_NOTE = '<strong>Cogs data quality:</strong> {gcount} of {gtotal} line items ({gpct}%, {gsales} GEL / {gsalespct}% of sales) have a placeholder or clearly-wrong Cogs value (staff enters "1" because the system requires some value, then returns later with the real cost) &mdash; the Cogs column above is left raw/unmodified to match the business\'s own report exactly, so months with more unfilled Cogs will show an inflated Margin until those get backfilled.';

function wireDealTypeFilter(navId, dealTypeSetter) {
  document.querySelectorAll('#' + navId + ' button').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#' + navId + ' button').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      dealTypeSetter(btn.getAttribute('data-deal'));
    });
  });
}

const salesMonthlyScrollUpdate = setupTopScrollSync('salesMonthlyScrollTop', 'salesMonthlyScrollBody');
let salesMonthlyDealType = 'all';
function renderSalesMonthlyForDealType() {
  renderBucketedTable('salesMonthlyTable', 'salesMonthlyFooterNote', salesMonthlyStats ? salesMonthlyStats[salesMonthlyDealType] : null,
    'Sales Monthly &mdash; by Product Category', 'Product Category', 'Uncategorized',
    '<strong>Uncategorized:</strong> {count} line items / {sales} GEL ({pct}% of total sales) have no usable product category (on the old DB recently-added products often sit under a category literally named "none"; on the new DB the product\'s catalog categories did not match the mapping sheet) &mdash; grouped into one row at the bottom rather than guessed at.',
    GARBAGE_NOTE);
  salesMonthlyScrollUpdate();
}
renderSalesMonthlyForDealType();
wireDealTypeFilter('salesMonthlyDealTypeNav', dt => { salesMonthlyDealType = dt; renderSalesMonthlyForDealType(); });

const brandScrollUpdate = setupTopScrollSync('brandScrollTop', 'brandScrollBody');
let brandDealType = 'all';
function renderBrandForDealType() {
  renderBucketedTable('brandTable', 'brandFooterNote', brandStats ? brandStats[brandDealType] : null,
    'Brand Analyze &mdash; by Brand', 'Brand', 'No Brand',
    '<strong>No Brand:</strong> {count} line items / {sales} GEL ({pct}% of total sales) had no real brand recorded (combines "none" / "N/A" / "ბრენდის გარეშე" and, from ' + SALES_CUTOVER + ' on, products with no brand attribute in the new catalog, into one row) &mdash; grouped at the bottom rather than guessed at.',
    GARBAGE_NOTE);
  brandScrollUpdate();
}
renderBrandForDealType();
wireDealTypeFilter('brandDealTypeNav', dt => { brandDealType = dt; renderBrandForDealType(); });

const subcategoryScrollUpdate = setupTopScrollSync('subcategoryScrollTop', 'subcategoryScrollBody');
let subcategoryDealType = 'all';
function renderSubcategoryForDealType() {
  renderBucketedTable('subcategoryTable', 'subcategoryFooterNote', subcategoryStats ? subcategoryStats[subcategoryDealType] : null,
    'Subcategory Analyze &mdash; by Broader Product Group', 'Subcategory', 'Uncategorized',
    '<strong>Uncategorized:</strong> {count} line items / {sales} GEL ({pct}% of total sales) have no usable product category &mdash; same gap as Sales Monthly, grouped into one row at the bottom rather than guessed at.',
    GARBAGE_NOTE);
  subcategoryScrollUpdate();
}
renderSubcategoryForDealType();
wireDealTypeFilter('subcategoryDealTypeNav', dt => { subcategoryDealType = dt; renderSubcategoryForDealType(); });

function renderCategoryBrandTable(d) {
  const table = document.getElementById('categoryBrandTable');
  if (!d || !d.categories) { table.querySelector('tbody').innerHTML = '<tr><td>No data.</td></tr>'; return; }
  const marginCell = (m, unknown) => m === null ? '&ndash;' : (pct(m) + (unknown > 0 ? '*' : ''));
  const cogsCell = t => (t.sales > 0 && t.sales - (t.cogsUnknownSales || 0) <= 0.005) ? '&ndash;' : fmt(t.cogs);
  let html = '';
  d.categories.forEach(cat => {
    const isFallback = cat.category === 'Uncategorized';
    html += '<tr class="rpt-title"><td colspan="8">' + cat.category + '</td></tr>';
    html += '<tr class="rpt-colhead"><td>Brand</td><td>Q1 Sales</td><td>Q2 Sales</td><td>Total Sales</td><td>Share %</td><td>COGS</td><td>PR Mrg %</td><td>Q-ty</td></tr>';
    cat.brands.forEach(b => {
      const rowCls = (isFallback || b.brand === 'No Brand') ? 'sm-row sm-uncategorized' : 'sm-row';
      html += '<tr class="' + rowCls + '"><td>' + b.brand + '</td><td>' + fmt(b.q1.sales) + '</td><td>' + fmt(b.q2.sales) + '</td><td>' + fmt(b.total.sales) + '</td><td>' + pct(b.share) + '</td><td>' + cogsCell(b.total) + '</td><td>' + marginCell(b.margin, b.total.cogsUnknownSales) + '</td><td>' + fmt(b.total.qty) + '</td></tr>';
    });
    html += '<tr class="sm-grandtotal"><td>Total</td><td></td><td></td><td>' + fmt(cat.total.sales) + '</td><td>100.0%</td><td>' + cogsCell(cat.total) + '</td><td>' + marginCell(cat.margin, cat.total.cogsUnknownSales) + '</td><td>' + fmt(cat.total.qty) + '</td></tr>';
  });
  table.querySelector('tbody').innerHTML = html;
}
let categoryBrandDealType = 'all';
function renderCategoryBrandForDealType() { renderCategoryBrandTable(categoryBrandBreakdown ? categoryBrandBreakdown[categoryBrandDealType] : null); }
renderCategoryBrandForDealType();
wireDealTypeFilter('categoryBrandDealTypeNav', dt => { categoryBrandDealType = dt; renderCategoryBrandForDealType(); });
`;
  must('// ---- top-level page nav (grows as more reports get added) ----', 'nav handler');
  html = html.replace('// ---- top-level page nav (grows as more reports get added) ----', js + '\n// ---- top-level page nav (grows as more reports get added) ----');
  // re-measure the wide tables' scroll spacers when their tab becomes visible
  must("  if (btn.dataset.page === 'dailystats') dailyScrollUpdate();", 'nav handler updaters');
  html = html.replace("  if (btn.dataset.page === 'dailystats') dailyScrollUpdate();",
    "  if (btn.dataset.page === 'dailystats') dailyScrollUpdate();\n  if (btn.dataset.page === 'salesmonthly') salesMonthlyScrollUpdate();\n  if (btn.dataset.page === 'brandanalyze') brandScrollUpdate();\n  if (btn.dataset.page === 'subcategoryanalyze') subcategoryScrollUpdate();");
}

// ---------- 6. Sales Monthly drill-down: Product Category -> Product -> Case ID (user, 2026-10-22) ----------
// Its own marker pair, removed and re-inserted on every run (unlike the one-time JS_MARK block above), so later edits here
// always reach the page. Works off SALES_JSON.drill (build_sales.js / NewDbReport::salesAnalyze): click a category row to
// list its products, click a product to list its cases. Drill rows are built only on click and reuse the table's own
// bucketedRowCells(), so the columns and number formats are exactly the table's; Share = share of the parent row.
const DRILL_MARK = '/* ---------- Sales Monthly drill-down ---------- */';
const DRILL_END = '/* ---------- /Sales Monthly drill-down ---------- */';
{
  const a = html.indexOf(DRILL_MARK);
  if (a >= 0) { const b = html.indexOf(DRILL_END, a); if (b < 0) throw new Error('drill block end missing'); html = html.slice(0, a) + html.slice(b + DRILL_END.length); }
}
const drillJs = String.raw`${DRILL_MARK}
(function () {
  const D = SALES_JSON.drill, table = document.getElementById('salesMonthlyTable');
  if (!D || !table) return;
  const css = document.createElement('style');
  css.textContent = 'table.sm-table tr.sm-row.sm-drillable td:first-child{cursor:pointer}'
    + 'table.sm-table tr.sm-row td:first-child .sm-caret,table.sm-table tr.sm-drill td:first-child .sm-caret{display:inline-block;width:14px;color:var(--rpt-muted)}'
    + 'table.sm-table tr.sm-drill td{background:var(--rpt-green-bg);color:var(--rpt-ink);font-size:12px}'
    + 'table.sm-table tr.sm-drill-1 td:first-child{padding-left:22px;cursor:pointer;white-space:normal;min-width:260px}'
    + 'table.sm-table tr.sm-drill-2 td{background:var(--rpt-plain-bg);color:var(--rpt-ink)}'
    + 'table.sm-table tr.sm-drill-2 td:first-child{padding-left:44px}'
    + 'table.sm-table tr.rpt-colhead td.sm-sortable{cursor:pointer}'
    + 'table.sm-table tr.rpt-colhead td.sm-sortable:hover{text-decoration:underline}';
  document.head.appendChild(css);
  // ---- sorting (user, 2026-10-22): click a month / Q1 / Q2 / Total header to sort by that column's Sales, largest first;
  // categories, their products and their cases all follow it; Uncategorized stays at the bottom; click again = back to Total.
  let sortKey = 'total';
  const valOf = (row, key) => !row ? 0 : key === 'total' ? row.total.sales : key === 'q1' ? row.q1.sales : key === 'q2' ? row.q2.sales : (row.byPeriod[key] ? row.byPeriod[key].sales : 0);
  const byVal = (a, b) => (valOf(b, sortKey) - valOf(a, sortKey)) || (b.total.sales - a.total.sales);
  const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const dealType = () => { const b = document.querySelector('#salesMonthlyDealTypeNav button.active'); return b ? b.getAttribute('data-deal') : 'all'; };
  const zero = () => ({ sales: 0, cogs: 0, qty: 0, cogsUnknownSales: 0 });
  const addTo = (c, l) => { c.sales += l[6]; c.cogs += l[7]; c.qty += l[8]; c.cogsUnknownSales += l[9]; };
  // aggregate a set of drill lines into the row shape bucketedRowCells() expects, for the table's current periods
  function rowOf(lines, st, parent) {
    const byPeriod = {}; st.periods.forEach(p => byPeriod[p] = zero());
    const q1 = zero(), q2 = zero(), total = zero();
    for (const l of lines) {
      const p = D.periods[l[0]]; if (!byPeriod[p]) continue;
      addTo(byPeriod[p], l); addTo(total, l);
      if (st.q1Periods.includes(p)) addTo(q1, l);
      if (st.q2Periods.includes(p)) addTo(q2, l);
    }
    const sh = (c, pc) => pc && pc.sales > 0 ? c.sales / pc.sales : 0;
    q1.share = sh(q1, parent && parent.q1); q2.share = sh(q2, parent && parent.q2); total.share = sh(total, parent && parent.total);
    return { byPeriod, q1, q2, total };
  }
  function linesFor(bucket) {
    const b = D.buckets.indexOf(bucket), dt = dealType();
    return D.lines.filter(l => l[1] === b && (dt === 'all' || l[5] === (dt === 'single' ? 1 : 0)));
  }
  function statsNow() { return salesMonthlyStats[dealType()]; }
  function removeChildren(tr, level) {
    let n = tr.nextElementSibling;
    while (n && n.classList.contains('sm-drill') && +n.dataset.level > level) { const x = n.nextElementSibling; n.remove(); n = x; }
  }
  function setCaret(tr, open) { const c = tr.querySelector('.sm-caret'); if (c) c.textContent = open ? '▾' : '▸'; tr.dataset.open = open ? '1' : ''; }
  function openCategory(tr) {
    const bucket = tr.dataset.bucket, st = statsNow(), lines = linesFor(bucket);
    const parent = rowOf(lines, st, null);
    const byProduct = new Map();
    for (const l of lines) { const k = l[2]; if (!byProduct.has(k)) byProduct.set(k, []); byProduct.get(k).push(l); }
    const rows = [...byProduct.entries()].map(([k, ls]) => ({ k, ls, row: rowOf(ls, st, parent) })).sort((a, b) => byVal(a.row, b.row));
    let html = '';
    for (const r of rows) {
      html += '<tr class="sm-drill sm-drill-1" data-level="1" data-bucket="' + esc(bucket) + '" data-product="' + r.k + '"><td><span class="sm-caret">▸</span>'
        + esc(D.products[r.k]) + ' <span style="color:var(--rpt-muted)">(' + fmt(r.row.total.qty) + ')</span></td>'
        + bucketedRowCells(r.row, st.periods, st.q1Periods, st.q2Periods) + '</tr>';
    }
    tr.insertAdjacentHTML('afterend', html);
    setCaret(tr, true);
  }
  function openProduct(tr) {
    const st = statsNow(), prod = +tr.dataset.product;
    const lines = linesFor(tr.dataset.bucket).filter(l => l[2] === prod);
    const parent = rowOf(lines, st, null);
    const byCase = new Map();
    for (const l of lines) { const k = l[3] + '|' + l[4]; if (!byCase.has(k)) byCase.set(k, []); byCase.get(k).push(l); }
    const rows = [...byCase.values()].map(ls => ({ ls, row: rowOf(ls, st, parent) }))
      .sort((a, b) => (valOf(b.row, sortKey) - valOf(a.row, sortKey)) || (a.ls[0][0] - b.ls[0][0]) || ((a.ls[0][3] || a.ls[0][4]) - (b.ls[0][3] || b.ls[0][4])));
    let html = '';
    for (const r of rows) {
      const l = r.ls[0], label = l[3] ? 'Case #' + l[3] : 'Old CRM #' + l[4];
      const tip = l[4] ? ' title="Old CRM Instalment_ID ' + l[4] + '"' : '';
      html += '<tr class="sm-drill sm-drill-2" data-level="2"><td' + tip + '>' + label + (l[5] ? ' <span style="color:var(--rpt-muted)">(single payment)</span>' : '') + '</td>'
        + bucketedRowCells(r.row, st.periods, st.q1Periods, st.q2Periods) + '</tr>';
    }
    tr.insertAdjacentHTML('afterend', html);
    setCaret(tr, true);
  }
  // header cells (row 1 of the column head: one per month, Q1 / Q2 Total, Total) -> sort keys, in render order
  function labelHeaders() {
    const st = statsNow(), head = table.querySelector('tbody tr.rpt-colhead');
    if (!st || !head) return;
    const keys = [];
    st.periods.forEach(p => {
      keys.push(p);
      if (st.q1Periods.length && p === st.q1Periods[st.q1Periods.length - 1]) keys.push('q1');
      if (st.q2Periods.length && p === st.q2Periods[st.q2Periods.length - 1]) keys.push('q2');
    });
    keys.push('total');
    [...head.cells].slice(1).forEach((td, i) => {
      if (!keys[i]) return;
      if (!td.dataset.label) td.dataset.label = td.textContent.trim();
      td.dataset.sortKey = keys[i]; td.classList.add('sm-sortable');
      td.title = 'Sort by this column\'s Sales, largest first (click again: back to Total)';
      td.textContent = td.dataset.label + (keys[i] === sortKey ? ' ▼' : '');
    });
  }
  function sortCategories() {
    const st = statsNow(), tbody = table.querySelector('tbody');
    tbody.querySelectorAll('tr.sm-drill').forEach(r => r.remove());
    tbody.querySelectorAll('tr.sm-row').forEach(r => setCaret(r, false));
    const by = {}; st.rows.forEach(r => { by[r.bucket] = r; });
    const rows = [...tbody.querySelectorAll('tr.sm-row')];
    rows.sort((a, b) => (a.classList.contains('sm-uncategorized') - b.classList.contains('sm-uncategorized'))
      || (valOf(by[b.dataset.bucket], sortKey) - valOf(by[a.dataset.bucket], sortKey))
      || ((by[b.dataset.bucket] ? by[b.dataset.bucket].total.sales : 0) - (by[a.dataset.bucket] ? by[a.dataset.bucket].total.sales : 0)));
    rows.forEach(r => tbody.appendChild(r));
  }
  // after every (re)render of the table: make each category row expandable, label the headers, re-apply the sort
  let busy = false;
  function decorate() {
    if (busy) return;
    busy = true;
    const fresh = !!table.querySelector('tbody tr.sm-row:not([data-bucket])');
    table.querySelectorAll('tbody tr.sm-row').forEach(tr => {
      if (tr.dataset.bucket) return;
      const td = tr.cells[0]; tr.dataset.bucket = td.textContent.trim();
      tr.classList.add('sm-drillable');
      td.insertAdjacentHTML('afterbegin', '<span class="sm-caret">▸</span>');
    });
    if (fresh) { labelHeaders(); if (sortKey !== 'total') sortCategories(); }
    busy = false;
  }
  new MutationObserver(decorate).observe(table.querySelector('tbody'), { childList: true });
  decorate();
  table.addEventListener('click', e => {
    const hd = e.target.closest('td.sm-sortable');
    if (hd) {
      sortKey = (hd.dataset.sortKey === sortKey) ? 'total' : hd.dataset.sortKey;
      busy = true; sortCategories(); labelHeaders(); busy = false;
      if (typeof salesMonthlyScrollUpdate === 'function') salesMonthlyScrollUpdate();
      return;
    }
    const tr = e.target.closest('tr'); if (!tr || !e.target.closest('td') || e.target.closest('td') !== tr.cells[0]) return;
    if (tr.classList.contains('sm-row') && tr.dataset.bucket) {
      if (tr.dataset.open) { removeChildren(tr, 0); setCaret(tr, false); } else openCategory(tr);
    } else if (tr.classList.contains('sm-drill-1')) {
      if (tr.dataset.open) { removeChildren(tr, 1); setCaret(tr, false); } else openProduct(tr);
    } else return;
    if (typeof salesMonthlyScrollUpdate === 'function') salesMonthlyScrollUpdate();
  });
})();
${DRILL_END}
`;
must('// ---- top-level page nav (grows as more reports get added) ----', 'nav handler (drill)');
html = html.replace('// ---- top-level page nav (grows as more reports get added) ----', drillJs + '// ---- top-level page nav (grows as more reports get added) ----');

// ---------- 7. Sales Monthly returns switch (user, 2026-12-18) ----------
// "ცალკე გადასართველი ფილტრი დაამატე დაბრუნებების ჩათვლით და დაბრუნებების გარეშე. დეფოლტად იყოს დაბრუნებების ჩათვლით".
// SALES_JSON.salesMonthlyStats = with returns (default), SALES_JSON.salesMonthlyStatsNR = without (build_sales.js /
// NewDbReport::salesAnalyze); the drill lines carry the returned units (l[10]) and are cut pro rata the same way.
// Re-inserted on every run (marker block, like the drill-down), so edits here always reach the page.
const RET_MARK = '/* ---------- Sales Monthly returns switch ---------- */';
const RET_END = '/* ---------- /Sales Monthly returns switch ---------- */';
for (;;) {
  const a = html.indexOf(RET_MARK);
  if (a < 0) break;
  const b = html.indexOf(RET_END, a); if (b < 0) throw new Error('returns block end missing');
  html = html.slice(0, a) + html.slice(b + RET_END.length);
}
const retJs = String.raw`${RET_MARK}
(function () {
  const NR = SALES_JSON.salesMonthlyStatsNR, deal = document.getElementById('salesMonthlyDealTypeNav');
  if (!NR || !deal || typeof salesMonthlyStats === 'undefined') return;
  const WITH = { all: salesMonthlyStats.all, installment: salesMonthlyStats.installment, single: salesMonthlyStats.single };
  const D = SALES_JSON.drill, LINES_WITH = D ? D.lines : null;
  let linesNR = null;
  const nrLines = () => linesNR || (linesNR = LINES_WITH.filter(l => l[8] - (l[10] || 0) > 0).map(l => {
    const r = l[10] || 0; if (!r) return l;
    const k = (l[8] - r) / l[8];
    return [l[0], l[1], l[2], l[3], l[4], l[5], l[6] * k, l[7] * k, l[8] - r, l[9] * k, 0];
  }));
  deal.style.display = 'inline-flex'; deal.style.marginRight = '18px';
  deal.insertAdjacentHTML('afterend', '<div class="page-nav" id="salesMonthlyReturnsNav" style="margin-bottom:-8px;display:inline-flex">'
    + '<button data-ret="with" class="active">With returns</button><button data-ret="without">Without returns</button></div>'
    + '<p class="note" id="salesMonthlyReturnsNote" style="margin-top:14px">With returns: every sale, including orders cancelled after signing and items returned or cancelled later. Without returns: these are taken off &ndash; orders cancelled after signing, single payments cancelled on the site, lines returned or cancelled in logistics, and cancelled quantities. The old database (January&ndash;August) holds only active sales, so there both views show the same figures.</p>');
  document.querySelectorAll('#salesMonthlyReturnsNav button').forEach(btn => btn.addEventListener('click', () => {
    document.querySelectorAll('#salesMonthlyReturnsNav button').forEach(b => b.classList.toggle('active', b === btn));
    const without = btn.getAttribute('data-ret') === 'without';
    Object.assign(salesMonthlyStats, without ? NR : WITH);
    if (D) D.lines = without ? nrLines() : LINES_WITH;
    renderSalesMonthlyForDealType();
  }));
})();
${RET_END}
`;
must('// ---- top-level page nav (grows as more reports get added) ----', 'nav handler (returns)');
html = html.replace('// ---- top-level page nav (grows as more reports get added) ----', retJs + '// ---- top-level page nav (grows as more reports get added) ----');

fs.writeFileSync(htmlPath, html);
const m = html.match(/<script>([\s\S]*)<\/script>/);
fs.writeFileSync(path.join(__dirname, 'extracted.js'), m[1]);
console.log('patched; html bytes:', html.length);
