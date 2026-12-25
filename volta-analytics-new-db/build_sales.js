// Sales Analyze group (Sales Monthly / Brand Analyze / Subcategory Analyze / Category-Brand) — hybrid build.
//   old DB  (Jan 1 .. Aug 30):  old_sales_grouped.tsv  (period x Category_Name x Brand_Name x deal_type -> sales/cogs/qty)
//                               old_sales_lines.tsv    (line items for the COGS garbage stats)
//   new DB  (Aug 31 .. yesterday): new_sales_lines.tsv (one row per order_items line; cogs = crm_line_fulfillment.vendor_price,
//                               the CRM's own "ასაღები ფასი" per-line pickup price — added 2026-10-15, ~84% coverage and
//                               growing as staff price each delivery; uncovered lines fall into cogsUnknownSales as usual)
//                               new_categories.tsv + new_product_categories.tsv (category tree, for the mapping-sheet classifier)
// Output: sales_data.json with the exact shapes the original artifact's render functions expect.
const fs = require('fs');
const path = require('path');
const CUTOVER = '2026-08-31';
// Financing-markup rule for Finance/Profit Margins (added 2026-09-16) -- same as the Daily Mail Amount Sold
// formula's estimate branch: site price * 1.05*1.20 (standard) or *1.15*1.05*1.20 (Karcher), for installment
// sales whose order was created on/after this date. Deliberately the flat-rate estimate, not the real
// per-order schedule total Amount Sold prefers when available -- attributing a whole order's real schedule
// total down to one of its line items would need a proration assumption of its own with no more real
// evidence to back it than the flat rate, so this stays simple and states its own rate plainly instead.
const MARKUP_CUTOVER = '2026-09-01';
const MARKUP_RATE_STD = 1.05 * 1.20;
const MARKUP_RATE_KAR = 1.15 * 1.05 * 1.20;

function parseTsv(file) {
  let content = fs.readFileSync(path.join(__dirname, file), 'utf8');
  if (content.charCodeAt(0) === 0xFEFF) content = content.slice(1);
  const lines = content.split(/\r?\n/).filter(l => l.length);
  const header = lines[0].split('\t');
  return lines.slice(1).map(line => { const cols = line.split('\t'); const o = {}; header.forEach((h, i) => o[h] = cols[i]); return o; });
}

// ---------- ProductClassifier (port of src/ProductClassifier.php) ----------
const mappingRaw = JSON.parse(fs.readFileSync(fs.existsSync(path.join(__dirname, 'product_mapping.json')) ? path.join(__dirname, 'product_mapping.json') : path.join(__dirname, '..', 'src', 'product_mapping.json'), 'utf8'));
const MAP = {};
for (const [k, v] of Object.entries(mappingRaw)) MAP[k.trim()] = v;
function lookup(raw) {
  if (raw === null || raw === undefined) return null;
  const name = String(raw).trim();
  if (name === '' || name === 'none') return null;
  if (MAP[name]) return MAP[name];
  const parts = name.split(',').map(s => s.trim()).filter(Boolean);
  for (const part of parts.reverse()) if (MAP[part]) return MAP[part];
  return null;
}
// a mapping entry whose EN label is literally "none"/blank is not a real bucket -> fallback
const label = v => { const s = String(v || '').trim(); return (s === '' || s.toLowerCase() === 'none') ? null : s; };
const classifyProduct = raw => label((lookup(raw) || {}).productEn);
const classifySubcategory = raw => label((lookup(raw) || {}).subcategoryEn);
const classifyCategory = raw => label((lookup(raw) || {}).categoryEn);
const NO_BRAND = new Set(['none', 'n/a', 'ბრენდის გარეშე', '']);
// Brand canonicalization: the new catalog stores brands as upper-case attribute labels ("HISENSE") while the
// old DB used mixed case ("Hisense"); the same brand must be one row, so a new-DB label that matches an
// old-DB brand case-insensitively adopts the old spelling. No other normalization (no fuzzy matching).
const oldBrandBySlug = {};
const classifyBrand = raw => {
  const n = String(raw || '').trim();
  if (n === '' || NO_BRAND.has(n.toLowerCase())) return null;
  return oldBrandBySlug[n.toLowerCase()] || n;
};

