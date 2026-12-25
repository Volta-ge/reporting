/* Sales Analyze > Signed, Not Active: orders with a signed contract (CRM status 11) that are not yet active. */
(function () {
  const D = SIGNED_JSON, page = document.getElementById('page-signedinactive');
  if (!page) return;
  const $ = id => document.getElementById(id);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const lang = () => (window.__voltaLang || localStorage.getItem('voltaLang') || 'ka') === 'en' ? 'en' : 'ka';
  const T = {
    ka: {
      title: 'ხელმოწერილი, მაგრამ არააქტიური',
      note: d => `შეკვეთები, რომლებზეც ხელშეკრულება ხელმოწერილია (CRM-ის სტატუსი „ხელმოწერილია“), მაგრამ განვადება ჯერ არ გააქტიურებულა. ასეთი შეკვეთა „გაყიდვები თვეების მიხედვით“-ში ჯერ არ ითვლება. მონაცემები: ${d} (თბილისის დროით); ლოდინის ხანგრძლივობა ამ მომენტამდეა დათვლილი.`,
      kN: 'შეკვეთები', kSum: 'განვადების თანხა, ₾', kLate: '24 საათზე მეტია ელოდება', kUsual: 'ჩვეულებრივ 24 საათში აქტიურდება',
      sSite: v => `საიტის ფასით ${v} ₾`, sOld: v => `ყველაზე დიდხანს: ${v}`, sLate: v => `${v} ₾`, sUsual: n => `2026 წლის სექტემბრიდან გააქტიურებული ${n} შეკვეთიდან`,
      list: 'შეკვეთები', dup: 'დუბლიკატად მონიშნული', dupLead: 'ესენიც „ხელმოწერილია“ სტატუსშია, მაგრამ CRM-ში დუბლიკატადაა მონიშნული, ამიტომ ზემოთ ჯამში არ ითვლება.',
      h: ['განაცხადი', 'ხელმოწერა', 'ელოდება', 'არხი', 'პროდუქტი', 'საიტის ფასი, ₾', 'განვადების ფასი, ₾', 'წინასწარი შენატანი, ₾', 'ხელმოწერა მონიშნა'],
      crm: 'CRM', web: 'საიტი', total: 'სულ', late: '24 სთ+', none: 'ასეთი შეკვეთა ახლა არ არის', d: 'დღე', hr: 'სთ', min: 'წთ',
    },
    en: {
      title: 'Signed, not active',
      note: d => `Orders whose contract is signed (CRM status "Signed") but whose instalment is not active yet. "Sales by month" does not count them yet. Data as of ${d} (Tbilisi time); the waiting time runs up to that moment.`,
      kN: 'Orders', kSum: 'Instalment amount, ₾', kLate: 'Waiting over 24 hours', kUsual: 'Normally active within 24 hours',
      sSite: v => `${v} ₾ at site prices`, sOld: v => `Longest wait: ${v}`, sLate: v => `${v} ₾`, sUsual: n => `of ${n} orders activated since September 2026`,
      list: 'Orders', dup: 'Marked as duplicate', dupLead: 'These are in status "Signed" too, but the CRM marks them as duplicates, so they are not in the totals above.',
      h: ['Application', 'Signed', 'Waiting', 'Channel', 'Product', 'Site price, ₾', 'Instalment price, ₾', 'Advance, ₾', 'Signature marked by'],
      crm: 'CRM', web: 'Website', total: 'Total', late: '24h+', none: 'No such order right now', d: 'd', hr: 'h', min: 'min',
    },
  };
  const asOf = Date.parse(D.asOf);
  const money = v => Math.round(v).toLocaleString('en-US');
  const tbilisi = iso => new Date(Date.parse(iso) + 4 * 3600e3).toISOString().slice(0, 16).replace('T', ' ');
  const hours = r => (asOf - Date.parse(r.at)) / 3600e3;
  const price = r => r.price == null ? r.site : r.price;
  const wait = (h, t) => {
    const m = Math.max(0, Math.round(h * 60)), d = Math.floor(m / 1440), hh = Math.floor(m % 1440 / 60);
    return d ? `${d} ${t.d} ${hh} ${t.hr}` : hh ? `${hh} ${t.hr} ${m % 60} ${t.min}` : `${m % 60} ${t.min}`;
  };
  const sum = (a, f) => a.reduce((s, r) => s + f(r), 0);

  function table(t, rows) {
    const head = '<tr class="rpt-colhead">' + t.h.map((h, i) => `<td${i === 4 || i === 8 || i === 0 ? ' class="sg-l"' : ''}>${h}</td>`).join('') + '</tr>';
    if (!rows.length) return head + `<tr class="rpt-plain"><td class="sg-l" colspan="${t.h.length}">${t.none}</td></tr>`;
    const body = rows.map(r => `<tr class="rpt-plain"><td class="sg-l sg-nw">#${r.id}</td><td class="sg-nw">${tbilisi(r.at)}</td>` +
      `<td class="sg-nw">${wait(hours(r), t)}${hours(r) > 24 ? `<span class="sg-tag">${t.late}</span>` : ''}</td><td>${r.crm ? t.crm : t.web}</td>` +
      `<td class="sg-l">${esc(r.items || '—')}</td><td>${money(r.site)}</td><td>${r.price == null ? '—' : money(r.price)}</td><td>${money(r.advance)}</td><td class="sg-l">${esc(r.by || '—')}</td></tr>`).join('');
    const total = `<tr class="rpt-section-strong"><td class="sg-l">${t.total}: ${rows.length}</td><td></td><td></td><td></td><td></td><td>${money(sum(rows, r => r.site))}</td>` +
      `<td>${money(sum(rows, price))}</td><td>${money(sum(rows, r => r.advance))}</td><td></td></tr>`;
    return head + body + total;
  }

  function render() {
    const t = T[lang()];
    const byWait = (a, b) => Date.parse(a.at) - Date.parse(b.at);
    const rows = D.rows.filter(r => !r.dup).sort(byWait), dups = D.rows.filter(r => r.dup).sort(byWait);
    const late = rows.filter(r => hours(r) > 24);
    $('sgTitle').textContent = t.title;
    $('sgNote').textContent = t.note(tbilisi(D.asOf));
    const card = (label, value, sub) => `<div class="sg-kpi"><small>${label}</small><b>${value}</b><span>${sub}</span></div>`;
    $('sgKpis').innerHTML = card(t.kN, rows.length, rows.length ? t.sOld(wait(hours(rows[0]), t)) : t.none) +
      card(t.kSum, money(sum(rows, price)), t.sSite(money(sum(rows, r => r.site)))) +
      card(t.kLate, late.length, t.sLate(money(sum(late, price)))) +
      card(t.kUsual, D.usual.n ? Math.round(1000 * D.usual.day1 / D.usual.n) / 10 + '%' : '—', t.sUsual(D.usual.n.toLocaleString('en-US')));
    $('sgListTitle').textContent = t.list;
    $('sgList').tBodies[0].innerHTML = table(t, rows);
    $('sgDupBox').hidden = !dups.length;
    $('sgDupTitle').textContent = t.dup;
    $('sgDupLead').textContent = t.dupLead;
    $('sgDup').tBodies[0].innerHTML = table(t, dups);
  }

  window.addEventListener('voltalang', render);
  render();
})();
