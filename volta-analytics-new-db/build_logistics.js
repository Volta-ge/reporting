// Builds every Volta_Analytics_New DB tab beyond Daily Mail / Sales Analyze: Logistics Daily, Marketing/Leads,
// Operations, Customers Analyze, Collections Analyze and Portfolio Analyze. Each group is its own IIFE below
// (self-contained: reads its own *_*.tsv extracts, writes its own <prefix>_data.json, and injects its own
// `const <PREFIX>_JSON = ...;` + CSS/nav/page/render blocks into the dashboard HTML, env DASH_HTML overridable,
// default deals_amount_migration.html), run in this order: Logistics, Marketing, Operations, Customers,
// Collections, Portfolio — matching the nav group order. `node build_logistics.js` builds all six in one pass;
// `bash pull_new.sh` extracts all six groups' source data in one pass too.
// and injects it into deals_amount_migration.html as `const LOGI_JSON = …;`. On the first run it also adds the
// "Logistics" nav group, the page markup, the frozen-spreadsheet CSS and the render code — all ported from the
// original Volta_Analytics tab (same table shapes and colors). Idempotent.
const fs = require('fs');
const path = require('path');
const CUTOVER = '2026-08-31';

function parseTsv(file) {
  let c = fs.readFileSync(path.join(__dirname, file), 'utf8');
  if (c.charCodeAt(0) === 0xFEFF) c = c.slice(1);
  const lines = c.split(/\r?\n/).filter(l => l.length);
  if (!lines.length) return [];
  const header = lines[0].split('\t');
  return lines.slice(1).map(line => { const cols = line.split('\t'); const o = {}; header.forEach((h, i) => o[h] = cols[i]); return o; });
}
const num = v => (v === '' || v === 'NULL' || v === undefined) ? null : +v;

// ---- mapping sheet classifier (categoryEn level) + new-DB category chains, same as build_sales.js
const mappingPath = fs.existsSync(path.join(__dirname, 'product_mapping.json')) ? path.join(__dirname, 'product_mapping.json') : path.join(__dirname, '..', 'src', 'product_mapping.json');
const MAP = {};
for (const [k, v] of Object.entries(JSON.parse(fs.readFileSync(mappingPath, 'utf8')))) MAP[k.trim()] = v;
function lookup(raw) {
  const name = String(raw || '').trim();
  if (name === '' || name === 'none') return null;
  if (MAP[name]) return MAP[name];
  for (const part of name.split(',').map(s => s.trim()).filter(Boolean).reverse()) if (MAP[part]) return MAP[part];
  return null;
}
const cats = {};
for (const r of parseTsv('new_categories.tsv')) cats[r.id] = { parent: r.parent_id, name: (r.name || '').trim() };
function depth(id) { let d = 0, c = cats[id]; while (c && c.parent && cats[c.parent]) { d++; c = cats[c.parent]; } return d; }
const productCats = {};
for (const r of parseTsv('new_product_categories.tsv')) (productCats[r.product_id] ||= []).push(r.category_id);
function rawCategory(pid) {
  const ids = (productCats[pid] || []).slice().sort((a, b) => depth(a) - depth(b));
  return ids.map(id => cats[id] && cats[id].name).filter(n => n && n !== 'none').join(',');
}
const goodsType = pid => { const m = lookup(rawCategory(pid)); const s = m && String(m.categoryEn || '').trim(); return (s && s.toLowerCase() !== 'none') ? s : 'Uncategorized'; };

// ---- series
const pendingRows = parseTsv('logi_pending.tsv');
const pending = { dates: pendingRows.map(r => r.d), upTo1: pendingRows.map(r => num(r.upTo1)), oneTo5: pendingRows.map(r => num(r.oneTo5)), over5: pendingRows.map(r => num(r.over5)) };
const deliveryRows = parseTsv('logi_delivery.tsv');
const delivery = {
  dates: deliveryRows.map(r => r.d), upTo1: deliveryRows.map(r => num(r.upTo1)), oneTo5: deliveryRows.map(r => num(r.oneTo5)), over5: deliveryRows.map(r => num(r.over5)),
  onHold: deliveryRows.map(() => null), delivered: deliveryRows.map(r => num(r.delivered)), avgDeliveryTime: deliveryRows.map(r => num(r.avgDays)),
};

// ---- Orders by City / Goods Type, by day (same population + entered/delivered rules as the Delivery Status table)
const DASH = String.fromCharCode(8212);
const cityOrder = ['Tbilisi', 'Other Cities', 'Without City'];
const dayEnd = d => d + ' 23:59:59.999';
const orders = parseTsv('logi_orders.tsv').map(r => ({ entered: r.entered, delivered: (r.delivered_at === '' || r.delivered_at === 'NULL') ? null : r.delivered_at, city: r.city_grp, goods: goodsType(r.top_product_id) }));
const seriesDates = delivery.dates;
function seriesFor(keyOf, labels, title, headLabel, sortByToday) {
  const groups = new Map();
  for (const l of labels || []) groups.set(l, { nd: seriesDates.map(() => 0), all: seriesDates.map(() => 0) });
  for (const o of orders) {
    const k = keyOf(o);
    if (!groups.has(k)) groups.set(k, { nd: seriesDates.map(() => 0), all: seriesDates.map(() => 0) });
    const g = groups.get(k);
    seriesDates.forEach((d, i) => {
      if (o.entered > dayEnd(d)) return;
      g.all[i]++;
      if (o.delivered === null || o.delivered > dayEnd(d)) g.nd[i]++;
    });
  }
  // summary: last day's not-delivered count + share, and orders that entered the module in the last day's calendar month + share
  const lastDay = seriesDates.at(-1), month = lastDay.slice(0, 7);
  for (const o of orders) { if (o.entered.slice(0, 7) === month) groups.get(keyOf(o)).month = (groups.get(keyOf(o)).month || 0) + 1; }
  let rows = [...groups.entries()].map(([label, g]) => ({ label, nd: g.nd, all: g.all, month: g.month || 0 }));
  if (sortByToday) rows.sort((a, b) => (a.label === 'Uncategorized') - (b.label === 'Uncategorized') || b.all.at(-1) - a.all.at(-1));
  const sum = key => seriesDates.map((_, i) => rows.reduce((t, r) => t + r[key][i], 0));
  const ndTot = rows.reduce((t, r) => t + r.nd.at(-1), 0), monthTot = rows.reduce((t, r) => t + r.month, 0);
  return { title, headLabel, dates: seriesDates,
    daily: [
      { label: 'Not Delivered Orders ' + DASH + ' by day', rows: rows.map(r => ({ label: r.label, vals: r.nd })), total: sum('nd') },
      { label: 'ALL Orders in the logistics module ' + DASH + ' by day', rows: rows.map(r => ({ label: r.label, vals: r.all })), total: sum('all') },
    ],
    summary: { lastDay, month,
      rows: rows.map(r => ({ label: r.label, nd: r.nd.at(-1), ndShare: ndTot ? r.nd.at(-1) / ndTot : 0, month: r.month, monthShare: monthTot ? r.month / monthTot : 0 })),
      total: { label: 'Total', nd: ndTot, ndShare: ndTot ? 1 : 0, month: monthTot, monthShare: monthTot ? 1 : 0 } } };
}
const byCity = seriesFor(o => o.city, cityOrder, 'Orders by City', 'City', false);
const byGoods = seriesFor(o => o.goods, null, 'Orders by Goods Type', 'Goods Type', true);

const STATUS_LABEL = { 20: 'Started', 25: 'Procuring', 30: 'Ready at vendor', 35: 'Collected', 40: 'To warehouse', 45: 'Warehouse', 48: 'Partially ready', 50: 'Ready to ship', 60: 'Out for delivery', 80: 'Delivered', 81: 'Picked up' };
// CRM status-by-day tables (labels = the names the CRM's Logistics page uses); status of an entity on day D = last history event up to end of D
const STATUS_SECTIONS = {
  orders: { entity: '4', title: 'Orders by logistics status', codes: [[20, 'Started'], [25, 'Procuring'], [30, 'Ready at vendor'], [35, 'Collecting'], [40, 'Collected'], [45, 'At warehouse'], [48, 'Partially ready (mixed lines)'], [50, 'Ready to ship'], [60, 'Out for delivery'], [80, 'Delivered'], [81, 'Picked up']] },
  lines: { entity: '1', title: 'Order lines by fulfillment status', codes: [[20, 'Awaiting procurement'], [25, 'Ordered from vendor'], [30, 'Ready at vendor'], [35, 'Collection scheduled'], [40, 'Collected'], [45, 'At warehouse'], [50, 'Ready for dispatch'], [60, 'Out for delivery'], [80, 'Delivered'], [81, 'Picked up']] },
  collections: { entity: '2', title: 'Vendor collections by status', codes: [[35, 'Scheduled'], [40, 'Collected (on the way)'], [45, 'Received at warehouse']] },
};
const statusRaw = parseTsv('logi_status.tsv');
const statusDates = [...new Set(statusRaw.map(r => r.d))].sort();
const statusByDay = { dates: statusDates };
for (const [key, sec] of Object.entries(STATUS_SECTIONS)) {
  const rows = statusRaw.filter(r => r.entity_type === sec.entity);
  const extra = [...new Set(rows.map(r => +r.status))].filter(c => !sec.codes.some(([code]) => code === c)).sort((a, b) => a - b).map(c => [c, 'Status ' + c]);
  const out = [];
  for (const [code, label] of [...sec.codes, ...extra]) {
    const vals = statusDates.map(d => { const r = rows.find(x => x.d === d && +x.status === code); return r ? +r.n : 0; });
    if (vals.some(v => v > 0)) out.push({ code, label, vals });
  }
  statusByDay[key] = { title: sec.title, rows: out, total: statusDates.map((_, i) => out.reduce((t, r) => t + r.vals[i], 0)) };
}
// memo row for the orders table: module orders not yet activated (status 11) at the end of each day
{ const m = {}; for (const r of parseTsv('logi_not_activated.tsv')) m[r.d] = +r.n; statusByDay.notActivated = statusDates.map(d => m[d] || 0); }
// customer = '' here (2026-11-16, user: "კი, გააკეთე"): this page is committed and copied to the PUBLIC GitHub Pages, so the
// open cases carry no customer names; the private Artifact copy gets them from var LOGI_OPEN_PII (build_funnel.js, from the
// same logi_open.tsv) and the password-protected live page from NewDbReport::logistics(), which fills them from the database.
const openCases = parseTsv('logi_open.tsv').map(r => ({
  customer: '', waitingFrom: r.waiting_from,
  status: (r.logistics_status === '' || r.logistics_status === 'NULL') ? 'Not started' : (STATUS_LABEL[r.logistics_status] || ('Status ' + r.logistics_status)),
  city: r.city || '–', orderNum: +r.order_id,
}));

// Logistics Time Management (filled below): the per-order timeline is the tab's only report — the summary tables
// (time-in-status stats, total transit time) were removed at the user's request 2026-10-02.
const timeManagement = {};

// Per-order timeline (user, 2026-10-02): every order that entered the module from 2026-09-01 (Tbilisi; first asked from Oct 1, moved to Sep 1 the same day), seconds spent
// in each order-level status (a status visited twice = both stays summed), the stay it is in right now measured up
// to the snapshot moment (marked open), plus Signed -> logistics start. Times shown in Tbilisi time (UTC+4; the DB
// stores UTC). 80/81 = delivered/picked up and 99 = cancelled end the timeline; 90 only ever follows 80.
// Labels for 22/47/70/86 are inferred from where orders go next / the reasons written on them, not from the CRM's
// own wording (none is stored) — marked "?" until confirmed.
const TIME_COLS = [[20, 'Started', 'until ordered from vendor'], [22, 'Status 22 (out of stock?)', 'vendor problem'], [25, 'Ordered from vendor', 'until vendor confirms'],
  [30, 'Ready at vendor', 'until collection is booked'], [35, 'Collection scheduled', 'until collected'], [86, 'Status 86 (collection failed?)', ''],
  [47, 'Status 47 (partly at warehouse?)', ''], [40, 'Collected', 'until at warehouse'], [45, 'At warehouse', 'until ready to ship'],
  [48, 'Partially ready', 'lines at mixed stages'], [50, 'Ready to ship', 'until out for delivery'], [60, 'Out for delivery', 'until delivered'],
  [70, 'Status 70 (handed over?)', 'until delivered']];
const TIME_END = { 80: 'Delivered', 81: 'Picked up', 90: 'Returned', 99: 'Cancelled' };
const utcMs = s => (!s || s === 'NULL') ? null : Date.parse(s.replace(' ', 'T') + 'Z');
const tbs = ms => { const d = new Date(ms + 4 * 3600e3).toISOString(); return d.slice(8, 10) + '.' + d.slice(5, 7) + ' ' + d.slice(11, 16); };
{
  const meta = parseTsv('logi_time_orders.tsv');
  const evs = parseTsv('logi_time_events.tsv');
  const nowMs = meta.length ? utcMs(meta[0].now_at) : Date.now();
  const byOrder = {};
  for (const e of evs) (byOrder[e.order_id] ||= []).push(e);
  const seen = new Set();
  const orders = meta.map(m => {
    const list = byOrder[m.order_id] || [];
    const stays = {};
    let endMs = null, endCode = null;
    for (const e of list) {
      const code = +e.to_status, at = utcMs(e.at), nx = utcMs(e.next_at);
      if (TIME_END[code]) { if (endMs === null && code !== 90) { endMs = at; endCode = code; } continue; }
      if (endMs !== null) continue;   // events after delivery/cancel don't extend the journey
      seen.add(code);
      const s = (stays[code] ||= { sec: 0, open: false, visits: [] });
      const to = nx === null ? nowMs : nx;
      s.sec += Math.max(0, (to - at) / 1000); if (nx === null) s.open = true;
      s.visits.push(tbs(at) + ' → ' + (nx === null ? 'now' : tbs(nx)));
    }
    const logiMs = utcMs(m.logi_at), signedMs = utcMs(m.signed_at);
    const startMs = signedMs !== null && signedMs < logiMs ? signedMs : logiMs;
    const pre = signedMs !== null && signedMs < logiMs ? (logiMs - signedMs) / 1000 : 0;
    const cur = +m.cur;
    const vend = (m.vendors || '').split('||').map(v => v.trim()).filter(Boolean);
    return { k: logiMs, id: +m.order_id, signed: signedMs === null ? null : tbs(signedMs), entered: tbs(logiMs),
      month: new Date(logiMs + 4 * 3600e3).toISOString().slice(0, 7), city: m.city || '–', vendors: vend.length ? vend.join(', ') : '–', vendorList: vend,
      items: m.items || '–', multi: m.mv === '1', cur, curLabel: TIME_END[cur] || (TIME_COLS.find(c => c[0] === cur) || [0, 'Status ' + cur])[1],
      pre, stays: Object.fromEntries(Object.entries(stays).map(([k, v]) => [k, { sec: Math.round(v.sec), open: v.open, visits: v.visits }])),
      end: endMs === null ? null : { code: endCode, at: tbs(endMs) },
      totalSec: Math.round(((endMs === null ? nowMs : endMs) - startMs) / 1000), totalOpen: endMs === null };
  }).sort((a, b) => b.k - a.k);
  orders.forEach(o => delete o.k);
  const cols = TIME_COLS.filter(c => [20, 25, 30, 35, 40, 45, 50, 60].includes(c[0]) || seen.has(c[0]));
  for (const c of seen) if (!cols.some(x => x[0] === c)) cols.push([c, 'Status ' + c, '']);
  timeManagement.orders = { from: '2026-09-01', asOf: tbs(nowMs), cols, rows: orders };
}

// Logistics Monthly (user, 2026-11-13): sales amount and number of orders per month, the CRM's shipments definition —
// order lines whose logistics started in the month (crm_line_fulfillment.created_at, UTC like the CRM's own export) and
// reached ready-to-ship / delivered / returned (50/80/90), at order_items.base_price x qty (the export's sale price,
// reproduced to the tetri for Sept 2026). Orders = distinct orders with such a line in the month; the Total counts each
// order once. Through yesterday. Kept identical to NewDbReport::logisticsMonthly() (PHP twin).
// Whole 2026 (user, 2026-11-13: "მთელ 2026 წლის თვეების მიხედვით"): the module only exists from September, so Jan-Aug are
// SOLD orders by sale month instead (basis 'sales') — exactly Sales Monthly's Jan-Aug: the frozen old-DB
// old_sales_cases.tsv up to the cutover (orders = distinct cases, keyed by their new-DB order id) plus the new DB's sold
// orders of the cutover day (logi_monthly_pre.tsv); September on is basis 'logistics'. Both at the sale price (no
// installment markup: 0% before September, and base_price in the module).
const LOGI_MONTHLY_FROM = '2026-01', LOGI_MODULE_MONTH = '2026-09';
const monthly = (() => {
  if (!fs.existsSync(path.join(__dirname, 'logi_monthly.tsv'))) return null;
  const meta = fs.existsSync(path.join(__dirname, 'logi_monthly_meta.tsv')) ? parseTsv('logi_monthly_meta.tsv') : [];
  const src = [];
  if (fs.existsSync(path.join(__dirname, 'old_sales_cases.tsv')))
    for (const r of parseTsv('old_sales_cases.tsv')) src.push({ m: r.period, id: (+r.new_case_id ? String(+r.new_case_id) : 'old' + r.case_id), tetri: Math.round(+r.sales * 100) });
  if (fs.existsSync(path.join(__dirname, 'logi_monthly_pre.tsv')))
    { // 11 orders of 2026-08-30/31 are in BOTH the old extract and the new DB's cutover day (same order, same amount — Sales
      // Monthly counts them twice in August): the old row wins, so each order is counted once
      const oldIds = new Set(src.map(r => r.id));
      for (const r of parseTsv('logi_monthly_pre.tsv')) if (!oldIds.has(String(+r.order_id))) src.push({ m: r.m, id: String(+r.order_id), tetri: +r.tetri });
    }
  const pre = src.filter(r => r.m >= LOGI_MONTHLY_FROM && r.m < LOGI_MODULE_MONTH);
  const post = parseTsv('logi_monthly.tsv').filter(r => r.m >= LOGI_MODULE_MONTH).map(r => ({ m: r.m, id: String(+r.order_id), tetri: +r.tetri }));
  const by = new Map(), all = new Set();
  let totalTetri = 0;
  for (const r of [...pre, ...post]) {
    const a = by.get(r.m) || { m: r.m, orders: new Set(), tetri: 0 };
    a.orders.add(r.id); a.tetri += r.tetri; by.set(r.m, a);
    all.add(r.id); totalTetri += r.tetri;
  }
  const months = [...by.values()].sort((a, b) => (a.m < b.m ? -1 : 1))
    .map(a => ({ m: a.m, orders: a.orders.size, sales: a.tetri / 100, basis: a.m < LOGI_MODULE_MONTH ? 'sales' : 'logistics' }));
  return { through: (meta[0] && meta[0].through) || null, moduleMonth: LOGI_MODULE_MONTH, months, total: { orders: all.size, sales: totalTetri / 100 } };
})();
// Logistics > Purchases (2026-11-18): purchases by model (product) and purchase month, most purchased first (logi_purchases.tsv, see
// pull_new.sh, one row per order line). One part per product x vendor, summed in the page (the vendor filter picks parts). Per month: q = units ordered from
// vendors; cq = units whose purchase price is known; c = purchase price x qty (GEL); s = sale price (base_price) x qty over all units;
// sc = the same over the cq units only (margin = sc - c, so unpriced units never count as pure margin). Products sorted by total units,
// then purchase amount, then id; parts by units, then vendor name. Identical to logisticsPurchases() (PHP).
const linePrices = require('./line_prices.js');
const purchases = (() => {
  if (!fs.existsSync(path.join(__dirname, 'logi_purchases.tsv'))) return null;
  const rows = parseTsv('logi_purchases.tsv');
  const meta = fs.existsSync(path.join(__dirname, 'logi_monthly_meta.tsv')) ? parseTsv('logi_monthly_meta.tsv') : [];
  const through = (meta[0] && meta[0].through) || null;
  const months = [];
  const last = through ? through.slice(0, 7) : rows.reduce((a, r) => (r.m > a ? r.m : a), '2026-09');
  for (let m = '2026-09'; m <= last; ) { months.push(m); let [y, mo] = m.split('-').map(Number); mo++; if (mo > 12) { mo = 1; y++; } m = y + '-' + String(mo).padStart(2, '0'); }
  const mI = Object.fromEntries(months.map((m, i) => [m, i]));
  const z = () => months.map(() => 0);
  const str = v => (v && v !== 'NULL' ? String(v) : '').trim();
  const by = new Map(), vq = new Map();
  const tq = z(), tt = z();
  let noCost = 0;
  for (const r of rows) {
    const i = mI[r.m]; if (i === undefined) continue;
    let p = by.get(r.product_id);
    if (!p) by.set(r.product_id, p = { id: +r.product_id, name: str(r.name), brand: str(r.brand), parts: new Map() });
    const vn = str(r.vendor) || '(no vendor)';
    let pt = p.parts.get(vn);
    if (!pt) p.parts.set(vn, pt = { v: vn, q: z(), cq: z(), c: z(), s: z(), sc: z() });
    const cost = linePrices.settle(r).cost;   // the line's fixed purchase price (line_prices.js), as in Sales Analyze
    const q = +r.qty, cq = cost ? q : 0, c = Math.round(cost * q * 100), s = Math.round(+r.sale_tetri), sc = cost ? s : 0;
    pt.q[i] += q; pt.cq[i] += cq; pt.c[i] += c; pt.s[i] += s; pt.sc[i] += sc;
    tq[i] += q; tt[i] += c; noCost += q - cq; vq.set(vn, (vq.get(vn) || 0) + q);
  }
  const sum = a => a.reduce((x, y) => x + y, 0), gel = a => a.map(t => t / 100);
  const out = [...by.values()].map(p => {
    const parts = [...p.parts.values()].sort((a, b) => sum(b.q) - sum(a.q) || (a.v < b.v ? -1 : a.v > b.v ? 1 : 0));
    return { id: p.id, name: p.name, brand: p.brand, tq: sum(parts.map(x => sum(x.q))), ta: sum(parts.map(x => sum(x.c))) / 100,
      parts: parts.map(x => ({ v: x.v, q: x.q, cq: x.cq, c: gel(x.c), s: gel(x.s), sc: gel(x.sc) })) };
  });
  out.sort((a, b) => b.tq - a.tq || b.ta - a.ta || a.id - b.id);
  linePrices.save();
  const vendors = [...vq.entries()].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)).map(e => e[0]);
  return { through, months, vendors, rows: out, total: { qty: tq, amt: gel(tt) }, noCost };
})();
const payload = { pending, delivery, byCity, byGoods, openCases, statusByDay, timeManagement, monthly, purchases, cutover: CUTOVER, generatedAt: new Date().toISOString().slice(0, 16).replace('T', ' ') + ' UTC' };
fs.writeFileSync(path.join(__dirname, 'logistics_data.json'), JSON.stringify(payload));
console.log('pending days:', pending.dates.length, '| delivery days:', delivery.dates.length, '| last pending:', pending.upTo1.at(-1), pending.oneTo5.at(-1), pending.over5.at(-1), '| city ND/all today:', byCity.daily[0].total.at(-1), byCity.daily[1].total.at(-1), '| goods rows:', byGoods.daily[0].rows.length, '| open cases:', openCases.length, '| status days:', statusDates.length, 'orders/lines/collections rows:', statusByDay.orders.rows.length, statusByDay.lines.rows.length, statusByDay.collections.rows.length);

// ---------------- inject into the HTML ----------------
const htmlPath = process.env.DASH_HTML ? path.resolve(process.env.DASH_HTML) : path.join(__dirname, 'deals_amount_migration.html');
let html = fs.readFileSync(htmlPath, 'utf8');
const __hadCRLF = html.includes('\r\n'); if (__hadCRLF) html = html.replace(/\r\n/g, '\n'); // tolerate a git-checked-out CRLF file (Windows); every marker below assumes plain LF
const must = (n, what) => { if (!html.includes(n)) throw new Error('anchor not found: ' + what); };

const CSS_MARK = '/* --- logistics daily (ported) --- */';
const CSS_END = '/* --- /logistics daily --- */';
// Volta brand colours (logo): lime #c2ff00 on navy #1a1a34. Every rule sets background AND colour together — the
// dashboard renders in light and dark themes, and these tables use a fixed palette rather than the theme tokens.
const css = `
${CSS_MARK}
table.logi-table { border-collapse: collapse; font-size: 11.5px; table-layout: auto; }
table.logi-table td { padding: 5px 8px; border: 1px solid #d4d4de; text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; color: #1a1a34; background: #fff; }
table.logi-table td:first-child { text-align: left; font-variant-numeric: normal; position: sticky; left: 0; z-index: 2; box-shadow: 1px 0 0 #d4d4de; }
table.logi-table tr.logi-title td { background: #1a1a34; color: #c2ff00; font-weight: 700; text-align: left; border-color: #1a1a34; }
table.logi-table tr.logi-title td:first-child { z-index: 3; }
table.logi-table tr.logi-head td { background: #2b2b4f; color: #fff; font-weight: 700; border-color: #2b2b4f; }
table.logi-table tr.logi-total td { background: #c2ff00; color: #1a1a34; font-weight: 700; }
table.logi-table tr.logi-light td { background: #f5ffd6; color: #1a1a34; }
table.logi-table tr.logi-white td { background: #fff; color: #1a1a34; }
table.logi-table tr.logi-plain td { background: #fff; color: #1a1a34; font-style: italic; }
table.logi-table tr.logi-today td:first-child { font-style: italic; }
table.logi-table tr.logi-sub td { background: #e9e9f1; color: #1a1a34; font-weight: 700; text-align: left; }
table.logi-table td.logi-extra-first { border-left: 3px solid #1a1a34; }
table.logi-table td.logi-extra { font-style: italic; }
table.logi-time-orders tr.logi-head td { white-space: normal; vertical-align: bottom; min-width: 74px; line-height: 1.25; }
table.logi-time-orders tr.logi-head td small { display: block; font-weight: 400; color: #c9c9dd; font-size: 10px; }
table.logi-time-orders td.lt-txt { text-align: left; max-width: 220px; overflow: hidden; text-overflow: ellipsis; }
table.logi-table.logi-time-orders tr td.lt-run, .logi-run-key { background: #fff1b8; color: #1a1a34; font-weight: 700; }
table.logi-table.logi-time-orders tr td.lt-end { background: #e9e9f1; color: #1a1a34; }
.logi-run-key { padding: 0 4px; border-radius: 3px; }
.lt-filters { display: flex; flex-wrap: wrap; align-items: flex-end; gap: 10px 14px; margin: 4px 0 12px; }
.lt-filters label { display: flex; flex-direction: column; gap: 4px; font-size: 11.5px; font-weight: 600; color: var(--text-secondary); }
.lt-filters select, .lt-filters input { font: inherit; font-size: 12.5px; font-weight: 400; padding: 6px 8px; border: 1px solid var(--border); border-radius: 6px; background: var(--surface-1); color: var(--text-primary); min-width: 150px; max-width: 240px; }
.lt-filters button { font: inherit; font-size: 12.5px; font-weight: 600; padding: 6px 14px; border: 1px solid #1a1a34; border-radius: 6px; background: #1a1a34; color: #c2ff00; cursor: pointer; }
.lt-switches { display: flex; flex-wrap: wrap; gap: 10px; margin: 0 0 10px; }
.lt-filter-count { font-size: 12px; color: var(--text-secondary); padding-bottom: 7px; }
.logi-group { border: 2px solid #1a1a34; border-radius: 12px; padding: 10px; display: flex; flex-direction: column; gap: 12px; background: var(--surface-1); margin: 6px 0 14px; }
.logi-group-title { background: #1a1a34; color: #c2ff00; font-weight: 700; font-size: 13px; padding: 7px 12px; border-radius: 8px; }
.logi-group .report-card, .logi-group .table-card { margin: 0; }
.logi-mini-row { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; }
@media (max-width: 760px) { .logi-mini-row { grid-template-columns: 1fr; } }
table.logi-mini { border-collapse: collapse; font-size: 12px; width: 100%; }
table.logi-mini td { padding: 7px 10px; border: none; border-bottom: 1px solid #e3e3ea; text-align: right; font-variant-numeric: tabular-nums; }
table.logi-mini td:first-child { text-align: left; font-variant-numeric: normal; }
table.logi-mini col.logi-mini-name { width: 46%; }
table.logi-mini tr.logi-mini-title td { background: #1a1a34; color: #c2ff00; font-weight: 700; text-align: left; }
table.logi-mini tr.logi-mini-head td { background: #2b2b4f; color: #fff; font-weight: 700; }
table.logi-mini tr.logi-mini-data td { color: #3a3a55; background: #fff; }
table.logi-mini tr.logi-mini-data td:first-child { color: #1a1a34; }
table.logi-mini tr.logi-mini-data.logi-mini-alt td { background: #f5ffd6; }
table.logi-mini tr.logi-mini-total td { color: #1a1a34; font-weight: 700; background: #c2ff00; border-bottom: none; }
table.logi-mini tr.logi-mini-total td:first-child { color: #1a1a34; }
.logi-open-title { color: var(--text-primary); font-weight: 700; font-size: 13px; margin: 4px 0 -6px; }
table.logi-open { border-collapse: collapse; font-size: 12px; width: 100%; }
table.logi-open td { padding: 7px 10px; border-bottom: 1px solid #e3e3ea; text-align: left; color: #1a1a34; background: #fff; }
table.logi-open tr:nth-child(odd) td { background: #f5ffd6; color: #1a1a34; }
table.logi-open tr.logi-open-head td { background: #1a1a34; color: #c2ff00; font-weight: 700; }
.table-card { background: var(--surface-1); border: 1px solid var(--border); border-radius: 12px; overflow: hidden; }
${CSS_END}`;
{
  // idempotent: replace a previously injected CSS block (old builds ended it at the .table-card rule, new ones carry CSS_END)
  const NL = String.fromCharCode(10);
  const cs = html.indexOf(NL + CSS_MARK);
  if (cs >= 0) {
    let ce = html.indexOf(NL + CSS_END, cs);
    if (ce >= 0) ce += (NL + CSS_END).length;
    else { const tc = html.indexOf('.table-card {', cs); if (tc < 0) throw new Error('logistics css end not found'); ce = html.indexOf(NL, tc); }
    html = html.slice(0, cs) + html.slice(ce);
  }
  must('.report-scroll-top > div { height: 1px; }', 'css end');
  html = html.replace('.report-scroll-top > div { height: 1px; }', '.report-scroll-top > div { height: 1px; }' + css);
}

if (!html.includes('data-page="logistics"')) {
  const navAnchor = `        <button class="soon">Income/Delinq: Category, Subcategory, Brand, Product (soon)</button>
      </div>
    </div>`;
  must(navAnchor, 'nav anchor');
  html = html.replace(navAnchor, navAnchor + `
    <div class="nav-group">
      <div class="nav-group-title">Logistics</div>
      <div class="nav-group-items">
        <button data-page="logistics">Logistics Daily</button>
      </div>
    </div>`);
}
if (!html.includes('data-page="logisticstime"')) {
  const navAnchor2 = '        <button data-page="logistics">Logistics Daily</button>\n      </div>';
  must(navAnchor2, 'logistics time nav anchor');
  html = html.replace(navAnchor2, '        <button data-page="logistics">Logistics Daily</button>\n        <button data-page="logisticstime">Logistics Time Management</button>\n      </div>');
}

if (!html.includes('data-page="logisticspurchases"') && html.includes('        <button data-page="logisticsmonthly">Logistics Monthly</button>\n')) {
  html = html.replace('        <button data-page="logisticsmonthly">Logistics Monthly</button>\n', '        <button data-page="logisticsmonthly">Logistics Monthly</button>\n        <button data-page="logisticspurchases">Purchases</button>\n');
}
if (!html.includes('data-page="logisticsmonthly"') && html.includes('        <button data-page="logisticstime">Logistics Time Management</button>\n')) {
  html = html.replace('        <button data-page="logisticstime">Logistics Time Management</button>\n', '        <button data-page="logisticstime">Logistics Time Management</button>\n        <button data-page="logisticsmonthly">Logistics Monthly</button>\n');
}
// idempotent: a previously injected page block / JS block is removed first, so re-running the build refreshes the
// markup and render code too (not only the LOGI_JSON data line)
const JS_MARK = '/* ---------- Logistics Daily (ported from Volta_Analytics) ---------- */';
// own explicit end marker (like every other group's JS_MARK/JS_END pair) — this used to be found by
// matching the literal text '})();', back when the render function was an immediately-invoked function
// expression; since it became `window.__registerPage([...], function () {...});` (staggered tab
// loading, 2026-09-10) it no longer ends that way, and the generic '})();' pattern started matching
// the next unrelated IIFE in the file instead (the theme toggle's), silently deleting everything
// between them on every rebuild. An explicit marker can't drift out of sync with the render code again.
const JS_MARK_END = '/* ---------- /Logistics Daily (ported from Volta_Analytics) ---------- */';
// Logistics Time Management sub-tab — same idempotent removal, own marker pair
const JS_MARK2 = '/* ---------- Logistics Time Management ---------- */';
const JS_MARK2_END = '/* ---------- /Logistics Time Management ---------- */';
// Logistics Monthly sub-tab (2026-11-13) — same idempotent removal, own marker pair
const JS_MARK3 = '/* ---------- Logistics Monthly ---------- */';
const JS_MARK3_END = '/* ---------- /Logistics Monthly ---------- */';
// Purchases sub-tab (2026-11-18) — same idempotent removal, own marker pair
const JS_MARK4 = '/* ---------- Logistics Purchases ---------- */';
const JS_MARK4_END = '/* ---------- /Logistics Purchases ---------- */';
{
  const NL = String.fromCharCode(10);
  const PAGE_START = NL + '<div class="page" data-page="logistics" id="page-logistics">', PAGE_END = NL + '</div>' + NL + '</div>' + NL;
  const ps = html.indexOf(PAGE_START);
  if (ps >= 0) { const pe = html.indexOf(PAGE_END, ps); if (pe < 0) throw new Error('page-logistics end not found'); html = html.slice(0, ps) + html.slice(pe + PAGE_END.length); }
  const JS_END = NL + JS_MARK_END + NL;
  const js0 = html.indexOf(NL + JS_MARK);
  if (js0 >= 0) { const je = html.indexOf(JS_END, js0); if (je < 0) throw new Error('logistics JS end not found — deals_amount_migration.html needs the one-time JS_MARK_END insert (see 2026-09-10 notes)'); html = html.slice(0, js0) + html.slice(je + JS_END.length); }

  const PAGE_START2 = NL + '<div class="page" data-page="logisticstime" id="page-logisticstime">';
  const ps2 = html.indexOf(PAGE_START2);
  if (ps2 >= 0) { const pe2 = html.indexOf(PAGE_END, ps2); if (pe2 < 0) throw new Error('page-logisticstime end not found'); html = html.slice(0, ps2) + html.slice(pe2 + PAGE_END.length); }
  const JS_END2 = NL + JS_MARK2_END + NL;
  const js20 = html.indexOf(NL + JS_MARK2);
  if (js20 >= 0) { const je2 = html.indexOf(JS_END2, js20); if (je2 < 0) throw new Error('logistics time JS end not found'); html = html.slice(0, js20) + html.slice(je2 + JS_END2.length); }

  const PAGE_START3 = NL + '<div class="page" data-page="logisticsmonthly" id="page-logisticsmonthly">';
  const ps3 = html.indexOf(PAGE_START3);
  if (ps3 >= 0) { const pe3 = html.indexOf(PAGE_END, ps3); if (pe3 < 0) throw new Error('page-logisticsmonthly end not found'); html = html.slice(0, ps3) + html.slice(pe3 + PAGE_END.length); }
  const JS_END3 = NL + JS_MARK3_END + NL;
  const js30 = html.indexOf(NL + JS_MARK3);
  if (js30 >= 0) { const je3 = html.indexOf(JS_END3, js30); if (je3 < 0) throw new Error('logistics monthly JS end not found'); html = html.slice(0, js30) + html.slice(je3 + JS_END3.length); }

  const PAGE_START4 = NL + '<div class="page" data-page="logisticspurchases" id="page-logisticspurchases">';
  const ps4 = html.indexOf(PAGE_START4);
  if (ps4 >= 0) { const pe4 = html.indexOf(PAGE_END, ps4); if (pe4 < 0) throw new Error('page-logisticspurchases end not found'); html = html.slice(0, ps4) + html.slice(pe4 + PAGE_END.length); }
  const JS_END4 = NL + JS_MARK4_END + NL;
  const js40 = html.indexOf(NL + JS_MARK4);
  if (js40 >= 0) { const je4 = html.indexOf(JS_END4, js40); if (je4 < 0) throw new Error('logistics purchases JS end not found'); html = html.slice(0, js40) + html.slice(je4 + JS_END4.length); }
}
if (!html.includes('id="page-logistics"')) {
  const page = `
<div class="page" data-page="logistics" id="page-logistics">
<div class="wrap">
  <p class="section-title">Logistics Daily &mdash; PO &amp; Order Fulfillment</p>
  <div class="banner" id="logiBanner"></div>

  <div class="report-card">
    <div class="report-scroll-top" id="logisticsSalesScrollTop"><div></div></div>
    <div class="report-scroll" id="logisticsSalesScrollBody">
      <table class="logi-table" id="logisticsSalesTable"><tbody></tbody></table>
    </div>
  </div>
  <p class="note">Sales &ndash; Pending Status = loan applications submitted from 1 September 2026 on that are still in the "Pending" status (<code>crm_order_status = 4</code>) at the end of each day, by how long they have been open (days since submission). The CRM's own Pending figure is ~360 higher because it also counts applications from December 2025 &ndash; August 2026 migrated from the old CRM that were never closed; those are left out here on purpose. Reconstructed exactly from the CRM's status-change log, so every day since the cutover is real history, not a snapshot; the last column is today as of the last refresh.</p>

  <div class="report-card">
    <div class="report-scroll-top" id="logisticsScrollTop"><div></div></div>
    <div class="report-scroll" id="logisticsScrollBody">
      <table class="logi-table" id="logisticsTable"><tbody></tbody></table>
    </div>
  </div>
  <p class="note">Not Delivered = active orders in the CRM logistics module with no delivered / picked-up event yet at the end of that day (an order enters the series on its sale date, or on the day the module picked it up if that was later); age buckets (&le;1 day / 1&ndash;5 days / &gt;5 days) are measured from the sale date. Delivered = orders whose first delivered or picked-up event (CRM logistics status 80/81) fell on that day; Average Delivery Time = average days from sale to that event. "On Hold" has no equivalent in the new CRM yet and stays blank. All rows are reconstructed from the CRM's shipment-status history.</p>

  <p class="logi-open-title">Open Cases &mdash; Still Waiting for Delivery (today)</p>
  <div class="table-card">
    <table class="logi-open" id="logisticsOpenCasesTable"><tbody></tbody></table>
  </div>
  <p class="note">The 10 oldest active orders (by sale date) with no delivered / picked-up event &mdash; the customers who have been waiting longest. Status = the CRM logistics stage of the order.</p>

  <p class="logi-open-title">CRM Logistics &mdash; Status by Day</p>
  <div class="report-card">
    <div class="report-scroll-top" id="logisticsStatusOrdersScrollTop"><div></div></div>
    <div class="report-scroll" id="logisticsStatusOrdersScrollBody">
      <table class="logi-table" id="logisticsStatusOrdersTable"><tbody></tbody></table>
    </div>
  </div>
  <div class="report-card">
    <div class="report-scroll-top" id="logisticsStatusLinesScrollTop"><div></div></div>
    <div class="report-scroll" id="logisticsStatusLinesScrollBody">
      <table class="logi-table" id="logisticsStatusLinesTable"><tbody></tbody></table>
    </div>
  </div>
  <div class="report-card">
    <div class="report-scroll-top" id="logisticsStatusCollScrollTop"><div></div></div>
    <div class="report-scroll" id="logisticsStatusCollScrollBody">
      <table class="logi-table" id="logisticsStatusCollTable"><tbody></tbody></table>
    </div>
  </div>
  <p class="note">The same stages the CRM's Logistics page shows ("Lines by status" and the order / collection stages), as they stood at the end of each day. Orders = one row per order in the logistics module (<code>crm_order_logistics</code>); Order lines = each product line's own fulfillment stage (<code>crm_line_fulfillment</code>, what the CRM's "Lines by status" counts); Vendor collections = pickup runs from vendors (<code>crm_vendor_collections</code>). "Partially ready" = an order whose lines are at different stages. Reconstructed from the CRM's shipment-status history. Same population as every table on this tab (orders in the logistics module in the CRM statuses Signed or Active), so the Orders total equals ALL Orders in the city / goods tables and Delivered + Picked up equals ALL Orders minus Not Delivered. "Signed, not yet Active" = the CRM's Signed status: the contract is signed and logistics has started, the deal moves to Active a few hours later (on average 4 hours, at most a few days); it is a memo line inside the Total, not an addition to it. Lines outnumber orders because an order with several products has one line per product.</p>

  <div class="logi-group">
    <div class="logi-group-title">Orders by City</div>
    <div class="report-card">
      <div class="report-scroll-top" id="logisticsCityNdScrollTop"><div></div></div>
      <div class="report-scroll" id="logisticsCityNdScrollBody"><table class="logi-table" id="logisticsCityNdTable"><tbody></tbody></table></div>
    </div>
    <div class="report-card">
      <div class="report-scroll-top" id="logisticsCityAllScrollTop"><div></div></div>
      <div class="report-scroll" id="logisticsCityAllScrollBody"><table class="logi-table" id="logisticsCityAllTable"><tbody></tbody></table></div>
    </div>
  </div>
  <div class="logi-group">
    <div class="logi-group-title">Orders by Goods Type</div>
    <div class="report-card">
      <div class="report-scroll-top" id="logisticsGoodsNdScrollTop"><div></div></div>
      <div class="report-scroll" id="logisticsGoodsNdScrollBody"><table class="logi-table" id="logisticsGoodsNdTable"><tbody></tbody></table></div>
    </div>
    <div class="report-card">
      <div class="report-scroll-top" id="logisticsGoodsAllScrollTop"><div></div></div>
      <div class="report-scroll" id="logisticsGoodsAllScrollBody"><table class="logi-table" id="logisticsGoodsAllTable"><tbody></tbody></table></div>
    </div>
  </div>
  <p class="note">City = the order's shipping address (Tbilisi / other cities / no city recorded). Goods Type = the product's top-level category from the mapping sheet (the old sheet's Soft / Medium / Heavy weight classes do not exist in the new catalog); each order is counted once, under the goods type of its highest-value product line. Not Delivered = orders in the module with no delivered / picked-up event yet at the end of that day; ALL Orders = every order that had entered the logistics module by the end of that day (delivered ones included). Same rules as the Delivery Status table, so the Not Delivered totals match it day by day. The last columns of each table carry the shares: each row's share of the total on the last day, and (in the ALL Orders table) the orders that entered the module during the last day's calendar month with their share.</p>
</div>
</div>
`;
  const anchor = `</div><!-- /page dailystats -->`;
  must(anchor, 'page anchor');
  // append after the last sales page so the nav order and DOM order agree
  const catBrandEnd = `<table class="rpt rpt-pivot sm-table" id="categoryBrandTable"><tbody></tbody></table>
    </div>
  </div>
</div>
</div>
`;
  must(catBrandEnd, 'categorybrand page end');
  html = html.replace(catBrandEnd, catBrandEnd + page);

  const page2 = `
<div class="page" data-page="logisticstime" id="page-logisticstime">
<div class="wrap">
  <p class="section-title">Procurement &amp; Logistics &mdash; Time in Each Status</p>
  <div class="banner" id="logiTimeOrdersBanner"></div>
  <div class="lt-filters" id="logiTimeFilters">
    <label>Month entered<select id="ltfMonth"></select></label>
    <label>Current status<select id="ltfStatus"></select></label>
    <label>City<select id="ltfCity"></select></label>
    <label>Vendor<select id="ltfVendor"></select></label>
    <label>Order # / product<input type="search" id="ltfSearch" placeholder="e.g. 60200 or Samsung"></label>
    <button type="button" id="ltfReset">Reset</button>
    <span class="lt-filter-count" id="ltfCount"></span>
  </div>

  <p class="section-title">Status Statistics &mdash; by Month, City and Vendor</p>
  <div class="lt-switches">
    <div class="page-nav" id="ltsGroup"><button type="button" data-v="month" class="active">By month</button><button type="button" data-v="city">By city</button><button type="button" data-v="vendor">By vendor</button></div>
    <div class="page-nav" id="ltsMeasure"><button type="button" data-v="avg" class="active">Average time</button><button type="button" data-v="median">Median time</button><button type="button" data-v="count">Orders by current status</button></div>
  </div>
  <div class="report-card">
    <div class="report-scroll-top" id="logiTimeStatsScrollTop"><div></div></div>
    <div class="report-scroll" id="logiTimeStatsScrollBody">
      <table class="logi-table logi-time-orders" id="logiTimeStatsTable"><tbody></tbody></table>
    </div>
  </div>
  <p class="note">Same orders as the table below, after the filters above. <b>Average / Median time</b>: how long orders stayed in each status (completed stays only, as in the Average row below; hover a cell for how many orders it is based on); Total = signed to delivered / picked up, delivered orders only. <b>Orders by current status</b>: where those orders stand right now (hover a cell for its share of the row). Month = the month the order entered logistics. By vendor: an order with items from several vendors is counted under each of them (its times are order-level, so it adds the same times to every vendor it has).</p>

  <p class="section-title">Order by Order</p>
  <div class="report-card">
    <div class="report-scroll-top" id="logiTimeOrdersScrollTop"><div></div></div>
    <div class="report-scroll" id="logiTimeOrdersScrollBody">
      <table class="logi-table logi-time-orders" id="logiTimeOrdersTable"><tbody></tbody></table>
    </div>
  </div>
  <p class="note">One row per order that entered the logistics module from September 1 (newest first; the module went live on September 2). Each status column = how long the order stayed in that status before moving to the next one, i.e. how long that step took: <b>Started</b> = until the order was sent to the vendor, <b>Ordered from vendor</b> = until the vendor confirmed it was ready, <b>Ready at vendor</b> = until a collection was booked, <b>Collection scheduled</b> = until it was picked up from the vendor, <b>Collected</b> = until it arrived at the warehouse, <b>At warehouse</b> = until it was ready to ship, <b>Ready to ship</b> = until it went out to the customer, <b>Out for delivery</b> = until the customer received it. <b>Signed &rarr; logistics start</b> = from the contract being signed (CRM status Signed) to the logistics module picking the order up. A status visited more than once is summed (hover a cell for every visit with its start and end). <span class="logi-run-key">Highlighted</span> cells are the status the order is in <b>right now</b>, counted up to the snapshot time and still growing. Total = signed (or logistics start) to delivered / picked up / cancelled, or to the snapshot time if still open. Times are calendar time (nights and weekends included), clock times are Tbilisi time. Average row = completed stays only. Statuses marked "?" have no name in the CRM's data; the label is our reading of where those orders go next. * after the order number = items from several vendors.</p>
</div>
</div>
`;
  const page3 = `
<div class="page" data-page="logisticsmonthly" id="page-logisticsmonthly">
<div class="wrap">
  <p class="section-title">Logistics Monthly &mdash; Sales Amount and Orders by Month</p>
  <div class="banner" id="logiMonthlyBanner"></div>
  <div class="report-card">
    <div class="report-scroll">
      <table class="logi-table" id="logiMonthlyTable"><tbody></tbody></table>
    </div>
  </div>
  <p class="note"><b>From September 2026</b> (the CRM logistics module went live on September 2): the CRM&rsquo;s own shipments definition &mdash; order lines whose logistics started in the month (<code>crm_line_fulfillment.created_at</code>) and that reached <b>ready to ship / delivered / returned</b> (line status 50 / 80 / 90), whatever the order&rsquo;s status is now; <b>sales amount</b> = the line&rsquo;s sale price (<code>order_items.base_price</code> &times; quantity); <b>orders</b> = orders with at least one such line in the month. <b>January &ndash; August 2026</b> there is no logistics data, so these months show the <b>orders sold</b> in the month (by sale date, installment and single payment) and their sale amount &mdash; the same source as Sales Analyze &gt; Sales Monthly (old database until August 30, VoltaStoreDB from August 31; 11 August orders that are in both databases are counted once here). Both at the sale price, without the installment markup. An order counted in two months (e.g. sold in August, shipped in September) is in both, the Total counts it once. Through yesterday.</p>
</div>
</div>
`;
  const page1EndAnchor = page.slice(page.lastIndexOf('<p class="note">City ='));
  must(page1EndAnchor, 'logistics daily page end (for logisticstime insertion)');
  const page4 = `
<div class="page" data-page="logisticspurchases" id="page-logisticspurchases">
<div class="wrap">
  <style>#logiPurchTable td.lp-gap{border-right:2px solid var(--border)} #logiPurchScrollBody{max-height:75vh;overflow:auto}</style>
  <p class="section-title">Purchases &mdash; by Model and Month</p>
  <div class="banner" id="logiPurchBanner"></div>
  <div class="lt-filters">
    <label>Model / brand / vendor<input type="search" id="lpSearch" placeholder="e.g. Samsung, MIDEA, ლამინატი"></label>
    <label>Vendor<select id="lpVendor"></select></label>
    <div class="page-nav" id="lpMode"><button type="button" data-v="qty" class="active">Units</button><button type="button" data-v="amt">Purchase amount (GEL)</button><button type="button" data-v="price">Unit prices &amp; margin</button></div>
    <div class="page-nav" id="lpSort"><button type="button" data-v="qty" class="active">Most purchased first</button><button type="button" data-v="amt">Highest amount first</button></div>
    <span class="lt-filter-count" id="lpCount"></span>
  </div>
  <div class="report-card">
    <div class="report-scroll-top" id="logiPurchScrollTop"><div></div></div>
    <div class="report-scroll" id="logiPurchScrollBody"><table class="logi-table" id="logiPurchTable"><tbody></tbody></table></div>
  </div>
  <div id="lpMore" style="text-align:center;margin:8px 0 16px"></div>
  <p class="note" id="logiPurchNote"></p>
</div>
</div>
`;
  html = html.replace(page1EndAnchor, page1EndAnchor + page2 + page3 + page4);
}

const dataLine = 'const LOGI_JSON = ' + JSON.stringify(payload) + ';';
if (/^const LOGI_JSON = .*;$/m.test(html)) html = html.replace(/^const LOGI_JSON = .*;$/m, dataLine);
else {
  must('const generatedAt = REPORT_JSON.generatedAt;', 'report consts');
  html = html.replace('const generatedAt = REPORT_JSON.generatedAt;', 'const generatedAt = REPORT_JSON.generatedAt;\n' + dataLine);
}

if (!html.includes(JS_MARK)) {
  const js = `
${JS_MARK}
window.__registerPage(['logistics'], function () {
  const L = LOGI_JSON;
  const dayLabelL = d => { const [, m, day] = d.split('-').map(Number); return MONTH_NAMES[m - 1] + ' ' + day; };
  document.getElementById('logiBanner').innerHTML = '<b>Source:</b> the new CRM\\'s logistics module (VoltaStoreDB: <code>crm_order_logistics</code>, <code>crm_shipment_status_history</code>, the status log). History from ' + L.cutover + ' on is reconstructed exactly from the logs; the old tables\\' (Google Sheet) earlier history stays on the old dashboard. The logistics module has been running since September 2; every order in the module with a CRM status of Signed or Active is counted &mdash; this is exactly the CRM\\'s own Logistics page population.';

  function renderPending() {
    const h = L.pending, n = h.dates.length;
    const cell = v => (v === null || v === undefined) ? '<td>&ndash;</td>' : '<td>' + fmt(v) + '</td>';
    const rowHtml = (cls, label, vals) => '<tr class="' + cls + '"><td>' + label + '</td>' + vals.map(cell).join('') + '</tr>';
    const total = h.dates.map((_, i) => (h.upTo1[i] || 0) + (h.oneTo5[i] || 0) + (h.over5[i] || 0));
    const heads = h.dates.map((d, i) => '<td>' + dayLabelL(d) + (i === n - 1 ? ' (today)' : '') + '</td>').join('');
    let html = '<tr class="logi-title"><td colspan="' + (n + 1) + '">SALES &mdash; Pending Status</td></tr>';
    html += '<tr class="logi-head"><td>Status</td>' + heads + '</tr>';
    html += rowHtml('logi-total', 'Sales &ndash; Pending Status (Pending loan applications)', total);
    html += rowHtml('logi-white', 'Up to 1 day', h.upTo1);
    html += rowHtml('logi-light', '1 to 5 days', h.oneTo5);
    html += rowHtml('logi-white', '&gt;5 days', h.over5);
    document.getElementById('logisticsSalesTable').querySelector('tbody').innerHTML = html;
  }
  function renderDelivery() {
    const h = L.delivery, n = h.dates.length;
    const cell = (v, isAvg) => (v === null || v === undefined) ? '<td>&ndash;</td>' : '<td>' + (isAvg ? Number(v).toFixed(1) : fmt(v)) + '</td>';
    const rowHtml = (cls, label, vals, isAvg) => '<tr class="' + cls + '"><td>' + label + '</td>' + vals.map(v => cell(v, isAvg)).join('') + '</tr>';
    const notDelivered = h.dates.map((_, i) => (h.upTo1[i] || 0) + (h.oneTo5[i] || 0) + (h.over5[i] || 0) + (h.onHold[i] || 0));
    const heads = h.dates.map((d, i) => '<td>' + dayLabelL(d) + (i === n - 1 ? ' (today)' : '') + '</td>').join('');
    let html = '<tr class="logi-title"><td colspan="' + (n + 1) + '">LOGISTICS &mdash; Delivery Status</td></tr>';
    html += '<tr class="logi-head"><td>Status</td>' + heads + '</tr>';
    html += rowHtml('logi-total', 'Logistics &ndash; Number of Not Delivered Orders', notDelivered);
    html += rowHtml('logi-white', 'Up to 1 day', h.upTo1);
    html += rowHtml('logi-light', '1 to 5 days', h.oneTo5);
    html += rowHtml('logi-white', '&gt;5 days', h.over5);
    html += rowHtml('logi-white', 'On Hold', h.onHold);
    html += rowHtml('logi-plain', 'Delivered', h.delivered);
    html += rowHtml('logi-plain', 'Average Delivery Time', h.avgDeliveryTime, true);
    document.getElementById('logisticsTable').querySelector('tbody').innerHTML = html;
  }
  function renderOpen() {
    // customer names: the live page's data (password-protected site) or the private Artifact's LOGI_OPEN_PII; the public copy
    // has neither, so the Customer column is left out there
    const OP = window.LOGI_OPEN_PII || {};
    const nameOf = c => OP[c.orderNum] || c.customer || '';
    const withNames = L.openCases.some(c => nameOf(c));
    let html = '<tr class="logi-open-head">' + (withNames ? '<td>Customer</td>' : '') + '<td>Waiting from</td><td>Status</td><td>City</td><td>Order #</td></tr>';
    if (!L.openCases.length) html += '<tr><td colspan="' + (withNames ? 5 : 4) + '">No open cases.</td></tr>';
    L.openCases.forEach(c => { html += '<tr>' + (withNames ? '<td>' + (nameOf(c) || '&ndash;') + '</td>' : '') + '<td>' + dayLabelL(c.waitingFrom) + '</td><td>' + c.status + '</td><td>' + c.city + '</td><td>' + c.orderNum + '</td></tr>'; });
    document.getElementById('logisticsOpenCasesTable').querySelector('tbody').innerHTML = html;
  }
  function renderStatus(tableId, sec) {
    const S = L.statusByDay || { dates: [] }, n = S.dates.length;
    if (!sec || !n) { document.getElementById(tableId).querySelector('tbody').innerHTML = '<tr><td>No status history yet.</td></tr>'; return; }
    const rowHtml = (cls, label, vals) => '<tr class="' + cls + '"><td>' + label + '</td>' + vals.map(v => '<td>' + (v ? fmt(v) : '&ndash;') + '</td>').join('') + '</tr>';
    const heads = S.dates.map((d, i) => '<td>' + dayLabelL(d) + (i === n - 1 ? ' (today)' : '') + '</td>').join('');
    let html = '<tr class="logi-title"><td colspan="' + (n + 1) + '">' + sec.title + '</td></tr>';
    html += '<tr class="logi-head"><td>Status</td>' + heads + '</tr>';
    sec.rows.forEach((r, i) => { html += rowHtml(i % 2 ? 'logi-light' : 'logi-white', r.label, r.vals); });
    html += rowHtml('logi-total', 'Total', sec.total);
    if (tableId === 'logisticsStatusOrdersTable' && S.notActivated) html += rowHtml('logi-plain', 'of which Signed, not yet Active (CRM status)', S.notActivated);
    document.getElementById(tableId).querySelector('tbody').innerHTML = html;
  }
  function renderDaily(tableId, data, sec, kind) {
    const S = data.summary, n = data.dates.length, monthLabel = MONTH_NAMES[Number(S.month.slice(5, 7)) - 1] + ' ' + S.month.slice(0, 4);
    const monthOf = {}; S.rows.forEach(r => { monthOf[r.label] = r; });
    const lastTot = sec.total[n - 1] || 0;
    const extraHead = kind === 'nd' ? ['Share ' + dayLabelL(S.lastDay)] : ['Share ' + dayLabelL(S.lastDay), monthLabel + ' (month)', 'Share ' + monthLabel];
    const extras = (vals, m) => kind === 'nd' ? [pct(lastTot ? vals[n - 1] / lastTot : 0)] : [pct(lastTot ? vals[n - 1] / lastTot : 0), fmt(m.month || 0), pct(m.monthShare || 0)];
    const cell = v => '<td>' + (v ? fmt(v) : '&ndash;') + '</td>';
    const exCell = (v, i) => '<td class="logi-extra' + (i === 0 ? ' logi-extra-first' : '') + '">' + v + '</td>';
    const rowHtml = (cls, label, vals, ex) => '<tr class="' + cls + '"><td>' + label + '</td>' + vals.map(cell).join('') + ex.map(exCell).join('') + '</tr>';
    const heads = data.dates.map((d, i) => '<td>' + dayLabelL(d) + (i === n - 1 ? ' (today)' : '') + '</td>').join('') + extraHead.map(exCell).join('');
    let html = '<tr class="logi-title"><td colspan="' + (n + 1 + extraHead.length) + '">' + sec.label + '</td></tr>';
    html += '<tr class="logi-head"><td>' + data.headLabel + '</td>' + heads + '</tr>';
    sec.rows.forEach((r, i) => { html += rowHtml(i % 2 ? 'logi-light' : 'logi-white', r.label, r.vals, extras(r.vals, monthOf[r.label] || {})); });
    html += rowHtml('logi-total', 'Total', sec.total, extras(sec.total, S.total));
    document.getElementById(tableId).querySelector('tbody').innerHTML = html;
  }
  function renderGroup(prefix, data) {
    renderDaily(prefix + 'NdTable', data, data.daily[0], 'nd');
    renderDaily(prefix + 'AllTable', data, data.daily[1], 'all');
  }
  renderPending(); renderDelivery(); renderGroup('logisticsCity', L.byCity); renderGroup('logisticsGoods', L.byGoods); renderOpen();
  renderStatus('logisticsStatusOrdersTable', (L.statusByDay || {}).orders); renderStatus('logisticsStatusLinesTable', (L.statusByDay || {}).lines); renderStatus('logisticsStatusCollTable', (L.statusByDay || {}).collections);
  window.logisticsScrollUpdaters = [setupTopScrollSync('logisticsSalesScrollTop', 'logisticsSalesScrollBody'), setupTopScrollSync('logisticsScrollTop', 'logisticsScrollBody'),
    setupTopScrollSync('logisticsCityNdScrollTop', 'logisticsCityNdScrollBody'), setupTopScrollSync('logisticsCityAllScrollTop', 'logisticsCityAllScrollBody'),
    setupTopScrollSync('logisticsGoodsNdScrollTop', 'logisticsGoodsNdScrollBody'), setupTopScrollSync('logisticsGoodsAllScrollTop', 'logisticsGoodsAllScrollBody'),
    setupTopScrollSync('logisticsStatusOrdersScrollTop', 'logisticsStatusOrdersScrollBody'), setupTopScrollSync('logisticsStatusLinesScrollTop', 'logisticsStatusLinesScrollBody'), setupTopScrollSync('logisticsStatusCollScrollTop', 'logisticsStatusCollScrollBody')];
});
${JS_MARK_END}

${JS_MARK2}
window.__registerPage(['logisticstime'], function () {
  const T = LOGI_JSON.timeManagement || {};
  const O = T.orders || { cols: [], rows: [] };
  const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const dur = sec => {
    if (sec === null || sec === undefined) return '';
    if (sec < 60) return '&lt;1m';
    const m = Math.round(sec / 60); if (m < 60) return m + 'm';
    const h = Math.floor(m / 60); if (h < 24) return h + 'h ' + (m % 60) + 'm';
    return Math.floor(h / 24) + 'd ' + (h % 24) + 'h';
  };
  function renderOrders(rows) {
    const nCols = 9 + O.cols.length;
    let html = '<tr class="logi-title"><td colspan="' + nCols + '">Time in Each Status, Order by Order (from September 1)</td></tr>';
    html += '<tr class="logi-head"><td>Order #</td><td>Signed</td><td>City</td><td>Vendor(s)</td><td>Products</td><td>Current status</td><td>Signed &rarr; logistics start</td>'
      + O.cols.map(c => '<td>' + esc(c[1]) + (c[2] ? '<small>' + esc(c[2]) + '</small>' : '') + '</td>').join('')
      + '<td>Delivered / picked up</td><td>Total</td></tr>';
    // average of completed stays per column, and how many orders have one
    const avgCell = vals => vals.length ? dur(vals.reduce((s, v) => s + v, 0) / vals.length) : '&ndash;';
    const preVals = rows.filter(r => r.signed).map(r => r.pre);
    const colVals = O.cols.map(c => rows.map(r => r.stays[c[0]]).filter(s => s && !s.open).map(s => s.sec));
    const doneTotals = rows.filter(r => !r.totalOpen && r.end && r.end.code !== 99).map(r => r.totalSec);
    html += '<tr class="logi-total"><td>Average</td><td colspan="5">completed stays only</td><td>' + avgCell(preVals) + '</td>' + colVals.map(v => '<td>' + avgCell(v) + '</td>').join('') + '<td></td><td>' + avgCell(doneTotals) + '</td></tr>';
    html += '<tr class="logi-sub"><td>Orders</td><td colspan="5">with a completed stay in the status</td><td>' + fmt(preVals.length) + '</td>' + colVals.map(v => '<td>' + fmt(v.length) + '</td>').join('') + '<td>' + fmt(rows.filter(r => r.end && r.end.code !== 99).length) + '</td><td>' + fmt(doneTotals.length) + '</td></tr>';
    if (!rows.length) html += '<tr><td colspan="' + nCols + '">No orders match the filters.</td></tr>';
    rows.forEach((r, i) => {
      const cls = i % 2 ? 'logi-light' : 'logi-white';
      let row = '<td>' + r.id + (r.multi ? ' *' : '') + '</td><td>' + (r.signed || '&ndash;') + '</td><td class="lt-txt">' + esc(r.city) + '</td>'
        + '<td class="lt-txt" title="' + esc(r.vendors) + '">' + esc(r.vendors) + '</td><td class="lt-txt" title="' + esc(r.items) + '">' + esc(r.items) + '</td>'
        + '<td class="lt-txt">' + esc(r.curLabel) + '</td>'
        + '<td title="Signed ' + (r.signed || '?') + ', logistics start ' + r.entered + '">' + (r.signed ? dur(r.pre) : '&ndash;') + '</td>';
      O.cols.forEach(c => {
        const s = r.stays[c[0]];
        if (!s) { row += '<td></td>'; return; }
        row += '<td' + (s.open ? ' class="lt-run"' : '') + ' title="' + esc(s.visits.join('; ')) + '">' + dur(s.sec) + (s.open ? ' &#9656;' : '') + '</td>';
      });
      const endTxt = r.end ? (r.end.code === 99 ? 'Cancelled ' : '') + r.end.at : '';
      row += '<td class="' + (r.end ? 'lt-end' : '') + '">' + endTxt + '</td><td' + (r.totalOpen ? ' class="lt-run"' : '') + '>' + dur(r.totalSec) + (r.totalOpen ? ' &#9656;' : '') + '</td>';
      html += '<tr class="' + cls + '">' + row + '</tr>';
    });
    document.getElementById('logiTimeOrdersTable').querySelector('tbody').innerHTML = html;
    document.getElementById('ltfCount').textContent = fmt(rows.length) + ' of ' + fmt(O.rows.length) + ' orders';
    (window.logiTimeScrollUpdaters || []).forEach(f => f());
  }
  // ---- filters: month entered, current status, city, vendor, order # / product text. Averages follow the filter,
  // and so does the Excel download (it reads the table as rendered).
  const MONTHS_FULL = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const TBS = 'თბილისი';
  const countBy = f => { const m = {}; O.rows.forEach(r => [].concat(f(r)).forEach(k => { m[k] = (m[k] || 0) + 1; })); return m; };
  const opt = (v, label) => '<option value="' + esc(v) + '">' + esc(label) + '</option>';
  const months = Object.keys(countBy(r => r.month)).sort().reverse();
  document.getElementById('ltfMonth').innerHTML = opt('all', 'All months') + months.map(m => opt(m, MONTHS_FULL[+m.slice(5, 7) - 1] + ' ' + m.slice(0, 4))).join('');
  const curCounts = countBy(r => r.curLabel);
  document.getElementById('ltfStatus').innerHTML = opt('all', 'All') + opt('g:open', 'In progress (not delivered)') + opt('g:done', 'Delivered / picked up') + opt('g:cancel', 'Cancelled')
    + '<option disabled>&#8212; exact status &#8212;</option>' + Object.keys(curCounts).sort((a, b) => curCounts[b] - curCounts[a]).map(k => opt('c:' + k, k + ' (' + curCounts[k] + ')')).join('');
  const cityCounts = countBy(r => r.city);
  document.getElementById('ltfCity').innerHTML = opt('all', 'All') + opt('g:tbs', 'Tbilisi') + opt('g:other', 'Other cities') + opt('g:none', 'No city recorded')
    + '<option disabled>&#8212; city &#8212;</option>' + Object.keys(cityCounts).filter(k => k !== TBS && k !== '–').sort((a, b) => cityCounts[b] - cityCounts[a]).map(k => opt('c:' + k, k + ' (' + cityCounts[k] + ')')).join('');
  const vendCounts = countBy(r => r.vendorList.length ? r.vendorList : ['(no vendor yet)']);
  document.getElementById('ltfVendor').innerHTML = opt('all', 'All') + Object.keys(vendCounts).sort((a, b) => a.localeCompare(b)).map(k => opt(k, k + ' (' + vendCounts[k] + ')')).join('');
  const F = ['ltfMonth', 'ltfStatus', 'ltfCity', 'ltfVendor', 'ltfSearch'].map(id => document.getElementById(id));
  // ---- status statistics: group the filtered orders by month / city / vendor
  let ltsGroup = 'month', ltsMeasure = 'avg', lastRows = O.rows;
  const median = vals => { const a = vals.slice().sort((x, y) => x - y), n = a.length; return n % 2 ? a[(n - 1) / 2] : (a[n / 2 - 1] + a[n / 2]) / 2; };
  const END_LABELS = ['Delivered', 'Picked up', 'Returned', 'Cancelled'];
  function renderStats(rows) {
    const keysOf = r => ltsGroup === 'month' ? [r.month] : ltsGroup === 'city' ? [r.city === '–' ? 'No city recorded' : r.city] : (r.vendorList.length ? r.vendorList : ['(no vendor yet)']);
    const labelOf = k => ltsGroup === 'month' ? MONTHS_FULL[+k.slice(5, 7) - 1] + ' ' + k.slice(0, 4) : k;
    const groups = {};
    rows.forEach(r => keysOf(r).forEach(k => (groups[k] ||= []).push(r)));
    const keys = Object.keys(groups).sort((a, b) => ltsGroup === 'month' ? (a < b ? 1 : -1) : (groups[b].length - groups[a].length || a.localeCompare(b)));
    const glabel = { month: 'Month', city: 'City', vendor: 'Vendor' }[ltsGroup];
    let head, cellsFor;
    if (ltsMeasure === 'count') {
      const curOrder = O.cols.map(c => c[1]).concat(END_LABELS);
      const seen = new Set(rows.map(r => r.curLabel));
      const curCols = curOrder.filter(l => seen.has(l)).concat([...seen].filter(l => curOrder.indexOf(l) < 0));
      head = '<td>Orders</td><td>In progress</td>' + curCols.map(l => '<td>' + esc(l) + '</td>').join('');
      cellsFor = list => {
        const c = {}; list.forEach(r => { c[r.curLabel] = (c[r.curLabel] || 0) + 1; });
        const share = n => list.length ? Math.round(100 * n / list.length) + '% of the row' : '';
        const open = list.filter(r => !r.end).length;
        return '<td>' + fmt(list.length) + '</td><td title="' + share(open) + '">' + fmt(open) + '</td>'
          + curCols.map(l => '<td title="' + share(c[l] || 0) + '">' + (c[l] ? fmt(c[l]) : '') + '</td>').join('');
      };
    } else {
      const agg = ltsMeasure === 'median' ? median : (vals => vals.reduce((s, v) => s + v, 0) / vals.length);
      const cell = vals => '<td title="' + vals.length + ' orders">' + (vals.length ? dur(agg(vals)) : '') + '</td>';
      head = '<td>Orders</td><td>Delivered</td><td>Signed &rarr; logistics start</td>' + O.cols.map(c => '<td>' + esc(c[1]) + (c[2] ? '<small>' + esc(c[2]) + '</small>' : '') + '</td>').join('') + '<td>Total</td>';
      cellsFor = list => {
        const done = list.filter(r => r.end && r.end.code !== 99);
        return '<td>' + fmt(list.length) + '</td><td>' + fmt(done.length) + '</td>' + cell(list.filter(r => r.signed).map(r => r.pre))
          + O.cols.map(c => cell(list.map(r => r.stays[c[0]]).filter(s => s && !s.open).map(s => s.sec))).join('')
          + cell(done.map(r => r.totalSec));
      };
    }
    const nCols = head.split('<td>').length;
    const mName = { avg: 'Average Time in Each Status', median: 'Median Time in Each Status', count: 'Orders by Current Status' }[ltsMeasure];
    let html = '<tr class="logi-title"><td colspan="' + nCols + '">' + mName + ' &mdash; by ' + glabel + '</td></tr>';
    html += '<tr class="logi-head"><td>' + glabel + '</td>' + head + '</tr>';
    html += '<tr class="logi-total"><td>All' + (rows.length < O.rows.length ? ' (filtered)' : '') + '</td>' + cellsFor(rows) + '</tr>';
    keys.forEach((k, i) => { html += '<tr class="' + (i % 2 ? 'logi-light' : 'logi-white') + '"><td>' + esc(labelOf(k)) + '</td>' + cellsFor(groups[k]) + '</tr>'; });
    if (!keys.length) html += '<tr><td colspan="' + nCols + '">No orders match the filters.</td></tr>';
    document.getElementById('logiTimeStatsTable').querySelector('tbody').innerHTML = html;
  }
  [['ltsGroup', v => { ltsGroup = v; }], ['ltsMeasure', v => { ltsMeasure = v; }]].forEach(([id, set]) => {
    const nav = document.getElementById(id);
    nav.addEventListener('click', e => {
      const b = e.target.closest('button[data-v]'); if (!b) return;
      set(b.getAttribute('data-v'));
      nav.querySelectorAll('button[data-v]').forEach(x => x.classList.toggle('active', x === b));
      renderStats(lastRows); (window.logiTimeScrollUpdaters || []).forEach(f => f());
    });
  });
  function applyFilters() {
    const [mo, st, ci, ve, q] = F.map(el => el.value);
    const qq = q.trim().toLowerCase();
    lastRows = O.rows.filter(r => {
      if (mo !== 'all' && r.month !== mo) return false;
      if (st === 'g:open' && r.end) return false;
      if (st === 'g:done' && !(r.end && r.end.code !== 99)) return false;
      if (st === 'g:cancel' && !(r.end && r.end.code === 99)) return false;
      if (st.indexOf('c:') === 0 && r.curLabel !== st.slice(2)) return false;
      if (ci === 'g:tbs' && r.city !== TBS) return false;
      if (ci === 'g:other' && (r.city === TBS || r.city === '–')) return false;
      if (ci === 'g:none' && r.city !== '–') return false;
      if (ci.indexOf('c:') === 0 && r.city !== ci.slice(2)) return false;
      if (ve !== 'all' && !(ve === '(no vendor yet)' ? !r.vendorList.length : r.vendorList.indexOf(ve) >= 0)) return false;
      if (qq && String(r.id).indexOf(qq) < 0 && r.items.toLowerCase().indexOf(qq) < 0) return false;
      return true;
    });
    renderStats(lastRows);
    renderOrders(lastRows);
  }
  F.forEach(el => el.addEventListener(el.tagName === 'INPUT' ? 'input' : 'change', applyFilters));
  document.getElementById('ltfReset').addEventListener('click', () => { F.forEach(el => { el.value = el.tagName === 'INPUT' ? '' : 'all'; }); applyFilters(); });
  document.getElementById('logiTimeOrdersBanner').innerHTML = '<b>Snapshot:</b> ' + (O.asOf || '&ndash;') + ' Tbilisi time &middot; <b>' + fmt(O.rows.length) + '</b> orders entered logistics since September 1. Source: <code>crm_shipment_status_history</code> (order level), signing time from the CRM status log, vendors from <code>crm_line_fulfillment</code>.';
  window.logiTimeScrollUpdaters = [setupTopScrollSync('logiTimeStatsScrollTop', 'logiTimeStatsScrollBody'), setupTopScrollSync('logiTimeOrdersScrollTop', 'logiTimeOrdersScrollBody')];
  applyFilters();
});
${JS_MARK2_END}

${JS_MARK3}
window.__registerPage(['logisticsmonthly'], function () {
  const M = LOGI_JSON.monthly;
  const table = document.getElementById('logiMonthlyTable');
  if (!table) return;
  const MN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const longDate = d => { const p = d.split('-').map(Number); return p[2] + ' ' + MN[p[1] - 1] + ' ' + p[0]; };
  const money = v => v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  if (!M || !M.months.length) { table.querySelector('tbody').innerHTML = '<tr><td>No data yet.</td></tr>'; return; }
  const cur = M.through ? M.through.slice(0, 7) : null;
  const mLabel = m => { const p = m.split('-').map(Number); return MN[p[1] - 1] + ' ' + p[0] + (m === cur ? ' (MTD)' : ''); };
  let h = '<tr class="logi-title"><td colspan="3">Sales Amount and Orders by Month, 2026</td></tr>';
  h += '<tr class="logi-head"><td>Month</td><td>Orders</td><td>Sales amount (&#8382;)</td></tr>';
  // a sub-heading row wherever the basis changes: sold orders by sale month before the module, logistics start after
  const BASIS = { sales: 'January &ndash; August: orders sold in the month (no logistics data yet; as Sales Monthly)', logistics: 'From September: orders that entered logistics in the month (CRM logistics module)' };
  let prevBasis = null, k = 0;
  M.months.forEach(r => {
    const b = r.basis || 'logistics';
    if (b !== prevBasis) { h += '<tr class="logi-sub"><td colspan="3">' + BASIS[b] + '</td></tr>'; prevBasis = b; k = 0; }
    h += '<tr class="' + (k++ % 2 ? 'logi-light' : 'logi-white') + '"><td>' + mLabel(r.m) + '</td><td>' + fmt(r.orders) + '</td><td>' + money(r.sales) + '</td></tr>';
  });
  h += '<tr class="logi-total"><td>Total</td><td>' + fmt(M.total.orders) + '</td><td>' + money(M.total.sales) + '</td></tr>';
  table.querySelector('tbody').innerHTML = h;
  document.getElementById('logiMonthlyBanner').innerHTML = '<b>Period:</b> ' + mLabel(M.months[0].m).replace(' (MTD)', '') + ' &ndash; ' + (M.through ? longDate(M.through) : mLabel(M.months[M.months.length - 1].m)) + ' &middot; source: Jan &ndash; Aug sales (as Sales Monthly), from September the CRM logistics module (<code>crm_line_fulfillment</code>)';
});
${JS_MARK3_END}

${JS_MARK4}
window.__registerPage(['logisticspurchases'], function () {
  const P = LOGI_JSON.purchases;
  const table = document.getElementById('logiPurchTable');
  if (!table) return;
  if (!P || !P.rows.length) { table.querySelector('tbody').innerHTML = '<tr><td>No purchases yet.</td></tr>'; return; }
  const MN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const cur = P.through ? P.through.slice(0, 7) : null;
  const mLabel = m => { const p = m.split('-').map(Number); return MN[p[1] - 1] + ' ' + p[0] + (m === cur ? ' (MTD)' : ''); };
  const longDate = d => { const p = d.split('-').map(Number); return p[2] + ' ' + MN[p[1] - 1] + ' ' + p[0]; };
  const esc = s => String(s).replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]);
  const D = '&ndash;';
  const n = P.months.length;
  const S = window.__lpState || (window.__lpState = { mode: 'qty', sort: 'qty', vendor: '', shown: 100 });
  const vSel = document.getElementById('lpVendor');
  if (vSel && !vSel.options.length) vSel.innerHTML = '<option value="">All vendors (' + fmt(P.vendors.length) + ')</option>' + P.vendors.map(v => '<option value="' + esc(v) + '">' + esc(v) + '</option>').join('');
  const add = (a, b) => { for (let i = 0; i < a.length; i++) a[i] += b[i]; };
  const z = () => P.months.map(() => 0);
  const sum = a => a.reduce((x, y) => x + y, 0);
  // one model's figures, summed over its vendors (or the one picked in the filter); i = month index, -1 = all months
  const agg = (r, vendor) => {
    const o = { q: z(), cq: z(), c: z(), s: z(), sc: z(), vs: [] };
    r.parts.forEach(pt => { if (vendor && pt.v !== vendor) return; o.vs.push(pt.v); add(o.q, pt.q); add(o.cq, pt.cq); add(o.c, pt.c); add(o.s, pt.s); add(o.sc, pt.sc); });
    o.tq = sum(o.q); o.ta = sum(o.c); o.tcq = sum(o.cq); o.ts = sum(o.s); o.tsc = sum(o.sc);
    return o;
  };
  const at = (o, k, i) => (i < 0 ? sum(o[k]) : o[k][i]);
  const fmtV = v => v ? (S.mode === 'amt' ? fmt(Math.round(v)) : fmt(v)) : D;
  const money = v => fmt(Math.round(v));
  const red = (v, txt) => v < 0 ? '<span style="color:#c62828">' + txt + '</span>' : txt;
  // unit prices and margin of a cell: purchase = c / cq; sale = sc / cq (the same units), or s / q when no unit has a price;
  // margin = (sc - c) / cq per unit, and (sc - c) / sc in %
  const priceCells = (o, i, bold) => {
    const q = at(o, 'q', i), cq = at(o, 'cq', i), c = at(o, 'c', i), s = at(o, 's', i), sc = at(o, 'sc', i);
    const B = x => bold ? '<b>' + x + '</b>' : x;
    if (!q) return '<td>' + D + '</td><td>' + D + '</td><td>' + D + '</td><td class="lp-gap">' + D + '</td>';
    if (!cq) return '<td>' + D + '</td><td>' + B(money(s / q)) + '</td><td>' + D + '</td><td class="lp-gap">' + D + '</td>';
    const mu = (sc - c) / cq, mp = sc ? (sc - c) / sc * 100 : null;
    return '<td>' + B(money(c / cq)) + '</td><td>' + B(money(sc / cq)) + '</td><td>' + B(red(mu, money(mu))) + '</td><td class="lp-gap">' + (mp === null ? D : B(red(mp, mp.toFixed(1) + '%'))) + '</td>';
  };
  const marginPct = (sc, c) => sc ? red(sc - c, ((sc - c) / sc * 100).toFixed(1) + '%') : D;
  const vendorCell = vs => vs.length ? (vs.length > 2 ? '<span title="' + esc(vs.join(', ')) + '">' + esc(vs.slice(0, 2).join(', ')) + ' +' + (vs.length - 2) + '</span>' : esc(vs.join(', '))) : D;
  // frozen panes (user 2026-11-18: "მოდელები და სათაურები დაფრიზე"): #, Model, Brand, Vendor stick to the left and the title, header
  // and total rows to the top of the scroll box; offsets measured from the rendered cells (re-measured whenever the table resizes,
  // e.g. when the tab first becomes visible)
  function freeze() {
    const trs = Array.prototype.slice.call(table.rows);
    const dr = trs.find(r => r.classList.contains('logi-white'));
    if (!dr || dr.cells.length < 4) return;
    const off = [0];
    for (let k = 0; k < 3; k++) off.push(off[k] + dr.cells[k].getBoundingClientRect().width);
    if (!off[3]) return;
    let top = 0;
    trs.forEach(r => {
      const head = r.classList.contains('logi-title') || r.classList.contains('logi-head') || r.classList.contains('logi-total');
      let col = 0;
      Array.prototype.forEach.call(r.cells, c => {
        const span = c.colSpan || 1;
        c.style.position = ''; c.style.left = ''; c.style.top = ''; c.style.zIndex = ''; c.style.boxShadow = '';
        if (col < 4 && col + span <= 4) { c.style.position = 'sticky'; c.style.left = off[col] + 'px'; c.style.zIndex = head ? '5' : '2'; if (col + span === 4) c.style.boxShadow = '2px 0 0 #9a9ab0'; }
        if (head) { c.style.position = 'sticky'; c.style.top = top + 'px'; if (!c.style.zIndex) c.style.zIndex = '4'; }
        col += span;
      });
      if (head) top += r.getBoundingClientRect().height;
    });
  }
  if (window.ResizeObserver && !table.__lpRO) { table.__lpRO = new ResizeObserver(() => { if (window.__lpFreeze) window.__lpFreeze(); }); table.__lpRO.observe(table); }
  window.__lpFreeze = freeze;
  function paint() {
    const q = document.getElementById('lpSearch').value.trim().toLowerCase();
    const V = S.vendor;
    let rows = [];
    P.rows.forEach(r => {
      if (V && !r.parts.some(pt => pt.v === V)) return;
      if (q && !(r.name.toLowerCase().indexOf(q) >= 0 || r.brand.toLowerCase().indexOf(q) >= 0 || String(r.id) === q || r.parts.some(pt => pt.v.toLowerCase().indexOf(q) >= 0))) return;
      rows.push({ r: r, a: agg(r, V) });
    });
    if (S.sort === 'amt') rows.sort((x, y) => y.a.ta - x.a.ta || y.a.tq - x.a.tq || x.r.id - y.r.id);
    else rows.sort((x, y) => y.a.tq - x.a.tq || y.a.ta - x.a.ta || x.r.id - y.r.id);
    const T = { q: z(), cq: z(), c: z(), s: z(), sc: z() };
    rows.forEach(x => { add(T.q, x.a.q); add(T.cq, x.a.cq); add(T.c, x.a.c); add(T.s, x.a.s); add(T.sc, x.a.sc); });
    const isP = S.mode === 'price';
    const lead = '<td>#</td><td>Model</td><td>Brand</td><td>Vendor</td>';
    const what = isP ? 'average unit purchase and sale price, margin per unit (GEL) and margin %' : S.mode === 'amt' ? 'purchase amount (GEL)' : 'units';
    let h = '<tr class="logi-title"><td colspan="' + (4 + (isP ? 4 : 1) * (n + 1)) + '"><span style="position:sticky;left:8px">Purchases by model &mdash; ' + what + ', ' + (S.sort === 'amt' ? 'highest amount first' : 'most purchased first') + (V ? ' &middot; vendor: ' + esc(V) : '') + '</span></td></tr>';
    const label = 'All ' + (q || V ? 'matching ' : '') + 'models (' + fmt(rows.length) + ')';
    if (isP) {
      h += '<tr class="logi-head"><td colspan="4"></td>' + P.months.map(m => '<td colspan="4" class="lp-gap">' + mLabel(m) + '</td>').join('') + '<td colspan="4" class="lp-gap">Total</td></tr>';
      h += '<tr class="logi-head">' + lead + P.months.concat(['t']).map(() => '<td>Purchase price</td><td>Sale price</td><td>Margin &#8382;</td><td class="lp-gap">Margin %</td>').join('') + '</tr>';
      const tc = (i) => { const sc = i < 0 ? sum(T.sc) : T.sc[i], c = i < 0 ? sum(T.c) : T.c[i]; return '<td>' + D + '</td><td>' + D + '</td><td>' + D + '</td><td class="lp-gap">' + marginPct(sc, c) + '</td>'; };
      h += '<tr class="logi-total"><td></td><td>' + label + '</td><td></td><td></td>' + P.months.map((_, i) => tc(i)).join('') + tc(-1) + '</tr>';
    } else {
      const key = S.mode === 'amt' ? 'c' : 'q';
      h += '<tr class="logi-head">' + lead + P.months.map(m => '<td>' + mLabel(m) + '</td>').join('') + '<td>Total</td></tr>';
      h += '<tr class="logi-total"><td></td><td>' + label + '</td><td></td><td></td>' + T[key].map(v => '<td>' + fmtV(v) + '</td>').join('') + '<td>' + fmtV(sum(T[key])) + '</td></tr>';
    }
    rows.slice(0, S.shown).forEach((x, k) => {
      const r = x.r, a = x.a;
      h += '<tr class="' + (k % 2 ? 'logi-light' : 'logi-white') + '"><td>' + (k + 1) + '</td><td style="text-align:left;white-space:normal;min-width:200px;max-width:280px">' + (esc(r.name) || ('Product ' + r.id)) + '</td><td style="text-align:left;white-space:normal;max-width:110px">' + (esc(r.brand) || D) + '</td><td style="text-align:left;white-space:normal;min-width:80px;max-width:150px">' + vendorCell(a.vs) + '</td>';
      if (isP) h += P.months.map((_, i) => priceCells(a, i, false)).join('') + priceCells(a, -1, true) + '</tr>';
      else { const key = S.mode === 'amt' ? 'c' : 'q'; h += a[key].map(v => '<td>' + fmtV(v) + '</td>').join('') + '<td><b>' + fmtV(S.mode === 'amt' ? a.ta : a.tq) + '</b></td></tr>'; }
    });
    table.querySelector('tbody').innerHTML = h;
    freeze();
    const left = rows.length - S.shown;
    document.getElementById('lpMore').innerHTML = left > 0 ? '<button type="button" style="padding:6px 14px;border:1px solid var(--border);border-radius:8px;background:var(--page);color:var(--text-primary);cursor:pointer">Show ' + fmt(Math.min(left, 200)) + ' more (' + fmt(left) + ' not shown)</button>' : '';
    document.getElementById('lpCount').textContent = fmt(rows.length) + ' models';
    if (window.logiPurchScrollUpdaters) window.logiPurchScrollUpdaters.forEach(f => f());
  }
  window.__lpPaint = paint;
  const pg = document.getElementById('page-logisticspurchases');
  if (!pg.__wired) {
    pg.__wired = true;
    pg.addEventListener('click', e => {
      const b = e.target.closest('#lpMode button, #lpSort button');
      if (b) { b.parentElement.querySelectorAll('button').forEach(x => x.classList.toggle('active', x === b)); if (b.parentElement.id === 'lpMode') window.__lpState.mode = b.getAttribute('data-v'); else window.__lpState.sort = b.getAttribute('data-v'); window.__lpState.shown = 100; window.__lpPaint(); return; }
      if (e.target.closest('#lpMore button')) { window.__lpState.shown += 200; window.__lpPaint(); }
    });
    document.getElementById('lpSearch').addEventListener('input', () => { window.__lpState.shown = 100; window.__lpPaint(); });
    vSel.addEventListener('change', () => { window.__lpState.vendor = vSel.value; window.__lpState.shown = 100; window.__lpPaint(); });
  }
  const totQ = sum(P.total.qty), totA = sum(P.total.amt);
  document.getElementById('logiPurchBanner').innerHTML = '<b>' + fmt(P.rows.length) + '</b> models from <b>' + fmt(P.vendors.length) + '</b> vendors purchased from ' + mLabel(P.months[0]).replace(' (MTD)', '') + ' to ' + (P.through ? longDate(P.through) : mLabel(P.months[n - 1])) + ' &middot; <b>' + fmt(totQ) + '</b> units &middot; &#8382;<b>' + fmt(Math.round(totA)) + '</b> at purchase price &middot; source: VoltaStoreDB, CRM logistics module';
  document.getElementById('logiPurchNote').innerHTML = '<b>What is counted.</b> Every order line that was <b>ordered from a vendor</b> (any logistics status except &ldquo;not yet ordered&rdquo;, &ldquo;vendor out of stock&rdquo; and &ldquo;cancelled&rdquo;; lines served from Volta&rsquo;s own stock are left out), in the month of its purchase date (<code>crm_line_fulfillment.created_at</code> &mdash; the CRM&rsquo;s own purchase date), by product; <b>vendor</b> = the vendor the line was ordered from (a model bought from several vendors lists them all, most units first; the vendor filter keeps only that vendor&rsquo;s purchases). <b>Units</b> = quantity ordered; <b>purchase amount</b> = the purchase price &times; quantity, the price taken in this order: the price typed on the line in Logistics, the vendor&rsquo;s price list, the product&rsquo;s cost in the catalogue (the same rule as the COGS in Sales Analyze). The price is fixed for each purchase, so a later price change does not touch past months' + (P.noCost ? '; <b>' + fmt(P.noCost) + '</b> units have no price in any of the three yet and are counted in units only' : '') + '. <b>Unit prices &amp; margin</b>: average purchase price = purchase amount &divide; units; average sale price = what the customers paid for the same units (the order line&rsquo;s price, on-site discount included) &divide; units; margin &#8382; = sale price &minus; purchase price per unit; margin % = margin &divide; sale price. Units without a purchase price are left out of all three (only their sale price is shown when no unit of the month has a price); the total row shows the overall margin %, as unit prices of different models are not comparable. Negative margins are in red. The logistics module started on September 2, 2026, so the report starts in September. Through yesterday. Default order: most units first.';
  window.logiPurchScrollUpdaters = [setupTopScrollSync('logiPurchScrollTop', 'logiPurchScrollBody')];
  paint();
});
${JS_MARK4_END}
`;
  must('// ---- top-level page nav (grows as more reports get added) ----', 'nav handler');
  html = html.replace('// ---- top-level page nav (grows as more reports get added) ----', js + '// ---- top-level page nav (grows as more reports get added) ----');
  must("  if (btn.dataset.page === 'subcategoryanalyze') subcategoryScrollUpdate();", 'nav updaters');
  if (!html.includes("btn.dataset.page === 'logistics'")) html = html.replace("  if (btn.dataset.page === 'subcategoryanalyze') subcategoryScrollUpdate();", "  if (btn.dataset.page === 'subcategoryanalyze') subcategoryScrollUpdate();\n  if (btn.dataset.page === 'logistics' && window.logisticsScrollUpdaters) window.logisticsScrollUpdaters.forEach(f => f());\n  if (btn.dataset.page === 'logisticstime' && window.logiTimeScrollUpdaters) window.logiTimeScrollUpdaters.forEach(f => f());");
  // separate check: an HTML that already had the Logistics Daily updater line would otherwise never get this one
  const LOGI_UPD = "  if (btn.dataset.page === 'logistics' && window.logisticsScrollUpdaters) window.logisticsScrollUpdaters.forEach(f => f());";
  if (!html.includes("btn.dataset.page === 'logisticstime'")) { must(LOGI_UPD, 'logistics nav updater'); html = html.replace(LOGI_UPD, LOGI_UPD + "\n  if (btn.dataset.page === 'logisticstime' && window.logiTimeScrollUpdaters) window.logiTimeScrollUpdaters.forEach(f => f());"); }
}

if (__hadCRLF) html = html.replace(/\n/g, '\r\n');
fs.writeFileSync(htmlPath, html);
fs.writeFileSync(path.join(__dirname, 'extracted.js'), html.match(/<script>([\s\S]*)<\/script>/)[1]);
console.log('html bytes:', html.length);

// ================ Marketing — Leads ================
(function () {
// Marketing -> Leads for Volta_Analytics_New DB: turns the mkt_*.tsv extracts (pull_mkt.sh, daily aggregates of
// volta_leads) into mkt_data.json and injects it into the dashboard HTML (env DASH_HTML, default
// deals_amount_migration.html) as `const MKT_JSON = …;` plus, on every run, the "Marketing" nav group, the Leads page
// markup, a tiny CSS block and the render code. Idempotent: each run removes the previously injected blocks first.
// Every table comes in two shapes: by day (MKT_DAY_START .. today) and by month (first lead month .. current month MTD).
const fs = require('fs');
const path = require('path');
const CUTOVER = '2026-08-31';
const DAY_START = '2026-08-01';
const ARROW = String.fromCharCode(8594);

function parseTsv(file) {
  let c = fs.readFileSync(path.join(__dirname, file), 'utf8');
  if (c.charCodeAt(0) === 0xFEFF) c = c.slice(1);
  const lines = c.split(/\r?\n/).filter(l => l.length);
  if (!lines.length) return [];
  const header = lines[0].split('\t');
  return lines.slice(1).map(line => { const cols = line.split('\t'); const o = {}; header.forEach((h, i) => o[h] = cols[i]); return o; });
}
const num = v => (v === '' || v === 'NULL' || v === undefined) ? 0 : +v;

// ---- calendar: the conversion extract is calendar-driven (one row per day from the first lead day through END)
const conv = parseTsv('mkt_conv.tsv');
if (!conv.length) throw new Error('mkt_conv.tsv is empty');
const allDays = conv.map(r => r.d);
const leadsStart = allDays[0], today = allDays.at(-1);
const days = allDays.filter(d => d >= DAY_START);
const months = [...new Set(allDays.map(d => d.slice(0, 7)))].sort();
const mtd = months.at(-1);

// ---- generic day/month series builder: recs = [{d, key, n}]
function seriesOf(recs, keys, labelOf) {
  const byKey = {};
  for (const r of recs) { (byKey[r.key] ||= {}); byKey[r.key][r.d] = (byKey[r.key][r.d] || 0) + r.n; }
  const extra = Object.keys(byKey).filter(k => !keys.includes(k)).sort();
  const order = [...keys, ...extra];
  const dayVals = k => days.map(d => (byKey[k] && byKey[k][d]) || 0);
  const monthVals = k => months.map(m => allDays.filter(d => d.slice(0, 7) === m).reduce((t, d) => t + ((byKey[k] && byKey[k][d]) || 0), 0));
  return { order, dayRows: order.map(k => ({ key: k, label: labelOf(k), vals: dayVals(k) })), monthRows: order.map(k => ({ key: k, label: labelOf(k), vals: monthVals(k) })) };
}
const sumRows = (rows, n) => Array.from({ length: n }, (_, i) => rows.reduce((t, r) => t + r.vals[i], 0));
const last7 = vals => vals.slice(-7).reduce((a, b) => a + b, 0);
const total = vals => vals.reduce((a, b) => a + b, 0);
const sh = (a, b) => b ? a / b : 0;
// trailing share columns: day tables -> share of the last day, last-7-days count, share of the last 7 days;
// month tables -> share of the MTD month, all-time total, share of the all-time total
function withExtras(rows, tot, isDay) {
  const mk = vals => isDay ? [{ pct: sh(vals.at(-1), tot.at(-1)) }, { n: last7(vals) }, { pct: sh(last7(vals), last7(tot)) }]
                           : [{ pct: sh(vals.at(-1), tot.at(-1)) }, { n: total(vals) }, { pct: sh(total(vals), total(tot)) }];
  return { rows: rows.map(r => ({ ...r, ex: mk(r.vals) })), total: { vals: tot, ex: mk(tot) } };
}
const dayExtraHeads = ['Share {last}', 'Last 7 days', 'Share 7 days'];
const monthExtraHeads = ['Share {last}', 'Total', 'Share total'];

// ---- (a) leads by current status. Row order = the CRM's crm_marketing_statuses (id order); every status is shown even at zero.
const statusCat = parseTsv('mkt_statuses.tsv').map(r => ({ key: r.name.toLowerCase(), label: r.name }));
const statusRaw = parseTsv('mkt_status.tsv');
const statusLabel = k => { const c = statusCat.find(s => s.key === k); return c ? c.label : ('Status "' + k + '"'); };
const st = seriesOf(statusRaw.map(r => ({ d: r.d, key: r.status, n: num(r.n) })), statusCat.map(s => s.key), statusLabel);
const memoDef = [['assigned', 'of which assigned to a sales manager'], ['repeat_', 'of which repeat submissions (phone already sent an earlier lead)']];
const memo = memoDef.map(([col, label]) => { const s = seriesOf(statusRaw.map(r => ({ d: r.d, key: 'x', n: num(r[col]) })), ['x'], () => label); return { label, day: s.dayRows[0].vals, month: s.monthRows[0].vals }; });
function statusPack(rows, isDay) {
  const tot = sumRows(rows, isDay ? days.length : months.length);
  const p = withExtras(rows, tot, isDay);
  p.memos = memo.map(m => { const vals = isDay ? m.day : m.month; return { label: m.label, vals, ex: isDay ? [{ pct: sh(vals.at(-1), tot.at(-1)) }, { n: last7(vals) }, { pct: sh(last7(vals), last7(tot)) }] : [{ pct: sh(vals.at(-1), tot.at(-1)) }, { n: total(vals) }, { pct: sh(total(vals), total(tot)) }] }; });
  return p;
}
const status = { title: 'New leads by status (current status of the lead)', headLabel: 'Status', day: statusPack(st.dayRows, true), month: statusPack(st.monthRows, false) };

// ---- (b) leads by the last form step reached
const stepLabel = k => ({ 1: 'Step 1 (contact details)', 2: 'Step 2', 3: 'Step 3 (form completed)' })[k] || ('Step ' + k);
const sp = seriesOf(parseTsv('mkt_step.tsv').map(r => ({ d: r.d, key: r.step, n: num(r.n) })), ['1', '2', '3'], stepLabel);
const step = { title: 'New leads by form step reached', headLabel: 'Last step', day: withExtras(sp.dayRows, sumRows(sp.dayRows, days.length), true), month: withExtras(sp.monthRows, sumRows(sp.monthRows, months.length), false) };

// ---- (c) leads by city group
const cityOrder = ['Tbilisi', 'Batumi', 'Kutaisi', 'Rustavi', 'Gori', 'Zugdidi', 'Other Cities', 'Without City'];
const ct = seriesOf(parseTsv('mkt_city.tsv').map(r => ({ d: r.d, key: r.city_grp, n: num(r.n) })), cityOrder, k => k);
const city = { title: 'New leads by city', headLabel: 'City', day: withExtras(ct.dayRows, sumRows(ct.dayRows, days.length), true), month: withExtras(ct.monthRows, sumRows(ct.monthRows, months.length), false) };

// ---- (d) lead -> application conversion (counts + ratio rows)
const convCols = [['leads', 'Leads created'], ['matched', 'Phone matched to an order or customer (any date)'], ['before_', 'of which already a customer (order before the lead)'],
  ['apps', 'Applications after the lead (any time)'], ['apps30', 'Applications within 30 days of the lead'], ['deals', 'Loans issued after the lead']];
const convSeries = {};
for (const [col, label] of convCols) { const s = seriesOf(conv.map(r => ({ d: r.d, key: 'x', n: num(r[col]) })), ['x'], () => label); convSeries[col] = { label, day: s.dayRows[0].vals, month: s.monthRows[0].vals }; }
function convPack(isDay) {
  const v = col => isDay ? convSeries[col].day : convSeries[col].month;
  const leads = v('leads');
  const agg = isDay ? last7 : total;
  const nRow = col => ({ label: convSeries[col].label, kind: 'n', vals: v(col), ex: [{ n: agg(v(col)) }] });
  const pRow = (label, col) => ({ label, kind: 'pct', vals: leads.map((l, i) => sh(v(col)[i], l)), ex: [{ pct: sh(agg(v(col)), agg(leads)) }] });
  return { rows: [nRow('leads'), nRow('matched'), nRow('before_'), nRow('apps'), pRow('Lead ' + ARROW + ' application rate (any time)', 'apps'),
    nRow('apps30'), pRow('Lead ' + ARROW + ' application rate (30 days)', 'apps30'), nRow('deals'), pRow('Lead ' + ARROW + ' loan rate', 'deals')],
    extraHeads: isDay ? ['Last 7 days'] : ['Total'] };
}
const convT = { title: 'Lead ' + ARROW + ' application conversion (by lead creation date)', headLabel: 'Metric', day: convPack(true), month: convPack(false) };

const payload = { days, months, mtd, today, dayStart: DAY_START, leadsStart, cutover: CUTOVER, dayExtraHeads, monthExtraHeads, status, step, city, conv: convT,
  generatedAt: new Date().toISOString().slice(0, 16).replace('T', ' ') + ' UTC' };
fs.writeFileSync(path.join(__dirname, 'mkt_data.json'), JSON.stringify(payload));
console.log('days:', days.length, days[0], '..', today, '| months:', months.length, months[0], '..', mtd, '| leads total:', total(convSeries.leads.month), '| status rows:', status.day.rows.length, '| today leads:', convSeries.leads.day.at(-1), '| apps total:', total(convSeries.apps.month), '| deals total:', total(convSeries.deals.month));

// ---------------- inject into the HTML ----------------
const htmlPath = process.env.DASH_HTML ? path.resolve(process.env.DASH_HTML) : path.join(__dirname, 'deals_amount_migration.html');
let html = fs.readFileSync(htmlPath, 'utf8');
const __hadCRLF = html.includes('\r\n'); if (__hadCRLF) html = html.replace(/\r\n/g, '\n'); // tolerate a git-checked-out CRLF file (Windows); every marker below assumes plain LF
const NL = String.fromCharCode(10);
const must = (n, what) => { if (!html.includes(n)) throw new Error('anchor not found: ' + what); };
function removeBetween(startMark, endMark, what) {
  const s = html.indexOf(startMark);
  if (s < 0) return;
  const e = html.indexOf(endMark, s);
  if (e < 0) throw new Error(what + ' end marker not found');
  html = html.slice(0, s) + html.slice(e + endMark.length);
}

// CSS (only what the shared logi-* classes lack: a tinted italic row for ratio lines; background AND colour set together)
const CSS_MARK = '/* --- mkt --- */', CSS_END = '/* --- /mkt --- */';
removeBetween(NL + CSS_MARK, NL + CSS_END, 'mkt css');
{
  const css = NL + CSS_MARK + NL + 'table.logi-table tr.mkt-pct td { background: #e9e9f1; color: #1a1a34; font-style: italic; }' + NL + CSS_END;
  const a = '.report-scroll-top > div { height: 1px; }';
  must(a, 'css anchor');
  html = html.replace(a, a + css);
}

// nav group (static: inserted once)
if (!html.includes('data-page="leads"')) {
  const navEnd = '  </div>' + NL + '</div>' + NL + NL + '<div class="page active" data-page="report">';
  must(navEnd, 'nav end');
  html = html.replace(navEnd, `    <div class="nav-group">
      <div class="nav-group-title">Marketing</div>
      <div class="nav-group-items">
        <button data-page="leads">Leads</button>
      </div>
    </div>
` + navEnd);
}

// page (re-injected on every run)
const PAGE_START = '<!-- mkt-page-start -->', PAGE_END = '<!-- mkt-page-end -->';
removeBetween(PAGE_START, PAGE_END + NL, 'mkt page');
{
  const card = id => `    <div class="report-card">
      <div class="report-scroll-top" id="${id}ScrollTop"><div></div></div>
      <div class="report-scroll" id="${id}ScrollBody"><table class="logi-table" id="${id}Table"><tbody></tbody></table></div>
    </div>`;
  const group = (title, id) => `  <div class="logi-group">
    <div class="logi-group-title">${title}</div>
${card(id + 'Day')}
${card(id + 'Month')}
  </div>`;
  const page = NL + PAGE_START + `
<div class="page" data-page="leads" id="page-leads">
<div class="wrap">
  <p class="section-title">Marketing &mdash; Leads</p>
  <div class="banner" id="mktBanner"></div>

${group('Leads by status', 'mktStatus')}
  <p class="note"><b>Flow.</b> New leads = rows of <code>volta_leads</code> (the pre-application lead form on the website) counted on the day / month they were created (<code>created_at</code>, UTC day like the rest of the dashboard). Rows = the lead's <b>current</b> status in the CRM (<code>volta_leads.status</code>, the CRM's marketing statuses New / Contacted / Qualified / Won / Lost): the table does not record when a lead changed status &mdash; a lead created in June and contacted in September is counted as Contacted in June. The CRM only started working leads on 2026-08-31 (the first sales-manager assignments), so practically every earlier lead still says New. Memo rows: leads with a sales manager (<code>crm_sales_manager_id</code>), and leads whose phone number had already sent a lead before (repeat submissions are counted as leads in every row). Deleted leads (CRM lead.delete) disappear from the table retroactively. Day tables: share of the last day, plus the last 7 days and their share; month tables: share of the current month, plus the all-time total and its share.</p>

${group('Leads by form step', 'mktStep')}
  <p class="note"><b>Flow.</b> The same leads by the last step of the lead form the visitor reached (<code>last_step</code> 1&ndash;3; step 3 = the form was completed). From 2026-09-02 no lead reaches step 2 or 3 any more: the form was changed with the new CRM and now records one step only, so the step split is only meaningful up to 2026-09-01. Keyed to the lead creation date.</p>

${group('Leads by city', 'mktCity')}
  <p class="note"><b>Flow.</b> The same leads by the city the visitor typed (free text: Georgian and Latin spellings are folded together; the six biggest cities are shown, everything else is Other Cities, empty = Without City). Keyed to the lead creation date.</p>

${group('Lead &rarr; application conversion', 'mktConv')}
  <p class="note"><b>Flow, keyed to the lead creation date.</b> The CRM does not link a lead to the application it turned into (<code>orders.crm_source_lead_id</code> is never filled), so the link is made by <b>phone number</b>: a lead is matched to every application (<code>orders</code>) whose billing-address phone (<code>addresses</code>, <code>order_billing</code>) or customer record (<code>customers.phone</code> / <code>volta_leads.customer_id</code>) carries the same number. Applications after the lead = at least one application created at or after the lead; within 30 days = created within 30 days of the lead (the last 30 days of leads are still open, so their 30-day rate is incomplete); Loans issued = one of those applications became a loan (<code>crm_order_status</code> 5 Active or 99 single payment, or <code>crm_active = 1</code>) &mdash; the lead is counted once whichever way it matched. "Already a customer" = the phone had an application before the lead (an existing customer using the form). Rates are the share of that day's / month's leads. Applications before 2026-08-31 are the rows migrated from the old CRM, whose <code>created_at</code> can be a day off; the phone match itself is exact. A lead whose applicant used another phone number is not matched, so the rates are a floor, not a ceiling. Day tables: last 7 days; month tables: all-time total.</p>
</div>
</div>
` + PAGE_END + NL;
  const li = html.indexOf('id="page-logistics"');
  if (li < 0) throw new Error('anchor not found: page-logistics');
  const si = html.slice(li).search(/<script[\s>]/);
  if (si < 0) throw new Error('anchor not found: script after page-logistics');
  html = html.slice(0, li + si) + page.replace(/^\n/, '') + html.slice(li + si);
}

// data line
const dataLine = 'var MKT_JSON = ' + JSON.stringify(payload) + ';';
if (/^(?:const|var) MKT_JSON = .*;$/m.test(html)) html = html.replace(/^(?:const|var) MKT_JSON = .*;$/m, () => dataLine);
else {
  must('const generatedAt = REPORT_JSON.generatedAt;', 'report consts');
  html = html.replace('const generatedAt = REPORT_JSON.generatedAt;', 'const generatedAt = REPORT_JSON.generatedAt;' + NL + dataLine);
}

// render code (re-injected on every run)
const JS_MARK = '/* ---------- mkt ---------- */', JS_END = '/* ---------- /mkt ---------- */';
removeBetween(JS_MARK, JS_END + NL, 'mkt js');
{
  const js = NL + JS_MARK + `
window.__registerPage(['leads'], function () {
  const M = MKT_JSON;
  const dayLabelM = d => { const [, m, day] = d.split('-').map(Number); return MONTH_NAMES[m - 1] + ' ' + day; };
  const monthLabelM = m => MONTH_NAMES[Number(m.slice(5, 7)) - 1] + ' ' + m.slice(0, 4);
  document.getElementById('mktBanner').innerHTML = '<b>Source:</b> the new CRM\\'s lead table (VoltaStoreDB: <code>volta_leads</code> &mdash; the site\\'s pre-application form), joined to <code>orders</code>, <code>addresses</code>, <code>customers</code> for conversion. Leads exist from ' + M.leadsStart + ' on (the day the form went live), history is real from day one; status is the lead\\'s <b>current</b> status (status-change history is not stored), the CRM started working leads on ' + M.cutover + '. Day tables run from ' + M.dayStart + ' to today, month tables from ' + monthLabelM(M.months[0]) + ' through the current month (MTD). Single lead source so far (<code>application_form</code>), so there is no by-source table.';

  const cellN = v => '<td>' + (v ? fmt(v) : '&ndash;') + '</td>';
  const cellP = v => '<td>' + (v ? pct(v) : '&ndash;') + '</td>';
  const exCell = (e, i) => '<td class="logi-extra' + (i === 0 ? ' logi-extra-first' : '') + '">' + (e.pct !== undefined ? (e.pct ? pct(e.pct) : '&ndash;') : (e.n ? fmt(e.n) : '&ndash;')) + '</td>';
  const rowHtml = (cls, r) => '<tr class="' + cls + '"><td>' + r.label + '</td>' + r.vals.map(r.kind === 'pct' ? cellP : cellN).join('') + (r.ex || []).map(exCell).join('') + '</tr>';
  function render(id, sec, isDay) {
    const S = isDay ? sec.day : sec.month, cols = isDay ? M.days : M.months, n = cols.length;
    const lastLabel = isDay ? dayLabelM(cols[n - 1]) : monthLabelM(cols[n - 1]);
    const heads = cols.map((c, i) => '<td>' + (isDay ? dayLabelM(c) + (i === n - 1 ? ' (today)' : '') : monthLabelM(c) + (i === n - 1 ? ' (MTD)' : '')) + '</td>').join('');
    const exHeads = (S.extraHeads || (isDay ? M.dayExtraHeads : M.monthExtraHeads)).map(h => h.replace('{last}', lastLabel));
    let h = '<tr class="logi-title"><td colspan="' + (n + 1 + exHeads.length) + '">' + sec.title + ' &mdash; by ' + (isDay ? 'day' : 'month') + '</td></tr>';
    h += '<tr class="logi-head"><td>' + sec.headLabel + '</td>' + heads + exHeads.map((x, i) => '<td class="logi-extra' + (i === 0 ? ' logi-extra-first' : '') + '">' + x + '</td>').join('') + '</tr>';
    let alt = 0;
    S.rows.forEach(r => { if (r.kind === 'pct') h += rowHtml('mkt-pct', r); else h += rowHtml((alt++ % 2) ? 'logi-light' : 'logi-white', r); });
    if (S.total) h += rowHtml('logi-total', { label: 'Total', vals: S.total.vals, ex: S.total.ex });
    (S.memos || []).forEach(r => { h += rowHtml('logi-plain', r); });
    document.getElementById(id + 'Table').querySelector('tbody').innerHTML = h;
  }
  const ids = [['mktStatus', M.status], ['mktStep', M.step], ['mktCity', M.city], ['mktConv', M.conv]];
  ids.forEach(([id, sec]) => { render(id + 'Day', sec, true); render(id + 'Month', sec, false); });
  window.mktScrollUpdaters = ids.flatMap(([id]) => [setupTopScrollSync(id + 'DayScrollTop', id + 'DayScrollBody'), setupTopScrollSync(id + 'MonthScrollTop', id + 'MonthScrollBody')]);
});
` + JS_END + NL;
  const a = '// ---- top-level page nav (grows as more reports get added) ----';
  must(a, 'nav handler');
  html = html.replace(a, js.replace(/^\n/, '') + a);
}

// nav handler line (once)
{
  const a = "  if (btn.dataset.page === 'subcategoryanalyze') subcategoryScrollUpdate();";
  must(a, 'nav updaters');
  const line = "  if (btn.dataset.page === 'leads' && window.mktScrollUpdaters) window.mktScrollUpdaters.forEach(f => f());";
  if (!html.includes(line)) html = html.replace(a, a + NL + line);
}

if (__hadCRLF) html = html.replace(/\n/g, '\r\n');
fs.writeFileSync(htmlPath, html);
console.log('html:', htmlPath, 'bytes:', html.length);
})();

// ================ Operations — Applications / Committee ================
(function () {
// Operations (Applications + Committee) for Volta_Analytics_New DB: turns the ops_*.tsv extracts (pull_ops.sh) into
// ops_data.json and injects it into the dashboard HTML (env DASH_HTML, default deals_amount_migration.html) as
// `const OPS_JSON = …;` plus the "Operations" nav group (Applications / Committee), the two page divs, a tiny CSS block
// and the render IIFE. Idempotent: every block is removed and re-injected on each run. Reuses the Logistics tab's
// logi-* classes (Volta logo palette), no new palette.
const fs = require('fs');
const path = require('path');
const CUTOVER = '2026-08-31';        // migration day: application rows carry real dates from here
const HISTORY_START = '2026-09-01';  // first status-change event in crm_activity_log (2026-09-01 08:23 UTC)
const MONTH_START = '2026-01';

function parseTsv(file) {
  let c = fs.readFileSync(path.join(__dirname, file), 'utf8');
  if (c.charCodeAt(0) === 0xFEFF) c = c.slice(1);
  const lines = c.split(/\r?\n/).filter(l => l.length);
  if (!lines.length) return [];
  const header = lines[0].split('\t');
  return lines.slice(1).map(line => { const cols = line.split('\t'); const o = {}; header.forEach((h, i) => o[h] = cols[i]); return o; });
}
const DASH = String.fromCharCode(8211);

// ---- status vocabulary. Verified from the CRM's own wording in crm_activity_log.summary ("სტატუსის შეცვლა: <name>")
// for every status that appears in the live flow; 4/5/11 from the CRM Applications page (memory); 99 = single payment
// (verified earlier against 39 legacy ids). 1 = legacy code on 3,047 migrated 2019-2024 loans (all closed; never used
// since the cutover). 3 and 14 appear only on old migrated rows and have no log wording — left unverified.
const STATUS = [
  [4,  'Pending',                               'ახალი / Pending (CRM Applications page)', true],
  [7,  'In processing',                         'დამუშავების პროცესი', true],
  [8,  'At committee',                          'კომიტეტზე გაგზავნა', true],
  [15, 'Clarification needed',                  'დასაზუსტებელია საკითხი', true],
  [16, 'Approved by committee',                 'დამტკიცებულია', true],
  [17, 'Disbursement in process',               'გაცემის პროცესი', true],
  [9,  'Approved ' + DASH + ' invoice & contract draft sent', 'დამტკიცებული, გაიგზავნა ინვოისი და ხელშეკრულების ნიმუში', true],
  [10, 'Contract sent for signing',             'ხელშეკრულება გაიგზავნა ხელმოსაწერად', true],
  [11, 'Signed',                                'ხელმოწერილია', true],
  [5,  'Active',                                'მიმდინარე (log code 1 = activation)', true],
  [1,  'Active (legacy code, migrated loans)',  'migrated 2019-2024 loans, all closed', true],
  [99, 'Single payment',                        'ერთიანი გადახდა', true],
  [6,  'Rejected',                              'უარი განვადებაზე', true],
  [12, 'Customer declined',                     'კლიენტმა უარი განაცხადა განვადებაზე', true],
  [13, 'Expired',                               'განვადების განაცხადს ვადა ამოეწურა', true],
  [14, 'Status 14 (unverified)',                'no CRM wording found; migrated rows only', false],
  [3,  'Status 3 (unverified)',                 'no CRM wording found; migrated rows only', false],
];
const LABEL = {}; STATUS.forEach(([c, l]) => LABEL[c] = l);
const label = c => LABEL[c] || ('Status ' + c + ' (unverified)');

// ---- calendars
const addDay = (d, n) => { const t = new Date(d + 'T00:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
function dayRange(a, b) { const out = []; for (let d = a; d <= b; d = addDay(d, 1)) out.push(d); return out; }
function monthRange(a, b) { const out = []; let [y, m] = a.split('-').map(Number); const [by, bm] = b.split('-').map(Number); while (y < by || (y === by && m <= bm)) { out.push(y + '-' + String(m).padStart(2, '0')); m++; if (m > 12) { m = 1; y++; } } return out; }

const queueRows = parseTsv('ops_queue.tsv');
const END = queueRows.reduce((m, r) => r.d > m ? r.d : m, CUTOVER);   // calendar end = today (pull_ops.sh END)
const DAYS = dayRange(CUTOVER, END);            // state-based day tables
const HDAYS = dayRange(HISTORY_START, END);     // log-based day tables
const MONTHS = monthRange(MONTH_START, END.slice(0, 7));
const HMONTHS = monthRange(HISTORY_START.slice(0, 7), END.slice(0, 7));
const idx = arr => { const m = {}; arr.forEach((k, i) => m[k] = i); return m; };
const DI = idx(DAYS), HDI = idx(HDAYS), MI = idx(MONTHS), HMI = idx(HMONTHS);
const zeros = arr => arr.map(() => 0);
const sumRows = (rows, n) => Array.from({ length: n }, (_, i) => rows.reduce((t, r) => t + (r.vals[i] || 0), 0));

// ---- 1. applications by application date x current status (state)
const state = parseTsv('ops_apps_state.tsv').map(r => ({ d: r.d, m: r.d.slice(0, 7), st: +r.st, uw: +r.uw, n: +r.n }));
function statusSeries(keys, ki, keyOf) {
  const by = {};
  for (const r of state) { const k = keyOf(r); if (!(k in ki)) continue; (by[r.st] ||= zeros(keys))[ki[k]] += r.n; }
  const rows = STATUS.map(([c]) => c).filter(c => by[c]).map(c => ({ code: c, label: label(c), vals: by[c] }));
  Object.keys(by).map(Number).filter(c => !LABEL[c]).forEach(c => rows.push({ code: c, label: label(c), vals: by[c] }));
  return { keys, rows, total: sumRows(rows, keys.length) };
}
const appsByStatus = { day: statusSeries(DAYS, DI, r => r.d), month: statusSeries(MONTHS, MI, r => r.m) };

// funnel by application date (state): where the applications submitted in that period stand today
const FUNNEL = [
  ['apps',     'Applications submitted',                        r => true],
  ['approved', 'Approved by committee (underwriting status 16)', r => r.uw === 16],
  ['signed',   'Signed or Active (status 11 / 5 / 1)',           r => [11, 5, 1].includes(r.st)],
  ['active',   'of which Active (status 5 / 1)',                 r => [5, 1].includes(r.st)],
  ['open',     'Still in process (4 / 7 / 8 / 15 / 16 / 17 / 9 / 10)', r => [4, 7, 8, 15, 16, 17, 9, 10].includes(r.st)],
  ['rejected', 'Rejected (status 6)',                            r => r.st === 6],
  ['declined', 'Customer declined (status 12)',                  r => r.st === 12],
  ['expired',  'Expired (status 13)',                            r => r.st === 13],
  ['other',    'Other (single payment 99 / unverified 3, 14)',   r => [99, 3, 14].includes(r.st)],
];
function funnelSeries(keys, ki, keyOf) {
  const rows = FUNNEL.map(([key, lab]) => ({ key, label: lab, vals: zeros(keys) }));
  for (const r of state) { const k = keyOf(r); if (!(k in ki)) continue; FUNNEL.forEach(([, , test], j) => { if (test(r)) rows[j].vals[ki[k]] += r.n; }); }
  return { keys, rows };
}
const funnel = { day: funnelSeries(DAYS, DI, r => r.d), month: funnelSeries(MONTHS, MI, r => r.m) };

// underwriting outcome by application date (state of crm_underwriter_status_id today)
const UWOUT = [
  ['apps', 'Applications submitted', r => true],
  ['uw16', 'Approved (16)', r => r.uw === 16],
  ['uw6',  'Rejected (6) ' + DASH + ' at committee or before it', r => r.uw === 6],
  ['uw15', 'Clarification needed (15)', r => r.uw === 15],
  ['uw0',  'No underwriting decision yet', r => r.uw === 0],
];
function uwSeries(keys, ki, keyOf) {
  const rows = UWOUT.map(([key, lab]) => ({ key, label: lab, vals: zeros(keys) }));
  for (const r of state) { const k = keyOf(r); if (!(k in ki)) continue; UWOUT.forEach(([, , test], j) => { if (test(r)) rows[j].vals[ki[k]] += r.n; }); }
  return { keys, rows };
}
const uwOutcome = { day: uwSeries(DAYS, DI, r => r.d), month: uwSeries(MONTHS, MI, r => r.m) };

// ---- 2. flow: status-change events by day (from crm_activity_log)
const flow = parseTsv('ops_flow.tsv').map(r => ({ d: r.d, m: r.d.slice(0, 7), f: +r.f || 0, t: +r.t || 0, n: +r.n, apps: +r.apps }));
// in the log, to=1 is the activation event (the order is then stored as crm_order_status 5 = Active)
// 0 = a log record without a status: 2026-09-14 has one system record for a bulk change of 6 applications ({ids, updated}, no from / to)
const FLOW_LABEL = { 0: 'Bulk system change (the log record names no status)', 1: 'Active (activated; stored as status 5)' };
function flowSeries(keys, ki, keyOf) {
  const by = {};
  for (const r of flow) { const k = keyOf(r); if (!(k in ki)) continue; (by[r.t] ||= zeros(keys))[ki[k]] += r.n; }
  const rows = STATUS.map(([c]) => c).filter(c => by[c]).map(c => ({ code: c, label: FLOW_LABEL[c] || label(c), vals: by[c] }));
  Object.keys(by).map(Number).filter(c => !LABEL[c]).forEach(c => rows.push({ code: c, label: FLOW_LABEL[c] || label(c), vals: by[c] }));
  return { keys, rows, total: sumRows(rows, keys.length) };
}
const flowByStatus = { day: flowSeries(HDAYS, HDI, r => r.d), month: flowSeries(HMONTHS, HMI, r => r.m) };

// ---- 3. committee decisions (events out of status 8) + queue stock
const queue = {};
for (const r of queueRows) (queue[r.status] ||= {})[r.d] = +r.n;
function decisionSeries(keys, ki, keyOf, lastDayOfKey) {
  const pick = (f, t) => { const v = zeros(keys); for (const r of flow) { const k = keyOf(r); if (k in ki && (f === null || r.f === f) && (t === null || r.t === t)) v[ki[k]] += r.n; } return v; };
  const approved = pick(8, 16), returned = pick(8, 15), rejected = pick(8, 6);
  const rows = [{ key: 'approved', label: 'Approved (8 ' + String.fromCharCode(8594) + ' 16)', vals: approved }, { key: 'returned', label: 'Returned for clarification (8 ' + String.fromCharCode(8594) + ' 15)', vals: returned }, { key: 'rejected', label: 'Rejected (8 ' + String.fromCharCode(8594) + ' 6)', vals: rejected }];
  const total = sumRows(rows, keys.length);
  const stock = st => keys.map(k => { const d = lastDayOfKey(k); return (queue[st] && queue[st][d]) || 0; });
  const memo = [
    { key: 'rate', label: 'Approval rate (approved / decisions)', vals: total.map((t, i) => t ? approved[i] / t : null), fmt: 'pct' },
    { key: 'sent', label: 'Sent to committee (' + String.fromCharCode(8594) + ' 8, all)', vals: pick(null, 8) },
    { key: 'resent', label: 'of which resubmitted after clarification (15 ' + String.fromCharCode(8594) + ' 8)', vals: pick(15, 8) },
    { key: 'queue8', label: 'At committee at end of period (stock, status 8)', vals: stock('8') },
    { key: 'queue15', label: 'Awaiting clarification at end of period (stock, status 15)', vals: stock('15') },
  ];
  return { keys, rows, total, memo };
}
const lastDayInMonth = m => { const ds = HDAYS.filter(d => d.slice(0, 7) === m); return ds[ds.length - 1]; };
const decisions = { day: decisionSeries(HDAYS, HDI, r => r.d, d => d), month: decisionSeries(HMONTHS, HMI, r => r.m, lastDayInMonth) };

// ---- 4. decisions per underwriter (actor of the events out of status 8)
const uw = parseTsv('ops_uw.tsv').map(r => ({ d: r.d, m: r.d.slice(0, 7), id: +r.actor_id, name: r.actor, t: +r.t, n: +r.n }));
const actors = [...new Map(uw.map(r => [r.id, r.name])).entries()].map(([id, name]) => ({ id, name, n: uw.filter(x => x.id === id).reduce((t, x) => t + x.n, 0) })).sort((a, b) => b.n - a.n);
const perUwDay = { keys: HDAYS, rows: actors.map(a => ({ label: a.name, vals: HDAYS.map(d => uw.filter(x => x.id === a.id && x.d === d).reduce((t, x) => t + x.n, 0)) })) };
perUwDay.total = sumRows(perUwDay.rows, HDAYS.length);
const cellsFor = (rows) => HMONTHS.map(m => { const dec = rows.filter(x => x.m === m); const s = t => dec.filter(x => x.t === t).reduce((a, x) => a + x.n, 0); const ap = s(16), ret = s(15), rej = s(6), all = ap + ret + rej; return { dec: all, ap, ret, rej, rate: all ? ap / all : null }; });
const perUwMonth = { keys: HMONTHS, rows: actors.map(a => ({ label: a.name, cells: cellsFor(uw.filter(x => x.id === a.id)) })), total: { label: 'Total', cells: cellsFor(uw) } };

// ---- 5. rejection reasons (→ 6): committee (from 8 / 15) by reason; all rejections by stage
const REASONS = [
  ['შეუსაბამო მონაცემები', 'Inconsistent data'], ['დასაფარია მიმდინარე', 'Existing loan must be repaid first'], ['გადახდისუუნარო', 'Insolvent'],
  ['მოვალეთა რეესტრი', "Debtors' registry"], ['ხიშნიკი', 'ხიშნიკი'], ['დუბლირებული განაცხადი', 'Duplicate application'],
  ['პროდუქციის არ ქონა', 'Product unavailable'], ['პროდუქტის არ ქონა', 'Product unavailable'], ['ვერ ვუკავშირდები', 'Cannot reach the customer'], ['შეუსაბამო მონაცემები.', 'Inconsistent data'],
];
const reasonKey = txt => { const t = (txt || '').trim(); if (!t) return '(no reason recorded)'; const hit = REASONS.find(([g]) => g === t); return hit ? (hit[0] === hit[1] ? hit[0] : hit[0] + ' / ' + hit[1]) : 'Other (free text)'; };
const reasons = parseTsv('ops_reasons.tsv').map(r => ({ d: r.d, m: r.d.slice(0, 7), f: +r.f, key: reasonKey(r.reason), n: +r.n }));
function reasonSeries(keys, ki, keyOf, filter) {
  const by = {};
  for (const r of reasons) { const k = keyOf(r); if (!(k in ki) || !filter(r)) continue; (by[r.key] ||= zeros(keys))[ki[k]] += r.n; }
  const rows = Object.entries(by).map(([lab, vals]) => ({ label: lab, vals })).sort((a, b) => (a.label.startsWith('Other') || a.label.startsWith('(no')) - (b.label.startsWith('Other') || b.label.startsWith('(no')) || b.vals.reduce((t, v) => t + v, 0) - a.vals.reduce((t, v) => t + v, 0));
  return { keys, rows, total: sumRows(rows, keys.length) };
}
const committeeReasons = { day: reasonSeries(HDAYS, HDI, r => r.d, r => r.f === 8 || r.f === 15), month: reasonSeries(HMONTHS, HMI, r => r.m, r => r.f === 8 || r.f === 15) };
const STAGE = { 4: 'from Pending (4) ' + DASH + ' screened out by sales', 7: 'from In processing (7)', 8: 'at committee (8)', 15: 'after clarification request (15)', 9: 'after approval (9)', 16: 'after approval (16)', 17: 'after approval (17)', 10: 'after approval (10)' };
function stageSeries(keys, ki, keyOf) {
  const by = {};
  for (const r of reasons) { const k = keyOf(r); if (!(k in ki)) continue; const lab = STAGE[r.f] || ('from status ' + r.f); (by[lab] ||= zeros(keys))[ki[k]] += r.n; }
  const order = Object.values(STAGE); const rows = Object.entries(by).map(([lab, vals]) => ({ label: lab, vals })).sort((a, b) => (order.indexOf(a.label) + 1 || 99) - (order.indexOf(b.label) + 1 || 99));
  return { keys, rows, total: sumRows(rows, keys.length) };
}
const rejectionsByStage = { day: stageSeries(HDAYS, HDI, r => r.d), month: stageSeries(HMONTHS, HMI, r => r.m) };

const payload = {
  cutover: CUTOVER, historyStart: HISTORY_START, monthStart: MONTH_START, end: END,
  statusLegend: STATUS.map(([code, lab, crm, verified]) => ({ code, label: lab, crm, verified })),
  appsByStatus, funnel, uwOutcome, flowByStatus, decisions, perUwDay, perUwMonth, committeeReasons, rejectionsByStage,
  generatedAt: new Date().toISOString().slice(0, 16).replace('T', ' ') + ' UTC',
};
fs.writeFileSync(path.join(__dirname, 'ops_data.json'), JSON.stringify(payload));
const last = a => a[a.length - 1];
console.log('days:', DAYS.length, '(history', HDAYS.length + ')', '| months:', MONTHS.join(','), '| apps today/MTD:', last(appsByStatus.day.total), last(appsByStatus.month.total),
  '| decisions MTD:', last(decisions.month.total), 'approved', last(decisions.month.rows[0].vals), '| underwriters:', actors.length, '| queue 8/15 today:', last(decisions.day.memo[3].vals), last(decisions.day.memo[4].vals));

// ---------------- inject into the HTML ----------------
const htmlPath = path.isAbsolute(process.env.DASH_HTML || '') ? process.env.DASH_HTML : path.join(__dirname, process.env.DASH_HTML || 'deals_amount_migration.html');
let html = fs.readFileSync(htmlPath, 'utf8');
const __hadCRLF = html.includes('\r\n'); if (__hadCRLF) html = html.replace(/\r\n/g, '\n'); // tolerate a git-checked-out CRLF file (Windows); every marker below assumes plain LF
const NL = String.fromCharCode(10);
const must = (n, what) => { if (!html.includes(n)) throw new Error('anchor not found: ' + what); };
function removeBlock(startMark, endMark, leadNl) {
  const s = html.indexOf((leadNl ? NL : '') + startMark);
  if (s < 0) return;
  const e = html.indexOf(endMark, s);
  if (e < 0) throw new Error('block end not found for ' + startMark);
  html = html.slice(0, s) + html.slice(e + endMark.length);
}

// CSS (only what the logi-* classes lack: an italic rate row)
const CSS_MARK = '/* --- ops --- */', CSS_END = '/* --- /ops --- */';
removeBlock(CSS_MARK, CSS_END, true);
const cssAnchor = '.report-scroll-top > div { height: 1px; }';
must(cssAnchor, 'css anchor');
html = html.replace(cssAnchor, cssAnchor + NL + CSS_MARK + NL + 'table.logi-table tr.ops-rate td { background: #fff; color: #1a1a34; font-style: italic; }' + NL + 'table.logi-table tr.ops-rate td:first-child { font-weight: 700; }' + NL + CSS_END);

// nav group
const NAV_START = '<!-- ops-nav-start -->', NAV_END = '<!-- ops-nav-end -->';
// static: inserted once (so the group keeps its place in the nav on later data-only rebuilds)
if (!html.includes(NAV_START)) {
const navAnchor = '  </div>' + NL + '</div>' + NL + NL + '<div class="page active" data-page="report">';
must(navAnchor, 'nav anchor');
html = html.replace(navAnchor, NAV_START + NL + `    <div class="nav-group">
      <div class="nav-group-title">Operations</div>
      <div class="nav-group-items">
        <button data-page="opsapplications">Applications</button>
        <button data-page="opscommittee">Committee</button>
      </div>
    </div>` + NL + NAV_END + NL + navAnchor);
}

// pages
const PAGE_START = '<!-- ops-page-start -->', PAGE_END = '<!-- ops-page-end -->';
removeBlock(PAGE_START, PAGE_END + NL, false);
const card = (id, extraClass) => `  <div class="report-card${extraClass ? ' ' + extraClass : ''}">
    <div class="report-scroll-top" id="${id}Top"><div></div></div>
    <div class="report-scroll" id="${id}Body"><table class="logi-table" id="${id}"><tbody></tbody></table></div>
  </div>`;
const pair = (id, title) => `  <div class="logi-group">
    <div class="logi-group-title">${title}</div>
${card(id + 'Day')}
${card(id + 'Month')}
  </div>`;
const pages = `
${PAGE_START}
<div class="page" data-page="opsapplications" id="page-opsapplications">
<div class="wrap">
  <p class="section-title">Operations &mdash; Applications</p>
  <div class="banner" id="opsAppsBanner"></div>

${pair('opsAppsStatus', 'Applications by current status')}
  <p class="note"><b>Flow, keyed to the application date</b> (<code>orders.created_at</code>, UTC calendar day like every other tab): the loan applications submitted on that day / in that month, split by the status they are in <i>today</i> (<code>orders.crm_order_status</code>) &mdash; a snapshot of where each cohort stands, not what happened on that day. Rows are the CRM statuses (legend below); the last columns give each status's share of the last day / of the current month. Month columns start at January 2026: the application rows exist for all of 2026 (migrated from the old CRM), only the status <i>history</i> is missing before September. Applications here run slightly above the Daily Mail tab for the migrated months (e.g. January 1,858 vs 1,817) because Daily Mail takes those months from the old database.</p>

${pair('opsFlow', 'Status changes ' + DASH + ' applications entering each status')}
  <p class="note"><b>Flow, keyed to the day of the status change</b>: how many status changes moved an application <i>into</i> each status that day / month, from the CRM's own audit trail (<code>crm_activity_log</code>, <code>action = 'installment.status_change'</code>, JSON <code>metadata.to</code>). An application that passes through several statuses counts once in each; one that is returned and resubmitted counts twice in the same status. The trail starts on 1 September 2026 &mdash; nothing before it exists in the new database, so the month series has only the months since then.</p>

${pair('opsFunnel', 'Funnel by application date ' + DASH + ' where the applications stand today')}
  <p class="note"><b>State, keyed to the application date</b>: of the applications submitted that day / month, how many are approved by the committee today (<code>crm_underwriter_status_id = 16</code>), signed or active (<code>crm_order_status</code> 11 / 5 / 1), still in process, rejected, declined by the customer or expired. The last column is the share of that day's / month's applications. Recent columns are still moving (the cohort is being worked); older months are settled. "Signed or Active" contains "of which Active"; the remaining rows (still in process, rejected, declined, expired, other) add up to the applications.</p>

  <p class="logi-open-title">Status codes &mdash; what was verified</p>
  <div class="table-card"><table class="logi-mini" id="opsLegend"><colgroup><col class="logi-mini-name"></colgroup><tbody></tbody></table></div>
  <p class="note">English labels are ours; the CRM wording is the exact text the CRM writes into the audit trail on each status change ("სტატუსის შეცვლა: &hellip;"), so every status that occurs in the live flow is verified from the system itself. Pending / Signed / Active are the names the CRM's Applications page shows. Codes 3 and 14 occur only on migrated rows and have no wording anywhere in the database &mdash; they are shown as unverified. Observed order of the flow: 4 &rarr; 7 &rarr; 8 &rarr; 16 &rarr; 17 &rarr; 9 &rarr; 10 &rarr; 11 &rarr; Active (log code 1, stored as 5); 8 &rarr; 15 &rarr; 8 is a return for clarification; 6 / 12 / 13 are the terminal negative outcomes.</p>
</div>
</div>
<div class="page" data-page="opscommittee" id="page-opscommittee">
<div class="wrap">
  <p class="section-title">Operations &mdash; Committee</p>
  <div class="banner" id="opsCommBanner"></div>

${pair('opsDecisions', 'Committee decisions by decision date')}
  <p class="note"><b>Flow, keyed to the decision timestamp</b> in the audit trail: every status change <i>out of</i> "At committee" (8) &mdash; Approved (&rarr; 16), Returned for clarification (&rarr; 15) or Rejected (&rarr; 6). The lime row is the total of the three; the approval rate is approved &divide; decisions. Memo rows: applications sent to the committee that day (&rarr; 8, including resubmissions after a clarification), and the <b>stock</b> at the end of the day / month &mdash; applications still sitting at the committee (status 8) or waiting for the requested clarification (status 15), reconstructed from the trail (today's figures equal the live CRM counts). <code>orders.crm_approve_date</code> is not written by the new CRM (it is NULL on 183 of 189 post-cutover approvals), so the audit-trail timestamp is the only decision date. One application can carry more than one decision (returned, then approved): 489 decisions on 426 applications so far.</p>

${pair('opsUwOutcome', 'Underwriting outcome by application date')}
  <p class="note"><b>State, keyed to the application date</b>: the applications submitted that day / month by their underwriting status <i>today</i> (<code>orders.crm_underwriter_status_id</code>: 16 approved, 15 clarification needed, 6 rejected, NULL = no decision recorded). Last column = share of that period's applications. Caution on the "Rejected (6)" row: the CRM stamps underwriting status 6 on every rejection, including the ones sales managers make before the case reaches the committee (status 4 &rarr; 6 and 7 &rarr; 6), so it is "rejected at any stage", not "rejected by the committee" &mdash; the committee's own rejections are in the decisions table above and the reasons table below.</p>

${pair('opsPerUw', 'Decisions per underwriter')}
  <p class="note"><b>Flow, keyed to the decision timestamp</b>: the same decisions out of status 8, by the CRM user who made them (audit-trail actor, joined to <code>crm_users</code>; the two people with the Underwriter role make nearly all of them, the odd sales-manager row is a case closed by sales while it sat at the committee). The day table counts decisions; the month table splits them into approved / returned / rejected with the approval rate. <code>orders.crm_underwriter_id</code> is deliberately not used: the CRM also writes it with whichever sales manager rejects a case before committee ("Underwriter assigned by deciding the case"), so it would attribute pre-committee rejections to sales staff.</p>

${pair('opsReasons', 'Committee rejection reasons')}
  <p class="note"><b>Flow, keyed to the rejection timestamp</b>: rejections made at the committee stage (from status 8, or from 15 after a clarification request) by the reason the underwriter selected &mdash; the text after "მიზეზი:" in the audit-trail summary (the same value lands in <code>orders.crm_reason</code>). Standard reasons are listed by their CRM wording with an English gloss; anything typed free-hand is "Other (free text)". Last column = share of the period's committee rejections.</p>

${pair('opsStages', 'All rejections by stage')}
  <p class="note"><b>Flow, keyed to the rejection timestamp</b>: every status change to Rejected (6), by the status the application was in when it was rejected &mdash; screened out by sales while Pending (4) or In processing (7), rejected by the committee (8) or after a clarification request (15), or cancelled after approval (16 / 17 / 9 / 10, typically duplicates). Puts the committee's rejections in proportion to the rest.</p>
</div>
</div>
${PAGE_END}`;
must('id="page-logistics"', 'logistics page');
{
  const li = html.indexOf('id="page-logistics"');
  const si = html.indexOf('<script>', li);
  if (si < 0) throw new Error('script tag after page-logistics not found');
  html = html.slice(0, si) + pages.replace(/^\n/, '') + NL + html.slice(si);
}

// data line
const dataLine = 'var OPS_JSON = ' + JSON.stringify(payload) + ';';
if (/^(?:const|var) OPS_JSON = .*;$/m.test(html)) html = html.replace(/^(?:const|var) OPS_JSON = .*;$/m, () => dataLine);
else { must('const generatedAt = REPORT_JSON.generatedAt;', 'report consts'); html = html.replace('const generatedAt = REPORT_JSON.generatedAt;', 'const generatedAt = REPORT_JSON.generatedAt;' + NL + dataLine); }

// render IIFE (no backticks / ${ inside: it lives in a template literal)
const JS_MARK = '/* ---------- ops ---------- */', JS_END = '/* ---------- /ops ---------- */';
// cleanup (2026-11-16): the tab-contents block, until it was fixed, took the newline in front of this block when it removed itself, so a
// copy of this block got glued to the text before it ("…*//* ---------- ops ---------- */"), was no longer found below and was inserted
// again on every build (3 copies in f2dd179..3eb1d98). Drop every copy that does not start a line; the normal removal takes the rest.
for (let p = html.indexOf(JS_MARK); p >= 0; ) {
  if (p > 0 && html[p - 1] !== NL) {
    const e2 = html.indexOf(JS_END, p);
    if (e2 < 0) break;
    html = html.slice(0, p) + html.slice(e2 + JS_END.length);
    p = html.indexOf(JS_MARK);
  } else p = html.indexOf(JS_MARK, p + 1);
}
removeBlock(JS_MARK, JS_END, true);
const js = `
${JS_MARK}
window.__registerPage(['opsapplications', 'opscommittee'], function () {
  const O = OPS_JSON, ARROW = String.fromCharCode(8594);
  const dayLabel = d => { const p = d.split('-').map(Number); return MONTH_NAMES[p[1] - 1] + ' ' + p[2]; };
  const monthLabel = m => MONTH_NAMES[Number(m.slice(5, 7)) - 1] + ' ' + m.slice(0, 4);
  const keyLabel = (k, i, n) => k.length === 7 ? (monthLabel(k) + (i === n - 1 ? ' (MTD)' : '')) : (dayLabel(k) + (i === n - 1 ? ' (today)' : ''));
  const shareHead = keys => (keys[keys.length - 1].length === 7 ? 'Share ' : 'Share ') + keyLabel(keys[keys.length - 1], keys.length - 1, keys.length).replace(' (MTD)', '').replace(' (today)', '');
  const num = v => (v === null || v === undefined) ? '&ndash;' : (v === 0 ? '&ndash;' : fmt(v));
  const cell = (v, f) => '<td>' + (f === 'pct' ? (v === null || v === undefined ? '&ndash;' : pct(v)) : num(v)) + '</td>';
  const exCell = (v, first) => '<td class="logi-extra' + (first ? ' logi-extra-first' : '') + '">' + (v === null || v === undefined ? '&ndash;' : pct(v)) + '</td>';
  const tbody = id => document.getElementById(id).querySelector('tbody');
  const banner = (id, txt) => { document.getElementById(id).innerHTML = txt; };

  // generic series table: rows with vals over keys; share column = each row's last value / denominator's last value
  function renderSeries(id, title, headLabel, keys, rows, opts) {
    opts = opts || {};
    const n = keys.length, denom = opts.denom || null, shareLabel = opts.shareLabel || shareHead(keys);
    const heads = keys.map((k, i) => '<td>' + keyLabel(k, i, n) + '</td>').join('') + '<td class="logi-extra logi-extra-first">' + shareLabel + '</td>';
    const rowHtml = (cls, r) => '<tr class="' + cls + '"><td>' + r.label + '</td>' + r.vals.map(v => cell(v, r.fmt)).join('') + ((r.fmt === 'pct' || r.noShare) ? '<td class="logi-extra logi-extra-first"></td>' : exCell(denom && denom[n - 1] ? (r.vals[n - 1] || 0) / denom[n - 1] : null, true)) + '</tr>';
    let h = '<tr class="logi-title"><td colspan="' + (n + 2) + '">' + title + '</td></tr><tr class="logi-head"><td>' + headLabel + '</td>' + heads + '</tr>';
    if (opts.totalFirst && opts.total) h += rowHtml('logi-total', { label: opts.totalLabel || 'Total', vals: opts.total });
    rows.forEach((r, i) => { h += rowHtml(r.fmt === 'pct' ? 'ops-rate' : (r.cls || (i % 2 ? 'logi-light' : 'logi-white')), r); });
    if (!opts.totalFirst && opts.total) h += rowHtml('logi-total', { label: opts.totalLabel || 'Total', vals: opts.total });
    (opts.memo || []).forEach(r => { h += rowHtml(r.fmt === 'pct' ? 'ops-rate' : 'logi-plain', Object.assign({ noShare: true }, r)); });
    if (!rows.length) h += '<tr class="logi-white"><td colspan="' + (n + 2) + '">No data yet.</td></tr>';
    tbody(id).innerHTML = h;
  }
  const pairRender = (id, title, headLabel, data, optsOf) => { renderSeries(id + 'Day', title + ' ' + String.fromCharCode(8212) + ' by day', headLabel, data.day.keys, data.day.rows, optsOf(data.day)); renderSeries(id + 'Month', title + ' ' + String.fromCharCode(8212) + ' by month', headLabel, data.month.keys, data.month.rows, optsOf(data.month)); };

  // banners (Georgian + English, like Logistics)
  const histTxt = 'Status history exists from ' + O.historyStart + '; application rows from January 2026. Days are UTC calendar days, as on every other tab.';
  banner('opsAppsBanner', '<b>Source:</b> the new CRM (VoltaStoreDB): <code>orders</code> = applications (<code>created_at</code> = application date, <code>crm_order_status</code> = current status), status changes from <code>crm_activity_log</code>. ' + histTxt);
  banner('opsCommBanner', '<b>Source:</b> credit committee (underwriting) decisions from the new CRM\\'s audit log (<code>crm_activity_log</code>: status 8 &rarr; 16 approved, &rarr; 15 needs clarification, &rarr; 6 rejected) and <code>orders.crm_underwriter_status_id</code>. ' + histTxt);

  // Applications page
  pairRender('opsAppsStatus', 'Applications by current status', 'Current status', O.appsByStatus, s => ({ total: s.total, denom: s.total }));
  pairRender('opsFlow', 'Applications entering each status', 'Entered status', O.flowByStatus, s => ({ total: s.total, denom: s.total, totalLabel: 'Total status changes' }));
  pairRender('opsFunnel', 'Funnel by application date', 'Stage today', O.funnel, s => ({ denom: s.rows[0].vals, shareLabel: '% of applications' }));
  {
    let h = '<tr class="logi-mini-title"><td colspan="3">CRM status codes</td></tr><tr class="logi-mini-head"><td>Label used here</td><td>Code</td><td>CRM wording / basis</td></tr>';
    O.statusLegend.forEach((s, i) => { h += '<tr class="logi-mini-data' + (i % 2 ? ' logi-mini-alt' : '') + '"><td>' + s.label + (s.verified ? '' : ' <i>(unverified)</i>') + '</td><td>' + s.code + '</td><td style="text-align:left">' + s.crm + '</td></tr>'; });
    tbody('opsLegend').innerHTML = h;
  }
  // Committee page
  pairRender('opsDecisions', 'Committee decisions', 'Decision', O.decisions, s => ({ total: s.total, denom: s.total, totalLabel: 'Total decisions', memo: s.memo }));
  pairRender('opsUwOutcome', 'Underwriting outcome by application date', 'Underwriting status today', O.uwOutcome, s => ({ denom: s.rows[0].vals, shareLabel: '% of applications' }));
  renderSeries('opsPerUwDay', 'Decisions per underwriter ' + String.fromCharCode(8212) + ' by day', 'Decided by', O.perUwDay.keys, O.perUwDay.rows, { total: O.perUwDay.total, denom: O.perUwDay.total, totalLabel: 'Total decisions' });
  {
    const P = O.perUwMonth, n = P.keys.length, cols = ['Decisions', 'Approved', 'Returned', 'Rejected', 'Approval rate'];
    let h = '<tr class="logi-title"><td colspan="' + (1 + 5 * n) + '">Decisions per underwriter ' + String.fromCharCode(8212) + ' by month</td></tr>';
    h += '<tr class="logi-sub"><td>Month</td>' + P.keys.map((k, i) => '<td colspan="5" style="text-align:center">' + keyLabel(k, i, n) + '</td>').join('') + '</tr>';
    h += '<tr class="logi-head"><td>Decided by</td>' + P.keys.map(() => cols.map((c, j) => '<td' + (j === 0 ? ' class="logi-extra-first"' : '') + '>' + c + '</td>').join('')).join('') + '</tr>';
    const rowHtml = (cls, r) => '<tr class="' + cls + '"><td>' + r.label + '</td>' + r.cells.map(c => '<td class="logi-extra-first">' + num(c.dec) + '</td><td>' + num(c.ap) + '</td><td>' + num(c.ret) + '</td><td>' + num(c.rej) + '</td><td class="logi-extra">' + (c.rate === null ? '&ndash;' : pct(c.rate)) + '</td>').join('') + '</tr>';
    P.rows.forEach((r, i) => { h += rowHtml(i % 2 ? 'logi-light' : 'logi-white', r); });
    h += rowHtml('logi-total', P.total);
    tbody('opsPerUwMonth').innerHTML = h;
  }
  pairRender('opsReasons', 'Committee rejection reasons', 'Reason', O.committeeReasons, s => ({ total: s.total, denom: s.total, totalLabel: 'Committee rejections' }));
  pairRender('opsStages', 'Rejections by stage', 'Rejected while', O.rejectionsByStage, s => ({ total: s.total, denom: s.total, totalLabel: 'All rejections' }));

  const ids = ['opsAppsStatus', 'opsFlow', 'opsFunnel', 'opsDecisions', 'opsUwOutcome', 'opsPerUw', 'opsReasons', 'opsStages'];
  window.opsScrollUpdaters = [];
  ids.forEach(id => ['Day', 'Month'].forEach(s => window.opsScrollUpdaters.push(setupTopScrollSync(id + s + 'Top', id + s + 'Body'))));
});
${JS_END}`;
const navJsAnchor = '// ---- top-level page nav (grows as more reports get added) ----';
must(navJsAnchor, 'nav handler');
html = html.replace(navJsAnchor, js.replace(/^\n/, '') + NL + navJsAnchor);
const updAnchor = "  if (btn.dataset.page === 'subcategoryanalyze') subcategoryScrollUpdate();";
must(updAnchor, 'nav updaters');
for (const pid of ['opsapplications', 'opscommittee']) {
  const line = "  if (btn.dataset.page === '" + pid + "' && window.opsScrollUpdaters) window.opsScrollUpdaters.forEach(f => f());";
  if (!html.includes(line)) html = html.replace(updAnchor, updAnchor + NL + line);
}

if (__hadCRLF) html = html.replace(/\n/g, '\r\n');
fs.writeFileSync(htmlPath, html);
console.log('html:', htmlPath, 'bytes:', html.length);
})();

// ================ Customers — Customers Analyze ================
(function () {
// Customers Analyze for Volta_Analytics_New DB: turns the cust_*.tsv extracts (pull_cust.sh) into cust_data.json and
// injects them into the dashboard HTML (env DASH_HTML, default deals_amount_migration.html) as `const CUST_JSON = …;`
// together with the "Customers" nav group, the page markup, the CSS and the render code. Idempotent: every block it adds
// sits between its own markers and is removed and re-inserted on each run. Same injection pattern as build_logistics.js.
const fs = require('fs');
const path = require('path');
const CUTOVER = '2026-08-31';

function parseTsv(file) {
  let c = fs.readFileSync(path.join(__dirname, file), 'utf8');
  if (c.charCodeAt(0) === 0xFEFF) c = c.slice(1);
  const lines = c.split(/\r?\n/).filter(l => l.length);
  if (!lines.length) return [];
  const header = lines[0].split('\t');
  return lines.slice(1).map(line => { const cols = line.split('\t'); const o = {}; header.forEach((h, i) => o[h] = cols[i]); return o; });
}
const num = v => (v === '' || v === 'NULL' || v === undefined) ? null : +v;
const isNull = v => v === '' || v === 'NULL' || v === undefined;
const strip = v => v.replace(/^\d+:/, '');          // '3:25 - 34' -> '25 - 34' (the prefix only fixes the sort order)
const sortKey = v => { const m = /^(\d+):/.exec(v); return m ? +m[1] : null; };

// city labels: the shipping-address city is Georgian; show it with the English name where known
const CITY_EN = { 'თბილისი': 'Tbilisi', 'ბათუმი': 'Batumi', 'რუსთავი': 'Rustavi', 'ქუთაისი': 'Kutaisi', 'ზუგდიდი': 'Zugdidi', 'გორი': 'Gori', 'მცხეთა': 'Mtskheta', 'ფოთი': 'Poti', 'ქობულეთი': 'Kobuleti', 'ოზურგეთი': 'Ozurgeti', 'გარდაბანი': 'Gardabani', 'ხაშური': 'Khashuri', 'სენაკი': 'Senaki', 'გურჯაანი': 'Gurjaani', 'სამტრედია': 'Samtredia', 'ბოლნისი': 'Bolnisi', 'წყალტუბო': 'Tskaltubo', 'საგარეჯო': 'Sagarejo', 'კასპი': 'Kaspi', 'ზესტაფონი': 'Zestafoni', 'თელავი': 'Telavi', 'დუშეთი': 'Dusheti', 'ახალციხე': 'Akhaltsikhe', 'მარნეული': 'Marneuli', 'ქარელი': 'Kareli', 'ლანჩხუთი': 'Lanchkhuti', 'ჭიათურა': 'Chiatura', 'ტყიბული': 'Tkibuli', 'ხონი': 'Khoni', 'ბორჯომი': 'Borjomi', 'აბაშა': 'Abasha', 'მარტვილი': 'Martvili', 'წალენჯიხა': 'Tsalenjikha', 'სიღნაღი': 'Sighnaghi', 'ლაგოდეხი': 'Lagodekhi', 'ყვარელი': 'Kvareli', 'ახმეტა': 'Akhmeta', 'ხობი': 'Khobi', 'ვანი': 'Vani', 'თერჯოლა': 'Terjola', 'საჩხერე': 'Sachkhere', 'ხარაგაული': 'Kharagauli', 'ბაღდათი': 'Baghdati', 'ონი': 'Oni', 'ამბროლაური': 'Ambrolauri', 'მესტია': 'Mestia', 'ახალქალაქი': 'Akhalkalaki', 'თეთრიწყარო': 'Tetritskaro', 'წალკა': 'Tsalka', 'დმანისი': 'Dmanisi', 'ჩხოროწყუ': 'Chkhorotsku', 'ცაგერი': 'Tsageri', 'ლენტეხი': 'Lentekhi', 'ადიგენი': 'Adigeni', 'ასპინძა': 'Aspindza', 'ნინოწმინდა': 'Ninotsminda', 'თიანეთი': 'Tianeti', 'ხელვაჩაური': 'Khelvachauri', 'ქედა': 'Keda', 'შუახევი': 'Shuakhevi', 'ხულო': 'Khulo', 'სურამი': 'Surami', 'წნორი': 'Tsnori' };
const cityLabel = v => CITY_EN[v] ? CITY_EN[v] + ' (' + v + ')' : v;
const RISK_ORDER = { Low: 1, Medium: 2, High: 3 };

// ---- dimension catalogue (labels/notes live here so the render code stays generic)
// The web application form carried these fields on ~95% of web applications from March to August 2026; the new form used
// since the 2026-08-31 cutover asks them on only a minority (~15% of September applications). Verified 2026-09-09 by month.
const FORM_NOTE = ' Present on ~95% of web applications March&ndash;August 2026; since the 31 Aug 2026 cutover the new form records it on only a minority of applications (~15% in September), so the latest month is thin.';
const DIMS = [
  { key: 'gender', title: 'Gender', head: 'Gender', unspecified: 'Unspecified', monthly: true,
    def: 'Gender as answered on the application form (<code>volta_application_data.gender</code>; migrated applications carry the old CRM value, web applications the form value); the customer account\'s gender is the fallback.' },
  { key: 'age', title: 'Age', head: 'Age band', unspecified: 'No birth date', monthly: true,
    def: 'Age from the birth date on the application form (<code>birth_date</code>; the account\'s <code>date_of_birth</code> as fallback) &mdash; never from the ID number. Customer columns = age today; the by-month table = age on the application date. Ages outside 14&ndash;100 are treated as missing.' },
  { key: 'city', title: 'Geography (city of the shipping address)', head: 'City', unspecified: 'No city', monthly: true, label: cityLabel, sort: 'count',
    def: 'City of the order\'s shipping address (<code>addresses.city</code>, <code>address_type = order_shipping</code>) &mdash; the 15 most frequent cities, the rest grouped as Other cities. The new DB has no region field.' },
  { key: 'emp', title: 'Employment status', head: 'Employment', unspecified: 'Not on the form', monthly: true, sort: 'count',
    def: 'Employment status selected on the web application form (<code>employment_status</code>: private sector / self-employed / public sector / unemployed). The field exists only on applications submitted through the web form since 12 March 2026; migrated applications do not carry it, hence "Not on the form".' + FORM_NOTE },
  { key: 'soc', title: 'Social status', head: 'Social status', unspecified: 'Not on the form', monthly: true, sort: 'count',
    def: 'Social status selected on the web application form (<code>social_status</code>: housewife / student / pensioner; left empty = none of these). On the form since 12 March 2026, like employment status.' + FORM_NOTE },
  { key: 'sal', title: 'Monthly income (declared salary, GEL)', head: 'Salary band', unspecified: 'Not on the form', monthly: true,
    def: 'Salary declared on the web application form (<code>salary</code>, a number since February 2026; for ~1,200 March&ndash;April 2026 applications a range picked from a list, mapped to the same bands). Self-declared, not verified. Migrated applications do not carry it.' + FORM_NOTE },
  { key: 'src', title: 'How the customer heard about Volta', head: 'Source', unspecified: 'Not on the form', monthly: true, sort: 'count',
    def: '"How did you hear about us" on the web application form (<code>about_us_source</code>), on the form since January 2026. "Used Volta before" is the applicant\'s own answer &mdash; compare it with the New / Returning tables, which are computed from the application history.' + FORM_NOTE },
  { key: 'risk', title: 'Risk status (CRM)', head: 'Risk status', unspecified: 'Not rated', monthly: true, sort: 'risk',
    def: 'CRM risk status of the loan (<code>orders.crm_risk_status</code>: დაბალი / low = Low, საშუალო / medium = Medium, მაღალი = High; 0 / empty = not rated). It is set when a loan is issued, so applications that never became a loan are mostly "Not rated". Customer columns use the status of the customer\'s active loan (else the latest rated loan).' },
  { key: 'pos', title: 'Job title (free text, top 15)', head: 'Job title', unspecified: 'Not on the form', monthly: false, sort: 'count',
    def: 'Job title typed on the application form (<code>position</code>, ~7,600 distinct raw values) &mdash; the 15 most frequent exact values, everything else under Other. Not clustered on purpose (spelling variants stay separate).' },
  { key: 'rating', title: 'Customer rating (CRM profile, 1&ndash;5)', head: 'Rating', unspecified: 'Not rated', monthly: false,
    def: 'Star rating on the CRM customer profile (<code>crm_customer_profile.rating</code>, migrated from the old CRM; 0 = not rated), linked to the customer through the account or the ID number. Only a small part of the base is rated &mdash; see the coverage line.' },
];

// ---- customer-level tables
const dimsRaw = parseTsv('cust_dims.tsv');
const monthRaw = parseTsv('cust_month.tsv');
const summary = parseTsv('cust_summary.tsv')[0];
const S = { customers: +summary.customers, activeCustomers: +summary.active_customers, loanCustomers: +summary.loan_customers, applications: +summary.applications, loans: +summary.loans,
  customersBeforeSeries: +summary.customers_before_series, appsBeforeSeries: +summary.apps_before_series, firstApp: summary.first_app.slice(0, 10), lastApp: summary.last_app.slice(0, 16),
  appsWithoutPid: +summary.apps_without_pid, activeLoans: +summary.active_loans, appsSinceCutover: +summary.apps_since_cutover };
const months = [...new Set(monthRaw.map(r => r.m))].sort();
const curMonth = months.at(-1);

function rowsFor(dim) {
  const rows = dimsRaw.filter(r => r.dim === dim.key);
  const mrows = monthRaw.filter(r => r.dim === dim.key);
  const mtd = {}; for (const r of mrows) if (r.m === curMonth) mtd[r.val] = (mtd[r.val] || 0) + +r.n;
  const label = v => isNull(v) ? dim.unspecified : (dim.label ? dim.label(strip(v)) : strip(v));
  let out = rows.map(r => ({ raw: r.val, label: label(r.val), all: +r.all_c, active: +r.active_c, loan: +r.loan_c, mtd: mtd[r.val] || 0, unspecified: isNull(r.val), other: r.val === 'Other cities' || r.val === 'Other' }));
  // ordering: prefixed keys by prefix; counts descending; risk Low/Medium/High; Unspecified (and Other) always last
  out.sort((a, b) => (a.unspecified - b.unspecified) || (a.other - b.other) || (dim.sort === 'risk' ? RISK_ORDER[a.raw] - RISK_ORDER[b.raw]
    : dim.sort === 'count' ? b.all - a.all : (sortKey(a.raw) ?? 0) - (sortKey(b.raw) ?? 0) || a.label.localeCompare(b.label)));
  const tot = k => out.reduce((t, r) => t + r[k], 0);
  const cov = k => { const t = tot(k); const u = out.filter(r => r.unspecified).reduce((s, r) => s + r[k], 0); return t ? (t - u) / t : 0; };
  return { rows: out, total: { all: tot('all'), active: tot('active'), loan: tot('loan'), mtd: tot('mtd') }, coverage: { all: cov('all'), active: cov('active'), mtd: cov('mtd') } };
}
function monthFor(dim) {
  const mrows = monthRaw.filter(r => r.dim === dim.key);
  const vals = rowsFor(dim).rows.map(r => r.raw);
  const rows = vals.map(v => { const vec = months.map(m => { const r = mrows.find(x => x.val === v && x.m === m); return r ? +r.n : 0; }); return { raw: v, vals: vec }; });
  // keep only rows that occur in the series (a value seen only before 2024 would be all zeros)
  const label = v => isNull(v) ? dim.unspecified : (dim.label ? dim.label(strip(v)) : strip(v));
  const kept = rows.filter(r => r.vals.some(x => x > 0)).map(r => ({ label: label(r.raw), unspecified: isNull(r.raw), vals: r.vals }));
  return { rows: kept, total: months.map((_, i) => kept.reduce((t, r) => t + r.vals[i], 0)) };
}
const dims = DIMS.map(d => ({ key: d.key, title: d.title, head: d.head, def: d.def, unspecified: d.unspecified, monthly: d.monthly, ...rowsFor(d), months: d.monthly ? monthFor(d) : null }));

// ---- new vs returning (by month and by day)
const TYPES = ['1:New', '2:Returning (earlier application only)', '3:Returning (previous loan)'];
function series(raw, keyCol) {
  const keys = [...new Set(raw.map(r => r[keyCol]))].sort();
  const pick = (t, k, col) => { const r = raw.find(x => x[keyCol] === k && x.type === t); return r ? +r[col] : 0; };
  const rows = TYPES.map(t => ({ label: strip(t), apps: keys.map(k => pick(t, k, 'n')), loans: keys.map(k => pick(t, k, 'loan_n')), active: keys.map(k => pick(t, k, 'active_n')) }));
  const sum = col => keys.map((_, i) => rows.reduce((s, r) => s + r[col][i], 0));
  return { keys, rows, total: { apps: sum('apps'), loans: sum('loans'), active: sum('active') } };
}
const newret = { month: series(parseTsv('cust_newret_month.tsv'), 'm'), day: series(parseTsv('cust_newret_day.tsv'), 'd') };

// ---- applications / loans per customer
const histRaw = parseTsv('cust_hist.tsv');
const hist = {};
for (const kind of ['apps', 'loans']) {
  const rows = histRaw.filter(r => r.kind === kind).map(r => ({ label: r.bucket, all: +r.n, active: +r.active_c })).sort((a, b) => (parseInt(a.label) || 0) - (parseInt(b.label) || 0));
  hist[kind] = { rows, total: { all: rows.reduce((t, r) => t + r.all, 0), active: rows.reduce((t, r) => t + r.active, 0) } };
}

// ---- payment behaviour (crm_customer_payment_stats)
const payRaw = parseTsv('cust_paystats.tsv');
const WORST = { 0: 'Not computed', 1: 'Max 3 days late', 2: '4 - 9 days late', 3: '10 - 30 days late', 4: '31 - 60 days late', 5: '61 - 90 days late', 6: '90+ days late' };
function payTable(metric, labelOf) {
  const rows = payRaw.filter(r => r.metric === metric).map(r => ({ raw: r.val, label: labelOf(r.val), n: +r.n })).sort((a, b) => (sortKey(a.raw) ?? +a.raw) - (sortKey(b.raw) ?? +b.raw));
  return { rows, total: rows.reduce((t, r) => t + r.n, 0) };
}
const cov = {}; for (const r of payRaw.filter(r => r.metric === 'coverage')) cov[r.val] = r.n;
const paystats = { worst: payTable('worst', v => WORST[v] || ('Bucket ' + v)), dpd: payTable('dpd', strip), ontime: payTable('ontime', strip),
  coverage: { rows: +cov.stats_rows, activeByAccount: +cov.active_customers_by_account, activeWithStats: +cov.active_customers_with_stats, from: cov.computed_from, to: cov.computed_to } };

const payload = { summary: S, months, curMonth, dims, newret, hist, paystats, cutover: CUTOVER, dayStart: newret.day.keys[0], generatedAt: new Date().toISOString().slice(0, 16).replace('T', ' ') + ' UTC' };
fs.writeFileSync(path.join(__dirname, 'cust_data.json'), JSON.stringify(payload));
console.log('customers:', S.customers, '| active:', S.activeCustomers, '| applications:', S.applications, '| months:', months[0], '..', curMonth, '| days:', newret.day.keys.length, '| dims:', dims.map(d => d.key + ':' + d.rows.length).join(' '));

// ---------------- inject into the HTML ----------------
const htmlPath = process.env.DASH_HTML ? path.resolve(process.env.DASH_HTML) : path.join(__dirname, 'deals_amount_migration.html');
let html = fs.readFileSync(htmlPath, 'utf8');
const __hadCRLF = html.includes('\r\n'); if (__hadCRLF) html = html.replace(/\r\n/g, '\n'); // tolerate a git-checked-out CRLF file (Windows); every marker below assumes plain LF
const NL = String.fromCharCode(10);
const must = (n, what) => { if (!html.includes(n)) throw new Error('anchor not found: ' + what); };
function removeBetween(startMark, endMark, what) {
  const s = html.indexOf(startMark);
  if (s < 0) return;
  const e = html.indexOf(endMark, s);
  if (e < 0) throw new Error(what + ' end marker not found');
  html = html.slice(0, s) + html.slice(e + endMark.length);
}

// CSS (only what the shared logi-* classes do not already give: the KPI strip and the coverage line)
const CSS_MARK = '/* --- cust --- */', CSS_END = '/* --- /cust --- */';
const css = `
${CSS_MARK}
.cust-kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 10px; margin: 6px 0 14px; }
.cust-kpi { background: #1a1a34; color: #c2ff00; border-radius: 10px; padding: 10px 12px; }
.cust-kpi .cust-kpi-v { font-size: 20px; font-weight: 700; color: #c2ff00; }
.cust-kpi .cust-kpi-l { font-size: 11px; color: #fff; margin-top: 2px; }
.cust-cov { color: var(--text-muted); font-size: 11.5px; margin: -4px 0 12px; font-style: italic; }
.cust-def { color: var(--text-muted); font-size: 12px; margin: 0 0 6px; }
.cust-block { margin-bottom: 18px; }
${CSS_END}`;
removeBetween(NL + CSS_MARK, NL + CSS_END, 'cust css');
must('.report-scroll-top > div { height: 1px; }', 'css anchor');
html = html.replace('.report-scroll-top > div { height: 1px; }', '.report-scroll-top > div { height: 1px; }' + css);

// nav group (added once)
if (!html.includes('data-page="customers"')) {
  const navEnd = '  </div>' + NL + '</div>' + NL + NL + '<div class="page active" data-page="report">';
  must(navEnd, 'nav end');
  html = html.replace(navEnd, `    <div class="nav-group">
      <div class="nav-group-title">Customers</div>
      <div class="nav-group-items">
        <button data-page="customers">Customers Analyze</button>
      </div>
    </div>
` + navEnd);
}

// page markup (replaced on every run)
const PAGE_START = '<!-- cust-page-start -->', PAGE_END = '<!-- cust-page-end -->';
removeBetween(NL + PAGE_START, PAGE_END + NL, 'cust page');
{
  const dimBlocks = DIMS.map(d => `
  <div class="cust-block" id="custDim_${d.key}">
    <div class="logi-group">
      <div class="logi-group-title">${d.title}</div>
      <p class="cust-def">${d.def}</p>
      <div class="table-card"><table class="logi-mini" id="custTable_${d.key}"><tbody></tbody></table></div>
      <p class="cust-cov" id="custCov_${d.key}"></p>${d.monthly ? `
      <div class="report-card">
        <div class="report-scroll-top" id="custMonth_${d.key}_Top"><div></div></div>
        <div class="report-scroll" id="custMonth_${d.key}_Body"><table class="logi-table" id="custMonthTable_${d.key}"><tbody></tbody></table></div>
      </div>` : ''}
    </div>
  </div>`).join('');
  const page = `
${PAGE_START}
<div class="page" data-page="customers" id="page-customers">
<div class="wrap">
  <p class="section-title">Customers Analyze &mdash; who applies and who borrows</p>
  <div class="banner" id="custBanner"></div>
  <div class="cust-kpis" id="custKpis"></div>
  <p class="note">Customer = a distinct person, identified by the personal ID typed on the application form, else the ID number on the customer account (together <span id="custPidCov"></span> of applications; the account id or the e-mail for the rest). Application = one <code>orders</code> row by its application date (<code>created_at</code>). Active loan = <code>crm_active = 1</code> and not a pending application. Loan = an application that became an installment or single-payment sale (<code>crm_order_status</code> 5 / 99, a closed loan, or an active one). Every table is an aggregate &mdash; no names, phones or ID numbers are stored in this page.</p>

  <div class="logi-group">
    <div class="logi-group-title">New vs returning applicants &mdash; by month</div>
    <div class="report-card">
      <div class="report-scroll-top" id="custNrMonthTop"><div></div></div>
      <div class="report-scroll" id="custNrMonthBody"><table class="logi-table" id="custNrMonthTable"><tbody></tbody></table></div>
    </div>
    <p class="note" id="custNrMonthNote"></p>
    <div class="logi-group-title">New vs returning applicants &mdash; by day</div>
    <div class="report-card">
      <div class="report-scroll-top" id="custNrDayTop"><div></div></div>
      <div class="report-scroll" id="custNrDayBody"><table class="logi-table" id="custNrDayTable"><tbody></tbody></table></div>
    </div>
    <p class="note" id="custNrDayNote"></p>
  </div>

  <div class="logi-group">
    <div class="logi-group-title">Applications and loans per customer</div>
    <div class="logi-mini-row">
      <div class="table-card"><table class="logi-mini" id="custHistApps"><tbody></tbody></table></div>
      <div class="table-card"><table class="logi-mini" id="custHistLoans"><tbody></tbody></table></div>
    </div>
    <p class="note">How many applications (left) and how many loans (right) each customer has had, all time. A customer with 0 loans applied but never borrowed. "With active loan" = customers in that bucket who have an active loan today.</p>
  </div>
${dimBlocks}
  <div class="logi-group">
    <div class="logi-group-title">Payment behaviour (CRM customer payment statistics)</div>
    <div class="logi-mini-row">
      <div class="table-card"><table class="logi-mini" id="custPayWorst"><tbody></tbody></table></div>
      <div class="table-card"><table class="logi-mini" id="custPayDpd"><tbody></tbody></table></div>
    </div>
    <div class="logi-mini-row" style="margin-top:12px">
      <div class="table-card"><table class="logi-mini" id="custPayOntime"><tbody></tbody></table></div>
      <div></div>
    </div>
    <p class="note" id="custPayNote"></p>
  </div>
  <div class="logi-group">
    <div class="logi-group-title">Payments before the first delinquency &mdash; by the month it happened (2026)</div>
    <div class="page-nav" id="custLifeDefMode" style="margin:4px 0 8px"><button type="button" data-v="cnt" class="active">Count</button><button type="button" data-v="amt">Amount (GEL)</button></div>
    <div class="report-card">
      <div class="report-scroll-top" id="custLifeDefTop"><div></div></div>
      <div class="report-scroll" id="custLifeDefBody"><table class="logi-table" id="custLifeDefTable"><tbody></tbody></table></div>
    </div>
    <p class="note" id="custLifeDefNote"></p>
  </div>
  <div class="logi-group">
    <div class="logi-group-title">Months until the installment closed &mdash; by the month it closed (2026) and closing reason</div>
    <div class="page-nav" id="custLifeCloseMode" style="margin:4px 0 6px"><button type="button" data-v="cnt" class="active">Count</button><button type="button" data-v="amt">Amount (GEL)</button></div>
    <div class="page-nav" id="custLifeCloseReason" style="margin:0 0 8px;flex-wrap:wrap"><button type="button" data-v="all" class="active">All reasons</button><button type="button" data-v="0">Paid in full</button><button type="button" data-v="1">Paid in full after a restructuring</button><button type="button" data-v="2">Written off</button><button type="button" data-v="3">Cancelled</button></div>
    <div class="report-card">
      <div class="report-scroll-top" id="custLifeCloseTop"><div></div></div>
      <div class="report-scroll" id="custLifeCloseBody"><table class="logi-table" id="custLifeCloseTable"><tbody></tbody></table></div>
    </div>
    <p class="note" id="custLifeCloseNote"></p>
  </div>
  <div class="logi-group">
    <div class="logi-group-title">Installments behind the numbers &mdash; click any number in the two tables above</div>
    <div class="lt-filters"><label>Case #<input type="search" id="custLifeSearch" placeholder="e.g. 45922"></label><span id="custLifeDrill"></span><span class="lt-filter-count" id="custLifeCount"></span></div>
    <div class="report-card">
      <div class="report-scroll-top" id="custLifeListTop"><div></div></div>
      <div class="report-scroll" id="custLifeListBody"><table class="logi-table" id="custLifeListTable"><tbody></tbody></table></div>
    </div>
    <div id="custLifeMore" style="text-align:center;margin:8px 0 16px"></div>
  </div>
</div>
</div>
${PAGE_END}`;
  // right before the first <script> after the logistics page
  const lp = html.indexOf('id="page-logistics"');
  if (lp < 0) throw new Error('page-logistics not found');
  const sp = html.indexOf('<script>', lp);
  if (sp < 0) throw new Error('script after page-logistics not found');
  html = html.slice(0, sp) + page.replace(/^\n/, '') + NL + NL + html.slice(sp);
}

// data line
const dataLine = 'var CUST_JSON = ' + JSON.stringify(payload) + ';';
if (/^(?:const|var) CUST_JSON = .*;$/m.test(html)) html = html.replace(/^(?:const|var) CUST_JSON = .*;$/m, () => dataLine);
else { must('const generatedAt = REPORT_JSON.generatedAt;', 'report consts'); html = html.replace('const generatedAt = REPORT_JSON.generatedAt;', 'const generatedAt = REPORT_JSON.generatedAt;' + NL + dataLine); }

// render code (replaced on every run)
const JS_MARK = '/* ---------- cust ---------- */', JS_END = '/* ---------- /cust ---------- */';
removeBetween(NL + JS_MARK, JS_END, 'cust js');   // the newline after JS_END stays: it is the one before the nav-handler comment
const js = `
${JS_MARK}
window.__registerPage(['customers'], function () {
  const C = CUST_JSON, S = C.summary;
  const monthLabel = m => MONTH_NAMES[Number(m.slice(5, 7)) - 1] + ' ' + m.slice(0, 4);
  const dayLabel = d => { const [, m, day] = d.split('-').map(Number); return MONTH_NAMES[m - 1] + ' ' + day; };
  const n = v => (v === null || v === undefined) ? '&ndash;' : (v ? fmt(v) : '&ndash;');
  const p = (a, b) => b ? pct(a / b) : '&ndash;';
  const curLabel = monthLabel(C.curMonth);
  document.getElementById('custBanner').innerHTML = '<b>Source:</b> the new database only (VoltaStoreDB): applications from <code>orders</code> keyed to the application date; demographics from the application form (<code>volta_application_data</code>: gender, date of birth, employment, salary, social status, source); city from the delivery address; risk and rating from the CRM; payment behavior from <code>crm_customer_payment_stats</code>. A customer = one person (identified by the ID number entered on the application); no table stores names, phone numbers or ID numbers. Monthly series from January 2024, daily series from ' + dayLabel(C.dayStart) + ' on; application timestamps are exact after the ' + C.cutover + ' cutover (new CRM), migrated dates from the old CRM before it (&plusmn;1 day possible at the day level). Web-form fields (employment, salary, social status, source) only exist from 2026 on, so older applications show &laquo;Not on the form&raquo;; from August 31 the new form only records these fields for a small share of applications (~15%), so the most recent month is thin in these tables. Identity = the ID number typed on the application; timestamps exact from the ' + C.cutover + ' cutover, migrated (&plusmn;1 day) before it. Generated ' + C.generatedAt + '.';
  document.getElementById('custPidCov').textContent = pct((S.applications - S.appsWithoutPid) / S.applications);
  document.getElementById('custKpis').innerHTML = [[S.customers, 'Customers (all time)'], [S.activeCustomers, 'With an active loan'], [S.loanCustomers, 'Ever had a loan'], [S.applications, 'Applications (all time)'], [S.loans, 'Loans (all time)'], [S.activeLoans, 'Active loans']]
    .map(([v, l]) => '<div class="cust-kpi"><div class="cust-kpi-v">' + fmt(v) + '</div><div class="cust-kpi-l">' + l + '</div></div>').join('');

  // ---- customer-level dimension tables (logi-mini)
  function renderDim(d) {
    const T = d.total;
    let h = '<tr class="logi-mini-title"><td colspan="8">' + d.title + '</td></tr>';
    h += '<tr class="logi-mini-head"><td>' + d.head + '</td><td>Customers</td><td>%</td><td>With active loan</td><td>%</td><td>Applications ' + curLabel + ' (MTD)</td><td>%</td><td>Active-loan share</td></tr>';
    d.rows.forEach((r, i) => { h += '<tr class="logi-mini-data' + (i % 2 ? ' logi-mini-alt' : '') + '"><td>' + r.label + '</td><td>' + n(r.all) + '</td><td>' + p(r.all, T.all) + '</td><td>' + n(r.active) + '</td><td>' + p(r.active, T.active) + '</td><td>' + n(r.mtd) + '</td><td>' + p(r.mtd, T.mtd) + '</td><td>' + p(r.active, r.all) + '</td></tr>'; });
    h += '<tr class="logi-mini-total"><td>Total</td><td>' + n(T.all) + '</td><td>' + p(T.all, T.all) + '</td><td>' + n(T.active) + '</td><td>' + p(T.active, T.active) + '</td><td>' + n(T.mtd) + '</td><td>' + p(T.mtd, T.mtd) + '</td><td>' + p(T.active, T.all) + '</td></tr>';
    document.getElementById('custTable_' + d.key).querySelector('tbody').innerHTML = h;
    document.getElementById('custCov_' + d.key).innerHTML = 'Coverage (share with a value): ' + pct(d.coverage.all) + ' of customers, ' + pct(d.coverage.active) + ' of active-loan customers, ' + pct(d.coverage.mtd) + ' of ' + curLabel + ' applications' + (d.coverage.all < 0.3 ? ' &mdash; <b>low coverage, read the distribution of the rated part only</b>' : '') + '.';
    if (!d.monthly) return;
    const M = d.months, k = C.months.length, last = M.total[k - 1] || 0, from12 = Math.max(0, k - 12);
    const sum12 = v => v.slice(from12).reduce((a, b) => a + b, 0), tot12 = sum12(M.total);
    const ex = (v, i) => '<td class="logi-extra' + (i === 0 ? ' logi-extra-first' : '') + '">' + v + '</td>';
    const extras = v => [p(v[k - 1], last), n(sum12(v)), p(sum12(v), tot12)].map(ex).join('');
    const heads = C.months.map((m, i) => '<td>' + monthLabel(m) + (i === k - 1 ? ' (MTD)' : '') + '</td>').join('') + ['Share ' + curLabel, 'Last 12 months', 'Share 12 m'].map(ex).join('');
    let mh = '<tr class="logi-title"><td colspan="' + (k + 4) + '">Applications by month &mdash; ' + d.title + ' (flow: applications submitted that month)</td></tr>';
    mh += '<tr class="logi-head"><td>' + d.head + '</td>' + heads + '</tr>';
    M.rows.forEach((r, i) => { mh += '<tr class="' + (i % 2 ? 'logi-light' : 'logi-white') + '"><td>' + r.label + '</td>' + r.vals.map(v => '<td>' + n(v) + '</td>').join('') + extras(r.vals) + '</tr>'; });
    mh += '<tr class="logi-total"><td>Total applications</td>' + M.total.map(v => '<td>' + n(v) + '</td>').join('') + extras(M.total) + '</tr>';
    document.getElementById('custMonthTable_' + d.key).querySelector('tbody').innerHTML = mh;
  }
  C.dims.forEach(renderDim);

  // ---- new vs returning
  function renderNr(tableId, D, labelOf, lastName) {
    const k = D.keys.length, last = D.total.apps[k - 1] || 0, lastLoan = D.total.loans[k - 1] || 0;
    const ex = (v, i) => '<td class="logi-extra' + (i === 0 ? ' logi-extra-first' : '') + '">' + v + '</td>';
    const heads = D.keys.map((x, i) => '<td>' + labelOf(x) + (i === k - 1 ? ' (' + lastName + ')' : '') + '</td>').join('') + ex('Share ' + labelOf(D.keys[k - 1]), 0);
    const row = (cls, label, vals, tot) => '<tr class="' + cls + '"><td>' + label + '</td>' + vals.map(v => '<td>' + n(v) + '</td>').join('') + ex(p(vals[k - 1], tot), 0) + '</tr>';
    let h = '<tr class="logi-title"><td colspan="' + (k + 2) + '">Applications by customer type (flow: applications submitted in the period)</td></tr>';
    h += '<tr class="logi-head"><td>Customer type</td>' + heads + '</tr>';
    D.rows.forEach((r, i) => { h += row(i % 2 ? 'logi-light' : 'logi-white', r.label, r.apps, last); });
    h += row('logi-total', 'Total applications', D.total.apps, last);
    h += '<tr class="logi-sub"><td colspan="' + (k + 2) + '">of which became a loan (same applications, by their outcome so far)</td></tr>';
    D.rows.forEach((r, i) => { h += row(i % 2 ? 'logi-light' : 'logi-white', r.label + ' &rarr; loan', r.loans, lastLoan); });
    h += row('logi-total', 'Total loans', D.total.loans, lastLoan);
    h += '<tr class="logi-plain"><td>Loan conversion, all types</td>' + D.keys.map((_, i) => '<td>' + p(D.total.loans[i], D.total.apps[i]) + '</td>').join('') + ex('', 0) + '</tr>';
    h += '<tr class="logi-plain"><td>Loan conversion, new applicants</td>' + D.keys.map((_, i) => '<td>' + p(D.rows[0].loans[i], D.rows[0].apps[i]) + '</td>').join('') + ex('', 0) + '</tr>';
    document.getElementById(tableId).querySelector('tbody').innerHTML = h;
  }
  renderNr('custNrMonthTable', C.newret.month, monthLabel, 'MTD');
  renderNr('custNrDayTable', C.newret.day, dayLabel, 'today');
  document.getElementById('custNrMonthNote').innerHTML = 'New = the person\\'s first application ever (identity = the ID number on the form). Returning (earlier application only) = had applied before but had never had a loan. Returning (previous loan) = had at least one loan before this application. Keyed to the application date (<code>orders.created_at</code>); months from Jan 2024 (' + fmt(S.appsBeforeSeries) + ' older applications back to ' + S.firstApp + ' are counted in the customer totals and in the "returning" history, not in the columns). Loan conversion = loans so far &divide; applications of that period &mdash; recent months are still converting.';
  document.getElementById('custNrDayNote').innerHTML = 'Same definitions by day, from ' + dayLabel(C.dayStart) + ' to today. Application timestamps are exact from the ' + C.cutover + ' cutover (created in the new CRM); before it they are the dates migrated from the old CRM, which can differ from the old application date by a day. By-day tables are not built for the demographic dimensions &mdash; with ~100&ndash;150 applications a day the daily split by age or city is noise; use the by-month tables above.';

  // ---- histograms
  function renderHist(tableId, H, title, head) {
    let h = '<tr class="logi-mini-title"><td colspan="5">' + title + '</td></tr><tr class="logi-mini-head"><td>' + head + '</td><td>Customers</td><td>%</td><td>With active loan</td><td>%</td></tr>';
    H.rows.forEach((r, i) => { h += '<tr class="logi-mini-data' + (i % 2 ? ' logi-mini-alt' : '') + '"><td>' + r.label + '</td><td>' + n(r.all) + '</td><td>' + p(r.all, H.total.all) + '</td><td>' + n(r.active) + '</td><td>' + p(r.active, H.total.active) + '</td></tr>'; });
    h += '<tr class="logi-mini-total"><td>Total</td><td>' + n(H.total.all) + '</td><td>' + p(H.total.all, H.total.all) + '</td><td>' + n(H.total.active) + '</td><td>' + p(H.total.active, H.total.active) + '</td></tr>';
    document.getElementById(tableId).querySelector('tbody').innerHTML = h;
  }
  renderHist('custHistApps', C.hist.apps, 'Applications per customer (all time)', 'Applications');
  renderHist('custHistLoans', C.hist.loans, 'Loans per customer (all time)', 'Loans');

  // ---- payment behaviour
  function renderPay(tableId, P, title, head) {
    let h = '<tr class="logi-mini-title"><td colspan="3">' + title + '</td></tr><tr class="logi-mini-head"><td>' + head + '</td><td>Customers</td><td>%</td></tr>';
    P.rows.forEach((r, i) => { h += '<tr class="logi-mini-data' + (i % 2 ? ' logi-mini-alt' : '') + '"><td>' + r.label + '</td><td>' + n(r.n) + '</td><td>' + p(r.n, P.total) + '</td></tr>'; });
    h += '<tr class="logi-mini-total"><td>Total</td><td>' + n(P.total) + '</td><td>' + p(P.total, P.total) + '</td></tr>';
    document.getElementById(tableId).querySelector('tbody').innerHTML = h;
  }
  const PS = C.paystats;
  renderPay('custPayWorst', PS.worst, 'Worst delinquency ever (max days late)', 'Worst bucket');
  renderPay('custPayDpd', PS.dpd, 'Currently overdue (days past due today)', 'Days past due');
  renderPay('custPayOntime', PS.ontime, 'On-time payment rate (settled instalments)', 'On-time rate');
  document.getElementById('custPayNote').innerHTML = '<b>Coverage:</b> <code>crm_customer_payment_stats</code> is a per-customer cache the new CRM computes when it opens a customer (computed ' + PS.coverage.from + ' to ' + PS.coverage.to + '), so it holds ' + fmt(PS.coverage.rows) + ' customers &mdash; ' + fmt(PS.coverage.activeWithStats) + ' of the ' + fmt(PS.coverage.activeByAccount) + ' active-loan customers with an account (' + pct(PS.coverage.activeWithStats / PS.coverage.activeByAccount) + '), and it is not a random sample (customers staff looked at). Read it as a distribution of the computed part, not of the whole book. Worst bucket = the CRM\\'s <code>worst_bucket</code> code 1&ndash;6, decoded from the <code>max_days_late</code> ranges found in each bucket (assumption: the code names the band of the worst lateness). Days past due = <code>current_dpd</code> where <code>currently_overdue = 1</code>. On-time rate = <code>on_time_rate</code>, only meaningful where at least one instalment has been settled (<code>settled_count &gt; 0</code>).';

  // ---- loan life (COLL_JSON.life, 2026-11-16): rows = the month of the EVENT in 2026 — the month an installment issued at any time fell
  // 3+ days overdue for the first time (table 1) / closed (table 2); columns = instalments paid before it / months from issue to closing
  const LF = (typeof COLL_JSON !== 'undefined' && COLL_JSON && COLL_JSON.life) || null;
  if (LF && LF.loans.dm) {
    const LL = LF.loans, MN = MONTH_NAMES, D2 = '&ndash;';
    const mLab = m => MN[Number(m.slice(5, 7)) - 1] + ' ' + m.slice(0, 4) + (m === LF.today.slice(0, 7) ? ' (MTD)' : '');
    const dLab = d => { const x = d.split('-'); return x[2] + '.' + x[1] + '.' + x[0]; };
    const RS = ['Paid in full', 'Paid in full after a restructuring', 'Written off', 'Cancelled'];
    const st = window.__custLifeState || (window.__custLifeState = { defMode: 'cnt', closeMode: 'cnt', reason: 'all', drill: null });
    let maxNp = 0, maxCm = 0;
    LL.id.forEach((_, j) => { if (LL.dm[j] !== null && LL.np[j] > maxNp) maxNp = LL.np[j]; if (LL.clm[j] !== null && LL.cm[j] !== null && LL.cm[j] > maxCm) maxCm = LL.cm[j]; });
    const fmtV = (v, mode) => v ? (mode === 'amt' ? fmt(Math.round(v)) : fmt(v)) : D2;
    const cellL = (v, t, m, c, mode) => v ? '<td class="custl-dc" data-t="' + t + '" data-m="' + m + '" data-c="' + c + '" title="Click to list these installments">' + fmtV(v, mode) + '</td>' : '<td>' + D2 + '</td>';
    const rowOf = (j, t) => t === 'def' ? LL.dm[j] : LL.clm[j];
    // which installments a cell holds: t = def | close; m = event-month index (-1 = all months); c = column (instalments paid / months)
    const inCell = (j, t, m, c, reason) => {
      const r = rowOf(j, t);
      if (r === null || (m >= 0 && r !== m)) return false;
      if (t === 'def') return LL.np[j] === +c;
      return LL.cm[j] === +c && (reason === 'all' || LL.cr[j] === +reason);
    };
    const renderLifeTable = (t) => {
      const isDef = t === 'def', mode = isDef ? st.defMode : st.closeMode, reason = isDef ? 'all' : st.reason;
      const cols = Array.from({ length: (isDef ? maxNp : maxCm) + 1 }, (_, i) => String(i));
      const acc = {};
      LL.id.forEach((_, j) => {
        const r = rowOf(j, t); if (r === null) return;
        const c = String(isDef ? LL.np[j] : LL.cm[j]);
        if (!isDef && (LL.cm[j] === null || (reason !== 'all' && LL.cr[j] !== +reason))) return;
        for (const m of [r, -1]) { const k = m + '|' + c; const a = acc[k] || (acc[k] = [0, 0]); a[0]++; a[1] += LL.amt[j]; }
      });
      const g = (m, c) => { const a = acc[m + '|' + c]; return a ? (mode === 'amt' ? a[1] : a[0]) : 0; };
      let h = '<tr class="logi-title"><td colspan="' + (cols.length + 1) + '">' + (isDef ? 'Installments that fell 3+ days overdue for the first time in the month, by how many instalments they had paid' : 'Installments that closed in the month, by how many months after the issue' + (reason === 'all' ? '' : ' &mdash; ' + RS[+reason])) + ' (' + (mode === 'amt' ? 'loan amount, GEL' : 'count') + ')</td></tr>';
      h += '<tr class="logi-sub"><td></td><td colspan="' + cols.length + '">' + (isDef ? 'Instalments paid before the first delinquency' : 'Months from the issue to the closing') + '</td></tr>';
      h += '<tr class="logi-head"><td>' + (isDef ? 'Fell overdue in' : 'Closed in') + '</td>' + cols.map(c => '<td>' + c + '</td>').join('') + '</tr>';
      LF.months.forEach((m, i) => { h += '<tr class="' + (i % 2 ? 'logi-light' : 'logi-white') + '"><td>' + mLab(m) + '</td>' + cols.map(c => cellL(g(i, c), t, i, c, mode)).join('') + '</tr>'; });
      h += '<tr class="logi-total"><td>Total</td>' + cols.map(c => cellL(g(-1, c), t, -1, c, mode)).join('') + '</tr>';
      document.getElementById(isDef ? 'custLifeDefTable' : 'custLifeCloseTable').querySelector('tbody').innerHTML = h;
    };
    document.getElementById('custLifeDefNote').innerHTML = '<b>How it is counted.</b> Each row is a month of 2026 and holds every installment &mdash; <b>whenever it was issued</b> &mdash; that fell <b>3+ days overdue for the first time</b> in that month. Payments cover the <b>regular instalments</b> in date order (the same waterfall as Collections Monthly: the principal part of each payment, reversed payments excluded). <b>The down payment is not counted</b> &mdash; neither its schedule row (month 0, or the first row when it equals the advance) nor the advance payment itself. 1&ndash;2 days late is a buffer (payments posted late), as in the overdue-bucket entries. The column is how many instalments it had paid before that: <b>0</b> = it missed its first regular instalment. Amount = the loan amount. Click any number for the installments behind it.';
    document.getElementById('custLifeCloseNote').innerHTML = '<b>How it is counted.</b> Each row is a month of 2026 and holds every installment &mdash; <b>whenever it was issued</b> &mdash; that closed in that month (paid off, written off or cancelled); the column is the whole calendar months from its issue day to the closing day (<b>0</b> = closed within its first month). Closing day = the CRM&rsquo;s close date, or the last payment day where the migration left the date empty. <b>Reasons:</b> paid in full; <b>paid in full after a restructuring</b> (restructured before it was paid off &mdash; a restructuring itself never closes an installment, it keeps the same case with a new schedule); written off (closed with debt left); cancelled after signing. Amount = the loan amount. Click any number for the installments behind it.';
    renderLifeTable('def'); renderLifeTable('close');

    // ---- the list behind any number: oldest event first
    let rows = [], shown = 300;
    const paintL = () => {
      let t = '<tr class="logi-title"><td colspan="11">Installments behind the selected number &mdash; oldest first</td></tr><tr class="logi-head"><td>Case #</td><td>Issued</td><td>Loan amount &#8382;</td><td>Term (instalments)</td><td>Paid before 1st delinquency</td><td>First delinquency (3rd day)</td><td>Overdue then &#8382;</td><td>Closed on</td><td>Months to close</td><td>Closing reason</td><td>Status</td></tr>';
      rows.slice(0, shown).forEach((j, k) => {
        const np = LL.np[j], cr = LL.cr[j];
        t += '<tr class="' + (k % 2 ? 'logi-light' : 'logi-white') + '"><td>' + LL.id[j] + '</td><td>' + dLab(LL.is[j]) + '</td><td>' + (LL.amt[j] ? fmt(LL.amt[j]) : D2) + '</td><td>' + (LL.term[j] || D2) + '</td>'
          + '<td>' + (np === null ? D2 : np === -1 ? 'not delinquent' : fmt(np)) + '</td><td>' + (LL.dd[j] ? dLab(LL.dd[j]) : D2) + '</td><td>' + (LL.dod[j] ? fmt(LL.dod[j]) : D2) + '</td>'
          + '<td>' + (LL.cd[j] ? dLab(LL.cd[j]) : D2) + '</td><td>' + (LL.cm[j] === null ? D2 : fmt(LL.cm[j])) + '</td><td>' + (cr >= 0 ? RS[cr] : D2) + '</td><td>' + (cr >= 0 ? 'Closed' : 'Open') + '</td></tr>';
      });
      document.getElementById('custLifeListTable').querySelector('tbody').innerHTML = t;
      const left = rows.length - shown;
      document.getElementById('custLifeMore').innerHTML = left > 0 ? '<button type="button" style="padding:6px 14px;border:1px solid var(--border);border-radius:8px;background:var(--page);color:var(--text-primary);cursor:pointer">Show ' + fmt(Math.min(left, 900)) + ' more (' + fmt(left) + ' not shown)</button>' : '';
      document.getElementById('custLifeCount').textContent = st.drill ? fmt(rows.length) + ' installments' : 'click a number above';
    };
    const applyL = () => {
      const D = st.drill, q = document.getElementById('custLifeSearch').value.trim();
      if (D) {
        const key = D.t === 'def' ? LL.dd : LL.cd;
        rows = LL.id.map((_, j) => j).filter(j => inCell(j, D.t, D.m, D.c, D.r) && (!q || String(LL.id[j]).indexOf(q) >= 0))
          // oldest first (user, 2026-11-16: 'თარიღის ზრდის მიხედვით, ჯერ ძველები შემდეგ ახლები'): event date, then issue date, then case number
          .sort((a, b) => (key[a] < key[b] ? -1 : key[a] > key[b] ? 1 : LL.is[a] < LL.is[b] ? -1 : LL.is[a] > LL.is[b] ? 1 : LL.id[a] - LL.id[b]));
      } else rows = q ? LL.id.map((_, j) => j).filter(j => String(LL.id[j]).indexOf(q) >= 0) : [];
      const colName = D ? (D.t === 'def' ? 'fell overdue after ' + D.c + ' paid instalments' : 'closed after ' + D.c + ' months' + (D.r === 'all' ? '' : ' &middot; ' + RS[+D.r])) : '';
      document.getElementById('custLifeDrill').innerHTML = D ? '<span class="collr-drill">' + (D.m >= 0 ? mLab(LF.months[D.m]) : 'All months of 2026') + ' &middot; ' + colName + ' <button type="button" title="Clear">&times;</button></span>' : '';
      shown = 300; paintL();
    };
    window.__custLifeApply = applyL;
    window.__custLifeRender = renderLifeTable;
    window.__custLifeMore = () => { shown += 900; paintL(); };
    const grp = document.getElementById('custLifeDefTable').closest('.page');
    if (!grp.__lifeWired) {
      grp.__lifeWired = true;
      grp.addEventListener('click', e => {
        const td = e.target.closest('td.custl-dc');
        if (td) {
          const S = window.__custLifeState;
          S.drill = { t: td.getAttribute('data-t'), m: +td.getAttribute('data-m'), c: td.getAttribute('data-c'), r: td.getAttribute('data-t') === 'close' ? S.reason : 'all' };
          window.__custLifeApply();
          const f = document.getElementById('custLifeSearch').closest('.lt-filters'); if (f) f.scrollIntoView({ behavior: 'smooth', block: 'start' });
          return;
        }
        const b = e.target.closest('#custLifeDefMode button, #custLifeCloseMode button, #custLifeCloseReason button');
        if (b) {
          const S = window.__custLifeState, nav = b.parentElement, v = b.getAttribute('data-v');
          nav.querySelectorAll('button').forEach(x => x.classList.toggle('active', x === b));
          if (nav.id === 'custLifeDefMode') { S.defMode = v; window.__custLifeRender('def'); }
          else if (nav.id === 'custLifeCloseMode') { S.closeMode = v; window.__custLifeRender('close'); }
          else { S.reason = v; window.__custLifeRender('close'); }
          return;
        }
        if (e.target.closest('#custLifeDrill button')) { window.__custLifeState.drill = null; window.__custLifeApply(); return; }
        if (e.target.closest('#custLifeMore button') && window.__custLifeMore) window.__custLifeMore();
      });
      document.getElementById('custLifeSearch').addEventListener('input', () => window.__custLifeApply && window.__custLifeApply());
    }
    applyL();
  }

  window.custScrollUpdaters = [setupTopScrollSync('custNrMonthTop', 'custNrMonthBody'), setupTopScrollSync('custNrDayTop', 'custNrDayBody'),
    setupTopScrollSync('custLifeDefTop', 'custLifeDefBody'), setupTopScrollSync('custLifeCloseTop', 'custLifeCloseBody'), setupTopScrollSync('custLifeListTop', 'custLifeListBody')]
    .concat(C.dims.filter(d => d.monthly).map(d => setupTopScrollSync('custMonth_' + d.key + '_Top', 'custMonth_' + d.key + '_Body')));
});
// the loan-life tables read COLL_JSON: on the live page re-render Customers once the Collections data has streamed in
(function () {
  const prev = window.__onLiveSection;
  if (typeof prev !== 'function' || prev.__custLife) return;
  const f = function (key) { prev(key); if (key === 'coll' && window.__forceRenderPage) window.__forceRenderPage('customers'); };
  f.__custLife = true;
  window.__onLiveSection = f;
})();
${JS_END}`;
must('// ---- top-level page nav (grows as more reports get added) ----', 'nav handler');
html = html.replace('// ---- top-level page nav (grows as more reports get added) ----', js.replace(/^\n/, '') + NL + '// ---- top-level page nav (grows as more reports get added) ----');
must("  if (btn.dataset.page === 'subcategoryanalyze') subcategoryScrollUpdate();", 'nav updaters');
if (!html.includes("btn.dataset.page === 'customers'")) html = html.replace("  if (btn.dataset.page === 'subcategoryanalyze') subcategoryScrollUpdate();", "  if (btn.dataset.page === 'subcategoryanalyze') subcategoryScrollUpdate();" + NL + "  if (btn.dataset.page === 'customers' && window.custScrollUpdaters) window.custScrollUpdaters.forEach(f => f());");

if (__hadCRLF) html = html.replace(/\n/g, '\r\n');
fs.writeFileSync(htmlPath, html);
console.log('html:', htmlPath, 'bytes:', html.length);
})();

// ================ Collections — Collections Analyze ================
(function () {
// Collections Analyze for Volta_Analytics_New DB: turns the coll_*.tsv extracts (pull_coll.sh) into coll_data.json and
// injects it into the dashboard HTML (env DASH_HTML, default deals_amount_migration.html) as `const COLL_JSON = …;`,
// together with the "Collections" nav group, the page markup, a small CSS block and the render IIFE. Idempotent:
// every block is removed and re-injected on each run. Modelled on build_logistics.js.
const fs = require('fs');
const path = require('path');
const CUTOVER = '2026-08-31';
const MSTART = '2023-01';

function parseTsv(file) {
  let c = fs.readFileSync(path.join(__dirname, file), 'utf8');
  if (c.charCodeAt(0) === 0xFEFF) c = c.slice(1);
  const lines = c.split(/\r?\n/).filter(l => l.length);
  if (!lines.length) return [];
  const header = lines[0].split('\t');
  return lines.slice(1).map(line => { const cols = line.split('\t'); const o = {}; header.forEach((h, i) => o[h] = cols[i]); return o; });
}
const num = v => (v === '' || v === 'NULL' || v === undefined) ? null : +v;
const r2 = v => Math.round(v * 100) / 100;

// ---- calendars: days = cutover .. last day in the overdue series (today); months = MSTART .. current month
const odRows = parseTsv('coll_od_rows.tsv'), odLoans = parseTsv('coll_od_loans.tsv');
const days = [...new Set(odRows.map(r => r.d))].sort();
const today = days.at(-1);
const months = [];
for (let m = MSTART; m <= today.slice(0, 7); ) { months.push(m); let [y, mo] = m.split('-').map(Number); mo++; if (mo > 12) { mo = 1; y++; } m = y + '-' + String(mo).padStart(2, '0'); }
const zeros = n => Array.from({ length: n }, () => 0);
const dIdx = {}; days.forEach((d, i) => dIdx[d] = i);
const mIdx = {}; months.forEach((m, i) => mIdx[m] = i);

// ---- overdue portfolio (stock, end of day)
const BUCKETS = [[1, '1–3 days'], [2, '4–10 days'], [3, '11–30 days'], [4, '31–60 days'], [5, '61–90 days'], [6, '90+ days']];
const od = { days, buckets: BUCKETS.map(([, l]) => l), rowsByBucket: BUCKETS.map(() => zeros(days.length)), amtByBucket: BUCKETS.map(() => zeros(days.length)),
  rows: zeros(days.length), amt: zeros(days.length), amtActive: zeros(days.length), amtLegacy: zeros(days.length), rowsActive: zeros(days.length), rowsLegacy: zeros(days.length),
  loansByWb: BUCKETS.map(() => zeros(days.length)), loans: zeros(days.length), loansActive: zeros(days.length), loansLegacy: zeros(days.length), pm: {} };
for (const r of odRows) {
  const i = dIdx[r.d], b = +r.b - 1, rows = +r.rows_od, amt = +r.amt, act = r.act === '1';
  od.rowsByBucket[b][i] += rows; od.amtByBucket[b][i] += amt; od.rows[i] += rows; od.amt[i] += amt;
  if (act) { od.amtActive[i] += amt; od.rowsActive[i] += rows; } else { od.amtLegacy[i] += amt; od.rowsLegacy[i] += rows; }
}
const pmRows = parseTsv('coll_pm.tsv');
const pmName = {}; for (const p of pmRows) pmName[p.pm] = p.name;
for (const r of odLoans) {
  const i = dIdx[r.d], b = +r.wb - 1, loans = +r.loans, amt = +r.amt, act = r.act === '1';
  od.loansByWb[b][i] += loans; od.loans[i] += loans; if (act) od.loansActive[i] += loans; else od.loansLegacy[i] += loans;
  const pm = od.pm[r.pm] ||= { name: pmName[r.pm] || ('PM ' + r.pm), loans: zeros(days.length), amt: zeros(days.length), amt90: zeros(days.length), loans90: zeros(days.length) };
  pm.loans[i] += loans; pm.amt[i] += amt; if (+r.wb === 6) { pm.amt90[i] += amt; pm.loans90[i] += loans; }
}
for (const k of Object.keys(od)) if (Array.isArray(od[k]) && typeof od[k][0] === 'number') od[k] = od[k].map(r2);
for (const b of od.amtByBucket) b.forEach((v, i) => b[i] = r2(v));
for (const p of Object.values(od.pm)) { p.amt = p.amt.map(r2); p.amt90 = p.amt90.map(r2); }
// month-end view of the same stock: the last day of each calendar month present in the day series (cutover month = 31 Aug, current month = today)
const monthEnds = []; const seen = {};
for (let i = days.length - 1; i >= 0; i--) { const m = days[i].slice(0, 7); if (!seen[m]) { seen[m] = true; monthEnds.unshift({ m, d: days[i], i }); } }
od.monthEnds = monthEnds;

// ---- New entries into the overdue buckets (2026-11-16, user: "ვადაგადაცილების კალათებში ახალ ჩავარდნილების რაოდენობა და თანხა.
// ბუფერულ ზონად აიღე ორი დღის ვადაგადაცილება, რადგან ეს ბუღალტრული გატარებების დაგვიანებით შეიძლება იყოს გამოწვეული. დანარჩენი ყველა
// შეიყვანე განვადების და მსესხებლის მონაცემებით"). coll_od_new.tsv: one row per loan x day it fell into a bucket (1-2 days late =
// buffer, so the first bucket is exactly 3 days = newly delinquent); amount = the loan's overdue amount that day. Counted by day and
// by month, plus a case list with the loan's facts (coll_loan_info.tsv) and where it stands today (coll_restr_state.tsv, as in
// Restructured Installments). Borrower data is NOT here: the private Artifact copy adds var LOAN_PII (build_funnel.js).
// Kept identical to NewDbColl's odNew (PHP twin, from its reconstructOverdue()).
const NEWB = ['3 days (newly delinquent)', '4–10 days', '11–30 days', '31–60 days', '61–90 days', '90+ days'];
const odNew = (() => {
  if (!fs.existsSync(path.join(__dirname, 'coll_od_new.tsv'))) return null;
  const ent = parseTsv('coll_od_new.tsv');
  const rd = f => fs.existsSync(path.join(__dirname, f)) ? parseTsv(f) : [];
  const info = new Map(rd('coll_loan_info.tsv').map(r => [String(+r.id), r]));
  const state = new Map(rd('coll_restr_state.tsv').map(r => [String(+r.id), r]));
  const DAY = 864e5, dn = s => Math.round(Date.parse(s + 'T00:00:00Z') / DAY), tday = dn(today);
  const nowOf = id => {   // 0 closed, 1 on time, 2 1-29, 3 30-89, 4 90+, 5 cancelled, 6 unknown (same rule as Restructured Installments)
    const s = state.get(id);
    if (!s) return { b: 6, dpd: null, od: null, out: null };
    if (+s.st === 18) return { b: 5, dpd: null, od: 0, out: 0 };
    if (s.act !== '1') return { b: 0, dpd: null, od: 0, out: 0 };
    const fu = (s.first_unpaid && s.first_unpaid !== 'NULL') ? dn(s.first_unpaid) : null, dpd = fu === null ? 0 : Math.max(0, tday - fu);
    return { b: dpd === 0 ? 1 : dpd < 30 ? 2 : dpd < 90 ? 3 : 4, dpd, od: r2(+s.od_amt || 0), out: r2(+s.outstanding || 0) };
  };
  const mList = [];
  // from the month of the first possible entry (the cutover day has no day before it, so entries start the day after)
  for (let m = (days[1] || today).slice(0, 7); m <= today.slice(0, 7); ) { mList.push(m); let [y, mo] = m.split('-').map(Number); mo++; if (mo > 12) { mo = 1; y++; } m = y + '-' + String(mo).padStart(2, '0'); }
  const mI = Object.fromEntries(mList.map((m, i) => [m, i]));
  const day = { cnt: NEWB.map(() => zeros(days.length)), amt: NEWB.map(() => zeros(days.length)) };
  const month = { cnt: NEWB.map(() => zeros(mList.length)), amt: NEWB.map(() => zeros(mList.length)) };
  const items = [], itI = {}, pms = [], pmI = {};
  const intern = (arr, idx, v) => (idx[v] !== undefined ? idx[v] : (idx[v] = arr.push(v) - 1));
  const list = { id: [], d: [], b: [], dpd: [], amt: [], issued: [], loan: [], term: [], inst: [], it: [], pm: [], nb: [], ndpd: [], nod: [], nout: [] };
  for (const r of ent) {
    const i = dIdx[r.d], b = +r.b - 1; if (i === undefined || b < 0) continue;
    const cents = Math.round(+r.amt * 100), mi = mI[r.d.slice(0, 7)];
    day.cnt[b][i]++; day.amt[b][i] += cents; month.cnt[b][mi]++; month.amt[b][mi] += cents;
    const id = String(+r.installment_id), f = info.get(id) || {}, st = nowOf(id);
    const v = x => (x === undefined || x === null || x === 'NULL' || x === '') ? null : +x;
    list.id.push(+id); list.d.push(r.d); list.b.push(b); list.dpd.push(+r.dpd); list.amt.push(cents / 100);
    list.issued.push(f.issued && f.issued !== 'NULL' ? f.issued : null); list.loan.push(v(f.amount)); list.term.push(v(f.term)); list.inst.push(v(f.inst));
    list.it.push(intern(items, itI, (f.items && f.items !== 'NULL') ? String(f.items).replace(/\\\\/g, '\\') : ''));
    list.pm.push(intern(pms, pmI, (f.pm_name && f.pm_name !== 'NULL') ? f.pm_name.trim() : ''));
    list.nb.push(st.b); list.ndpd.push(st.dpd); list.nod.push(st.od); list.nout.push(st.out);
  }
  for (const g of [day, month]) g.amt = g.amt.map(a => a.map(c => c / 100));
  return { buckets: NEWB, months: mList, day, month, items, pms, list };
})();
if (odNew) console.log('new overdue entries:', odNew.list.id.length, '| newly delinquent (3 days):', odNew.day.cnt[0].reduce((a, b) => a + b, 0));

// ---- cash collected (flow) by payment date, day + month, with scheduled dues on the same key
const PAYK = ['n', 'loans', 'amt', 'prin', 'pen', 'adv', 'bog', 'tbc', 'tbcpay', 'other'];
function paySeries(rows, keys, idx) {
  const s = {}; for (const k of PAYK) s[k] = zeros(keys.length);
  for (const r of rows) { const i = idx[r[keys === days ? 'd' : 'm']]; if (i === undefined) continue; for (const k of PAYK) s[k][i] += +r[k]; }
  for (const k of PAYK) s[k] = s[k].map(r2);
  return s;
}
const payDay = paySeries(parseTsv('coll_pay_day.tsv'), days, dIdx), payMonth = paySeries(parseTsv('coll_pay_month.tsv'), months, mIdx);
const dueDayRows = parseTsv('coll_due_day.tsv'), dueMonthRows = parseTsv('coll_due_month.tsv');
const DUEK = ['rows_due', 'amt', 'loans', 'ontime_rows', 'ontime_amt', 'late_rows', 'late_amt', 'open_rows', 'open_amt'];
function dueSeries(rows, keys, idx, keyName) {
  const s = {}; for (const k of DUEK) s[k] = zeros(keys.length);
  for (const r of rows) { const i = idx[r[keyName]]; if (i === undefined) continue; for (const k of DUEK) if (r[k] !== undefined) s[k][i] += +r[k]; }
  for (const k of DUEK) s[k] = s[k].map(r2);
  return s;
}
const dueDay = dueSeries(dueDayRows, days, dIdx, 'd'), dueMonth = dueSeries(dueMonthRows, months, mIdx, 'm');
// due-date performance is only knowable for due dates since the cutover: month view = the day rows summed per month
const perfMonths = [...new Set(days.map(d => d.slice(0, 7)))];
const perfMonth = {}; for (const k of DUEK) perfMonth[k] = zeros(perfMonths.length);
dueDayRows.forEach(r => { const i = perfMonths.indexOf(r.d.slice(0, 7)); if (i < 0) return; for (const k of DUEK) perfMonth[k][i] += +r[k]; });
for (const k of DUEK) perfMonth[k] = perfMonth[k].map(r2);
const reversed = { n: zeros(days.length), amt: zeros(days.length), nMonth: zeros(months.length), amtMonth: zeros(months.length) };
for (const r of parseTsv('coll_reversed.tsv')) { const i = dIdx[r.d], j = mIdx[r.d.slice(0, 7)]; if (i !== undefined) { reversed.n[i] += +r.n; reversed.amt[i] += +r.amt; } if (j !== undefined) { reversed.nMonth[j] += +r.n; reversed.amtMonth[j] += +r.amt; } }

// ---- collections activity (flow), long format -> metric series by day and by month (months present in the day window)
const actRows = parseTsv('coll_activity.tsv');
const activity = { days, months: perfMonths, metrics: {} };
for (const r of actRows) {
  const m = activity.metrics[r.metric] ||= { day: zeros(days.length), month: zeros(perfMonths.length), amtDay: zeros(days.length), amtMonth: zeros(perfMonths.length) };
  const i = dIdx[r.d], j = perfMonths.indexOf(r.d.slice(0, 7)); if (i === undefined) continue;
  m.day[i] += +r.n; m.amtDay[i] += +r.amt; if (j >= 0) { m.month[j] += +r.n; m.amtMonth[j] += +r.amt; }
}

// ---- today's snapshots
const todayI = days.length - 1;
const pm = pmRows.map(p => ({ pm: p.pm, name: p.name, activeLoans: +p.active_loans, openLoans: +p.open_loans, outstanding: +p.outstanding,
  odLoans: od.pm[p.pm] ? od.pm[p.pm].loans[todayI] : 0, odAmt: od.pm[p.pm] ? od.pm[p.pm].amt[todayI] : 0, od90Amt: od.pm[p.pm] ? od.pm[p.pm].amt90[todayI] : 0 }));
const status = parseTsv('coll_status.tsv').map(r => ({ id: +r.sid, name: r.name, loans: +r.loans, outstanding: +r.outstanding, odLoans: +r.od_loans, odAmt: +r.od_amt }));
const CPS_LABEL = { 0: 'Never overdue / not scored', 1: '1–3 days', 2: '4–10 days', 3: '11–30 days', 4: '31–60 days', 5: '61–90 days', 6: '90+ days' };
const cps = parseTsv('coll_cps.tsv').map(r => ({ wb: +r.wb, label: CPS_LABEL[+r.wb] || ('Bucket ' + r.wb), customers: +r.customers, curOd: +r.cur_od, onTimeRate: num(r.on_time_rate), avgDaysLate: num(r.avg_days_late),
  promisesMade: +r.promises_made, promisesKept: +r.promises_kept, promisesBroken: +r.promises_broken, totalPaid: +r.total_paid, penaltyPaid: +r.penalty_paid, computedAt: r.computed_at }));
const meta = {}; for (const r of parseTsv('coll_meta.tsv')) meta[r.t] = +r.n;

// ---- Collections Monthly (sub-tab "collmonthly"): monthly collections by component and by overdue stage at the moment of
// payment, plus KPIs against the month-start portfolio. Per loan, cumulative payments (principal part; reversed and the
// placeholder row excluded) are matched against the cumulative schedule: on a payment day the loan is overdue by
// (day - due date of the oldest instalment earlier payments had not covered). Same method as the marketing "Collections SMS"
// deck. PHP twin: NewDbColl::monthly() in src/NewDbReport.php — keep the two in step.
function collMonthly(schedRows, payRows, orderRows, todayStr, firstMonth) {
  const DAY = 86400000, dn = s => Math.round(Date.parse(s + 'T00:00:00Z') / DAY);
  const BK = ['current', 'd1_4', 'd5_10', 'd11_20', 'd21_30', 'd31_60', 'd61_90', 'd90'];
  const bucket = d => d <= 0 ? 'current' : d <= 4 ? 'd1_4' : d <= 10 ? 'd5_10' : d <= 20 ? 'd11_20' : d <= 30 ? 'd21_30' : d <= 60 ? 'd31_60' : d <= 90 ? 'd61_90' : 'd90';
  const lowerBound = (arr, v) => { let lo = 0, hi = arr.length; while (lo < hi) { const m = (lo + hi) >> 1; if (arr[m] < v) lo = m + 1; else hi = m; } return lo; };
  // complete months only: firstMonth .. the month before today's
  const months = []; const curM = todayStr.slice(0, 7);
  for (let m = firstMonth; m < curM; ) { months.push(m); let [y, mo] = m.split('-').map(Number); mo++; if (mo > 12) { mo = 1; y++; } m = y + '-' + String(mo).padStart(2, '0'); }
  const mI = {}; months.forEach((m, i) => mI[m] = i);
  const starts = months.map(m => dn(m + '-01'));
  const ends = months.map((m, i) => i + 1 < months.length ? starts[i + 1] : dn(curM + '-01'));
  const sched = new Map();
  for (const r of schedRows) { let s = sched.get(r.installment_id); if (!s) sched.set(r.installment_id, s = { due: [], req: [], run: 0 }); s.run += +r.schedule_amount; s.due.push(dn(r.schedule_date)); s.req.push(s.run); }
  const order = new Map(); for (const r of orderRows) order.set(r.id, r);
  const ratioOf = id => { const s = sched.get(id), o = order.get(id); const tot = s ? s.run : 0; return (o && +o.price > 0 && tot > 0) ? Math.min(1, +o.price / tot) : 1; };
  const z = () => months.map(() => 0);
  const M = { total: z(), adv: z(), pr: z(), pen: z() }; for (const b of BK) M[b] = z();
  M.cPri = z(); const payers = months.map(() => new Set()), payersOd = months.map(() => new Set());
  const hist = new Map();   // loan -> { d: [day], c: [cumulative coverage after that day] }
  let i = 0;
  while (i < payRows.length) {
    const lid = payRows[i].installment_id; let j = i; while (j < payRows.length && payRows[j].installment_id === lid) j++;
    const s = sched.get(lid), o = order.get(lid), cust = o && o.cid && o.cid !== '0' ? o.cid : 'O' + lid, ratio = ratioOf(lid);
    let paid = 0; const h = { d: [], c: [] };
    let k = i;
    while (k < j) {
      const day = payRows[k].payment_date; let e = k; while (e < j && payRows[e].payment_date === day) e++;
      const d = dn(day);
      let dpd = 0;
      if (s) { const q = lowerBound(s.req, paid + 0.01); if (q < s.req.length && s.due[q] < d) dpd = d - s.due[q]; }
      const mi = mI[day.slice(0, 7)];
      for (let p = k; p < e; p++) {
        const r = payRows[p], amt = +r.amount, pr = +r.pr, pen = +r.pen, adv = +r.adv;
        const isAdv = r.src === 'advance' || (adv > 0 && Math.abs(adv - amt) < 0.01);   // down payment taken at issue
        if (mi !== undefined) {
          M.total[mi] += amt;
          if (isAdv) M.adv[mi] += amt;
          else { const b = bucket(dpd); M.pr[mi] += pr; M.pen[mi] += pen; M[b][mi] += amt; M.cPri[mi] += pr * ratio; payers[mi].add(cust); if (b !== 'current') payersOd[mi].add(cust); }
        }
        paid += pr > 0 ? pr : (pen > 0 ? 0 : amt);
      }
      h.d.push(d); h.c.push(paid);
      k = e;
    }
    hist.set(lid, h);
    i = j;
  }
  // month-start portfolio over issued installment loans (crm_order_status 1/5/11) with a schedule
  const P = { n: z(), tot: z(), pri: z(), od: z(), odp: z(), nOd: z(), rec: z(), cured: z() };
  const today = dn(todayStr);
  for (const o of orderRows) {
    if (!['1', '5', '11'].includes(o.st)) continue;
    const s = sched.get(o.id); if (!s || !o.issued || o.issued === 'NULL') continue;
    const issued = dn(o.issued), h = hist.get(o.id) || { d: [], c: [] }, tot = s.run, ratio = ratioOf(o.id);
    let close = null;
    if (o.act !== '1') { const q = lowerBound(h.c, tot - 0.01); close = q < h.c.length ? h.d[q] : (o.cd && o.cd !== 'NULL' ? dn(o.cd) : (h.d.length ? h.d[h.d.length - 1] : null)); }
    const paidBefore = D => { const q = lowerBound(h.d, D); return q > 0 ? h.c[q - 1] : 0; };
    months.forEach((m, mi) => {
      const D = starts[mi];
      if (issued >= D || (close !== null && close < D)) return;
      const paid = paidBefore(D), out = Math.max(0, tot - paid);
      if (out <= 0.005) return;
      const q = lowerBound(s.due, D), over = Math.max(0, (q > 0 ? s.req[q - 1] : 0) - paid);
      P.n[mi]++; P.tot[mi] += out; P.pri[mi] += out * ratio;
      if (over > 0.005) {
        P.nOd[mi]++; P.od[mi] += over; P.odp[mi] += over * ratio;
        const got = Math.max(0, paidBefore(Math.min(ends[mi], today + 1)) - paid);
        P.rec[mi] += Math.min(over, got); if (got >= over - 0.01) P.cured[mi]++;
      }
    });
  }
  const out = { months, today: todayStr };
  for (const [key, arr] of Object.entries(M)) out[key] = arr.map(r2);
  out.payers = payers.map(s => s.size); out.payersOd = payersOd.map(s => s.size);
  for (const [key, arr] of Object.entries(P)) out['p_' + key] = arr.map(r2);
  return out;
}
const collm = collMonthly(parseTsv('collm_sched.tsv'), parseTsv('collm_pays.tsv'), parseTsv('collm_orders.tsv'), process.env.COLLM_TODAY || today, '2026-01');   // COLLM_TODAY: test hook for a build on older extracts
console.log('collections monthly:', collm.months[0], '->', collm.months.at(-1), '| collections', collm.months.map((m, i) => Math.round(collm.total[i] - collm.adv[i])).join(','));

// ---- Restructured Installments (sub-tab "collrestr", 2026-11-16, user: "რესტრუქტურიზებული სესხების დაიდენტიფიცირება — ისეთების,
// რომლებიც ვერ იხდიდნენ და ახალი გრაფიკი გაუკეთდათ"; "კომენტარში ... 'ახალი გრაფიკი' ... მიანიშნებს რესტრუქტურიზაციაზე").
// Two sources, joined at the CRM switch (legacy comments end 2026-08-31 21:54, the first CRM request is 2026-09-01 09:14):
//  * 2026-09-01 on — crm_restructure_requests, status approved (coll_restr_new.tsv): month = the approval day; "in arrears" =
//    the schedule it replaced still had instalments due before the request day (arrears_amt > 0) — 62% of them; the rest are
//    mostly payment-date moves the customer asked for (salary day changed), which the CRM files the same way.
//  * before — coll_restr_legacy.tsv, FROZEN (committed, built once on 2026-11-16 from crm_activity_log legacy.comment): the old
//    system wrote "განვადების ახალი გრაფიკი" each time it generated a schedule. The first one sits at disbursement (within 3 days
//    of the sale on 13,054 of 14,939 cases), so only a LATER one (> 7 days after the case's first) is a rebuilt schedule, plus
//    the old status "სტატუსის შეცვლა :ახალი გრაფიკი" (src status). Rebuilds of the same case within 7 days = one restructuring.
//    "In arrears" (arrears = 1) = an overdue-reminder SMS ("გიფიქსირდებათ"), a collection status (negotiating / payment promise)
//    or a penalty mentioned in that case's comments in the 30 days before — 36% / 48% before a rebuild vs 0-1% before the
//    disbursement schedule, which is what makes the rebuild a restructuring signal. Kept only for issued loans (1/5/11/18) and
//    more than 7 days after the sale (earlier ones were quote re-dos, not restructurings): 2,865 restructurings of 1,431 loans.
//    The file also keeps the evidence shown in the list's "Identified by" column: the comment's exact time (at), the date of the
//    case's first "ახალი გრაფიკი" comment (first_d, the sale), and the latest arrears signal before it (sig sms/status/penalty, sig_d).
//  * Position today (coll_restr_state.tsv): the loan's CURRENT schedule — closed / cancelled (18) / days late = today - its
//    oldest unpaid due row (0 = on time). Each restructuring is counted in its month, so a loan restructured twice is in two
//    rows; the "loans" counts and the snapshot count each loan once. Kept identical to NewDbColl::restructured() (PHP twin).
function collRestructured(legacyRows, newRows, stateRows, todayStr) {
  const DAY = 864e5, dn = s => Math.round(Date.parse(s + 'T00:00:00Z') / DAY), today = dn(todayStr);
  const r2 = v => Math.round(v * 100) / 100;
  const state = new Map();
  for (const r of stateRows) state.set(String(+r.id), r);
  const BUCKETS = ['closed', 'ontime', 'd1_29', 'd30_89', 'd90', 'cancelled', 'other'];
  const nowOf = id => {
    const s = state.get(id);
    if (!s) return { b: 6, dpd: null, out: null, od: null };
    const out = r2(+s.outstanding || 0), od = r2(+s.od_amt || 0);
    if (+s.st === 18) return { b: 5, dpd: null, out: 0, od: 0 };
    if (s.act !== '1') return { b: 0, dpd: null, out: 0, od: 0 };
    const fu = (s.first_unpaid && s.first_unpaid !== 'NULL') ? dn(s.first_unpaid) : null;
    const dpd = fu === null ? 0 : Math.max(0, today - fu);
    return { b: dpd === 0 ? 1 : dpd < 30 ? 2 : dpd < 90 ? 3 : 4, dpd, out, od };
  };
  const ev = [];
  const SIG = { sms: 1, status: 2, penalty: 3 };
  for (const r of legacyRows) ev.push({ id: String(+r.case_id), d: r.d, src: r.src === 'status' ? 1 : 0, arr: +r.arrears ? 1 : 0, arrAmt: null, months: null, outAt: null,
    at: r.at || null, fd: r.first_d || null, sk: SIG[r.sig] || 0, sd: r.sig_d || null, rq: null, rd: null });
  for (const r of newRows) ev.push({ id: String(+r.installment_id), d: r.d, src: 2, arr: +r.arrears_amt > 0 ? 1 : 0, arrAmt: r2(+r.arrears_amt || 0), months: +r.months || null, outAt: r2(+r.outstanding || 0),
    at: null, fd: null, sk: 0, sd: null, rq: +r.id, rd: r.req_d });
  ev.sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : (+a.id) - (+b.id)));
  // the how-many-th restructuring of its loan (user, 2026-11-16: "ერთზე მეტჯერ ... ცალკე სვეტად"): 2+ = a repeat
  const nth = {};
  for (const e of ev) e.n = nth[e.id] = (nth[e.id] || 0) + 1;
  // periods: whole years before 2025, then every month from 2025-01 to today's month
  const periods = [];
  const firstYear = ev.length ? +ev[0].d.slice(0, 4) : 2025;
  for (let y = firstYear; y < 2025; y++) periods.push(String(y));
  for (let y = 2025, m = 1; y * 100 + m <= +todayStr.slice(0, 4) * 100 + +todayStr.slice(5, 7); m === 12 ? (y++, m = 1) : m++) periods.push(y + '-' + String(m).padStart(2, '0'));
  const pIdx = Object.fromEntries(periods.map((p, i) => [p, i]));
  const periodOf = d => (d < '2025-01' ? d.slice(0, 4) : d.slice(0, 7));
  const P = { events: [], rep: [], arr: [], arrAmt: [], outAt: [], crm: [], loans: [] };
  for (const k of Object.keys(P)) P[k] = periods.map(() => 0);
  const now = BUCKETS.map(() => periods.map(() => 0));
  const loanSets = periods.map(() => new Set());
  const list = { id: [], n: [], d: [], src: [], arr: [], arrAmt: [], months: [], outAt: [], b: [], dpd: [], out: [], at: [], fd: [], sk: [], sd: [], rq: [], rd: [] };
  for (const e of ev) {
    const i = pIdx[periodOf(e.d)]; if (i === undefined) continue;
    const st = nowOf(e.id);
    P.events[i]++; if (e.n > 1) P.rep[i]++; P.arr[i] += e.arr; loanSets[i].add(e.id);
    if (e.src === 2) { P.crm[i]++; P.arrAmt[i] += e.arrAmt; P.outAt[i] += e.outAt; }
    now[st.b][i]++;
    list.id.push(+e.id); list.n.push(e.n); list.d.push(e.d); list.src.push(e.src); list.arr.push(e.arr); list.arrAmt.push(e.arrAmt); list.months.push(e.months);
    list.outAt.push(e.outAt); list.b.push(st.b); list.dpd.push(st.dpd); list.out.push(st.out);
    list.at.push(e.at); list.fd.push(e.fd); list.sk.push(e.sk); list.sd.push(e.sd); list.rq.push(e.rq); list.rd.push(e.rd);
  }
  P.loans = loanSets.map(s => s.size);
  P.arrAmt = P.arrAmt.map(r2); P.outAt = P.outAt.map(r2);
  // today's snapshot: every loan ever restructured, once, at its current position
  const loans = [...new Set(ev.map(e => e.id))];
  const snap = { loans: loans.length, multi: 0, by: BUCKETS.map(() => 0), out: 0, od: 0, outActive: 0 };
  const cnt = {}; for (const e of ev) cnt[e.id] = (cnt[e.id] || 0) + 1;
  for (const id of loans) {
    if (cnt[id] > 1) snap.multi++;
    const st = nowOf(id); snap.by[st.b]++;
    if (st.b >= 1 && st.b <= 4) { snap.outActive += st.out; snap.od += st.od; }
  }
  snap.outActive = r2(snap.outActive); snap.od = r2(snap.od); delete snap.out;
  return { today: todayStr, crmFrom: '2026-09-01', buckets: BUCKETS, periods, ...P, now, total: { events: ev.length, loans: loans.length }, snap, list };
}
const restr = fs.existsSync(path.join(__dirname, 'coll_restr_new.tsv'))
  ? collRestructured(parseTsv('coll_restr_legacy.tsv'), parseTsv('coll_restr_new.tsv'), parseTsv('coll_restr_state.tsv'), process.env.COLLM_TODAY || today) : null;
if (restr) console.log('restructured:', restr.total.events, 'restructurings of', restr.total.loans, 'loans | today: active', restr.snap.by.slice(1, 5).reduce((a, b) => a + b, 0), '30+ late', restr.snap.by[3] + restr.snap.by[4]);

// ---- Loan life (2026-11-16, user, Customers Analyze > 6. Risk and payment behaviour): "რამდენი გადახდის შემდეგ ჯდება ვადაგადაცილებაში
// განვადება ... რამდენი თვის შემდეგ იხურება განვადება ... ჩაშლილი ... რაოდენობრივად და თანხობრივად". Per installment issued at any time:
//  * first delinquency — the Collections Monthly waterfall over the REGULAR instalments (month > 0, no down-payment row; advance payments
//    excluded — 2026-11-16 fix) in date order, coverage = principal part,
//    or the amount when the payment carries neither principal nor penalty; reversed payments excluded): the first instalment still not
//    covered 3 days after its due date (1-2 days late = buffer, as in the overdue-bucket entries). np = how many instalments (month > 0)
//    came before it, i.e. were paid; -1 = not delinquent so far; null = cancelled (18) or no schedule. Only instalments whose 3rd day
//    has passed are judged.
//  * closing — closed = cancelled (18) or no longer active; date = crm_close_date, or, where the migration left it empty / impossible
//    (none, 1970, before the issue day), the last payment day; reason 0 paid in full (close type 1 or none), 1 paid in full after a
//    restructuring (one before the close day, old-system comment or CRM request — see Restructured Installments), 2 written off (type
//    2), 3 cancelled (18); -1 still open. cm = whole calendar months from the issue day to the close day.
// Amount = the loan amount (base_grand_total). PHP twin: NewDbColl::loanLife().
function loanLife(schedRows, payRows, orderRows, restrRows, todayStr, firstMonth) {
  const DAY = 864e5, dn = s => Math.round(Date.parse(s + 'T00:00:00Z') / DAY), ds = d => new Date(d * DAY).toISOString().slice(0, 10), today = dn(todayStr);
  const r2 = v => Math.round(v * 100) / 100;
  const months = [];
  for (let m = firstMonth; m <= todayStr.slice(0, 7); ) { months.push(m); let [y, mo] = m.split('-').map(Number); mo++; if (mo > 12) { mo = 1; y++; } m = y + '-' + String(mo).padStart(2, '0'); }
  const mI = Object.fromEntries(months.map((m, i) => [m, i]));
  const sched = new Map();
  // the down payment is NOT a payment here (user, 2026-11-16: 'ავანსი გადახდების რაოდენობად ხომ არ ჩათვალე'): the schedule is the regular
  // instalments only and advance payments (same rule as collMonthly) do not cover them. The down-payment row is the month-0 row — or, on
  // loans that have none (5.2K, mostly migrated), the FIRST row when its amount equals the loan's advance payment (2.75K: e.g. 20 GEL, then
  // 45 a month). Otherwise an unpaid down-payment row read as a first-instalment default, and the advance paid instalment 1.
  const isAdvPay = r => r.src === 'advance' || (+r.adv > 0 && Math.abs(+r.adv - +r.amount) < 0.01);
  const advAmts = new Map();
  for (const r of payRows) if (isAdvPay(r)) { const a = advAmts.get(r.installment_id) || []; a.push(+r.amount); advAmts.set(r.installment_id, a); }
  const raw = new Map();
  for (const r of schedRows) { let a = raw.get(r.installment_id); if (!a) raw.set(r.installment_id, a = []); a.push(r); }
  for (const [id, rows] of raw) {
    const hasM0 = rows.some(r => +r.month <= 0), adv = advAmts.get(id) || [];
    rows.forEach((r, k) => {
      if (+r.month <= 0) return;
      if (!hasM0 && k === 0 && adv.some(a => Math.abs(a - +r.schedule_amount) < 0.01)) return;
      let s = sched.get(id); if (!s) sched.set(id, s = { due: [], req: [], mon: [], run: 0 });
      s.run += +r.schedule_amount; s.due.push(dn(r.schedule_date)); s.req.push(s.run); s.mon.push(+r.month);
    });
  }
  const hist = new Map();
  { let cur = null, h = null, paid = 0, lastDay = null;
    for (const r of payRows) {
      if (r.installment_id !== cur) { cur = r.installment_id; h = { d: [], c: [] }; hist.set(cur, h); paid = 0; lastDay = null; }
      const amt = +r.amount, pr = +r.pr, pen = +r.pen;
      if (!isAdvPay(r)) paid += pr > 0 ? pr : (pen > 0 ? 0 : amt);
      const d = dn(r.payment_date);
      if (d === lastDay) h.c[h.c.length - 1] = paid; else { h.d.push(d); h.c.push(paid); lastDay = d; }
    } }
  const paidBy = (h, x) => { if (!h) return 0; let lo = 0, hi = h.d.length; while (lo < hi) { const m = (lo + hi) >> 1; if (h.d[m] <= x) lo = m + 1; else hi = m; } return lo > 0 ? h.c[lo - 1] : 0; };
  const restrFirst = new Map();
  for (const r of restrRows) { const id = String(+r.id), d = dn(r.d); if (!restrFirst.has(id) || d < restrFirst.get(id)) restrFirst.set(id, d); }
  const monthsBetween = (a, b) => { const [ya, ma, da] = a.split('-').map(Number), [yb, mb, db] = b.split('-').map(Number); return Math.max(0, (yb - ya) * 12 + (mb - ma) - (db < da ? 1 : 0)); };
  // rows = the month of the EVENT (user, 2026-11-16: "ნებისმიერ პერიოდში გაცემული განვადება, რომელიც იმ კონკრეტულ თვეში დაიხურა ... იგივე
  // პრინციპი მეორე დეშბორდზეც"): dm = the month an installment issued at ANY time first fell 3+ days overdue, clm = the month it closed;
  // only installments with either event in the months shown are kept
  const L = { id: [], is: [], dm: [], clm: [], amt: [], term: [], np: [], dd: [], dod: [], cr: [], cm: [], cd: [] };
  for (const o of orderRows) {
    if (!['1', '5', '11', '18'].includes(o.st) || !o.issued || o.issued === 'NULL') continue;
    const s = sched.get(o.id), h = hist.get(o.id);
    let np = null, dd = null, dod = null;
    if (o.st !== '18' && s) {
      np = -1;
      let paidRows = 0;
      for (let k = 0; k < s.due.length; k++) {
        if (s.due[k] + 3 >= today) break;
        const cov = paidBy(h, s.due[k] + 3);
        if (cov < s.req[k] - 0.01) { np = paidRows; dd = ds(s.due[k] + 3); dod = r2(s.req[k] - cov); break; }
        paidRows++;
      }
    }
    let cr = -1, cm = null, cd = null;
    if (o.st === '18' || o.act === '0') {
      const okCd = o.cd && o.cd !== 'NULL' && o.cd >= o.issued && o.cd >= '2019-01-01' ? o.cd : null;
      cd = o.st === '18' ? (o.cd && o.cd !== 'NULL' ? o.cd : null) : (okCd || (h && h.d.length ? ds(h.d[h.d.length - 1]) : null));
      if (o.st === '18') cr = 3; else if (o.ct === '2') cr = 2; else { const rf = restrFirst.get(o.id); cr = (rf !== undefined && cd && rf <= dn(cd)) ? 1 : 0; }
      cm = cd ? monthsBetween(o.issued, cd) : null;
    }
    const dm = dd ? mI[dd.slice(0, 7)] : undefined, clm = cd ? mI[cd.slice(0, 7)] : undefined;
    if (dm === undefined && clm === undefined) continue;
    L.id.push(+o.id); L.is.push(o.issued); L.dm.push(dm === undefined ? null : dm); L.clm.push(clm === undefined ? null : clm); L.amt.push(r2(+o.price || 0)); L.term.push(s ? s.mon.length : null);
    L.np.push(np); L.dd.push(dd); L.dod.push(dod); L.cr.push(cr); L.cm.push(cm); L.cd.push(cd);
  }
  return { from: firstMonth, today: todayStr, months, loans: L };
}
const life = loanLife(parseTsv('collm_sched.tsv'), parseTsv('collm_pays.tsv'), parseTsv('collm_orders.tsv'),
  [...(fs.existsSync(path.join(__dirname, 'coll_restr_legacy.tsv')) ? parseTsv('coll_restr_legacy.tsv').map(r => ({ id: r.case_id, d: r.d })) : []),
   ...(fs.existsSync(path.join(__dirname, 'coll_restr_new.tsv')) ? parseTsv('coll_restr_new.tsv').map(r => ({ id: r.installment_id, d: r.d })) : [])],
  process.env.COLLM_TODAY || today, '2026-01');   // 2026 only (user, 2026-11-16: 'მხოლოდ 2026 წელი დატოვე თვეებად')
console.log('loan life:', life.loans.id.length, 'installments with an event from', life.from, '| ever delinquent:', life.loans.np.filter(v => v !== null && v >= 0).length, '| closed:', life.loans.cr.filter(v => v >= 0).length);

const payload = { cutover: CUTOVER, mstart: MSTART, today, days, months, od, odNew, payDay, payMonth, dueDay, dueMonth, perfMonths, perfMonth, reversed, activity, pm, status, cps, meta,
  monthly: collm, restr, life, generatedAt: new Date().toISOString().slice(0, 16).replace('T', ' ') + ' UTC' };
fs.writeFileSync(path.join(__dirname, 'coll_data.json'), JSON.stringify(payload));
console.log('days:', days.length, days[0], '->', today, '| months:', months.length, '| overdue today: rows', od.rows.at(-1), 'amt', od.amt.at(-1), 'loans', od.loans.at(-1),
  '| collected today', payDay.amt.at(-1), '| month cols', months.at(-1), payMonth.amt.at(-1), '| activity metrics', Object.keys(activity.metrics).length, '| pm', pm.length, 'status', status.length, 'cps', cps.length);

// ---------------- inject into the HTML ----------------
const htmlPath = process.env.DASH_HTML ? path.resolve(process.env.DASH_HTML) : path.join(__dirname, 'deals_amount_migration.html');
let html = fs.readFileSync(htmlPath, 'utf8');
const __hadCRLF = html.includes('\r\n'); if (__hadCRLF) html = html.replace(/\r\n/g, '\n'); // tolerate a git-checked-out CRLF file (Windows); every marker below assumes plain LF
const NL = String.fromCharCode(10);
const must = (n, what) => { if (!html.includes(n)) throw new Error('anchor not found: ' + what); };
// idempotence: both marks are matched WITH their leading newline and the trailing newline after the end mark is kept, so a
// remove + re-insert leaves the surrounding lines byte-identical (same convention as build_logistics.js)
function removeBetween(startMark, endMark, what) {
  const s = html.indexOf(NL + startMark);
  if (s < 0) return;
  const e = html.indexOf(NL + endMark, s);
  if (e < 0) throw new Error(what + ' end marker not found');
  html = html.slice(0, s) + html.slice(e + (NL + endMark).length);
}

// CSS — only what the logi-* classes do not already give us (KPI strip + mini-table grid); every rule sets background AND colour
const CSS_MARK = '/* --- coll --- */', CSS_END = '/* --- /coll --- */';
const css = `
${CSS_MARK}
.coll-kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 10px; margin: 8px 0 14px; }
.coll-kpi { background: #1a1a34; color: #c2ff00; border-radius: 10px; padding: 10px 12px; }
.coll-kpi .coll-kpi-label { color: #fff; font-size: 11px; font-weight: 600; opacity: .85; }
.coll-kpi .coll-kpi-value { color: #c2ff00; font-size: 20px; font-weight: 700; font-variant-numeric: tabular-nums; margin-top: 2px; }
.coll-kpi .coll-kpi-sub { color: #fff; font-size: 11px; opacity: .8; margin-top: 2px; }
.coll-mini-row { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; }
@media (max-width: 900px) { .coll-mini-row { grid-template-columns: 1fr; } }
.coll-sub-title { color: var(--text-primary); font-weight: 700; font-size: 13px; margin: 10px 0 -4px; }
#collToc { background: var(--surface-1); color: var(--text-primary); border: 1px solid var(--border); border-radius: 10px; padding: 12px 14px; margin: 4px 0 18px; }
#collToc .coll-toc-head { color: var(--text-primary); font-weight: 700; font-size: 13px; margin-bottom: 8px; }
#collToc .coll-toc-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 10px; }
#collToc .coll-toc-card { background: var(--page); color: var(--text-primary); border: 1px solid var(--border); border-radius: 8px; padding: 9px 11px; }
#collToc .coll-toc-title { color: var(--text-primary); font-weight: 700; font-size: 12.5px; }
#collToc .coll-toc-desc { color: var(--text-secondary); font-size: 11.5px; line-height: 1.45; margin: 3px 0 7px; }
#collToc .coll-toc-links a { display: inline-block; color: var(--text-primary); background: transparent; font-size: 12px; font-weight: 600; margin-right: 12px; text-decoration: underline dotted; text-underline-offset: 3px; cursor: pointer;  }
#page-collections .coll-top { float: right; color: var(--text-muted); background: transparent; font-size: 11px; font-weight: 600; text-decoration: none; cursor: pointer; }
#page-collections .coll-sub-title[id^="collSec"] { scroll-margin-top: 12px; }
#collrMainTable td.collr-dc, #collOdNewDayTable td.colln-dc, #collOdNewMonthTable td.colln-dc { cursor: pointer; }
#custLifeDefTable td.custl-dc, #custLifeCloseTable td.custl-dc { cursor: pointer; }
#custLifeDefTable td.custl-dc:hover, #custLifeCloseTable td.custl-dc:hover { text-decoration: underline dotted; text-underline-offset: 3px; box-shadow: inset 0 0 0 2px var(--series-a-soft); }
#collOdNewMonthTable .colln-pct { color: var(--rpt-muted); font-style: italic; font-weight: 400; font-size: 11px; }
#collOdNewDayTable td.colln-dc:hover, #collOdNewMonthTable td.colln-dc:hover { text-decoration: underline dotted; text-underline-offset: 3px; box-shadow: inset 0 0 0 2px var(--series-a-soft); }
#collrMainTable td.collr-dc:hover { text-decoration: underline dotted; text-underline-offset: 3px; box-shadow: inset 0 0 0 2px var(--series-a-soft); }
.collr-drill { display: inline-flex; align-items: center; gap: 8px; background: #1a1a34; color: #c2ff00; border-radius: 999px; padding: 4px 5px 4px 12px; font-size: 12px; font-weight: 600; }
.collr-drill button { border: 0; background: #c2ff00; color: #1a1a34; border-radius: 50%; width: 20px; height: 20px; cursor: pointer; font-weight: 700; line-height: 20px; padding: 0; }
${CSS_END}`;
removeBetween(CSS_MARK, CSS_END, 'coll css');
must('.report-scroll-top > div { height: 1px; }', 'css anchor');
html = html.replace('.report-scroll-top > div { height: 1px; }', '.report-scroll-top > div { height: 1px; }' + css);

// nav group
const NAV_START = '<!-- coll-nav-start -->', NAV_END = '<!-- coll-nav-end -->';
// static: inserted once (so the group keeps its place in the nav on later data-only rebuilds)
if (!html.includes(NAV_START)) {
  const navAnchor = '  </div>' + NL + '</div>' + NL + NL + '<div class="page active" data-page="report">';
  must(navAnchor, 'nav anchor');
  html = html.replace(navAnchor, `    ${NAV_START}
    <div class="nav-group">
      <div class="nav-group-title">Collections</div>
      <div class="nav-group-items">
        <button data-page="collections">Collections Analyze</button>
        <button data-page="collmonthly">Collections Monthly</button>
      </div>
    </div>
    ${NAV_END}
` + navAnchor);
}
// the Collections Monthly button joined the group later: add it to a nav that was inserted before it existed
if (!html.includes('<button data-page="collmonthly">')) {
  const btn = '        <button data-page="collections">Collections Analyze</button>' + NL;
  must(btn, 'Collections Analyze nav button');
  html = html.replace(btn, btn + '        <button data-page="collmonthly">Collections Monthly</button>' + NL);
}

// the Restructured Installments button (2026-11-16; renamed from Restructured Loans the same day, user): after Collections Monthly, added once
if (!html.includes('<button data-page="collrestr">')) {
  const btn = '        <button data-page="collmonthly">Collections Monthly</button>' + NL;
  must(btn, 'Collections Monthly nav button');
  html = html.replace(btn, btn + '        <button data-page="collrestr">Restructured Installments</button>' + NL);
}
html = html.replace('<button data-page="collrestr">Restructured Loans</button>', () => '<button data-page="collrestr">Restructured Installments</button>');   // a page built before the rename

// page
const PAGE_START = '<!-- coll-page-start -->', PAGE_END = '<!-- coll-page-end -->';
removeBetween(PAGE_START, PAGE_END, 'coll page');
{
  const card = (id) => `  <div class="report-card">
    <div class="report-scroll-top" id="${id}ScrollTop"><div></div></div>
    <div class="report-scroll" id="${id}ScrollBody"><table class="logi-table" id="${id}Table"><tbody></tbody></table></div>
  </div>`;
  const page = `
${PAGE_START}
<div class="page" data-page="collections" id="page-collections">
<div class="wrap">
  <p class="section-title">Collections Analyze &mdash; Payments, Overdue Portfolio &amp; Collection Activity</p>
  <div class="banner" id="collBanner"></div>
  <div class="coll-kpis" id="collKpis"></div>
  <div class="coll-toc" id="collToc">
    <div class="coll-toc-head">What&rsquo;s on this tab &mdash; click a link to jump to the report</div>
    <div class="coll-toc-grid">
      <div class="coll-toc-card"><div class="coll-toc-title">1. Cash Collected</div><div class="coll-toc-desc">How much customers paid: total, principal, advance and penalty, by bank / channel &mdash; next to what was due.</div><div class="coll-toc-links"><a href="#" data-go="collSecPayDay">By day</a><a href="#" data-go="collSecPayMonth">By month</a></div></div>
      <div class="coll-toc-card"><div class="coll-toc-title">2. Overdue Portfolio</div><div class="coll-toc-desc">How much is overdue at the end of each day / month, split by days past due (1&ndash;3, 4&ndash;10 &hellip; 90+); amounts, schedule rows and loans.</div><div class="coll-toc-links"><a href="#" data-go="collSecOdDay">By day</a><a href="#" data-go="collSecOdMonth">By month</a></div></div>
      <div class="coll-toc-card"><div class="coll-toc-title">3. New Entries into Overdue Buckets</div><div class="coll-toc-desc">Loans that newly fell into each overdue bucket (1&ndash;2 days late is a buffer), count and amount &mdash; click any number for the loans and borrowers behind it.</div><div class="coll-toc-links"><a href="#" data-go="collSecNewDay">By day</a><a href="#" data-go="collSecNewMonth">By month</a><a href="#" data-go="collSecNewList">Case list</a></div></div>
      <div class="coll-toc-card"><div class="coll-toc-title">4. Overdue by Portfolio Manager</div><div class="coll-toc-desc">Each portfolio manager&rsquo;s overdue amount and 90+ days part, day by day.</div><div class="coll-toc-links"><a href="#" data-go="collSecPm">By day</a></div></div>
      <div class="coll-toc-card"><div class="coll-toc-title">5. Due-Date Performance</div><div class="coll-toc-desc">Of the instalments due on a day / in a month: paid on time, paid late, still unpaid; on-time rate.</div><div class="coll-toc-links"><a href="#" data-go="collSecDueDay">By due date</a><a href="#" data-go="collSecDueMonth">By due month</a></div></div>
      <div class="coll-toc-card"><div class="coll-toc-title">6. Collection Activity</div><div class="coll-toc-desc">What the collections team did: customer contacts, promises to pay (made / kept / broken), status changes, assignments.</div><div class="coll-toc-links"><a href="#" data-go="collSecActDay">By day</a><a href="#" data-go="collSecActMonth">By month</a></div></div>
      <div class="coll-toc-card"><div class="coll-toc-title">7. Today&rsquo;s Snapshots</div><div class="coll-toc-desc">Right now: loans per portfolio manager, loans by CRM status, the CRM&rsquo;s payment statistics.</div><div class="coll-toc-links"><a href="#" data-go="collSecSnap">Snapshots</a></div></div>
      <div class="coll-toc-card"><div class="coll-toc-title">8. Also in Collections</div><div class="coll-toc-desc">Separate tabs of this group: monthly collections by component and portfolio KPIs; restructured installments and how they pay.</div><div class="coll-toc-links"><a href="#" data-nav="collmonthly">Collections Monthly</a><a href="#" data-nav="collrestr">Restructured Installments</a></div></div>
    </div>
  </div>

  <p class="coll-sub-title" id="collSecPayDay">Cash Collected &mdash; by day (flow, by payment date)</p>
${card('collPayDay')}
  <p class="coll-sub-title" id="collSecPayMonth">Cash Collected &mdash; by month</p>
${card('collPayMonth')}
  <p class="note" id="collPayNote"></p>

  <p class="coll-sub-title" id="collSecOdDay">Overdue Portfolio &mdash; by day (stock, end of day)</p>
${card('collOdDay')}
  <p class="coll-sub-title" id="collSecOdMonth">Overdue Portfolio &mdash; by month (stock, month end)</p>
${card('collOdMonth')}
  <p class="note" id="collOdNote"></p>

  <p class="coll-sub-title" id="collSecNewDay">New Entries into Overdue Buckets &mdash; by day (flow; 1&ndash;2 days late is a buffer and not counted)</p>
${card('collOdNewDay')}
  <p class="coll-sub-title" id="collSecNewMonth">New Entries into Overdue Buckets &mdash; by month</p>
${card('collOdNewMonth')}
  <p class="note" id="collOdNewNote"></p>
  <p class="coll-sub-title" id="collSecNewList">Loans that fell into a bucket &mdash; one row per entry, oldest first</p>
  <div class="lt-filters"><label>Case # / name / phone<input type="search" id="collnSearch" placeholder="e.g. 45922"></label><label>Bucket entered<select id="collnBucket"></select></label><span id="collnDrill"></span><span class="lt-filter-count" id="collnCount"></span></div>
${card('collOdNewList')}
  <div id="collnMore" style="text-align:center;margin:8px 0 16px"></div>

  <p class="coll-sub-title" id="collSecPm">Overdue Loans &mdash; by portfolio manager (stock, end of day)</p>
${card('collPmDay')}
  <p class="note" id="collPmNote"></p>

  <p class="coll-sub-title" id="collSecDueDay">Due-Date Performance &mdash; by due date (schedule rows due that day)</p>
${card('collDueDay')}
  <p class="coll-sub-title" id="collSecDueMonth">Due-Date Performance &mdash; by due month</p>
${card('collDueMonth')}
  <p class="note" id="collDueNote"></p>

  <p class="coll-sub-title" id="collSecActDay">Collection Activity &mdash; by day (flow)</p>
${card('collActDay')}
  <p class="coll-sub-title" id="collSecActMonth">Collection Activity &mdash; by month</p>
${card('collActMonth')}
  <p class="note" id="collActNote"></p>

  <p class="coll-sub-title" id="collSecSnap">Today's snapshots</p>
  <div class="coll-mini-row">
    <div class="table-card"><table class="logi-mini" id="collPmTable"><colgroup><col class="logi-mini-name"></colgroup><tbody></tbody></table></div>
    <div class="table-card"><table class="logi-mini" id="collStatusTable"><colgroup><col class="logi-mini-name"></colgroup><tbody></tbody></table></div>
  </div>
  <div class="coll-mini-row" style="margin-top:14px">
    <div class="table-card"><table class="logi-mini" id="collCpsTable"><colgroup><col class="logi-mini-name"></colgroup><tbody></tbody></table></div>
    <div class="table-card"><table class="logi-mini" id="collMetaTable"><colgroup><col class="logi-mini-name"></colgroup><tbody></tbody></table></div>
  </div>
  <p class="note" id="collSnapNote"></p>
</div>
</div>
<div class="page" data-page="collmonthly" id="page-collmonthly">
<div class="wrap">
  <p class="section-title">Collections Monthly &mdash; Components, Overdue Stages &amp; Portfolio KPIs</p>
  <div class="banner" id="collmBanner"></div>
  <div class="coll-kpis" id="collmKpis"></div>
  <p class="coll-sub-title">Collections by month &mdash; components and overdue stage at the moment of payment</p>
${card('collmMain')}
  <p class="note" id="collmMainNote"></p>
  <p class="coll-sub-title">KPIs against the portfolio &mdash; month-start portfolio vs collections in the month</p>
${card('collmKpi')}
  <p class="note" id="collmKpiNote"></p>
</div>
</div>
<div class="page" data-page="collrestr" id="page-collrestr">
<div class="wrap">
  <p class="section-title">Restructured Installments &mdash; by Month, and How They Pay on the New Schedule</p>
  <div class="banner" id="collrBanner"></div>
  <p class="coll-sub-title">Restructurings by month &mdash; and where those loans stand today</p>
${card('collrMain')}
  <p class="note" id="collrMainNote"></p>
  <p class="coll-sub-title">Restructured installments &mdash; one row per restructuring, oldest first</p>
  <div class="lt-filters"><label>Case #<input type="search" id="collrSearch" placeholder="e.g. 45922"></label><label>Status today<select id="collrStatus"></select></label><span id="collrDrill"></span><span class="lt-filter-count" id="collrCount"></span></div>
${card('collrList')}
  <div id="collrMore" style="text-align:center;margin:8px 0 16px"></div>
</div>
</div>
${PAGE_END}
`;
  const li = html.indexOf('id="page-logistics"'); if (li < 0) throw new Error('page-logistics not found');
  const si = html.indexOf('<script>', li); if (si < 0) throw new Error('script after page-logistics not found');
  html = html.slice(0, si) + page.replace(/^\n/, '') + html.slice(si);
}

// data line
const dataLine = 'var COLL_JSON = ' + JSON.stringify(payload) + ';';
if (/^(?:const|var) COLL_JSON = .*;$/m.test(html)) html = html.replace(/^(?:const|var) COLL_JSON = .*;$/m, () => dataLine);
else { must('const generatedAt = REPORT_JSON.generatedAt;', 'report consts'); html = html.replace('const generatedAt = REPORT_JSON.generatedAt;', () => 'const generatedAt = REPORT_JSON.generatedAt;' + NL + dataLine); }

// render IIFE
const JS_MARK = '/* ---------- coll ---------- */', JS_END = '/* ---------- /coll ---------- */';
removeBetween(JS_MARK, JS_END, 'coll js');
const js = `
${JS_MARK}
window.__registerPage(['collections'], function () {
  const C = COLL_JSON, n = C.days.length, DASH = '&ndash;';
  const dayLabel = d => { const [, m, day] = d.split('-').map(Number); return MONTH_NAMES[m - 1] + ' ' + day; };
  const monthLabel = m => MONTH_NAMES[Number(m.slice(5, 7)) - 1] + ' ' + m.slice(0, 4);
  const money = v => (v === null || v === undefined) ? DASH : fmt(v);
  const cnt = v => (v === null || v === undefined || v === 0) ? DASH : fmt(v);
  const sum = arr => arr.reduce((t, v) => t + (v || 0), 0);
  const cell = (v, kind) => '<td>' + (kind === 'pct' ? (v === null || v === undefined ? DASH : pct(v)) : kind === 'cnt' ? cnt(v) : kind === 'num1' ? (v === null || v === undefined ? DASH : Number(v).toFixed(1)) : money(v)) + '</td>';
  const exCell = (v, i) => '<td class="logi-extra' + (i === 0 ? ' logi-extra-first' : '') + '">' + v + '</td>';
  // generic series table: cols = [{label}], rows = [{cls, label, vals, kind, share}] ; share = row value in the last column ÷ base last value
  function renderSeries(id, title, headLabel, cols, rows, shareBase, shareLabel) {
    const k = cols.length;
    const heads = cols.map(c => '<td>' + c + '</td>').join('') + (shareLabel ? exCell(shareLabel, 0) : '');
    let h = '<tr class="logi-title"><td colspan="' + (k + 1 + (shareLabel ? 1 : 0)) + '">' + title + '</td></tr>';
    h += '<tr class="logi-head"><td>' + headLabel + '</td>' + heads + '</tr>';
    rows.forEach(r => {
      if (r.sub) { h += '<tr class="logi-sub"><td colspan="' + (k + 1 + (shareLabel ? 1 : 0)) + '">' + r.label + '</td></tr>'; return; }
      const ex = shareLabel ? exCell(r.share ? pct(shareBase && shareBase[k - 1] ? (r.vals[k - 1] || 0) / shareBase[k - 1] : 0) : DASH, 0) : '';
      h += '<tr class="' + r.cls + '"><td>' + r.label + '</td>' + r.vals.map(v => cell(v, r.kind)).join('') + ex + '</tr>';
    });
    document.getElementById(id + 'Table').querySelector('tbody').innerHTML = h;
  }
  const dayCols = C.days.map((d, i) => dayLabel(d) + (i === n - 1 ? ' (today)' : ''));
  const monthCols = C.months.map((m, i) => monthLabel(m) + (i === C.months.length - 1 ? ' (MTD)' : ''));
  const alt = i => i % 2 ? 'logi-light' : 'logi-white';
  const ratio = (a, b) => a.map((v, i) => b[i] ? v / b[i] : null);

  document.getElementById('collBanner').innerHTML = '<b>Source:</b> the new CRM\\'s loan module (VoltaStoreDB: <code>crm_payments</code> payments, <code>crm_installment_schedules</code> payment schedule, <code>crm_payment_events</code> payment/settlement log, <code>crm_case_calls</code> / <code>crm_sms_history</code> / <code>crm_promises</code> / <code>crm_activity_log</code> collection activity). '
    + '<b>What period is real:</b> payments and schedule due dates are fully migrated from January 2023 on (the month tables start there); daily overdue history, on-time tracking and collection activity only exist from ' + C.cutover + ' on (the CRM\\'s logs start there), so the day tables run from ' + C.cutover + ' to today. '
    + 'Amounts in GEL. Day = <code>payment_date</code> / <code>schedule_date</code> (calendar dates); activity timestamps are grouped by their UTC date. Last refresh: ' + C.generatedAt + '.';

  // KPI strip (today)
  const O = C.od, t = n - 1;
  const kpis = [
    ['Overdue amount (today)', fmt(O.amt[t]) + ' GEL', fmt(O.rows[t]) + ' schedule rows'],
    ['Overdue loans (today)', fmt(O.loans[t]), fmt(O.loansActive[t]) + ' on CRM-active loans'],
    ['90+ days overdue', fmt(O.amtByBucket[5][t]) + ' GEL', fmt(O.loansByWb[5][t]) + ' loans'],
    ['Collected yesterday', fmt(C.payDay.amt[t - 1] || 0) + ' GEL', fmt(C.payDay.n[t - 1] || 0) + ' payments'],
    ['Collected ' + monthLabel(C.months[C.months.length - 1]) + ' (MTD)', fmt(C.payMonth.amt.at(-1)) + ' GEL', 'due ' + fmt(C.dueMonth.amt.at(-1)) + ' GEL'],
    ['On-time rate since cutover', pct(sum(C.perfMonth.ontime_rows) / Math.max(1, sum(C.perfMonth.rows_due))), 'of schedule rows due since ' + dayLabel(C.cutover)],
  ];
  {
    const pageEl = document.getElementById('page-collections');
    pageEl.querySelectorAll('.coll-sub-title[id^="collSec"]').forEach(p => { if (!p.querySelector('.coll-top')) p.insertAdjacentHTML('beforeend', '<a href="#" class="coll-top" data-go="collToc">&uarr; Contents</a>'); });
    if (!pageEl.__tocWired) {
      pageEl.__tocWired = true;
      pageEl.addEventListener('click', e => {
        const a = e.target.closest('a[data-go], a[data-nav]');
        if (!a) return;
        e.preventDefault();
        if (a.hasAttribute('data-nav')) { const b = document.querySelector('.nav-group button[data-page="' + a.getAttribute('data-nav') + '"]'); if (b) { b.click(); window.scrollTo({ top: 0, behavior: 'smooth' }); } return; }
        const el = document.getElementById(a.getAttribute('data-go'));
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    }
  }
  document.getElementById('collKpis').innerHTML = kpis.map(k => '<div class="coll-kpi"><div class="coll-kpi-label">' + k[0] + '</div><div class="coll-kpi-value">' + k[1] + '</div><div class="coll-kpi-sub">' + k[2] + '</div></div>').join('');

  // ---- cash collected
  function payRows(P, D, isMonth) {
    const rows = [
      { cls: 'logi-total', label: 'Amount collected (GEL)', vals: P.amt, share: true },
      { cls: 'logi-white', label: 'Principal (excl. advance)', vals: P.prin, share: true },
      { cls: 'logi-light', label: 'Advance / downpayment', vals: P.adv, share: true },
      { cls: 'logi-white', label: 'Penalty', vals: P.pen, share: true },
      { sub: true, label: 'By bank / channel' },
      { cls: 'logi-white', label: 'BOG', vals: P.bog, share: true },
      { cls: 'logi-light', label: 'TBC', vals: P.tbc, share: true },
      { cls: 'logi-white', label: 'TBCPay', vals: P.tbcpay, share: true },
      { cls: 'logi-light', label: 'Other (cash desk, PayBox, TBC UFC, other)', vals: P.other, share: true },
      { sub: true, label: 'Counts and scheduled dues' },
      { cls: 'logi-plain', label: 'Payments (count)', vals: P.n, kind: 'cnt' },
      { cls: 'logi-plain', label: 'Paying loans (distinct)', vals: P.loans, kind: 'cnt' },
      { cls: 'logi-plain', label: 'Scheduled due (GEL, schedule rows due ' + (isMonth ? 'in the month' : 'that day') + ')', vals: D.amt },
      { cls: 'logi-plain', label: 'Scheduled due (rows)', vals: D.rows_due, kind: 'cnt' },
      { cls: 'logi-plain', label: 'Collected ÷ due (principal excl. advance)', vals: ratio(P.prin, D.amt), kind: 'pct' },
    ];
    if (isMonth) {
      rows.push({ cls: 'logi-plain', label: 'Of the amount due in the month: still unpaid today (GEL)', vals: D.open_amt });
      rows.push({ cls: 'logi-plain', label: 'Still unpaid today, % of due', vals: ratio(D.open_amt, D.amt), kind: 'pct' });
      rows.push({ cls: 'logi-plain', label: 'Payments reversed in the month (count)', vals: C.reversed.nMonth, kind: 'cnt' });
    } else {
      rows.push({ cls: 'logi-plain', label: 'Payments reversed that day (count)', vals: C.reversed.n, kind: 'cnt' });
    }
    return rows;
  }
  renderSeries('collPayDay', 'CASH COLLECTED &mdash; by day', 'Payment date', dayCols, payRows(C.payDay, C.dueDay, false), C.payDay.amt, 'Share ' + dayLabel(C.today));
  renderSeries('collPayMonth', 'CASH COLLECTED &mdash; by month', 'Payment month', monthCols, payRows(C.payMonth, C.dueMonth, true), C.payMonth.amt, 'Share ' + monthLabel(C.months.at(-1)));
  document.getElementById('collPayNote').innerHTML = 'Flow. Amount collected = <code>crm_payments.amount</code> by <code>payment_date</code>, excluding reversed payments (<code>reversed_at</code>) and the one 99,999,999.99 placeholder row the migration carried over (dated ' + C.cutover + '); Principal / Advance / Penalty = <code>principal_part &minus; advance</code>, <code>advance</code>, <code>penalty_part</code> (they add up to the amount; the advance is the downpayment taken when the deal is signed, so it is not a collection on an existing schedule). Bank = <code>crm_banks</code> via <code>bank_id</code>. Scheduled due = <code>SUM(schedule_amount)</code> of <code>crm_installment_schedules</code> rows whose <code>schedule_date</code> falls on that day / in that month (all loans, paid or not); Collected &divide; due compares principal collected with the amount that fell due in the same period (payments for older dues push it above 100%). "Still unpaid today" = the rows due in that month that are still open (<code>active = 1</code>) as of the last refresh, amount = <code>schedule_amount &minus; paid_amount</code> &mdash; a current-state view of how much of each month\\'s dues is still outstanding. The month series starts ' + monthLabel(C.mstart) + ' because the migrated schedule covers every loan from 2023 on (2022: 97%, earlier years only partly), so due vs collected is complete from there; payments themselves exist from Oct 2022. The share column is each row\\'s share of the last column\\'s total.';

  // ---- overdue portfolio
  function odRows(pick) {
    const P = arr => pick.map(i => arr[i]);
    const rows = [{ cls: 'logi-total', label: 'Overdue amount (GEL)', vals: P(O.amt), share: true }];
    O.buckets.forEach((b, i) => rows.push({ cls: alt(i), label: b + ' (amount)', vals: P(O.amtByBucket[i]), share: true }));
    rows.push({ cls: 'logi-plain', label: 'of which on CRM-active loans (crm_active = 1)', vals: P(O.amtActive), share: true });
    rows.push({ cls: 'logi-plain', label: 'of which on loans no longer active in the CRM (closed / legacy status)', vals: P(O.amtLegacy), share: true });
    rows.push({ sub: true, label: 'Overdue schedule rows (count)' });
    rows.push({ cls: 'logi-total', label: 'Overdue rows', vals: P(O.rows), kind: 'cnt', share: true });
    O.buckets.forEach((b, i) => rows.push({ cls: alt(i), label: b, vals: P(O.rowsByBucket[i]), kind: 'cnt', share: true }));
    rows.push({ sub: true, label: 'Overdue loans (distinct, by the loan\\'s oldest overdue row)' });
    rows.push({ cls: 'logi-total', label: 'Overdue loans', vals: P(O.loans), kind: 'cnt', share: true });
    O.buckets.forEach((b, i) => rows.push({ cls: alt(i), label: b, vals: P(O.loansByWb[i]), kind: 'cnt', share: true }));
    rows.push({ cls: 'logi-plain', label: 'of which CRM-active loans', vals: P(O.loansActive), kind: 'cnt', share: true });
    rows.push({ cls: 'logi-plain', label: 'of which no longer active in the CRM', vals: P(O.loansLegacy), kind: 'cnt', share: true });
    return rows;
  }
  // share for the row-count and loan-count sections must use their own totals: build per-section share by rendering with a base that switches on the row kind
  function renderOd(id, title, headLabel, cols, pick, shareLabel) {
    const rows = odRows(pick);
    const bases = { amt: pick.map(i => O.amt[i]), rows: pick.map(i => O.rows[i]), loans: pick.map(i => O.loans[i]) };
    let section = 'amt';
    const k = cols.length;
    let h = '<tr class="logi-title"><td colspan="' + (k + 2) + '">' + title + '</td></tr>';
    h += '<tr class="logi-head"><td>' + headLabel + '</td>' + cols.map(c => '<td>' + c + '</td>').join('') + exCell(shareLabel, 0) + '</tr>';
    rows.forEach(r => {
      if (r.sub) { section = r.label.startsWith('Overdue schedule rows') ? 'rows' : 'loans'; h += '<tr class="logi-sub"><td colspan="' + (k + 2) + '">' + r.label + '</td></tr>'; return; }
      const base = bases[section][k - 1];
      h += '<tr class="' + r.cls + '"><td>' + r.label + '</td>' + r.vals.map(v => cell(v, r.kind)).join('') + exCell(pct(base ? (r.vals[k - 1] || 0) / base : 0), 0) + '</tr>';
    });
    document.getElementById(id + 'Table').querySelector('tbody').innerHTML = h;
  }
  renderOd('collOdDay', 'OVERDUE PORTFOLIO &mdash; end of day', 'Days past due', dayCols, C.days.map((_, i) => i), 'Share ' + dayLabel(C.today));
  const me = O.monthEnds;
  renderOd('collOdMonth', 'OVERDUE PORTFOLIO &mdash; month end', 'Days past due', me.map((m, i) => monthLabel(m.m) + (i === me.length - 1 ? ' (MTD, ' + dayLabel(m.d) + ')' : ' (' + dayLabel(m.d) + ')')), me.map(m => m.i), 'Share ' + monthLabel(me.at(-1).m));
  document.getElementById('collOdNote').innerHTML = 'Stock at the end of each day. A schedule row (<code>crm_installment_schedules</code>) is overdue on day D when <code>schedule_date &lt; D</code> (days past due = D &minus; schedule_date, so a row due yesterday is 1 day overdue today) and it had not been settled by the end of D: rows still open at the last refresh (<code>active = 1</code>, i.e. <code>paid_amount &lt; schedule_amount</code>) were open on every earlier day of the window; rows settled since the cutover carry a <code>crm_payment_events.schedule_settled</code> event and count as open on the days before it; rows settled before the cutover (no event) are never overdue in this window. Amount = <code>schedule_amount &minus; paid_amount</code> as of D (partial payments posted after D are added back from the <code>schedule_partial</code> events). Today\\'s column is therefore exactly the live "<code>active = 1 AND schedule_date &lt; today</code>" figure (a settle event dated after the refresh day &mdash; the CRM holds one payment post-dated to 18 Sep 2026 &mdash; counts as settled on the refresh day, so the row leaves the stock here the same day it is gone live). Buckets are the CRM\\'s own DPD buckets (<code>dpd_bucket</code> 1&ndash;6 in <code>crm_payment_events</code>, boundaries verified against its <code>days_late</code>): 1&ndash;3 / 4&ndash;10 / 11&ndash;30 / 31&ndash;60 / 61&ndash;90 / 91+ days (labelled 90+ like the CRM); add them up for 1&ndash;30 / 31&ndash;60 / 61&ndash;90 / 90+. Overdue loans = distinct <code>installment_id</code> (= <code>orders.id</code>), each loan placed in the bucket of its oldest overdue row. "No longer active in the CRM" = the loan\\'s <code>orders.crm_active &ne; 1</code> (closed or legacy-status loans that still have unpaid schedule rows &mdash; mostly old 90+ cases); the CRM-active split is what the collectors work. The 22 payment reversals since the cutover are not unwound day by day (a reversed row simply counts as open on all days). Month view = the same stock on the last day of each month in the window (' + dayLabel(C.cutover) + ' = the cutover snapshot); no earlier month-end can be reconstructed, because the migrated schedule does not record when a row was paid.';

  // ---- new entries into the overdue buckets (flow) + the case list behind every count (2026-11-16)
  if (C.odNew) {
    const N = C.odNew, L = N.list, NB = N.buckets;
    const LP = window.LOAN_PII || null;   // borrower data: only in the private Artifact copy
    const lpI = {}; if (LP) LP.id.forEach((id, k) => { lpI[id] = k; });
    const NOW = ['Closed', 'On time', '1&ndash;29 days late', '30&ndash;89 days late', '90+ days late', 'Cancelled', 'Unknown'];
    const esc = v => String(v).replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]);
    const dLab = d => { const x = d.split('-'); return x[2] + '.' + x[1] + '.' + x[0]; };
    const SUMA = a => a.reduce((t, v) => t + (v || 0), 0);
    // share = the bucket's part of the column's "All entries" (user, 2026-11-16: "პროცენტობაც მიამატე თვეების მიხედვით"), monthly table only
    const dcn = (v, g, i, b, share) => v ? '<td class="colln-dc" data-g="' + g + '" data-i="' + i + '" data-b="' + b + '" title="Click to list these loans">' + fmt(v)
      + (share !== undefined && share !== null ? ' <span class="colln-pct">(' + pct(share) + ')</span>' : '') + '</td>' : '<td>' + DASH + '</td>';
    const newTable = (id, title, cols, G, g, withPct) => {
      const sh = (v, base) => (withPct && base) ? v / base : null;
      const k = cols.length;
      let h = '<tr class="logi-title"><td colspan="' + (k + 2) + '">' + title + '</td></tr>';
      h += '<tr class="logi-head"><td>Bucket entered</td>' + cols.map(c => '<td>' + c + '</td>').join('') + '<td>Total</td></tr>';
      h += '<tr class="logi-sub"><td colspan="' + (k + 2) + '">Loans that fell into the bucket (count)</td></tr>';
      const allC = cols.map((_, i) => SUMA(G.cnt.map(a => a[i])));
      h += '<tr class="logi-total"><td>All entries</td>' + allC.map((v, i) => dcn(v, g, i, -1)).join('') + dcn(SUMA(allC), g, -1, -1) + '</tr>';
      NB.forEach((b, x) => { h += '<tr class="' + alt(x) + '"><td>' + b + '</td>' + G.cnt[x].map((v, i) => dcn(v, g, i, x, sh(v, allC[i]))).join('') + dcn(SUMA(G.cnt[x]), g, -1, x, sh(SUMA(G.cnt[x]), SUMA(allC))) + '</tr>'; });
      h += '<tr class="logi-sub"><td colspan="' + (k + 2) + '">Overdue amount when they fell in (GEL)</td></tr>';
      const allA = cols.map((_, i) => SUMA(G.amt.map(a => a[i])));
      h += '<tr class="logi-total"><td>All entries</td>' + allA.map((v, i) => dcn(v, g, i, -1)).join('') + dcn(SUMA(allA), g, -1, -1) + '</tr>';
      NB.forEach((b, x) => { h += '<tr class="' + alt(x) + '"><td>' + b + '</td>' + G.amt[x].map((v, i) => dcn(v, g, i, x, sh(v, allA[i]))).join('') + dcn(SUMA(G.amt[x]), g, -1, x, sh(SUMA(G.amt[x]), SUMA(allA))) + '</tr>'; });
      document.getElementById(id + 'Table').querySelector('tbody').innerHTML = h;
    };
    newTable('collOdNewDay', 'NEW ENTRIES INTO OVERDUE BUCKETS &mdash; by day', dayCols, N.day, 'd');
    newTable('collOdNewMonth', 'NEW ENTRIES INTO OVERDUE BUCKETS &mdash; by month', N.months.map((m, i) => monthLabel(m) + (i === N.months.length - 1 ? ' (MTD)' : '')), N.month, 'm', true);
    document.getElementById('collOdNewNote').innerHTML = 'Flow. A loan <b>falls into</b> a bucket on the day its days past due (counted from its oldest overdue schedule row, as in the overdue portfolio above) first reach that bucket, coming from a lower bucket the day before. '
      + '<b>Buffer:</b> 1&ndash;2 days late is not counted as overdue (payments can be posted a day or two late), so the first bucket is <b>3 days</b> &mdash; a loan entering it is <b>newly delinquent</b>; the later buckets are loans rolling further. A loan rolling from 3 days to 90+ appears once in each bucket on the day it reaches it; one that pays its oldest instalment and falls behind again later counts again. '
      + '<b>Amount</b> = the loan&rsquo;s overdue amount on that day. In the monthly table the percentage next to each number is that bucket&rsquo;s share of the month&rsquo;s entries (count or amount). Click any number to list its loans below. From ' + dayLabel(C.days[1]) + ' (the first day with a day before it in the CRM).';

    // ---- the case list
    const sel = document.getElementById('collnBucket');
    if (!sel.options.length) sel.innerHTML = '<option value="all">All</option>' + NB.map((b, x) => '<option value="' + x + '">' + b + '</option>').join('');
    const order = L.id.map((_, j) => j);   // oldest first (user, 2026-11-16): the list is built in day order
    let rows = order, shown = 300;
    const money2 = v => (v === null || v === undefined) ? DASH : (v ? fmt(v) : DASH);
    const paint = () => {
      const pcols = LP ? '<td>Name</td><td>Phone</td><td>Personal number</td>' : '';
      let t = '<tr class="logi-title"><td colspan="' + (LP ? 18 : 15) + '">Loans that fell into a bucket &mdash; one row per entry, oldest first</td></tr>'
        + '<tr class="logi-head"><td>Case #</td><td>Fell into</td><td>On</td><td>Days past due then</td><td>Overdue then &#8382;</td>' + pcols
        + '<td>Issued</td><td>Loan &#8382;</td><td>Term (months)</td><td>Avg. instalment &#8382;</td><td>Items</td><td>Portfolio manager</td><td>Today</td><td>Days late today</td><td>Overdue today &#8382;</td><td>Outstanding today &#8382;</td></tr>';
      rows.slice(0, shown).forEach((j, k) => {
        const p = LP ? lpI[L.id[j]] : undefined, nb = L.nb[j];
        const pc = LP ? '<td style="white-space:nowrap">' + (p !== undefined ? esc(LP.nm[p]) || DASH : DASH) + '</td><td>' + (p !== undefined && LP.ph[p] ? LP.ph[p] : DASH) + '</td><td>' + (p !== undefined && LP.pid[p] ? LP.pid[p] : DASH) + '</td>' : '';
        t += '<tr class="' + (k % 2 ? 'logi-light' : 'logi-white') + '"><td>' + L.id[j] + '</td><td>' + NB[L.b[j]] + '</td><td>' + dLab(L.d[j]) + '</td><td>' + fmt(L.dpd[j]) + '</td><td>' + money2(L.amt[j]) + '</td>' + pc
          + '<td>' + (L.issued[j] ? dLab(L.issued[j]) : DASH) + '</td><td>' + money2(L.loan[j]) + '</td><td>' + (L.term[j] || DASH) + '</td><td>' + money2(L.inst[j]) + '</td>'
          + '<td style="white-space:normal;min-width:240px;text-align:left">' + (esc(N.items[L.it[j]]) || DASH) + '</td><td style="white-space:nowrap">' + (esc(N.pms[L.pm[j]]) || DASH) + '</td>'
          + '<td>' + NOW[nb] + '</td><td>' + (L.ndpd[j] === null ? DASH : fmt(L.ndpd[j])) + '</td><td>' + (nb >= 1 && nb <= 4 ? money2(L.nod[j]) : DASH) + '</td><td>' + (nb >= 1 && nb <= 4 ? money2(L.nout[j]) : DASH) + '</td></tr>';
      });
      document.getElementById('collOdNewListTable').querySelector('tbody').innerHTML = t;
      const left = rows.length - shown;
      document.getElementById('collnMore').innerHTML = left > 0 ? '<button type="button" style="padding:6px 14px;border:1px solid var(--border);border-radius:8px;background:var(--page);color:var(--text-primary);cursor:pointer">Show ' + fmt(Math.min(left, 900)) + ' more (' + fmt(left) + ' not shown)</button>' : '';
      document.getElementById('collnCount').textContent = fmt(rows.length) + ' entries';
    };
    const drillOk = j => {
      const D = window.__collnDrill;
      if (!D) return true;
      if (D.b >= 0 && L.b[j] !== D.b) return false;
      if (D.i >= 0) { if (D.g === 'd' ? L.d[j] !== C.days[D.i] : L.d[j].slice(0, 7) !== N.months[D.i]) return false; }
      return true;
    };
    const apply = () => {
      const q = document.getElementById('collnSearch').value.trim().toLowerCase(), v = sel.value, D = window.__collnDrill;
      rows = order.filter(j => {
        if (v !== 'all' && L.b[j] !== +v) return false;
        if (!drillOk(j)) return false;
        if (!q) return true;
        if (String(L.id[j]).indexOf(q) >= 0) return true;
        const p = LP ? lpI[L.id[j]] : undefined;
        return p !== undefined && ((LP.nm[p] || '').toLowerCase().indexOf(q) >= 0 || (LP.ph[p] || '').indexOf(q) >= 0 || (LP.pid[p] || '').indexOf(q) >= 0);
      });
      document.getElementById('collnDrill').innerHTML = D ? '<span class="collr-drill">' + (D.i < 0 ? 'All days' : D.g === 'd' ? dayLabel(C.days[D.i]) : monthLabel(N.months[D.i])) + ' &middot; ' + (D.b < 0 ? 'all buckets' : NB[D.b]) + ' <button type="button" title="Show all again">&times;</button></span>' : '';
      shown = 300; paint();
    };
    window.__collnApply = apply;
    const more = document.getElementById('collnMore');
    if (!more.__wired) {
      more.__wired = true;
      more.addEventListener('click', e => { if (e.target.closest('button')) { shown += 900; paint(); } });
      document.getElementById('collnSearch').addEventListener('input', () => window.__collnApply && window.__collnApply());
      sel.addEventListener('change', () => window.__collnApply && window.__collnApply());
      ['collOdNewDayTable', 'collOdNewMonthTable'].forEach(tid => document.getElementById(tid).addEventListener('click', e => {
        const td = e.target.closest('td.colln-dc');
        if (!td) return;
        window.__collnDrill = { g: td.getAttribute('data-g'), i: +td.getAttribute('data-i'), b: +td.getAttribute('data-b') };
        if (window.__collnApply) window.__collnApply();
        const f = document.getElementById('collnSearch').closest('.lt-filters');
        if (f) f.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }));
      document.getElementById('collnDrill').addEventListener('click', e => { if (e.target.closest('button')) { window.__collnDrill = null; if (window.__collnApply) window.__collnApply(); } });
    }
    apply();
  }

  // ---- overdue by portfolio manager (day series)
  {
    const pms = Object.values(O.pm).sort((a, b) => (a.name === 'Unassigned') - (b.name === 'Unassigned') || b.amt[t] - a.amt[t]);
    const rows = [{ cls: 'logi-total', label: 'Overdue amount (GEL)', vals: O.amt, share: true }];
    pms.forEach((p, i) => rows.push({ cls: alt(i), label: p.name, vals: p.amt, share: true }));
    rows.push({ sub: true, label: 'of which 90+ days (amount)' });
    pms.forEach((p, i) => rows.push({ cls: alt(i), label: p.name, vals: p.amt90, share: true }));
    rows.push({ sub: true, label: 'Overdue loans (count)' });
    rows.push({ cls: 'logi-total', label: 'Overdue loans', vals: O.loans, kind: 'cnt' });
    pms.forEach((p, i) => rows.push({ cls: alt(i), label: p.name, vals: p.loans, kind: 'cnt' }));
    renderSeries('collPmDay', 'OVERDUE BY PORTFOLIO MANAGER &mdash; end of day', 'Portfolio manager', dayCols, rows, O.amt, 'Share ' + dayLabel(C.today));
    document.getElementById('collPmNote').innerHTML = 'Same stock as the Overdue Portfolio table, split by the loan\\'s <b>current</b> portfolio manager (<code>orders.crm_portfolio_manager_id</code> &rarr; <code>crm_users</code>; 3 managers, auto-assigned by the CRM since 2 Sep 2026 by lowest workload &mdash; <code>crm_portfolio_assignments</code>). Assignment history is not replayed: a loan is shown under the manager it has today for every day. "Unassigned" = loans with no manager, mostly older loans; the share column is the manager\\'s share of today\\'s overdue amount. Manager names are staff, not customers.';
  }

  // ---- due-date performance
  function perfRows(D) {
    return [
      { cls: 'logi-total', label: 'Amount due (GEL)', vals: D.amt, share: true },
      { cls: 'logi-white', label: 'Paid on or before the due date', vals: D.ontime_amt, share: true },
      { cls: 'logi-light', label: 'Paid late (after the due date, by the last refresh)', vals: D.late_amt, share: true },
      { cls: 'logi-white', label: 'Still unpaid (as of the last refresh)', vals: D.open_amt, share: true },
      { sub: true, label: 'Schedule rows (count)' },
      { cls: 'logi-white', label: 'Rows due', vals: D.rows_due, kind: 'cnt' },
      { cls: 'logi-light', label: 'Loans with a due date', vals: D.loans, kind: 'cnt' },
      { cls: 'logi-white', label: 'Paid on time (rows)', vals: D.ontime_rows, kind: 'cnt' },
      { cls: 'logi-light', label: 'Paid late (rows)', vals: D.late_rows, kind: 'cnt' },
      { cls: 'logi-white', label: 'Still unpaid (rows)', vals: D.open_rows, kind: 'cnt' },
      { cls: 'logi-plain', label: 'On-time rate (rows paid by the due date &divide; rows due)', vals: ratio(D.ontime_rows, D.rows_due), kind: 'pct' },
      { cls: 'logi-plain', label: 'Collected so far (on time + late) &divide; amount due', vals: ratio(D.ontime_amt.map((v, i) => v + D.late_amt[i]), D.amt), kind: 'pct' },
    ];
  }
  renderSeries('collDueDay', 'DUE-DATE PERFORMANCE &mdash; by due date', 'Due date', dayCols, perfRows(C.dueDay), C.dueDay.amt, 'Share ' + dayLabel(C.today));
  const pmCols = C.perfMonths.map((m, i) => monthLabel(m) + (i === C.perfMonths.length - 1 ? ' (MTD, due dates to ' + dayLabel(C.today) + ')' : m === C.cutover.slice(0, 7) ? ' (' + dayLabel(C.cutover) + ' only)' : ''));
  renderSeries('collDueMonth', 'DUE-DATE PERFORMANCE &mdash; by due month', 'Due month', pmCols, perfRows(C.perfMonth), C.perfMonth.amt, 'Share ' + monthLabel(C.perfMonths.at(-1)));
  document.getElementById('collDueNote').innerHTML = 'Keyed to the due date (<code>schedule_date</code>), for due dates from the cutover on &mdash; the only period where the CRM records <i>when</i> a schedule row was paid. On time = the row is settled (<code>active = 0</code>) and its <code>schedule_settled</code> event is dated on or before the due date, or it has no event at all (settled before the cutover, i.e. prepaid). Late = settled by an event dated after the due date. Still unpaid = <code>active = 1</code> at the last refresh (amount = the unpaid remainder). The three amounts add up to the amount due. Recent due dates naturally show a low on-time rate until the late payments arrive; the "(today)" column is only the rows due today. The month view sums the day rows; ' + monthLabel(C.cutover.slice(0, 7)) + ' contains the cutover day only. Rows due before the cutover cannot be classified (their pre-cutover settlement dates were not migrated).';

  // ---- collection activity
  {
    const M = C.activity.metrics, get = k => M[k] || { day: C.days.map(() => 0), month: C.perfMonths.map(() => 0), amtDay: C.days.map(() => 0), amtMonth: C.perfMonths.map(() => 0) };
    const keysStarting = p => Object.keys(M).filter(k => k.startsWith(p)).sort();
    const SMS = { 'sms_მოვალეთა რეესტრი': 'მოვალეთა რეესტრი (debtors registry)', 'sms_შეუსაბამო მონაცემები': 'შეუსაბამო მონაცემები (inconsistent data)', 'sms_ვერ ვუკავშირდები': 'ვერ ვუკავშირდები (cannot reach)', 'sms_დასაფარია მიმდინარე': 'დასაფარია მიმდინარე (current instalment due)', 'sms_გადახდისუუნარო': 'გადახდისუუნარო (insolvent)' };
    function actRows(key) {
      const v = k => get(k)[key], rows = [];
      rows.push({ sub: true, label: 'Customer contacts (crm_case_calls, logged by collectors)' });
      const callKeys = keysStarting('call_').filter(k => k !== 'call_loans');
      rows.push({ cls: 'logi-total', label: 'Contacts logged', vals: C[key === 'day' ? 'days' : 'perfMonths'].map((_, i) => callKeys.reduce((s, k) => s + v(k)[i], 0)), kind: 'cnt' });
      callKeys.forEach((k, i) => rows.push({ cls: alt(i), label: 'Outcome: ' + k.slice(5).replace('_', ' '), vals: v(k), kind: 'cnt' }));
      keysStarting('chan_').forEach((k, i) => rows.push({ cls: alt(i), label: 'Channel: ' + k.slice(5), vals: v(k), kind: 'cnt' }));
      rows.push({ cls: 'logi-plain', label: 'Loans contacted (distinct)', vals: v('call_loans'), kind: 'cnt' });
      rows.push({ sub: true, label: 'Loan status changes by the collectors (crm_activity_log collections.contact_status &rarr; crm_installment_statuses)' });
      keysStarting('status_').forEach((k, i) => rows.push({ cls: alt(i), label: '&rarr; ' + k.slice(7), vals: v(k), kind: 'cnt' }));
      rows.push({ sub: true, label: 'SMS sent (crm_sms_history, by template)' });
      const smsKeys = keysStarting('sms_');
      rows.push({ cls: 'logi-total', label: 'SMS sent', vals: C[key === 'day' ? 'days' : 'perfMonths'].map((_, i) => smsKeys.reduce((s, k) => s + v(k)[i], 0)), kind: 'cnt' });
      smsKeys.forEach((k, i) => rows.push({ cls: alt(i), label: SMS[k] || k.slice(4), vals: v(k), kind: 'cnt' }));
      rows.push({ sub: true, label: 'Promises to pay (crm_promises)' });
      rows.push({ cls: 'logi-white', label: 'Promises made', vals: v('promise_made'), kind: 'cnt' });
      rows.push({ cls: 'logi-light', label: 'Promised amount (GEL)', vals: get('promise_made')[key === 'day' ? 'amtDay' : 'amtMonth'] });
      rows.push({ cls: 'logi-white', label: 'Promises kept (settled)', vals: v('promise_kept'), kind: 'cnt' });
      rows.push({ cls: 'logi-light', label: 'Promises broken', vals: v('promise_broken'), kind: 'cnt' });
      rows.push({ sub: true, label: 'Restructuring, reversals, assignments, reminders' });
      rows.push({ cls: 'logi-white', label: 'Restructure requests', vals: v('restructure_requested'), kind: 'cnt' });
      rows.push({ cls: 'logi-light', label: 'Restructure approved', vals: v('restructure_approved'), kind: 'cnt' });
      rows.push({ cls: 'logi-white', label: 'Payments reversed', vals: key === 'day' ? C.reversed.n : C.perfMonths.map(m => C.reversed.nMonth[C.months.indexOf(m)] || 0), kind: 'cnt' });
      rows.push({ cls: 'logi-light', label: 'Portfolio-manager assignments (auto)', vals: v('pm_assigned_pm'), kind: 'cnt' });
      rows.push({ cls: 'logi-white', label: 'Collector assignments', vals: v('pm_assigned_collector'), kind: 'cnt' });
      rows.push({ cls: 'logi-light', label: 'Reminders created', vals: v('reminder_created'), kind: 'cnt' });
      rows.push({ cls: 'logi-white', label: 'Reminders due that day', vals: v('reminder_due'), kind: 'cnt' });
      rows.push({ sub: true, label: 'CRM\\'s own daily overdue job (crm_payment_events)' });
      rows.push({ cls: 'logi-white', label: 'Rows entering overdue', vals: v('crm_overdue_entered'), kind: 'cnt' });
      rows.push({ cls: 'logi-light', label: 'Rows cured (overdue_cured)', vals: v('crm_overdue_cured'), kind: 'cnt' });
      rows.push({ cls: 'logi-white', label: 'Rows moving up a bucket', vals: v('crm_overdue_bucket_up'), kind: 'cnt' });
      rows.push({ cls: 'logi-light', label: 'Loans fully settled (case_settled)', vals: v('crm_case_settled'), kind: 'cnt' });
      return rows;
    }
    renderSeries('collActDay', 'COLLECTION ACTIVITY &mdash; by day', 'Activity', dayCols, actRows('day'), null, null);
    renderSeries('collActMonth', 'COLLECTION ACTIVITY &mdash; by month', 'Activity', C.perfMonths.map((m, i) => monthLabel(m) + (i === C.perfMonths.length - 1 ? ' (MTD)' : '')), actRows('month'), null, null);
    document.getElementById('collActNote').innerHTML = 'Flow, by the day the record was created (UTC date of the timestamp). Contacts = <code>crm_case_calls</code> (outcome reached / promised / no answer; channel call / sms / email / other) &mdash; the same rows the CRM logs as <code>collections.contact</code>; Loan status changes = <code>collections.contact_status</code> entries in <code>crm_activity_log</code>, labelled with the new status (<code>crm_installment_statuses</code>: Active, Promised, Negotiating, New schedule, No contact, Refused to pay, In default, Legal handoff, Closed); SMS = <code>crm_sms_history</code> rows by template name (<code>status</code> column, CRM labels kept as is); Promises = <code>crm_promises</code> by creation date, kept = <code>collections.promise_settled</code> log entries, broken = <code>promise_broken</code> events; Restructuring = <code>crm_restructure_requests</code> (requested by creation date, approved by decision date); Reversals = <code>crm_payments.reversed_at</code>; Assignments = <code>crm_portfolio_assignments</code> (role pm / collector); Reminders = <code>crm_reminders</code> (type "collections"). The last block is the CRM\\'s own nightly overdue job (<code>crm_payment_events</code> overdue_entered / overdue_cured / overdue_bucket_up / case_settled), shown for reference: it tracks a subset of the schedule (it started backfilling on 1 Sep), so it will not add up to the Overdue Portfolio table. All of these tables came alive with the CRM on ' + dayLabel(C.cutover) + '; there is no earlier history. Underwriting call interviews (<code>crm_call_interviews</code>) are application checks, not collections, and are not counted here.';
  }

  // ---- today's snapshots (mini tables)
  function mini(id, title, head, rows, total) {
    let h = '<tr class="logi-mini-title"><td colspan="' + head.length + '">' + title + '</td></tr><tr class="logi-mini-head">' + head.map(x => '<td>' + x + '</td>').join('') + '</tr>';
    rows.forEach((r, i) => { h += '<tr class="logi-mini-data' + (i % 2 ? ' logi-mini-alt' : '') + '">' + r.map(x => '<td>' + x + '</td>').join('') + '</tr>'; });
    if (total) h += '<tr class="logi-mini-total">' + total.map(x => '<td>' + x + '</td>').join('') + '</tr>';
    document.getElementById(id).querySelector('tbody').innerHTML = h;
  }
  {
    const P = C.pm.slice().sort((a, b) => (a.name === 'Unassigned') - (b.name === 'Unassigned') || b.odAmt - a.odAmt);
    const tot = k => P.reduce((s, p) => s + p[k], 0);
    mini('collPmTable', 'Portfolio managers &mdash; today', ['Manager', 'Active loans', 'Loans with open rows', 'Outstanding schedule (GEL)', 'Overdue loans', 'Overdue (GEL)', '90+ (GEL)', 'Share of overdue'],
      P.map(p => [p.name, fmt(p.activeLoans), fmt(p.openLoans), fmt(p.outstanding), fmt(p.odLoans), fmt(p.odAmt), fmt(p.od90Amt), pct(tot('odAmt') ? p.odAmt / tot('odAmt') : 0)]),
      ['Total', fmt(tot('activeLoans')), fmt(tot('openLoans')), fmt(tot('outstanding')), fmt(tot('odLoans')), fmt(tot('odAmt')), fmt(tot('od90Amt')), pct(1)]);
    const S = C.status, st = k => S.reduce((s, r) => s + r[k], 0);
    mini('collStatusTable', 'Loans by CRM status (crm_installment_statuses) &mdash; today, loans with open schedule rows', ['Status', 'Loans', 'Outstanding schedule (GEL)', 'Overdue loans', 'Overdue (GEL)', 'Share of overdue'],
      S.map(r => [r.name, fmt(r.loans), fmt(r.outstanding), fmt(r.odLoans), fmt(r.odAmt), pct(st('odAmt') ? r.odAmt / st('odAmt') : 0)]),
      ['Total', fmt(st('loans')), fmt(st('outstanding')), fmt(st('odLoans')), fmt(st('odAmt')), pct(1)]);
    const K = C.cps, kt = k => K.reduce((s, r) => s + r[k], 0);
    mini('collCpsTable', 'CRM customer payment-stats cache (crm_customer_payment_stats) &mdash; by worst DPD bucket', ['Worst bucket', 'Customers', 'Currently overdue', 'Avg on-time rate', 'Promises made', 'Kept', 'Broken', 'Total paid (GEL)'],
      K.map(r => [r.label, fmt(r.customers), fmt(r.curOd), r.onTimeRate === null ? DASH : r.onTimeRate.toFixed(1) + '%', fmt(r.promisesMade), fmt(r.promisesKept), fmt(r.promisesBroken), fmt(r.totalPaid)]),
      ['Total', fmt(kt('customers')), fmt(kt('curOd')), DASH, fmt(kt('promisesMade')), fmt(kt('promisesKept')), fmt(kt('promisesBroken')), fmt(kt('totalPaid'))]);
    const m = C.meta, mrow = (t, what) => [t, m[t] === undefined ? DASH : fmt(m[t]), m[t] === 0 ? 'empty' : what];
    mini('collMetaTable', 'Collections tables in the new DB &mdash; row counts at the last refresh', ['Table', 'Rows', 'Used here as'],
      [mrow('crm_payments', 'cash collected'), mrow('crm_installment_schedules', 'dues, overdue portfolio'), mrow('crm_payment_events', 'settlement dates, CRM overdue job'), mrow('crm_case_calls', 'customer contacts'), mrow('crm_sms_history', 'SMS'),
       mrow('crm_promises', 'promises to pay'), mrow('crm_restructure_requests', 'restructuring'), mrow('crm_reminders', 'reminders'), mrow('crm_portfolio_assignments', 'manager assignments'), mrow('crm_customer_payment_stats', 'customer cache (partial population)'),
       mrow('crm_collection_items', 'NOT collections: vendor pick-up lines of the logistics module'), mrow('crm_call_interviews', 'NOT collections: underwriting interviews'),
       mrow('crm_loans', 'not used'), mrow('crm_tasks', 'not used'), mrow('crm_loan_marks', 'not used'), mrow('crm_loan_comments', 'not used'), mrow('crm_charges', 'not used')], null);
    document.getElementById('collSnapNote').innerHTML = 'Portfolio managers: Active loans = <code>orders.crm_active = 1</code> per <code>crm_portfolio_manager_id</code>; Loans with open rows / Outstanding schedule = loans with at least one unpaid schedule row and the sum of their unpaid remainders (all future and past dues); Overdue = today\\'s column of the tables above. CRM status = <code>orders.crm_status_id</code> &rarr; <code>crm_installment_statuses</code> for loans that still have open schedule rows &mdash; "Promised" is the value most migrated loans carry, so treat it as the default rather than a real promise; the collectors\\' changes since the cutover are in the activity table. Customer payment-stats cache = the CRM\\'s own per-customer scoring (on-time rate, worst DPD bucket 1&ndash;6 as above, promises); it is computed only for customers the CRM has touched since the cutover (' + fmt(kt('customers')) + ' of ~29k customers), so it is a sample of the currently worked cases, not the whole book. Tables with 0 rows were empty at the last refresh (' + C.generatedAt + '); <code>crm_collection_items</code> / <code>crm_collection_statuses</code> belong to the logistics module (vendor collections), not to debt collection.';
  }

  const ids = ['collPayDay', 'collPayMonth', 'collOdDay', 'collOdMonth', 'collOdNewDay', 'collOdNewMonth', 'collOdNewList', 'collPmDay', 'collDueDay', 'collDueMonth', 'collActDay', 'collActMonth'];
  window.collScrollUpdaters = ids.map(id => setupTopScrollSync(id + 'ScrollTop', id + 'ScrollBody'));
});
// ---- Collections Monthly: COLL_JSON.monthly (collMonthly() in build_logistics.js / NewDbColl::monthly() live)
window.__registerPage(['collmonthly'], function () {
  const M = COLL_JSON.monthly, DASH = '&ndash;';
  if (!M || !M.months || !M.months.length) { document.getElementById('collmBanner').innerHTML = 'No complete month to show yet.'; return; }
  const k = M.months.length;
  const mLabel = m => MONTH_NAMES[Number(m.slice(5, 7)) - 1] + ' ' + m.slice(0, 4);
  const cols = M.months.map(mLabel);
  const add = (a, b) => a.map((v, i) => (v || 0) + (b[i] || 0));
  const S = a => a.reduce((t, v) => t + (v || 0), 0);
  const div = (a, b) => a.map((v, i) => b[i] ? v / b[i] : null);
  const coll = M.total.map((v, i) => v - M.adv[i]);
  const other = coll.map((v, i) => v - M.pr[i] - M.pen[i]);
  const od30 = add(add(M.d1_4, M.d5_10), add(M.d11_20, M.d21_30)), od30p = add(add(M.d31_60, M.d61_90), M.d90), od = add(od30, od30p);
  const cell = (v, kind) => (v === null || v === undefined) ? DASH : kind === 'pct' ? pct(v) : kind === 'cnt' ? (v ? fmt(v) : DASH) : fmt(v);
  function table(id, title, rows, totalLabel) {
    const span = k + 1 + (totalLabel ? 1 : 0);
    let h = '<tr class="logi-title"><td colspan="' + span + '">' + title + '</td></tr>';
    h += '<tr class="logi-head"><td>Month</td>' + cols.map(c => '<td>' + c + '</td>').join('') + (totalLabel ? '<td class="logi-extra logi-extra-first">' + totalLabel + '</td>' : '') + '</tr>';
    rows.forEach(r => {
      if (r.sub) { h += '<tr class="logi-sub"><td colspan="' + span + '">' + r.label + '</td></tr>'; return; }
      const tot = totalLabel ? '<td class="logi-extra logi-extra-first">' + (r.total === undefined ? DASH : cell(r.total, r.kind)) + '</td>' : '';
      h += '<tr class="' + r.cls + '"><td>' + r.label + '</td>' + r.vals.map(v => '<td>' + cell(v, r.kind) + '</td>').join('') + tot + '</tr>';
    });
    document.getElementById(id + 'Table').querySelector('tbody').innerHTML = h;
  }
  const L = k - 1, period = cols[0] + ' &ndash; ' + cols[L];
  document.getElementById('collmBanner').innerHTML = '<b>Source:</b> VoltaStoreDB <code>crm_payments</code> (reversed payments and the migration placeholder row excluded) and <code>crm_installment_schedules</code>. '
    + '<b>Period:</b> complete months from ' + cols[0] + ' to ' + cols[L] + '; the current month joins once it is complete. Amounts in GEL. Last refresh: ' + COLL_JSON.generatedAt + '.';
  const kpis = [
    ['Collections ' + cols[L], fmt(coll[L]) + ' GEL', 'excl. advances'],
    ['Collections ' + period, fmt(S(coll)) + ' GEL', fmt(S(M.adv)) + ' GEL advances on top'],
    ['Collected while overdue', pct(S(od) / Math.max(1, S(coll))), fmt(S(od)) + ' GEL in ' + period],
    ['Collections / portfolio, ' + cols[L], pct(M.p_tot[L] ? coll[L] / M.p_tot[L] : 0), 'portfolio ' + fmt(M.p_tot[L]) + ' GEL at month start'],
    ['Overdue portfolio, start of ' + cols[L], fmt(M.p_od[L]) + ' GEL', fmt(M.p_nOd[L]) + ' loans'],
    ['Recovery rate, ' + cols[L], pct(M.p_od[L] ? M.p_rec[L] / M.p_od[L] : 0), 'of month-start arrears paid in the month'],
  ];
  document.getElementById('collmKpis').innerHTML = kpis.map(x => '<div class="coll-kpi"><div class="coll-kpi-label">' + x[0] + '</div><div class="coll-kpi-value">' + x[1] + '</div><div class="coll-kpi-sub">' + x[2] + '</div></div>').join('');
  const stages = [['On time or early (0 days)', M.current], ['1&ndash;4 days', M.d1_4], ['5&ndash;10 days', M.d5_10], ['11&ndash;20 days', M.d11_20], ['21&ndash;30 days', M.d21_30], ['31&ndash;60 days', M.d31_60], ['61&ndash;90 days', M.d61_90], ['90+ days', M.d90]];
  table('collmMain', 'COLLECTIONS BY MONTH &mdash; ' + period, [
    { cls: 'logi-total', label: 'Total received (GEL)', vals: M.total, total: S(M.total) },
    { cls: 'logi-light', label: 'of which advances (down payment taken at issue)', vals: M.adv, total: S(M.adv) },
    { cls: 'logi-total', label: 'Collections excl. advances', vals: coll, total: S(coll) },
    { cls: 'logi-white', label: 'Principal', vals: M.pr, total: S(M.pr) },
    { cls: 'logi-light', label: 'Penalties', vals: M.pen, total: S(M.pen) },
    { cls: 'logi-white', label: 'Other / rounding', vals: other, total: S(other) },
    { sub: true, label: 'By overdue stage of the loan on the payment day (collections excl. advances)' },
  ].concat(stages.map((s, i) => ({ cls: i % 2 ? 'logi-light' : 'logi-white', label: s[0], vals: s[1], total: S(s[1]) })), [
    { cls: 'logi-total', label: 'Collected while overdue (1+ days)', vals: od, total: S(od) },
    { cls: 'logi-plain', label: 'of which 1&ndash;30 days (the SMS reminder stages)', vals: od30, total: S(od30) },
    { cls: 'logi-plain', label: 'of which over 30 days', vals: od30p, total: S(od30p) },
    { cls: 'logi-plain', label: 'Share of collections paid while overdue', vals: div(od, coll), kind: 'pct', total: S(od) / Math.max(1, S(coll)) },
    { sub: true, label: 'Paying customers (customer accounts with at least one payment in the month, advances excluded)' },
    { cls: 'logi-plain', label: 'Customers who paid', vals: M.payers, kind: 'cnt' },
    { cls: 'logi-plain', label: 'of which paid while overdue', vals: M.payersOd, kind: 'cnt' },
  ]), 'Total');
  document.getElementById('collmMainNote').innerHTML = 'Flow, by <code>payment_date</code>. Advances = payments with <code>payment_source = advance</code> or whose <code>advance</code> equals the whole amount: the down payment taken when the loan is issued, so they are shown apart from collections. Principal / Penalties = <code>principal_part</code> / <code>penalty_part</code> (principal includes any financing markup). '
    + 'Overdue stage = how many days the loan was overdue at the start of the payment day: cumulative earlier payments (principal part) are matched against the cumulative schedule, and the oldest instalment they had not yet covered gives the days overdue. The whole payment counts in that stage. Same method as the marketing Collections SMS deck.';
  table('collmKpi', 'KPIs AGAINST THE PORTFOLIO &mdash; ' + period, [
    { sub: true, label: 'Portfolio on the 1st of the month' },
    { cls: 'logi-plain', label: 'Loans in the portfolio', vals: M.p_n, kind: 'cnt' },
    { cls: 'logi-white', label: 'Total portfolio (GEL)', vals: M.p_tot },
    { cls: 'logi-light', label: 'Principal portfolio', vals: M.p_pri },
    { cls: 'logi-white', label: 'Overdue portfolio', vals: M.p_od },
    { cls: 'logi-light', label: 'Overdue principal', vals: M.p_odp },
    { cls: 'logi-plain', label: 'Overdue loans', vals: M.p_nOd, kind: 'cnt' },
    { sub: true, label: 'Collections in the month (excl. advances)' },
    { cls: 'logi-white', label: 'Total collections', vals: coll },
    { cls: 'logi-light', label: 'Principal collections', vals: M.cPri },
    { cls: 'logi-white', label: 'Overdue collections', vals: od },
    { sub: true, label: 'KPIs' },
    { cls: 'logi-total', label: 'Total collections / total portfolio', vals: div(coll, M.p_tot), kind: 'pct' },
    { cls: 'logi-total', label: 'Principal collections / principal portfolio', vals: div(M.cPri, M.p_pri), kind: 'pct' },
    { cls: 'logi-total', label: 'Overdue collections / overdue portfolio', vals: div(od, M.p_od), kind: 'pct' },
    { cls: 'logi-total', label: 'Overdue collections / overdue principal', vals: div(od, M.p_odp), kind: 'pct' },
    { sub: true, label: 'Recovery of the arrears the month started with' },
    { cls: 'logi-white', label: 'Paid in the month toward month-start arrears (GEL)', vals: M.p_rec },
    { cls: 'logi-total', label: 'Recovery rate (GEL)', vals: div(M.p_rec, M.p_od), kind: 'pct' },
    { cls: 'logi-plain', label: 'Overdue loans fully cured in the month', vals: M.p_cured, kind: 'cnt' },
    { cls: 'logi-plain', label: 'Share of overdue loans fully cured', vals: div(M.p_cured, M.p_nOd), kind: 'pct' },
  ], null);
  document.getElementById('collmKpiNote').innerHTML = 'Portfolio = balance on the 1st of the month, rebuilt from the loan schedules and the payments made before that day: issued installment loans (CRM status 1/5/11) not yet closed on that day, their unpaid schedule (overdue plus future instalments, financing markup included). Penalty balances are not stored historically, so they are not in the portfolio. '
    + 'Principal portfolio = the product-price share of that balance (balance &times; price / schedule total), i.e. without financing markup; principal collections use the same share of each payment. Overdue portfolio / principal = instalments due before the 1st and still unpaid that day. '
    + 'Overdue collections include loans that fell overdue during the month, while the overdue portfolio only holds the arrears the month started with, so that ratio can run high; the recovery rate compares like with like: the part of each loan&rsquo;s month-start arrears paid within the month (at most its arrears), over the month-start overdue portfolio.';
  window.collmScrollUpdaters = ['collmMain', 'collmKpi'].map(id => setupTopScrollSync(id + 'ScrollTop', id + 'ScrollBody'));
});
// the live page streams COLL_JSON in again once computed: re-render this sub-tab too (the group map names only "collections")
(function () {
  const prev = window.__onLiveSection;
  if (typeof prev !== 'function' || prev.__collm) return;
  const f = function (key) { prev(key); if (key === 'coll' && window.__forceRenderPage) window.__forceRenderPage('collmonthly'); };
  f.__collm = true;
  window.__onLiveSection = f;
})();
// ---- Restructured Installments: COLL_JSON.restr (collRestructured() in build_logistics.js / NewDbColl::restructured() live)
window.__registerPage(['collrestr'], function () {
  const R = COLL_JSON.restr, DASH = '&ndash;';
  const banner = document.getElementById('collrBanner');
  if (!R || !R.periods || !R.periods.length) { banner.innerHTML = 'No restructuring data yet.'; return; }
  const MN = MONTH_NAMES;
  const pLabel = p => p.length === 4 ? p + ' (whole year)' : MN[Number(p.slice(5, 7)) - 1] + ' ' + p.slice(0, 4) + (p === R.today.slice(0, 7) ? ' (MTD)' : '');
  const dLabel = d => { const x = d.split('-'); return x[2] + '.' + x[1] + '.' + x[0]; };
  const num = v => (v ? fmt(v) : DASH);
  const money = v => (v === null || v === undefined) ? DASH : (v ? fmt(v) : DASH);
  const pc = (a, b) => b ? Math.round(a / b * 100) + '%' : DASH;
  const SUM = a => a.reduce((t, v) => t + (v || 0), 0);
  const BL = ['Closed', 'On time', '1&ndash;29 days late', '30&ndash;89 days late', '90+ days late', 'Cancelled', 'Unknown'];
  // drill-down (user, 2026-11-16: "ციფრებს ... ჩაშლა ... რომ დავაწვები ვნახო რა ქეისზეა საუბარი"): a count cell filters the list
  // below to the restructurings behind it — p = period index (-1 = all, the Total row), k = all / arr / b<bucket>
  const dc = (v, i, k) => v ? '<td class="collr-dc" data-p="' + i + '" data-k="' + k + '" title="Click to list these cases">' + fmt(v) + '</td>' : '<td>' + DASH + '</td>';
  const S = R.snap, active = S.by[1] + S.by[2] + S.by[3] + S.by[4];
  banner.innerHTML = '<b>' + fmt(R.total.events) + '</b> restructurings of <b>' + fmt(R.total.loans) + '</b> loans since ' + R.periods[0] + ' (' + fmt(S.multi) + ' loans restructured more than once). '
    + '<b>Today</b> ' + fmt(active) + ' of these loans are still open: <b>' + fmt(S.by[1]) + '</b> on time, ' + fmt(S.by[2]) + ' 1&ndash;29 days late, <b>' + fmt(S.by[3] + S.by[4]) + '</b> 30+ days late (' + pc(S.by[3] + S.by[4], active) + ') &middot; outstanding &#8382;' + fmt(S.outActive) + ', of which overdue &#8382;' + fmt(S.od) + ' &middot; ' + fmt(S.by[0]) + ' closed, ' + fmt(S.by[5]) + ' cancelled. Position as of ' + dLabel(R.today) + '.';

  // ---- table 1: by period
  const head = '<tr class="logi-head"><td rowspan="2">Period</td><td rowspan="2">Restructurings</td><td rowspan="2">Loans</td><td rowspan="2">Repeat<br><small>loan&rsquo;s 2nd+ time</small></td><td colspan="2">In arrears when restructured</td><td colspan="2">CRM requests (from Sep 2026)</td><td colspan="7">Those loans today (on their new schedule)</td></tr>'
    + '<tr class="logi-head"><td>Count</td><td>Share</td><td>Arrears &#8382;</td><td>Outstanding &#8382;</td>' + BL.slice(0, 6).map(b => '<td>' + b + '</td>').join('') + '<td>30+ late share</td></tr>';
  let h = '<tr class="logi-title"><td colspan="15">Restructurings by month &mdash; old system (comments) until Aug 31, 2026, CRM requests from Sep 1, 2026</td></tr>' + head;
  R.periods.forEach((p, i) => {
    if (p === '2026-09') h += '<tr class="logi-sub"><td colspan="15">From September 1, 2026: approved CRM restructuring requests</td></tr>';
    const late30 = R.now[3][i] + R.now[4][i];
    h += '<tr class="' + (i % 2 ? 'logi-light' : 'logi-white') + '"><td>' + pLabel(p) + '</td>' + dc(R.events[i], i, 'all') + dc(R.loans[i], i, 'all') + dc(R.rep[i], i, 'rep') + dc(R.arr[i], i, 'arr') + '<td>' + (R.events[i] ? pc(R.arr[i], R.events[i]) : DASH) + '</td>'
      + '<td>' + (R.crm[i] ? money(R.arrAmt[i]) : DASH) + '</td><td>' + (R.crm[i] ? money(R.outAt[i]) : DASH) + '</td>'
      + [0, 1, 2, 3, 4, 5].map(b => dc(R.now[b][i], i, 'b' + b)).join('') + '<td>' + (R.events[i] ? pc(late30, R.events[i]) : DASH) + '</td></tr>';
  });
  const tLate = SUM(R.now[3]) + SUM(R.now[4]);
  h += '<tr class="logi-total"><td>Total</td>' + dc(R.total.events, -1, 'all') + dc(R.total.loans, -1, 'all') + dc(SUM(R.rep), -1, 'rep') + dc(SUM(R.arr), -1, 'arr') + '<td>' + pc(SUM(R.arr), R.total.events) + '</td><td>' + money(SUM(R.arrAmt)) + '</td><td>' + money(SUM(R.outAt)) + '</td>'
    + [0, 1, 2, 3, 4, 5].map(b => dc(SUM(R.now[b]), -1, 'b' + b)).join('') + '<td>' + pc(tLate, R.total.events) + '</td></tr>';
  document.getElementById('collrMainTable').querySelector('tbody').innerHTML = h;
  document.getElementById('collrMainNote').innerHTML = '<b>How a restructuring is identified.</b> <b>From September 1, 2026</b>: every approved restructuring request in the CRM (Collections); <b>in arrears</b> = the schedule it replaced still had instalments due before the request day (<b>Arrears &#8382;</b> = their amount; <b>Outstanding &#8382;</b> = the balance restructured). The rest are mostly payment-date moves the customer asked for, which the CRM records the same way. '
    + '<b>Until August 31, 2026</b> (old system): the old system wrote &ldquo;განვადების ახალი გრაფიკი&rdquo; every time it generated a schedule &mdash; the first one at the sale, so only a <b>later</b> one (more than 7 days after the first) counts, plus the old status &ldquo;ახალი გრაფიკი&rdquo;; rebuilds of the same loan within 7 days count once. <b>In arrears</b> there = an overdue-reminder SMS, a collection status (negotiating, payment promise) or a penalty in the loan&rsquo;s comments during the 30 days before (36&ndash;48% before a rebuilt schedule vs 0&ndash;1% before the original one). No amounts are recorded for those. '
    + '<b>Today</b> = where the loan stands now on its current schedule: days late = from its oldest unpaid instalment. A loan restructured twice is counted in both months; <b>Loans</b> and the banner count it once. <b>Repeat</b> = restructurings that were not the loan&rsquo;s first (its 2nd, 3rd&hellip; time, across both systems). Click any count to list its cases below. Before 2025 the rows are whole years.';

  // ---- table 2: list
  const L = R.list, SRC = ['Old system: new schedule', 'Old system: status &ldquo;New schedule&rdquo;', 'CRM request'];
  const sel = document.getElementById('collrStatus');
  if (!sel.options.length) sel.innerHTML = '<option value="all">All</option>' + BL.map((b, i) => '<option value="' + i + '">' + b + '</option>').join('') + '<option value="late30">30+ days late</option>';
  const order = L.id.map((_, j) => j);   // oldest first (user, 2026-11-16): the restructurings are in date order
  let rows = order, shown = 300;
  const ord = n => n + (n % 10 === 1 && n % 100 !== 11 ? 'st' : n % 10 === 2 && n % 100 !== 12 ? 'nd' : n % 10 === 3 && n % 100 !== 13 ? 'rd' : 'th');
  const SIGL = ['', 'overdue-reminder SMS', 'collection status (negotiating / payment promise)', 'penalty mentioned in a comment'];
  // what identified the restructuring (user, 2026-11-16: "სვეტი ... რის მიხედვითაც განასხვავე")
  const evid = j => {
    if (L.src[j] === 2) return 'CRM restructuring request #' + L.rq[j] + ', requested ' + dLabel(L.rd[j]) + ', approved ' + dLabel(L.d[j]);
    const at = L.at[j] ? dLabel(L.at[j].slice(0, 10)) + ' ' + L.at[j].slice(11, 16) : dLabel(L.d[j]);
    let s = L.src[j] === 1 ? 'Old system status &ldquo;სტატუსის შეცვლა: ახალი გრაფიკი&rdquo;, ' + at
      : 'Old system comment &ldquo;განვადების ახალი გრაფიკი&rdquo;, ' + at + (L.fd[j] ? ' (the first one, at the sale: ' + dLabel(L.fd[j]) + ')' : '');
    if (L.sk[j]) s += '; before it: ' + SIGL[L.sk[j]] + ' ' + dLabel(L.sd[j]);
    return s;
  };
  const paint = () => {
    let t = '<tr class="logi-title"><td colspan="12">Restructured installments &mdash; one row per restructuring, oldest first</td></tr>'
      + '<tr class="logi-head"><td>Case #</td><td>No. on this loan</td><td>Restructured</td><td>Source</td><td>In arrears then</td><td>Arrears &#8382;</td><td>New term (months)</td><td>Outstanding then &#8382;</td><td>Today</td><td>Days late today</td><td>Outstanding today &#8382;</td><td>Identified by</td></tr>';
    rows.slice(0, shown).forEach((j, k) => {
      const b = L.b[j];
      t += '<tr class="' + (k % 2 ? 'logi-light' : 'logi-white') + '"><td>' + L.id[j] + '</td><td>' + ord(L.n[j]) + '</td><td>' + dLabel(L.d[j]) + '</td><td>' + SRC[L.src[j]] + '</td><td>' + (L.arr[j] ? 'Yes' : 'No') + '</td>'
        + '<td>' + (L.src[j] === 2 ? money(L.arrAmt[j]) : DASH) + '</td><td>' + (L.months[j] || DASH) + '</td><td>' + (L.src[j] === 2 ? money(L.outAt[j]) : DASH) + '</td>'
        + '<td>' + BL[b] + '</td><td>' + (L.dpd[j] === null ? DASH : fmt(L.dpd[j])) + '</td><td>' + (b >= 1 && b <= 4 ? money(L.out[j]) : DASH) + '</td><td style="white-space:normal;min-width:360px;text-align:left">' + evid(j) + '</td></tr>';
    });
    document.getElementById('collrListTable').querySelector('tbody').innerHTML = t;
    const left = rows.length - shown;
    document.getElementById('collrMore').innerHTML = left > 0 ? '<button type="button" class="page-nav-btn" style="padding:6px 14px;border:1px solid var(--border);border-radius:8px;background:var(--page);color:var(--text-primary);cursor:pointer">Show ' + fmt(Math.min(left, 900)) + ' more (' + fmt(left) + ' not shown)</button>' : '';
    document.getElementById('collrCount').textContent = fmt(rows.length) + ' restructurings';
    if (window.collrScrollUpdaters) window.collrScrollUpdaters.forEach(f => f());
  };
  const periodOfD = d => (d < '2025-01' ? d.slice(0, 4) : d.slice(0, 7));
  const drillOk = j => {
    const D = window.__collrDrill;
    if (!D) return true;
    if (D.p >= 0 && periodOfD(L.d[j]) !== R.periods[D.p]) return false;
    if (D.k === 'arr') return L.arr[j] === 1;
    if (D.k === 'rep') return L.n[j] > 1;
    if (D.k.charAt(0) === 'b') return L.b[j] === +D.k.slice(1);
    return true;
  };
  const apply = () => {
    const q = document.getElementById('collrSearch').value.trim(), v = sel.value, D = window.__collrDrill;
    rows = order.filter(j => (!q || String(L.id[j]).indexOf(q) >= 0) && (v === 'all' || (v === 'late30' ? L.b[j] === 3 || L.b[j] === 4 : L.b[j] === +v)) && drillOk(j));
    document.getElementById('collrDrill').innerHTML = D ? '<span class="collr-drill">' + (D.p >= 0 ? pLabel(R.periods[D.p]) : 'All periods') + ' &middot; '
      + (D.k === 'all' ? 'all restructurings' : D.k === 'rep' ? 'repeat restructurings (loan&rsquo;s 2nd+ time)' : D.k === 'arr' ? 'in arrears when restructured' : 'today: ' + BL[+D.k.slice(1)]) + ' <button type="button" title="Show all again">&times;</button></span>' : '';
    shown = 300; paint();
  };
  const more = document.getElementById('collrMore');
  if (!more.__wired) {
    more.__wired = true;
    more.addEventListener('click', e => { if (e.target.closest('button')) { shown += 900; paint(); } });
    document.getElementById('collrSearch').addEventListener('input', () => window.__collrApply && window.__collrApply());
    sel.addEventListener('change', () => window.__collrApply && window.__collrApply());
    document.getElementById('collrMainTable').addEventListener('click', e => {
      const td = e.target.closest('td.collr-dc');
      if (!td) return;
      window.__collrDrill = { p: +td.getAttribute('data-p'), k: td.getAttribute('data-k') };
      if (window.__collrApply) window.__collrApply();
      const f = document.getElementById('collrSearch').closest('.lt-filters');
      if (f) f.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
    document.getElementById('collrDrill').addEventListener('click', e => { if (e.target.closest('button')) { window.__collrDrill = null; if (window.__collrApply) window.__collrApply(); } });
  }
  window.__collrApply = apply;
  window.collrScrollUpdaters = ['collrMain', 'collrList'].map(id => setupTopScrollSync(id + 'ScrollTop', id + 'ScrollBody'));
  apply();
});
// live page: re-render this sub-tab too when COLL_JSON is streamed in
(function () {
  const prev = window.__onLiveSection;
  if (typeof prev !== 'function' || prev.__collr) return;
  const f = function (key) { prev(key); if (key === 'coll' && window.__forceRenderPage) window.__forceRenderPage('collrestr'); };
  f.__collr = true;
  window.__onLiveSection = f;
})();
${JS_END}
`;
must('// ---- top-level page nav (grows as more reports get added) ----', 'nav handler');
html = html.replace('// ---- top-level page nav (grows as more reports get added) ----', () => js.replace(/^\n/, '') + '// ---- top-level page nav (grows as more reports get added) ----');
must("  if (btn.dataset.page === 'subcategoryanalyze') subcategoryScrollUpdate();", 'nav updaters');
if (!html.includes("btn.dataset.page === 'collections'")) html = html.replace("  if (btn.dataset.page === 'subcategoryanalyze') subcategoryScrollUpdate();", "  if (btn.dataset.page === 'subcategoryanalyze') subcategoryScrollUpdate();" + NL + "  if (btn.dataset.page === 'collections' && window.collScrollUpdaters) window.collScrollUpdaters.forEach(f => f());");
if (!html.includes("btn.dataset.page === 'collrestr'")) html = html.replace("  if (btn.dataset.page === 'subcategoryanalyze') subcategoryScrollUpdate();", "  if (btn.dataset.page === 'subcategoryanalyze') subcategoryScrollUpdate();" + NL + "  if (btn.dataset.page === 'collrestr' && window.collrScrollUpdaters) window.collrScrollUpdaters.forEach(f => f());");
if (!html.includes("btn.dataset.page === 'collmonthly'")) html = html.replace("  if (btn.dataset.page === 'subcategoryanalyze') subcategoryScrollUpdate();", "  if (btn.dataset.page === 'subcategoryanalyze') subcategoryScrollUpdate();" + NL + "  if (btn.dataset.page === 'collmonthly' && window.collmScrollUpdaters) window.collmScrollUpdaters.forEach(f => f());");

if (__hadCRLF) html = html.replace(/\n/g, '\r\n');
fs.writeFileSync(htmlPath, html);
console.log('html:', htmlPath, 'bytes:', html.length);
})();

// ================ Portfolio — Portfolio Analyze ================
(function () {
// Portfolio -> Portfolio Analyze for Volta_Analytics_New DB: turns the pf_*.tsv extracts (pull_pf.sh) into pf_data.json and
// injects it into the dashboard HTML (env DASH_HTML, default deals_amount_migration.html) as `const PF_JSON = …;` together
// with the "Portfolio" nav group, the page markup, a small CSS block and the render code. Idempotent: every block it owns is
// removed and re-injected on each run.
const fs = require('fs');
const path = require('path');
const CUTOVER = '2026-08-31';

function parseTsv(file) {
  const p = path.join(__dirname, file);
  if (!fs.existsSync(p)) return [];
  let c = fs.readFileSync(p, 'utf8');
  if (c.charCodeAt(0) === 0xFEFF) c = c.slice(1);
  const lines = c.split(/\r?\n/).filter(l => l.length);
  if (!lines.length) return [];
  const header = lines[0].split('\t');
  return lines.slice(1).map(line => { const cols = line.split('\t'); const o = {}; header.forEach((h, i) => o[h] = cols[i]); return o; });
}
const num = v => (v === '' || v === 'NULL' || v === undefined) ? null : +v;
const r2 = v => Math.round(v * 100) / 100;

// ---- mapping-sheet classifier (categoryEn level) over the new-DB category tree, same as build_logistics.js / build_sales.js
const mappingPath = fs.existsSync(path.join(__dirname, 'product_mapping.json')) ? path.join(__dirname, 'product_mapping.json') : path.join(__dirname, '..', 'src', 'product_mapping.json');
const MAP = {};
for (const [k, v] of Object.entries(JSON.parse(fs.readFileSync(mappingPath, 'utf8')))) MAP[k.trim()] = v;
function lookup(raw) {
  const name = String(raw || '').trim();
  if (name === '' || name === 'none') return null;
  if (MAP[name]) return MAP[name];
  for (const part of name.split(',').map(s => s.trim()).filter(Boolean).reverse()) if (MAP[part]) return MAP[part];
  return null;
}
const cats = {};
for (const r of parseTsv('new_categories.tsv')) cats[r.id] = { parent: r.parent_id, name: (r.name || '').trim() };
function depth(id) { let d = 0, c = cats[id]; while (c && c.parent && cats[c.parent]) { d++; c = cats[c.parent]; } return d; }
const productCats = {};
for (const r of parseTsv('new_product_categories.tsv')) (productCats[r.product_id] ||= []).push(r.category_id);
function rawCategory(pid) {
  const ids = (productCats[pid] || []).slice().sort((a, b) => depth(a) - depth(b));
  return ids.map(id => cats[id] && cats[id].name).filter(n => n && n !== 'none').join(',');
}
const goodsType = pid => { const m = lookup(rawCategory(pid)); const s = m && String(m.categoryEn || '').trim(); return (s && s.toLowerCase() !== 'none') ? s : 'Uncategorized'; };

// ---- label rules shared by the structure tables and the current-book tables
const RISK = raw => { const s = String(raw || '').trim().toLowerCase(); if (s === 'დაბალი' || s === 'low') return 'Low'; if (s === 'საშუალო' || s === 'medium') return 'Medium'; if (s === 'მაღალი' || s === 'high') return 'High'; return 'Not scored'; };
const RISK_ORDER = ['Low', 'Medium', 'High', 'Not scored'];
const TERM_BANDS = ['1–3 months', '4–6 months', '7–9 months', '10 months', '11–12 months', '13+ months', 'No schedule'];
const termBand = t => { t = +t; if (!t) return 'No schedule'; if (t <= 3) return '1–3 months'; if (t <= 6) return '4–6 months'; if (t <= 9) return '7–9 months'; if (t === 10) return '10 months'; if (t <= 12) return '11–12 months'; return '13+ months'; };
const AMT_BANDS = { 1: '< 500 GEL', 2: '500 – 999 GEL', 3: '1,000 – 1,999 GEL', 4: '2,000 – 2,999 GEL', 5: '3,000 – 4,999 GEL', 6: '5,000+ GEL' };
const AMT_ORDER = Object.values(AMT_BANDS);
const AGE_BANDS = ['0–1 months', '2–3 months', '4–6 months', '7–9 months', '10–12 months', '13+ months'];
const ageBand = a => { a = +a; if (a <= 1) return '0–1 months'; if (a <= 3) return '2–3 months'; if (a <= 6) return '4–6 months'; if (a <= 9) return '7–9 months'; if (a <= 12) return '10–12 months'; return '13+ months'; };
const RM_ORDER = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11+', 'Unknown'];
const rmLabel = k => { k = +k; if (k < 0) return 'Unknown'; if (k >= 11) return '11+'; return String(k); };
const CITY_ORDER = ['Tbilisi', 'Other Cities', 'Without City'];
const SEG_LABEL = { A: 'Segment A (phone / TV or > 2,500 GEL)', B: 'Segment B (other)' };
const KIND_LABEL = { active: 'Still active', paid: 'Paid off (recorded close)', norec: 'Paid off (no close record)', wo: 'Written off' };

// ---- stocks
const stockDayRows = parseTsv('pf_stock_day.tsv'), stockMonthRows = parseTsv('pf_stock_month.tsv');
const stockOf = rows => ({
  dates: rows.map(r => r.d), active: rows.map(r => num(r.n)), balance: rows.map(r => r2(num(r.rem_now) + num(r.paid_after))),
  contract: rows.map(r => num(r.contract)), price: rows.map(r => num(r.price)),
});
const stockDay = stockOf(stockDayRows);
const stockMonth = Object.assign(stockOf(stockMonthRows), { months: stockMonthRows.map(r => r.d.slice(0, 7)) });
const END = stockDay.dates.at(-1);
const MSTART = stockMonth.months[0];
const dayDates = stockDay.dates, months = stockMonth.months;

// ---- frozen closed periods (user, 2026-10-16: "31 May's portfolio must not change when I pull it again today").
// Every figure here is reconstructed from TODAY's database state (today's balance + principal paid after the date,
// today's statuses, today's schedules), so CRM edits, schedule repairs and new payments kept moving past days and
// months. pf_frozen.json (committed, also read by NewDbReport.php) pins every closed day: the first build after a day
// ends writes its stock and flows once, and from then on that day is served from the file, never recomputed. Only
// today (and so the current month: its last point is today = MTD) stays live. Baseline = the 2026-10-16 recomputation.
const FROZEN_PATH = path.join(__dirname, 'pf_frozen.json');
const FZ = fs.existsSync(FROZEN_PATH) ? JSON.parse(fs.readFileSync(FROZEN_PATH, 'utf8')) : { frozenThrough: null, stock: {}, flow: {} };
const addDays = (d, n) => { const t = new Date(d + 'T00:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
const YESTERDAY = addDays(END, -1);
const isFrozen = d => FZ.frozenThrough !== null && d <= FZ.frozenThrough;
for (const s of [stockDay, stockMonth]) s.dates.forEach((d, i) => {
  if (d >= END) return;   // today (and the current month's MTD point) stay live
  const f = FZ.stock[d];
  if (f) { [s.active[i], s.balance[i], s.contract[i], s.price[i]] = f; return; }
  FZ.stock[d] = [s.active[i], s.balance[i], s.contract[i], s.price[i]];
});

// ---- flows: day extracts (MSTART..END) rolled up to the day series (cutover..END) and the month series
const disbRows = parseTsv('pf_disb_day.tsv'), closeRows = parseTsv('pf_close_day.tsv'), singleRows = parseTsv('pf_single_day.tsv');
// one record per calendar day: d = disbursed [n, amount, price, adv, termSum, advN, segA], s = single-payment [n, price],
// c = closed by kind ([n, amount], wo also [.., rem]); frozen days come from pf_frozen.json (absent there = no flows that day)
const flowRec = {};
const rec = d => flowRec[d] ||= { d: [0, 0, 0, 0, 0, 0, 0], s: [0, 0], c: { paid: [0, 0], norec: [0, 0], wo: [0, 0, 0] } };
for (const r of disbRows) { const x = rec(r.d).d; [num(r.n), num(r.amount), num(r.price), num(r.adv_sum), num(r.term_sum), num(r.adv_n), num(r.seg_a)].forEach((v, k) => x[k] += v); }
for (const r of singleRows) { const x = rec(r.d).s; x[0] += num(r.n); x[1] += num(r.price); }
for (const r of closeRows) { const x = rec(r.d).c[r.kind]; if (!x) continue; x[0] += num(r.n); x[1] += num(r.amount); if (x.length > 2) x[2] += num(r.rem); }
// what the CRM holds today of each month's disbursed loans (returned ones are gone from it): always live, taken before the frozen
// days replace the live ones; Disbursed (frozen) - kept = the loans returned after they were counted
const keptMonth = months.map(m => disbRows.reduce((t, r) => t + (r.d.slice(0, 7) === m ? num(r.n) : 0), 0));
for (let d = MSTART + '-01'; d < END; d = addDays(d, 1)) {
  if (isFrozen(d)) { if (FZ.flow[d]) flowRec[d] = FZ.flow[d]; else delete flowRec[d]; continue; }
  if (flowRec[d]) FZ.flow[d] = JSON.parse(JSON.stringify(flowRec[d], (k, v) => typeof v === 'number' ? r2(v) : v));
}
if (END > (MSTART + '-01')) FZ.frozenThrough = YESTERDAY;
fs.writeFileSync(FROZEN_PATH, JSON.stringify(FZ));
function flowsFor(keys, keyOf) {
  const z = () => keys.map(() => 0), idx = {}; keys.forEach((k, i) => idx[k] = i);
  const f = { keys, disb: { n: z(), amount: z(), price: z(), adv: z(), termSum: z(), advN: z(), segA: z() }, single: { n: z(), price: z() },
    close: { paid: { n: z(), amount: z() }, norec: { n: z(), amount: z() }, wo: { n: z(), amount: z(), rem: z() } } };
  const DK = ['n', 'amount', 'price', 'adv', 'termSum', 'advN', 'segA'];
  for (const [d, x] of Object.entries(flowRec)) {
    const i = idx[keyOf(d)]; if (i === undefined) continue;
    DK.forEach((k, j) => f.disb[k][i] += x.d[j]);
    f.single.n[i] += x.s[0]; f.single.price[i] += x.s[1];
    for (const kind of ['paid', 'norec', 'wo']) { const c = f.close[kind], v = x.c[kind]; c.n[i] += v[0]; c.amount[i] += v[1]; if (c.rem) c.rem[i] += v[2]; }
  }
  for (const g of [f.disb, f.single, f.close.paid, f.close.norec, f.close.wo]) for (const k of Object.keys(g)) g[k] = g[k].map(r2);
  return f;
}
const flowDay = flowsFor(dayDates, d => d);
const flowMonth = Object.assign(flowsFor(months, d => d.slice(0, 7)), { kept: keptMonth });

// ---- structure of the loans disbursed each month: one table per dimension, rows = bands, columns = months (+ totals)
const structRows = parseTsv('pf_struct.tsv');
function structTable(dim, labelOf, order, title, headLabel) {
  const rows = new Map();
  const get = l => { if (!rows.has(l)) rows.set(l, { label: l, n: months.map(() => 0), amount: months.map(() => 0), act: months.map(() => 0) }); return rows.get(l); };
  for (const l of order || []) get(l);
  for (const r of structRows) {
    if (r.dim !== dim) continue;
    const i = months.indexOf(r.mo); if (i < 0) continue;
    const g = get(labelOf(r.k)); g.n[i] += num(r.n); g.amount[i] += num(r.amount); g.act[i] += num(r.act);
  }
  let out = [...rows.values()].map(g => ({ label: g.label, n: g.n, amount: g.amount.map(r2), act: g.act, total: g.n.reduce((a, b) => a + b, 0) }));
  if (!order) out.sort((a, b) => (a.label === 'Uncategorized') - (b.label === 'Uncategorized') || b.total - a.total);
  out = out.filter(g => g.total > 0);
  const total = { n: months.map((_, i) => out.reduce((t, g) => t + g.n[i], 0)), amount: months.map((_, i) => r2(out.reduce((t, g) => t + g.amount[i], 0))) };
  return { title, headLabel, rows: out, total };
}
const struct = {
  term: structTable('term', termBand, TERM_BANDS, 'Loans by term (months in the payment schedule)', 'Term'),
  amt: structTable('amt', k => AMT_BANDS[k] || 'Unknown', AMT_ORDER, 'Loans by contract amount', 'Contract amount'),
  seg: structTable('seg', k => SEG_LABEL[k] || k, ['Segment A (phone / TV or > 2,500 GEL)', 'Segment B (other)'], 'Loans by segment', 'Segment'),
  goods: structTable('goods', goodsType, null, 'Loans by goods type (highest-value product line)', 'Goods Type'),
  city: structTable('city', k => k, CITY_ORDER, 'Loans by city (shipping address)', 'City'),
  risk: structTable('risk', RISK, RISK_ORDER, 'Loans by risk status (crm_risk_status)', 'Risk status'),
};
// vintage: per disbursement month, how the loans stand today
const vintage = (() => {
  const by = {}; for (const m of months) by[m] = { disb: 0, amount: 0, active: 0, paid: 0, norec: 0, wo: 0, rem: 0, remActive: 0 };
  for (const r of structRows) {
    if (r.dim !== 'kind' || !by[r.mo]) continue;
    const g = by[r.mo]; g.disb += num(r.n); g.amount += num(r.amount); g[r.k] += num(r.n); g.rem += num(r.rem); if (r.k === 'active') g.remActive += num(r.rem);
  }
  return months.map(m => Object.assign({ month: m }, by[m], { amount: r2(by[m].amount), rem: r2(by[m].rem), remActive: r2(by[m].remActive) }));
})();

// ---- the active book today (as of END)
const bookRows = parseTsv('pf_book.tsv');
function bookTable(dim, labelOf, order, title, headLabel) {
  const rows = new Map();
  const get = l => { if (!rows.has(l)) rows.set(l, { label: l, n: 0, amount: 0, rem: 0 }); return rows.get(l); };
  for (const l of order || []) get(l);
  for (const r of bookRows) { if (r.dim !== dim) continue; const g = get(labelOf(r.k)); g.n += num(r.n); g.amount += num(r.amount); g.rem += num(r.rem); }
  let out = [...rows.values()].map(g => ({ label: g.label, n: g.n, amount: r2(g.amount), rem: r2(g.rem) }));
  if (!order) out.sort((a, b) => (a.label === 'Uncategorized') - (b.label === 'Uncategorized') || b.n - a.n);
  out = out.filter(g => g.n > 0);
  const total = { n: out.reduce((t, g) => t + g.n, 0), amount: r2(out.reduce((t, g) => t + g.amount, 0)), rem: r2(out.reduce((t, g) => t + g.rem, 0)) };
  return { title, headLabel, rows: out, total };
}
const book = {
  rm: bookTable('rm', rmLabel, RM_ORDER, 'Active loans by months remaining (crm_remaining_months)', 'Months remaining'),
  age: bookTable('age', ageBand, AGE_BANDS, 'Active loans by age (months since disbursement)', 'Loan age'),
  risk: bookTable('risk', RISK, RISK_ORDER, 'Active loans by risk status', 'Risk status'),
  term: bookTable('term', termBand, TERM_BANDS, 'Active loans by term', 'Term'),
  amt: bookTable('amt', k => AMT_BANDS[k] || 'Unknown', AMT_ORDER, 'Active loans by contract amount', 'Contract amount'),
  seg: bookTable('seg', k => SEG_LABEL[k] || k, ['Segment A (phone / TV or > 2,500 GEL)', 'Segment B (other)'], 'Active loans by segment', 'Segment'),
  city: bookTable('city', k => k, CITY_ORDER, 'Active loans by city', 'City'),
  goods: bookTable('goods', goodsType, null, 'Active loans by goods type', 'Goods Type'),
};

// ---- data-quality memo
const quality = { kinds: parseTsv('pf_quality.tsv').map(r => ({ kind: r.kind, label: KIND_LABEL[r.kind] || r.kind, n: num(r.n), rem: num(r.rem), fullyPaid: num(r.fully_paid), firstDisb: r.first_disb, lastDisb: r.last_disb, firstClose: r.first_close === 'NULL' ? null : r.first_close, lastClose: r.last_close === 'NULL' ? null : r.last_close })) };
{ const q = parseTsv('pf_quality2.tsv')[0] || {}; Object.assign(quality, { badCloseDates: num(q.bad_close_dates), activeZeroBalance: num(q.active_zero_balance), singleAll: num(q.single_all), closesSinceCutover: num(q.closes_since_cutover) }); }

const payload = { cutover: CUTOVER, mstart: MSTART, end: END, stockDay, stockMonth, flowDay, flowMonth, struct, vintage, book, quality, generatedAt: new Date().toISOString().slice(0, 16).replace('T', ' ') + ' UTC' };
fs.writeFileSync(path.join(__dirname, 'pf_data.json'), JSON.stringify(payload));
// console reconciliation: stock(D) - stock(D-1) must equal disbursed(D) - closed(D) on every day after the first
{
  const c = flowDay.close, bad = [];
  for (let i = 1; i < dayDates.length; i++) { const net = flowDay.disb.n[i] - c.paid.n[i] - c.norec.n[i] - c.wo.n[i]; if (stockDay.active[i] - stockDay.active[i - 1] !== net) bad.push(dayDates[i] + ':' + (stockDay.active[i] - stockDay.active[i - 1]) + '!=' + net); }
  console.log('days:', dayDates.length, '| months:', months.length, MSTART, '->', END, '| active today:', stockDay.active.at(-1), 'balance:', stockDay.balance.at(-1), '| disbursed MTD:', flowMonth.disb.n.at(-1), flowMonth.disb.amount.at(-1), '| closes MTD paid/norec/wo:', c.paid.n.reduce((a, b) => a + b, 0), c.norec.n.reduce((a, b) => a + b, 0), c.wo.n.reduce((a, b) => a + b, 0), '| goods rows:', struct.goods.rows.length, '| day stock-vs-flow mismatches:', bad.length ? bad.join(' ') : 'none');
}

// ---------------- inject into the HTML ----------------
const htmlPath = process.env.DASH_HTML ? path.resolve(process.env.DASH_HTML) : path.join(__dirname, 'deals_amount_migration.html');
let html = fs.readFileSync(htmlPath, 'utf8');
const __hadCRLF = html.includes('\r\n'); if (__hadCRLF) html = html.replace(/\r\n/g, '\n'); // tolerate a git-checked-out CRLF file (Windows); every marker below assumes plain LF
const must = (n, what) => { if (!html.includes(n)) throw new Error('anchor not found: ' + what); };
const NL = String.fromCharCode(10);
const cutBetween = (startMark, endMark, what) => {
  const s = html.indexOf(startMark); if (s < 0) return;
  const e = html.indexOf(endMark, s); if (e < 0) throw new Error(what + ' end marker not found');
  html = html.slice(0, s) + html.slice(e + endMark.length);
};

// CSS — only what the shared logi-* classes do not already cover
const CSS_MARK = '/* --- pf --- */', CSS_END = '/* --- /pf --- */';
const css = `
${CSS_MARK}
.pf-title { color: var(--text-primary); font-weight: 700; font-size: 13px; margin: 14px 0 -6px; }
table.logi-table tr.pf-memo td { background: #fff; color: #5a5a75; font-style: italic; }
table.logi-table tr.pf-memo td:first-child { padding-left: 18px; }
table.logi-table tr.pf-vint td { background: #fff; color: #1a1a34; }
table.logi-table tr.pf-vint.pf-alt td { background: #f5ffd6; color: #1a1a34; }
table.logi-table tr.pf-vint td.pf-pct { font-style: italic; }
${CSS_END}`;
cutBetween(NL + CSS_MARK, NL + CSS_END, 'pf css');
must('.report-scroll-top > div { height: 1px; }', 'css anchor');
html = html.replace('.report-scroll-top > div { height: 1px; }', '.report-scroll-top > div { height: 1px; }' + css);

// nav group
if (!html.includes('data-page="portfolio"')) {
  const navAnchor = '  </div>' + NL + '</div>' + NL + NL + '<div class="page active" data-page="report">';
  must(navAnchor, 'nav anchor');
  html = html.replace(navAnchor, `    <div class="nav-group">
      <div class="nav-group-title">Portfolio</div>
      <div class="nav-group-items">
        <button data-page="portfolio">Portfolio Analyze</button>
      </div>
    </div>
` + navAnchor);
}

// page markup
const PAGE_START = '<!-- pf-page-start -->', PAGE_END = '<!-- pf-page-end -->';
cutBetween(PAGE_START, PAGE_END + NL, 'pf page');
{
  const card = id => `  <div class="report-card">
    <div class="report-scroll-top" id="${id}ScrollTop"><div></div></div>
    <div class="report-scroll" id="${id}ScrollBody"><table class="logi-table" id="${id}Table"><tbody></tbody></table></div>
  </div>`;
  const page = `${PAGE_START}
<div class="page" data-page="portfolio" id="page-portfolio">
<div class="wrap">
  <p class="section-title">Portfolio Analyze &mdash; the loan book by day and by month</p>
  <div class="banner" id="pfBanner"></div>

  <p class="pf-title">Portfolio size &mdash; end-of-day stock</p>
${card('pfStockDay')}
  <p class="note">Stock at the end of each day (last column = today as of the last refresh). Active loans = installment loans disbursed by the end of that day and not closed by then (<code>orders</code> with <code>crm_order_status</code> 5, or 1 on rows migrated from the old CRM; disbursement date = <code>crm_creator_date</code>; closure = <code>crm_close_date</code>, or the last payment date when the close was never recorded or its date is a placeholder). Outstanding balance = what those loans still owe: today it is exactly the schedule balance (<code>crm_installment_schedules</code>: schedule &minus; paid, which equals <code>orders.grand_total</code>); for earlier days it is today's balance plus the principal the loans paid after that day (<code>crm_payments</code>, reversed payments and one 99,999,999.99 placeholder excluded) &mdash; a reconstruction, exact to the extent the payment ledger is. Contract amount = the full installment amount (schedule total + advance, the Daily Mail "Amount Sold" rule); product price = <code>base_grand_total</code>. <b>Closed days are frozen:</b> every figure for a day that has ended (and so every finished month) is written once, by the first refresh after that day, and never recomputed &mdash; later CRM edits, schedule repairs and payments no longer move past columns. Only today (and the current month to date) is live. The figures frozen on 2026-10-16 for all earlier dates are that day&rsquo;s reconstruction. On 2026-12-29 the closed days from September 2026 on were corrected once: the advance was added to the contract amounts, and loans activated after their day had been frozen were added to Disbursed.</p>

  <p class="pf-title">Portfolio size &mdash; month-end stock</p>
${card('pfStockMonth')}
  <p class="note">The same stock at each month-end from ${MSTART} (last column = today, i.e. the current month to date). Months before the cutover (${CUTOVER}) are reconstructed from rows migrated on the cutover day: their disbursement dates drift by hours to a few days from the old CRM's order dates and their closure dates come from the recorded close or the last payment, so the month-end counts are close but not to-the-loan exact; from the cutover on everything is real history. The old CRM stopped recording closes in June 2026 &mdash; loans that finished paying between then and the cutover have no close record and are treated as closed on their last payment day.</p>

  <p class="pf-title">Portfolio flows &mdash; by day</p>
${card('pfFlowDay')}
  <p class="note">Flows on each day. Disbursed = loans that became active in the CRM that day (Signed &rarr; Active), as in Daily Mail's Deals Closed, plus those closed or returned since; contract amount, product price and advance (<code>crm_advance_amount</code>) as in Daily Mail. Average term = schedule rows per loan (the advance row of a migrated 11-row schedule is not a month); average advance % = advance &divide; product price over loans that carry an advance (migrated loans carry none, so before the cutover this reads "&ndash;"). Closed = loans whose closure fell on that day: paid off with a recorded close (<code>crm_close_type</code> 1, keyed to <code>crm_close_date</code>), paid off without a close record (schedule fully paid, keyed to the last payment date), written off (<code>crm_close_type</code> 2; amount = balance written off, the schedule balance still open on those loans). Net change = disbursed &minus; closed; the Active loans stock above changes by the same number, less the loans returned that day. Single-payment sales (<code>crm_order_status</code> 99) are a memo line, not part of the book. Until 2026-10-15 the day is the disbursement date (<code>crm_creator_date</code>).</p>

  <p class="pf-title">Portfolio flows &mdash; by month</p>
${card('pfFlowMonth')}
  <p class="note">The same flows by calendar month from ${MSTART} (last column = current month to date). Before the cutover the disbursement month comes from migrated <code>crm_creator_date</code> values (month totals reconcile with the old dashboard within a few percent; days do not), closures from recorded close dates (garbage dates such as 1924/1970 or dates before disbursement are replaced by the last payment date) or, where none was recorded, the last payment date. Written-off loans were booked in bulk (Jan 2026), not month by month. Returned since = loans of that month returned to the shop after they had been counted as disbursed; Still in place = the month's loans the CRM holds today, open or paid off. Disbursed of a closed month never changes; these two rows are read from the CRM at every refresh, so a new return moves a loan from one to the other. Loans returned before 2026-10-16 are in none of the three rows.</p>

  <p class="pf-title">Structure of the loans disbursed each month</p>
  <div class="logi-group">
    <div class="logi-group-title">Loans by term, contract amount, segment, goods type, city and risk &mdash; by month of disbursement</div>
${card('pfStructTerm')}
${card('pfStructAmt')}
${card('pfStructSeg')}
${card('pfStructGoods')}
${card('pfStructCity')}
${card('pfStructRisk')}
  </div>
  <p class="note">Each table counts the loans disbursed in each month by its disbursement date, by one attribute (loans returned later are left out here but stay in the Disbursed rows above, so those are higher); the trailing columns give each row's share of the current month, the total over the whole window and its share. Term = number of monthly schedule rows. Contract amount = the full installment amount. Segment A = the product name starts with ტელეფონი / ტელევიზორ or the order is over 2,500 GEL (the Daily Mail rule). Goods type = the mapping sheet's top-level category of the loan's highest-value product line (<code>src/product_mapping.json</code>; catalog categories the sheet does not know land in Uncategorized). City = the order's shipping address (<code>addresses</code>, <code>order_shipping</code>). Risk status = <code>crm_risk_status</code> as stored (Georgian and English spellings merged; "0" / empty = not scored).</p>

  <p class="pf-title">Vintage &mdash; how the loans of each disbursement month stand today</p>
${card('pfVintage')}
  <p class="note">One row per disbursement month: loans disbursed and their contract amount; how many are still active today, paid off (with or without a close record) or written off; the balance still outstanding on the active ones and its share of the month's contract amount. A young month is mostly active; a month older than the typical 10-month term is mostly paid off &mdash; what remains active there is late.</p>

  <p class="pf-title">The active book today (${END})</p>
  <div class="logi-mini-row">
    <div class="table-card"><table class="logi-mini" id="pfBookRm"><colgroup><col class="logi-mini-name"></colgroup><tbody></tbody></table></div>
    <div class="table-card"><table class="logi-mini" id="pfBookAge"><colgroup><col class="logi-mini-name"></colgroup><tbody></tbody></table></div>
  </div>
  <div class="logi-mini-row">
    <div class="table-card"><table class="logi-mini" id="pfBookRisk"><colgroup><col class="logi-mini-name"></colgroup><tbody></tbody></table></div>
    <div class="table-card"><table class="logi-mini" id="pfBookTerm"><colgroup><col class="logi-mini-name"></colgroup><tbody></tbody></table></div>
  </div>
  <div class="logi-mini-row">
    <div class="table-card"><table class="logi-mini" id="pfBookAmt"><colgroup><col class="logi-mini-name"></colgroup><tbody></tbody></table></div>
    <div class="table-card"><table class="logi-mini" id="pfBookSeg"><colgroup><col class="logi-mini-name"></colgroup><tbody></tbody></table></div>
  </div>
  <div class="logi-mini-row">
    <div class="table-card"><table class="logi-mini" id="pfBookCity"><colgroup><col class="logi-mini-name"></colgroup><tbody></tbody></table></div>
    <div class="table-card"><table class="logi-mini" id="pfBookGoods"><colgroup><col class="logi-mini-name"></colgroup><tbody></tbody></table></div>
  </div>
  <p class="note">Point-in-time snapshot of every active loan (<code>crm_active = 1</code>) as of the last refresh: count, contract amount, outstanding balance and the row's share of the balance. Months remaining = <code>crm_remaining_months</code> as stored by the CRM; loan age = full months since disbursement. Overdue buckets, collections and payments are on the Collections tab, not here.</p>

  <p class="pf-title">Data notes</p>
  <div class="table-card"><table class="logi-mini" id="pfQuality"><colgroup><col class="logi-mini-name"></colgroup><tbody></tbody></table></div>
  <p class="note" id="pfQualityNote"></p>
</div>
</div>
${PAGE_END}
`;
  const li = html.indexOf('id="page-logistics"'); if (li < 0) throw new Error('page-logistics not found');
  const si = html.indexOf('<script>', li); if (si < 0) throw new Error('script after page-logistics not found');
  const lineStart = html.lastIndexOf(NL, si) + 1;
  html = html.slice(0, lineStart) + page + html.slice(lineStart);
}

// data line
const dataLine = 'var PF_JSON = ' + JSON.stringify(payload) + ';';
if (/^(?:const|var) PF_JSON = .*;$/m.test(html)) html = html.replace(/^(?:const|var) PF_JSON = .*;$/m, () => dataLine);
else { must('const generatedAt = REPORT_JSON.generatedAt;', 'report consts'); html = html.replace('const generatedAt = REPORT_JSON.generatedAt;', 'const generatedAt = REPORT_JSON.generatedAt;' + NL + dataLine); }

// render code
const JS_MARK = '/* ---------- pf ---------- */', JS_END = '/* ---------- /pf ---------- */';
cutBetween(NL + JS_MARK, JS_END + NL, 'pf js');
{
  const js = `
${JS_MARK}
window.__registerPage(['portfolio'], function () {
  const P = PF_JSON;
  const dayLabel = d => { const [, m, day] = d.split('-').map(Number); return MONTH_NAMES[m - 1] + ' ' + day; };
  const monthLabel = m => MONTH_NAMES[Number(m.slice(5, 7)) - 1] + ' ' + m.slice(0, 4);
  const DASH = '&ndash;';
  const n0 = v => (v === null || v === undefined) ? DASH : fmt(v);
  const n1 = v => (v === null || v === undefined) ? DASH : Number(v).toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const p1 = v => (v === null || v === undefined) ? DASH : pct(v);
  const div = (a, b) => b ? a / b : null;
  document.getElementById('pfBanner').innerHTML = '<b>Source:</b> the new CRM loan book (VoltaStoreDB: <code>orders</code> status 5 = installment, <code>crm_installment_schedules</code>, <code>crm_payments</code>). Day series exact from the cutover ' + P.cutover + '; month series from ' + monthLabel(P.mstart) + ' reconstructed from migrated rows before the cutover (disbursement dates drift by days; closes without a record are dated to the last payment). Balance is exact today, reconstructed from the payment ledger for earlier dates. <b>Closed days and months are frozen</b> (written once after they end, never recomputed); only today and the current month to date are live. Refreshed ' + P.generatedAt + '.';

  const cell = (v, cls) => '<td' + (cls ? ' class="' + cls + '"' : '') + '>' + v + '</td>';
  const exCell = (v, i) => cell(v, 'logi-extra' + (i === 0 ? ' logi-extra-first' : ''));
  const row = (cls, label, cells, extras) => '<tr class="' + cls + '"><td>' + label + '</td>' + cells.map(v => cell(v)).join('') + (extras || []).map(exCell).join('') + '</tr>';
  const headRow = (label, heads, extras) => '<tr class="logi-head"><td>' + label + '</td>' + heads.map(h => cell(h)).join('') + (extras || []).map(exCell).join('') + '</tr>';
  const titleRow = (title, span) => '<tr class="logi-title"><td colspan="' + span + '">' + title + '</td></tr>';
  const dayHeads = P.stockDay.dates.map((d, i, a) => dayLabel(d) + (i === a.length - 1 ? ' (today)' : ''));
  const monthHeads = P.stockMonth.months.map((m, i, a) => monthLabel(m) + (i === a.length - 1 ? ' (MTD)' : ''));
  const set = (id, inner) => { document.getElementById(id).querySelector('tbody').innerHTML = inner; };

  function renderStock(id, S, heads, title, headLabel) {
    const n = heads.length, alt = i => i % 2 ? 'logi-light' : 'logi-white';
    let h = titleRow(title, n + 1) + headRow(headLabel, heads);
    h += row('logi-total', 'Active loans (count)', S.active.map(n0));
    h += row(alt(0), 'Outstanding balance (GEL)', S.balance.map(n0));
    h += row(alt(1), 'Contract amount of active loans (GEL)', S.contract.map(n0));
    h += row(alt(0), 'Product price of active loans (GEL)', S.price.map(n0));
    h += row('logi-plain', 'Balance as % of contract amount', S.balance.map((b, i) => p1(div(b, S.contract[i]))));
    h += row('logi-plain', 'Average balance per loan (GEL)', S.balance.map((b, i) => n0(div(b, S.active[i]))));
    h += row('logi-plain', 'Average contract per loan (GEL)', S.contract.map((c, i) => n0(div(c, S.active[i]))));
    set(id, h);
  }
  function renderFlow(id, F, S, heads, title, headLabel) {
    const n = heads.length, alt = i => i % 2 ? 'logi-light' : 'logi-white', d = F.disb, c = F.close;
    const closedN = heads.map((_, i) => c.paid.n[i] + c.norec.n[i] + c.wo.n[i]);
    let h = titleRow(title, n + 1) + headRow(headLabel, heads);
    h += row('logi-sub', 'Disbursed', heads.map(() => ''));
    h += row('logi-total', 'Disbursed loans (count)', d.n.map(n0));
    if (F.kept) {   // by month only
      h += row('logi-plain', 'of which returned since', d.n.map((v, i) => v === F.kept[i] ? DASH : fmt(v - F.kept[i])));
      h += row('logi-plain', 'Still in place (as in the CRM)', F.kept.map(n0));
    }
    h += row(alt(0), 'Disbursed amount &ndash; contract (GEL)', d.amount.map(n0));
    h += row(alt(1), 'Product price (GEL)', d.price.map(n0));
    h += row(alt(0), 'Advance collected (GEL)', d.adv.map((v, i) => d.advN[i] ? n0(v) : DASH));
    h += row('logi-plain', 'Average ticket &ndash; contract (GEL)', d.amount.map((v, i) => n0(div(v, d.n[i]))));
    h += row('logi-plain', 'Average term (months)', d.termSum.map((v, i) => n1(div(v, d.n[i]))));
    h += row('logi-plain', 'Average advance % of price', d.adv.map((v, i) => d.advN[i] ? p1(div(v, d.price[i])) : DASH));
    h += row('logi-plain', 'Segment A share of loans', d.segA.map((v, i) => p1(div(v, d.n[i]))));
    h += row('pf-memo', 'memo: single-payment sales (count / GEL) &ndash; not in the book', F.single.n.map((v, i) => v ? fmt(v) + ' / ' + fmt(F.single.price[i]) : DASH));
    h += row('logi-sub', 'Closed', heads.map(() => ''));
    h += row('logi-total', 'Closed loans (count)', closedN.map(n0));
    h += row(alt(0), 'Paid off &ndash; recorded close (count)', c.paid.n.map(n0));
    h += row(alt(1), 'Paid off &ndash; recorded close, contract amount (GEL)', c.paid.amount.map(n0));
    h += row(alt(0), 'Paid off &ndash; no close record (count)', c.norec.n.map(n0));
    h += row(alt(1), 'Paid off &ndash; no close record, contract amount (GEL)', c.norec.amount.map(n0));
    h += row(alt(0), 'Written off (count)', c.wo.n.map(n0));
    h += row(alt(1), 'Written off &ndash; balance written off (GEL)', c.wo.rem.map(n0));
    h += row('logi-sub', 'Net', heads.map(() => ''));
    h += row('logi-total', 'Net change in active loans (disbursed &minus; closed)', d.n.map((v, i) => { const x = v - closedN[i]; return (x > 0 ? '+' : '') + fmt(x); }));
    h += row('logi-plain', 'Active loans at period end (stock)', S.active.map(n0));
    set(id, h);
  }
  function renderStruct(id, T) {
    const n = monthHeads.length, last = n - 1, tot = T.total.n, grand = tot.reduce((a, b) => a + b, 0);
    const extraHead = ['Share ' + monthLabel(P.stockMonth.months[last]), 'Total ' + monthLabel(P.stockMonth.months[0]) + ' &ndash; ' + monthLabel(P.stockMonth.months[last]), 'Share of total'];
    let h = titleRow(T.title, n + 1 + extraHead.length) + headRow(T.headLabel, monthHeads, extraHead);
    T.rows.forEach((r, i) => { h += row(i % 2 ? 'logi-light' : 'logi-white', r.label, r.n.map(v => v ? fmt(v) : DASH), [p1(div(r.n[last], tot[last])), fmt(r.total), p1(div(r.total, grand))]); });
    h += row('logi-total', 'Total', tot.map(n0), [p1(tot[last] ? 1 : 0), fmt(grand), p1(grand ? 1 : 0)]);
    set(id, h);
  }
  function renderVintage() {
    const heads = ['Disbursed (count)', 'Contract amount (GEL)', 'Still active', '% still active', 'Paid off &ndash; recorded', 'Paid off &ndash; no record', 'Written off', 'Balance outstanding (GEL)', '% of contract outstanding'];
    let h = titleRow('Vintage &mdash; loans of each disbursement month as of ' + dayLabel(P.end) + ' ' + P.end.slice(0, 4), heads.length + 1) + headRow('Disbursement month', heads);
    const t = { disb: 0, amount: 0, active: 0, paid: 0, norec: 0, wo: 0, remActive: 0 };
    P.vintage.forEach((v, i) => {
      for (const k of Object.keys(t)) t[k] += v[k];
      const cells = [n0(v.disb), n0(v.amount), n0(v.active), cell(p1(div(v.active, v.disb)), 'pf-pct'), n0(v.paid), n0(v.norec), n0(v.wo), n0(v.remActive), cell(p1(div(v.remActive, v.amount)), 'pf-pct')];
      h += '<tr class="pf-vint' + (i % 2 ? ' pf-alt' : '') + '"><td>' + monthLabel(v.month) + (i === P.vintage.length - 1 ? ' (MTD)' : '') + '</td>' + cells.map(x => x.startsWith('<td') ? x : cell(x)).join('') + '</tr>';
    });
    h += row('logi-total', 'Total', [n0(t.disb), n0(t.amount), n0(t.active), p1(div(t.active, t.disb)), n0(t.paid), n0(t.norec), n0(t.wo), n0(t.remActive), p1(div(t.remActive, t.amount))]);
    set('pfVintageTable', h);
  }
  function renderBook(id, T) {
    let h = '<tr class="logi-mini-title"><td colspan="5">' + T.title + '</td></tr><tr class="logi-mini-head"><td>' + T.headLabel + '</td><td>Loans</td><td>Contract (GEL)</td><td>Balance (GEL)</td><td>Share of balance</td></tr>';
    T.rows.forEach((r, i) => { h += '<tr class="logi-mini-data' + (i % 2 ? ' logi-mini-alt' : '') + '"><td>' + r.label + '</td><td>' + fmt(r.n) + '</td><td>' + fmt(r.amount) + '</td><td>' + fmt(r.rem) + '</td><td>' + p1(div(r.rem, T.total.rem)) + '</td></tr>'; });
    h += '<tr class="logi-mini-total"><td>Total</td><td>' + fmt(T.total.n) + '</td><td>' + fmt(T.total.amount) + '</td><td>' + fmt(T.total.rem) + '</td><td>' + p1(T.total.rem ? 1 : 0) + '</td></tr>';
    set(id, h);
  }
  function renderQuality() {
    const q = P.quality;
    let h = '<tr class="logi-mini-title"><td colspan="6">How the book is recorded (all loans, all years)</td></tr><tr class="logi-mini-head"><td>Kind</td><td>Loans</td><td>Balance open (GEL)</td><td>Disbursed</td><td>Closed</td><td>Fully paid</td></tr>';
    q.kinds.forEach((k, i) => { h += '<tr class="logi-mini-data' + (i % 2 ? ' logi-mini-alt' : '') + '"><td>' + k.label + '</td><td>' + fmt(k.n) + '</td><td>' + fmt(k.rem) + '</td><td>' + k.firstDisb + ' &ndash; ' + k.lastDisb + '</td><td>' + (k.firstClose ? k.firstClose + ' &ndash; ' + k.lastClose : DASH) + '</td><td>' + fmt(k.fullyPaid) + '</td></tr>'; });
    set('pfQuality', h);
    document.getElementById('pfQualityNote').innerHTML = 'Recorded closes since the cutover: ' + fmt(q.closesSinceCutover) + ' (the new CRM posts them automatically as "paid_in_full", first one on 2026-09-04). ' + fmt(q.badCloseDates) + ' recorded closes carry an unusable date (before disbursement, or a 1924/1970 placeholder) and are dated to the last payment instead. ' + fmt(q.activeZeroBalance) + ' loans are still flagged active with a zero balance (not yet closed by the CRM). Single-payment sales in the whole database: ' + fmt(q.singleAll) + '. Migrated loans carry no advance amount and no risk score in the new spelling; both are complete for loans created in the new CRM.';
  }

  renderStock('pfStockDayTable', P.stockDay, dayHeads, 'PORTFOLIO &mdash; Size by day (end-of-day stock)', 'Stock');
  renderStock('pfStockMonthTable', P.stockMonth, monthHeads, 'PORTFOLIO &mdash; Size by month (month-end stock)', 'Stock');
  renderFlow('pfFlowDayTable', P.flowDay, P.stockDay, dayHeads, 'PORTFOLIO &mdash; Flows by day', 'Flow');
  renderFlow('pfFlowMonthTable', P.flowMonth, P.stockMonth, monthHeads, 'PORTFOLIO &mdash; Flows by month', 'Flow');
  renderStruct('pfStructTermTable', P.struct.term); renderStruct('pfStructAmtTable', P.struct.amt); renderStruct('pfStructSegTable', P.struct.seg);
  renderStruct('pfStructGoodsTable', P.struct.goods); renderStruct('pfStructCityTable', P.struct.city); renderStruct('pfStructRiskTable', P.struct.risk);
  renderVintage();
  renderBook('pfBookRm', P.book.rm); renderBook('pfBookAge', P.book.age); renderBook('pfBookRisk', P.book.risk); renderBook('pfBookTerm', P.book.term);
  renderBook('pfBookAmt', P.book.amt); renderBook('pfBookSeg', P.book.seg); renderBook('pfBookCity', P.book.city); renderBook('pfBookGoods', P.book.goods);
  renderQuality();
  window.pfScrollUpdaters = ['pfStockDay', 'pfStockMonth', 'pfFlowDay', 'pfFlowMonth', 'pfStructTerm', 'pfStructAmt', 'pfStructSeg', 'pfStructGoods', 'pfStructCity', 'pfStructRisk', 'pfVintage'].map(id => setupTopScrollSync(id + 'ScrollTop', id + 'ScrollBody'));
});
${JS_END}
`;
  must('// ---- top-level page nav (grows as more reports get added) ----', 'nav handler');
  html = html.replace('// ---- top-level page nav (grows as more reports get added) ----', js + '// ---- top-level page nav (grows as more reports get added) ----');
  const navLine = "  if (btn.dataset.page === 'subcategoryanalyze') subcategoryScrollUpdate();";
  must(navLine, 'nav updaters');
  if (!html.includes("btn.dataset.page === 'portfolio'")) html = html.replace(navLine, navLine + NL + "  if (btn.dataset.page === 'portfolio' && window.pfScrollUpdaters) window.pfScrollUpdaters.forEach(f => f());");
}

if (__hadCRLF) html = html.replace(/\n/g, '\r\n');
fs.writeFileSync(htmlPath, html);
console.log('html:', htmlPath, 'bytes:', html.length);
})();

// ================ Tab contents (2026-11-16) ================
// User: "მსგავსი სარჩევი შეგიძლია Volta_Analytics_New DB-ის ყველა ტაბს გაუკეთო?" — after the Collections Analyze contents (#collToc,
// built into that page): every tab with more than one report gets the same block at the top — numbered cards, a line on what each
// report shows, links that scroll to it, and "↑ Contents" back-links on the report headings. Tabs with a single table (the Daily
// Mail and Sales Analyze tabs, Logistics Monthly, Profit Margins) get none — there is nothing to jump to. One runtime module for
// all of them: links point at existing table ids ("id:") or heading text ("h:", matched on the start of the heading), so no page's
// own markup changes; a target that is not found just loses its link. Idempotent (own markers), like every block above.
(function () {
const fs = require('fs');
const path = require('path');
const htmlPath = process.env.DASH_HTML ? path.resolve(process.env.DASH_HTML) : path.join(__dirname, 'deals_amount_migration.html');
let html = fs.readFileSync(htmlPath, 'utf8');
const __hadCRLF = html.includes('\r\n'); if (__hadCRLF) html = html.replace(/\r\n/g, '\n');
const NL = String.fromCharCode(10);
const must = (n, what) => { if (!html.includes(n)) throw new Error('anchor not found: ' + what); };
function removeBetween(a, b) { const s = html.indexOf(a); if (s < 0) return; const e = html.indexOf(b, s); if (e < 0) throw new Error('tab-toc end marker not found'); html = html.slice(0, s) + html.slice(e + b.length); }

const CSS_MARK = '/* --- tab-toc --- */', CSS_END = '/* --- /tab-toc --- */';
removeBetween(NL + CSS_MARK, CSS_END);
must('.report-scroll-top > div { height: 1px; }', 'css anchor');
html = html.replace('.report-scroll-top > div { height: 1px; }', () => '.report-scroll-top > div { height: 1px; }' + NL + CSS_MARK + `
.tab-toc { background: var(--surface-1); color: var(--text-primary); border: 1px solid var(--border); border-radius: 10px; padding: 12px 14px; margin: 4px 0 18px; }
.tab-toc .tab-toc-head { color: var(--text-primary); font-weight: 700; font-size: 13px; margin-bottom: 8px; }
.tab-toc .tab-toc-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 10px; }
.tab-toc .tab-toc-card { background: var(--page); color: var(--text-primary); border: 1px solid var(--border); border-radius: 8px; padding: 9px 11px; }
.tab-toc .tab-toc-title { color: var(--text-primary); font-weight: 700; font-size: 12.5px; }
.tab-toc .tab-toc-desc { color: var(--text-secondary); font-size: 11.5px; line-height: 1.45; margin: 3px 0 7px; }
.tab-toc .tab-toc-links a { color: var(--text-primary); background: transparent; font-size: 12px; font-weight: 600; margin-right: 12px; text-decoration: underline dotted; text-underline-offset: 3px; cursor: pointer; white-space: nowrap; display: inline-block; }
a.tab-top { float: right; color: var(--text-muted); background: transparent; font-size: 11px; font-weight: 600; text-decoration: none; cursor: pointer; margin-left: 10px; }
.tab-top-row { text-align: right; margin: 0 0 2px; }
.tab-toc-target { scroll-margin-top: 12px; }
` + CSS_END);

const JS_MARK = '/* ---------- tab contents ---------- */', JS_END = '/* ---------- /tab contents ---------- */';
// same convention as the other blocks before the nav anchor: remove "newline + mark … end" and keep the newline after it — taking that newline too
// glued the NEXT block's marker to this one's predecessor and broke its own removal (found 2026-11-16 when the search block was added)
removeBetween(NL + JS_MARK, JS_END);
const js = `
${JS_MARK}
(function () {
  // page id -> cards: [title, what it shows, [[link label, target]]]; target = 'id:<table id>' | 'h:<heading text start>' | 'nav:<page id>'
  const TOC = {
    logistics: [
      ['Sales &mdash; Pending Status', 'Loan applications waiting at the sales stage each day, by how long they have waited (up to 1 day, 1&ndash;5 days, over 5 days).', [['By day', 'id:logisticsSalesTable']]],
      ['Logistics &mdash; Delivery Status', 'Orders waiting for delivery each day by how long they have waited, orders delivered and the average delivery time.', [['By day', 'id:logisticsTable']]],
      ['Open Cases', 'Today: every order still waiting for delivery &mdash; since when, its status and city.', [['List', 'h:Open Cases']]],
      ['CRM Logistics &mdash; Status by Day', 'Orders, order lines and vendor collections by their logistics status, day by day.', [['Orders', 'id:logisticsStatusOrdersTable'], ['Order lines', 'id:logisticsStatusLinesTable'], ['Vendor collections', 'id:logisticsStatusCollTable']]],
      ['Orders by City', 'The same orders split by the delivery city.', [['By city', 'h:Orders by City']]],
      ['Orders by Goods Type', 'The same orders split by the type of goods.', [['By goods type', 'h:Orders by Goods Type']]],
      ['Also in Logistics', 'Separate tabs of this group: time in each logistics status; sales amount and orders by month; purchases by model and month.', [['Logistics Time Management', 'nav:logisticstime'], ['Logistics Monthly', 'nav:logisticsmonthly'], ['Purchases', 'nav:logisticspurchases']]],
    ],
    logisticstime: [
      ['Status Statistics', 'Average or median time orders spend in each logistics status, or how many orders are in each status now &mdash; by month, city or vendor (filters above apply).', [['Table', 'h:Status Statistics']]],
      ['Order by Order', 'Every order since September 1 with the time it spent in each status, from signing to delivery.', [['Table', 'h:Order by Order']]],
      ['Also in Logistics', 'Separate tabs of this group: the daily logistics report; sales amount and orders by month; purchases by model and month.', [['Logistics Daily', 'nav:logistics'], ['Logistics Monthly', 'nav:logisticsmonthly'], ['Purchases', 'nav:logisticspurchases']]],
    ],
    leads: [
      ['Leads by status', 'New leads by the status they are in, by day and by month.', [['By day', 'id:mktStatusDayTable'], ['By month', 'id:mktStatusMonthTable']]],
      ['Leads by form step', 'How far the leads got in the application form.', [['By day', 'id:mktStepDayTable'], ['By month', 'id:mktStepMonthTable']]],
      ['Leads by city', 'Leads by the customer&rsquo;s city.', [['By day', 'id:mktCityDayTable'], ['By month', 'id:mktCityMonthTable']]],
      ['Lead &rarr; application conversion', 'How many leads turned into applications.', [['By day', 'id:mktConvDayTable'], ['By month', 'id:mktConvMonthTable']]],
    ],
    opsapplications: [
      ['Applications by current status', 'Applications by the status they are in now.', [['By day', 'id:opsAppsStatusDay'], ['By month', 'id:opsAppsStatusMonth']]],
      ['Status changes', 'How many applications entered each status (flow).', [['By day', 'id:opsFlowDay'], ['By month', 'id:opsFlowMonth']]],
      ['Funnel by application date', 'The applications of each day / month and where they stand today.', [['By day', 'id:opsFunnelDay'], ['By month', 'id:opsFunnelMonth']]],
      ['Status codes', 'What each CRM status code means and how it was verified.', [['Legend', 'id:opsLegend']]],
      ['Also in Operations', 'The committee&rsquo;s decisions, underwriters and rejection reasons.', [['Committee', 'nav:opscommittee']]],
    ],
    opscommittee: [
      ['Committee decisions', 'Decisions the committee made each day / month (by decision date).', [['By day', 'id:opsDecisionsDay'], ['By month', 'id:opsDecisionsMonth']]],
      ['Underwriting outcome', 'For the applications of each day / month: how underwriting decided (by application date).', [['By day', 'id:opsUwOutcomeDay'], ['By month', 'id:opsUwOutcomeMonth']]],
      ['Decisions per underwriter', 'Each underwriter&rsquo;s decisions.', [['By day', 'id:opsPerUwDay'], ['By month', 'id:opsPerUwMonth']]],
      ['Committee rejection reasons', 'Why the committee rejected.', [['By day', 'id:opsReasonsDay'], ['By month', 'id:opsReasonsMonth']]],
      ['All rejections by stage', 'Rejections at every stage, sales and committee together.', [['By day', 'id:opsStagesDay'], ['By month', 'id:opsStagesMonth']]],
      ['Also in Operations', 'Applications by status, status changes and the funnel by application date.', [['Applications', 'nav:opsapplications']]],
    ],
    customers: [
      ['New vs returning applicants', 'First-time and returning customers among the applicants.', [['By month', 'id:custNrMonthTable'], ['By day', 'id:custNrDayTable']]],
      ['Applications and loans per customer', 'How many applications and loans each customer has.', [['Applications', 'id:custHistApps'], ['Loans', 'id:custHistLoans']]],
      ['Who they are', 'Gender, age and city of applicants and borrowers.', [['Gender', 'h:Gender'], ['Age', 'h:Age'], ['City', 'h:Geography']]],
      ['Work and income', 'Employment and social status, declared monthly income, job title.', [['Employment', 'h:Employment status'], ['Social status', 'h:Social status'], ['Income', 'h:Monthly income'], ['Job title', 'h:Job title']]],
      ['How they found Volta', 'The source the customer named on the application form.', [['Source', 'h:How the customer heard']]],
      ['Risk and payment behaviour', 'The CRM&rsquo;s risk status and customer rating, payment statistics; after how many payments installments first fall overdue and how many months until they close &mdash; with the installments behind every number.', [['Risk status', 'h:Risk status'], ['Rating', 'h:Customer rating'], ['Payment behaviour', 'h:Payment behaviour'], ['Payments before 1st delinquency', 'h:Payments before the first delinquency'], ['Months until closed', 'h:Months until the installment closed']]],
    ],
    collmonthly: [
      ['Collections by month', 'Monthly collections by component (principal, penalty, advance&hellip;) and by how overdue the loan was when it paid.', [['Table', 'h:Collections by month']]],
      ['KPIs against the portfolio', 'Collections compared with the portfolio at the start of each month: collection and recovery rates.', [['Table', 'h:KPIs against the portfolio']]],
      ['Also in Collections', 'Payments, overdue portfolio and collection activity; restructured installments.', [['Collections Analyze', 'nav:collections'], ['Restructured Installments', 'nav:collrestr']]],
    ],
    collrestr: [
      ['Restructurings by month', 'Restructurings per month, repeats, how many were in arrears, and where those loans stand today &mdash; click any number for its cases.', [['Table', 'h:Restructurings by month']]],
      ['Case list', 'Every restructuring with its date, arrears, today&rsquo;s position and what identified it.', [['List', 'h:Restructured installments — one row']]],
      ['Also in Collections', 'Payments, overdue portfolio and collection activity; monthly collections and KPIs.', [['Collections Analyze', 'nav:collections'], ['Collections Monthly', 'nav:collmonthly']]],
    ],
    portfolio: [
      ['Portfolio size', 'The loan book &mdash; loans and outstanding amount &mdash; at the end of each day / month.', [['By day', 'h:Portfolio size — end-of-day'], ['By month', 'h:Portfolio size — month-end']]],
      ['Portfolio flows', 'What came in and went out of the book: disbursements, payments, closings.', [['By day', 'h:Portfolio flows — by day'], ['By month', 'h:Portfolio flows — by month']]],
      ['Structure of disbursed loans', 'The loans disbursed each month by term, contract amount, segment, goods type, city and risk.', [['Term', 'id:pfStructTermTable'], ['Amount', 'id:pfStructAmtTable'], ['Segment', 'id:pfStructSegTable'], ['Goods', 'id:pfStructGoodsTable'], ['City', 'id:pfStructCityTable'], ['Risk', 'id:pfStructRiskTable']]],
      ['Vintage', 'How the loans of each disbursement month stand today.', [['Table', 'h:Vintage']]],
      ['The active book today', 'Today&rsquo;s active loans by remaining months, age, risk, term, amount, segment, city and goods.', [['Tables', 'h:The active book today']]],
      ['Data notes', 'What the data covers and its known gaps.', [['Notes', 'h:Data notes']]],
    ],
  };
  const HEADS = '.section-title, .coll-sub-title, .pf-title, .logi-open-title, .logi-group-title';
  const norm = t => String(t || '').replace(/[↑]\\s*Contents/g, '').replace(/\\s+/g, ' ').trim().toLowerCase();
  function findTarget(page, t) {
    if (t.indexOf('id:') === 0) { const el = document.getElementById(t.slice(3)); return el && page.contains(el) ? { el: el.closest('.report-card, .table-card') || el, kind: 'id' } : null; }
    if (t.indexOf('h:') === 0) { const want = norm(t.slice(2)); const el = Array.from(page.querySelectorAll(HEADS)).find(h => norm(h.textContent).indexOf(want) === 0); return el ? { el, kind: 'h' } : null; }
    return null;
  }
  Object.keys(TOC).forEach(pid => {
    const page = document.getElementById('page-' + pid);
    if (!page || page.querySelector('.tab-toc')) return;
    const tocId = 'tabToc-' + pid;
    let n = 0, k = 0, cards = '';
    TOC[pid].forEach(([title, desc, links]) => {
      const ls = links.map(([label, t]) => {
        if (t.indexOf('nav:') === 0) return document.querySelector('.nav-group button[data-page="' + t.slice(4) + '"]') ? '<a href="#" data-tnav="' + t.slice(4) + '">' + label + '</a>' : '';
        const f = findTarget(page, t);
        if (!f) return '';
        if (!f.el.id) f.el.id = 'tabTgt-' + pid + '-' + (++n);
        f.el.classList.add('tab-toc-target');
        // the way back: on a heading, a link inside it; above a table, a small row before its card
        if (f.kind === 'h') { if (!f.el.querySelector('a.tab-top')) f.el.insertAdjacentHTML('beforeend', '<a href="#" class="tab-top" data-tgo="' + tocId + '">&uarr; Contents</a>'); }
        else if (!(f.el.previousElementSibling && f.el.previousElementSibling.classList.contains('tab-top-row'))) f.el.insertAdjacentHTML('beforebegin', '<div class="tab-top-row"><a href="#" class="tab-top" style="float:none" data-tgo="' + tocId + '">&uarr; Contents</a></div>');
        return '<a href="#" data-tgo="' + f.el.id + '">' + label + '</a>';
      }).join('');
      if (!ls) return;
      cards += '<div class="tab-toc-card"><div class="tab-toc-title">' + (++k) + '. ' + title + '</div><div class="tab-toc-desc">' + desc + '</div><div class="tab-toc-links">' + ls + '</div></div>';
    });
    if (!cards) return;
    const box = document.createElement('div');
    box.className = 'tab-toc'; box.id = tocId;
    box.innerHTML = '<div class="tab-toc-head">What&rsquo;s on this tab &mdash; click a link to jump to the report</div><div class="tab-toc-grid">' + cards + '</div>';
    const wrap = page.querySelector('.wrap') || page, title = wrap.querySelector('.section-title');
    let at = title;
    if (at && at.nextElementSibling && at.nextElementSibling.classList.contains('banner')) at = at.nextElementSibling;
    if (at) at.insertAdjacentElement('afterend', box); else wrap.insertAdjacentElement('afterbegin', box);
  });
  document.addEventListener('click', e => {
    const a = e.target.closest && e.target.closest('a[data-tgo], a[data-tnav]');
    if (!a) return;
    e.preventDefault();
    if (a.hasAttribute('data-tnav')) { const b = document.querySelector('.nav-group button[data-page="' + a.getAttribute('data-tnav') + '"]'); if (b) { b.click(); window.scrollTo({ top: 0, behavior: 'smooth' }); } return; }
    const el = document.getElementById(a.getAttribute('data-tgo'));
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
})();
${JS_END}
`;
must('// ---- top-level page nav (grows as more reports get added) ----', 'nav handler');
html = html.replace('// ---- top-level page nav (grows as more reports get added) ----', () => js.replace(/^\n/, '') + '// ---- top-level page nav (grows as more reports get added) ----');

if (__hadCRLF) html = html.replace(/\n/g, '\r\n');
fs.writeFileSync(htmlPath, html);
console.log('tab contents: injected for', 9, 'tabs into', htmlPath);
})();

// ================ Dashboard search (2026-11-16) ================
// User: "დასაწყისში, სანამ ტაბები და ქვეტაბები დაიწყება, ჩასვი საძიებო ველი მთელს სიგანეზე, სადაც შესაძლებელი იქნება დეშბორდების, ტაბების და
// ქვეტაბების მოძებნა დასახელებებით. ჩაწერას რომ დაიწყებს, თანდათან იფილტრებოდეს და სთავაზობდეს შეთავაზებებს." A full-width box above the
// nav groups; the index is read from the page itself at load (nav groups = tabs, their buttons = sub-tabs, their links, and every report
// heading inside each sub-tab's page), so it never goes stale as reports are added. Georgian words are mapped to the English names.
// Picking a result opens the tab and scrolls to the report. Idempotent (own markers).
(function () {
const fs = require('fs');
const path = require('path');
const htmlPath = process.env.DASH_HTML ? path.resolve(process.env.DASH_HTML) : path.join(__dirname, 'deals_amount_migration.html');
let html = fs.readFileSync(htmlPath, 'utf8');
const __hadCRLF = html.includes('\r\n'); if (__hadCRLF) html = html.replace(/\r\n/g, '\n');
const NL = String.fromCharCode(10);
const must = (n, what) => { if (!html.includes(n)) throw new Error('anchor not found: ' + what); };
function removeBetween(a, b) { const s = html.indexOf(a); if (s < 0) return; const e = html.indexOf(b, s); if (e < 0) throw new Error('dash-search end marker not found'); html = html.slice(0, s) + html.slice(e + b.length); }

const CSS_MARK = '/* --- dash-search --- */', CSS_END = '/* --- /dash-search --- */';
removeBetween(NL + CSS_MARK, CSS_END);
must('.report-scroll-top > div { height: 1px; }', 'css anchor');
html = html.replace('.report-scroll-top > div { height: 1px; }', () => '.report-scroll-top > div { height: 1px; }' + NL + CSS_MARK + `
.dash-search { position: relative; margin: 8px 0 12px; }
.dash-search-icon { position: absolute; left: 13px; top: 50%; transform: translateY(-50%); width: 17px; height: 17px; color: var(--text-muted); pointer-events: none; }
.dash-search input { width: 100%; box-sizing: border-box; padding: 11px 14px 11px 40px; font-size: 14px; border: 1px solid var(--border); border-radius: 10px; background: var(--surface-1); color: var(--text-primary); }
.dash-search input::placeholder { color: var(--text-muted); }
.dash-search input:focus { outline: 2px solid var(--series-a-soft); border-color: var(--series-a); }
.dash-search-list { position: absolute; left: 0; right: 0; top: calc(100% + 4px); background: var(--surface-1); color: var(--text-primary); border: 1px solid var(--border); border-radius: 10px; box-shadow: 0 10px 30px rgba(0,0,0,.18); z-index: 1500; max-height: 62vh; overflow: auto; padding: 4px; }
.dash-search-item { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 10px; padding: 8px 10px; border-radius: 8px; cursor: pointer; background: transparent; color: var(--text-primary); }
.dash-search-item.on, .dash-search-item:hover { background: var(--page); }
.dash-search-kind { flex: none; width: 64px; font-size: 10.5px; font-weight: 700; text-transform: uppercase; letter-spacing: .04em; color: var(--text-muted); }
.dash-search-name { color: var(--text-primary); font-weight: 600; font-size: 13px; }
.dash-search-name mark { background: #c2ff00; color: #1a1a34; border-radius: 3px; padding: 0 1px; }
.dash-search-path { margin-left: auto; color: var(--text-secondary); font-size: 11.5px; text-align: right; }
.dash-search-foot, .dash-search-empty { padding: 8px 10px; color: var(--text-muted); font-size: 12px; }
@media (max-width: 600px) { .dash-search-path { margin-left: 74px; text-align: left; flex-basis: 100%; } }
.dash-flash { animation: dashFlash 1.8s ease-out; }
@keyframes dashFlash { 0% { box-shadow: 0 0 0 3px #c2ff00; } 100% { box-shadow: 0 0 0 3px transparent; } }
` + CSS_END);

const JS_MARK = '/* ---------- dashboard search ---------- */', JS_END = '/* ---------- /dashboard search ---------- */';
removeBetween(NL + JS_MARK, JS_END);   // keeps the newline after the block, like every other block before the nav anchor
const js = `
${JS_MARK}
(function () {
  const nav = document.getElementById('pageNav');
  if (!nav || document.getElementById('dashSearch')) return;
  const box = document.createElement('div');
  box.className = 'dash-search'; box.id = 'dashSearch';
  box.innerHTML = '<svg class="dash-search-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>'
    + '<input type="search" id="dashSearchInput" autocomplete="off" spellcheck="false" aria-label="Search dashboards" placeholder="Search dashboards, tabs and reports &mdash; e.g. overdue, restructured, funnel, vintage, ვადაგადაცილება">'
    + '<div class="dash-search-list" id="dashSearchList" role="listbox" data-i18n-skip hidden></div>';
  nav.parentNode.insertBefore(box, nav);

  // ---- the index, read from the page: names in both languages, whatever language is on (ui/i18n.js gives window.voltaKa).
  // Read again while searching (at most every 2 s): some tabs draw their titles only after loading.
  const isKa = () => document.documentElement.getAttribute('data-lang') === 'ka';
  const tr = (en, ka) => isKa() ? ka : en;
  const clean = t => String(t || '').replace(/[↑]\\s*(Contents|სარჩევი)/g, '').replace(/[↗]/g, '').replace(/\\s+/g, ' ').trim();
  const HEADS = '.section-title, .coll-sub-title, .pf-title, .logi-open-title, .logi-group-title, .pv-th';
  const first = new WeakMap();   // the text an element had when first seen (English for everything that is in the page from the start)
  let idx = [], builtAt = 0;
  const names = (el, text) => { if (!first.has(el)) first.set(el, text); const f = first.get(el), k = window.voltaKa ? window.voltaKa(f) : null; return { show: text, all: [...new Set([text, f, k || ''])].join(' | ').toLowerCase() }; };
  const buildIndex = () => {
    const seen = {}, out = [];
    const add = (kind, n, path, pathAll, el, target) => { const k = kind + '|' + n.show + '|' + path; if (seen[k] || !n.show) return; seen[k] = 1; out.push({ kind: kind, name: n.show, path: path, low: n.all, hay: n.all + ' | ' + pathAll, el: el, target: target }); };
    nav.querySelectorAll('.nav-group').forEach(g => {
      const tEl = g.querySelector('.nav-group-title');
      const gn = names(tEl || g, clean(tEl && tEl.childNodes.length ? tEl.childNodes[0].textContent : (tEl ? tEl.textContent : '')));
      const items = Array.from(g.querySelectorAll('.nav-group-items button[data-page], .nav-group-items a'));
      const firstBtn = items.find(x => x.tagName === 'BUTTON');
      if (firstBtn || items.length) add('Tab', gn, tr(items.length + ' sub-tab' + (items.length === 1 ? '' : 's'), items.length + ' ქვეტაბი'), '', firstBtn || items[0]);
      items.forEach(it => {
        const n = names(it, clean(it.textContent));
        if (it.tagName === 'A') { add('Link', n, gn.show + tr(' (opens separately)', ' (ცალკე იხსნება)'), gn.all, it); return; }
        add('Sub-tab', n, gn.show, gn.all, it);
        const page = document.getElementById('page-' + it.dataset.page) || document.querySelector('.page[data-page="' + it.dataset.page + '"]');
        if (!page) return;
        page.querySelectorAll(HEADS).forEach(h => {
          const hn = names(h, clean(h.textContent));
          if (!hn.show || hn.show.toLowerCase() === n.show.toLowerCase()) return;
          add('Report', hn, gn.show + ' › ' + n.show, gn.all + ' | ' + n.all, it, h);
        });
      });
    });
    idx = out; builtAt = Date.now();
  };
  buildIndex();

  // ---- Georgian search words <-> English names, for titles that exist in one language only
  const KA = [['ვადაგადაც', 'overdue'], ['ვადაგადაცილ', 'delinquen'], ['რესტრუქტ', 'restructur'], ['ძაბრ', 'funnel'], ['ფანელ', 'funnel'], ['გაყიდვ', 'sales'],
    ['ლოჯისტ', 'logistics'], ['მიწოდ', 'delivery'], ['კლიენტ', 'customer'], ['მომხმარებ', 'customer'], ['პორტფელ', 'portfolio'], ['ქოლექშ', 'collection'],
    ['ამოღებ', 'collect'], ['ლიდ', 'lead'], ['ბრენდ', 'brand'], ['კატეგორ', 'category'], ['ქვეკატეგორ', 'subcategory'], ['მარჟ', 'margin'], ['მოგებ', 'margin'],
    ['განაცხად', 'application'], ['კომიტეტ', 'committee'], ['დახურ', 'closed'], ['გადახდ', 'payment'], ['შენატან', 'instalment'], ['განვადებ', 'installment'],
    ['კალათ', 'bucket'], ['ჩავარდ', 'entries'], ['ვინტაჟ', 'vintage'], ['ყოველდღიურ', 'daily'], ['დღიურ', 'daily'], ['თვიურ', 'monthly'], ['ფინანს', 'finance'],
    ['ბუღალტ', 'accounting'], ['მარკეტინგ', 'marketing'], ['ოპერაცი', 'operations'], ['სტატუს', 'status'], ['მენეჯერ', 'manager'], ['ქალაქ', 'city'],
    ['ვენდორ', 'vendor'], ['პროდუქტ', 'product'], ['რეპორტ', 'report'], ['ანალიზ', 'analy'], ['გაცემ', 'disburs'], ['დაგვიანებ', 'late'], ['ჩამოწერ', 'written off'],
    ['რეზერვ', 'reserve'], ['რეზერვ', 'provision'], ['პროვიზ', 'provision'], ['ჯარიმ', 'penalt'], ['თვითღირებულ', 'cogs'], ['დაბრუნებ', 'return'], ['რისკ', 'risk'], ['შედარებ', 'reconcil']];
  const GEO = /[ა-ჿ]/;
  // a Georgian word is searched by its stem (რეზერვი, რეზერვის, რეზერვები -> რეზერვ)
  const stem = w => { const s = w.replace(/(ების|ებით|ებზე|ებში|ები|ის|ით|ზე|ში|ს|ი|ა|ე|ო)$/, ''); return s.length >= 3 ? s : w; };
  // the other number of an English word (penalty <-> penalties, months -> month); a leading "=" = whole word only,
  // so "months" does not match "Monthly" and "series" does not match "Reserve"
  const enPair = w => w.length < 4 || !/^[a-z]+$/.test(w) || /(ss|us|is)$/.test(w) ? [] : /ies$/.test(w) ? [w.slice(0, -3) + 'y'] : /(x|ch|sh|ss)es$/.test(w) ? ['=' + w.slice(0, -2)]
    : /s$/.test(w) ? ['=' + w.slice(0, -1)] : /[^aeiou]y$/.test(w) ? ['=' + w.slice(0, -1) + 'ies'] : [];
  const toTerms = q => q.toLowerCase().split(/\\s+/).filter(w => /[a-z0-9ა-ჿ]/.test(w)).map(w => GEO.test(w) ? [w, stem(w)].concat(w.length < 3 ? [] : KA.filter(([k]) => w.indexOf(k) === 0 || k.indexOf(w) === 0).map(x => x[1])) : [w].concat(enPair(w), w.length < 3 ? [] : KA.filter(x => [w].concat(enPair(w)).some(f => f.indexOf(x[1]) === 0 || x[1].indexOf(f) === 0)).map(x => x[0])));
  const KIND = { Tab: 0, 'Sub-tab': 1, Report: 2, Link: 3 };
  const KIND_KA = { Tab: 'ტაბი', 'Sub-tab': 'ქვეტაბი', Report: 'რეპორტი', Link: 'ბმული' };
  const wordStart = t => new RegExp('(^|[^a-z0-9ა-ჿ])' + t.replace(/^=/, '').replace(/[^a-z0-9ა-ჿ ]/g, ch => '\\\\' + ch) + (t[0] === '=' ? '(?![a-z0-9])' : ''));
  const search = q => {
    const terms = toTerms(q).map(alts => alts.map(t => [t, wordStart(t)]));
    if (!terms.length) return [];
    const out = [];
    for (const it of idx) {
      let score = 0, ok = true;
      for (const alts of terms) {
        let best = 9;
        for (const [t, re] of alts) {
          if (re.test(it.low)) best = 0;   // any word start = top match, so the kind decides (sub-tab before report)
          else if (t[0] === '=') { if (re.test(it.hay)) best = Math.min(best, 4); }
          else if (it.low.indexOf(t) >= 0) best = Math.min(best, 2);
          else if (it.hay.indexOf(t) >= 0) best = Math.min(best, 4);
        }
        if (best === 9) { ok = false; break; }
        score += best;
      }
      if (ok) out.push([score * 10 + KIND[it.kind], it]);
    }
    out.sort((a, b) => a[0] - b[0] || a[1].name.length - b[1].name.length);
    return out.map(x => x[1]);
  };
  const esc = s => String(s).replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]);
  // highlight the searched words in the shown name (positions first, tags after, so a mark never lands inside another)
  const mark = (name, q) => {
    const low = name.toLowerCase(), on = new Array(name.length).fill(false);
    const at = x => { if (x[0] !== '=') return x.length > 1 ? low.indexOf(x) : -1; const m = wordStart(x).exec(low); return m ? m.index + m[1].length : -1; };
    toTerms(q).forEach(alts => { const t = alts.find(x => at(x) >= 0); if (t) for (let i = at(t), n = t.replace(/^=/, '').length, k = 0; k < n; k++) on[i + k] = true; });
    let h = '', open = false;
    for (let i = 0; i < name.length; i++) { if (on[i] !== open) { h += on[i] ? '<mark>' : '</mark>'; open = on[i]; } h += esc(name[i]); }
    return h + (open ? '</mark>' : '');
  };

  // ---- the dropdown
  const input = document.getElementById('dashSearchInput'), list = document.getElementById('dashSearchList');
  const MAX = 14;
  let res = [], on = 0;
  const paint = () => {
    const q = input.value.trim();
    if (!q) { list.hidden = true; return; }
    if (Date.now() - builtAt > 2000) buildIndex();
    res = search(q);
    on = 0;
    if (!res.length) { list.innerHTML = '<div class="dash-search-empty">' + tr('Nothing found for &ldquo;' + esc(q) + '&rdquo; &mdash; try another word (tab, report or table name).', '&bdquo;' + esc(q) + '&ldquo; ვერ მოიძებნა. სცადეთ სხვა სიტყვა: ტაბის, რეპორტის ან ცხრილის სახელი.') + '</div>'; list.hidden = false; return; }
    list.innerHTML = res.slice(0, MAX).map((it, i) => '<div class="dash-search-item' + (i === on ? ' on' : '') + '" role="option" data-i="' + i + '"><span class="dash-search-kind">' + tr(it.kind, KIND_KA[it.kind]) + '</span><span class="dash-search-name">' + mark(it.name, q) + '</span><span class="dash-search-path">' + esc(it.path) + '</span></div>').join('')
      + (res.length > MAX ? '<div class="dash-search-foot">' + tr((res.length - MAX) + ' more &mdash; type more to narrow it down', 'კიდევ ' + (res.length - MAX) + ' შედეგი &mdash; დააზუსტეთ საძიებო სიტყვა') + '</div>' : '');
    list.hidden = false;
  };
  const setOn = i => { const els = list.querySelectorAll('.dash-search-item'); if (!els.length) return; on = (i + els.length) % els.length; els.forEach((e, k) => e.classList.toggle('on', k === on)); els[on].scrollIntoView({ block: 'nearest' }); };
  const go = it => {
    list.hidden = true; input.value = ''; input.blur();
    if (it.kind === 'Link') { it.el.click(); return; }
    it.el.click();
    if (it.target) {
      const t = it.target;
      setTimeout(() => { t.scrollIntoView({ behavior: 'smooth', block: 'start' }); t.classList.remove('dash-flash'); void t.offsetWidth; t.classList.add('dash-flash'); }, 120);
    } else window.scrollTo({ top: Math.max(0, nav.getBoundingClientRect().top + window.scrollY - 10), behavior: 'smooth' });
  };
  window.addEventListener('voltalang', () => setTimeout(() => { builtAt = 0; if (!list.hidden) paint(); }, 60));   // after the page's own text has changed language
  input.addEventListener('input', paint);
  input.addEventListener('focus', () => { if (input.value.trim()) paint(); });
  input.addEventListener('keydown', e => {
    if (list.hidden) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); setOn(on + 1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setOn(on - 1); }
    else if (e.key === 'Enter') { e.preventDefault(); if (res[on]) go(res[on]); }
    else if (e.key === 'Escape') { list.hidden = true; }
  });
  list.addEventListener('mousedown', e => { const el = e.target.closest('.dash-search-item'); if (el) { e.preventDefault(); go(res[+el.getAttribute('data-i')]); } });
  document.addEventListener('click', e => { if (!box.contains(e.target)) list.hidden = true; });
})();
${JS_END}
`;
must('// ---- top-level page nav (grows as more reports get added) ----', 'nav handler');
html = html.replace('// ---- top-level page nav (grows as more reports get added) ----', () => js.replace(/^\n/, '') + '// ---- top-level page nav (grows as more reports get added) ----');

if (__hadCRLF) html = html.replace(/\n/g, '\r\n');
fs.writeFileSync(htmlPath, html);
console.log('dashboard search: injected into', htmlPath);
})();