// ---------- New-DB category chain per product ----------
const cats = {};
for (const r of parseTsv('new_categories.tsv')) cats[r.id] = { id: r.id, parent: r.parent_id, name: (r.name || '').trim() };
function depth(id) { let d = 0, c = cats[id]; while (c && c.parent && cats[c.parent]) { d++; c = cats[c.parent]; } return d; }
const productCats = {};
for (const r of parseTsv('new_product_categories.tsv')) (productCats[r.product_id] ||= []).push(r.category_id);
// raw "category name" for a new-DB product = its category names, deepest first, joined as a comma path
// (so the same lookup() the old DB uses — exact, then per-segment from the end — applies unchanged).
function newProductRawCategory(productId) {
  const ids = (productCats[productId] || []).slice().sort((a, b) => depth(a) - depth(b)); // shallow -> deep
  return ids.map(id => cats[id] && cats[id].name).filter(n => n && n !== 'none').join(',');
}

// ---------- Raw rows in one common shape: {period, category, brand, deal_type, sales, cogs, qty, cogsUnknownSales} ----------
const oldGrouped = parseTsv('old_sales_grouped.tsv').map(r => ({
  period: r.period, category: r.category, brand: r.brand, deal_type: r.deal_type,
  sales: +r.sales, cogs: +r.cogs, qty: +r.qty, cogsUnknownSales: 0, markupGel: 0, markupEligibleSales: 0, source: 'old',
}));
if (oldGrouped.some(r => r.period >= CUTOVER.slice(0, 7) && r.period > '2026-08')) throw new Error('old rows past cutover month');
for (const r of oldGrouped) { const b = String(r.brand || '').trim(); if (b && !NO_BRAND.has(b.toLowerCase())) oldBrandBySlug[b.toLowerCase()] ||= b; }

// Orders already in the frozen old-DB extract are dropped from the new-DB side (2026-11-13, user: "Sales Monthly-ის
// აგვისტოც გაასწორე"): 11 orders (13 lines, 17,890 GEL) sold 2026-08-30/31 are in BOTH old_sales_cases.tsv and the new DB's
// cutover day, and were counted twice in August. The old row wins (it carries the old case id and cost).
const OLD_CASE_ORDER_IDS = new Set(fs.existsSync(path.join(__dirname, 'old_sales_cases.tsv'))
  ? parseTsv('old_sales_cases.tsv').map(r => +r.new_case_id).filter(Boolean) : []);
