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

    banner: d => `<b>ყოველი თვის ბოლოს პორტფელი ფიქსირებულია.</b> თვე ითვლება მხოლოდ იმით, რაც იმ დღის ბოლოსთვის იყო ჩაწერილი: იმ დღემდე გაცემული და დაუხურავი სესხები, იმ დღემდე შესრულებული გადახდები და იმ დღეს მოქმედი გრაფიკი. დახურული თვე მერე აღარ იცვლება. ცოცხალია მხოლოდ მიმდინარე თვე (ყვითელი სვეტი, ${d}-მდე). შემოწმება: 30 ნოემბრის რეზერვი, დღევანდელი ბაზით და 2 დეკემბრის არქივის ასლით დათვლილი, ₾88-ით განსხვავდება.`,
    unit: '₾', month: 'სტრიქონი', ytd: '2026 ჯამი<br>იან–ნოე', liveH: d => `დღემდე (${d})`,
    mon: ['იან', 'თებ', 'მარ', 'აპრ', 'მაი', 'ივნ', 'ივლ', 'აგვ', 'სექ', 'ოქტ', 'ნოე', 'დეკ'], days: 'დღე', colName: { secured: 'მყარად უზრუნველყოფილი', unsec: 'არამყარად უზრუნველყოფილი', blank: 'საბლანკო' },
    t1b: '1ა. პორტფელს გარეთ: დარიცხული ჯარიმა', i1b: 'დარიცხული, გადაუხდელი ჯარიმა განვადების ნაშთში (1.16) და რეზერვში არ შედის (რესტრუქტურიზაციისას ახალ განვადების თანხაში გაერთიანებული ჯარიმა კი ძირად ითვლება). აქ ცალკეა ნაჩვენები, რამდენი იყო დარიცხული და გადაუხდელი პორტფელის სესხებზე იმ დღეს, ვადაგადაცილების ჯგუფების მიხედვით. წყაროა CRM-ის ჩანაწერები: სექტემბრისა და ოქტომბრის ბოლო შეფასებითია, სექტემბრამდე ჩანაწერი არ არსებობს (–).',
    r_penN: 'სესხები დარიცხული ჯარიმით (ცალი)', r_pen: 'სულ დარიცხული ჯარიმა',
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
  <b>ბაზა.</b> რეზერვის პროცენტი სესხის მთელ დარჩენილ ნაშთზე ვრცელდება (ვადაგადაცილებულ და ჯერ ვადადაუდგომელ შენატანებზე ერთად), რადგან კატეგორია მთელ სესხს ენიჭება. განვადებაში საპროცენტო ნამატი არ არის: განვადების თანხა ნივთის ფასია, ამიტომ ნაშთი = დარჩენილი შენატანები სრულად, როგორც Portfolio Analyze-ში. ჯარიმა ბაზაში არ შედის.<br>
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

    banner: d => `<b>Every month-end portfolio is fixed.</b> A month uses only what was recorded by the end of that day: loans disbursed by then and not closed, payments made by then, and the schedule in force that day. A closed month never changes afterwards; only the current month is live (yellow column, to ${d}). Check: the reserve at 30 November from today’s data and from the 2 December archive copy differs by ₾88.`,
    unit: 'GEL', month: 'Line', ytd: '2026 total<br>Jan–Nov', liveH: d => `to date (${d})`,
    mon: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], days: 'days', colName: { secured: 'firmly secured', unsec: 'not firmly secured', blank: 'unsecured (blank)' },
    t1b: '1a. Outside the portfolio: accrued penalties', i1b: 'Accrued, unpaid penalties are not part of the instalment balance (1.16) or of the reserve (a penalty merged into a new instalment amount at restructuring does count as principal). Shown separately: the accrued, unpaid penalty on the loans of the portfolio on that day, by days past due. Source: the CRM’s records; the ends of September and October are its own estimates, and there are no records before September (–).',
    r_penN: 'Loans with accrued penalty', r_pen: 'Total accrued penalty',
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
  <b>Base.</b> The rate applies to the loan’s whole remaining balance, overdue and not yet due instalments alike, because the category is given to the whole loan. Instalment sales carry no interest: the instalment amount is the price of the item, so the balance is all the instalments still to be paid, as in Portfolio Analyze. Penalties are not in the base.<br>
  <b>Six-payment rule (Art. 4.9).</b> A loan moves to a better category only after 6 consecutive payments. Modelled as the worst category of the current and the previous 5 month-ends.<br>
  <b>Restructured loans (Art. 4.7)</b> are at least “Watch” (10%) for 6 months after the restructuring and while overdue. Includes approved CRM requests (from September 2026) and the old system’s “new schedule” rebuilds.<br>
  <b>One category per borrower (Art. 3.4).</b> All loans of one person (by personal number) take their worst loan’s category.<br>
  <b>Write-offs.</b> The rule says “Loss” (100%) loans must be written off the balance (Art. 3.7). In 2026 Volta wrote off only in January (88 loans), so the 100% balance keeps growing. Writing them off does not change the required reserve or the P&L charge; it takes them out of both the reserve and the portfolio. Nothing was recovered on written-off loans in 2026.<br>
  <b>Cancelled loans</b> (status 18: issued, then cancelled) are in the portfolio from disbursement to cancellation, at 0%.` }
  };
  let L = (() => { try { return localStorage.getItem('voltaLang') === 'en' ? 'en' : 'ka'; } catch (e) { return 'ka'; } })(), COL = 'blank', YEAR = null;
  const B = 0;   // balance = all instalments still to be paid: the instalment amount is the price of the item, there is no interest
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
    const T1 = [], T1b = [], T2 = [], T3 = [], T4 = [], T5 = [];
    const row = (arr, code, label, fx, vals, ytd, cls = '', fmt = kf) => arr.push({ code, label, fx, vals, ytd, cls, fmt });
    row(T1, '1.1', t('r_n'), '= 1.2 + … + 1.8', P.map(p => p.total[0]), null, 'key', nf);
    T1.push({ grp: t('r_bandsN') });
    BANDS.forEach((k, i) => row(T1, '1.' + (i + 2), `${BAND_N[k]} ${t('days')}`, '', P.map(p => p.bands[k][0]), null, '', nf));
    T1.push({ grp: t('r_bandsG') });
    BANDS.forEach((k, i) => row(T1, '1.' + (i + 9), `${BAND_N[k]} ${t('days')}`, '', P.map(p => bal(p, k)), null));
    row(T1, '1.16', t('r_bal'), '= 1.9 + … + 1.15', P.map(tot), null, 'tot');
    row(T1, '1.17', t('r_par'), '= 1.10 + … + 1.15', P.map(p => sum(BANDS.slice(1).map(k => bal(p, k)))), null);
    row(T1, '1.18', t('r_parp'), '= 1.17 ÷ 1.16', P.map(p => sum(BANDS.slice(1).map(k => bal(p, k))) / tot(p)), null, 'pc', pf);
    const orDash = v => v === null ? '–' : kf(v);                    // no CRM record for that month-end
    row(T1b, '1.19', t('r_penN'), '', P.map(p => p.pen ? p.pen.n : null), null, 'key', orDash);
    BANDS.forEach((k, i) => row(T1b, '1.' + (i + 20), `${BAND_N[k]} ${t('days')}`, '', P.map(p => p.pen ? p.pen.bands[k] : null), null, '', orDash));
    row(T1b, '1.27', t('r_pen'), '= 1.20 + … + 1.26', P.map(p => p.pen ? p.pen.total : null), null, 'tot', orDash);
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
    const disbV = P.map(p => p.disb[1]);                              // instalment sales of the month (the price of the items sold on instalment)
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
    return [[t('t1'), t('i1'), T1], [t('t1b'), t('i1b'), T1b], [t('t2')(t('colName')[COL]), t('i2'), T2], [t('t3'), t('i3'), T3], [t('t4'), t('i4'), T4], [t('t5'), t('i5'), T5]];
  }
  const head = () => `<tr class="head"><td>${L === 'en' ? 'Line' : 'სტრიქონი'} <span class="pv-unit">(${t('unit')})</span></td>${P.map((p, i) => `<td class="${i === liveIdx ? 'live' : ''}">${monOf(p)}${i === liveIdx ? '*' : ''}</td>`).join('')}<td class="ytd">${ytdLabel()}</td></tr>`;
  const cols = () => `<colgroup><col class="c0">${P.map(() => '<col>').join('')}<col></colgroup>`;
  function render() {
    const M = model();
    document.getElementById('pvTables').innerHTML = M.map(([title, intro, rows]) => `<p class="pv-tt">${title} <span class="pv-unit">· ${t('unit')}</span></p><p class="pv-ti">${intro}</p><table class="st">${cols()}<tbody>${head()}${rows.map(r => r.grp ? `<tr class="grp"><td colspan="${P.length + 2}">${r.grp}</td></tr>` :
      `<tr class="${r.cls}"><td><span class="code">${r.code}</span>${r.label}${r.fx ? `<span class="fx">${r.fx}</span>` : ''}</td>${r.vals.map((v, i) => `<td class="${i === liveIdx ? 'live' : ''}">${r.fmt(v)}</td>`).join('')}<td class="ytd">${r.ytd === null || r.ytd === undefined ? '–' : r.fmt(r.ytd)}</td></tr>`).join('')}</tbody></table>`).join('');
    return M;
  }
  // ---------------- 2027 forecast (2026-12-24): tables 6-8 ----------------
  // 6: what actually moved between days-past-due bands in each closed month of 2026 (GEL, and % of the band's balance a month
  //    earlier), with the average of the last 3 closed months. 7: that average repeated for every month of 2027, editable.
  // 8: table 9 × balances + the sales plan = month-end portfolio by band, reserve and P&L charge. Start = the actual book of
  //    31 December 2026, and until that day closes the actual book of the current date (moves with every daily refresh).
  //    2027 is a plan from that start: rates stay those of the last closed months of 2026. No write-offs are assumed.
  // Typed values are kept in this browser (localStorage voltaPvFc2): "y|id" = the whole year, "2027-03|id" = one month.
  const PLAN = {                                  // finance team's 2027 plan, GEL, Jan..Dec (given 2026-12-24)
    inst: [1105757, 1194478, 1172555, 1367749, 1372472, 1956665, 2022376, 1467786, 1754425, 1549675, 1894700, 2141926],
    tot: { inst: 19000563 }   // the plan's own total (its cells are rounded)
  };
  const FT = {
    ka: {
      vMain: 'მთავარი', vAll: 'დეტალური ჩაშლა',
      t6m: '8. შემდეგ ბაქეთში გადასვლა: ფაქტი 2026',
      i6m: 'თითო უჯრაში ზევით თანხაა, ქვევით პროცენტი: თვის დასაწყისში ბაქეთში მყოფი ნაშთიდან რამდენი გადავიდა თვის ბოლოს შემდეგ ბაქეთში. გამოყოფილი სამი თვე შედის საშუალოში (ბოლო სვეტი).',
      t7m: '9. 2027: შემდეგ ბაქეთში გადასვლა',
      i7m: 'ყვითელ უჯრაში პროცენტია (ყველა თვეში ბოლო 3 თვის საშუალო), ქვევით კი შესაბამისი თანხა. „მთელი წელი“ ცვლის თორმეტივე თვეს (ქვევით წლის ჯამური თანხაა), თვის უჯრა კი მხოლოდ იმ თვეს. სხვაობა 0–30 ბაქეთში გადადის; ცხრილი 10 მაშინვე გადაითვლება. დანარჩენი მიმართულებები „დეტალურ ჩაშლაშია“.',
      t6: '8. ბაქეთიდან ბაქეთში გადასვლა: ფაქტი 2026',
      i6: 'თითო უჯრაში ზევით თანხაა, ქვევით პროცენტი: თვის დასაწყისში ამ ბაქეთში მყოფი ნაშთიდან რამდენი აღმოჩნდა თვის ბოლოს სად. გამოყოფილი სამი თვე შედის საშუალოში (ბოლო სვეტი).',
      from: n => `${n} დღის ბაქეთიდან`, start: 'თვის დასაწყისში', stay: ' (დარჩა)', cure: ' (გამოსწორდა)', back: ' (უკან დაბრუნდა)', other: '→ სხვა ბაქეთი', paid: '→ დაფარვა / დახურვა',
      sales: 'განვადებით გაყიდვები თვეში', newIn: '→ პორტფელში თვის ბოლოს', endG: 'შედეგი', endT: 'სულ პორტფელი თვის ბოლოს', corr: 'მათ შორის ჩამოწერა და სხვა კორექტირება', avg: 'ბოლო 3 თვის საშუალო',
      t7: '9. 2027: გადასვლის პროცენტები',
      i7: 'ყველა თვეში წერია ბოლო 3 თვის საშუალო (ცხრილი 8-ის ბოლო სვეტი). ყვითელი უჯრა შეგიძლია შეცვალო: „მთელი წელი“ ცვლის თორმეტივე თვეს, თვის უჯრა კი მხოლოდ იმ თვეს. სხვაობა 0–30 სტრიქონში გადადის (ან იქიდან აკლდება), ანუ დაფარვის წილი ფაქტის დონეზე რჩება; 180+ ბაქეთში სხვაობა დაფარვაში გადადის. ცხრილი 10 მაშინვე გადაითვლება.',
      year: 'მთელი წელი', newG: 'ახალი გაყიდვები', upG: 'პროვიზიის დანამატი', upRow: 'წესის დამატებითი მოთხოვნები, % ვადაგადაცილებით დათვლილ რეზერვზე', reset: '↺ საშუალოზე დაბრუნება',
      t8: '10. 2027: პორტფელი თვის ბოლოს', t9: '11. 2027: პროვიზია (საჭირო რეზერვი და ხარჯი P&L-ში)', i9: 'ბაქეთის ნაშთი (ცხრილი 10) × ეროვნული ბანკის განაკვეთი. 0–30-ის განაკვეთი 0%-ია; ამ სესხებზე რეზერვი მხოლოდ დამატებით მოთხოვნებში ხვდება (გამოსწორების, რესტრუქტურიზაციისა და ერთი მსესხებლის წესები).', 
      i8: (d, live) => `${live ? `პირველი სვეტი ${d}-ის ფაქტია: ის დეკემბრის ბოლომდე ყოველდღე ახლდება, ბოლოს კი 31 დეკემბრის ციფრები დაფიქსირდება.` : `პირველი სვეტი ${d}-ის ფაქტია.`} 2027 წელი აქედან ითვლება: ცხრილი 9-ის პროცენტები × წინა თვის ნაშთი, პლუს გეგმის განვადებით გაყიდვები სრულად. ჩამოწერა გათვალისწინებული არ არის.`,
      inst: 'განვადებით გაყიდვები (სრულად ემატება პორტფელს)', 
      
      wPure: 'ზემოთა ბაქეთების ჯამი: რამდენი უნდა გადავდოთ მხოლოდ დაგვიანების დღეების გამო', wAdd: p => `ბანკის სხვა წესები სესხს უფრო ცუდ კატეგორიაში აგდებს, თუნდაც ნაკლებად იყოს დაგვიანებული: რესტრუქტურიზებული; გამოსწორებული, სანამ 6 გადახდა არ შესრულდება; იმავე კლიენტის სხვა სესხები. პროგნოზში = ზედა ჯამი × ${p}% (მე-9 ცხრილი)`,
      wReq: 'რეზერვის სრული ნაშთი, რომელიც თვის ბოლოს უნდა გვქონდეს (ეს არ არის თვის ხარჯი) = ვადაგადაცილების რეზერვი + დამატება', wCov: '= საჭირო რეზერვი ÷ სულ პორტფელი. ყოველ ₾100 ნაშთზე რამდენი ლარია გადადებული', wCh: 'თვის ხარჯი მოგება-ზარალში = ამ თვის საჭირო რეზერვი − წინა თვის. წინა რეზერვი უკვე გვაქვს, ამიტომ მხოლოდ ნამატი იხარჯება (ფაქტში ჩამოწერაც ემატება)', wChs: '= თვის ხარჯი ÷ თვის განვადებით გაყიდვები. ყოველ ₾100 განვადებაზე რამდენი ლარი მიდის რეზერვში', cmpAll: 'ორივე ტაბში ციფრები ერთი და იგივეა. აქ ყოველი ბაქეთის ქვეშ ყველა წყაროა ცალ-ცალკე ჩაშლილი; ჯამში ბაქეთის ციფრს იძლევა.', cmpMain: 'ორივე ტაბში ბაქეთების ციფრები ერთი და იგივეა. „მთავარში“ 31–180 ბაქეთს თითო სტრიქონი აქვს: ციფრი და მის ქვეშ მე-9 ცხრილის მთავარი პროცენტი. ციფრში მცირე დანარჩენი მოძრაობაც შედის, ამიტომ ფორმულაში ≈ წერია; სრული ჩაშლა „დეტალურშია“.', t8p: '2027: გაყიდვების გეგმა', i8p: 'განვადებით გაყიდვების უჯრები იცვლება; პორტფელი და პროვიზია მაშინვე გადაითვლება.', cFrom: b => `← ${b}-დან გადმოვიდა`, cStay: b => `${b}-ში დარჩა`, cBack: b => `← ${b}-დან დაბრუნდა`, cNew: '+ ახალი სესხები',
      mfT: '6. პორტფელის მოძრაობა: ფაქტი 2026', mfI: 'დახურულში შედის გადახდილი შენატანები და მთლიანად დახურული სესხები.', mfWo: v => `მასშივეა ჩამოწერა: ${v}.`, total26: '2026 ჯამი', fxFact: '= ცხრილი 1, სტრიქონი 1.16',
      mvT: '7. პორტფელის მოძრაობა: პროგნოზი 2027', mvI: d => `დახურულში შედის გადახდილი შენატანები და მთლიანად დახურული სესხები. პირველ სვეტში (${d}) ფაქტია დეკემბრის დასაწყისიდან, დანარჩენში 2027-ის პროგნოზი.`,
      mvStart: 'პორტფელი თვის დასაწყისში', mvNew: '+ ახალი სესხები', mvOut: '− დახურული სესხები (დაფარული თანხა)', mvEnd: 'პორტფელი თვის ბოლოს',
      fxStart: '= წინა თვის ბოლოს პორტფელი', fxSold: '= თვის განვადებით გაყიდვები', fxOut: '= დასაწყისში + ახალი − ბოლოს', fxEnd: '= დასაწყისში + ახალი − დახურული', fxPrev: 'წინა თვის', fxNew: 'თვის განვადებით გაყიდვები', fxPar: '= (სულ პორტფელი − 0–30) ÷ სულ პორტფელი', 
      tot: 'სულ პორტფელი', par: '30+ დღით ვადაგადაცილებულის წილი',
      resG: 'პროვიზია', resB: (n, r) => `${n} დღე × ${r}%`, pure: 'რეზერვი ვადაგადაცილებით', add: '+ წესის დამატებითი მოთხოვნები', req: 'საჭირო რეზერვი', cov: 'რეზერვი პორტფელის %-ად', ch: 'პროვიზიის ხარჯი P&L-ში', chs: 'ხარჯი გაყიდვების %-ად',
      flowT: 'ცხრილი 10-ის დეტალები: თანხობრივი გადასვლები', total: '2027 ჯამი', fact: 'ფაქტი',
      bt: (s, m, f, a, d) => `<b>რამდენად ზუსტია:</b> იგივე მეთოდმა ${s}-ის ნაშთიდან, წინა 3 თვის პროცენტებითა და ფაქტობრივი გაყიდვებით, ${m}-ის რეზერვად ₾${f} მისცა; ფაქტი ₾${a}-ია (სხვაობა ${d}).`
    },
    en: {
      vMain: 'Main', vAll: 'Detailed breakdown',
      t6m: '8. Movement to the next band: actual 2026',
      i6m: 'Each cell shows the amount above and the percentage below: how much of the balance that sat in a band at the start of the month was in the next band at its end. The three highlighted months make up the average (last column).',
      t7m: '9. 2027: movement to the next band',
      i7m: 'The yellow cell is the percentage (every month starts with the average of the last 3 months), the amount is under it. “Whole year” sets all twelve months (the amount under it is the year’s total), a month cell only that month. The difference goes to the 0–30 band; table 10 recalculates at once. The other directions are under “Detailed breakdown”.',
      t6: '8. Balance moving between bands: actual 2026',
      i6: 'Each cell shows the amount above and the percentage below: where the balance that sat in a band at the start of the month was found at its end. The three highlighted months make up the average (last column).',
      from: n => `From ${n} days`, start: 'At the start of the month', stay: ' (stayed)', cure: ' (cured)', back: ' (moved back)', other: '→ other band', paid: '→ repaid / closed',
      sales: 'Instalment sales in the month', newIn: '→ on the book at month-end', endG: 'Result', endT: 'Total portfolio at month-end', corr: 'of which write-offs and other adjustments', avg: 'Average of last 3 months',
      t7: '9. 2027: movement rates',
      i7: 'Every month starts with the average of the last 3 months (last column of table 8). Yellow cells can be changed: “Whole year” sets all twelve months, a month cell only that month. The difference goes to (or comes from) the 0–30 line, so the repaid share stays as measured; for the 180+ band it goes to repaid. Table 10 recalculates at once.',
      year: 'Whole year', newG: 'New sales', upG: 'Provision add-on', upRow: 'Additional requirements of the rule, % on top of the days-past-due reserve', reset: '↺ Back to the average',
      t8: '10. 2027: portfolio at month-end', t9: '11. 2027: provision (required reserve and P&L charge)', i9: 'Bucket balance (table 10) × the National Bank rate. The 0–30 rate is 0%; reserve on those loans only appears in the additional requirements (the cure, restructuring and one-borrower rules).', 
      i8: (d, live) => `${live ? `The first column is the actual at ${d}: it updates daily until the end of December, when the figures of 31 December are fixed.` : `The first column is the actual at ${d}.`} 2027 is calculated from it: rates of table 9 × the previous month’s balance, plus the planned instalment sales in full. No write-offs are assumed.`,
      inst: 'Instalment sales (added to the book in full)', 
      
      wPure: 'sum of the buckets above: what must be set aside for days past due alone', wAdd: p => `other rules of the Bank put a loan in a worse category even if it is less late: restructured; cured but short of 6 payments; other loans of the same customer. Forecast = the sum above × ${p}% (table 9)`,
      wReq: 'the whole reserve we must hold at month-end (not the month’s expense) = reserve for days past due + additional', wCov: '= required reserve ÷ total portfolio: GEL set aside per GEL 100 of balance', wCh: 'the month’s expense in P&L = this month’s required reserve − last month’s. The earlier reserve is already there, so only the increase is expensed (the actual also adds write-offs)', wChs: '= month’s expense ÷ instalment sales of the month: GEL going to reserve per GEL 100 sold', cmpAll: 'Both views show the same figures. Here every source is listed separately under each bucket; together they make the bucket figure.', cmpMain: 'Both views show the same bucket figures. In the main view each 31–180 bucket is one line: the figure with the main rate of table 9 under it. The figure also holds the small other movements, hence ≈ in the formula; the full split is in the detailed view.', t8p: '2027: sales plan', i8p: 'The instalment sales cells can be changed; the portfolio and the provision recalculate at once.', cFrom: b => `← moved from ${b}`, cStay: b => `stayed in ${b}`, cBack: b => `← back from ${b}`, cNew: '+ new loans',
      mfT: '6. Portfolio movement: actual 2026', mfI: 'Closed covers the instalments paid and the loans closed in full.', mfWo: v => `It also includes the write-off: ${v}.`, total26: '2026 total', fxFact: '= table 1, line 1.16',
      mvT: '7. Portfolio movement: forecast 2027', mvI: d => `Closed covers the instalments paid and the loans closed in full. The first column (${d}) is the actual since the start of December, the rest is the 2027 forecast.`,
      mvStart: 'Portfolio at the start of the month', mvNew: '+ new loans', mvOut: '− closed loans (amount repaid)', mvEnd: 'Portfolio at month-end',
      fxStart: '= previous month-end portfolio', fxSold: '= instalment sales of the month', fxOut: '= start + new − end', fxEnd: '= start + new − closed', fxPrev: 'previous month’s', fxNew: 'instalment sales of the month', fxPar: '= (total portfolio − 0–30) ÷ total portfolio', 
      tot: 'Total portfolio', par: 'Share overdue 30+ days',
      resG: 'Provision', resB: (n, r) => `${n} days × ${r}%`, pure: 'Reserve from days past due', add: '+ additional requirements of the rule', req: 'Required reserve', cov: 'Reserve as % of portfolio', ch: 'Provision charge to P&L', chs: 'Charge as % of sales',
      flowT: 'Detail of table 10: amounts moving between bands', total: '2027 total', fact: 'actual',
      bt: (s, m, f, a, d) => `<b>How accurate:</b> from the ${s} balance, with the previous 3 months’ rates and actual sales, the same method gave a ${m} reserve of ₾${f}; the actual is ₾${a} (difference ${d}).`
    }
  };
  const ft = k => FT[L][k];
  const FKEY = 'voltaPvFc2';
  let FC = (() => { try { return JSON.parse(localStorage.getItem(FKEY)) || {}; } catch (e) { return {}; } })();
  FC.ov = FC.ov || {};
  const saveFc = () => { try { localStorage.setItem(FKEY, JSON.stringify(FC)); } catch (e) {} };
  const N7 = [0, 1, 2, 3, 4, 5, 6];
  const flowPts = () => closedAll.filter(p => p.flow && p.d >= '2026' && p.d < '2027');
  const winPts = () => flowPts().slice(-3);
  const monthly = p => {                          // one closed month: amounts by band
    const start = p.flow.b[B], mv = p.flow.m[B], nw = p.flow.nw[B], end = N7.map(c => bal(p, BANDS[c]));
    return { start, mv, nw, paid: N7.map(a => start[a] - sum(mv[a])), sales: p.disb[1], total: sum(end), other: sum(end) - sum(N7.map(a => sum(mv[a]))) - nw };
  };
  const upOf = pts => sum(pts.map(p => C(p).reserve.pure[B] ? reqRes(p) / C(p).reserve.pure[B] : 1)) / (pts.length || 1);
  function average(pts) {                         // simple averages of the amounts; rates are weighted by balance
    const W = pts.map(monthly), n = W.length || 1, avg = f => sum(W.map(f)) / n;
    const start = N7.map(a => avg(w => w.start[a])), mv = N7.map(a => N7.map(c => avg(w => w.mv[a][c])));
    const sales = avg(w => w.sales), nw = avg(w => w.nw);
    return { start, mv, nw, sales, paid: N7.map(a => start[a] - sum(mv[a])), total: avg(w => w.total), other: avg(w => w.other),
      rate: N7.map(a => N7.map(c => start[a] ? mv[a][c] / start[a] : 0)), nf: sales ? nw / sales : 0, up: upOf(pts) };
  }
  let AV = null, SHOW = [];                       // average of the last 3 months and the movements listed (0.05% or more, always 0–30)
  const prepare = () => { AV = average(winPts()); SHOW = N7.map(a => N7.filter(c => c === 0 || AV.rate[a][c] >= 0.0005)); };
  const ymd = (y, m) => `${y}-${String(m).padStart(2, '0')}`;
  const Y27 = [...Array(12)].map((_, i) => ymd(2027, i + 1));
  // the start of 2027: 31 December 2026, or the current date while December is still open
  const startPt = () => [...all].reverse().find(p => p.d <= '2026-12-31');
  const sale = ym => FC.ov[`sale|${ym}`] === undefined ? PLAN.inst[+ym.slice(5) - 1] : FC.ov[`sale|${ym}`];
  const typed = (id, ym) => FC.ov[`${ym}|${id}`] !== undefined ? FC.ov[`${ym}|${id}`] : FC.ov[`y|${id}`];
  const eff = (id, ym, def) => { const v = typed(id, ym); return v === undefined ? def : v; };
  function ratesFor(ym) {                         // 'y' = the whole-year column, '2027-03' = a month, anything earlier = averages
    const own = ym === 'y' || ym >= '2027', base = N7.map(a => N7.map(c => SHOW[a].includes(c) ? AV.rate[a][c] : 0));
    if (!own) return { m: base, up: AV.up };
    const m = base.map((r, a) => {
      const row = r.map((v, c) => SHOW[a].includes(c) ? eff(`m.${B}.${a}.${c}`, ym, v * 100) / 100 : 0);
      // 0–30 balances rows 0..5 unless typed by hand: what no longer moves on stays current, the repaid share stays as measured
      if (a < 6 && typed(`m.${B}.${a}.0`, ym) === undefined) row[0] = Math.max(0, r[0] - (sum(row.slice(1)) - sum(r.slice(1))));
      return row;
    });
    return { m, up: 1 + eff(`up.${COL}.${B}`, ym, (AV.up - 1) * 100) / 100 };
  }
  function step(start, R, sales) {                // one month: balances by band -> next month-end
    const mv = N7.map(a => N7.map(c => start[a] * R.m[a][c])), nw = sales;                      // a planned instalment sale joins the book in full
    const end = N7.map(c => sum(N7.map(a => mv[a][c])) + (c === 0 ? nw : 0)), pure = sum(N7.map(c => end[c] * rate(BANDS[c])));
    return { start, mv, nw, sales, paid: N7.map(a => start[a] - sum(mv[a])), end, total: sum(end), pure, req: pure * R.up };
  }
  // table 9 'main' = the step into the next band, and the own stay of 0–30 and 180+. One forecast for both views; only the breakdown differs
  const inMain = (a, c) => c === a + 1 || (a === c && (a === 0 || a === 6));
  function forecast() {
    const o = startPt();
    let s = N7.map(c => bal(o, BANDS[c])), prev = reqRes(o);
    return { o, r: Y27.map(ym => { const R = ratesFor(ym), x = step(s, R, sale(ym)); x.ym = ym; x.charge = x.req - prev; prev = x.req; s = x.end; return x; }) };
  }
  // ---- the three tables as data (the page and the Excel file draw the same rows)
  const mName = ym => t('mon')[+ym.slice(5, 7) - 1];
  const dLabel = p => `${+p.d.slice(8)} ${monOf(p)}`;
  const toName = (a, c) => `→ ${BAND_N[BANDS[c]]}${c === a ? ft('stay') : c === 0 ? ft('cure') : c < a ? ft('back') : ''}`;
  const amt = (v, p) => ({ v, p }), pc = v => ({ v, f: 'p' }), dash = { v: null };
  let VIEW = 'main';                              // 'main' = only the step into the next band, 'all' = every movement
  const NEXT = [0, 1, 2, 3, 4, 5];                // bands that have a next one
  const nextName = a => `${BAND_N[BANDS[a]]} → ${BAND_N[BANDS[a + 1]]}`;
  function table6(view) {
    const pts = flowPts(), W = pts.map(monthly), cols = [...W, AV], inWin = new Set(winPts().map(p => p.d));
    const rows = [], add = (label, cells, cls = '') => rows.push({ label, cls, cells });
    const share = (w, a, v) => w.start[a] ? v / w.start[a] : 0;
    const heads = [...pts.map(p => ({ label: monOf(p), cls: inWin.has(p.d) ? 'live' : '' })), { label: ft('avg'), cls: 'ytd' }];
    if (view === 'main') {
      NEXT.forEach(a => add(nextName(a), cols.map(w => amt(w.mv[a][a + 1], share(w, a, w.mv[a][a + 1])))));
      return { title: ft('t6m'), intro: ft('i6m'), heads, rows };
    }
    N7.forEach(a => {
      rows.push({ grp: ft('from')(BAND_N[BANDS[a]]) });
      add(ft('start'), cols.map(w => amt(w.start[a])), 'key');
      const main = N7.filter(c => SHOW[a].includes(c) || W.some(w => share(w, a, w.mv[a][c]) >= 0.005));
      main.forEach(c => add(toName(a, c), cols.map(w => amt(w.mv[a][c], share(w, a, w.mv[a][c])))));
      const rest = w => sum(N7.filter(c => !main.includes(c)).map(c => w.mv[a][c]));
      if (cols.some(w => Math.abs(rest(w)) >= 1)) add(ft('other'), cols.map(w => amt(rest(w), share(w, a, rest(w)))));
      add(ft('paid'), cols.map(w => amt(w.paid[a], share(w, a, w.paid[a]))));
    });
    rows.push({ grp: ft('newG') });
    add(ft('sales'), cols.map(w => amt(w.sales)), 'key');
    add(ft('newIn'), cols.map(w => amt(w.nw)));
    rows.push({ grp: ft('endG') });
    add(ft('endT'), cols.map(w => amt(w.total)), 'tot');
    if (cols.some(w => Math.abs(w.other) >= 1)) add(ft('corr'), cols.map(w => amt(w.other)));
    return { title: ft('t6'), intro: ft('i6'), heads, rows };
  }
  function table7(view) {
    const cols = ['y', ...Y27], R = cols.map(ratesFor), rows = [];
    const input = (id, ym, v) => ({ v, k: `${ym}|${id}`, f: 'p', on: typed(id, ym) !== undefined });
    const heads = [{ label: ft('year'), cls: 'ytd' }, ...Y27.map(ym => ({ label: mName(ym) }))];
    if (view === 'main') {                        // percentage (editable) with the amount it gives in that month underneath
      const months = forecast().r.filter(x => x.ym >= '2027');
      NEXT.forEach(a => {
        const money = months.map(x => x.mv[a][a + 1]);
        rows.push({ label: nextName(a), cells: cols.map((ym, i) => ({ ...input(`m.${B}.${a}.${a + 1}`, ym, R[i].m[a][a + 1]), sub: i ? money[i - 1] : sum(money) })) });
      });
      return { title: ft('t7m'), intro: ft('i7m'), heads, rows };
    }
    N7.forEach(a => {
      rows.push({ grp: ft('from')(BAND_N[BANDS[a]]) });
      SHOW[a].forEach(c => rows.push({ label: toName(a, c), cells: cols.map((ym, i) => input(`m.${B}.${a}.${c}`, ym, R[i].m[a][c])) }));
      rows.push({ label: ft('paid'), cells: R.map(x => { const v = 1 - sum(x.m[a]); return { v, f: 'p', bad: v < -0.0005 }; }) });
    });
    rows.push({ grp: ft('upG') });
    rows.push({ label: ft('upRow'), cells: cols.map((ym, i) => input(`up.${COL}.${B}`, ym, R[i].up - 1)) });
    return { title: ft('t7'), intro: ft('i7'), heads, rows };
  }
  function table8(view) {
    const F = forecast(), r = F.r, o = F.o, pv = prevOf(o), fw = o.flow ? monthly(o) : null;   // no movement table for a day inside a month
    const oS = N7.map(c => bal(o, BANDS[c])), oTot = sum(oS), oPure = sum(N7.map(c => oS[c] * rate(BANDS[c]))), oReq = reqRes(o);
    const oCharge = oReq - reqRes(pv) + o.wo[1 + B];
    const heads = [{ label: `${dLabel(o)}<br>${ft('fact')}`, cls: 'live' }, ...Y27.map(ym => ({ label: mName(ym) })), { label: ft('total'), cls: 'ytd' }];
    const y = f => sum(r.map(f));
    // a row = the actual of the start column, the 12 forecast months, the year column
    const mk = (rows, label, act, f, total, cls = '', cell = v => amt(v)) => {
      const first = act === null ? { ...dash } : cls === 'pc' ? pc(act) : amt(act);
      first.cls = 'live';
      rows.push({ label, cls, cells: [first, ...r.map(x => cell(f(x), x)), total === null ? { ...dash } : cls === 'pc' ? pc(total) : amt(total)] });
    };
    const rows = [];
    const diff = sum(Y27.map(ym => sale(ym) - PLAN.inst[+ym.slice(5) - 1]));
    const plans = [];
    mk(plans, ft('inst'), o.disb[1], x => x.sales, PLAN.tot.inst + diff, '', (v, x) => ({ v, k: `sale|${x.ym}`, on: FC.ov[`sale|${x.ym}`] !== undefined }));
    // under each line: how it is calculated, with the whole-year rates of table 9 (a month edited by hand uses its own)
    const RY = ratesFor('y'), fx = text => { rows[rows.length - 1].fx = text; };
    // under a bucket line, where its money comes from: 'main' = only the step from the previous bucket (like table 9), 'all' = every source, adding up to the line
    const share = (v, s0) => s0 ? v / s0 : 0;
    const part = (label, a, c) => {
      mk(rows, label, null, x => x.mv[a][c], null, 'cmp', (v, x) => amt(v, share(v, x.start[a])));
      if (fw) rows[rows.length - 1].cells[0] = { v: fw.mv[a][c], p: share(fw.mv[a][c], fw.start[a]), cls: 'live' };
    };
    N7.forEach(c => {
      const src = N7.filter(a => (view === 'all' || inMain(a, c)) && SHOW[a].includes(c) && (r.some(x => x.mv[a][c] >= 0.5) || (fw && fw.mv[a][c] >= 0.5)));
      const solo = view !== 'all' && c > 0 && c < 6;            // one main source: the line carries its percentage, no second row
      mk(rows, `${BAND_N[BANDS[c]]} ${t('days')}`, oS[c], x => x.end[c], null, 'key bk', solo ? (v, x) => amt(v, share(x.mv[c - 1][c], x.start[c - 1])) : undefined);
      const mine = a => view === 'all' || inMain(a, c), seen = a => r.some(x => x.mv[a][c] >= 0.5) || (fw && fw.mv[a][c] >= 0.5);
      const partial = N7.some(a => !mine(a) && seen(a));            // 'main' leaves some movements out, so its formula is only close to the line
      const from = N7.filter(a => mine(a) && SHOW[a].includes(c) && RY.m[a][c] >= 0.0005).map(a => `${BAND_N[BANDS[a]]} × ${(RY.m[a][c] * 100).toFixed(RY.m[a][c] < 0.01 ? 2 : 1)}%`);
      fx(`${partial ? '≈' : '='} ${[...(from.length ? [`${ft('fxPrev')} ${from.join(' + ')}`] : []), ...(c === 0 ? [ft('fxNew')] : [])].join(' + ') || '0'}`);
      if (!solo) N7.filter(a => mine(a) && SHOW[a].includes(c) && seen(a)).forEach(a => part(ft(a < c ? 'cFrom' : a === c ? 'cStay' : 'cBack')(BAND_N[BANDS[a]]), a, c));
      if (c === 0) mk(rows, ft('cNew'), o.disb[1], x => x.nw, null, 'cmp');
    });
    mk(rows, ft('tot'), oTot, x => x.total, null, 'tot'); fx(`= ${N7.map(c => BAND_N[BANDS[c]]).join(' + ')}`);
    mk(rows, ft('par'), oTot ? (oTot - oS[0]) / oTot : 0, x => x.total ? (x.total - x.end[0]) / x.total : 0, null, 'pc', pc); fx(ft('fxPar'));
    // the provision has its own table (9): every band, also 0–30 at its 0% rate
    const res = [];
    const why = text => { res[res.length - 1].fx = text; };
    N7.forEach(c => mk(res, ft('resB')(BAND_N[BANDS[c]], Math.round(rate(BANDS[c]) * 100)), oS[c] * rate(BANDS[c]), x => x.end[c] * rate(BANDS[c]), null));
    mk(res, ft('pure'), oPure, x => x.pure, null, 'key'); why(ft('wPure'));
    mk(res, ft('add'), oReq - oPure, x => x.req - x.pure, null); why(ft('wAdd')(((ratesFor('y').up - 1) * 100).toFixed(1)));
    mk(res, ft('req'), oReq, x => x.req, null, 'tot'); why(ft('wReq'));
    mk(res, ft('cov'), oTot ? oReq / oTot : 0, x => x.total ? x.req / x.total : 0, null, 'pc', pc); why(ft('wCov'));
    mk(res, ft('ch'), oCharge, x => x.charge, y(x => x.charge), 'tot'); why(ft('wCh'));
    mk(res, ft('chs'), o.disb[1] ? oCharge / o.disb[1] : 0, x => x.sales ? x.charge / x.sales : 0, y(x => x.sales) ? y(x => x.charge) / y(x => x.sales) : 0, 'pc', pc); why(ft('wChs'));
    const flows = [];
    N7.forEach(a => {
      flows.push({ grp: ft('from')(BAND_N[BANDS[a]]) });
      mk(flows, ft('start'), fw ? fw.start[a] : null, x => x.start[a], null, 'key');
      SHOW[a].forEach(c => mk(flows, toName(a, c), fw ? fw.mv[a][c] : null, x => x.mv[a][c], y(x => x.mv[a][c])));
      mk(flows, ft('paid'), fw ? fw.paid[a] : null, x => x.paid[a], y(x => x.paid[a]));
    });
    return [{ title: ft('t8'), intro: `${ft('i8')(dLabel(o), !!o.live)} ${ft(view === 'all' ? 'cmpAll' : 'cmpMain')}`, heads, rows }, { title: ft('flowT'), intro: '', heads, rows: flows, sub: true }, movement(heads, o, r, mk, y), movementFact(), { title: ft('t9'), intro: ft('i9'), heads, rows: res, cls: 'why' }, { title: ft('t8p'), intro: ft('i8p'), heads, rows: plans }];
  }
  const shownVal = c => c.k && c.k.startsWith('sale|') ? kf(c.v) : (Math.round(c.v * 1000) / 10).toFixed(1);
  function cellHtml(c, headCls) {
    const cls = [headCls, c.cls, c.bad ? 'bad' : '', c.k ? 'ed' : ''].filter(Boolean).join(' ');
    const body = c.k ? `<input type="text" inputmode="decimal" autocomplete="off" data-fck="${c.k}" value="${shownVal(c)}" class="${c.on ? 'edited' : ''}">${c.sub === undefined ? '' : `<span class="p">${kf(c.sub)}</span>`}`
      : c.v === null || c.v === undefined ? '–' : c.f === 'p' ? pf(c.v) : kf(c.v) + (c.p === undefined ? '' : `<span class="p">${pf(c.p)}</span>`);
    return `<td${cls ? ` class="${cls}"` : ''}>${body}</td>`;
  }
  const tableHtml = T => `<p class="pv-tt${T.sub ? ' sub' : ''}">${T.title} <span class="pv-unit">· ${t('unit')}</span></p>${T.intro ? `<p class="pv-ti">${T.intro}</p>` : ''}<table class="st${T.narrow ? ' narrow' : ''}${T.cls ? ` ${T.cls}` : ''}"><colgroup><col class="c0">${T.heads.map(() => '<col>').join('')}</colgroup><tbody><tr class="head"><td></td>${T.heads.map(h => `<td class="${h.cls || ''}">${h.label}</td>`).join('')}</tr>` +
    T.rows.map(r => r.grp ? `<tr class="grp"><td colspan="${T.heads.length + 1}">${r.grp}</td></tr>` : `<tr class="${r.cls || ''}"><td>${r.label}${r.fx ? `<span class="fx">${r.fx}</span>` : ''}</td>${r.cells.map((c, i) => cellHtml(c, T.heads[i].cls === 'live' && !r.cls ? 'live' : T.heads[i].cls === 'ytd' ? 'ytd' : '')).join('')}</tr>`).join('') + '</tbody></table>';
  // 8a: the month's bridge. Closed = what left the book (instalments paid and loans closed): start + new - end
  function movement(heads, o, r, mk, y) {
    const tot = p => sum(N7.map(c => bal(p, BANDS[c]))), was = tot(prevOf(o)), now = tot(o), sold = o.disb[1];
    const st = x => sum(x.start), out = x => sum(x.paid), end = r[r.length - 1].total, rows = [];
    const add = (label, fx, ...a) => { mk(rows, label, ...a); rows[rows.length - 1].fx = fx; };
    add(ft('mvStart'), ft('fxStart'), was, st, st(r[0]), 'key');
    add(ft('mvNew'), ft('fxSold'), sold, x => x.nw, y(x => x.nw));
    add(ft('mvOut'), ft('fxOut'), was + sold - now, out, y(out));
    add(ft('mvEnd'), ft('fxEnd'), now, x => x.total, end, 'tot');
    return { title: ft('mvT'), intro: ft('mvI')(dLabel(o)), heads, rows };
  }
  // 8a: the same bridge for the actual months of 2026 (the end of each month is line 1.16)
  function movementFact() {
    const tot = p => sum(N7.map(c => bal(p, BANDS[c]))), ms = all.filter(p => p.d >= '2026' && p.d <= '2026-12-31');
    const was = ms.map(p => tot(prevOf(p))), end = ms.map(tot), sold = ms.map(p => p.disb[1]), out = ms.map((p, i) => was[i] + sold[i] - end[i]);
    const line = (label, fx, vals, total, cls = '') => ({ label, fx, cls, cells: [...vals.map(v => amt(v)), amt(total)] });
    const rows = [line(ft('mvStart'), ft('fxStart'), was, was[0], 'key'), line(ft('mvNew'), ft('fxSold'), sold, sum(sold)),
      line(ft('mvOut'), ft('fxOut'), out, sum(out)), line(ft('mvEnd'), ft('fxFact'), end, end[end.length - 1], 'tot')];
    const heads = [...ms.map(p => p.live ? { label: `${dLabel(p)}<br>${ft('fact')}`, cls: 'live' } : { label: monOf(p) }), { label: ft('total26'), cls: 'ytd' }];
    const wo = ms.filter(p => p.wo[1 + B] >= 1).map(p => `${monOf(p)} ₾${kf(p.wo[1 + B])}`).join(', ');
    return { title: ft('mfT'), intro: ft('mfI') + (wo ? ' ' + ft('mfWo')(wo) : ''), heads, rows };
  }
  function backtest() {
    const last = closedAll.length - 1, s = last - 6;
    if (s < 3 || !closedAll[s - 2].flow) return '';
    const A = average(closedAll.slice(s - 2, s + 1)), R = { m: A.rate, up: A.up };
    let x = { end: N7.map(c => bal(closedAll[s], BANDS[c])) };
    for (const p of closedAll.slice(s + 1)) x = step(x.end, R, p.disb[1]);
    const a = reqRes(closedAll[last]);
    return ft('bt')(dLabel(closedAll[s]), dLabel(closedAll[last]), kf(x.req), kf(a), `${x.req >= a ? '+' : '−'}${Math.abs((x.req / a - 1) * 100).toFixed(1)}%`);
  }
  function fcPaint() {
    const box = document.getElementById('pvFc');
    if (!box || winPts().length < 3) return;
    prepare();
    const [main, flows, move, fact, prov, plan] = table8(VIEW);
    const tabs = `<div class="pv-ctl pv-view"><span class="pv-seg">${[['main', 'vMain'], ['all', 'vAll']].map(([v, k]) => `<button type="button" data-v="${v}" aria-pressed="${VIEW === v}">${ft(k)}</button>`).join('')}</span></div>`;
    box.innerHTML = tableHtml(fact) + tableHtml(move) + tabs + tableHtml(table6(VIEW)) + tabs + tableHtml(table7(VIEW)) + `<div class="pv-ctl"><button type="button" class="pv-xbtn" id="pvFcReset">${ft('reset')}</button></div>` +
      tableHtml(plan) + tabs + tableHtml(main) + tabs + tableHtml(prov) + `<p class="pv-legend">${backtest()}</p>` + (VIEW === 'all' ? tableHtml(flows) : '');
  }
  function fcBind() {
    const box = document.getElementById('pvFc');
    if (!box) return;
    box.addEventListener('change', e => {
      const el = e.target.closest('input[data-fck]'); if (!el) return;
      const key = el.dataset.fck, [ym, id] = key.split('|'), raw = el.value.replace(/[\s,%₾]/g, ''), v = Number(raw), ok = raw !== '' && isFinite(v) && v >= 0;
      if (ym === 'y') Y27.forEach(m => delete FC.ov[`${m}|${id}`]);      // a whole-year value replaces the single months
      if (ok) FC.ov[key] = v; else delete FC.ov[key];
      saveFc();
      setTimeout(() => {                                                 // after the focus has moved on, redraw and keep it there
        const f = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.fck : null;
        fcPaint();
        const n = f && box.querySelector(`input[data-fck="${f}"]`); if (n) { n.focus({ preventScroll: true }); n.select(); }
      }, 0);
    });
    box.addEventListener('click', e => {
      const b = e.target.closest('button[data-v]');
      if (b) {                                     // redraw, keeping the clicked switch where it was on screen
        const at = () => [...box.querySelectorAll('.pv-view')], i = at().indexOf(b.closest('.pv-view')), top = at()[i].getBoundingClientRect().top;
        VIEW = b.dataset.v; fcPaint();
        at()[i].scrollIntoView({ block: 'start', behavior: 'instant' }); window.scrollBy(0, -top);
        return;
      }
      if (e.target.closest('#pvFcReset')) { FC.ov = {}; saveFc(); fcPaint(); }
    });
  }
  function fcSheet(wb) {                          // further Excel sheets: tables 6, 7, 8 (with the detail of 8)
    if (winPts().length < 3) return;
    prepare();
    const [main, flows, move, fact, prov, plan] = table8('all');
    for (const [name, tables] of [['Movement 2026', [table6('main'), table6('all'), fact]], ['Rates 2027', [table7('main'), table7('all')]], ['Forecast 2027', [plan, main, prov, move, flows]]]) {
      const ws = wb.addWorksheet(name), n = Math.max(...tables.map(T => T.heads.length)) + 1;
      ws.addRow([`${t('colL')}: ${t('colName')[COL]} · GEL`]);
      for (const T of tables) {
        ws.addRow([]);
        const tr = ws.addRow([T.title]); styleRow(tr, 'title', n); ws.mergeCells(tr.number, 1, tr.number, n);
        styleRow(ws.addRow(['', ...T.heads.map(h => h.label.replace('<br>', ' '))]), 'head', n);
        for (const r of T.rows) {
          if (r.grp) { const g = ws.addRow([r.grp]); styleRow(g, 'grp', n); ws.mergeCells(g.number, 1, g.number, n); continue; }
          const isP = c => c.f === 'p';
          const x = ws.addRow([r.fx ? `${r.label}\n${r.fx}` : r.label, ...r.cells.map(c => c.v === null || c.v === undefined ? null : Math.round(c.v * (isP(c) ? 10000 : 100)) / (isP(c) ? 10000 : 100))]); styleRow(x, r.cls || '', n); if (r.fx) x.getCell(1).alignment = { wrapText: true, vertical: 'middle' };
          r.cells.forEach((c, i) => { x.getCell(i + 2).numFmt = isP(c) ? '0.0%' : '#,##0;(#,##0);-'; x.getCell(i + 2).alignment = { horizontal: 'right' }; });
          if (r.cells.some(c => c.sub !== undefined)) {
            const q = ws.addRow(['    ₾', ...r.cells.map(c => c.sub === undefined ? null : Math.round(c.sub * 100) / 100)]); styleRow(q, 'pc', n);
            r.cells.forEach((c, i) => { q.getCell(i + 2).numFmt = '#,##0;(#,##0);-'; q.getCell(i + 2).alignment = { horizontal: 'right' }; });
          }
          if (r.cells.some(c => c.p !== undefined)) {
            const q = ws.addRow(['    %', ...r.cells.map(c => c.p === undefined ? null : Math.round(c.p * 10000) / 10000)]); styleRow(q, 'pc', n);
            r.cells.forEach((c, i) => { q.getCell(i + 2).numFmt = '0.0%'; q.getCell(i + 2).alignment = { horizontal: 'right' }; });
          }
        }
      }
      ws.getColumn(1).width = 52; for (let i = 2; i <= n; i++) ws.getColumn(i).width = 14;
      ws.views = [{ state: 'frozen', xSplit: 1 }];
    }
  }
  function paint() {
    setYear();
    const pg = document.getElementById('page-provnbg');
    pg.querySelectorAll('[data-pvi]').forEach(e => { const v = t(e.dataset.pvi); if (typeof v === 'string') e.textContent = v; });
    pg.querySelectorAll('[data-pvlang]').forEach(b => b.setAttribute('aria-pressed', b.dataset.pvlang === L ? 'true' : 'false'));
    pg.querySelectorAll('#pvColSeg button').forEach(b => b.setAttribute('aria-pressed', b.dataset.c === COL ? 'true' : 'false'));
    document.getElementById('pvYearSeg').innerHTML = YEARS.map(y => `<button type="button" data-y="${y}" aria-pressed="${y === YEAR}">${y}</button>`).join('');
    document.getElementById('pvBanner').innerHTML = t('banner')(liveDay()) + ` <span class="pv-hint">(${D.generatedAt})</span>`;
    document.getElementById('pvLegend').textContent = '* ' + t('legend')(liveDay());
    document.getElementById('pvMethod').innerHTML = t('method');
    render();
    fcPaint();
  }
  const pg = document.getElementById('page-provnbg');
  pg.querySelectorAll('[data-pvlang]').forEach(b => b.addEventListener('click', () => { L = b.dataset.pvlang; try { localStorage.setItem('voltaLang', L); } catch (e) {} paint(); }));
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
      ws.addRow([`${t('colL')}: ${t('colName')[COL]} · ${YEAR} · GEL`]); ws.addRow([]);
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
      fcSheet(wb);
      const d = new Date(), today = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
      save(new Blob([await wb.xlsx.writeBuffer()], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `Provision Statement NBG - ${today}.xlsx`);
    } catch (err) { } finally { btn.disabled = false; }
  });
  fcBind();
  paint();

});

/* ---------- Portfolio > Portfolio Analyze, first report (2026-12-25): the book by days-past-due bucket, amounts and counts.
   Same month-end points as the Provision Statement (closed months frozen), so the two tabs show the same figures. ---------- */
(function () {
  const D = typeof PROV_JSON !== 'undefined' ? PROV_JSON : null;
  const wrap = document.querySelector('#page-portfolio .wrap');
  if (!D || !wrap || document.getElementById('pfBuckets')) return;
  const T = {
    ka: {
      title: 'პორტფელი ბაქეთების მიხედვით — თვის ბოლოს', head: 'ვადაგადაცილების დღეები', today: 'დღეს', days: 'დღე',
      back: '↑ სარჩევი', amt: 'თანხა (₾)', cnt: 'რაოდენობა (სესხი)', total: 'სულ პორტფელი', none: 'ვადაგადაცილების გარეშე',
      mon: ['იან', 'თებ', 'მარ', 'აპრ', 'მაი', 'ივნ', 'ივლ', 'აგვ', 'სექ', 'ოქტ', 'ნოე', 'დეკ'],
      note: 'სესხი ბაქეთში ხვდება ყველაზე ძველი გადაუხდელი შენატანის ვადაგადაცილების დღეების მიხედვით; „ვადაგადაცილების გარეშე“ არის სესხები, რომლებსაც ვადამოსული გადაუხდელი შენატანი არ აქვთ; ის და „1–30 დღე“ ერთად Provision Statement NBG-ის 0–30 ბაქეთია. თანხა არის გადასახდელი შენატანების სრული ნაშთი (დღგ-ს ჩათვლით), დარიცხული ჯარიმის გარეშე. ციფრის ქვეშ პროცენტი ბაქეთის წილია იმავე თვის პორტფელში. დახურული თვეები ფიქსირებულია, ბოლო სვეტი ყოველდღე ახლდება. ციფრები ემთხვევა Provision Statement NBG-ს; ქვემოთ „პორტფელის ზომის“ ცხრილებისგან რამდენიმე სესხით შეიძლება განსხვავდებოდეს.'
    },
    en: {
      title: 'Portfolio by days-past-due bucket — month-end', head: 'Days past due', today: 'Today', days: 'days',
      back: '↑ Contents', amt: 'Amount (GEL)', cnt: 'Number of loans', total: 'Total portfolio', none: 'Not overdue',
      mon: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
      note: 'A loan’s bucket is set by the days its oldest unpaid instalment is overdue; “Not overdue” holds the loans with no due instalment unpaid; together with 1–30 days it makes the 0–30 bucket of Provision Statement NBG. The amount is the whole balance of instalments still to be paid (VAT included), without accrued penalties. The percentage under a figure is the bucket’s share of that month’s portfolio. Closed months are frozen; the last column updates daily. The figures match Provision Statement NBG; they can differ by a few loans from the portfolio-size tables below.'
    }
  };
  const BAND_N = { d0: '0–30', d31: '31–60', d61: '61–90', d91: '91–120', d121: '121–150', d151: '151–180', d181: '180+' };
  const BANDS = Object.keys(D.rates.blank);
  const box = document.createElement('div');
  box.id = 'pfBuckets';
  box.setAttribute('data-i18n-skip', '');
  wrap.insertBefore(box, wrap.querySelector('.pf-title'));
  // the tab's contents block is built earlier in the document: this report goes first there (ui/ka.json translates it)
  const grid = document.querySelector('#tabToc-portfolio .tab-toc-grid');
  if (grid) {
    grid.querySelectorAll('.tab-toc-title').forEach(e => { e.textContent = e.textContent.replace(/^\d+(?=\.)/, n => +n + 1); });
    grid.insertAdjacentHTML('afterbegin', '<div class="tab-toc-card"><div class="tab-toc-title">1. Portfolio by days-past-due bucket</div>'
      + '<div class="tab-toc-desc">The loan book by days-past-due bucket, in amounts and numbers of loans, at each month-end and today.</div>'
      + '<div class="tab-toc-links"><a href="#" data-tgo="pfBuckets">Table</a></div></div>');
    box.classList.add('tab-toc-target');
  }
  const nf = v => Math.round(v).toLocaleString('en-US');
  const share = (v, s) => s ? (v / s * 100).toFixed(1) + '%' : '';
  function paint() {
    let L = 'ka';
    try { if (localStorage.getItem('voltaLang') === 'en') L = 'en'; } catch (e) {}
    const t = T[L], P = D.points.slice(-13);                       // twelve month-ends and today
    const label = p => {
      const day = +p.d.slice(8), mon = t.mon[+p.d.slice(5, 7) - 1];
      return p.live ? `${t.today} (${day} ${mon})` : `${mon} ${p.d.slice(0, 4)}`;
    };
    const row = (cls, name, cells) => `<tr class="${cls}"><td>${name}</td>${cells.map(c => `<td>${c}</td>`).join('')}</tr>`;
    const block = (i, whole) => {                                  // i: 0 = number of loans, 1 = balance
      const cell = (v, p) => `${nf(v)} <span class="p">${share(v, p.total[i])}</span>`;
      // 0-30 split in two: nothing overdue (p.cur) and 1-30 days (the rest of the Provision Statement's 0-30 figure)
      const lines = [[t.none, p => p.cur ? p.cur[i] : null], [`1–30 ${t.days}`, p => p.cur ? p.bands.d0[i] - p.cur[i] : null],
        ...BANDS.slice(1).map(k => [`${BAND_N[k]} ${t.days}`, p => p.bands[k][i]])];
      return `<tr class="logi-sub"><td colspan="${P.length + 1}">${whole}</td></tr>`
        + lines.map(([name, f], n) => row(n % 2 ? 'logi-light' : 'logi-white', name, P.map(p => f(p) === null ? '–' : cell(f(p), p)))).join('')
        + row('logi-total', t.total, P.map(p => nf(p.total[i])));
    };
    box.innerHTML = `<style>#pfBuckets .pf-title{margin-bottom:10px}#pfBuckets table{width:100%}#pfBuckets td .p{display:block;font-size:.84em;color:#5a5a75;font-weight:400;font-style:normal}#pfBuckets tr.logi-total td .p{color:#1a1a34}</style>`
      + `<p class="pf-title">${t.title}${grid ? ` <a href="#" class="tab-top" data-tgo="tabToc-portfolio">${t.back}</a>` : ''}</p><div class="report-card"><div class="report-scroll"><table class="logi-table" id="pfBucketTable"><tbody>`
      + row('logi-head', t.head, P.map(label)) + block(1, t.amt) + block(0, t.cnt)
      + `</tbody></table></div></div><p class="note">${t.note}</p>`;
  }
  paint();
  window.addEventListener('voltalang', paint);
  document.addEventListener('click', e => { if (e.target.closest && e.target.closest('[data-pvlang], [data-page="portfolio"]')) setTimeout(paint, 0); });
})();
