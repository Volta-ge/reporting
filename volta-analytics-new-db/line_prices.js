// Fixed sale price and purchase cost of every sold order line since the new database (user, 2026-12-29: a price or cost that
// changes later must not touch past sales). line_prices.tsv (committed, also read by src/NewDbReport.php) holds, per order line:
//   sale   = the instalment price per unit the CRM stored on the sale itself (order_items.crm_installment_price)
//   cost   = the purchase price per unit; source 'own' = recorded on the line in logistics (crm_line_fulfillment.vendor_price),
//            'est' = no such price yet: the vendor's price list / the catalogue cost as it was when the line was first seen
//   month  = the month of the sale
// An estimate never moves again; it is only replaced, once, by the line's own price. The line's own price and the stored sale
// price follow the CRM while the month is open and are locked GRACE_DAYS after it ends. To correct a locked line, edit the file.
// The first version of the file was rebuilt from the daily builds kept in git since 2026-10-22.
const fs = require('fs');
const path = require('path');
const FILE = path.join(__dirname, 'line_prices.tsv');
const GRACE_DAYS = 3;
const num = v => (v === undefined || v === null || v === '' || v === 'NULL' || !(+v > 0) ? 0 : +v);

const pins = new Map();
if (fs.existsSync(FILE)) {
  for (const l of fs.readFileSync(FILE, 'utf8').split(/\r?\n/).slice(1)) {
    if (!l) continue;
    const [id, month, sale, cost, source] = l.split('\t');
    pins.set(+id, { month, sale: num(sale), cost: num(cost), source });
  }
}
const pad = n => String(n).padStart(2, '0');
const now = new Date(), today = now.getFullYear() + '-' + pad(now.getMonth() + 1) + '-' + pad(now.getDate());
function isClosed(month) {
  const [y, m] = month.split('-').map(Number);
  return today > (m === 12 ? (y + 1) + '-01' : y + '-' + pad(m + 1)) + '-' + pad(GRACE_DAYS);
}
// r: line_id, sale_month, inst (stored instalment price per unit), own, est -> { sale, cost } per unit, 0 = unknown
function settle(r) {
  const id = +r.line_id, p = pins.get(id), inst = num(r.inst), own = num(r.own), est = num(r.est);
  const month = p ? p.month : r.sale_month, closed = isClosed(month);
  const sale = p && p.sale && (closed || !inst) ? p.sale : inst;
  let cost = 0, source = '';
  if (p && p.source === 'own' && (closed || !own)) { cost = p.cost; source = 'own'; }
  else if (own) { cost = own; source = 'own'; }
  else if (p && p.cost) { cost = p.cost; source = p.source; }
  else if (est) { cost = est; source = 'est'; }
  if (sale || cost) pins.set(id, { month, sale, cost, source });
  return { sale, cost };
}
function save() {
  const rows = [...pins].sort((a, b) => a[0] - b[0]).map(([id, p]) => [id, p.month, p.sale || '', p.cost || '', p.source].join('\t'));
  fs.writeFileSync(FILE, 'line_id\tmonth\tsale\tcost\tsource\n' + rows.join('\n') + '\n');
}
module.exports = { settle, save };