const newLinesRaw = parseTsv('new_sales_lines.tsv').filter(r => !OLD_CASE_ORDER_IDS.has(+r.order_id));
if (newLinesRaw.some(r => r.d < CUTOVER)) throw new Error('new-DB line before cutover');
// cost (2026-10-15, per the user): crm_line_fulfillment.vendor_price, the CRM's own per-line "ასაღები ფასი"
// (vendor pickup price, per unit — verified against qty>1 rows, e.g. vendor_price 18.90 x qty 32 = 604.80
// while base_price 29.00 x 32 = base_total 928.00 exactly, confirming both are per-unit on the same basis).
// NULL/empty where the line hasn't been picked up/priced yet — falls into cogsUnknownSales exactly like an
// old-DB line with a missing Start_Price always has, so the existing "garbage"/coverage reporting already
// handles it with no further change needed.
const newAll = newLinesRaw.map(r => {
  const sales = +r.sales;
  const qty = +r.qty || 1;
  const unitCost = r.cost !== undefined && r.cost !== '' && r.cost !== 'NULL' ? +r.cost : null;
  const hasCost = unitCost !== null && unitCost > 0;
  const cogs = hasCost ? unitCost * qty : 0;
  // creator_date is NULL on some orders cancelled after signing (status 18, pulled for Sales Monthly's returns switch): the
  // order's own date then (the string 'NULL' used to pass the >= test by accident)
  const saleDate = r.creator_date && r.creator_date !== 'NULL' ? r.creator_date : r.d;
  const markupEligible = r.deal_type === 'installment' && saleDate >= MARKUP_CUTOVER;
  const rate = r.is_karcher === '1' ? MARKUP_RATE_KAR : MARKUP_RATE_STD;
  // Sales = installment total price (user, 2026-10-22) — the CRM's own "განვადების ჯამური ფასი" per line: the unit price
  // (the catalog's special_price when it is set and below the site price, else the site price) x the markup, rounded UP
  // to 10 GEL, x qty; single-payment sales and pre-markup (before 2026-09-01) installments = the site price. Reproduces
  // the CRM's September shipments export on 98.7% of lines (the rest: discounts added to the catalog after the sale).
  // Karcher markup is per PRODUCT in the CRM's installment total (a non-Karcher line in an order that also holds a Karcher
  // product still gets x1.26) — unlike the order-level is_karcher above, which stays as is for the Profit Margins markup.
  const instRate = r.is_karcher_item === '1' ? MARKUP_RATE_KAR : MARKUP_RATE_STD;
  const unitSite = sales / qty;
  const special = r.special !== undefined && r.special !== '' && r.special !== 'NULL' ? +r.special : 0;
  const unitEff = special > 0 && special < unitSite ? special : unitSite;
  const instTotal = markupEligible ? Math.ceil(Math.round(unitEff * instRate * 1e6) / 1e6 / 10) * 10 * qty : sales;
  return {
    period: r.period, category: newProductRawCategory(r.product_id), brand: r.brand, deal_type: r.deal_type,
    sales: instTotal, siteSales: sales, cogs, qty: +r.qty, cogsUnknownSales: hasCost ? 0 : instTotal,
    markupGel: markupEligible ? sales * (rate - 1) : 0,
    markupEligibleSales: markupEligible ? sales : 0,
    source: 'new', ost: r.ost, ret: Math.min(+r.ret_qty || 0, +r.qty || 0),
    itemName: (r.item_name && r.item_name !== 'NULL') ? r.item_name : r.product_name, orderId: +r.order_id,
  };
});
// Returns (2026-12-18, user): ONLY Sales Monthly (+ its drill-down) has the "with returns" (default) / "without returns"
// switch. Every other tab keeps its definition, the orders in status 5 / 99 (newGrouped): the orders cancelled after
// signing (status 18), pulled for Sales Monthly, are dropped here.
const newGrouped = newAll.filter(g => g.ost !== '18');
// "without returns": the returned / cancelled units (ret, see pull_new.sh) come off each line pro rata
const keepPart = g => { const q = g.qty || 0, k = q > 0 ? (q - g.ret) / q : 0;
  return { ...g, sales: g.sales * k, siteSales: g.siteSales * k, cogs: g.cogs * k, qty: q - g.ret, cogsUnknownSales: g.cogsUnknownSales * k, markupGel: g.markupGel * k, markupEligibleSales: g.markupEligibleSales * k }; };
const newNoRet = newAll.filter(g => g.ret < (g.qty || 0)).map(g => g.ret ? keepPart(g) : g);
const rawRows = oldGrouped.concat(newGrouped);

// coverage diagnostics for the new-DB classification
{
  const tot = newGrouped.reduce((s, r) => s + r.sales, 0);
  const cl = newGrouped.filter(r => classifyProduct(r.category)).reduce((s, r) => s + r.sales, 0);
  const br = newGrouped.filter(r => classifyBrand(r.brand)).reduce((s, r) => s + r.sales, 0);
  console.log(`new-DB lines: ${newGrouped.length}, sales ${tot.toFixed(0)} | classified by mapping: ${(100*cl/tot).toFixed(1)}% | with brand: ${(100*br/tot).toFixed(1)}%`);
  const unc = newGrouped.filter(r => !classifyProduct(r.category));
  console.log('  unclassified raw categories:', [...new Set(unc.map(r => r.category || '(none)'))].slice(0, 12).join(' | '));
}

// ---------- buildBucketedReport (port of FunnelRepository::buildBucketedReport) ----------
const emptyCell = () => ({ sales: 0, cogs: 0, qty: 0, cogsUnknownSales: 0, markupGel: 0, markupEligibleSales: 0 });
const addCell = (a, b) => { a.sales += b.sales; a.cogs += b.cogs; a.qty += b.qty; a.cogsUnknownSales += b.cogsUnknownSales; a.markupGel += b.markupGel; a.markupEligibleSales += b.markupEligibleSales; return a; };
const r2 = n => Math.round(n * 100) / 100;
const finish = c => ({ sales: r2(c.sales), cogs: r2(c.cogs), qty: c.qty, cogsUnknownSales: r2(c.cogsUnknownSales), markupGel: r2(c.markupGel), markupEligibleSales: r2(c.markupEligibleSales) });

