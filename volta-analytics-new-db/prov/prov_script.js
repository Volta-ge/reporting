/* ---------- Portfolio > Provision Statement NBG (prov/build_prov.py, 2026-12-08; laid out anew 2026-12-25) ----------
   Loan-loss reserve under NBG President's Order 142/04 (Annex 1). The page follows cause and effect:
   sales -> portfolio -> overdue days -> required reserve -> P&L charge, first the 2026 actuals, then the 2027 forecast in the
   same shape. Every figure has one place: 1 portfolio, 2 reserve and charge (2026); 3 movement between buckets, 4 assumptions
   (editable), 5 portfolio, 6 reserve and charge (2027). 7 NBG categories, 8 penalties and 9 the method close the page.
   Closed months come from prov_frozen.json (pinned once, never recomputed); only the current month is recomputed daily. */
window.__registerPage(['provnbg'], function () {
  const D = typeof PROV_JSON !== 'undefined' ? PROV_JSON : null;
  if (!D || !document.getElementById('page-provnbg') || window.__provNbgDone) return;
  window.__provNbgDone = true;
  const T = {
    ka: {
      title: 'რამდენი თანხა უნდა გადავდოთ სესხებზე, რომლებიც შეიძლება არ დაბრუნდეს',
      sub: d => `როცა კლიენტი განვადების გადახდას აგვიანებს, ეროვნული ბანკის წესით კომპანიამ წინასწარ უნდა გადადოს თანხა შესაძლო დანაკარგისთვის. ამ თანხას <b>რეზერვი</b> (პროვიზია) ჰქვია, მისი ზრდა კი კომპანიის ხარჯია. ტაბი მოიცავს <b>2026 წლის ფაქტს</b> თვეების მიხედვით და <b>2027 წლის პროგნოზს</b>. მონაცემები: ${d}, ყველა თანხა ლარშია.`,
      yearL: 'წელი', colL: 'რეზერვის განაკვეთი სესხის უზრუნველყოფის მიხედვით', cBlank: 'საბლანკო (Volta)', cUnsec: 'არამყარად უზრუნველყოფილი', cSecured: 'მყარად უზრუნველყოფილი', colHint: 'Volta-ს განვადებები საბლანკოა, ანუ გირაოს გარეშე. დანარჩენი ორი მხოლოდ შესადარებლადაა.',
      colName: { secured: 'მყარად უზრუნველყოფილი', unsec: 'არამყარად უზრუნველყოფილი', blank: 'საბლანკო' },
      key: d => [['#e3f0fa', `მიმდინარე თვე (${d}-მდე), ყოველდღე ახლდება. დახურული თვე აღარ იცვლება`], ['#fff3b0', 'უჯრა, რომლის შეცვლაც შეგიძლია'], ['#c2ff00', 'მთავარი შედეგი']],
      mon: ['იან', 'თებ', 'მარ', 'აპრ', 'მაი', 'ივნ', 'ივლ', 'აგვ', 'სექ', 'ოქტ', 'ნოე', 'დეკ'], days: 'დღე', loans: 'სესხი', unit: 'ლარი', fact: 'ფაქტი', sum: y => `${y} ჯამი`,
      steps: [
        ['1. ვყიდით განვადებით', 'ყოველი ახალი განვადება პორტფელს ემატება.'],
        ['2. იზრდება პორტფელი', 'პორტფელი არის თანხა, რომელიც კლიენტებმა ჯერ კიდევ უნდა გადაიხადონ.'],
        ['3. ნაწილი აგვიანებს', '30 დღეზე მეტით დაგვიანებული სესხები და მათი წილი პორტფელში.'],
        ['4. საჭიროა რეზერვი', 'რაც უფრო დიდია დაგვიანება, მით მეტი თანხა უნდა გადაიდოს.'],
        ['5. რეზერვის ზრდა ხარჯია', 'წლის განმავლობაში მოგება-ზარალში (P&L) ჩასაწერი ხარჯი.']],
      tocH: 'რა არის ამ ტაბზე: დააჭირე სათაურს და გადახვალ ცხრილზე', top: '↑ სარჩევი',
      p1: y => [`ნაწილი I. ფაქტი ${y}`, 'რა გაიყიდა, რამდენი დარჩა გადასახდელი, რა ნაწილი აგვიანებს და რა რეზერვი და ხარჯი მოჰყვა ამას'],
      p2: ['ნაწილი II. პროგნოზი 2027', 'იგივე ჯაჭვი მომავალი წლისთვის: როგორ უარესდებოდა სესხები აქამდე → რას ვუშვებთ 2027-ში → რა პორტფელი, რეზერვი და ხარჯი გამოდის'],
      p3: ['ნაწილი III. დამატებითი ინფორმაცია', 'იგივე რეზერვი ეროვნული ბანკის კატეგორიებით, დარიცხული ჯარიმები და წესი, რომლითაც ყველაფერი ითვლება'],
      t1: y => `1. პორტფელი ${y}: როგორ შეიცვალა და რამდენია დაგვიანებული`,
      i1: wo => `ზედა ნაწილში ჩანს, როგორ მივიდა პორტფელი თვის დასაწყისიდან ბოლომდე. ქვედა ნაწილში იგივე თანხა დაყოფილია ბაქეთებად: <b>ბაქეთი</b> არის სესხების ჯგუფი იმის მიხედვით, რამდენი დღით აგვიანებს კლიენტი. იქ თანხის ქვემოთ სესხების რაოდენობაა.${wo ? ` დახურულში შედის ჩამოწერაც: ${wo}.` : ''}`,
      gMove: 'როგორ შეიცვალა პორტფელი', gBand: 'თვის ბოლოს პორტფელი დაგვიანების დღეების მიხედვით (ქვემოთ სესხების რაოდენობა)', gBandF: 'თვის ბოლოს პორტფელი დაგვიანების დღეების მიხედვით', shEnd: 'წილი პორტფელში, დეკ',
      start: 'პორტფელი თვის დასაწყისში', startX: '= წინა თვის ბოლო', nw: '+ ახალი სესხები', nwX: 'თვის განვადებით გაყიდვები, ავანსის ჩათვლით', out: '− დახურული სესხები', outX: 'გადახდილი ავანსები და შენატანები, მთლიანად დახურული სესხები; ქვემოთ წილი თვის დასაწყისის პორტფელში', end: 'პორტფელი თვის ბოლოს', par: '30 დღეზე მეტით დაგვიანებული', parX: (a, b, c) => `= ${a} + … + ${b}; ქვემოთ წილი პორტფელში`,
      slN: 'სესხების რაოდენობა', slPar: 'წილი პორტფელში', slCov: 'რეზერვი პორტფელის %-ად', slCh: 'ხარჯი გაყიდვების %-ად', slMv: 'გადასული წილი',
      t2: y => `2. რეზერვი და ხარჯი ${y}: რამდენი უნდა გადაგვედო`,
      i2: 'თითო ბაქეთის თანხა მრავლდება ეროვნული ბანკის განაკვეთზე. ამას ემატება ბანკის სამი დამატებითი წესი და გამოდის საჭირო რეზერვი. ხარჯი არის ის, რითაც რეზერვი თვეში გაიზარდა.',
      gRes: 'რეზერვი დაგვიანების დღეების მიხედვით', gAdd: 'რამდენით ზრდის რეზერვს ეროვნული ბანკის სამი დამატებითი წესი', gCh: 'ხარჯი მოგება-ზარალში (P&L)',
      pure: 'რეზერვი დაგვიანების გამო', cure: '+ გამოსწორებული სესხები', cureX: 'უკეთეს კატეგორიაში მხოლოდ 6 გადახდის შემდეგ გადადის (მუხ. 4.9)', restr: '+ რესტრუქტურიზებული სესხები', restrX: 'მინიმუმ 10%, 6 თვის განმავლობაში (მუხ. 4.7)', borr: '+ ერთი კლიენტის რამდენიმე სესხი', borrX: 'ყველა იღებს ყველაზე ცუდი სესხის კატეგორიას (მუხ. 3.4)',
      req: 'საჭირო რეზერვი თვის ბოლოს', reqX: (a, b) => `= ${a} + … + ${b}; ქვემოთ პორტფელის %`, wo: '+ ჩამოწერილი სესხები', woX: 'ჩამოწერა რეზერვს ხარჯავს, ამიტომ თავიდან ივსება', ch: 'ხარჯი P&L-ში', chX: (wo, y, v) => `= ამ თვის საჭირო რეზერვი − წინა თვის საჭირო რეზერვი${wo ? ` + ${wo}` : ''}${y ? ` (${y} წლის ბოლოს იყო ${v})` : ''}; ქვემოთ თვის განვადებით გაყიდვების %`,
      vMain: 'მთავარი', vAll: 'დეტალური ჩაშლა',
      t3: '3. როგორ უარესდებოდა სესხები 2026-ში: ბაქეთიდან ბაქეთში გადასვლა',
      i3m: 'თვის დასაწყისში ბაქეთში მყოფი თანხიდან რამდენი გადავიდა თვის ბოლოს შემდეგ, უარეს ბაქეთში: ზემოთ თანხა, ქვემოთ წილი. იისფრად გამოყოფილი ბოლო სამი თვის საშუალო (ბოლო სვეტი) პროგნოზის საფუძველია.',
      i3a: 'თვის დასაწყისში ბაქეთში მყოფი თანხა სად აღმოჩნდა თვის ბოლოს: ზემოთ თანხა, ქვემოთ წილი. იისფრად გამოყოფილი ბოლო სამი თვის საშუალო (ბოლო სვეტი) პროგნოზის საფუძველია; დახურული სესხების პროცენტი კი სტრიქონ 1.3-დან მოდის.',
      i3live: d => ` ბოლო თვე ჯერ არ დახურულა: ციფრები ${d}-ის მდგომარეობითაა და ყოველდღე ახლდება.`,
      from: n => `${n} დღის ბაქეთიდან`, atStart: 'თვის დასაწყისში იყო', stay: ' (დარჩა)', cured: ' (გამოსწორდა)', back: ' (უკან დაბრუნდა)', other: '→ სხვა ბაქეთი', paid: '→ დაფარვა / დახურვა', avg: 'ბოლო 3 თვის საშუალო', mvTot: 'სულ გადავიდა შემდეგ, უარეს ბაქეთში', mvTotX: 'ქვემოთ წილი: თვის დასაწყისის პორტფელიდან, 180+ ბაქეთის გარეშე',
      t4: '4. დაშვებები 2027: რისგან ითვლება პროგნოზი',
      i4m: 'ყვითელი უჯრები შეგიძლია შეცვალო და ცხრილები 5 და 6 მაშინვე გადაითვლება. პროცენტებში თავიდან ბოლო 3 თვის საშუალო წერია (ცხრილი 3). „მთელი წელი“ თორმეტივე თვეს ცვლის, თვის უჯრა კი მხოლოდ იმ თვეს. თუ გადასვლის პროცენტს შეამცირებ, სხვაობა 0–30 ბაქეთში რჩება.',
      i4a: 'ყვითელი უჯრები შეგიძლია შეცვალო და ცხრილები 5 და 6 მაშინვე გადაითვლება. პროცენტებში თავიდან ბოლო 3 თვის საშუალო წერია (ცხრილი 3). „მთელი წელი“ თორმეტივე თვეს ცვლის, თვის უჯრა კი მხოლოდ იმ თვეს. თუ გადასვლის პროცენტს შეამცირებ, სხვაობა 0–30 ბაქეთში რჩება.',
      year: 'მთელი წელი', gSale: 'რამდენს გავყიდით', sale: 'განვადებით გაყიდვების გეგმა, ₾', gMv: 'რა ნაწილი გადავა ყოველ თვე შემდეგ ბაქეთში, %', reset: '↺ საწყის მნიშვნელობებზე დაბრუნება',
      t5: '5. პორტფელი 2027: როგორ შეიცვლება და რამდენი იქნება დაგვიანებული',
      i5: (d, live) => `წყობა იგივეა, რაც ცხრილ 1-ში. პირველი სვეტი ${d}-ის ფაქტია${live ? ' და წლის ბოლომდე ყოველდღე ახლდება' : ''}; 2027 წელი იქიდან ითვლება. ჩამოწერა გათვალისწინებული არ არის. ბაქეთების გასწვრივ ბოლო სვეტი აჩვენებს, მთლიანი პორტფელის რა წილი იქნება თითოეულ ბაქეთში 2027 წლის დეკემბრის ბოლოს.`,
      i5m: ' ბაქეთის ქვემოთ პროცენტი აჩვენებს, წინა ბაქეთის რა ნაწილი გადმოვიდა; „≈“ ნიშნავს, რომ ციფრში მცირე სხვა გადასვლებიც შედის.', i5a: ' ყოველი დაგვიანებული ბაქეთის ქვემოთ ჩანს ყველა წყარო, საიდანაც თანხა მოვიდა; მათი ჯამი ბაქეთის ციფრია.',
      nwF: 'გაყიდვების გეგმა (ცხრილი 4)', fxPrev: 'წინა თვის', outF: p => `= 5.1 × ${p}: 2026 წლის სექტემბრის, ოქტომბრისა და ნოემბრის საშუალო (სტრიქონი 1.3)`, cFrom: b => `← ${b}-დან გადმოვიდა`, cStay: b => `${b}-ში დარჩა`, cBack: b => `← ${b}-დან დაბრუნდა`,
      t6: '6. რეზერვი და ხარჯი 2027: რამდენი უნდა გადავდოთ',
      i6: 'წყობა იგივეა, რაც ცხრილ 2-ში: ცხრილი 5-ის ბაქეთები მრავლდება იმავე განაკვეთებზე (6.1–6.7). მერე ემატება ეროვნული ბანკის სამი წესი (6.9–6.11), რომლითაც ზოგი სესხი უარეს კატეგორიაში ითვლება, ვიდრე მისი დაგვიანება აჩვენებს. მომავალი თვეების დამატება ითვლება პროცენტით: ბოლო სამ თვეში საშუალოდ რამდენით გაზარდა თითოეულმა წესმა დაგვიანების გამო საჭირო რეზერვი. წლის ბოლო სვეტში რეზერვი დეკემბრის ბოლოს ნაშთია, ხარჯი კი თორმეტი თვის ჯამი.',
      addX: (p, why) => `= 6.8 × ${p}%; ${why}`,
      bt: (s, m, f, a, d) => `<b>რამდენად ზუსტია პროგნოზი?</b> იმავე მეთოდით ${s}-დან ${m}-მდე დავთვალეთ და შედეგი ფაქტს შევადარეთ: პროგნოზი ₾${f}, ფაქტი ₾${a}, სხვაობა ${d}.`,
      sCat: y => `7. რეზერვი ეროვნული ბანკის კატეგორიებით ${y}`, iCat: (d, a, q, v) => `იგივე პორტფელი და რეზერვი, ანგარიშგებისთვის ეროვნული ბანკის ხუთ კატეგორიად დაყოფილი. <b>დიდი ციფრი</b> არის ამ კატეგორიის სესხების ნაშთი, <b>მის ქვემოთ წვრილი ციფრი</b> კი რეზერვი, რომელიც ამ ნაშთზე უნდა გადავდოთ. მაგალითად (${d}): „საეჭვო“ სესხების ნაშთია ₾${a}, მისი ${q}, ანუ ₾${v}, რეზერვია. ჯამები ემთხვევა სტრიქონებს 1.4 და 2.12.`, catRes: q => `↳ რეზერვი: ნაშთის ${q}`, catResTot: '↳ სულ საჭირო რეზერვი', catN: { '0': 'სტანდარტული', '0.1': 'საყურადღებო', '0.3': 'არასტანდარტული', '0.5': 'საეჭვო', '1.0': 'უიმედო' }, catTot: 'სულ პორტფელი',
      sPen: y => `8. დარიცხული ჯარიმა ${y}`, iPen: '<b>პორტფელსა და რეზერვში არ შედის.</b> რამდენი ჯარიმა ერიცხებათ კლიენტებს და ჯერ არ გადაუხდიათ, დაგვიანების დღეების მიხედვით. CRM-ში ჩანაწერი სექტემბრიდან არსებობს; სექტემბრისა და ოქტომბრის ბოლოს ციფრები შეფასებითია. რესტრუქტურიზაციისას ახალ განვადებაში ჩართული ჯარიმა უკვე პორტფელის ნაწილია და აქ არ ჩანს.', pen: 'სულ დარიცხული ჯარიმა', penX: 'ქვემოთ სესხების რაოდენობა, რომლებსაც ჯარიმა ერიცხებათ',
      sMet: '9. წესი და დათვლის მეთოდი', metRate: 'რეზერვის განაკვეთი დაგვიანების დღეების მიხედვით',
      method: `<ul>
        <li><b>წყარო.</b> ეროვნული ბანკის პრეზიდენტის ბრძანება №142/04 (2018 წლის 5 ივლისი), დანართი №1. სესხების მონაცემები CRM-დანაა.</li>
        <li><b>თვის ბოლოს ციფრი.</b> თვე ითვლება იმით, რაც იმ დღის ბოლოსთვის იყო ჩაწერილი: გაცემული და დაუხურავი სესხები, შესრულებული გადახდები და იმ დღეს მოქმედი გრაფიკი. დახურული თვე ფიქსირდება და მერე აღარ იცვლება.</li>
        <li><b>დაგვიანების დღეები</b> ითვლება იმ უძველესი შენატანის ვადიდან, რომელიც გადახდებით ბოლომდე არ არის დაფარული.</li>
        <li><b>რა თანხაზე ითვლება რეზერვი.</b> სესხის მთელ დარჩენილ ნაშთზე, დაგვიანებულ და ჯერ ვადადაუდგომელ შენატანებზე ერთად. განვადების თანხა ნივთის ფასია, საპროცენტო ნამატი არ არსებობს. დარიცხული ჯარიმა არ შედის.</li>
        <li><b>გამოსწორებული სესხი (მუხ. 4.9).</b> უკეთეს კატეგორიაში გადასვლას 6 თანმიმდევრული გადახდა სჭირდება. მოდელში სესხს აქვს ყველაზე ცუდი კატეგორია მიმდინარე და წინა 5 თვის ბოლოს შორის.</li>
        <li><b>რესტრუქტურიზებული სესხი (მუხ. 4.7)</b> მინიმუმ „საყურადღებო“ (10%) კატეგორიაშია 6 თვის განმავლობაში და მანამ, სანამ აგვიანებს. ითვლება CRM-ის დამტკიცებული მოთხოვნები (2026 წლის სექტემბრიდან) და ძველი სისტემის „ახალი გრაფიკი“.</li>
        <li><b>ერთი კლიენტი, ერთი კატეგორია (მუხ. 3.4).</b> ერთი ადამიანის ყველა სესხი მისი ყველაზე ცუდი სესხის კატეგორიას იღებს (პირადი ნომრით).</li>
        <li><b>ჩამოწერა (მუხ. 3.7).</b> „უიმედო“ (100%) სესხი ბალანსიდან უნდა ჩამოიწეროს. Volta-მ 2026 წელს ჩამოწერა მხოლოდ იანვარში გააკეთა (88 სესხი), ამიტომ 180+ ბაქეთი იზრდება. ჩამოწერა ხარჯს არ ცვლის: რეზერვსაც და პორტფელსაც ერთნაირად ამცირებს.</li>
        <li><b>გაუქმებული სესხი</b> (გაიცა, მერე გაუქმდა) პორტფელშია გაცემიდან გაუქმებამდე.</li>
        <li><b>პროგნოზი 2027.</b> თვის ბოლოს პორტფელი = თვის დასაწყისის პორტფელი + გაყიდვების გეგმა − დახურული სესხები. დახურული სესხები ყოველ თვე თვის დასაწყისის პორტფელის ერთი და იგივე პროცენტია: 2026 წლის სექტემბრის, ოქტომბრისა და ნოემბრის ფაქტის საშუალო (სტრიქონი 1.3), ავანსების ჩათვლით. დაგვიანებული ბაქეთები = წინა თვის ბაქეთები × გადასვლის პროცენტები (ცხრილი 4); დანარჩენი პორტფელი 0–30 ბაქეთშია. სამი დამატებითი წესის (მუხ. 4.9, 4.7, 3.4) რეზერვი = დაგვიანების გამო საჭირო რეზერვი × ბოლო სამი თვის საშუალო პროცენტი.</li></ul>` },
    en: {
      title: 'How much must be set aside for loans that may not be repaid',
      sub: d => `When a customer falls behind on instalments, the National Bank’s rule requires the company to set money aside for the possible loss. That money is the <b>reserve</b> (provision), and its growth is an expense. The tab covers the <b>2026 actuals</b> by month and the <b>2027 forecast</b>. Data as of ${d}; all amounts are in GEL.`,
      yearL: 'Year', colL: 'Reserve rate by loan collateral', cBlank: 'Unsecured (Volta)', cUnsec: 'Not firmly secured', cSecured: 'Firmly secured', colHint: 'Volta’s instalment loans are unsecured, i.e. without collateral. The other two are only for comparison.',
      colName: { secured: 'firmly secured', unsec: 'not firmly secured', blank: 'unsecured (blank)' },
      key: d => [['#e3f0fa', `current month (to ${d}), updated daily. A closed month no longer changes`], ['#fff3b0', 'a cell you can change'], ['#c2ff00', 'main result']],
      mon: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], days: 'days', loans: 'loans', unit: 'GEL', fact: 'actual', sum: y => `${y} total`,
      steps: [
        ['1. We sell on instalment', 'Every new instalment sale is added to the portfolio.'],
        ['2. The portfolio grows', 'The portfolio is the money customers still have to pay.'],
        ['3. Part of it is late', 'Loans more than 30 days late, and their share of the portfolio.'],
        ['4. A reserve is needed', 'The longer the delay, the more must be set aside.'],
        ['5. Its growth is an expense', 'The year’s charge to profit and loss (P&L).']],
      tocH: 'What’s on this tab: click a title to go to the table', top: '↑ Contents',
      p1: y => [`Part I. Actual ${y}`, 'What was sold, how much is still to be paid, what part is late, and the reserve and charge that followed'],
      p2: ['Part II. Forecast 2027', 'The same chain for next year: how loans have been getting worse → what we assume for 2027 → the resulting portfolio, reserve and charge'],
      p3: ['Part III. More information', 'The same reserve by National Bank category, accrued penalties, and the rule everything is calculated by'],
      t1: y => `1. Portfolio ${y}: how it changed and how much of it is late`,
      i1: wo => `The upper part shows how the portfolio got from the start of the month to its end. The lower part splits the same amount into buckets: a <b>bucket</b> is a group of loans by how many days the customer is late. Under each amount in it is the number of loans.${wo ? ` Closed loans include the write-off: ${wo}.` : ''}`,
      gMove: 'How the portfolio changed', gBand: 'Month-end portfolio by days late (number of loans underneath)', gBandF: 'Month-end portfolio by days late', shEnd: 'share of portfolio, Dec',
      start: 'Portfolio at the start of the month', startX: '= previous month-end', nw: '+ new loans', nwX: 'instalment sales of the month, advance included', out: '− closed loans', outX: 'advances and instalments paid, loans closed in full; share of the portfolio at the start of the month underneath', end: 'Portfolio at month-end', par: 'More than 30 days late', parX: (a, b) => `= ${a} + … + ${b}; share of portfolio underneath`,
      slN: 'number of loans', slPar: 'share of portfolio', slCov: 'reserve as % of portfolio', slCh: 'charge as % of sales', slMv: 'share moved',
      t2: y => `2. Reserve and charge ${y}: how much had to be set aside`,
      i2: 'Each bucket’s amount is multiplied by the National Bank’s rate. The Bank’s three additional rules are added on top, giving the required reserve. The charge is what the reserve grew by in the month.',
      gRes: 'Reserve by days late', gAdd: 'How much the National Bank’s three additional rules raise the reserve', gCh: 'Charge to profit and loss (P&L)',
      pure: 'Reserve because of the delay', cure: '+ cured loans', cureX: 'move to a better category only after 6 payments (Art. 4.9)', restr: '+ restructured loans', restrX: 'at least 10% for 6 months (Art. 4.7)', borr: '+ several loans of one customer', borrX: 'all take the category of the worst one (Art. 3.4)',
      req: 'Required reserve at month-end', reqX: (a, b) => `= ${a} + … + ${b}; % of portfolio underneath`, wo: '+ loans written off', woX: 'a write-off uses up reserve, which is then refilled', ch: 'Charge to P&L', chX: (wo, y, v) => `= this month’s required reserve − previous month’s required reserve${wo ? ` + ${wo}` : ''}${y ? ` (at the end of ${y} it was ${v})` : ''}; % of the month’s instalment sales underneath`,
      vMain: 'Main', vAll: 'Detailed breakdown',
      t3: '3. How loans got worse in 2026: movement from bucket to bucket',
      i3m: 'Of the amount in a bucket at the start of the month, how much was in the next, worse bucket at its end: amount above, share below. The average of the last three months (lilac; last column) is the basis of the forecast.',
      i3a: 'Where the amount that sat in a bucket at the start of the month was at its end: amount above, share below. The average of the last three months (lilac; last column) is the basis of the forecast; the percentage of closed loans comes from line 1.3.',
      i3live: d => ` The last month is not closed yet: its figures are as of ${d} and update daily.`,
      from: n => `From the ${n}-day bucket`, atStart: 'At the start of the month', stay: ' (stayed)', cured: ' (cured)', back: ' (moved back)', other: '→ other bucket', paid: '→ repaid / closed', avg: 'Average of last 3 months', mvTot: 'Total moved to the next, worse bucket', mvTotX: 'share underneath: of the portfolio at the start of the month, without the 180+ bucket',
      t4: '4. Assumptions for 2027: what the forecast is built from',
      i4m: 'Yellow cells can be changed; tables 5 and 6 recalculate at once. The percentages start as the average of the last 3 months (table 3). “Whole year” sets all twelve months, a month cell only that month. If you lower a movement rate, the difference stays in the 0–30 bucket.',
      i4a: 'Yellow cells can be changed; tables 5 and 6 recalculate at once. The percentages start as the average of the last 3 months (table 3). “Whole year” sets all twelve months, a month cell only that month. If you lower a movement rate, the difference stays in the 0–30 bucket.',
      year: 'Whole year', gSale: 'How much we will sell', sale: 'Planned instalment sales, GEL', gMv: 'What part moves to the next bucket every month, %', reset: '↺ Back to the starting values',
      t5: '5. Portfolio 2027: how it will change and how much will be late',
      i5: (d, live) => `Same layout as table 1. The first column is the actual at ${d}${live ? ' and updates daily until the end of the year' : ''}; 2027 is calculated from it. No write-offs are assumed. Next to the buckets, the last column shows what part of the whole portfolio each bucket will be at the end of December 2027.`,
      i5m: ' The percentage under a bucket is the part that moved in from the previous bucket; “≈” means the figure also holds small other movements.', i5a: ' Under each late bucket is every source the money came from; together they make the bucket’s figure.',
      nwF: 'sales plan (table 4)', fxPrev: 'previous month’s', outF: p => `= 5.1 × ${p}: the average of September, October and November 2026 (line 1.3)`, cFrom: b => `← moved from ${b}`, cStay: b => `stayed in ${b}`, cBack: b => `← back from ${b}`,
      t6: '6. Reserve and charge 2027: how much we will have to set aside',
      i6: 'Same layout as table 2: the buckets of table 5 times the same rates (6.1–6.7). Then come the National Bank’s three rules (6.9–6.11), which put some loans in a worse category than their delay alone would. For the coming months each rule is a percentage: how much it raised the reserve because of the delay on average in the last three months. In the last column the reserve is the balance at the end of December, the charge is the sum of the twelve months.',
      addX: (p, why) => `= 6.8 × ${p}%; ${why}`,
      bt: (s, m, f, a, d) => `<b>How accurate is the forecast?</b> We ran the same method from ${s} to ${m} and compared it with what happened: forecast ₾${f}, actual ₾${a}, difference ${d}.`,
      sCat: y => `7. Reserve by National Bank category ${y}`, iCat: (d, a, q, v) => `The same portfolio and reserve, split into the National Bank’s five categories for reporting. <b>The large figure</b> is the balance of the loans in the category, <b>the small figure under it</b> is the reserve to set aside for that balance. For example (${d}): the balance of “Doubtful” loans is ₾${a}, and ${q} of it, ₾${v}, is the reserve. The totals equal lines 1.4 and 2.12.`, catRes: q => `↳ reserve: ${q} of the balance`, catResTot: '↳ total required reserve', catN: { '0': 'Standard', '0.1': 'Watch', '0.3': 'Substandard', '0.5': 'Doubtful', '1.0': 'Loss' }, catTot: 'Total portfolio',
      sPen: y => `8. Accrued penalties ${y}`, iPen: '<b>Not part of the portfolio or the reserve.</b> Penalties charged to customers and not yet paid, by days late. The CRM has records from September; the ends of September and October are its estimates. A penalty merged into a new instalment plan at restructuring is already part of the portfolio and is not shown here.', pen: 'Total accrued penalty', penX: 'number of loans with a penalty underneath',
      sMet: '9. The rule and the method', metRate: 'Reserve rate by days late',
      method: `<ul>
        <li><b>Source.</b> NBG President’s Order №142/04 (5 July 2018), Annex 1. Loan data come from the CRM.</li>
        <li><b>Month-end figures.</b> A month uses what was recorded by the end of that day: loans disbursed and not closed, payments made, and the schedule in force. A closed month is fixed and never changes afterwards.</li>
        <li><b>Days late</b> run from the due date of the oldest instalment not fully covered by payments.</li>
        <li><b>What the reserve is calculated on.</b> The loan’s whole remaining balance, late and not yet due instalments alike. The instalment amount is the price of the item; there is no interest. Accrued penalties are not included.</li>
        <li><b>Cured loans (Art. 4.9).</b> Moving to a better category takes 6 consecutive payments. In the model a loan has the worst category of the current and the previous 5 month-ends.</li>
        <li><b>Restructured loans (Art. 4.7)</b> are at least “Watch” (10%) for 6 months and for as long as they are late. Includes approved CRM requests (from September 2026) and the old system’s “new schedule”.</li>
        <li><b>One customer, one category (Art. 3.4).</b> All loans of one person take their worst loan’s category (by personal number).</li>
        <li><b>Write-offs (Art. 3.7).</b> “Loss” (100%) loans must be written off the balance. In 2026 Volta wrote off only in January (88 loans), so the 180+ bucket keeps growing. A write-off does not change the charge: it lowers the reserve and the portfolio alike.</li>
        <li><b>Cancelled loans</b> (issued, then cancelled) are in the portfolio from disbursement to cancellation.</li>
        <li><b>Forecast 2027.</b> Month-end portfolio = portfolio at the start of the month + sales plan − closed loans. Closed loans are the same percentage of the portfolio at the start of every month: the average of the actuals of September, October and November 2026 (line 1.3), advances included. Late buckets = the previous month’s buckets × movement rates (table 4); the rest of the portfolio is in the 0–30 bucket. The reserve for the three additional rules (Art. 4.9, 4.7, 3.4) = the reserve because of the delay × the average percentage of the last three months.</li></ul>` }
  };
  let L = (() => { try { return localStorage.getItem('voltaLang') === 'en' ? 'en' : 'ka'; } catch (e) { return 'ka'; } })(), COL = 'blank', YEAR = null;
  const B = 0;   // balance = all instalments still to be paid: the instalment amount is the price of the item, there is no interest
  const t = k => T[L][k], $ = id => document.getElementById(id);
  const BAND_N = { d0: '0–30', d31: '31–60', d61: '61–90', d91: '91–120', d121: '121–150', d151: '151–180', d181: '180+' };
  const BANDS = Object.keys(D.rates.blank), CATS = ['0', '0.1', '0.3', '0.5', '1.0'];
  const all = D.points, closedAll = all.filter(p => !p.live);
  const YEARS = [...new Set(all.filter(p => p.d >= '2026').map(p => p.d.slice(0, 4)))].sort();
  YEAR = closedAll.length ? closedAll[closedAll.length - 1].d.slice(0, 4) : YEARS[YEARS.length - 1];
  if (YEAR < '2026') YEAR = '2026';
  const prevOf = p => all[all.indexOf(p) - 1];
  const kf = v => (Math.round(v) || 0).toLocaleString('en-US'), pf = v => (v * 100).toFixed(1) + '%';
  const sum = a => a.reduce((s, x) => s + x, 0);
  const monOf = p => t('mon')[+p.d.slice(5, 7) - 1], dLabel = p => `${+p.d.slice(8)} ${monOf(p)}`;
  const liveDay = () => { const p = all.find(x => x.live); return p ? dLabel(p) : ''; };
  const bal = (p, k) => p.bands[k][1 + B], tot = p => p.total[1 + B], sold = p => p.disb[1];
  const C = p => p.cols[COL], reqRes = p => C(p).reserve.borrower[B], rate = k => D.rates[COL][k];
  const chargeOf = p => reqRes(p) - reqRes(prevOf(p)) + p.wo[1 + B];
  const late = p => tot(p) - bal(p, 'd0');
  const daysN = k => `${BAND_N[k]} ${t('days')}`;

  // ---- tables as data; the page and the Excel file draw the same rows.
  // cell: v = value, f = 'p' percentage; s / sf = the second line under it ('p' percentage, 'n' number of loans, else an amount);
  //       k = editable (its key), on = edited, bad = impossible value.   row.sl = what the second line is (for Excel)
  const amt = (v, s, sf) => ({ v, s, sf }), pc = v => ({ v, f: 'p' }), none = { v: null };
  const factHeads = P => [...P.map(p => p.live ? { label: `${dLabel(p)}<br>${t('fact')}`, cls: 'live' } : { label: monOf(p) }), { label: t('sum')(P[0].d.slice(0, 4)), cls: 'ytd' }];
  const yearPts = y => all.filter(p => p.d.slice(0, 4) === y);

  // 1: the month's bridge (start + new - closed = end), then the same end split into buckets with the number of loans
  function tablePortfolio(P) {
    const rows = [], add = (code, label, fx, f, total, o = {}) => rows.push({ code, label, fx, ...o, cells: [...P.map(f), total === null ? none : total] });
    const was = p => tot(prevOf(p)), out = p => was(p) + sold(p) - tot(p), last = P[P.length - 1];
    rows.push({ grp: t('gMove') });
    add('1.1', t('start'), t('startX'), p => amt(was(p)), amt(was(P[0])));
    add('1.2', t('nw'), t('nwX'), p => amt(sold(p)), amt(sum(P.map(sold))));
    add('1.3', t('out'), t('outX'), p => amt(out(p), out(p) / was(p), 'p'), amt(sum(P.map(out))), { sl: t('slPar') });
    add('1.4', t('end'), '= 1.1 + 1.2 − 1.3', p => amt(tot(p), p.total[0], 'n'), amt(tot(last), last.total[0], 'n'), { cls: 'tot', sl: t('slN') });
    rows.push({ grp: t('gBand') });
    BANDS.forEach((k, i) => add('1.' + (i + 5), daysN(k), '', p => amt(bal(p, k), p.bands[k][0], 'n'), null, { sl: t('slN') }));
    add('1.12', t('par'), t('parX')('1.6', '1.11'), p => amt(late(p), late(p) / tot(p), 'p'), null, { cls: 'key', sl: t('slPar') });
    const wo = P.filter(p => p.wo[1 + B] >= 1).map(p => `${monOf(p)} ₾${kf(p.wo[1 + B])}`).join(', ');
    return { id: 'pvT1', title: t('t1')(P[0].d.slice(0, 4)), intro: t('i1')(wo), heads: factHeads(P), rows };
  }
  // 2: buckets x rates + the rule's additions = required reserve; what it grew by (plus write-offs) = the P&L charge
  function tableReserve(P) {
    const rows = [], add = (code, label, fx, f, total, o = {}) => rows.push({ code, label, fx, ...o, cells: [...P.map(f), total === null ? none : total] });
    const R = p => C(p).reserve, last = P[P.length - 1], chg = sum(P.map(chargeOf));
    rows.push({ grp: t('gRes') });
    BANDS.forEach((k, i) => add('2.' + (i + 1), daysN(k), `= 1.${i + 5} × ${Math.round(rate(k) * 100)}%`, p => amt(bal(p, k) * rate(k)), null));
    add('2.8', t('pure'), '= 2.1 + … + 2.7', p => amt(R(p).pure[B]), null, { cls: 'key' });
    rows.push({ grp: t('gAdd') });
    add('2.9', t('cure'), t('cureX'), p => amt(R(p).cure[B] - R(p).pure[B]), null);
    add('2.10', t('restr'), t('restrX'), p => amt(R(p).restr[B] - R(p).cure[B]), null);
    add('2.11', t('borr'), t('borrX'), p => amt(R(p).borrower[B] - R(p).restr[B]), null);
    add('2.12', t('req'), t('reqX')('2.8', '2.11'), p => amt(reqRes(p), reqRes(p) / tot(p), 'p'), amt(reqRes(last), reqRes(last) / tot(last), 'p'), { cls: 'tot', sl: t('slCov') });
    rows.push({ grp: t('gCh') });
    add('2.13', t('wo'), t('woX'), p => amt(p.wo[1 + B]), amt(sum(P.map(p => p.wo[1 + B]))));
    const open = prevOf(P[0]);                    // the year's opening reserve is shown nowhere else
    add('2.14', t('ch'), t('chX')('2.13', open.d.slice(0, 4), kf(reqRes(open))), p => amt(chargeOf(p), sold(p) ? chargeOf(p) / sold(p) : 0, 'p'), amt(chg, chg / sum(P.map(sold)), 'p'), { cls: 'tot', sl: t('slCh') });
    return { id: 'pvT2', title: t('t2')(P[0].d.slice(0, 4)), intro: t('i2'), heads: factHeads(P), rows };
  }
  function tableCats(P) {
    const cat = (p, c) => C(p).cats[c][1 + B], res = p => sum(CATS.map(c => cat(p, c) * +c)), heads = factHeads(P).slice(0, -1);
    // the label's second line names the small second figure, so the two lines read across
    const two = (label, res) => ({ label, fx: res, sl: res }), pct = c => `${Math.round(+c * 100)}%`, last = P[P.length - 1];
    const rows = CATS.map(c => ({ ...two(t('catN')[c], t('catRes')(pct(c))), cells: P.map(p => amt(cat(p, c), cat(p, c) * +c)) }));
    rows.push({ ...two(t('catTot'), t('catResTot')), cls: 'tot', cells: P.map(p => amt(sum(CATS.map(c => cat(p, c))), res(p))) });
    return { id: 'pvT7', title: t('sCat')(P[0].d.slice(0, 4)), intro: t('iCat')(dLabel(last), kf(cat(last, '0.5')), pct('0.5'), kf(cat(last, '0.5') * 0.5)), heads, rows };
  }
  function tablePenalty(P) {
    const Q = P.filter(p => p.pen), heads = factHeads(P).slice(0, -1).filter((_, i) => P[i].pen);
    const rows = BANDS.map(k => ({ label: daysN(k), cells: Q.map(p => amt(p.pen.bands[k])) }));
    rows.push({ label: t('pen'), fx: t('penX'), cls: 'tot', sl: t('slN'), cells: Q.map(p => amt(p.pen.total, p.pen.n, 'n')) });
    return Q.length ? { id: 'pvT8', title: t('sPen')(P[0].d.slice(0, 4)), intro: t('iPen'), heads, rows } : null;
  }

  // ---------------- 2027 forecast ----------------
  // 3: what actually moved between buckets in each month of 2026, December to date included (GEL, and % of the bucket a month earlier), with the
  //    average of the last 3 months. 4: the plan's sales and that average for every month of 2027, editable.
  // 5 and 6: month by month from the actual book of 31 December 2026 (until that day closes, of the current date).
  // Typed values are kept in this browser (localStorage voltaPvFc2): "y|id" = the whole year, "2027-03|id" = one month.
  const PLAN = {                                  // finance team's 2027 plan, GEL, Jan..Dec (given 2026-12-24)
    inst: [1105757, 1194478, 1172555, 1367749, 1372472, 1956665, 2022376, 1467786, 1754425, 1549675, 1894700, 2141926]
  };
  const FKEY = 'voltaPvFc2';
  let FC = (() => { try { return JSON.parse(localStorage.getItem(FKEY)) || {}; } catch (e) { return {}; } })();
  FC.ov = FC.ov || {};
  Object.keys(FC.ov).forEach(k => { if (k.includes('|up.') || /\|m\.\d\.\d\.0$/.test(k)) delete FC.ov[k]; });   // no longer an editable assumption (2026-12-30)
  const saveFc = () => { try { localStorage.setItem(FKEY, JSON.stringify(FC)); } catch (e) {} };
  const N7 = [0, 1, 2, 3, 4, 5, 6], NEXT = [0, 1, 2, 3, 4, 5];   // NEXT: buckets that have a next one
  const bn = a => BAND_N[BANDS[a]];
  // the months of 2026 with movement figures; December counts before it closes too (user, 2026-12-30)
  const flowPts = () => all.filter(p => p.flow && p.d >= '2026' && p.d < '2027'), winPts = () => flowPts().slice(-3);
  const monthly = p => {                          // one month: amounts by bucket
    const start = p.flow.b[B], mv = p.flow.m[B];
    return { start, mv, paid: N7.map(a => start[a] - sum(mv[a])) };
  };
  // the Bank's three additional rules (Art. 4.9, 4.7, 3.4), GEL: what each adds to the reserve because of the delay
  const rulesOf = p => { const x = C(p).reserve; return [x.cure[B] - x.pure[B], x.restr[B] - x.cure[B], x.borrower[B] - x.restr[B]]; };
  // the same as a share of that reserve: simple average of the given months
  const upOf = pts => [0, 1, 2].map(i => sum(pts.map(p => C(p).reserve.pure[B] ? rulesOf(p)[i] / C(p).reserve.pure[B] : 0)) / (pts.length || 1));
  // closed loans as a share of the portfolio at the start of the month (line 1.3, advances included); the forecast uses one
  // percentage for every month: the average of September, October and November 2026 (user, 2026-12-30)
  const closedOf = p => (tot(prevOf(p)) + sold(p) - tot(p)) / tot(prevOf(p)), closedAvg = pts => sum(pts.map(closedOf)) / pts.length;
  const CLOSED = closedAvg(all.filter(p => ['2026-09-30', '2026-10-31', '2026-11-30'].includes(p.d)));
  function average(pts) {                         // simple averages of the amounts; rates are weighted by balance
    const W = pts.map(monthly), n = W.length || 1, avg = f => sum(W.map(f)) / n;
    const start = N7.map(a => avg(w => w.start[a])), mv = N7.map(a => N7.map(c => avg(w => w.mv[a][c])));
    return { start, mv, paid: N7.map(a => start[a] - sum(mv[a])), rate: N7.map(a => N7.map(c => start[a] ? mv[a][c] / start[a] : 0)), up: upOf(pts) };
  }
  let AV = null, SHOW = [], VIEW = 'main';        // average of the last 3 months (the current one included); the movements listed (0.05% or more, always 0–30); 'main' or 'all'
  const prepare = () => { AV = average(winPts()); SHOW = N7.map(a => N7.filter(c => c === 0 || AV.rate[a][c] >= 0.0005)); };
  const Y27 = [...Array(12)].map((_, i) => `2027-${String(i + 1).padStart(2, '0')}`);
  const startPt = () => [...all].reverse().find(p => p.d <= '2026-12-31');   // 31 December 2026, or the current date while December is open
  const sale = ym => FC.ov[`sale|${ym}`] === undefined ? PLAN.inst[+ym.slice(5) - 1] : FC.ov[`sale|${ym}`];
  const typed = (id, ym) => FC.ov[`${ym}|${id}`] !== undefined ? FC.ov[`${ym}|${id}`] : FC.ov[`y|${id}`];
  const eff = (id, ym, def) => { const v = typed(id, ym); return v === undefined ? def : v; };
  function ratesFor(ym) {                         // 'y' = the whole-year column, '2027-03' = a month
    // only the movements into the late buckets: what neither moves there nor is closed is the 0–30 bucket (see step)
    const m = N7.map(a => N7.map(c => c && SHOW[a].includes(c) ? eff(`m.${B}.${a}.${c}`, ym, AV.rate[a][c] * 100) / 100 : 0));
    return { m, up: AV.up, closed: CLOSED };
  }
  function step(start, R, sales) {                // one month: balances by bucket -> next month-end
    const mv = N7.map(a => N7.map(c => start[a] * R.m[a][c])), out = sum(start) * R.closed, total = sum(start) + sales - out;
    const end = N7.map(c => sum(N7.map(a => mv[a][c])));
    end[0] = total - sum(end.slice(1));
    const pure = sum(N7.map(c => end[c] * rate(BANDS[c])));
    return { start, mv, sales, out, end, total, pure, rules: R.up.map(u => pure * u), req: pure * (1 + sum(R.up)) };
  }
  function forecast() {
    const o = startPt();
    let s = N7.map(c => bal(o, BANDS[c])), prev = reqRes(o);
    return { o, r: Y27.map(ym => { const x = step(s, ratesFor(ym), sale(ym)); x.ym = ym; x.charge = x.req - prev; prev = x.req; s = x.end; return x; }) };
  }
  const mName = ym => t('mon')[+ym.slice(5, 7) - 1];
  const toName = (a, c) => `→ ${bn(c)}${c === a ? t('stay') : c === 0 ? t('cured') : c < a ? t('back') : ''}`;
  const nextName = a => `${bn(a)} → ${bn(a + 1)}`;
  function table3(view) {
    const pts = flowPts(), W = pts.map(monthly), cols = [...W, AV], inWin = new Set(winPts().map(p => p.d));
    const rows = [], add = (label, cells, cls = '') => rows.push({ label, cls, cells, sl: cells.some(c => c.s !== undefined) ? t('slMv') : '' });
    const share = (w, a, v) => w.start[a] ? v / w.start[a] : 0;
    const live = pts.find(p => p.live), heads = [...pts.map(p => ({ label: p.live ? `${dLabel(p)}<br>${t('fact')}` : monOf(p), cls: inWin.has(p.d) ? 'win' : '' })), { label: t('avg'), cls: 'ytd' }];
    if (view === 'main') {
      NEXT.forEach(a => add(nextName(a), cols.map(w => amt(w.mv[a][a + 1], share(w, a, w.mv[a][a + 1]), 'p'))));
      // the rows above added up, and their share of the buckets they left (180+ has no next bucket)
      const moved = w => sum(NEXT.map(a => w.mv[a][a + 1])), from = w => sum(NEXT.map(a => w.start[a]));
      rows.push({ label: t('mvTot'), fx: t('mvTotX'), cls: 'tot', sl: t('slMv'), cells: cols.map(w => amt(moved(w), from(w) ? moved(w) / from(w) : 0, 'p')) });
    } else N7.forEach(a => {
      rows.push({ grp: t('from')(bn(a)) });
      add(t('atStart'), cols.map(w => amt(w.start[a])), 'key');
      const main = N7.filter(c => SHOW[a].includes(c) || W.some(w => share(w, a, w.mv[a][c]) >= 0.005));
      main.forEach(c => add(toName(a, c), cols.map(w => amt(w.mv[a][c], share(w, a, w.mv[a][c]), 'p'))));
      const rest = w => sum(N7.filter(c => !main.includes(c)).map(c => w.mv[a][c]));
      if (cols.some(w => Math.abs(rest(w)) >= 1)) add(t('other'), cols.map(w => amt(rest(w), share(w, a, rest(w)), 'p')));
      add(t('paid'), cols.map(w => amt(w.paid[a], share(w, a, w.paid[a]), 'p')));
    });
    return { id: 'pvT3', title: t('t3'), intro: t(view === 'main' ? 'i3m' : 'i3a') + (live ? t('i3live')(dLabel(live)) : ''), heads, rows, tabs: true };
  }
  function table4(view) {
    const cols = ['y', ...Y27], R = cols.map(ratesFor), rows = [];
    const input = (id, ym, v) => ({ v, k: `${ym}|${id}`, f: 'p', on: typed(id, ym) !== undefined });
    const heads = [{ label: t('year'), cls: 'ytd' }, ...Y27.map(ym => ({ label: mName(ym) }))];
    rows.push({ grp: t('gSale') }, { label: t('sale'), cells: [amt(sum(Y27.map(sale))), ...Y27.map(ym => ({ v: sale(ym), k: `sale|${ym}`, on: FC.ov[`sale|${ym}`] !== undefined }))] });
    if (view === 'main') {
      rows.push({ grp: t('gMv') });
      NEXT.forEach(a => rows.push({ label: nextName(a), cells: cols.map((ym, i) => input(`m.${B}.${a}.${a + 1}`, ym, R[i].m[a][a + 1])) }));
    } else N7.forEach(a => {
      rows.push({ grp: `${t('from')(bn(a))}, %` });
      SHOW[a].filter(c => c).forEach(c => rows.push({ label: toName(a, c), cells: cols.map((ym, i) => input(`m.${B}.${a}.${c}`, ym, R[i].m[a][c])) }));
    });
    return { id: 'pvT4', title: t('t4'), intro: t(view === 'main' ? 'i4m' : 'i4a'), heads, rows, tabs: true, reset: Object.keys(FC.ov).length > 0 };
  }
  const fcHeads = o => [{ label: `${dLabel(o)}<br>${t('fact')}`, cls: 'live' }, ...Y27.map(ym => ({ label: mName(ym) })), { label: t('sum')('2027'), cls: 'ytd' }];
  function table5(view, F) {                      // the shape of table 1; one forecast for both views, only the breakdown differs
    const { o, r } = F, fw = o.flow ? monthly(o) : null, rows = [];
    const add = (code, label, fx, fact, f, total, x = {}) => rows.push({ code, label, fx, ...x, cells: [fact, ...r.map(f), total === null ? none : total] });
    const was = tot(prevOf(o)), end = r[11].total, RY = ratesFor('y'), share = (v, s0) => s0 ? v / s0 : 0, lateOf = x => x.total - x.end[0];
    rows.push({ grp: t('gMove') });
    add('5.1', t('start'), t('startX'), amt(was), x => amt(sum(x.start)), amt(sum(r[0].start)));
    add('5.2', t('nw'), t('nwF'), amt(sold(o)), x => amt(x.sales), amt(sum(r.map(x => x.sales))));
    add('5.3', t('out'), t('outF')(pf(CLOSED)), amt(was + sold(o) - tot(o), (was + sold(o) - tot(o)) / was, 'p'), x => amt(x.out, x.out / sum(x.start), 'p'), amt(sum(r.map(x => x.out))), { sl: t('slPar') });
    add('5.4', t('end'), '= 5.1 + 5.2 − 5.3', amt(tot(o)), x => amt(x.total), amt(end), { cls: 'tot' });
    rows.push({ grp: t('gBandF'), last: t('shEnd') });      // in these rows the last column is the share of December's portfolio
    N7.forEach(c => {
      const moved = a => r.some(x => x.mv[a][c] >= 0.5) || (fw && fw.mv[a][c] >= 0.5);
      const main = a => a === c - 1 || (a === c && a === 6), src = c ? N7.filter(a => SHOW[a].includes(c) && moved(a)) : [];
      // how the line is calculated, with the whole-year rates of table 4 (a month edited by hand uses its own)
      const from = src.filter(a => view === 'all' || main(a)).filter(a => RY.m[a][c] >= 0.0005).map(a => `${bn(a)} × ${(RY.m[a][c] * 100).toFixed(RY.m[a][c] < 0.01 ? 2 : 1)}%`);
      const fx = c === 0 ? '= 5.4 − (5.6 + … + 5.11)' : `${view === 'main' && src.some(a => !main(a)) ? '≈' : '='} ${from.length ? `${t('fxPrev')} ${from.join(' + ')}` : '0'}`;
      const one = view === 'main' && c > 0;                             // the part of the previous bucket that moved in goes under the figure
      add('5.' + (c + 5), daysN(BANDS[c]), fx, one && fw ? amt(bal(o, BANDS[c]), share(fw.mv[c - 1][c], fw.start[c - 1]), 'p') : amt(bal(o, BANDS[c])), x => one ? amt(x.end[c], share(x.mv[c - 1][c], x.start[c - 1]), 'p') : amt(x.end[c]), pc(r[11].end[c] / end), { cls: view === 'all' ? 'key' : '', sl: t('slMv') });
      if (view !== 'all') return;
      src.forEach(a => add('', t(a < c ? 'cFrom' : a === c ? 'cStay' : 'cBack')(bn(a)), '', fw ? amt(fw.mv[a][c], share(fw.mv[a][c], fw.start[a]), 'p') : none, x => amt(x.mv[a][c], share(x.mv[a][c], x.start[a]), 'p'), null, { cls: 'cmp', sl: t('slMv') }));
    });
    add('5.12', t('par'), t('parX')('5.6', '5.11'), amt(late(o), late(o) / tot(o), 'p'), x => amt(lateOf(x), lateOf(x) / x.total, 'p'), pc(lateOf(r[11]) / end), { cls: 'key', sl: t('slPar') });
    return { id: 'pvT5', title: t('t5'), intro: t('i5')(dLabel(o), !!o.live) + t(view === 'all' ? 'i5a' : 'i5m'), heads: fcHeads(o), rows, tabs: true };
  }
  function table6(F) {                            // the shape of table 2
    const { o, r } = F, rows = [], pure = C(o).reserve.pure[B], req = reqRes(o), end = r[11], chg = sum(r.map(x => x.charge));
    const add = (code, label, fx, fact, f, total, x = {}) => rows.push({ code, label, fx, ...x, cells: [fact, ...r.map(f), total === null ? none : total] });
    rows.push({ grp: t('gRes') });
    N7.forEach(c => { const q = rate(BANDS[c]); add('6.' + (c + 1), daysN(BANDS[c]), `= 5.${c + 5} × ${Math.round(q * 100)}%`, amt(bal(o, BANDS[c]) * q), x => amt(x.end[c] * q), null); });
    add('6.8', t('pure'), '= 6.1 + … + 6.7', amt(pure), x => amt(x.pure), null, { cls: 'key' });
    rows.push({ grp: t('gAdd') });
    ['cure', 'restr', 'borr'].forEach((k, i) => add('6.' + (9 + i), t(k), t('addX')((AV.up[i] * 100).toFixed(1), t(k + 'X')), amt(rulesOf(o)[i]), x => amt(x.rules[i]), null));
    add('6.12', t('req'), t('reqX')('6.8', '6.11'), amt(req, req / tot(o), 'p'), x => amt(x.req, x.req / x.total, 'p'), amt(end.req, end.req / end.total, 'p'), { cls: 'tot', sl: t('slCov') });
    rows.push({ grp: t('gCh') });
    const wo = o.wo[1 + B];                       // only the actual column can have a write-off; the forecast assumes none
    if (wo >= 1) add('6.13', t('wo'), t('woX'), amt(wo), () => amt(0), amt(0));
    add(wo >= 1 ? '6.14' : '6.13', t('ch'), t('chX')(wo >= 1 ? '6.13' : ''), amt(chargeOf(o), sold(o) ? chargeOf(o) / sold(o) : 0, 'p'), x => amt(x.charge, x.sales ? x.charge / x.sales : 0, 'p'), amt(chg, sum(r.map(x => x.sales)) ? chg / sum(r.map(x => x.sales)) : 0, 'p'), { cls: 'tot', sl: t('slCh') });
    return { id: 'pvT6', title: t('t6'), intro: t('i6'), heads: fcHeads(o), rows };
  }
  function backtest() {
    const last = closedAll.length - 1, s = last - 6;
    if (s < 3 || !closedAll[s - 2].flow) return '';
    const W = closedAll.slice(s - 2, s + 1), A = average(W), R = { m: A.rate, up: A.up, closed: closedAvg(W) };
    let x = { end: N7.map(c => bal(closedAll[s], BANDS[c])) };
    for (const p of closedAll.slice(s + 1)) x = step(x.end, R, sold(p));
    const a = reqRes(closedAll[last]);
    return t('bt')(dLabel(closedAll[s]), dLabel(closedAll[last]), kf(x.req), kf(a), `${x.req >= a ? '+' : '−'}${Math.abs((x.req / a - 1) * 100).toFixed(1)}%`);
  }

  // ---- drawing
  const second = c => c.s === undefined ? '' : `<span class="p">${c.sf === 'p' ? pf(c.s) : c.sf === 'n' ? `${kf(c.s)} ${t('loans')}` : kf(c.s)}</span>`;
  function cellHtml(c, headCls) {
    const cls = [headCls, c.bad ? 'bad' : '', c.k ? 'ed' : ''].filter(Boolean).join(' ');
    const body = c.k ? `<input type="text" inputmode="decimal" autocomplete="off" data-fck="${c.k}" value="${c.f === 'p' ? pf(c.v) : kf(c.v)}" class="${c.on ? 'edited' : ''}">` : c.v === null ? '' : (c.f === 'p' ? pf(c.v) : kf(c.v)) + second(c);
    return `<td${cls ? ` class="${cls}"` : ''}>${body}</td>`;
  }
  const tabsHtml = () => `<span class="pv-seg pv-view">${[['main', 'vMain'], ['all', 'vAll']].map(([v, k]) => `<button type="button" data-v="${v}" aria-pressed="${VIEW === v}">${t(k)}</button>`).join('')}</span>`;
  const tableHtml = X => `<div class="pv-th" id="${X.id}">${headHtml(X.title)}${X.tabs ? `<div class="pv-tools">${X.reset ? `<button type="button" class="pv-xbtn" id="pvFcReset">${t('reset')}</button>` : ''}${tabsHtml()}</div>` : ''}</div><p class="pv-ti">${X.intro}</p>` +
    `<div class="pv-scroll"><table class="st"><colgroup><col class="c0">${X.heads.map(() => '<col>').join('')}</colgroup><tbody><tr class="head"><td>${t('unit')}</td>${X.heads.map(h => `<td class="${h.cls || ''}">${h.label}</td>`).join('')}</tr>` +
    X.rows.map(r => r.grp ? `<tr class="grp"><td colspan="${X.heads.length + (r.last ? 0 : 1)}">${r.grp}</td>${r.last ? `<td class="gl">${r.last}</td>` : ''}</tr>` : `<tr class="${r.cls || ''}"><td>${r.code ? `<span class="code">${r.code}</span>` : ''}${r.label}${r.fx ? `<span class="fx">${r.fx}</span>` : ''}</td>${r.cells.map((c, i) => cellHtml(c, X.heads[i].cls || '')).join('')}</tr>`).join('') + '</tbody></table></div>';
  const headHtml = title => `<p class="pv-tt"><span class="pv-tn">${title}</span> <a href="#" class="tab-top" data-tgo="tabToc-provnbg">${t('top')}</a></p>`;
  const partHtml = ([a, b]) => `<div class="pv-part"><span>${a}</span><small>${b}</small></div>`;
  const canFc = () => winPts().length >= 3;
  function chainPaint(F) {                        // the five steps with their 2026 and 2027 figures: the answer first
    const P = yearPts('2026'), o = P[P.length - 1], e = F && F.r[11], day = o.live ? dLabel(o) : '';
    const v = (x, s) => kf(x) + (s === undefined ? '' : `<small>${pf(s)}</small>`), y = f => sum(F.r.map(f));
    const now = [v(sum(P.map(sold))), v(tot(o)), v(late(o), late(o) / tot(o)), v(reqRes(o)), v(sum(P.map(chargeOf)))];
    const nxt = F ? [v(y(x => x.sales)), v(e.total), v(e.total - e.end[0], (e.total - e.end[0]) / e.total), v(e.req), v(y(x => x.charge))] : null;
    const whole = [0, 4], en = L === 'en';        // sums of the year; the others are balances on a day
    const l26 = i => whole.includes(i) ? (day ? (en ? `2026, to ${day}` : `2026, ${day}-მდე`) : '2026') : `${day || (en ? '31 Dec' : '31 დეკ')} 2026`, l27 = i => whole.includes(i) ? (en ? '2027 forecast' : '2027 პროგნოზი') : (en ? 'Dec 2027 forecast' : 'დეკ 2027 პროგნოზი');
    $('pvChain').innerHTML = t('steps').map(([h, txt], i) => `<div class="pv-step"><h4>${h}</h4><p>${txt}</p><dl><dt>${l26(i)}</dt><dd>${now[i]}</dd>${nxt ? `<dt>${l27(i)}</dt><dd>${nxt[i]}</dd>` : ''}</dl></div>`).join('');
  }
  function fcPaint() {                            // everything that depends on the forecast's assumptions
    if (!canFc()) { chainPaint(null); return; }
    prepare();
    const F = forecast();
    chainPaint(F);
    $('pvFc').innerHTML = partHtml(t('p2')) + tableHtml(table3(VIEW)) + tableHtml(table4(VIEW)) + tableHtml(table5(VIEW, F)) + tableHtml(table6(F)) + `<p class="pv-legend">${backtest()}</p>`;
  }
  function methodHtml() {
    const row = (cells, cls = '') => `<tr class="${cls}">${cells.map(c => `<td>${c}</td>`).join('')}</tr>`;
    return `<div class="pv-scroll"><table class="st"><colgroup><col class="c0">${BANDS.map(() => '<col>').join('')}</colgroup><tbody>${row([t('metRate'), ...BANDS.map(daysN)], 'head')}${[['blank', 'cBlank'], ['unsec', 'cUnsec'], ['secured', 'cSecured']].map(([k, n]) => row([t(n), ...BANDS.map(b => Math.round(D.rates[k][b] * 100) + '%')], k === 'blank' ? 'key' : '')).join('')}</tbody></table></div>` + t('method');
  }
  // the contents are read from the headings on the page, so a new or renamed table can never be missing there
  function tocPaint() {
    const parts = [];
    $('page-provnbg').querySelectorAll('.pv-part, .pv-th').forEach(e => {
      if (e.classList.contains('pv-part')) parts.push([e.querySelector('span').textContent, []]);
      else parts[parts.length - 1][1].push([e.id, e.querySelector('.pv-tn').textContent]);
    });
    $('tabToc-provnbg').innerHTML = `<div class="tab-toc-head">${t('tocH')}</div><div class="tab-toc-grid">${parts.map(([h, items]) => `<div class="tab-toc-card"><div class="tab-toc-title">${h}</div><div class="tab-toc-links">${items.map(([id, x]) => `<a href="#" data-tgo="${id}">${x}</a>`).join('')}</div></div>`).join('')}</div>`;
  }
  function paint() {
    const pg = $('page-provnbg'), P = yearPts(YEAR);
    pg.querySelectorAll('[data-pvi]').forEach(e => { e.textContent = t(e.dataset.pvi); });
    pg.querySelectorAll('[data-pvlang]').forEach(b => b.setAttribute('aria-pressed', b.dataset.pvlang === L ? 'true' : 'false'));
    pg.querySelectorAll('#pvColSeg button').forEach(b => b.setAttribute('aria-pressed', b.dataset.c === COL ? 'true' : 'false'));
    $('pvYearBox').hidden = YEARS.length < 2;
    $('pvYearSeg').innerHTML = YEARS.map(y => `<button type="button" data-y="${y}" aria-pressed="${y === YEAR}">${y}</button>`).join('');
    $('pvSub').innerHTML = t('sub')(D.generatedAt);
    $('pvKey').innerHTML = t('key')(liveDay()).map(([c, x]) => `<span><i style="background:${c}"></i>${x}</span>`).join('');
    $('pvTables').innerHTML = partHtml(t('p1')(YEAR)) + tableHtml(tablePortfolio(P)) + tableHtml(tableReserve(P));
    const pen = tablePenalty(P);
    $('pvMore').innerHTML = partHtml(t('p3')) + tableHtml(tableCats(P)) + (pen ? tableHtml(pen) : '') +
      `<div class="pv-th" id="pvT9">${headHtml(t('sMet'))}</div><div class="pv-method">${methodHtml()}</div>`;
    fcPaint();
    tocPaint();
  }
  const pg = $('page-provnbg'), box = $('pvFc');
  pg.querySelectorAll('[data-pvlang]').forEach(b => b.addEventListener('click', () => { L = b.dataset.pvlang; try { localStorage.setItem('voltaLang', L); } catch (e) {} paint(); }));
  pg.querySelectorAll('#pvColSeg button').forEach(b => b.addEventListener('click', () => { COL = b.dataset.c; paint(); }));
  $('pvYearSeg').addEventListener('click', e => { const b = e.target.closest('[data-y]'); if (b) { YEAR = b.dataset.y; paint(); } });
  box.addEventListener('change', e => {
    const el = e.target.closest('input[data-fck]'); if (!el) return;
    const key = el.dataset.fck, [ym, id] = key.split('|'), raw = el.value.replace(/[\s,%₾]/g, ''), v = Number(raw), ok = raw !== '' && isFinite(v) && v >= 0 && (ym === 'sale' || v <= 100);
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
      window.scrollBy({ top: at()[i].getBoundingClientRect().top - top, behavior: 'instant' });
      return;
    }
    if (e.target.closest('#pvFcReset')) { FC.ov = {}; saveFc(); fcPaint(); }
  });

  // ---- Excel: the same tables, in full GEL, styled like the page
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
      c.alignment = { horizontal: i > 1 ? 'right' : 'left', vertical: 'middle', wrapText: i === 1 }; }
  }
  const plain = h => h.replace(/<br>/g, ' ').replace(/<[^>]+>/g, '');
  function sheet(wb, name, tables) {
    const ws = wb.addWorksheet(name), n = Math.max(...tables.map(X => X.heads.length)) + 1;
    ws.addRow([`${t('colL')}: ${t('colName')[COL]} · ${t('unit')}`]);
    const line = (label, cells, get, fmt, cls) => { const x = ws.addRow([label, ...cells.map(c => { const v = get(c); return v === null || v === undefined ? null : Math.round(v * 10000) / 10000; })]); styleRow(x, cls, n); cells.forEach((c, i) => { x.getCell(i + 2).numFmt = fmt(c); }); };
    const numF = p => p ? '0.0%' : '#,##0;(#,##0);-';
    for (const X of tables) {
      ws.addRow([]);
      const tr = ws.addRow([plain(X.title)]); styleRow(tr, 'title', n); ws.mergeCells(tr.number, 1, tr.number, n);
      const ir = ws.addRow([plain(X.intro)]); ws.mergeCells(ir.number, 1, ir.number, n); ir.getCell(1).alignment = { wrapText: true, vertical: 'top' }; ir.height = 46;
      styleRow(ws.addRow([t('unit'), ...X.heads.map(h => plain(h.label))]), 'head', n);
      for (const r of X.rows) {
        if (r.grp) { const g = ws.addRow([r.grp]), m = X.heads.length + 1; styleRow(g, 'grp', n); ws.mergeCells(g.number, 1, g.number, r.last ? m - 1 : n); if (r.last) { const c = g.getCell(m); c.value = r.last; c.alignment = { horizontal: 'right', vertical: 'middle', wrapText: true }; g.height = 28; } continue; }
        line(`${r.code ? r.code + ' ' : r.cls === 'cmp' ? '      ' : ''}${r.label}${r.fx && r.fx !== r.sl ? '\n' + r.fx : ''}`, r.cells, c => c.v, c => numF(c.f === 'p'), r.cls || '');
        if (r.cells.some(c => c.s !== undefined)) line(`      ${r.sl || ''}`, r.cells, c => c.s, c => numF(c.sf === 'p'), 'pc');
      }
    }
    ws.getColumn(1).width = 56; for (let i = 2; i <= n; i++) ws.getColumn(i).width = 14;
    ws.views = [{ state: 'frozen', xSplit: 1 }];
  }
  $('pvXls').addEventListener('click', async e => {
    const btn = e.currentTarget, en = L === 'en'; btn.disabled = true;
    try {
      const X = await loadXL(), wb = new X.Workbook(), P = yearPts(YEAR);
      sheet(wb, en ? `Actual ${YEAR}` : `ფაქტი ${YEAR}`, [tablePortfolio(P), tableReserve(P)]);
      if (canFc()) {
        prepare();
        const F = forecast();
        sheet(wb, en ? 'Forecast 2027' : 'პროგნოზი 2027', [table5('main', F), table6(F)]);
        sheet(wb, en ? 'Assumptions 2027' : 'დაშვებები 2027', [table4('main'), table3('main')]);
        sheet(wb, en ? 'Detailed breakdown' : 'დეტალური ჩაშლა', [table3('all'), table4('all'), table5('all', F)]);
      }
      sheet(wb, en ? 'More' : 'დამატებითი', [tableCats(P), tablePenalty(P)].filter(Boolean));
      const d = new Date(), today = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
      save(new Blob([await wb.xlsx.writeBuffer()], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `Provision Statement NBG - ${today}.xlsx`);
    } catch (err) { console.error(err); } finally { btn.disabled = false; }
  });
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
