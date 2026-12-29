/* Finance > Sales/COGS Reconciliation: CRM sales and cost of goods (the Sales Monthly lines) against the Oris accounting copy and RS.ge (the revenue service).
   Three views (F.task): 'all' = everything; 'exc' = the 2026 exceptions (sales without COGS, COGS without a sale); 'cogs' = the COGS reconciliation alone.
   Blocks: main result, why it does not match, by month, application list ('exc': exceptions, by month, list). Every application has ONE reason per comparison (reasonOf),
   and the same reason names are used in all blocks. CRM amounts are net of returns: a sale returned in CRM counts as zero, so it
   matches a system that has no such sale or has reversed it; if the other system still has it, it is to be checked ('retOpen').
   Everything booked for a sale counts in the month of the sale, whenever it was booked, so a late booking is a match and not a difference. */
(function () {
  const D = COGSREC_JSON, page = document.getElementById('page-cogsrec');
  if (!page) return;
  const VAT = 1.18, PAGE = 100, TOP = 15, RECENT = 10;       // RECENT: 90% of sales are in Oris within 9 days
  const S_NO_ORIS = 3, S_ORIS_NOCOST = 2, S_REVERSED = 4, S_PENDING = 5, R_ADJ = 6;
  const $ = id => document.getElementById(id);
  const LAST = D.periods.length - 1;
  const F = { task: 'all', pay: 'all', vat: 'inc', tol: 0, from: 0, to: LAST, cat: -1, side: 'any', reason: 'all', listMonth: -1, q: '', view: 'tree', sort: 'big', pageNo: 0, open: new Set(), months: new Set(), allCats: false, src: '', back: 'tree' };
  // reasons in display order; the two groups under which they are shown
  const CHECK = ['noX', 'only', 'saleDiff', 'cogsDiff', 'noCogs', 'crmMissing', 'retOpen', 'reversed', 'adj'], REASONS = [...CHECK, 'pending', 'match'], agrees = k => k === 'match';
  // exceptions, per system: a1 sale with no COGS in the same system, a2 CRM sale the other system does not have (so no COGS there),
  // b1 COGS with no sale in the same system, b2 COGS of a sale that CRM does not have. Filter keys: 'x' (all), 'xa', 'xa1' ...
  const EXC = { a: ['a1', 'a2'], b: ['b1', 'b2'] }, ALL3 = ['c', 'o', 'r'], isX = k => k[0] === 'x';
  const base = () => F.task === 'exc' ? 'x' : 'all', KINDS = () => F.task === 'cogs' ? ['cogs'] : ['sale', 'cogs'];
  const lang = () => (window.__voltaLang || localStorage.getItem('voltaLang') || 'ka') === 'en' ? 'en' : 'ka';
  const L = () => T[lang()];
  const T = {
    ka: {
      title: 'გაყიდვებისა და თვითღირებულების შეჯერება',
      note: 'ეს ტაბი აჩვენებს, ემთხვევა თუ არა ჩვენი გაყიდვები და მათი თვითღირებულება სამ სისტემაში. თუ არ ემთხვევა, აქვე ჩანს რამდენით, რატომ და რომელ განაცხადებში.',
      sys: d => [['CRM', 'რა გავყიდეთ: ჩვენი გაყიდვების სისტემა.', `მონაცემები ${d.gen}`], ['Oris', 'რა გაატარა ბუღალტერიამ.', `ბოლო ასლი ${d.asof}`], ['RS.ge', 'რაზე გამოიწერა ზედნადები შემოსავლების სამსახურში.', `მონაცემები ${d.rs}`]],
      pay: 'გადახდა', payO: [['all', 'ყველა'], ['inst', 'განვადება'], ['single', 'ერთჯერადი']],
      vat: 'თანხები', vatO: [['inc', 'დღგ-ით'], ['exc', 'დღგ-ს გარეშე']],
      tol: 'დასაშვები სხვაობა', period: 'პერიოდი', from: 'თვიდან', to: 'თვემდე', whole: 'მთელი წელი', month: 'თვე', cat: 'კატეგორია', all: 'ყველა', total: 'სულ',
      sale: 'გაყიდვა', cogs: 'თვითღირებულება (COGS)', saleL: 'გაყიდვა, ₾', cogsL: 'თვითღირებულება (COGS), ₾', gap: 'სხვაობა',
      mainRows: { sale: 'გაყიდვა, ₾', cogs: 'თვითღირებულება (COGS), ₾', apps: 'განაცხადი, რომელიც სრულად ემთხვევა' }, of: 'სულ',
      mainLead: 'ფრჩხილებში წერია, რამდენი პროცენტია სხვაობა. პირველ ორ სხვაობაში პროცენტი CRM-ის თანხიდან ითვლება, ბოლოში (Oris − RS.ge) კი RS.ge-ის თანხიდან.',
      netLead: (g, b, n) => `CRM-ის თანხას დაბრუნებული გაყიდვები უკვე აკლია: გაიყიდა ${g} ₾, აქედან დაბრუნდა ${b} ₾ (${n} განაცხადი).`, h1: 'მთავარი შედეგი', h2: 'რატომ არ ემთხვევა', h3: 'თვეების მიხედვით', h4: 'განაცხადების სია',
      whyLead: (o, r) => `გაყიდვებში სხვაობა CRM-თან Oris-ში ${o} ₾-ია, RS.ge-ზე ${r} ₾. ცხრილში ჩანს, რისგან შედგება ეს სხვაობები. მიზეზზე ან რაოდენობაზე დაჭერით შესაბამისი განაცხადები გაიხსნება.`,
      why: { r: 'მიზეზი', txt: 'რას ნიშნავს', n: 'რაოდენობა', sale: 'გაყიდვის სხვაობა, ₾', cogs: 'თვითღირებულების სხვაობა, ₾' },
      gCheck: 'გადასამოწმებელია', gAll: 'სულ სხვაობა', gTxt: { check: 'ამ ჩანაწერებს ხელით გადამოწმება სჭირდება.', all: '' },
      monthsLead: 'სხვაობის სტრიქონზე დაჭერით გაიშლება მიზეზები თვეების მიხედვით. „+“ ნიშნავს, რომ CRM-ზე მეტია, „−“ — ნაკლები.',
      listLead: 'აქ ნახავთ კონკრეტულ განაცხადებს: CRM, Oris და RS.ge გვერდიგვერდ. აირჩიეთ მიზეზი ან მოძებნეთ ნომრით.',
      reasonL: 'მიზეზი', rAll: 'ყველაფერი', rCheck: 'ყველა გადასამოწმებელი', rNoCogs: 'გაყიდვა CRM-ში თვითღირებულების გარეშე', rOther: 'სხვა ჭრილი',
      viewL: 'დაჯგუფება', views: [['tree', 'კატეგორია და მოდელი'], ['flat', 'განაცხადები']], searchL: 'ძებნა', search: 'განაცხადი, მოდელი, დოკუმენტი', excel: '⬇ Excel',
      h: { name: 'კატეგორია / მოდელი / განაცხადი', app: 'განაცხადი', date: 'თარიღი', model: 'მოდელი', cat: 'კატეგორია', n: 'რაოდენობა', exc: 'გადასამოწმებელი', status: 'მიზეზი', doc: 'Oris / ზედნადების №', note: 'შენიშვნა' },
      moreCats: n => `ყველა კატეგორიის ჩვენება (${n})`, lessCats: 'მხოლოდ პირველი 15', opened: 'გახსნილია', fold: 'ჩაკეცვა', openCats: 'კატეგორიები და მოდელები',
      onlyCat: 'CRM-ს არ დაემთხვა', noRec: 'ჩანაწერი არ არის', alsoIn: 'გატარების თვე',
      // reason: [name in the reasons table, short name after "Oris:" / "RS.ge:" in the list, what it means]
      rs: {
        match: ['ემთხვევა', 'ემთხვევა', c => (c.tol ? 'გაყიდვაც და თვითღირებულებაც ემთხვევა, სხვაობა 1%-ს არ აღემატება.' : 'გაყიდვაც და თვითღირებულებაც CRM-ის ტოლია.') + ' აქვეა სხვა თვეში გატარებული და ყველგან დაბრუნებული გაყიდვებიც.'],
        noX: ['CRM-შია, Oris-ს / RS.ge-ს არ დაემთხვა', 'არ დაემთხვა', () => 'CRM-ში გაყიდვა წერია, მეორე სისტემაში კი იმავე მყიდველზე, თანხითა და თარიღით ვერ მოიძებნა. შეიძლება გატარებული არ არის, ან სხვა თანხითაა.'],
        only: ['Oris-შია / RS.ge-ზეა, CRM-ს არ დაემთხვა', 'CRM-ს არ დაემთხვა', () => 'გაყიდვა გატარებულია ან ზედნადებია გამოწერილი, CRM-ში კი შესაბამისი ვერ მოიძებნა. ხშირად მყიდველი CRM-შიც არის, თანხა ან თარიღი კი სხვა.'],
        saleDiff: ['გაყიდვის თანხა განსხვავდება', 'გაყიდვის თანხა განსხვავდება', c => `გაყიდვა ორივეგანაა, მაგრამ თანხა სხვაა. ნაწილი მიახლოებითი კავშირია და შეიძლება სხვა გაყიდვას ეხებოდეს (Oris: ${c.weak.o}, RS.ge: ${c.weak.r}).`],
        cogsDiff: ['თვითღირებულება განსხვავდება', 'თვითღირებულება განსხვავდება', c => `გაყიდვის თანხა ემთხვევა, თვითღირებულება კი არა. აქედან 5 ₾-ზე ნაკლები სხვაობაა Oris-ში ${c.small.o}, RS.ge-ზე ${c.small.r} შემთხვევაში.`],
        noCogs: ['Oris-ში / RS.ge-ზე თვითღირებულება არ არის', 'თვითღირებულება არ არის', () => 'Oris-ში გაყიდვა თვითღირებულების გარეშეა გატარებული. RS.ge-ზე საქონლის შესყიდვის ფასი ვერ მოიძებნა.'],
        crmMissing: ['CRM-ში თვითღირებულება არ არის', 'CRM-ში თვითღირებულება არ არის', () => 'CRM-ში ველი ცარიელია ან აშკარად არასწორი თანხა წერია (მაგალითად, 1 ₾).'],
        retOpen: ['CRM-ში დაბრუნებულია, Oris-ში / RS.ge-ზე არა', 'ბოლომდე დაბრუნებული არ არის, CRM-ში კი არის', () => 'CRM-ში გაყიდვა დაბრუნდა ან გაუქმდა, მეორე სისტემაში კი გაყიდვა ან მისი თვითღირებულება ზუსტად არ განულებულა.'],
        reversed: ['Oris-ში / RS.ge-ზე დაბრუნებულია, CRM-ში არა', 'დაბრუნებულია, CRM-ში არა', () => 'დაბრუნება გაფორმებულია, CRM-ში კი გაყიდვა კვლავ ძალაშია ან მხოლოდ ნაწილია დაბრუნებული.'],
        adj: ['დაბრუნება ან კორექტირება გაყიდვის გარეშე', 'დაბრუნება ან კორექტირება', () => 'ცალკე ჩანაწერი, რომელსაც კონკრეტული გაყიდვა ვერ მოეძებნა.'],
        pending: ['ახალი გაყიდვა, ჯერ არ ჩანს', 'ახალია, ჯერ არ ჩანს', () => `ბოლო ${RECENT} დღის გაყიდვა. Oris-ში გატარებას ჩვეულებრივ 9 დღემდე სჭირდება, ზედნადები კი შეიძლება ჯერ გამოწერილი არ არის. შესწორება არ სჭირდება.`]
      },
      only: ['CRM-ში შეკვეთა სხვა სტატუსითაა', 'მყიდველი CRM-შია, თანხა ან თარიღი სხვაა', 'მყიდველი იურიდიული პირია', 'მყიდველის გაყიდვა CRM-ში არ არის', 'გაყიდვის გატარების გარეშე', 'მყიდველი მითითებული არ არის', ''],
      weak: 'მიახლოებითი კავშირი', noVat: 'მომწოდებელი დღგ-ს გარეშე', sold: v => `CRM-ში გაიყიდა ${v} ₾-ად და დაბრუნდა`, tNoCogs: 'CRM-ში თვითღირებულება არ არის', tNoRs: 'RS.ge-ში თვითღირებულება ვერ მოიძებნა: სხვაობა CRM-ის მთელი თვითღირებულებაა', tNoRsU: 'RS.ge-ში თვითღირებულება ვერ მოიძებნა, ამიტომ სხვაობა უცნობია',
      rows: 'ჩანაწერი', prev: '← წინა', next: 'შემდეგი →', none: 'ამ ფილტრით ჩანაწერი არ არის.',
      howT: 'როგორ არის დათვლილი',
      how: (ledger, x) => ['CRM-ის ციფრები იგივეა, რაც ტაბში „გაყიდვები თვეების მიხედვით“ დაბრუნებების გარეშე. თვე ყველგან გაყიდვის თვეა: თუ გაყიდვა მოგვიანებით გატარდა ან ზედნადები სხვა თვეში გამოიწერა, თანხა მაინც გაყიდვის თვეს ეკუთვნის და ემთხვევა. თუ CRM-ში გაყიდვა არ არის, თვე დოკუმენტის თვეა.',
        'CRM-ში დაბრუნებული გაყიდვა ნულად ითვლება. თუ მეორე სისტემაშიც არ არის ან გაუქმებულია, ის ემთხვევა და არც ზედმეტობაში ჩანს, არც ნაკლებობაში. თუ იქ ისევ წერია, გადასამოწმებელია.',
        'თუ გაყიდვა გაუქმდა და იმავე მყიდველზე თავიდან გაფორმდა, დოკუმენტი ძალაში მყოფ გაყიდვას უკავშირდება და არა დაბრუნებულს.',
        'CRM-სა და Oris-ს საერთო ნომერი არ აქვთ, ამიტომ გაყიდვა მყიდველის პირადი ნომრით, თანხითა და თარიღით უკავშირდება (45 დღემდე სხვაობა დასაშვებია; თუ თანხა ზუსტად ემთხვევა, გატარება გაყიდვიდან 120 დღემდე შეიძლება დაგვიანდეს). ზედნადები Oris-ის დოკუმენტის ნომრით იძებნება, ან იმავე წესით. თუ დოკუმენტი გაუქმდა და თავიდან გამოიწერა, გაყიდვა ახალს უკავშირდება; თუ საქონლის ნაწილი გაიცვალა, დაბრუნებაც და ახალი დოკუმენტიც იმავე გაყიდვას ეკუთვნის.',
        '„არ დაემთხვა“ ნიშნავს, რომ წყვილი ვერ მოიძებნა. ერთი და იგივე გაყიდვა შეიძლება ორივე მხარეს ცალ-ცალკე ჩანდეს, თუ თანხა ან თარიღი ძალიან განსხვავდება.',
        '„მიახლოებითი კავშირი“: მყიდველი და თარიღი ემთხვევა, თანხა კი 1%-ზე მეტით განსხვავდება.',
        'RS.ge თვითღირებულებას არ ინახავს. ის აქ გამოთვლილია: ზედნადების საქონელი × მომწოდებლის ბოლო ფასი გაყიდვამდე (თუ მანამდე შესყიდვა არ არის, მომდევნო 45 დღის პირველი ფასი).',
        `Oris თვითღირებულებას დღგ-ს გარეშე ინახავს. „დღგ-ით“ რეჟიმში ის 1.18-ზე მრავლდება (დღგ-ს გარეშე მომწოდებლების გარდა). ${ledger ? '' : 'არჩეული ფილტრის დროს ჩანაწერები, რომლებიც CRM-ს არ დაემთხვა, არ ჩანს.'}`,
        'დასაშვები სხვაობა 0% ნიშნავს, რომ მხოლოდ თეთრების დამრგვალებაა დაშვებული.',
        'რამდენიმე ნივთიან განაცხადში Oris-ისა და RS.ge-ის თანხა მოდელებზე პროპორციულად ნაწილდება.',
        '2025 წლის დეკემბრის გაყიდვები, რომლებიც 2026 წელს გატარდა, 2025 წელს ეკუთვნის და აქ არ ითვლება. არც ის ჩანაწერები ჩანს, რომლებმაც ერთმანეთი სრულად გააბათილა.',
        ...(ledger ? [`${x.period}: ბუღალტერიამ Oris-ში ამ თვეებში ${x.booked} ₾ გაატარა (${x.what}), ამ ტაბზე კი Oris-ის თანხა ${x.shown} ₾-ია. განსხვავება ${x.diff} ₾ იმიტომაა, რომ ტაბი თანხას გაყიდვის თვეს მიაწერს და არა გატარების თვეს, 2025 წლის დეკემბრის გაყიდვებს კი საერთოდ არ ითვლის.`] : [])],
      toc: [['მთავარი შედეგი', 'CRM, Oris და RS.ge ერთ ცხრილში და სხვაობა თითოეულ წყვილს შორის.'], ['რატომ არ ემთხვევა', 'სხვაობა მიზეზებად დაშლილი.'], ['თვეების მიხედვით', 'იგივე ციფრები თვეების ჭრილში.'], ['განაცხადების სია', 'კონკრეტული განაცხადები და მოდელები.']],
      tasksL: 'რისი ნახვა გსურთ?', tasks: { all: ['სრული შეჯერება', 'გაყიდვაც და თვითღირებულებაც სამ სისტემაში.'], exc: ['გამონაკლისები', 'გაყიდვა თვითღირებულების გარეშე და თვითღირებულება გაყიდვის გარეშე.'], cogs: ['თვითღირებულების (COGS) შეჯერება', 'მხოლოდ თვითღირებულება: სად არ ემთხვევა, რამდენით და რატომ.'] },
      taskFig: { all: n => `სრულად ემთხვევა: Oris ${n.o}, RS.ge ${n.r}`, exc: n => `გაყიდვა თვითღირებულების გარეშე: ${n.a}<br>თვითღირებულება გაყიდვის გარეშე: ${n.b}`, cogs: n => `Oris − CRM: ${n.o} ₾<br>RS.ge − CRM: ${n.r} ₾` },
      noteT: { exc: 'აქ ჩანს 2026 წლის ჩანაწერები, სადაც წყვილის ერთი ნახევარი აკლია: გაყიდვა არის და მისი თვითღირებულება არ წერია, ან თვითღირებულება არის და გაყიდვა არ ჩანს.', cogs: 'აქ მხოლოდ თვითღირებულება დარდება: რა წერია CRM-ში, რა გაატარა ბუღალტერიამ Oris-ში და რა გამოდის RS.ge-ის შესყიდვის ფასებით.' },
      x: { h1: 'გამონაკლისები', h2: 'გამონაკლისები თვეების მიხედვით', h3: 'გამონაკლისების სია',
        lead: 'რაოდენობაზე დაჭერით შესაბამისი ჩანაწერები გაიხსნება. ერთი და იგივე გაყიდვა შეიძლება რამდენიმე სისტემაში იყოს გამონაკლისი.', cut: ' არჩეულია გადახდის ტიპი ან კატეგორია, ამიტომ ჩანაწერები, რომლებსაც CRM-ში გაყიდვა არ აქვთ, აქ არ ჩანს.',
        months: 'ზედა რიცხვი თანხაა, ქვედა კი ჩანაწერების რაოდენობა. უჯრაზე დაჭერით ამ თვის სია გაიხსნება.', list: 'კონკრეტული ჩანაწერები. აირჩიეთ გამონაკლისის ტიპი, სისტემა ან მოძებნეთ ნომრით.',
        zero: 'გაყიდვის ფასი 0-ია, თვითღირებულება წერია', left: 'გაყიდვა გაუქმდა, თვითღირებულება სრულად ან ნაწილობრივ დარჩა',
        typeL: 'გამონაკლისი', sysL: 'სისტემა', any: 'ყველა', all: 'ყველა გამონაკლისი', n: 'რაოდენობა', amtA: 'გაყიდვა, ₾', amtB: 'თვითღირებულება, ₾', what: 'გამონაკლისი',
        a: ['გაყიდვა თვითღირებულების გარეშე', 'გაყიდვა ჩაწერილია, მისი თვითღირებულება კი არა.'], b: ['თვითღირებულება გაყიდვის გარეშე', 'თვითღირებულება ჩაწერილია, შესაბამისი გაყიდვა კი არა.'],
        a1: ['იმავე სისტემაში თვითღირებულება არ წერია', c => `CRM: ველი ცარიელია, აშკარად არასწორი თანხა წერია (მაგალითად, 1 ₾), ან თვითღირებულება მხოლოდ ზოგ ნივთს აკლია${c.part ? ` (${c.part} განაცხადი; თანხაში მაინც მთლიანი გაყიდვა ითვლება)` : ''}. Oris: გაყიდვა გატარებულია თვითღირებულების გარეშე${c.legal || c.pf ? `. შეიძლება საქონლის გაყიდვა არ იყოს: ${[c.legal && `${c.legal} გაყიდვა იურიდიულ პირზე`, c.pf && `პორტფელის გაყიდვა, ${c.pf} ₾`].filter(Boolean).join(' და ')}` : ''}. RS.ge: შესყიდვის ფასი ვერ მოიძებნა.`, 'თვითღირებულება არ არის'],
        a2: ['გაყიდვა მხოლოდ CRM-შია', () => `Oris-ში ან RS.ge-ზე ეს გაყიდვა ვერ მოიძებნა, ამიტომ იქ თვითღირებულებაც არ ჩანს. ბოლო ${RECENT} დღის გაყიდვები აქ არ ითვლება.`, 'გაყიდვა ვერ მოიძებნა'],
        b1: ['იმავე სისტემაში გაყიდვა არ წერია', () => 'CRM: გაყიდვის ფასი 0-ია, თვითღირებულება კი მითითებულია. Oris: ჩამოიწერა მხოლოდ თვითღირებულება (მაგალითად, მარკეტინგისთვის), ან გაყიდვა გაუქმდა და თვითღირებულება სრულად ან ნაწილობრივ დარჩა.', 'თვითღირებულება გაყიდვის გარეშე'],
        b2: ['CRM-ში გაყიდვა არ არის', () => 'Oris-ში ან RS.ge-ზე გაყიდვაც არის და თვითღირებულებაც, CRM-ში კი შესაბამისი გაყიდვა ვერ მოიძებნა ან დაბრუნებულია. ხშირად მყიდველი CRM-შიც არის, თანხა ან თარიღი კი სხვა.', 'გაყიდვა CRM-ში ვერ მოიძებნა'], undone: 'CRM-ში გაყიდვა დაბრუნებულია',
        toc: ['რამდენი გაყიდვაა თვითღირებულების გარეშე და პირიქით, სამივე სისტემაში.', 'იგივე გამონაკლისები თვეების ჭრილში.', 'კონკრეტული განაცხადები და დოკუმენტები.'],
        how: ['თვე გაყიდვის თვეა, ხოლო თუ CRM-ში გაყიდვა არ არის, დოკუმენტის თვე.', '2025 წლის დეკემბრის გაყიდვები, რომლებიც 2026 წელს გატარდა, გამონაკლისებში არ შედის.', 'CRM-ში დაბრუნებული გაყიდვა გაყიდვად აღარ ითვლება: თუ მისი თვითღირებულება Oris-ში ან RS.ge-ზე დარჩა, ის „თვითღირებულება გაყიდვის გარეშეა“.', '1 ₾-ზე ნაკლები თვითღირებულება გამონაკლისად არ ითვლება.', 'თუ თვითღირებულება სხვა დოკუმენტით ზუსტად იმავე თანხით გაუქმდა, ის გამონაკლისი აღარ არის.', 'RS.ge თვითღირებულებას არ ინახავს, ის ზედნადების საქონლით გამოითვლება. ამიტომ იქ „იმავე სისტემაში გაყიდვა არ წერია“ ვერ იარსებებს.'] },
      c: { h1: 'თვითღირებულება: მთავარი შედეგი', h2: 'რატომ არ ემთხვევა თვითღირებულება', h3: 'თვითღირებულება თვეების მიხედვით', h4: 'თვითღირებულება განაცხადების მიხედვით', apps: 'განაცხადი, რომლის თვითღირებულება ემთხვევა',
        whyLead: (o, r) => `თვითღირებულებაში სხვაობა CRM-თან Oris-ში ${o} ₾-ია, RS.ge-ზე ${r} ₾. ცხრილში ჩანს, რისგან შედგება ეს სხვაობები. მიზეზზე ან რაოდენობაზე დაჭერით შესაბამისი განაცხადები გაიხსნება.`,
        match: c => (c.tol ? 'თვითღირებულება ემთხვევა, სხვაობა 1%-ს არ აღემატება.' : 'თვითღირებულება CRM-ის ტოლია.') + ' აქვეა სხვა თვეში გატარებული და ყველგან დაბრუნებული გაყიდვებიც.', cogsDiff: c => `გაყიდვა ორივეგანაა, თვითღირებულება კი განსხვავდება. აქედან 5 ₾-ზე ნაკლები სხვაობაა Oris-ში ${c.small.o}, RS.ge-ზე ${c.small.r} შემთხვევაში.`,
        toc: ['თვითღირებულება სამივე სისტემაში და სხვაობა თითოეულ წყვილს შორის.', 'თვითღირებულების სხვაობა მიზეზებად დაშლილი.', 'თვითღირებულება და სხვაობა თვეების ჭრილში.', 'კონკრეტული განაცხადები და მოდელები.'] },
      tocHead: 'რა არის ამ ტაბზე', go: 'გადასვლა', top: '↑ სარჩევი'
    },
    en: {
      title: 'Sales and COGS reconciliation',
      note: 'This tab shows whether our sales and their cost of goods agree in three systems. Where they do not, it shows by how much, why and in which applications.',
      sys: d => [['CRM', 'What we sold: our sales system.', `Data as of ${d.gen}`], ['Oris', 'What accounting booked.', `Latest copy ${d.asof}`], ['RS.ge', 'What waybills were issued at the revenue service.', `Data as of ${d.rs}`]],
      pay: 'Payment', payO: [['all', 'All'], ['inst', 'Instalment'], ['single', 'Single']],
      vat: 'Amounts', vatO: [['inc', 'With VAT'], ['exc', 'Without VAT']],
      tol: 'Allowed difference', period: 'Period', from: 'From', to: 'To', whole: 'Whole year', month: 'Month', cat: 'Category', all: 'All', total: 'Total',
      sale: 'Sales', cogs: 'Cost of goods (COGS)', saleL: 'Sales, ₾', cogsL: 'Cost of goods (COGS), ₾', gap: 'Difference',
      mainRows: { sale: 'Sales, ₾', cogs: 'Cost of goods (COGS), ₾', apps: 'Applications that match fully' }, of: 'Total',
      mainLead: 'The percentage in brackets shows how big the difference is. In the first two differences it is a share of the CRM amount, in the last one (Oris − RS.ge) a share of the RS.ge amount.',
      netLead: (g, b, n) => `Returned sales are already taken off the CRM amount: sold ${g} ₾, of which ${b} ₾ was returned (${n} ${n === '1' ? 'application' : 'applications'}).`, h1: 'Main result', h2: 'Why it does not match', h3: 'By month', h4: 'Application list',
      whyLead: (o, r) => `The sales difference from CRM is ${o} ₾ in Oris and ${r} ₾ in RS.ge. The table shows what these differences are made of. Click a reason or a count to open its applications.`,
      why: { r: 'Reason', txt: 'What it means', n: 'Count', sale: 'Sales difference, ₾', cogs: 'COGS difference, ₾' },
      gCheck: 'To check', gAll: 'Total difference', gTxt: { check: 'These records need a manual check.', all: '' },
      monthsLead: 'Click a difference line to open the reasons by month. "+" means more than in CRM, "−" less.',
      listLead: 'Individual applications, with CRM, Oris and RS.ge side by side. Choose a reason or search by number.',
      reasonL: 'Reason', rAll: 'Everything', rCheck: 'All to check', rNoCogs: 'CRM sales without cost of goods', rOther: 'Other view',
      viewL: 'Group by', views: [['tree', 'Category and model'], ['flat', 'Applications']], searchL: 'Search', search: 'Application, model, document', excel: '⬇ Excel',
      h: { name: 'Category / model / application', app: 'Application', date: 'Date', model: 'Model', cat: 'Category', n: 'Count', exc: 'To check', status: 'Reason', doc: 'Oris / waybill no.', note: 'Note' },
      moreCats: n => `Show all categories (${n})`, lessCats: 'Only the first 15', opened: 'Open', fold: 'Collapse', openCats: 'categories and models',
      onlyCat: 'No match in CRM', noRec: 'no record', alsoIn: 'booked in',
      rs: {
        match: ['Matches', 'matches', c => (c.tol ? 'Sales and cost agree within 1%.' : 'Sales and cost equal CRM.') + ' Sales booked in another month and sales returned everywhere are here too.'],
        noX: ['In CRM, no match in Oris / RS.ge', 'no match', () => 'CRM has the sale; the other system has none with the same buyer, amount and date. It may not be booked, or booked with another amount.'],
        only: ['In Oris / RS.ge, no match in CRM', 'no match in CRM', () => 'The sale is booked or a waybill was issued, but no matching sale was found in CRM. Often the buyer is in CRM too and the amount or date differs.'],
        saleDiff: ['Sales amount differs', 'sales amount differs', c => `The sale is in both, with another amount. Some links are approximate and may point to another sale (Oris: ${c.weak.o}, RS.ge: ${c.weak.r}).`],
        cogsDiff: ['Cost of goods differs', 'cost of goods differs', c => `The sales amount agrees, the cost does not. The difference is under 5 ₾ in ${c.small.o} cases for Oris and ${c.small.r} for RS.ge.`],
        noCogs: ['No cost of goods in Oris / RS.ge', 'no cost of goods', () => 'Oris has the sale booked without its cost. RS.ge has no purchase price for the goods.'],
        crmMissing: ['No cost of goods in CRM', 'no cost of goods in CRM', () => 'The CRM field is empty or holds an obviously wrong amount (for example 1 ₾).'],
        retOpen: ['Returned in CRM, not in Oris / RS.ge', 'not fully returned, in CRM it is', () => 'The sale was returned or cancelled in CRM, but in the other system the sale or its cost did not go back to exactly zero.'],
        reversed: ['Returned in Oris / RS.ge, not in CRM', 'returned, not in CRM', () => 'The return is recorded; in CRM the sale still stands or is only partly returned.'],
        adj: ['Return or correction without a sale', 'return or correction', () => 'A separate record with no sale found for it.'],
        pending: ['New sale, not there yet', 'new, not there yet', () => `Sold in the last ${RECENT} days. Booking in Oris usually takes up to 9 days, and the waybill may not be issued yet. Nothing to correct.`]
      },
      only: ['CRM order has another status', 'Buyer is in CRM, amount or date differs', 'Buyer is a company', 'Buyer has no such sale in CRM', 'No sale posting', 'No buyer recorded', ''],
      weak: 'approximate link', noVat: 'supplier without VAT', sold: v => `sold in CRM for ${v} ₾ and returned`, tNoCogs: 'no cost in CRM', tNoRs: 'no cost found on RS.ge: the difference is the whole CRM cost', tNoRsU: 'no cost found on RS.ge, so the difference is unknown',
      rows: 'records', prev: '← Previous', next: 'Next →', none: 'Nothing matches this filter.',
      howT: 'How it is calculated',
      how: (ledger, x) => ['CRM figures are the same as in "Sales by month" without returns. The month is always the sale month: when a sale was booked or waybilled in another month, the amount still belongs to the sale month and matches. When CRM has no sale, it is the month of the document.',
        'A sale returned in CRM counts as zero. If the other system does not have it or has reversed it, it matches and shows neither as a surplus nor as a shortage. If the other system still has it, it needs a check.',
        'When a sale is cancelled and entered again for the same buyer, the document is linked to the sale that stands, not to the returned one.',
        'CRM and Oris share no number, so a sale is linked by the buyer\'s ID, the amount and the date (up to 45 days apart; with an exact amount, booking may come up to 120 days after the sale). A waybill is found by the Oris document number, or in the same way. If a document was cancelled and issued again, the sale is linked to the new one; if part of the goods was exchanged, both the return and the new document belong to the same sale.',
        '"No match" means no pair was found. One sale can appear separately on both sides if the amount or date is very different.',
        '"Approximate link": the buyer and date agree, the amount differs by more than 1%.',
        'RS.ge holds no cost of goods sold. It is calculated here: the goods on the waybill × the supplier\'s latest price before the sale (if there is none, the first price within the next 45 days).',
        `Oris keeps cost without VAT. With VAT it is multiplied by 1.18 (except suppliers without VAT). ${ledger ? '' : 'With this filter, records with no match in CRM are left out.'}`,
        'An allowed difference of 0% means only tetri rounding is accepted.',
        'In an application with several items the Oris and RS.ge amounts are split over the models proportionally.',
        'December 2025 sales booked in 2026 belong to 2025 and are not counted here. Records that cancel each other out in full are left out too.',
        ...(ledger ? [`${x.period}: accounting booked ${x.booked} ₾ in Oris in these months (${x.what}), while the Oris amount on this tab is ${x.shown} ₾. The difference of ${x.diff} ₾ arises because this tab puts the amount in the month of the sale, not of the booking, and leaves out December 2025 sales.`] : [])],
      toc: [['Main result', 'CRM, Oris and RS.ge in one table, with the difference between each pair.'], ['Why it does not match', 'The difference split into reasons.'], ['By month', 'The same figures month by month.'], ['Application list', 'Individual applications and models.']],
      tasksL: 'What would you like to see?', tasks: { all: ['Full reconciliation', 'Sales and cost of goods in the three systems.'], exc: ['Exceptions', 'Sales without cost of goods, and cost of goods without a sale.'], cogs: ['COGS reconciliation', 'Cost of goods only: where it differs, by how much and why.'] },
      taskFig: { all: n => `Match fully: Oris ${n.o}, RS.ge ${n.r}`, exc: n => `Sales without COGS: ${n.a}<br>COGS without a sale: ${n.b}`, cogs: n => `Oris − CRM: ${n.o} ₾<br>RS.ge − CRM: ${n.r} ₾` },
      noteT: { exc: 'The 2026 records where one half of the pair is missing: there is a sale but no cost of goods for it, or a cost of goods but no sale.', cogs: 'Only the cost of goods is compared here: what CRM holds, what accounting booked in Oris, and what the RS.ge purchase prices give.' },
      x: { h1: 'Exceptions', h2: 'Exceptions by month', h3: 'Exception list',
        lead: 'Click a count to open its records. The same sale can be an exception in more than one system.', cut: ' A payment type or category is chosen, so records with no sale in CRM are left out.',
        months: 'The upper figure is the amount, the lower one the number of records. Click a cell to open that month\'s list.', list: 'Individual records. Choose the type of exception or the system, or search by number.',
        zero: 'the sale price is 0, the cost is entered', left: 'the sale was cancelled, all or part of its cost stayed',
        typeL: 'Exception', sysL: 'System', any: 'All', all: 'All exceptions', n: 'Count', amtA: 'Sales, ₾', amtB: 'COGS, ₾', what: 'Exception',
        a: ['Sales without cost of goods', 'The sale is recorded, its cost of goods is not.'], b: ['Cost of goods without a sale', 'The cost of goods is recorded, the sale is not.'],
        a1: ['No cost of goods in the same system', c => `CRM: the field is empty, holds an obviously wrong amount (for example 1 ₾), or only some of the items lack a cost${c.part ? ` (${c.part} ${c.part === 1 ? 'application' : 'applications'}; the whole sale is still counted in the amount)` : ''}. Oris: the sale is booked without its cost${c.legal || c.pf ? `. Possibly not a sale of goods: ${[c.legal && `${c.legal} ${c.legal === '1' ? 'sale to a company' : 'sales to companies'}`, c.pf && `the portfolio sale, ${c.pf} ₾`].filter(Boolean).join(' and ')}` : ''}. RS.ge: no purchase price was found.`, 'no cost of goods'],
        a2: ['The sale is only in CRM', () => `The sale was not found in Oris or on RS.ge, so there is no cost of goods there either. Sales of the last ${RECENT} days are not counted here.`, 'sale not found'],
        b1: ['No sale in the same system', () => 'CRM: the sale price is 0 but a cost is entered. Oris: only the cost was written off (for example for marketing), or the sale was cancelled and all or part of its cost stayed.', 'cost of goods without a sale'],
        b2: ['No sale in CRM', () => 'Oris or RS.ge has both the sale and its cost, but CRM has no matching sale or the sale was returned there. Often the buyer is in CRM too and the amount or date differs.', 'no matching sale in CRM'], undone: 'the sale was returned in CRM',
        toc: ['How many sales have no cost of goods and the other way round, in all three systems.', 'The same exceptions month by month.', 'Individual applications and documents.'],
        how: ['The month is the sale month or, when CRM has no sale, the month of the document.', 'December 2025 sales booked in 2026 are not included in the exceptions.', 'A sale returned in CRM no longer counts as a sale: if its cost of goods stayed in Oris or on RS.ge, it is a "cost of goods without a sale".', 'A cost of goods under 1 ₾ is not counted as an exception.', 'A cost that another document cancelled with exactly the same amount is no longer an exception.', 'RS.ge holds no cost of goods; it is calculated from the goods on the waybill, so "no sale in the same system" cannot occur there.'] },
      c: { h1: 'Cost of goods: main result', h2: 'Why the cost of goods does not match', h3: 'Cost of goods by month', h4: 'Cost of goods by application', apps: 'Applications whose cost of goods matches',
        whyLead: (o, r) => `The cost of goods difference from CRM is ${o} ₾ in Oris and ${r} ₾ in RS.ge. The table shows what these differences are made of. Click a reason or a count to open its applications.`,
        match: c => (c.tol ? 'The cost agrees within 1%.' : 'The cost equals CRM.') + ' Sales booked in another month and sales returned everywhere are here too.', cogsDiff: c => `The sale is in both, the cost differs. The difference is under 5 ₾ in ${c.small.o} cases for Oris and ${c.small.r} for RS.ge.`,
        toc: ['Cost of goods in the three systems, with the difference between each pair.', 'The cost of goods difference split into reasons.', 'Cost of goods and its difference month by month.', 'Individual applications and models.'] },
      tocHead: "What's on this tab", go: 'Go', top: '↑ Contents'
    }
  };
  const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const int = v => v.toLocaleString('en-US');
  const round = v => Math.sign(v) * Math.round(Math.abs(v));
  const n0 = v => { const r = round(v); return r === 0 ? '–' : (r < 0 ? '−' : '') + Math.abs(r).toLocaleString('en-US'); };
  const signed = v => { const r = round(v); return r === 0 ? '–' : (r > 0 ? '+' : '−') + Math.abs(r).toLocaleString('en-US'); };
  const gapText = v => Math.abs(v) >= 0.05 && Math.abs(v) < 10 ? (v > 0 ? '+' : '−') + Math.abs(v).toFixed(2) : signed(v);
  const sum1 = a => a.reduce((s, x) => s + x[1], 0), monthsOf = (...p) => p.flat().map(x => x[0]);
  const NAME = { c: 'CRM', o: 'Oris', r: 'RS.ge' };
  const linesOf = D.rows.map(() => []);
  D.lines.forEach(l => linesOf[l[0]].push(l));
  // sales: CRM amounts include VAT; Oris keeps revenue (6 1) and VAT (3 3 30) apart, so "without VAT" is its own figure
  const salesK = () => F.vat === 'inc' ? 1 : 1 / VAT;
  const revOf = (rev, share) => rev.map(([m, gross, net]) => [m, (F.vat === 'inc' ? gross : net) * share]);
  const isRecent = (day, asOf) => (Date.parse(asOf) - Date.parse(day)) / 864e5 <= RECENT;

  const bare = l => l[4] <= Math.max(l[5], 1) || l[4] < 0.05 * l[3];      // an item without a real cost (as crm_missing in build_cogsrec.py)
  // one application under the current filters -> null when filtered out. a.o / a.r = its Oris / RS.ge side: sale, cogs, months, reason
  function evalRow(i) {
    const r = D.rows[i], [per, key, single, st, flags, doc, , cdate, cost, rev, wb, rsc] = r;
    if (per < 0) return null;
    if (F.pay === 'inst' && single) return null;
    if (F.pay === 'single' && !single) return null;
    let lines = linesOf[i];
    if (F.cat >= 0) lines = lines.filter(l => l[1] === F.cat);
    if (!lines.length) return null;
    const keep = l => l[5] > 0 ? (l[5] - l[6]) / l[5] : 1;       // CRM is net of returned units
    const share = lines.reduce((s, l) => s + l[7], 0);
    const salesAll = linesOf[i].reduce((s, l) => s + l[3], 0), salesSel = lines.reduce((s, l) => s + l[3], 0), sShare = salesAll ? salesSel / salesAll : share;
    const f = flags & 2 ? 1 : VAT, k = F.vat === 'inc' ? 1 : 1 / f, o = F.vat === 'inc' ? f : 1;
    const cogs = lines.reduce((s, l) => s + l[4] * keep(l), 0) * k, sale = lines.reduce((s, l) => s + l[3] * keep(l), 0) * salesK();
    const side = (s, c) => ({ months: monthsOf(s, c), sale: sum1(s), cogs: sum1(c) });      // all of it belongs to the month of the sale
    const a = { i, per, key, flags, doc, cdate, lines, keep, share, salesSel, k, sale, cogs, gross: { sale: salesSel * salesK(), cogs: lines.reduce((s, l) => s + l[4], 0) * k }, returned: lines.every(l => l[5] > 0 && l[6] >= l[5]), crmMissing: !!(flags & 1),
      o: side(revOf(rev, sShare), cost.map(([m, v]) => [m, v * o * share])),
      r: side(wb.map(([m, v]) => [m, v * salesK() * sShare]), (rsc || []).map(([m, v]) => [m, v * k * share])) };
    const hasWb = !!(flags & 8);
    Object.assign(a.o, { none: st === S_NO_ORIS || st === S_PENDING, back: st === S_REVERSED, noCogs: st === S_ORIS_NOCOST, asOf: D.orisAsOf });
    Object.assign(a.r, { none: !hasWb, back: hasWb && !!(flags & 16) && Math.abs(a.r.sale) < 0.5, noCogs: hasWb && rsc === null, asOf: D.rsAsOf });
    const qty = lines.reduce((s, l) => s + l[5], 0);
    // 0% = equal up to tetri rounding (Oris keeps cost net of VAT, so x 1.18 lands a few tetri off)
    const near = (x, y) => Math.abs(x - y) <= Math.max(0.05, 0.01 * qty, F.tol * Math.max(x, y));
    for (const x of [a.o, a.r]) {
      const nearSale = near(sale, x.sale), nearCogs = near(cogs, x.cogs) && !(x === a.r && x.noCogs && !nearSale);      // no RS.ge price: the cost of a standing waybill is unknown
      x.reason = a.returned ? ((F.task === 'cogs' || nearSale) && nearCogs ? 'match' : 'retOpen')
        : x.none || x.back ? (x.back ? 'reversed' : isRecent(cdate, x.asOf) ? 'pending' : 'noX')
        : x.noCogs ? 'noCogs' : a.crmMissing ? 'crmMissing' : F.task !== 'cogs' && !nearSale ? 'saleDiff' : !nearCogs ? 'cogsDiff' : 'match';
      x.full = agrees(x.reason) && nearSale && nearCogs ? 'match' : '';     // sales agree too (the 'all' card while only COGS is compared)
    }
    const half = x => x.reason === 'noX' ? 'a2' : x.reason === 'noCogs' ? 'a1' : !a.returned || x.sale < 1 ? '' : x.noCogs ? 'a1' : x.cogs >= 1 ? 'b2' : '';      // returned in CRM, sale and cost still in the other system
    a.exc = { c: a.returned ? '' : a.crmMissing ? (lines.some(bare) ? 'a1' : '') : sale < 0.5 && cogs >= 1 ? 'b1' : '',
      o: a.o.back && Math.abs(a.o.sale) < 0.5 && a.o.cogs >= 1 ? 'b1' : half(a.o), r: half(a.r) };
    return a;
  }
  // cost corrections that another document cancels with exactly the same amount
  const cancelled = new Set();
  { const total = o => o[8].reduce((s, p) => s + p[1], 0).toFixed(2), neg = new Map();
    D.only.forEach((o, i) => { if (o[6] === R_ADJ && !o[10].length && +total(o) < 0) { const k = total(o).slice(1); neg.set(k, (neg.get(k) || []).concat(i)); } });
    D.only.forEach((o, i) => { const pair = neg.get(total(o)); if (o[6] === R_ADJ && !o[10].length && pair && pair.length) { cancelled.add(i); cancelled.add(pair.shift()); } }); }      // both halves
  // a record of the books / of RS.ge with no CRM sale behind it
  function evalOnly(o, i) {
    const [mi, date, doc, , , item, why, oid, cost, rev, wb, rsc] = o;
    if (F.pay !== 'all' || F.cat >= 0 || cancelled.has(i)) return null;
    const f = F.vat === 'inc' ? VAT : 1, reason = why === R_ADJ ? 'adj' : 'only';
    const in26 = x => x.filter(p => p[0] >= 0), side = (s, c) => { s = in26(s); c = in26(c); return { months: monthsOf(s, c), sale: sum1(s), cogs: sum1(c), reason, has: (F.task === 'cogs' ? 0 : s.length) + c.length > 0 }; };
    const a = { i, only: true, per: mi, date, doc, item, why, oid, sale: 0, cogs: 0, flags: 0,
      o: side(revOf(rev, 1), cost.map(([m, v]) => [m, v * f])),
      r: side(wb.map(([m, v]) => [m, v * salesK()]), (rsc || []).map(([m, v]) => [m, v / (F.vat === 'inc' ? 1 : VAT)])) };
    a.r.noCogs = wb.length > 0 && rsc === null;
    if (F.task === 'cogs' && a.r.noCogs) a.r.has = true;
    const kind = (x, none) => reason === 'adj' ? '' : x.cogs >= 1 ? (none ? 'b1' : 'b2') : x.sale >= 1 && (x.noCogs || Math.abs(x.cogs) < 1) ? 'a1' : '';
    a.exc = { c: '', o: Math.abs(a.o.sale) < 0.5 && a.o.cogs >= 1 ? 'b1' : kind(a.o), r: kind(a.r) };
    if (!a.r.noCogs && [a.o, a.r].every(x => Math.abs(x.sale) < 0.05 && Math.abs(x.cogs) < 0.05)) return null;      // booked and cancelled: nothing is left
    if (a.per < 0) a.per = Math.min(...a.o.months, ...a.r.months);
    return a;
  }
  let apps = [], extra = [];
  function compute() {
    apps = D.rows.map((_, i) => evalRow(i)).filter(Boolean);
    extra = D.only.map(evalOnly).filter(Boolean);
  }

  // CRM -> the other system, by month: crm + every reason = total. sd: 'o' / 'r', kind: 'sale' / 'cogs'
  function bridge(sd, kind) {
    const n = D.periods.length, B = {};
    ['crm', ...REASONS, 'total'].forEach(k => B[k] = new Array(n).fill(0));
    apps.concat(extra).forEach(a => { B.crm[a.per] += a[kind]; B[a[sd].reason][a.per] += a[sd][kind] - a[kind]; });
    for (let m = 0; m < n; m++) B.total[m] = B.crm[m] + REASONS.reduce((s, k) => s + B[k][m], 0);
    return B;
  }
  // what the Oris ledger itself holds for the chosen months, by booking month
  const bookedIn = kind => D.rows.concat(D.only).reduce((s, r) => s + (kind === 'sale' ? revOf(r[9], 1) : r[8].map(([m, v]) => [m, v * (F.vat === 'inc' ? (r[4] & 2 && typeof r[1] !== 'string' ? 1 : VAT) : 1)])).filter(p => p[0] >= 0 && inP(p[0])).reduce((x, p) => x + p[1], 0), 0);
  // m >= 0: that month; m < 0: the chosen period (F.from - F.to)
  const inP = (k, m = -1) => m >= 0 ? k === m : k >= F.from && k <= F.to, whole = () => F.from === 0 && F.to === LAST;
  const periodText = () => F.from === F.to ? D.periods[F.from] : `${D.periods[F.from]} – ${D.periods[F.to]}`;
  const shownMonths = () => D.periods.map((_, i) => i).filter(i => inP(i));
  const sumM = arr => shownMonths().reduce((s, m) => s + arr[m], 0);
  // reason filter: one reason, 'all', 'check' (everything to check), 'nocrmcogs' cuts across the reasons
  function has(a, sd, reason, m) {
    if (isX(reason)) return !!a.exc[sd] && a.exc[sd].startsWith(reason.slice(1)) && inP(a.per, m);
    if (a.only && !a[sd].has) return false;
    if (!inP(a.per, m)) return false;
    return reason === 'all' ? true : reason === 'check' ? CHECK.includes(a[sd].reason) : reason === 'nocrmcogs' ? a.crmMissing && !a.returned : a[sd].reason === reason;
  }
  const SIDES = ['o', 'r'], hasAny = (a, sd, reason, m) => sd === 'any' ? isX(reason) ? ALL3.some(x => has(a, x, reason, m)) : has(a, 'o', reason, m) || has(a, 'r', reason, m) : has(a, sd, reason, m);
  const count = (sd, reason, m = -1) => apps.concat(extra).filter(a => hasAny(a, sd, reason, m)).length;
  const toCheck = a => SIDES.some(sd => CHECK.includes(a[sd].reason) && (!a.only || a[sd].has));
  const listMonth = () => F.listMonth;
  function listed() {
    const m = listMonth();
    return apps.concat(extra).filter(a => {
      if (!hasAny(a, F.side, F.reason, m)) return false;
      if (!F.q) return true;
      const t = a.only ? [a.doc, D.items[a.item], a.oid || ''] : [a.key, a.doc, ...a.lines.map(l => D.items[l[2]])];
      return t.join(' ').toLowerCase().includes(F.q);
    });
  }
  const catName = i => D.buckets[i] === 'Uncategorized' ? (lang() === 'en' ? 'Uncategorized' : 'კატეგორიის გარეშე') : D.buckets[i];
  const rName = k => L().rs[k][0], rShort = k => L().rs[k][1];
  const seg = (key, opts) => `<span class="cr-seg">${opts.map(([v, l]) => `<button type="button" data-f="${key}" data-v="${v}" aria-pressed="${String(F[key]) === String(v)}">${l}</button>`).join('')}</span>`;

  function renderControls() {
    const t = L(), cats = D.buckets.map((b, i) => [i, catName(i)]).sort((a, b) => a[1].localeCompare(b[1]));
    $('crCtl').innerHTML =
      `<div class="cr-lab" role="group" aria-label="${t.period}">${t.period}<span class="cr-per">${['from', 'to'].map(k => `<select data-s="${k}" aria-label="${t.period}: ${t[k]}">${D.periods.map((p, i) => `<option value="${i}"${F[k] === i ? ' selected' : ''}>${p}</option>`).join('')}</select>`).join('<span>–</span>')}${whole() ? '' : `<button type="button" class="cr-btn" id="crWhole">${t.whole}</button>`}</span></div>` +
      `<label class="cr-lab">${t.cat}<select data-s="cat"><option value="-1">${t.all}</option>${cats.map(([i, l]) => `<option value="${i}"${F.cat === i ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></label>` +
      [['pay', t.pay, t.payO], ['vat', t.vat, t.vatO], ['tol', t.tol, [[0, '0%'], [0.01, '1%']]]].filter(([k]) => k !== 'tol' || F.task !== 'exc').map(([k, l, o]) => `<div class="cr-lab">${l}${seg(k, o)}</div>`).join('');
  }
  // the three views, each with its headline figure under the chosen filters
  function renderTasks(B) {
    const t = L(), all = apps.filter(a => inP(a.per)), gap = sd => signed(sumM(B[sd].cogs.total) - sumM(B[sd].cogs.crm)), x = k => int(count('any', k));
    const ok = sd => all.length ? (all.filter(a => F.task === 'cogs' ? a[sd].full : agrees(a[sd].reason)).length / all.length * 100).toFixed(1) + '%' : '–';
    const fig = { all: { o: ok('o'), r: ok('r') }, exc: { a: x('xa'), b: x('xb') }, cogs: { o: gap('o'), r: gap('r') } };
    $('crTasks').innerHTML = `<div class="cr-tasks-l">${t.tasksL}</div>` + Object.keys(t.tasks).map(k => `<button type="button" class="cr-task" data-task="${k}" aria-pressed="${F.task === k}"><b>${t.tasks[k][0]}</b><span>${t.tasks[k][1]}</span><em>${t.taskFig[k](fig[k])}</em></button>`).join('');
  }
  function renderMain(B) {
    const t = L(), row = kind => {
      const crm = sumM(B.o[kind].crm), v = SIDES.map(sd => sumM(B[sd][kind].total));
      const gap = (x, base) => { const d = x - base; return `<td>${signed(d)}${base && Math.round(d) ? ` <small>(${(p => p < 0.005 ? '<0.01' : (d < 0 ? '−' : '+') + p.toFixed(p < 0.05 ? 2 : 1))(Math.abs(d / base * 100)).replace('<', '&lt;')}%)</small>` : ''}</td>`; };   // % of the second system named in the header
      return `<tr class="rpt-plain"><td><b>${t.mainRows[kind]}</b></td><td>${n0(crm)}</td>${v.map(x => `<td>${n0(x)}</td>`).join('')}${v.map(x => gap(x, crm)).join('')}${gap(v[0], v[1])}</tr>`; };
    const all = apps.filter(a => inP(a.per)), ok = sd => { const n = all.filter(a => agrees(a[sd].reason)).length; return `<td>${int(n)}${all.length ? ` <small>(${(n / all.length * 100).toFixed(1)}%)</small>` : ''}</td>`; };
    $('crMain').tBodies[0].innerHTML = `<tr class="rpt-colhead"><td></td><td>CRM</td><td>Oris</td><td>RS.ge</td><td>${t.gap}: Oris − CRM</td><td>${t.gap}: RS.ge − CRM</td><td>${t.gap}: Oris − RS.ge</td></tr>` +
      KINDS().map(row).join('') + `<tr class="rpt-section"><td>${F.task === 'cogs' ? t.c.apps : t.mainRows.apps}</td><td>${t.of} ${int(all.length)}</td>${ok('o')}${ok('r')}<td></td><td></td><td></td></tr>`;
  }
  function renderWhy(B) {
    const t = L(), ks = KINDS(), cg = F.task === 'cogs', gapOf = sd => signed(sumM(B[sd][ks[0]].total) - sumM(B[sd][ks[0]].crm));
    const back = apps.filter(a => inP(a.per) && a.lines.some(l => l[6] > 0)), g0 = apps.filter(a => inP(a.per)).reduce((s, a) => s + a.gross[ks[0]], 0);
    $('crMainLead').textContent = (back.length ? t.netLead(n0(g0), n0(g0 - sumM(B.o[ks[0]].crm)), int(back.length)) + ' ' : '') + t.mainLead; $('crWhyLead').textContent = (cg ? t.c : t).whyLead(gapOf('o'), gapOf('r'));
    const per = fn => ({ o: int(fn('o')), r: int(fn('r')) }), hits = (sd, k) => apps.filter(a => has(a, sd, k, -1));
    const info = { tol: F.tol, weak: per(sd => hits(sd, 'saleDiff').filter(a => a.flags & 4).length), small: per(sd => hits(sd, 'cogsDiff').filter(a => Math.abs(a[sd].cogs - a.cogs) < 5).length) };
    const cells = (ks, key) => SIDES.map(sd => {
      const n = ks.reduce((x, k) => x + count(sd, k), 0), add = kind => ks.reduce((x, k) => x + sumM(B[sd][kind][k]), 0);
      return `<td class="cr-sep">${n ? (key ? `<button type="button" class="cr-link" data-reason="${key}" data-sd="${sd}">${int(n)}</button>` : int(n)) : '–'}</td>${KINDS().map(kind => `<td>${signed(add(kind))}</td>`).join('')}`; }).join('');
    const line = k => SIDES.every(sd => !count(sd, k) && ks.every(kind => Math.abs(sumM(B[sd][kind][k])) < 0.5)) ? '' :
      `<tr class="${agrees(k) ? 'rpt-green' : 'rpt-plain'}"><td><button type="button" class="cr-link" data-reason="${k}" data-sd="any">${rName(k)}</button></td><td class="cr-txt">${(cg && t.c[k] || t.rs[k][2])(info)}</td>${cells([k], k)}</tr>`;
    const group = (label, ks, key) => `<tr class="${key === 'check' ? 'rpt-peach' : 'rpt-section'}"><td><b>${key === 'check' ? `<button type="button" class="cr-link" data-reason="check" data-sd="any">${label}</button>` : label}</b></td><td class="cr-txt">${t.gTxt[key]}</td>${cells(ks, key === 'check' ? 'check' : '')}</tr>`;
    const sub = `<td class="cr-sep">${t.why.n}</td>${ks.map(k => `<td>${t.why[k]}</td>`).join('')}`, span = 1 + ks.length;
    $('crWhy').tBodies[0].innerHTML = `<tr class="rpt-colhead"><td rowspan="2">${t.why.r}</td><td class="cr-txt" rowspan="2">${t.why.txt}</td><td class="cr-grp cr-sep" colspan="${span}">Oris − CRM</td><td class="cr-grp cr-sep" colspan="${span}">RS.ge − CRM</td></tr><tr class="rpt-colhead">${sub}${sub}</tr>` +
      group(t.gCheck, CHECK, 'check') + CHECK.map(line).join('') + line('pending') + line('match') + group(t.gAll, REASONS, 'all');
  }
  // exceptions: what is missing, in each of the three systems. Amount: the sale for 'a', the cost of goods for 'b'
  const excAmt = (a, sd) => { const k = a.exc[sd]; return k[0] === 'b' ? (sd === 'c' ? a.cogs : a[sd].cogs) : k === 'a2' || sd === 'c' ? a.sale : a[sd].sale; };
  const excOf = (sd, key, m = -1) => { const l = apps.concat(extra).filter(a => has(a, sd, key, m)); return [l.length, l.reduce((s, a) => s + excAmt(a, sd), 0)]; };
  const excNa = (sd, k) => sd === 'c' && (k === 'a2' || k === 'b2') || sd === 'r' && k === 'b1';      // cannot occur in that system
  function renderExc() {
    const t = L(), x = t.x, noCost = extra.filter(a => a.exc.o === 'a1' && inP(a.per)), pf = noCost.filter(a => a.doc.includes('პორტფელის გაყიდვა'));
    const info = { legal: int(noCost.filter(a => a.why === 2).length).replace(/^0$/, ''), pf: pf.length ? n0(pf.reduce((s, a) => s + a.o.sale, 0)) : '',
      part: apps.filter(a => a.exc.c === 'a1' && inP(a.per) && a.lines.some(bare) && !a.lines.every(bare)).length };
    const cells = key => ALL3.map(sd => { const [n, v] = excOf(sd, 'x' + key);
      return `<td class="cr-sep">${n ? `<button type="button" class="cr-link" data-reason="x${key}" data-sd="${sd}">${int(n)}</button>` : '–'}</td><td>${n ? n0(v) : excNa(sd, key) ? '' : '–'}</td>`; }).join('');
    const link = (key, name) => `<button type="button" class="cr-link" data-reason="x${key}" data-sd="any">${name}</button>`;
    const block = g => `<tr class="rpt-colhead cr-xh"><td>${x.what}</td><td class="cr-txt">${t.why.txt}</td>${ALL3.map(() => `<td class="cr-sep">${x.n}</td><td>${g === 'a' ? x.amtA : x.amtB}</td>`).join('')}</tr>` +
      `<tr class="rpt-peach"><td><b>${link(g, x[g][0])}</b></td><td class="cr-txt">${x[g][1]}</td>${cells(g)}</tr>` +
      EXC[g].map(k => `<tr class="rpt-plain"><td>${link(k, x[k][0])}</td><td class="cr-txt">${x[k][1](info)}</td>${cells(k)}</tr>`).join('');
    $('crWhyLead').textContent = x.lead + (F.pay !== 'all' || F.cat >= 0 ? x.cut : '');
    $('crWhy').tBodies[0].innerHTML = `<tr class="rpt-colhead"><td></td><td class="cr-txt"></td>${ALL3.map(sd => `<td class="cr-grp cr-sep" colspan="2">${NAME[sd]}</td>`).join('')}</tr>` + block('a') + block('b');
  }
  function renderExcMonths() {
    const t = L(), x = t.x, months = shownMonths();
    const cell = (sd, g, m) => { const [n, v] = excOf(sd, 'x' + g, m); return n ? `<td data-cell="${sd}|x${g}|${m}">${n0(v)}<br><small>${int(n)}</small></td>` : '<td>–</td>'; };
    $('crMonths').tBodies[0].innerHTML = `<tr class="rpt-colhead"><td></td>${months.map(m => `<td>${D.periods[m]}</td>`).join('')}<td>${t.total}</td></tr>` + ['a', 'b'].map(g =>
      `<tr class="rpt-section"><td colspan="${months.length + 2}"><b>${x[g][0]}</b> · ${g === 'a' ? x.amtA : x.amtB}</td></tr>` +
      ALL3.map(sd => `<tr class="rpt-plain cr-sub"><td>${NAME[sd]}</td>${months.map(m => cell(sd, g, m)).join('')}${cell(sd, g, -1)}</tr>`).join('')).join('');
  }
  function renderMonths(B) {
    if (F.task === 'exc') { renderExcMonths(); return; }
    const t = L(), months = shownMonths(), cols = months.length + 2;
    let h = `<tr class="rpt-colhead"><td></td>${months.map(m => `<td>${D.periods[m]}</td>`).join('')}<td>${t.total}</td></tr>`;
    const tr = (cls, name, arr, fmt, cell) => `<tr class="${cls}"><td${cell ? ` data-cell="${cell}|-1"` : ''}>${name}</td>${months.map(m => `<td${cell ? ` data-cell="${cell}|${m}"` : ''}>${fmt(arr[m])}</td>`).join('')}<td${cell ? ` data-cell="${cell}|-1"` : ''}>${fmt(sumM(arr))}</td></tr>`;
    KINDS().forEach(kind => {
      h += `<tr class="rpt-section"><td colspan="${cols}"><b>${kind === 'sale' ? t.saleL : t.cogsL}</b></td></tr>` + tr('rpt-plain', 'CRM', B.o[kind].crm, n0) + SIDES.map(sd => tr('rpt-plain', NAME[sd], B[sd][kind].total, n0)).join('');
      SIDES.forEach(sd => {
        const X = B[sd][kind], key = sd + kind, open = F.months.has(key);
        h += tr('rpt-peach', `<button type="button" class="cr-link" data-open="${key}" aria-expanded="${open}">${open ? '▾' : '▸'} ${t.gap}: ${NAME[sd]} − CRM</button>`, X.total.map((v, m) => v - X.crm[m]), signed);
        if (open) REASONS.filter(k => months.some(m => Math.abs(X[k][m]) >= 0.5)).forEach(k => { h += tr('rpt-plain cr-sub', rName(k), X[k], signed, `${sd}|${k}`); });
      });
    });
    $('crMonths').tBodies[0].innerHTML = h;
  }

  const gaps = x => [...(F.task === 'cogs' ? [0, 0] : [x.o - x.sale, x.r - x.sale]), x.oc - x.cogs, x.noPrice && x.a.only ? 0 : x.rc - x.cogs], big = x => Math.max(...gaps(x).map(Math.abs));
  const tag = a => { const t = L(), g = l => `<span class="cr-tag">${l}</span>`, is = k => SIDES.some(sd => a[sd].reason === k);
    return (a.flags & 4 ? g(t.weak) : '') + (a.returned ? g(t.sold(n0(a.gross.sale))) : '') + (a.crmMissing && !a.returned && !is('crmMissing') ? g(t.tNoCogs) : '') + (a.flags & 2 ? g(t.noVat) : ''); };
  const alsoIn = a => { const ms = [...new Set(SIDES.flatMap(sd => a[sd].months))].filter(k => k >= 0 && k !== a.per).sort((x, y) => x - y); return ms.length ? `${L().alsoIn}: ${ms.map(k => D.periods[k]).join(', ')}` : ''; };      // booked in another month than the sale
  const label = (a, sd) => a.only && !a[sd].has ? L().noRec : rShort(a[sd].reason);
  const status = a => F.task === 'exc' ? excStatus(a) : reasonStatus(a);
  const excText = (a, sep) => ALL3.filter(sd => a.exc[sd]).map(sd => `${NAME[sd]}: ${a.exc[sd] === 'b2' && !a.only ? L().x.undone : a.exc[sd] === 'b1' && !a.only ? L().x[sd === 'c' ? 'zero' : 'left'] : L().x[a.exc[sd]][2]}`).join(sep);
  const excStatus = a => excText(a, '<br>') + (a.only ? (L().only[a.why] ? `<br>${L().only[a.why]}` : '') + (a.oid ? ` (#${a.oid})` : '') : (a.flags & 4 ? `<span class="cr-tag">${L().weak}</span>` : '') + (a.returned ? `<span class="cr-tag">${L().sold(n0(a.gross.sale))}</span>` : ''));
  const reasonStatus = a => { const o = label(a, 'o'), r = label(a, 'r');
    return (o === r ? `Oris, RS.ge: ${o}` : `Oris: ${o}<br>RS.ge: ${r}`) + (a.only ? (L().only[a.why] ? `<br>${L().only[a.why]}` : '') + (a.oid ? ` (#${a.oid})` : '') : tag(a)) + (alsoIn(a) ? `<span class="cr-tag">${alsoIn(a)}</span>` : '') + (a.r.noCogs && !(a.returned && a.r.reason === 'match') ? `<br><small>${a.only || a.returned ? L().tNoRsU : L().tNoRs}</small>` : ''); };
  const rowClass = a => F.task !== 'exc' && SIDES.every(sd => agrees(a[sd].reason)) ? 'rpt-green' : 'rpt-plain';
  // a list row: sales in CRM, Oris, RS.ge and the two gaps; then cost of goods the same way
  const figures = (x, fmt) => (F.task === 'cogs' ? '' : `<td class="cr-sep">${n0(x.sale)}</td><td>${n0(x.o)}</td><td>${n0(x.r)}</td><td>${fmt(x.o - x.sale)}</td><td>${fmt(x.r - x.sale)}</td>`) +
    `<td class="cr-sep">${n0(x.cogs)}</td><td>${n0(x.oc)}</td><td>${x.noPrice ? '?' : n0(x.rc)}</td><td>${fmt(x.oc - x.cogs)}</td><td>${x.noPrice && x.a.only ? '?' : fmt(x.rc - x.cogs)}</td>`;
  const flat = a => ({ a, sale: a.sale, cogs: a.cogs, o: a.o.sale, r: a.r.sale, oc: a.o.cogs, rc: a.r.cogs, noPrice: a.r.noCogs });
  const FIG = ['sale', 'o', 'r', 'cogs', 'oc', 'rc'];
  function head(lead, tail) {
    const t = L(), s = k => F.view === 'flat' ? ` data-sort="${k}"` : '', sub = k => `<td class="cr-sep">CRM</td><td>Oris</td><td>RS.ge</td><td${s(k)}>Oris − CRM</td><td${s(k + 1)}>RS.ge − CRM</td>`;
    return `<tr class="rpt-colhead">${lead}${F.task === 'cogs' ? '' : `<td class="cr-grp cr-sep" colspan="5">${t.saleL}</td>`}<td class="cr-grp cr-sep" colspan="5">${t.cogsL}</td>${tail}</tr><tr class="rpt-colhead">${F.task === 'cogs' ? '' : sub(0)}${sub(2)}</tr>`;
  }
  // Category -> model -> application: every line of a listed application (the Oris / RS.ge amounts split by the line's share)
  function tree(list) {
    const cats = new Map(), blank = () => ({ sale: 0, o: 0, r: 0, cogs: 0, oc: 0, rc: 0, apps: new Set(), exc: new Set() });
    const add = (cat, model, leaf) => {
      let c = cats.get(cat); if (!c) cats.set(cat, c = { ...blank(), models: new Map() });
      let m = c.models.get(model); if (!m) c.models.set(model, m = { ...blank(), leaves: [] });
      for (const g of [c, m]) { FIG.forEach(k => { g[k] += leaf[k]; }); g.apps.add(leaf.id); if (toCheck(leaf.a)) g.exc.add(leaf.id); }
      m.leaves.push(leaf);
    };
    list.forEach(a => {
      if (a.only) { add(-2, a.item, { id: 'd' + a.i, ...flat(a) }); return; }
      a.lines.forEach(l => {
        const sh = a.share ? l[7] / a.share : 0, sold = a.salesSel ? l[3] / a.salesSel : sh;
        add(l[1], l[2], { id: 'a' + a.i, a, sale: l[3] * a.keep(l) * salesK(), o: a.o.sale * sold, r: a.r.sale * sold, cogs: l[4] * a.keep(l) * a.k, oc: a.o.cogs * sh, rc: a.r.cogs * sh, noPrice: a.r.noCogs });
      });
    });
    return cats;
  }
  function renderList() {
    const t = L(), X = F.task === 'exc', list = listed(), rows = list.map(flat), total = {}, exc = list.filter(toCheck).length;
    FIG.forEach(k => { total[k] = rows.reduce((s, x) => s + x[k], 0); });
    let h = '';
    if (F.view === 'tree') {
      const cats = [...tree(list)].sort((a, b) => big(b[1]) - big(a[1])), cut = !F.allCats && !F.q && cats.length > TOP + 1;
      h = head(`<td class="cr-left" rowspan="2">${t.h.name}</td><td rowspan="2">${t.h.n}</td>${X ? '' : `<td rowspan="2">${t.h.exc}</td>`}`, '');
      const group = (cls, key, name, g) => `<tr class="${cls}" data-tree="${key}">${name}<td>${int(g.apps.size)}</td>${X ? '' : `<td>${g.exc.size ? int(g.exc.size) : '–'}</td>`}${figures(g, signed)}</tr>`;
      (cut ? cats.slice(0, TOP) : cats).forEach(([ci, c]) => {
        const ck = 'c' + ci, co = F.open.has(ck) !== !!F.q;
        h += group('rpt-section', ck, `<td class="cr-left">${co ? '▾' : '▸'} ${esc(ci === -2 ? t.onlyCat : catName(ci))}</td>`, c);
        if (!co) return;
        [...c.models].sort((a, b) => big(b[1]) - big(a[1])).forEach(([mi, m]) => {
          const mk = ck + ':' + mi, mo = F.open.has(mk) !== !!F.q;
          h += group('rpt-plain', mk, `<td class="cr-left cr-l2">${mo ? '▾' : '▸'} ${esc(D.items[mi] || '—')}</td>`, m);
          if (!mo) return;
          m.leaves.sort((a, b) => big(b) - big(a)).forEach(x => {
            const a = x.a, name = a.only ? `${a.date} · № ${esc(a.doc)}` : `#${a.key} · ${a.cdate}${a.doc ? ' · № ' + esc(a.doc) : ''}`;
            h += `<tr class="${rowClass(a)}"><td class="cr-left cr-l3" colspan="${X ? 2 : 3}"><b>${name}</b><br>${status(a)}</td>${figures(x, gapText)}</tr>`;
          });
        });
      });
      if (list.length) h += `<tr class="rpt-section"><td class="cr-left"><b>${t.total}</b></td><td>${int(list.length)}</td>${X ? '' : `<td>${exc ? int(exc) : '–'}</td>`}${figures(total, signed)}</tr>`;
      $('crPager').innerHTML = !list.length ? t.none : cats.length > TOP + 1 && !F.q ? `<button type="button" class="cr-btn" id="crCats">${cut ? t.moreCats(cats.length) : t.lessCats}</button>` : '';
    } else {
      const day = x => String(x.a.only ? x.a.date : x.a.cdate), key = F.sort === 'big' ? (F.side === 'any' ? big : x => Math.max(...gaps(x).filter((_, i) => i % 2 === (F.side === 'r' ? 1 : 0)).map(Math.abs))) : x => Math.abs(gaps(x)[+F.sort]);
      rows.sort(F.sort === 'date' ? (a, b) => day(b).localeCompare(day(a)) : (a, b) => key(b) - key(a));
      const pages = Math.max(1, Math.ceil(rows.length / PAGE)); F.pageNo = Math.min(F.pageNo, pages - 1);
      h = head(`<td class="cr-left" data-sort="date" rowspan="2">${t.h.app}</td><td class="cr-left" rowspan="2">${t.h.model}</td><td class="cr-left" rowspan="2">${t.h.status}</td>`, '');
      if (rows.length) h += `<tr class="rpt-section"><td class="cr-left"><b>${t.total}: ${int(rows.length)}</b></td><td></td><td></td>${figures(total, signed)}</tr>`;
      rows.slice(F.pageNo * PAGE, (F.pageNo + 1) * PAGE).forEach(x => {
        const a = x.a, model = a.only ? D.items[a.item] : D.items[a.lines[0][2]] + (a.lines.length > 1 ? ` +${a.lines.length - 1}` : '');
        h += `<tr class="${rowClass(a)}"><td class="cr-left cr-nw">${a.only ? '' : `<b>#${a.key}</b><br>`}${a.only ? a.date : a.cdate}</td><td class="cr-left">${esc(model || '—')}${a.doc ? `<br><small>№ ${esc(a.doc)}</small>` : ''}</td><td class="cr-left">${status(a)}</td>${figures(x, gapText)}</tr>`;
      });
      $('crPager').innerHTML = rows.length ? `<button type="button" class="cr-btn" data-page-step="-1">${t.prev}</button><span>${F.pageNo + 1} / ${pages} · ${int(rows.length)} ${t.rows}</span><button type="button" class="cr-btn" data-page-step="1">${t.next}</button>` : t.none;
    }
    $('crList').tBodies[0].innerHTML = h;
    renderOpen(list.length);
  }
  function renderBar() {
    const t = L(), X = F.task === 'exc', sd = F.side, m = listMonth(), opt = (v, l) => `<option value="${v}"${F.reason === v ? ' selected' : ''}>${l} (${int(count(sd, v, m))})</option>`;
    $('crListLead').innerHTML = X ? t.x.list : t.listLead;
    $('crBar').innerHTML = (X ? `<label class="cr-lab">${t.x.typeL}<select data-s="reason">${opt('x', t.x.all)}${['a', 'b'].map(g => `<optgroup label="${t.x[g][0]}">${opt('x' + g, t.x[g][0])}${EXC[g].map(k => opt('x' + k, t.x[k][0])).join('')}</optgroup>`).join('')}</select></label>` +
      `<div class="cr-lab">${t.x.sysL}${seg('side', [['any', t.x.any], ...ALL3.map(x => [x, NAME[x]])])}</div>` : `<label class="cr-lab">${t.reasonL}<select data-s="reason">${opt('all', t.rAll)}${opt('check', t.rCheck)}<optgroup label="${t.gCheck}">${CHECK.map(k => opt(k, rName(k))).join('')}</optgroup>` +
      `<optgroup label="${t.rOther}">${opt('pending', rName('pending'))}${opt('match', rName('match'))}${opt('nocrmcogs', t.rNoCogs)}</optgroup></select></label>`) +
      `<div class="cr-lab">${t.viewL}${seg('view', t.views)}</div>` +
      `<label class="cr-lab">${t.searchL}<input type="search" id="crQ" placeholder="${t.search}" value="${esc(F.q)}"></label>` +
      (sd !== 'any' && !X ? `<button type="button" class="cr-btn" id="crSideOff">${NAME[sd]} ✕</button>` : '') +
      (F.listMonth >= 0 ? `<button type="button" class="cr-btn" id="crMonthOff">${t.month}: ${D.periods[F.listMonth]} ✕</button>` : '') +
      `<button type="button" class="cr-btn" id="crXlsx">${t.excel}</button>`;
  }
  function renderTexts() {
    const t = L(), d = { asof: D.orisAsOf, rs: D.rsAsOf, gen: D.generatedAt }, X = F.task === 'exc', cg = F.task === 'cogs';
    const ids = ['crMainTitle', 'crWhyTitle', 'crMonthsTitle', 'crListTitle'].slice(X ? 1 : 0), heads = X ? [t.x.h1, t.x.h2, t.x.h3] : cg ? [t.c.h1, t.c.h2, t.c.h3, t.c.h4] : [t.h1, t.h2, t.h3, t.h4];
    const toc = X || cg ? heads.map((h, k) => [h, (X ? t.x : t.c).toc[k]]) : t.toc;
    [$('crMainTitle'), $('crMainLead'), $('crMain').closest('.report-card')].forEach(el => { el.style.display = X ? 'none' : ''; });
    $('crTitle').textContent = t.title;
    $('crNote').textContent = t.noteT[F.task] || t.note;
    $('crSys').innerHTML = t.sys(d).map(([n, s, w]) => `<div><b>${n}</b>${s}<small>${w}</small></div>`).join('');
    $('crMonthsLead').textContent = X ? t.x.months : t.monthsLead;
    $('crHowTitle').textContent = t.howT;
    const ledger = F.pay === 'all' && F.cat < 0, kind = cg ? 'cogs' : 'sale', shown = X ? 0 : sumM(B.o[kind].total), booked = X || !ledger ? 0 : bookedIn(kind);
    const how = t.how(ledger && !X, { period: periodText(), what: (cg ? t.cogsL : t.saleL).replace(/, ₾$/, ''), booked: n0(booked), shown: n0(shown), diff: signed(booked - shown) });
    $('crHow').innerHTML = (X ? [...t.x.how, how[1], how[4]] : how).map(s => `<li>${s}</li>`).join('');
    let box = $('tabToc-cogsrec');
    if (!box) { box = document.createElement('div'); box.className = 'tab-toc'; box.id = 'tabToc-cogsrec'; $('crSys').insertAdjacentElement('afterend', box); }
    box.innerHTML = `<div class="tab-toc-head">${t.tocHead}</div><div class="tab-toc-grid">${toc.map(([title, desc], k) => `<div class="tab-toc-card"><div class="tab-toc-title">${k + 1}. ${title}</div><div class="tab-toc-desc">${desc}</div><div class="tab-toc-links"><a href="#" data-tgo="${ids[k]}">${t.go}</a></div></div>`).join('')}</div>`;
    heads.forEach((title, k) => { const el = $(ids[k]); el.innerHTML = `${k + 1}. ${title} <a href="#" class="tab-top" data-tgo="tabToc-cogsrec">${t.top}</a>`; el.classList.add('tab-toc-target'); });
  }
  const bridges = () => { const B = {}; ['o', 'r'].forEach(sd => { B[sd] = { sale: bridge(sd, 'sale'), cogs: bridge(sd, 'cogs') }; }); return B; };
  let B = null;
  function render() {
    compute(); B = bridges();
    renderTexts(); renderTasks(B); renderControls(); if (F.task === 'exc') renderExc(); else { renderMain(B); renderWhy(B); }
    $('crWhy').classList.toggle('cr-x', F.task === 'exc'); renderMonths(B); renderBar(); renderList();
  }
  // What is open in the list, and folding it back: the strip's button, or a second click on the same reason, count or month
  const filtered = () => F.reason !== base() || F.side !== 'any' || F.listMonth >= 0;
  const srcOf = (reason, month, sd) => month >= 0 ? `td[data-cell="${sd}|${reason}|${month}"]` : `button[data-reason="${reason}"][data-sd="${sd}"]`;
  function renderOpen(n) {
    const t = L(), tree = F.view === 'tree' && F.open.size && !F.q, on = filtered();
    const name = { all: t.rAll, check: t.rCheck, nocrmcogs: t.rNoCogs, x: t.x.all }[F.reason] || (isX(F.reason) ? t.x[F.reason.slice(1)][0] : rName(F.reason));
    const what = on ? [name, F.side !== 'any' && NAME[F.side], F.listMonth >= 0 && D.periods[F.listMonth]].filter(Boolean).join(' · ') + ` (${int(n)})` : t.openCats;
    $('crOpen').hidden = !on && !tree;
    $('crOpen').innerHTML = `<span>${t.opened}: <b>${what}</b></span><button type="button" class="cr-btn" id="crFold">▴ ${t.fold}</button>`;
    page.querySelectorAll('.cr-on').forEach(x => x.classList.remove('cr-on'));
    const el = on && page.querySelector(srcOf(F.reason, F.listMonth, F.side));
    if (el) el.classList.add('cr-on');
  }
  function foldList() {
    const src = F.src;
    if (filtered()) F.view = F.back;
    Object.assign(F, { reason: base(), side: 'any', listMonth: -1, sort: 'big', pageNo: 0, q: '', src: '' });
    F.open.clear(); renderBar(); renderList();
    const el = (src && page.querySelector(src)) || $('crListTitle'), y = el.getBoundingClientRect();
    if (y.top < 0 || y.bottom > window.innerHeight) el.scrollIntoView({ block: 'center' });
  }
  const showList = (reason, month, sd) => {
    if (filtered() && F.reason === reason && F.side === sd && F.listMonth === month) { foldList(); return; }
    if (!filtered()) F.back = F.view;
    Object.assign(F, { reason, side: sd, listMonth: month, view: 'flat', sort: 'big', pageNo: 0, q: '', src: srcOf(reason, month, sd) });
    renderBar(); renderList(); $('crListTitle').scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  page.addEventListener('click', e => {
    const b = e.target.closest('button, td[data-cell], td[data-sort], tr[data-tree]');
    if (!b) return;
    const d = b.dataset;
    if (d.task) {
      if (d.task === F.task) return;
      F.task = d.task; Object.assign(F, { reason: base(), side: 'any', listMonth: -1, sort: 'big', view: 'tree', back: 'tree', pageNo: 0, q: '', src: '' }); F.open.clear(); F.months.clear(); render();
      const el = page.querySelector(`[data-task="${F.task}"]`); if (el) el.focus({ preventScroll: true });
    } else if (d.f) {
      F[d.f] = d.f === 'tol' ? +d.v : d.v; F.pageNo = 0;
      if (d.f === 'view' || d.f === 'side') { if (d.f === 'side') F.src = ''; renderBar(); renderList(); }
      else render();
    } else if (d.reason) showList(d.reason, -1, d.sd);
    else if (d.open) { F.months.has(d.open) ? F.months.delete(d.open) : F.months.add(d.open); renderMonths(B); }
    else if (d.cell) { const [sd, reason, m] = d.cell.split('|'); showList(reason, +m, sd); }
    else if (d.sort) { F.sort = d.sort; F.pageNo = 0; renderList(); }
    else if (d.tree) { F.open.has(d.tree) ? F.open.delete(d.tree) : F.open.add(d.tree); if (!filtered()) F.src = `tr[data-tree="${d.tree}"]`; renderList(); }
    else if (b.id === 'crWhole') { Object.assign(F, { from: 0, to: LAST, listMonth: -1, pageNo: 0 }); render(); }
    else if (b.id === 'crFold') foldList();
    else if (d.pageStep) { F.pageNo = Math.max(0, F.pageNo + +d.pageStep); renderList(); }
    else if (b.id === 'crCats') { F.allCats = !F.allCats; renderList(); }
    else if (b.id === 'crSideOff') { F.side = 'any'; F.pageNo = 0; renderBar(); renderList(); }
    else if (b.id === 'crMonthOff') { F.listMonth = -1; F.pageNo = 0; renderBar(); renderList(); }
    else if (b.id === 'crXlsx') excel(b);
  });
  page.addEventListener('change', e => {
    const s = e.target.dataset && e.target.dataset.s;
    if (!s) return;
    F.pageNo = 0;
    if (s === 'reason') { if (!filtered()) { F.back = F.view; F.src = ''; } F.reason = e.target.value; if (F.task !== 'exc') F.side = 'any'; renderBar(); renderList(); return; }
    F[s] = +e.target.value; F.listMonth = -1;
    if (F.from > F.to) F[s === 'from' ? 'to' : 'from'] = F[s];          // the other end follows, the period is never empty
    render();
    const el = page.querySelector(`#crCtl [data-s="${s}"]`); if (el) el.focus({ preventScroll: true });
  });
  let timer;
  page.addEventListener('input', e => {
    if (e.target.id !== 'crQ') return;
    clearTimeout(timer);
    timer = setTimeout(() => { const q = e.target.value.trim().toLowerCase(); if (!q !== !F.q) F.open.clear(); F.q = q; F.pageNo = 0; renderList(); }, 250);
  });

  function excelExc(sheet, r2) {
    const t = L(), x = t.x, ms = shownMonths(), pair = (sd, k, m) => { const [n, v] = excOf(sd, 'x' + k, m); return [n, r2(v)]; };
    sheet(x.h1, [[`${x.what} · ${t.period}: ${periodText()}`, ...ALL3.flatMap(sd => [`${NAME[sd]}: ${x.n}`, `${NAME[sd]}: ₾`])], ...['a', 'b'].flatMap(g => [g, ...EXC[g]].map(k => [(k === g ? '' : '   ') + `${x[k][0]} (${g === 'a' ? x.amtA : x.amtB})`, ...ALL3.flatMap(sd => pair(sd, k))]))], [66, ...new Array(6).fill(16)]);
    sheet(x.h2, [['', '', ...ms.map(m => D.periods[m]), t.total], ...['a', 'b'].flatMap(g => ALL3.flatMap(sd => [0, 1].map(j => [`${x[g][0]} · ${NAME[sd]}`, j ? (g === 'a' ? x.amtA : x.amtB) : x.n, ...ms.map(m => pair(sd, g, m)[j]), pair(sd, g, -1)[j]])))], [52, 24, ...ms.map(() => 13), 15]);
  }
  // Excel: main result, reasons and months for both systems, and every row of the current list with all three systems side by side
  function excel(btn) {
    const t = L();
    const lib = window.ExcelJS ? Promise.resolve() : new Promise((ok, no) => {
      const s = document.createElement('script'); s.src = 'https://cdnjs.cloudflare.com/ajax/libs/exceljs/4.4.0/exceljs.min.js'; s.onload = ok; s.onerror = no; document.head.appendChild(s);
    });
    btn.disabled = true;
    lib.then(() => {
      const wb = new window.ExcelJS.Workbook();
      const sheet = (name, rows, widths) => {
        const ws = wb.addWorksheet(name.slice(0, 31), { views: [{ state: 'frozen', ySplit: 1 }] });
        rows.forEach(r => ws.addRow(r));
        widths.forEach((w, i) => ws.getColumn(i + 1).width = w);
        ws.getRow(1).eachCell(c => { c.font = { bold: true, color: { argb: 'FFC2FF00' } }; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1A1A34' } }; c.alignment = { wrapText: true, vertical: 'middle' }; });
        ws.eachRow(r => r.eachCell(c => { if (typeof c.value === 'number' && c.value % 1 !== 0) c.numFmt = '#,##0.00'; }));
      };
      const r2 = v => Math.round(v * 100) / 100, X = F.task === 'exc', cg = F.task === 'cogs', kinds = [['sale', t.saleL], ['cogs', t.cogsL]].filter(k => KINDS().includes(k[0]));
      if (X) excelExc(sheet, r2);
      else sheet(cg ? t.c.h1.replace(':', '') : t.h1, [[`${t.period}: ${periodText()}`, 'CRM', 'Oris', 'RS.ge', 'Oris − CRM', 'RS.ge − CRM', 'Oris − RS.ge'], ...kinds.map(([k, l]) => { const c = sumM(B.o[k].crm), o = sumM(B.o[k].total), r = sumM(B.r[k].total); return [l, r2(c), r2(o), r2(r), r2(o - c), r2(r - c), r2(o - r)]; })], [32, 16, 16, 16, 16, 16, 16]);
      if (!X) ['o', 'r'].forEach(sd => {
        const x = NAME[sd], ms = shownMonths(), rows = [['', ...ms.map(m => D.periods[m]), t.total]];
        kinds.forEach(([k, l]) => { const X = B[sd][k], put = (n, arr) => rows.push([n, ...ms.map(m => r2(arr[m])), r2(sumM(arr))]);
          put(`${l} · CRM`, X.crm); REASONS.forEach(c => put('   ' + rName(c), X[c])); put(`${l} · ${x}`, X.total); });
        sheet(`CRM - ${x}`, rows, [46, ...ms.map(() => 13), 15]);
      });
      const cols = k => ['CRM', 'Oris', 'RS.ge', 'Oris − CRM', 'RS.ge − CRM'].map(c => `${k}: ${c}`);
      const plain = (a, sd) => a.only && !a[sd].has ? '' : rShort(a[sd].reason);
      const figs = (a, k) => { const q = k === 'cogs' && a.r.noCogs; return [r2(a[k]), r2(a.o[k]), q ? '?' : r2(a.r[k]), r2(a.o[k] - a[k]), q && a.only ? '?' : r2(a.r[k] - a[k])]; };   // no RS.ge cost: the whole CRM cost is the difference, as in the page's totals
      const notes = a => a.only ? [t.only[a.why] + (a.oid ? ` (#${a.oid})` : ''), alsoIn(a), a.r.noCogs && t.tNoRsU].filter(Boolean).join('; ') : [alsoIn(a), a.flags & 4 && t.weak, a.returned && t.sold(n0(a.gross.sale)), a.crmMissing && !a.returned && t.tNoCogs, a.r.noCogs && !(a.returned && a.r.reason === 'match') && (a.returned ? t.tNoRsU : t.tNoRs), a.flags & 2 && t.noVat].filter(Boolean).join('; ');
      const why = X ? [t.x.what] : [`${t.h.status} (Oris)`, `${t.h.status} (RS.ge)`];
      sheet(X ? t.x.h3 : t.h4, [[t.h.app, t.h.date, ...why, t.h.note, t.h.cat, t.h.model, t.h.doc, ...(cg ? [] : cols(t.sale)), ...cols(t.cogs)],
        ...listed().map(a => [a.only ? '' : a.key, a.only ? a.date : a.cdate, ...(X ? [excText(a, '; ')] : [plain(a, 'o'), plain(a, 'r')]), notes(a), a.only ? '' : [...new Set(a.lines.map(l => catName(l[1])))].join(', '), a.only ? D.items[a.item] : a.lines.map(l => D.items[l[2]]).join('; '), a.doc, ...(cg ? [] : figs(a, 'sale')), ...figs(a, 'cogs')])],
        [12, 12, ...(X ? [60] : [34, 34]), 34, 24, 56, 16, ...new Array(10).fill(16)]);
      return wb.xlsx.writeBuffer();
    }).then(buf => {
      const blob = new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
      const filename = 'Volta - ' + { all: 'Sales COGS reconciliation', exc: 'Sales COGS exceptions', cogs: 'COGS reconciliation' }[F.task] + (whole() ? '' : ` ${D.periods[F.from]}${F.from === F.to ? '' : '..' + D.periods[F.to]}`) + ' - ' + D.generatedAt + '.xlsx';
      const plain = () => { const u = URL.createObjectURL(blob), a = document.createElement('a'); a.href = u; a.download = filename; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 1000); };
      if (window.claude && window.claude.use) return window.claude.use('downloads').then(d => d ? d.save({ filename, data: blob }) : plain()).catch(plain);
      plain();
    }).catch(e => console.error(e)).finally(() => { btn.disabled = false; });
  }

  window.addEventListener('voltalang', render);
  render();
})();