function buildBucketedReport(rows, classify, fallbackBucket) {
  const periodsSeen = new Set(); const byBucket = {}; let fallbackCount = 0, fallbackSales = 0;
  for (const row of rows) {
    periodsSeen.add(row.period);
    let bucket = classify(row);
    if (bucket === null) { fallbackCount += row.qty; fallbackSales += row.sales; bucket = fallbackBucket; }
    const cell = (byBucket[bucket] ||= {})[row.period] ||= emptyCell();
    addCell(cell, row);
  }
  const periods = [...periodsSeen].sort();
  const q1Periods = periods.filter(p => ['01', '02', '03'].includes(p.slice(5, 7)));
  const q2Periods = periods.filter(p => ['04', '05', '06'].includes(p.slice(5, 7)));
  const sum = cells => cells.reduce((a, c) => addCell(a, c), emptyCell());
  const out = []; const grandTotal = emptyCell(), grandQ1 = emptyCell(), grandQ2 = emptyCell();
  for (const [bucket, byPeriod] of Object.entries(byBucket)) {
    for (const p of periods) byPeriod[p] ||= emptyCell();
    const q1 = sum(q1Periods.map(p => byPeriod[p])), q2 = sum(q2Periods.map(p => byPeriod[p])), total = sum(periods.map(p => byPeriod[p]));
    addCell(grandTotal, total); addCell(grandQ1, q1); addCell(grandQ2, q2);
    const bp = {}; for (const p of periods) bp[p] = finish(byPeriod[p]);
    out.push({ bucket, byPeriod: bp, q1: finish(q1), q2: finish(q2), total: finish(total) });
  }
  for (const r of out) {
    r.q1.share = grandQ1.sales > 0 ? +(r.q1.sales / grandQ1.sales).toFixed(4) : 0;
    r.q2.share = grandQ2.sales > 0 ? +(r.q2.sales / grandQ2.sales).toFixed(4) : 0;
    r.total.share = grandTotal.sales > 0 ? +(r.total.sales / grandTotal.sales).toFixed(4) : 0;
  }
  out.sort((a, b) => a.bucket === fallbackBucket ? 1 : b.bucket === fallbackBucket ? -1 : b.total.sales - a.total.sales);
  return { periods, q1Periods, q2Periods, rows: out, grandTotal: finish(grandTotal), grandQ1: finish(grandQ1), grandQ2: finish(grandQ2),
           uncategorized: { count: fallbackCount, sales: r2(fallbackSales) } };
}

// ---------- cogsGarbageStats (port) — old-DB line items only; new-DB lines have no cogs at all ----------
const oldLines = parseTsv('old_sales_lines.tsv').map(r => ({ product_id: r.product_id, start_price: +r.start_price, final_price: +r.final_price, deal_type: r.deal_type }));
const isRepdigit = v => v > 0 && /^1+$/.test(String(Math.round(v)));
function garbageFor(lines) {
  const clean = {};
  for (const l of lines) if (l.start_price > 0 && !isRepdigit(l.start_price)) (clean[l.product_id] ||= []).push(l.start_price);
  const median = {};
  for (const [pid, vals] of Object.entries(clean)) { vals.sort((a, b) => a - b); const n = vals.length, m = Math.floor(n / 2); median[pid] = n % 2 ? vals[m] : (vals[m - 1] + vals[m]) / 2; }
  let count = 0, salesAffected = 0;
  for (const l of lines) {
    const med = median[l.product_id];
    const g = l.start_price <= 0 || isRepdigit(l.start_price) || (med !== undefined && (l.start_price < 0.5 * med || l.start_price > 2 * med));
    if (g) { count++; salesAffected += l.final_price; }
  }
  return { count, salesAffected: r2(salesAffected), total: lines.length };
}
const garbage = { all: garbageFor(oldLines), installment: garbageFor(oldLines.filter(l => l.deal_type === 'installment')), single: garbageFor(oldLines.filter(l => l.deal_type === 'single')) };
// cogsUnknown (2026-10-15 fix): used to blindly treat EVERY new-DB row as unknown-cost regardless of
// r.cogsUnknownSales, left over from before crm_line_fulfillment.vendor_price existed - now filters to the
// rows that are actually still unpriced, same as every other cogsUnknownSales consumer in this file.
const cogsUnknownOf = news => {
  const out = {};
  for (const dt of ['all', 'installment', 'single']) {
    const rows = news.filter(r => (dt === 'all' || r.deal_type === dt) && r.cogsUnknownSales > 0);
    out[dt] = { count: rows.reduce((s, r) => s + r.qty, 0), sales: r2(rows.reduce((s, r) => s + r.cogsUnknownSales, 0)) };
  }
  return out;
};
const cogsUnknown = cogsUnknownOf(newGrouped);

