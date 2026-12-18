/* ---------- Portfolio > Provision Statement NBG (prov/build_prov.py, 2026-12-08) ----------
   Loan-loss reserve under NBG President's Order 142/04 (Annex 1), by month-end. Closed months come from prov_frozen.json
   (pinned once, never recomputed); only the current month is recomputed by the daily refresh. Georgian / English switch
   on the tab (localStorage voltaLang, default Georgian); light / dark = the dashboard's own theme button. */
window.__registerPage(['provnbg'], function () {
  const D = typeof PROV_JSON !== 'undefined' ? PROV_JSON : null;
  if (!D || !document.getElementById('page-provnbg') || window.__provNbgDone) return;
  window.__provNbgDone = true;
  const T = {
   ka: {
    title: 'Provision Statement NBG: რეზერვი ეროვნული ბანკის წესით',
    sub: 'რამდენი რეზერვი უნდა ჰქონდეს Volta-ს სესხის პორტფელზე 2026 წლის ყოველი თვის ბოლოს ეროვნული ბანკის პრეზიდენტის 2018 წლის 5 ივლისის ბრძანების №142/04 მიხედვით, და რამდენი დაჯდა ეს P&L-ში. 2027 წლის ბიუჯეტისთვის.',
    xls: '⇩ Excel', yearL: 'წელი',
    colL: 'სესხის უზრუნველყოფა (დანართი №1-ის სვეტი)', cSecured: 'მყარად უზრუნველყოფილი', cUnsec: 'არამყარად უზრუნველყოფილი', cBlank: 'საბლანკო', colHint: 'Volta-ს განვადებები საბლანკოა; დანარჩენი ორი შესადარებლადაა.',
    baseL: 'რეზერვის ბაზა', baseP: 'ძირი', baseG: 'სრული ნაშთი', baseHint: 'წესით რეზერვი ძირზე ითვლება.',
    banner: d => `<b>ყოველი თვის ბოლოს პორტფელი ფიქსირებულია.</b> თვე ითვლება მხოლოდ იმით, რაც იმ დღის ბოლოსთვის იყო ჩაწერილი: იმ დღემდე გაცემული და დაუხურავი სესხები, იმ დღემდე შესრულებული გადახდები და იმ დღეს მოქმედი გრაფიკი. დახურული თვე მერე აღარ იცვლება. ცოცხალია მხოლოდ მიმდინარე თვე (ყვითელი სვეტი, ${d}-მდე). შემოწმება: 30 ნოემბრის რეზერვი, დღევანდელი ბაზით და 2 დეკემბრის არქივის ასლით დათვლილი, ₾88-ით განსხვავდება.`,
    unit: '₾', month: 'სტრიქონი', ytd: '2026 ჯამი<br>იან–ნოე', liveH: d => `დღემდე (${d})`,
    mon: ['იან', 'თებ', 'მარ', 'აპრ', 'მაი', 'ივნ', 'ივლ', 'აგვ', 'სექ', 'ოქტ', 'ნოე', 'დეკ'], days: 'დღე', colName: { secured: 'მყარად უზრუნველყოფილი', unsec: 'არამყარად უზრუნველყოფილი', blank: 'საბლანკო' },
    t1: '1. პორტფელი თვის ბოლოს, ვადაგადაცილების მიხედვით', i1: 'რამდენი სესხი იყო გაცემული და დაუხურავი თვის ბოლო დღეს და რამდენი იყო მათი დარჩენილი ნაშთი. რაოდენობაც და ნაშთიც დაყოფილია იმის მიხედვით, რამდენი დღით იყო სესხი ვადაგადაცილებული იმ დღეს.',
    r_n: 'სესხების რაოდენობა (ცალი)', r_bandsN: 'სესხების რაოდენობა ვადაგადაცილების დღეებით (ცალი):', r_bandsG: 'დარჩენილი ნაშთი, ვადაგადაცილების დღეებით:', r_bal: 'სულ პორტფელი', r_par: 'მათ შორის 30 დღეზე მეტით ვადაგადაცილებული', r_parp: '30+ დღის წილი პორტფელში',
    t2: c => `2. რეზერვი მხოლოდ ვადაგადაცილებით (დანართი №1, „${c}“ სვეტი)`, i2: 'ცხრილი 1-ის თითოეული დიაპაზონის ნაშთი მრავლდება ამ დიაპაზონის განაკვეთზე. ეს წესის საბაზისო მოთხოვნაა.',
    r_res: 'რეზერვი ვადაგადაცილებით',
    t3: '3. საბოლოო საჭირო რეზერვი: წესის დამატებითი მოთხოვნები', i3: 'წესი ვადაგადაცილების გარდა კიდევ სამ რამეს ითხოვს. თითოეულს თავისი დანამატი აქვს, რაც ცხრილ 2-ის რეზერვს ზრდის (დეტალები მეთოდიკაშია).',
    r_cure: '+ 6 გადახდის წესი (მუხ. 4.9)', r_cureX: 'გამოსწორებული სესხი უკეთეს კატეგორიაში 6 გადახდის შემდეგ გადადის', r_restr: '+ რესტრუქტურიზებული სესხი (მუხ. 4.7)', r_restrX: 'მინიმუმ 10%, რესტრუქტურიზაციიდან 6 თვე', r_borr: '+ ერთი კატეგორია მსესხებელზე (მუხ. 3.4)', r_borrX: 'ერთი ადამიანის ყველა სესხი მისი ყველაზე ცუდი სესხის კატეგორიას იღებს',
    r_req: 'საჭირო რეზერვი', r_cov: 'რეზერვი პორტფელის %-ად',
    t4: '4. იგივე საჭირო რეზერვი, კატეგორიების მიხედვით', i4: 'ცხრილი 3-ის შედეგი სხვა ჭრილში: რომელ კატეგორიაში მოხვდა ნაშთი წესის ყველა მოთხოვნის შემდეგ და რამდენი რეზერვი მოდის თითოეულზე. ჯამები ემთხვევა სტრიქონებს 1.16 და 3.5.',
    r_catBal: 'ნაშთი კატეგორიების მიხედვით:', r_catRes: 'რეზერვი კატეგორიების მიხედვით:', catN: { '0': 'სტანდარტული', '0.1': 'საყურადღებო', '0.3': 'არასტანდარტული', '0.5': 'საეჭვო', '1.0': 'უიმედო' }, r_catTot: 'სულ ნაშთი', r_catResTot: 'სულ რეზერვი',
    t5: '5. რეზერვის მოძრაობა და ხარჯი P&L-ში', i5: 'როგორ შეიცვალა რეზერვი თვის განმავლობაში. რეზერვის ზრდა და ჩამოწერილი სესხები P&L-ის ხარჯია. ბოლო სვეტი 2026 წლის იანვარი–ნოემბრის ჯამია.',
    r_open: 'საწყისი რეზერვი', r_openX: 'წინა თვის 3.5', r_charge: '+ ხარჯი P&L-ში', r_wo: '− ჩამოწერილი სესხები', r_woX: 'ჩამოწერისას რეზერვიც მცირდება', r_close: 'საბოლოო რეზერვი', r_disb: 'გაცემული თვეში (ახალი სესხები)', r_chd: 'ხარჯი გაცემულის %-ად', r_chb: 'ხარჯი საშუალო პორტფელის %-ად (თვეში)',
    legend: d => `ყველა თანხა ლარშია, სესხების რაოდენობა ცალობით. ყვითელი სვეტი მიმდინარე თვეა (${d}-მდე) და ის ჯამში არ შედის. ნაშთის სტრიქონებს წლის ჯამი არ აქვს („–“), რადგან ნაშთი თვიდან თვეში არ იკრიბება.`,
    mH: 'მეთოდიკა და დაშვებები',
    method: `<b>წყარო.</b> ეროვნული ბანკის პრეზიდენტის ბრძანება №142/04 (2018 წლის 5 ივლისი), დანართი №1. განაკვეთები ვადაგადაცილების დღეების მიხედვით (0–30 / 31–60 / 61–90 / 91–120 / 121–150 / 151–180 / 180+):<br>
  საბლანკო: 0 / 30 / 50 / 50 / 100 / 100 / 100%; არამყარად უზრუნველყოფილი: 0 / 10 / 30 / 30 / 50 / 50 / 100%; მყარად უზრუნველყოფილი: 0 / 10 / 10 / 30 / 30 / 50 / 100%. 30 დღე ჯერ კიდევ 0%-ია.<br>
  <b>ვადაგადაცილების დღეები</b> ითვლება იმ უძველესი შენატანის ვადიდან, რომელიც თვის ბოლოსთვის გადახდებით ბოლომდე არ იყო დაფარული (იგივე მეთოდი, რაც Collections Monthly-ში).<br>
  <b>ბაზა.</b> რეზერვის პროცენტი სესხის მთელ დარჩენილ ძირზე ვრცელდება (ვადაგადაცილებულ და ჯერ ვადადაუდგომელ ნაწილზე ერთად), რადგან კატეგორია მთელ სესხს ენიჭება. 30 დღეზე მეტად ვადაგადაცილებული პროცენტი და ჯარიმა ბალანსგარეშეა (მუხ. 4.5) და ბაზაში არ შედის. „ძირი“ = დარჩენილი ნაშთი გრაფიკში ჩადებული ფინანსური დანამატის გარეშე (ნაშთი × ნივთის ფასი ÷ გრაფიკის ჯამი; დანამატი შენატანებზე თანაბრად ნაწილდება, ეს მიახლოებაა). „სრული ნაშთი“ = დარჩენილი შენატანები, როგორც Portfolio Analyze-ში.<br>
  <b>6 გადახდის წესი (მუხ. 4.9).</b> უკეთეს კატეგორიაში გადასვლას 6 თანმიმდევრული გადახდა სჭირდება. მოდელში: კატეგორია = ყველაზე ცუდი კატეგორია მიმდინარე და წინა 5 თვის ბოლოს.<br>
  <b>რესტრუქტურიზებული სესხი (მუხ. 4.7)</b> მინიმუმ „საყურადღებო“ (10%) კატეგორიაშია რესტრუქტურიზაციიდან 6 თვე და მანამ, სანამ ვადაგადაცილებულია. ითვლება CRM-ის დამტკიცებული მოთხოვნები (2026 წლის სექტემბრიდან) და ძველი სისტემის „ახალი გრაფიკი“.<br>
  <b>ერთი კატეგორია მსესხებელზე (მუხ. 3.4).</b> ერთი ადამიანის (პირადი ნომრით) ყველა სესხი იღებს მისი ყველაზე ცუდი სესხის კატეგორიას.<br>
  <b>ჩამოწერა.</b> წესით „უიმედო“ (100%) სესხი ბალანსიდან უნდა ჩამოიწეროს (მუხ. 3.7). Volta-მ 2026 წელს ჩამოწერა მხოლოდ იანვარში გააკეთა (88 სესხი), ამიტომ 100%-იანი ნაშთი იზრდება. მათი ჩამოწერა საჭირო რეზერვს და P&L-ის ხარჯს არ ცვლის, მხოლოდ რეზერვსაც და პორტფელსაც ამცირებს. ჩამოწერილი სესხებიდან 2026 წელს თანხა არ ამოღებულა.<br>
  <b>გაუქმებული სესხი</b> (სტატუსი 18: გაიცა, მერე გაუქმდა) პორტფელშია გაცემიდან გაუქმებამდე, 0%-ით.` },
   en: {
    title: 'Provision Statement NBG: reserve under the National Bank rule',
    sub: 'How much reserve Volta’s loan book needed at every 2026 month-end under NBG President’s Order №142/04 of 5 July 2018, and what it cost in the P&L. Prepared for the 2027 budget.',
    xls: '⇩ Excel', yearL: 'Year',
    colL: 'Collateral (Annex 1 column)', cSecured: 'Firmly secured', cUnsec: 'Not firmly secured', cBlank: 'Unsecured (blank)', colHint: 'Volta’s instalment loans are unsecured; the other two are for comparison.',
    baseL: 'Reserve base', baseP: 'Principal', baseG: 'Full balance', baseHint: 'Under the rule the reserve is on principal.',
    banner: d => `<b>Every month-end portfolio is fixed.</b> A month uses only what was recorded by the end of that day: loans disbursed by then and not closed, payments made by then, and the schedule in force that day. A closed month never changes afterwards; only the current month is live (yellow column, to ${d}). Check: the reserve at 30 November from today’s data and from the 2 December archive copy differs by ₾88.`,
    unit: 'GEL', month: 'Line', ytd: '2026 total<br>Jan–Nov', liveH: d => `to date (${d})`,
    mon: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], days: 'days', colName: { secured: 'firmly secured', unsec: 'not firmly secured', blank: 'unsecured (blank)' },
    t1: '1. Portfolio at month-end, by days past due', i1: 'How many loans were disbursed and not yet closed on the last day of the month, and their remaining balance, both split by how many days they were overdue that day.',
    r_n: 'Number of loans', r_bandsN: 'Number of loans by days past due:', r_bandsG: 'Remaining balance by days past due:', r_bal: 'Total portfolio', r_par: 'of which more than 30 days overdue', r_parp: 'Share overdue 30+ days',
    t2: c => `2. Reserve from days past due alone (Annex 1, “${c}” column)`, i2: 'Each band’s balance from table 1 times that band’s rate. This is the rule’s basic requirement.',
    r_res: 'Reserve from days past due',
    t3: '3. Required reserve: the rule’s additional requirements', i3: 'Besides days past due, the rule requires three more things; each adds to table 2’s reserve (details under Method).',
    r_cure: '+ six-payment rule (Art. 4.9)', r_cureX: 'a cured loan moves to a better category only after 6 payments', r_restr: '+ restructured loans (Art. 4.7)', r_restrX: 'at least 10% for 6 months after restructuring', r_borr: '+ one category per borrower (Art. 3.4)', r_borrX: 'all loans of one person take their worst loan’s category',
    r_req: 'Required reserve', r_cov: 'Reserve as % of portfolio',
    t4: '4. The same required reserve, by category', i4: 'Table 3’s result seen another way: which category each balance ended up in after every requirement, and the reserve on each. Totals equal lines 1.16 and 3.5.',
    r_catBal: 'Balance by category:', r_catRes: 'Reserve by category:', catN: { '0': 'Standard', '0.1': 'Watch', '0.3': 'Substandard', '0.5': 'Doubtful', '1.0': 'Loss' }, r_catTot: 'Total balance', r_catResTot: 'Total reserve',
    t5: '5. Reserve movement and the P&L charge', i5: 'How the reserve changed during the month. The increase plus loans written off is the P&L charge. The last column is January–November 2026.',
    r_open: 'Opening reserve', r_openX: 'previous month’s 3.5', r_charge: '+ Charge to P&L', r_wo: '− Loans written off', r_woX: 'writing off also reduces the reserve', r_close: 'Closing reserve', r_disb: 'Disbursed in the month (new loans)', r_chd: 'Charge as % of disbursed', r_chb: 'Charge as % of average portfolio (monthly)',
    legend: d => `All amounts in GEL, loans in units. The yellow column is the current month (to ${d}) and is not in the total. Balance lines have no year total (“–”) because balances do not add up across months.`,
    mH: 'Method and assumptions',
    method: `<b>Source.</b> NBG President’s Order №142/04 (5 July 2018), Annex 1. Rates by days past due (0–30 / 31–60 / 61–90 / 91–120 / 121–150 / 151–180 / 180+):<br>
  unsecured (blank): 0 / 30 / 50 / 50 / 100 / 100 / 100%; not firmly secured: 0 / 10 / 30 / 30 / 50 / 50 / 100%; firmly secured: 0 / 10 / 10 / 30 / 30 / 50 / 100%. 30 days is still 0%.<br>
  <b>Days past due</b> run from the due date of the oldest instalment that the payments made by the month-end had not fully covered (the Collections Monthly method).<br>
  <b>Base.</b> The rate applies to the loan’s whole remaining principal, overdue and not yet due alike, because the category is given to the whole loan. Interest and penalties more than 30 days overdue are off balance (Art. 4.5) and are not in the base. “Principal” = remaining balance without the financing markup built into the schedule (balance × item price ÷ schedule total; the markup is spread evenly over instalments, an approximation). “Full balance” = the instalments still to be paid, as in Portfolio Analyze.<br>
  <b>Six-payment rule (Art. 4.9).</b> A loan moves to a better category only after 6 consecutive payments. Modelled as the worst category of the current and the previous 5 month-ends.<br>
  <b>Restructured loans (Art. 4.7)</b> are at least “Watch” (10%) for 6 months after the restructuring and while overdue. Includes approved CRM requests (from September 2026) and the old system’s “new schedule” rebuilds.<br>
  <b>One category per borrower (Art. 3.4).</b> All loans of one person (by personal number) take their worst loan’s category.<br>
  <b>Write-offs.</b> The rule says “Loss” (100%) loans must be written off the balance (Art. 3.7). In 2026 Volta wrote off only in January (88 loans), so the 100% balance keeps growing. Writing them off does not change the required reserve or the P&L charge; it takes them out of both the reserve and the portfolio. Nothing was recovered on written-off loans in 2026.<br>
  <b>Cancelled loans</b> (status 18: issued, then cancelled) are in the portfolio from disbursement to cancellation, at 0%.` }
  };
  let L = (() => { try { return localStorage.getItem('voltaLang') === 'en' ? 'en' : 'ka'; } catch (e) { return 'ka'; } })(), B = 1, COL = 'blank', YEAR = null;
  const t = k => T[L][k];
  const BAND_N = { d0: '0–30', d31: '31–60', d61: '61–90', d91: '91–120', d121: '121–150', d151: '151–180', d181: '180+' };
  const BANDS = Object.keys(D.rates.blank), CATS = ['0', '0.1', '0.3', '0.5', '1.0'];
  const all = D.points;
  const closedAll = all.filter(p => !p.live);
  const YEARS = [...new Set(all.filter(p => p.d >= '2026').map(p => p.d.slice(0, 4)))].sort();
  YEAR = closedAll.length ? closedAll[closedAll.length - 1].d.slice(0, 4) : YEARS[YEARS.length - 1];
  if (YEAR < '2026') YEAR = '2026';
  let P = [], liveIdx = -1;
  const setYear = () => { P = all.filter(p => p.d.slice(0, 4) === YEAR); liveIdx = P.findIndex(p => p.live); };
  const prevOf = p => all[all.indexOf(p) - 1];
  const kf = v => (Math.round(v) || 0).toLocaleString('en-US');
  const nf = kf;
  const pf = v => (v * 100).toFixed(1) + '%';
  const sum = a => a.reduce((s, x) => s + x, 0);
  const monOf = p => t('mon')[+p.d.slice(5, 7) - 1];
  const liveDay = () => { const p = all.find(x => x.live); return p ? `${+p.d.slice(8)} ${monOf(p)}` : ''; };
  const bal = (p, k) => p.bands[k][1 + B], tot = p => p.total[1 + B];
  const C = p => p.cols[COL];
  const reqRes = p => C(p).reserve.borrower[B];
  const rate = k => D.rates[COL][k];
  const ytdLabel = () => { const c = P.filter(p => !p.live); return c.length ? `${YEAR} ${L === 'en' ? 'total' : 'ჯამი'}<br>${monOf(c[0])}–${monOf(c[c.length - 1])}` : YEAR; };

  function model() {
    const T1 = [], T2 = [], T3 = [], T4 = [], T5 = [];
    const row = (arr, code, label, fx, vals, ytd, cls = '', fmt = kf) => arr.push({ code, label, fx, vals, ytd, cls, fmt });
    row(T1, '1.1', t('r_n'), '= 1.2 + … + 1.8', P.map(p => p.total[0]), null, 'key', nf);
    T1.push({ grp: t('r_bandsN') });
    BANDS.forEach((k, i) => row(T1, '1.' + (i + 2), `${BAND_N[k]} ${t('days')}`, '', P.map(p => p.bands[k][0]), null, '', nf));
    T1.push({ grp: t('r_bandsG') });
    BANDS.forEach((k, i) => row(T1, '1.' + (i + 9), `${BAND_N[k]} ${t('days')}`, '', P.map(p => bal(p, k)), null));
    row(T1, '1.16', t('r_bal'), '= 1.9 + … + 1.15', P.map(tot), null, 'tot');
    row(T1, '1.17', t('r_par'), '= 1.10 + … + 1.15', P.map(p => sum(BANDS.slice(1).map(k => bal(p, k)))), null);
    row(T1, '1.18', t('r_parp'), '= 1.17 ÷ 1.16', P.map(p => sum(BANDS.slice(1).map(k => bal(p, k))) / tot(p)), null, 'pc', pf);
    BANDS.forEach((k, i) => row(T2, '2.' + (i + 1), `${BAND_N[k]} ${t('days')}`, `= 1.${i + 9} × ${Math.round(rate(k) * 100)}%`, P.map(p => bal(p, k) * rate(k)), null));
    row(T2, '2.8', t('r_res'), '= 2.1 + … + 2.7', P.map(p => sum(BANDS.map(k => bal(p, k) * rate(k)))), null, 'tot');
    row(T3, '3.1', t('r_res'), '= 2.8', P.map(p => C(p).reserve.pure[B]), null);
    row(T3, '3.2', t('r_cure'), t('r_cureX'), P.map(p => C(p).reserve.cure[B] - C(p).reserve.pure[B]), null);
    row(T3, '3.3', t('r_restr'), t('r_restrX'), P.map(p => C(p).reserve.restr[B] - C(p).reserve.cure[B]), null);
    row(T3, '3.4', t('r_borr'), t('r_borrX'), P.map(p => C(p).reserve.borrower[B] - C(p).reserve.restr[B]), null);
    row(T3, '3.5', t('r_req'), '= 3.1 + 3.2 + 3.3 + 3.4', P.map(reqRes), null, 'tot');
    row(T3, '3.6', t('r_cov'), '= 3.5 ÷ 1.16', P.map(p => reqRes(p) / tot(p)), null, 'pc', pf);
    T4.push({ grp: t('r_catBal') });
    CATS.forEach((c, i) => row(T4, '4.' + (i + 1), `${t('catN')[c]} (${Math.round(+c * 100)}%)`, '', P.map(p => C(p).cats[c][1 + B]), null));
    row(T4, '4.6', t('r_catTot'), '= 4.1 + … + 4.5 = 1.16', P.map(p => sum(CATS.map(c => C(p).cats[c][1 + B]))), null, 'key');
    T4.push({ grp: t('r_catRes') });
    CATS.forEach((c, i) => row(T4, '4.' + (i + 7), t('catN')[c], `= 4.${i + 1} × ${Math.round(+c * 100)}%`, P.map(p => C(p).cats[c][1 + B] * +c), null));
    row(T4, '4.12', t('r_catResTot'), '= 4.7 + … + 4.11 = 3.5', P.map(p => sum(CATS.map(c => C(p).cats[c][1 + B] * +c))), null, 'tot');
    const open = P.map(p => { const pv = prevOf(p); return pv ? pv.cols[COL].reserve.borrower[B] : 0; });
    const wo = P.map(p => p.wo[1 + B]), close = P.map(reqRes), charge = P.map((p, i) => close[i] - open[i] + wo[i]);
    const disbV = P.map(p => B === 1 ? p.disb[2] : p.disb[1]);   // principal base -> item price, full balance -> instalment (contract) amount
    const ci = P.map((p, i) => i !== liveIdx), nC = ci.filter(Boolean).length;
    const ys = a => sum(a.filter((_, i) => ci[i]));
    const lastClosed = liveIdx >= 0 ? liveIdx - 1 : P.length - 1;
    row(T5, '5.1', t('r_open'), t('r_openX'), open, open[0]);
    row(T5, '5.2', t('r_charge'), '= 5.4 − 5.1 + 5.3', charge, ys(charge), 'key');
    row(T5, '5.3', t('r_wo'), t('r_woX'), wo.map(v => -v), -ys(wo));
    row(T5, '5.4', t('r_close'), '= 5.1 + 5.2 − 5.3 = 3.5', close, lastClosed >= 0 ? close[lastClosed] : null, 'tot');
    row(T5, '5.5', t('r_disb'), '', disbV, ys(disbV));
    row(T5, '5.6', t('r_chd'), '= 5.2 ÷ 5.5', charge.map((c, i) => disbV[i] ? c / disbV[i] : 0), ys(disbV) ? ys(charge) / ys(disbV) : null, 'pc', pf);
    const avgP = P.map(p => { const pv = prevOf(p); return pv ? (pv.total[1 + B] + tot(p)) / 2 : tot(p); });
    const chb = charge.map((c, i) => c / avgP[i]);
    row(T5, '5.7', t('r_chb'), L === 'en' ? '= 5.2 ÷ ½(previous month’s 1.16 + 1.16)' : '= 5.2 ÷ ½(წინა თვის 1.16 + 1.16)', chb, nC ? ys(chb) / nC : null, 'pc', pf);
    return [[t('t1'), t('i1'), T1], [t('t2')(t('colName')[COL]), t('i2'), T2], [t('t3'), t('i3'), T3], [t('t4'), t('i4'), T4], [t('t5'), t('i5'), T5]];
  }
  const head = () => `<tr class="head"><td>${L === 'en' ? 'Line' : 'სტრიქონი'} <span class="pv-unit">(${t('unit')})</span></td>${P.map((p, i) => `<td class="${i === liveIdx ? 'live' : ''}">${monOf(p)}${i === liveIdx ? '*' : ''}</td>`).join('')}<td class="ytd">${ytdLabel()}</td></tr>`;
  const cols = () => `<colgroup><col class="c0">${P.map(() => '<col>').join('')}<col></colgroup>`;
  function render() {
    const M = model();
    document.getElementById('pvTables').innerHTML = M.map(([title, intro, rows]) => `<p class="pv-tt">${title} <span class="pv-unit">· ${t('unit')}</span></p><p class="pv-ti">${intro}</p><table class="st">${cols()}<tbody>${head()}${rows.map(r => r.grp ? `<tr class="grp"><td colspan="${P.length + 2}">${r.grp}</td></tr>` :
      `<tr class="${r.cls}"><td><span class="code">${r.code}</span>${r.label}${r.fx ? `<span class="fx">${r.fx}</span>` : ''}</td>${r.vals.map((v, i) => `<td class="${i === liveIdx ? 'live' : ''}">${r.fmt(v)}</td>`).join('')}<td class="ytd">${r.ytd === null || r.ytd === undefined ? '–' : r.fmt(r.ytd)}</td></tr>`).join('')}</tbody></table>`).join('');
    return M;
  }
  function paint() {
    setYear();
    const pg = document.getElementById('page-provnbg');
    pg.querySelectorAll('[data-pvi]').forEach(e => { const v = t(e.dataset.pvi); if (typeof v === 'string') e.textContent = v; });
    pg.querySelectorAll('[data-pvlang]').forEach(b => b.setAttribute('aria-pressed', b.dataset.pvlang === L ? 'true' : 'false'));
    pg.querySelectorAll('#pvBaseSeg button').forEach(b => b.setAttribute('aria-pressed', +b.dataset.b === B ? 'true' : 'false'));
    pg.querySelectorAll('#pvColSeg button').forEach(b => b.setAttribute('aria-pressed', b.dataset.c === COL ? 'true' : 'false'));
    document.getElementById('pvYearSeg').innerHTML = YEARS.map(y => `<button type="button" data-y="${y}" aria-pressed="${y === YEAR}">${y}</button>`).join('');
    document.getElementById('pvBanner').innerHTML = t('banner')(liveDay()) + ` <span class="pv-hint">(${D.generatedAt})</span>`;
    document.getElementById('pvLegend').textContent = '* ' + t('legend')(liveDay());
    document.getElementById('pvMethod').innerHTML = t('method');
    render();
  }
  const pg = document.getElementById('page-provnbg');
  pg.querySelectorAll('[data-pvlang]').forEach(b => b.addEventListener('click', () => { L = b.dataset.pvlang; try { localStorage.setItem('voltaLang', L); } catch (e) {} paint(); }));
  pg.querySelectorAll('#pvBaseSeg button').forEach(b => b.addEventListener('click', () => { B = +b.dataset.b; paint(); }));
  pg.querySelectorAll('#pvColSeg button').forEach(b => b.addEventListener('click', () => { COL = b.dataset.c; paint(); }));
  document.getElementById('pvYearSeg').addEventListener('click', e => { const b = e.target.closest('[data-y]'); if (b) { YEAR = b.dataset.y; paint(); } });

  // ---- Excel: the five tables on one sheet, in full GEL, styled like the page
  let xl = null;
  const loadXL = () => window.ExcelJS ? Promise.resolve(window.ExcelJS) : (xl || (xl = new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'https://cdnjs.cloudflare.com/ajax/libs/exceljs/4.4.0/exceljs.min.js'; s.onload = () => ok(window.ExcelJS); s.onerror = () => { xl = null; no(); }; document.head.appendChild(s); })));
  function save(blob, name) {
    const fb = () => { const u = URL.createObjectURL(blob), a = document.createElement('a'); a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 1000); };
    if (window.claude && window.claude.use) window.claude.use('downloads').then(d => d ? d.save({ filename: name, data: blob }).catch(() => {}) : fb()).catch(fb); else fb();
  }
  const FILL = { title: ['FF1A1A34', 'FFC2FF00'], head: ['FF2B2B4F', 'FFFFFFFF'], grp: ['FFE9E9F1', 'FF1A1A34'], tot: ['FFC2FF00', 'FF1A1A34'], key: ['FFF5FFD6', 'FF1A1A34'] };
  const thin = { style: 'thin', color: { argb: 'FFD4D4DE' } };
  function styleRow(row, cls, n) {
    const k = FILL[cls];
    for (let i = 1; i <= n; i++) { const c = row.getCell(i); c.font = { name: 'Arial', size: 10, bold: !!k, italic: cls === 'pc', color: { argb: k ? k[1] : 'FF1A1A34' } };
      if (k) c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: k[0] } }; c.border = { top: thin, bottom: thin, left: thin, right: thin };
      c.alignment = { horizontal: i > 2 ? 'right' : 'left', vertical: 'top', wrapText: i <= 2 }; }
  }
  document.getElementById('pvXls').addEventListener('click', async e => {
    const btn = e.currentTarget; btn.disabled = true;
    try {
      const X = await loadXL(), wb = new X.Workbook(), ws = wb.addWorksheet('Provision NBG ' + YEAR), n = P.length + 3;
      styleRow(ws.addRow([t('title')]), 'title', n); ws.mergeCells(1, 1, 1, n);
      ws.addRow([`${t('colL')}: ${t('colName')[COL]} · ${t('baseL')}: ${B ? t('baseP') : t('baseG')} · ${YEAR} · GEL`]); ws.addRow([]);
      for (const [title, intro, rows] of model()) {
        const tr = ws.addRow([title]); styleRow(tr, 'title', n); ws.mergeCells(tr.number, 1, tr.number, n);
        const ir = ws.addRow([intro]); ws.mergeCells(ir.number, 1, ir.number, n); ir.getCell(1).alignment = { wrapText: true }; ir.height = 30;
        styleRow(ws.addRow([L === 'en' ? 'Line' : 'სტრიქონი', L === 'en' ? 'Formula' : 'ფორმულა', ...P.map((p, i) => `${monOf(p)} ${p.d.slice(0, 4)}${i === liveIdx ? ' (' + p.d + ')' : ''}`), ytdLabel().replace('<br>', ' ')]), 'head', n);
        for (const r of rows) {
          if (r.grp) { const g = ws.addRow([r.grp]); styleRow(g, 'grp', n); ws.mergeCells(g.number, 1, g.number, n); continue; }
          const isP = r.fmt === pf, rd = v => v === null || v === undefined ? null : Math.round(v * (isP ? 10000 : 100)) / (isP ? 10000 : 100);
          const x = ws.addRow([`${r.code} ${r.label}`, r.fx, ...r.vals.map(rd), rd(r.ytd)]); styleRow(x, r.cls, n);
          for (let i = 3; i <= n; i++) x.getCell(i).numFmt = isP ? '0.0%' : '#,##0;(#,##0);-';
        }
        ws.addRow([]);
      }
      ws.getColumn(1).width = 50; ws.getColumn(2).width = 34; for (let i = 3; i <= n; i++) ws.getColumn(i).width = 13;
      ws.views = [{ state: 'frozen', xSplit: 2, ySplit: 3 }];
      const d = new Date(), today = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
      save(new Blob([await wb.xlsx.writeBuffer()], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `Provision Statement NBG - ${today}.xlsx`);
    } catch (err) { } finally { btn.disabled = false; }
  });
  paint();

});