function threeWay(classify, fallback, rowsAll = rawRows, cu = cogsUnknown) {
  const result = {};
  for (const dt of ['all', 'installment', 'single']) {
    const rows = dt === 'all' ? rowsAll : rowsAll.filter(r => r.deal_type === dt);
    const rep = buildBucketedReport(rows, classify, fallback);
    rep.garbage = garbage[dt]; rep.cogsUnknown = cu[dt];
    result[dt] = rep;
  }
  return result;
}
// Sales Monthly: with returns (default) = every order sold, incl. the ones cancelled after signing; without returns =
// the returned / cancelled units taken off (salesMonthlyStatsNR)
const salesMonthlyStats = threeWay(r => classifyProduct(r.category), 'Uncategorized', oldGrouped.concat(newAll), cogsUnknownOf(newAll));
const salesMonthlyStatsNR = threeWay(r => classifyProduct(r.category), 'Uncategorized', oldGrouped.concat(newNoRet), cogsUnknownOf(newNoRet));

// ---------- Sales Monthly drill-down: Product Category -> Product -> Case ID (user, 2026-10-22) ----------
// One entry per order line, classified with the very same classifyProduct(raw category) as the table, so every drill
// level adds up to its category row. Case = the new CRM application number (orders.id); old-DB lines (Jan 1..Aug 30,
// old_sales_cases.tsv — the line-level twin of old_sales_grouped.tsv, same query, frozen 2026-10-22) carry their
// migrated orders.id plus the old Instalment_ID. Line = [periodIdx, bucketIdx, productIdx, caseId, oldCaseId,
// single?1:0, sales, cogs, qty, cogsUnknownSales, returned units (2026-12-18: the page takes them off pro rata for "without
// returns")].
const drill = (() => {
  const periods = salesMonthlyStats.all.periods, pIdx = Object.fromEntries(periods.map((p, i) => [p, i]));
  const buckets = [], bIdx = {}, products = [], prIdx = {}, lines = [];
  const idx = (arr, map, v) => (map[v] ??= arr.push(v) - 1);
  const add = (period, raw, product, caseId, oldId, dt, sales, cogs, qty, unknown, ret = 0) => {
    if (pIdx[period] === undefined) throw new Error('drill: period ' + period + ' not in the table');
    lines.push([pIdx[period], idx(buckets, bIdx, classifyProduct(raw) || 'Uncategorized'), idx(products, prIdx, String(product || '(no name)').trim()),
                caseId, oldId, dt === 'single' ? 1 : 0, r2(sales), r2(cogs), qty, r2(unknown), ret]);
  };
  if (fs.existsSync(path.join(__dirname, 'old_sales_cases.tsv')))
    for (const r of parseTsv('old_sales_cases.tsv')) add(r.period, r.category, r.product_name, +r.new_case_id || 0, +r.case_id, r.deal_type, +r.sales, +r.cogs, 1, 0);
  newAll.forEach(g => add(g.period, g.category, g.itemName, g.orderId, 0, g.deal_type, g.sales, g.cogs, g.qty, g.cogsUnknownSales, g.ret));
  // the drill must add up to the table, cell by cell
  const sums = {};
  for (const l of lines) for (const dt of ['all', l[5] ? 'single' : 'installment']) {
    const s = (sums[dt + '|' + l[1] + '|' + l[0]] ||= [0, 0, 0]); s[0] += l[6]; s[1] += l[7]; s[2] += l[8];
  }
  for (const dt of ['all', 'installment', 'single']) for (const row of salesMonthlyStats[dt].rows) for (const p of salesMonthlyStats[dt].periods) {
    const s = sums[dt + '|' + bIdx[row.bucket] + '|' + pIdx[p]] || [0, 0, 0];
    const c = row.byPeriod[p];
    if (Math.abs(s[0] - c.sales) > 0.05 || Math.abs(s[1] - c.cogs) > 0.05 || s[2] !== c.qty) throw new Error(`drill mismatch ${dt} ${row.bucket} ${p}: ${s} vs ${c.sales}/${c.cogs}/${c.qty}`);
  }
  // "without returns" made from the drill lines the way the page does it must add up to salesMonthlyStatsNR too
  const nr = {};
  for (const l of lines) { const k = l[8] > 0 ? (l[8] - l[10]) / l[8] : 0; if (k <= 0) continue;
    for (const dt of ['all', l[5] ? 'single' : 'installment']) { const s = (nr[dt + '|' + l[1] + '|' + l[0]] ||= [0, 0, 0]); s[0] += l[6] * k; s[1] += l[7] * k; s[2] += l[8] - l[10]; } }
  for (const dt of ['all', 'installment', 'single']) for (const row of salesMonthlyStatsNR[dt].rows) for (const p of salesMonthlyStatsNR[dt].periods) {
    const s = nr[dt + '|' + bIdx[row.bucket] + '|' + pIdx[p]] || [0, 0, 0], c = row.byPeriod[p];
    if (pIdx[p] === undefined || Math.abs(s[0] - c.sales) > 0.5 || Math.abs(s[1] - c.cogs) > 0.5 || s[2] !== c.qty) throw new Error(`drill (without returns) mismatch ${dt} ${row.bucket} ${p}: ${s} vs ${c.sales}/${c.cogs}/${c.qty}`);
  }
  return { periods, buckets, products, lines };
})();
console.log('drill: lines', drill.lines.length, '| products', drill.products.length, '| buckets', drill.buckets.length, '| adds up to the table: yes');
const subcategoryStats = threeWay(r => classifySubcategory(r.category), 'Uncategorized');
const brandStats = threeWay(r => classifyBrand(r.brand), 'No Brand');

// ---------- Product Sales (Sales Analyze > Product Sales): Category > Subcategory > Product, by month ----------
// Same buckets as Sales Monthly (a line is "categorized" exactly when its Product(EN) label exists), but each
// bucket also carries the mapping sheet's Category(EN) / Subcategory(EN) for that product, so the table can nest
// Product under Subcategory under Category. Grand totals therefore equal Sales Monthly's. A product label that
// appears under two different subcategories (e.g. "Knife Set") stays two rows, one per parent.
const PS_SEP = '';
const PS_FALLBACK = ['Uncategorized', '', 'Uncategorized'].join(PS_SEP);
function classifyTriple(raw) {
  const v = lookup(raw);
  const prod = v && label(v.productEn);
  if (!prod) return null;
  return [label(v.categoryEn) || 'Uncategorized', label(v.subcategoryEn) || '(no subcategory)', prod].join(PS_SEP);
}
const productStats = threeWay(r => classifyTriple(r.category), PS_FALLBACK);
for (const dt of Object.keys(productStats)) {
  for (const row of productStats[dt].rows) {
    const [category, subcategory, product] = row.bucket.split(PS_SEP);
    row.category = category; row.subcategory = subcategory; row.product = product; delete row.bucket;
  }
}

// ---------- Category / Brand (port of buildCategoryBrandReport) ----------
function buildCategoryBrandReport(rows) {
  const byCategory = {};
  const empty = emptyCell;
  for (const row of rows) {
    const category = classifyProduct(row.category) || 'Uncategorized';
    const brand = classifyBrand(row.brand) || 'No Brand';
    const m = row.period.slice(5, 7);
    const quarter = ['01', '02', '03'].includes(m) ? 'q1' : ['04', '05', '06'].includes(m) ? 'q2' : null;
    const e = (byCategory[category] ||= {})[brand] ||= { q1: empty(), q2: empty(), total: empty() };
    if (quarter) addCell(e[quarter], row);
    addCell(e.total, row);
  }
  const categories = [];
  for (const [category, brands] of Object.entries(byCategory)) {
    const brandRows = []; const catTotal = empty();
    for (const [brand, per] of Object.entries(brands)) {
      const known = per.total.sales - per.total.cogsUnknownSales;
      const margin = known > 0 ? (known - per.total.cogs) / known : null;
      brandRows.push({ brand, q1: finish(per.q1), q2: finish(per.q2), total: finish(per.total), margin });
      addCell(catTotal, per.total);
    }
    brandRows.sort((a, b) => b.total.sales - a.total.sales);
    for (const br of brandRows) br.share = catTotal.sales > 0 ? +(br.total.sales / catTotal.sales).toFixed(4) : 0;
    const knownCat = catTotal.sales - catTotal.cogsUnknownSales;
    categories.push({ category, brands: brandRows, total: finish(catTotal), margin: knownCat > 0 ? (knownCat - catTotal.cogs) / knownCat : null });
  }
  categories.sort((a, b) => a.category === 'Uncategorized' ? 1 : b.category === 'Uncategorized' ? -1 : b.total.sales - a.total.sales);
  return { categories };
}
const categoryBrandBreakdown = {};
for (const dt of ['all', 'installment', 'single']) categoryBrandBreakdown[dt] = buildCategoryBrandReport(dt === 'all' ? rawRows : rawRows.filter(r => r.deal_type === dt));

// ---------- Finance / Profit Margins, per product category (rebuilt 2026-09-23, third time same day) ----------
// Entirely September / VoltaStoreDB now -- no old DB, no August, per the user's explicit call ("სექტემბერში
// იყოს მხოლოს სექტემბრის, თან ახალი ბაზაა"). All three figures come from the SAME order_item row's own
// order_id/product_id, so there is no cross-database or cross-month matching anywhere in this tab any more:
//   Site Price       = order_items.base_total (the line's own price on that September sale) -- 100% of lines.
//   Installment Price = the order's real crm_installment_schedules total (+ advance where not already
//                       inside the schedule) allocated to each line by its share of the order's site-price
//                       total, same technique as before -- 442/479 September installment orders (92%) have
//                       posted schedule data; the rest are very recent orders still processing.
//   Purchase Price    = the product's `cost` EAV attribute (id 12) -- a real field, just sparsely filled in
//                       so far: 45 of 387 distinct September-sold products (11.6%) as of 2026-09-23. Expected
//                       to fill in over time (re-pulled fresh on every refresh, not a one-off snapshot), so
//                       this coverage number should rise on its own as staff backfill it -- surfaced in the
//                       page so that's visible, not hidden behind an average.
const productCostById = {};
if (fs.existsSync(path.join(__dirname, 'new_product_costs.tsv'))) {
  for (const r of parseTsv('new_product_costs.tsv')) productCostById[r.product_id] = +r.cost;
}
const sepInstallmentLines = fs.existsSync(path.join(__dirname, 'new_sales_lines.tsv'))
  ? parseTsv('new_sales_lines.tsv').filter(r => r.deal_type === 'installment' && r.ost !== '18') : [];

// Site vs Purchase -- line-level, only lines whose product has a cost value (both sides scoped to the same
// subset, so the margin is apples-to-apples rather than comparing a full Site Price against a partial Cost).
const margin1ByBucket = {};
let margin1LinesTotal = 0, margin1LinesMatched = 0;
for (const r of sepInstallmentLines) {
  margin1LinesTotal++;
  const cost = productCostById[r.product_id];
  if (!(cost > 0)) continue;
  margin1LinesMatched++;
  const bucket = classifyProduct(newProductRawCategory(r.product_id)) || 'Uncategorized';
  const e = (margin1ByBucket[bucket] ||= { bucket, site: 0, cost: 0, qty: 0 });
  e.site += +r.sales; e.cost += cost * (+r.qty || 1); e.qty += +r.qty;
}
const margin1 = Object.values(margin1ByBucket).map(e => ({ bucket: e.bucket, site: r2(e.site), cost: r2(e.cost), qty: e.qty }));

// Installment vs Site -- order-level (a whole order's real schedule total can only be allocated once every
// line in it is known), same allocation technique as before.
const margin2ByBucket = {};
let margin2OrdersTotal = 0, margin2OrdersMatched = 0;
if (fs.existsSync(path.join(__dirname, 'new_sept_installment_totals.tsv'))) {
  const totByOrder = {};
  for (const r of parseTsv('new_sept_installment_totals.tsv')) {
    totByOrder[r.order_id] = { schedule: +r.schedule_sum, advance: +r.advance, price: +r.base_grand_total };
  }
  const byOrder = {};
  for (const r of sepInstallmentLines) (byOrder[r.order_id] ||= []).push(r);
  for (const [orderId, orderLines] of Object.entries(byOrder)) {
    margin2OrdersTotal++;
    const t = totByOrder[orderId];
    const siteTotal = orderLines.reduce((s, r) => s + (+r.sales), 0);
    if (!t || siteTotal <= 0) continue;
    // same "advance already inside the schedule vs posted separately" rule as ForSalesReport/Daily Mail
    const instTotal = t.schedule + (t.schedule + t.advance <= t.price ? t.advance : 0);
    margin2OrdersMatched++;
    orderLines.forEach(r => {
      const bucket = classifyProduct(newProductRawCategory(r.product_id)) || 'Uncategorized';
      const site = +r.sales;
      const e = (margin2ByBucket[bucket] ||= { bucket, site: 0, installmentTotal: 0, qty: 0 });
      e.site += site;
      e.installmentTotal += instTotal * (site / siteTotal);
      e.qty += +r.qty;
    });
  }
}
const margin2 = Object.values(margin2ByBucket).map(e => ({ bucket: e.bucket, site: r2(e.site), installmentTotal: r2(e.installmentTotal), qty: e.qty }));
const marginCoverage = {
  part1LinesTotal: margin1LinesTotal, part1LinesMatched: margin1LinesMatched,
  part2OrdersTotal: margin2OrdersTotal, part2OrdersMatched: margin2OrdersMatched,
};
console.log('Profit Margins (September, VoltaStoreDB only): Site-vs-Purchase', margin1LinesMatched + '/' + margin1LinesTotal, 'lines have a cost value | Installment-vs-Site', margin2OrdersMatched + '/' + margin2OrdersTotal, 'orders have posted schedule data');

const payload = { salesMonthlyStats, salesMonthlyStatsNR, drill, brandStats, subcategoryStats, categoryBrandBreakdown, productStats, margin1, margin2, marginCoverage, cutover: CUTOVER, generatedAt: new Date().toISOString().slice(0, 16).replace('T', ' ') + ' UTC' };
fs.writeFileSync(path.join(__dirname, 'sales_data.json'), JSON.stringify(payload));

// ---------- checks ----------
// the other tabs add up to Sales Monthly as it was before the returns switch: status 5 / 99 orders only (rawRows)
const g = buildBucketedReport(rawRows, r => classifyProduct(r.category), 'Uncategorized').grandTotal;
const gr = (x, k) => r2(x.all.rows.reduce((s, r) => s + r.total[k], 0));
console.log('Sales Monthly with / without returns: sales', gr(salesMonthlyStats, 'sales'), '/', gr(salesMonthlyStatsNR, 'sales'), '| qty', gr(salesMonthlyStats, 'qty'), '/', gr(salesMonthlyStatsNR, 'qty'));
console.log('periods:', salesMonthlyStats.all.periods.join(','), '| rows product/subcat/brand:', salesMonthlyStats.all.rows.length, subcategoryStats.all.rows.length, brandStats.all.rows.length);
console.log('grandTotal all: sales', g.sales, 'cogs', g.cogs, 'qty', g.qty, '| cogs-unknown sales', g.cogsUnknownSales);
console.log('inst+single == all ?', [salesMonthlyStats, salesMonthlyStatsNR].every(x => r2(x.installment.grandTotal.sales + x.single.grandTotal.sales) === x.all.grandTotal.sales), '| brand/subcat grand == ?', brandStats.all.grandTotal.sales === g.sales, subcategoryStats.all.grandTotal.sales === g.sales);
const cbTotal = r2(categoryBrandBreakdown.all.categories.reduce((s, c) => s + c.total.sales, 0));
console.log('category/brand total == ?', cbTotal === g.sales, cbTotal);
const smart = salesMonthlyStatsNR.all.rows.find(r => r.bucket === 'Smartphones');
console.log('Smartphones Jan (expect 36,450 / 18,861 / 23 for the DB-classifiable subset):', smart && JSON.stringify(smart.byPeriod['2026-01']));
console.log('uncategorized (all):', JSON.stringify(salesMonthlyStats.all.uncategorized), '| garbage all:', JSON.stringify(garbage.all), '| cogsUnknown all:', JSON.stringify(cogsUnknown.all));
console.log('sales_data.json bytes:', fs.statSync(path.join(__dirname, 'sales_data.json')).size);
