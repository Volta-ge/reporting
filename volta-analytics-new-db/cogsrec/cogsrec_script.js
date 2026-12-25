/* Finance > Sales/COGS Reconciliation: CRM sales and cost of goods (the Sales Monthly lines) against the Oris accounting copy and RS.ge (the revenue service).
   Four blocks: main result, why it does not match, by month, application list. Every application has ONE reason per comparison (reasonOf),
   and the same reason names are used in all blocks. CRM, Oris and RS.ge always stand side by side (no switch between systems). */
(function () {
  const D = COGSREC_JSON, page = document.getElementById('page-cogsrec');
  if (!page) return;
  const VAT = 1.18, PAGE = 100, TOP = 15, RECENT = 10;       // RECENT: 90% of sales are in Oris within 9 days
  const S_NO_ORIS = 3, S_ORIS_NOCOST = 2, S_REVERSED = 4, S_PENDING = 5, R_ADJ = 6;
  const $ = id => document.getElementById(id);
  const F = { pay: 'all', ret: 'with', vat: 'inc', tol: 0, month: -1, cat: -1, side: 'any', reason: 'all', listMonth: -1, q: '', view: 'tree', sort: 'big', pageNo: 0, open: new Set(), months: new Set(), allCats: false, src: '', back: 'tree' };
  // reasons in display order; the two groups under which they are shown
  const CHECK = ['noX', 'only', 'saleDiff', 'cogsDiff', 'noCogs', 'crmMissing', 'reversed', 'adj'], EXPLAINED = ['ret', 'pending', 'timing'];
  const REASONS = [...CHECK, ...EXPLAINED, 'match'];
  const lang = () => (window.__voltaLang || localStorage.getItem('voltaLang') || 'ka') === 'en' ? 'en' : 'ka';
  const L = () => T[lang()];
  const T = {
    ka: {
      title: 'გაყიდვებისა და თვითღირებულების შეჯერება',
      note: 'ეს ტაბი აჩვენებს, ემთხვევა თუ არა ჩვენი გაყიდვები და მათი თვითღირებულება სამ სისტემაში. თუ არ ემთხვევა, აქვე ჩანს რამდენით, რატომ და რომელ განაცხადებში.',
      sys: d => [['CRM', 'რა გავყიდეთ: ჩვენი გაყიდვების სისტემა.', `მონაცემები ${d.gen}`], ['Oris', 'რა გაატარა ბუღალტერიამ.', `ბოლო ასლი ${d.asof}`], ['RS.ge', 'რაზე გამოიწერა ზედნადები შემოსავლების სამსახურში.', `მონაცემები ${d.rs}`]],
      pay: 'გადახდა', payO: [['all', 'ყველა'], ['inst', 'განვადება'], ['single', 'ერთჯერადი']],
      ret: 'დაბრუნებული გაყიდვები', retO: [['with', 'ჩათვლით'], ['without', 'გარეშე']],
      vat: 'თანხები', vatO: [['inc', 'დღგ-ით'], ['exc', 'დღგ-ს გარეშე']],
      tol: 'დასაშვები სხვაობა', month: 'თვე', cat: 'კატეგორია', all: 'ყველა', total: 'სულ',
      sale: 'გაყიდვა', cogs: 'თვითღირებულება (COGS)', saleL: 'გაყიდვა, ₾', cogsL: 'თვითღირებულება (COGS), ₾', gap: 'სხვაობა',
      mainRows: { sale: 'გაყიდვა, ₾', cogs: 'თვითღირებულება (COGS), ₾', apps: 'განაცხადი, რომელიც სრულად ემთხვევა' }, of: 'სულ',
      mainLead: 'ფრჩხილებში წერია, რამდენი პროცენტია სხვაობა. პირველ ორ სხვაობაში პროცენტი CRM-ის თანხიდან ითვლება, ბოლოში (Oris − RS.ge) კი RS.ge-ის თანხიდან.', h1: 'მთავარი შედეგი', h2: 'რატომ არ ემთხვევა', h3: 'თვეების მიხედვით', h4: 'განაცხადების სია',
      whyLead: (o, r) => `გაყიდვებში სხვაობა CRM-თან Oris-ში ${o} ₾-ია, RS.ge-ზე ${r} ₾. ცხრილში ჩანს, რისგან შედგება ეს სხვაობები. მიზეზზე ან რაოდენობაზე დაჭერით შესაბამისი განაცხადები გაიხსნება.`,
      why: { r: 'მიზეზი', txt: 'რას ნიშნავს', n: 'რაოდენობა', sale: 'გაყიდვის სხვაობა, ₾', cogs: 'თვითღირებულების სხვაობა, ₾' },
      gCheck: 'გადასამოწმებელია', gExpl: 'ახსნილი სხვაობა', gAll: 'სულ სხვაობა', gTxt: { check: 'ამ ჩანაწერებს ხელით გადამოწმება სჭირდება.', expl: 'მიზეზი ცნობილია, შესწორება არ სჭირდება.', all: '' },
      monthsLead: 'სხვაობის სტრიქონზე დაჭერით გაიშლება მიზეზები თვეების მიხედვით. „+“ ნიშნავს, რომ CRM-ზე მეტია, „−“ — ნაკლები.',
      listLead: 'აქ ნახავთ კონკრეტულ განაცხადებს: CRM, Oris და RS.ge გვერდიგვერდ. აირჩიეთ მიზეზი ან მოძებნეთ ნომრით.',
      timingNote: 'აქ სიის ჯამი თვის უჯრას არ ემთხვევა და ეს შეცდომა არ არის. უჯრა ითვლის მხოლოდ იმ თანხას, რომელიც ამ თვიდან სხვა თვეში გადავიდა ან სხვა თვიდან აქ შემოვიდა. სიაში კი ყოველი განაცხადი მთლიანი თანხით წერია.',
      timingYear: 'აქ სიის ჯამი ზემოთ მოცემულ წლის ჯამს არ ემთხვევა და ეს შეცდომა არ არის. ერთი თვიდან მეორეში გადასული თანხები წლის ჯამში ერთმანეთს აბათილებს, სიაში კი ყოველი განაცხადი მთლიანი თანხით წერია.',
      timingOld: (m, o, r) => `${m} მოიცავს 2025 წლის დეკემბრის გაყიდვებსაც, რომლებიც 2026 წელს გატარდა (გაყიდვა: Oris ${o} ₾, RS.ge ${r} ₾). ისინი სიაში არ ჩანს.`, timingCell: p => `${p} თვის უჯრა`, timingTotal: 'წლის ჯამი',
      reasonL: 'მიზეზი', rAll: 'ყველაფერი', rCheck: 'ყველა გადასამოწმებელი', rNoCogs: 'გაყიდვა CRM-ში თვითღირებულების გარეშე', rOther: 'სხვა ჭრილი',
      viewL: 'დაჯგუფება', views: [['tree', 'კატეგორია და მოდელი'], ['flat', 'განაცხადები']], searchL: 'ძებნა', search: 'განაცხადი, მოდელი, დოკუმენტი', excel: '⬇ Excel',
      h: { name: 'კატეგორია / მოდელი / განაცხადი', app: 'განაცხადი', date: 'თარიღი', model: 'მოდელი', cat: 'კატეგორია', n: 'რაოდენობა', exc: 'გადასამოწმებელი', status: 'მიზეზი', doc: 'Oris / ზედნადების №', note: 'შენიშვნა' },
      moreCats: n => `ყველა კატეგორიის ჩვენება (${n})`, lessCats: 'მხოლოდ პირველი 15', opened: 'გახსნილია', fold: 'ჩაკეცვა', openCats: 'კატეგორიები და მოდელები',
      onlyCat: 'CRM-ს არ დაემთხვა', noRec: 'ჩანაწერი არ არის', alsoIn: 'სხვა თვეშიც არის გატარებული',
      // reason: [name in the reasons table, short name after "Oris:" / "RS.ge:" in the list, what it means]
      rs: {
        match: ['ემთხვევა', 'ემთხვევა', c => c.tol ? 'გაყიდვაც და თვითღირებულებაც ემთხვევა, სხვაობა 1%-ს არ აღემატება.' : 'გაყიდვაც და თვითღირებულებაც CRM-ის ტოლია.'],
        noX: ['CRM-შია, Oris-ს / RS.ge-ს არ დაემთხვა', 'არ დაემთხვა', () => 'CRM-ში გაყიდვა წერია, მეორე სისტემაში კი იმავე მყიდველზე, თანხითა და თარიღით ვერ მოიძებნა. შეიძლება გატარებული არ არის, ან სხვა თანხითაა.'],
        only: ['Oris-შია / RS.ge-ზეა, CRM-ს არ დაემთხვა', 'CRM-ს არ დაემთხვა', () => 'გაყიდვა გატარებულია ან ზედნადებია გამოწერილი, CRM-ში კი შესაბამისი ვერ მოიძებნა. ხშირად მყიდველი CRM-შიც არის, თანხა ან თარიღი კი სხვა.'],
        saleDiff: ['გაყიდვის თანხა განსხვავდება', 'გაყიდვის თანხა განსხვავდება', c => `გაყიდვა ორივეგანაა, მაგრამ თანხა სხვაა. ნაწილი მიახლოებითი კავშირია და შეიძლება სხვა გაყიდვას ეხებოდეს (Oris: ${c.weak.o}, RS.ge: ${c.weak.r}).`],
        cogsDiff: ['თვითღირებულება განსხვავდება', 'თვითღირებულება განსხვავდება', c => `გაყიდვის თანხა ემთხვევა, თვითღირებულება კი არა. აქედან 5 ₾-ზე ნაკლები სხვაობაა Oris-ში ${c.small.o}, RS.ge-ზე ${c.small.r} შემთხვევაში.`],
        noCogs: ['Oris-ში / RS.ge-ზე თვითღირებულება არ არის', 'თვითღირებულება არ არის', () => 'Oris-ში გაყიდვა თვითღირებულების გარეშეა გატარებული. RS.ge-ზე საქონლის შესყიდვის ფასი ვერ მოიძებნა.'],
        crmMissing: ['CRM-ში თვითღირებულება არ არის', 'CRM-ში თვითღირებულება არ არის', () => 'CRM-ში ველი ცარიელია ან აშკარად არასწორი თანხა წერია (მაგალითად, 1 ₾).'],
        reversed: ['Oris-ში / RS.ge-ზე დაბრუნებულია, CRM-ში არა', 'დაბრუნებულია, CRM-ში არა', () => 'დაბრუნება გაფორმებულია, CRM-ში კი გაყიდვა კვლავ ძალაშია ან მხოლოდ ნაწილია დაბრუნებული.'],
        adj: ['დაბრუნება ან კორექტირება გაყიდვის გარეშე', 'დაბრუნება ან კორექტირება', () => 'ცალკე ჩანაწერი, რომელსაც კონკრეტული გაყიდვა ვერ მოეძებნა.'],
        ret: ['დაბრუნებული გაყიდვა', 'დაბრუნებული გაყიდვა', () => 'CRM-ში დაბრუნებულია, მეორე სისტემაში კი ან არ გატარებულა, ან იქაც გაუქმდა. შეცდომა არ არის.'],
        pending: ['ახალი გაყიდვა, ჯერ არ ჩანს', 'ახალია, ჯერ არ ჩანს', () => `ბოლო ${RECENT} დღის გაყიდვა. Oris-ში გატარებას ჩვეულებრივ 9 დღემდე სჭირდება, ზედნადები კი შეიძლება ჯერ გამოწერილი არ არის.`],
        timing: ['სხვა თვეში გატარდა', 'სხვა თვეში გატარდა', c => `გაყიდვა ერთ თვეშია, გატარება ან ზედნადები მეორეში (Oris: ${c.n.o}, RS.ge: ${c.n.r} განაცხადი). წლის ჯამში რჩება მხოლოდ 2025 წლის გაყიდვები, რომლებიც 2026-ში გატარდა.`]
      },
      only: ['CRM-ში შეკვეთა სხვა სტატუსითაა', 'მყიდველი CRM-შია, თანხა ან თარიღი სხვაა', 'მყიდველი იურიდიული პირია', 'მყიდველის გაყიდვა CRM-ში არ არის', 'გაყიდვის გატარების გარეშე', 'მყიდველი მითითებული არ არის', ''],
      weak: 'მიახლოებითი კავშირი', noVat: 'მომწოდებელი დღგ-ს გარეშე', tRet: 'CRM-ში დაბრუნებულია', tNoCogs: 'CRM-ში თვითღირებულება არ არის', tNoRs: 'RS.ge-ში თვითღირებულება ვერ მოიძებნა: სხვაობა CRM-ის მთელი თვითღირებულებაა', tNoRsU: 'RS.ge-ში თვითღირებულება ვერ მოიძებნა, ამიტომ სხვაობა უცნობია',
      rows: 'ჩანაწერი', prev: '← წინა', next: 'შემდეგი →', none: 'ამ ფილტრით ჩანაწერი არ არის.',
      howT: 'როგორ არის დათვლილი',
      how: ledger => ['CRM-ის ციფრები იგივეა, რაც ტაბში „გაყიდვები თვეების მიხედვით“. თვე გაყიდვის თვეა; Oris-ისა და RS.ge-ის სტრიქონებში — გატარების ან ზედნადების თვე.',
        'CRM-სა და Oris-ს საერთო ნომერი არ აქვთ, ამიტომ გაყიდვა მყიდველის პირადი ნომრით, თანხითა და თარიღით უკავშირდება (45 დღემდე სხვაობა დასაშვებია; თუ თანხა ზუსტად ემთხვევა, გატარება გაყიდვიდან 120 დღემდე შეიძლება დაგვიანდეს). ზედნადები Oris-ის დოკუმენტის ნომრით იძებნება, ან იმავე წესით.',
        '„არ დაემთხვა“ ნიშნავს, რომ წყვილი ვერ მოიძებნა. ერთი და იგივე გაყიდვა შეიძლება ორივე მხარეს ცალ-ცალკე ჩანდეს, თუ თანხა ან თარიღი ძალიან განსხვავდება.',
        '„მიახლოებითი კავშირი“: მყიდველი და თარიღი ემთხვევა, თანხა კი 1%-ზე მეტით განსხვავდება.',
        'RS.ge თვითღირებულებას არ ინახავს. ის აქ გამოთვლილია: ზედნადების საქონელი × მომწოდებლის ბოლო ფასი გაყიდვამდე (თუ მანამდე შესყიდვა არ არის, მომდევნო 45 დღის პირველი ფასი).',
        `Oris თვითღირებულებას დღგ-ს გარეშე ინახავს. „დღგ-ით“ რეჟიმში ის 1.18-ზე მრავლდება (დღგ-ს გარეშე მომწოდებლების გარდა). ${ledger ? '„დღგ-ს გარეშე“ რეჟიმში ჯამი ზუსტად უდრის Oris-ის ბუღალტრულ ბრუნვას.' : 'არჩეული ფილტრის დროს ჩანაწერები, რომლებიც CRM-ს არ დაემთხვა, არ ჩანს.'}`,
        'დასაშვები სხვაობა 0% ნიშნავს, რომ მხოლოდ თეთრების დამრგვალებაა დაშვებული.',
        'რამდენიმე ნივთიან განაცხადში Oris-ისა და RS.ge-ის თანხა მოდელებზე პროპორციულად ნაწილდება.',
        'სიაში არ ჩანს 2025 წლის დეკემბრის გაყიდვები, რომლებიც 2026-ში გატარდა, ამიტომ სიის ჯამი მთავარ შედეგზე ამ თანხით ნაკლებია.'],
      toc: [['მთავარი შედეგი', 'CRM, Oris და RS.ge ერთ ცხრილში და სხვაობა თითოეულ წყვილს შორის.'], ['რატომ არ ემთხვევა', 'სხვაობა მიზეზებად დაშლილი.'], ['თვეების მიხედვით', 'იგივე ციფრები თვეების ჭრილში.'], ['განაცხადების სია', 'კონკრეტული განაცხადები და მოდელები.']],
      tocHead: 'რა არის ამ ტაბზე', go: 'გადასვლა', top: '↑ სარჩევი'
    },
    en: {
      title: 'Sales and COGS reconciliation',
      note: 'This tab shows whether our sales and their cost of goods agree in three systems. Where they do not, it shows by how much, why and in which applications.',
      sys: d => [['CRM', 'What we sold: our sales system.', `Data as of ${d.gen}`], ['Oris', 'What accounting booked.', `Latest copy ${d.asof}`], ['RS.ge', 'What waybills were issued at the revenue service.', `Data as of ${d.rs}`]],
      pay: 'Payment', payO: [['all', 'All'], ['inst', 'Instalment'], ['single', 'Single']],
      ret: 'Returned sales', retO: [['with', 'With'], ['without', 'Without']],
      vat: 'Amounts', vatO: [['inc', 'With VAT'], ['exc', 'Without VAT']],
      tol: 'Allowed difference', month: 'Month', cat: 'Category', all: 'All', total: 'Total',
      sale: 'Sales', cogs: 'Cost of goods (COGS)', saleL: 'Sales, ₾', cogsL: 'Cost of goods (COGS), ₾', gap: 'Difference',
      mainRows: { sale: 'Sales, ₾', cogs: 'Cost of goods (COGS), ₾', apps: 'Applications that match fully' }, of: 'Total',
      mainLead: 'The percentage in brackets shows how big the difference is. In the first two differences it is a share of the CRM amount, in the last one (Oris − RS.ge) a share of the RS.ge amount.', h1: 'Main result', h2: 'Why it does not match', h3: 'By month', h4: 'Application list',
      whyLead: (o, r) => `The sales difference from CRM is ${o} ₾ in Oris and ${r} ₾ in RS.ge. The table shows what these differences are made of. Click a reason or a count to open its applications.`,
      why: { r: 'Reason', txt: 'What it means', n: 'Count', sale: 'Sales difference, ₾', cogs: 'COGS difference, ₾' },
      gCheck: 'To check', gExpl: 'Explained', gAll: 'Total difference', gTxt: { check: 'These records need a manual check.', expl: 'The cause is known, nothing to correct.', all: '' },
      monthsLead: 'Click a difference line to open the reasons by month. "+" means more than in CRM, "−" less.',
      listLead: 'Individual applications, with CRM, Oris and RS.ge side by side. Choose a reason or search by number.',
      timingNote: 'Here the list total does not equal the month cell, and that is not an error. The cell counts only the amounts that moved from this month to another or came in from another month. The list shows each application with its full amount.',
      timingYear: 'Here the list total does not equal the year total above, and that is not an error. Amounts that moved from one month to another cancel out over the year, while the list shows each application with its full amount.',
      timingOld: (m, o, r) => `${m} also includes December 2025 sales booked in 2026 (sales: Oris ${o} GEL, RS.ge ${r} GEL). They are not in the list.`, timingCell: p => `The ${p} cell`, timingTotal: 'The year total',
      reasonL: 'Reason', rAll: 'Everything', rCheck: 'All to check', rNoCogs: 'CRM sales without cost of goods', rOther: 'Other view',
      viewL: 'Group by', views: [['tree', 'Category and model'], ['flat', 'Applications']], searchL: 'Search', search: 'Application, model, document', excel: '⬇ Excel',
      h: { name: 'Category / model / application', app: 'Application', date: 'Date', model: 'Model', cat: 'Category', n: 'Count', exc: 'To check', status: 'Reason', doc: 'Oris / waybill no.', note: 'Note' },
      moreCats: n => `Show all categories (${n})`, lessCats: 'Only the first 15', opened: 'Open', fold: 'Collapse', openCats: 'categories and models',
      onlyCat: 'No match in CRM', noRec: 'no record', alsoIn: 'also posted in',
      rs: {
        match: ['Matches', 'matches', c => c.tol ? 'Sales and cost agree within 1%.' : 'Sales and cost equal CRM.'],
        noX: ['In CRM, no match in Oris / RS.ge', 'no match', () => 'CRM has the sale; the other system has none with the same buyer, amount and date. It may not be booked, or booked with another amount.'],
        only: ['In Oris / RS.ge, no match in CRM', 'no match in CRM', () => 'The sale is booked or a waybill was issued, but no matching sale was found in CRM. Often the buyer is in CRM too and the amount or date differs.'],
        saleDiff: ['Sales amount differs', 'sales amount differs', c => `The sale is in both, with another amount. Some links are approximate and may point to another sale (Oris: ${c.weak.o}, RS.ge: ${c.weak.r}).`],
        cogsDiff: ['Cost of goods differs', 'cost of goods differs', c => `The sales amount agrees, the cost does not. The difference is under 5 ₾ in ${c.small.o} cases for Oris and ${c.small.r} for RS.ge.`],
        noCogs: ['No cost of goods in Oris / RS.ge', 'no cost of goods', () => 'Oris has the sale booked without its cost. RS.ge has no purchase price for the goods.'],
        crmMissing: ['No cost of goods in CRM', 'no cost of goods in CRM', () => 'The CRM field is empty or holds an obviously wrong amount (for example 1 ₾).'],
        reversed: ['Returned in Oris / RS.ge, not in CRM', 'returned, not in CRM', () => 'The return is recorded; in CRM the sale still stands or is only partly returned.'],
        adj: ['Return or correction without a sale', 'return or correction', () => 'A separate record with no sale found for it.'],
        ret: ['Returned sale', 'returned sale', () => 'Returned in CRM; in the other system it was either never booked or reversed too. Not an error.'],
        pending: ['New sale, not there yet', 'new, not there yet', () => `Sold in the last ${RECENT} days. Booking in Oris usually takes up to 9 days, and the waybill may not be issued yet.`],
        timing: ['Booked in another month', 'booked in another month', c => `Sold in one month, booked or waybilled in another (Oris: ${c.n.o}, RS.ge: ${c.n.r} applications). Over the year only 2025 sales booked in 2026 remain.`]
      },
      only: ['CRM order has another status', 'Buyer is in CRM, amount or date differs', 'Buyer is a company', 'Buyer has no such sale in CRM', 'No sale posting', 'No buyer recorded', ''],
      weak: 'approximate link', noVat: 'supplier without VAT', tRet: 'returned in CRM', tNoCogs: 'no cost in CRM', tNoRs: 'no cost found on RS.ge: the difference is the whole CRM cost', tNoRsU: 'no cost found on RS.ge, so the difference is unknown',
      rows: 'records', prev: '← Previous', next: 'Next →', none: 'Nothing matches this filter.',
      howT: 'How it is calculated',
      how: ledger => ['CRM figures are the same as in "Sales by month". The month is the sale month; on the Oris and RS.ge lines it is the booking or waybill month.',
        'CRM and Oris share no number, so a sale is linked by the buyer\'s ID, the amount and the date (up to 45 days apart; with an exact amount, booking may come up to 120 days after the sale). A waybill is found by the Oris document number, or in the same way.',
        '"No match" means no pair was found. One sale can appear separately on both sides if the amount or date is very different.',
        '"Approximate link": the buyer and date agree, the amount differs by more than 1%.',
        'RS.ge holds no cost of goods sold. It is calculated here: the goods on the waybill × the supplier\'s latest price before the sale (if there is none, the first price within the next 45 days).',
        `Oris keeps cost without VAT. With VAT it is multiplied by 1.18 (except suppliers without VAT). ${ledger ? 'Without VAT the total equals the Oris ledger turnover exactly.' : 'With this filter, records with no match in CRM are left out.'}`,
        'An allowed difference of 0% means only tetri rounding is accepted.',
        'In an application with several items the Oris and RS.ge amounts are split over the models proportionally.',
        'The list leaves out December 2025 sales booked in 2026, so its total is lower than the main result by that amount.'],
      toc: [['Main result', 'CRM, Oris and RS.ge in one table, with the difference between each pair.'], ['Why it does not match', 'The difference split into reasons.'], ['By month', 'The same figures month by month.'], ['Application list', 'Individual applications and models.']],
      tocHead: "What's on this tab", go: 'Go', top: '↑ Contents'
    }
  };
  const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const int = v => v.toLocaleString('en-US');
  const round = v => Math.sign(v) * Math.round(Math.abs(v));
  const n0 = v => { const r = round(v); return r === 0 ? '–' : (r < 0 ? '−' : '') + Math.abs(r).toLocaleString('en-US'); };
  const signed = v => { const r = round(v); return r === 0 ? '–' : (r > 0 ? '+' : '−') + Math.abs(r).toLocaleString('en-US'); };
  const gapText = v => Math.abs(v) >= 0.05 && Math.abs(v) < 10 ? (v > 0 ? '+' : '−') + Math.abs(v).toFixed(2) : signed(v);
  const sum1 = a => a.reduce((s, x) => s + x[1], 0);
  const NAME = { o: 'Oris', r: 'RS.ge' };
  const linesOf = D.rows.map(() => []);
  D.lines.forEach(l => linesOf[l[0]].push(l));
  // sales: CRM amounts include VAT; Oris keeps revenue (6 1) and VAT (3 3 30) apart, so "without VAT" is its own figure
  const salesK = () => F.vat === 'inc' ? 1 : 1 / VAT;
  const revOf = (rev, share) => rev.map(([m, gross, net]) => [m, (F.vat === 'inc' ? gross : net) * share]);
  const isRecent = (day, asOf) => (Date.parse(asOf) - Date.parse(day)) / 864e5 <= RECENT;

  // one application under the current filters -> null when filtered out. a.o / a.r = its Oris / RS.ge side: sale, cogs, months, reason
  function evalRow(i) {
    const r = D.rows[i], [per, key, single, st, flags, doc, , cdate, cost, rev, wb, rsc] = r;
    if (per < 0) return null;
    if (F.pay === 'inst' && single) return null;
    if (F.pay === 'single' && !single) return null;
    let lines = linesOf[i];
    if (F.cat >= 0) lines = lines.filter(l => l[1] === F.cat);
    if (!lines.length) return null;
    const keep = l => F.ret === 'without' && l[5] > 0 ? (l[5] - l[6]) / l[5] : 1;
    const share = lines.reduce((s, l) => s + l[7], 0);
    const salesAll = linesOf[i].reduce((s, l) => s + l[3], 0), salesSel = lines.reduce((s, l) => s + l[3], 0), sShare = salesAll ? salesSel / salesAll : share;
    const f = flags & 2 ? 1 : VAT, k = F.vat === 'inc' ? 1 : 1 / f, o = F.vat === 'inc' ? f : 1;
    const cogs = lines.reduce((s, l) => s + l[4] * keep(l), 0) * k, sale = lines.reduce((s, l) => s + l[3] * keep(l), 0) * salesK();
    const side = (s, c) => ({ sByM: s, cByM: c, sale: sum1(s), cogs: sum1(c) });
    const a = { i, per, key, flags, doc, cdate, lines, keep, share, salesSel, k, sale, cogs, returned: lines.every(l => l[5] > 0 && l[6] >= l[5]), crmMissing: !!(flags & 1),
      o: side(revOf(rev, sShare), cost.map(([m, v]) => [m, v * o * share])),
      r: side(wb.map(([m, v]) => [m, v * salesK() * sShare]), (rsc || []).map(([m, v]) => [m, v * k * share])) };
    const hasWb = !!(flags & 8);
    Object.assign(a.o, { none: st === S_NO_ORIS || st === S_PENDING, back: st === S_REVERSED, noCogs: st === S_ORIS_NOCOST, asOf: D.orisAsOf });
    Object.assign(a.r, { none: !hasWb, back: hasWb && !!(flags & 16) && Math.abs(a.r.sale) < 0.5, noCogs: hasWb && rsc === null, asOf: D.rsAsOf });
    if (F.ret === 'without' && Math.abs(sale) < 0.5 && Math.abs(a.o.sale) < 0.5 && Math.abs(a.o.cogs) < 0.5 && Math.abs(a.r.sale) < 0.5) return null;
    const qty = lines.reduce((s, l) => s + l[5], 0);
    // 0% = equal up to tetri rounding (Oris keeps cost net of VAT, so x 1.18 lands a few tetri off)
    const near = (x, y) => Math.abs(x - y) <= Math.max(0.05, 0.01 * qty, F.tol * Math.max(x, y));
    for (const x of [a.o, a.r]) {
      const crmGone = F.ret === 'without' && a.returned;          // returned, and returns are left out
      x.reason = x.none || x.back
        ? (crmGone ? 'match' : a.returned ? 'ret' : x.back ? 'reversed' : isRecent(cdate, x.asOf) ? 'pending' : 'noX')
        : crmGone ? 'saleDiff' : x.noCogs ? 'noCogs' : a.crmMissing ? 'crmMissing' : !near(sale, x.sale) ? 'saleDiff' : !near(cogs, x.cogs) ? 'cogsDiff' : 'match';
    }
    return a;
  }
  // a record of the books / of RS.ge with no CRM sale behind it
  function evalOnly(o, i) {
    const [mi, date, doc, , , item, why, oid, cost, rev, wb, rsc] = o;
    if (F.pay !== 'all' || F.cat >= 0) return null;
    const f = F.vat === 'inc' ? VAT : 1, reason = why === R_ADJ ? 'adj' : 'only';
    const in26 = x => x.filter(p => p[0] >= 0), side = (s, c) => { s = in26(s); c = in26(c); return { sByM: s, cByM: c, sale: sum1(s), cogs: sum1(c), reason, has: s.length + c.length > 0 }; };
    const a = { i, only: true, per: mi, date, doc, item, why, oid, sale: 0, cogs: 0, flags: 0,
      o: side(revOf(rev, 1), cost.map(([m, v]) => [m, v * f])),
      r: side(wb.map(([m, v]) => [m, v * salesK()]), (rsc || []).map(([m, v]) => [m, v / (F.vat === 'inc' ? 1 : VAT)])) };
    a.r.noCogs = wb.length > 0 && rsc === null;
    return a;
  }
  let apps = [], extra = [], others = [];
  function compute() {
    apps = D.rows.map((_, i) => evalRow(i)).filter(Boolean);
    // Dec 2025 sales: only what they post in 2026
    others = (F.pay === 'all' && F.cat < 0) ? D.rows.filter(r => r[0] < 0).map(r => ({
      o: { sByM: revOf(r[9], 1), cByM: r[8].map(([m, v]) => [m, v * (F.vat === 'inc' ? (r[4] & 2 ? 1 : VAT) : 1)]) },
      r: { sByM: r[10].map(([m, v]) => [m, v * salesK()]), cByM: (r[11] || []).map(([m, v]) => [m, v / (F.vat === 'inc' ? 1 : (r[4] & 2 ? 1 : VAT))]) } })) : [];
    extra = D.only.map(evalOnly).filter(Boolean);
  }

  // CRM -> the other system, by month: crm + every reason = total. sd: 'o' / 'r', kind: 'sale' / 'cogs'
  function bridge(sd, kind) {
    const n = D.periods.length, B = {}, by = kind === 'sale' ? 'sByM' : 'cByM';
    ['crm', ...REASONS, 'total'].forEach(k => B[k] = new Array(n).fill(0));
    apps.forEach(a => {
      const x = a[sd], m = a.per, gap = x[kind] - a[kind];
      B.crm[m] += a[kind];
      B[x.reason][m] += gap;
      let here = 0;
      x[by].forEach(([k, v]) => { if (k === m) here += v; else if (k >= 0) B.timing[k] += v; });
      B.timing[m] -= x[kind] - here;
    });
    others.forEach(a => a[sd][by].forEach(([k, v]) => { if (k >= 0) B.timing[k] += v; }));
    extra.forEach(a => a[sd][by].forEach(([k, v]) => { if (k >= 0) B[a[sd].reason][k] += v; }));
    for (let m = 0; m < n; m++) B.total[m] = B.crm[m] + REASONS.reduce((s, k) => s + B[k][m], 0);
    return B;
  }
  const shownMonths = () => D.periods.map((_, i) => i).filter(i => F.month < 0 || i === F.month);
  const sumM = arr => shownMonths().reduce((s, m) => s + arr[m], 0);
  const postings = x => x.sByM.concat(x.cByM);
  const elsewhere = (a, sd, m) => !a.only && postings(a[sd]).some(p => p[0] >= 0 && p[0] !== a.per && (m < 0 || p[0] === m || a.per === m));
  const inMonth = (a, sd, m) => m < 0 || (a.only ? postings(a[sd]).some(p => p[0] === m) : a.per === m);
  // reason filter: one reason, 'all', 'check' (everything to check), 'timing' and 'nocrmcogs' cut across the reasons
  function has(a, sd, reason, m) {
    if (a.only && !a[sd].has) return false;
    if (reason === 'timing') return elsewhere(a, sd, m);
    if (!inMonth(a, sd, m)) return false;
    return reason === 'all' ? true : reason === 'check' ? CHECK.includes(a[sd].reason) : reason === 'nocrmcogs' ? !!a.crmMissing : a[sd].reason === reason;
  }
  const SIDES = ['o', 'r'], hasAny = (a, sd, reason, m) => sd === 'any' ? has(a, 'o', reason, m) || has(a, 'r', reason, m) : has(a, sd, reason, m);
  const count = (sd, reason, m = F.month) => apps.concat(extra).filter(a => hasAny(a, sd, reason, m)).length;
  const toCheck = a => SIDES.some(sd => CHECK.includes(a[sd].reason) && (!a.only || a[sd].has));
  const listMonth = () => F.listMonth >= 0 ? F.listMonth : F.month;
  // a book / RS.ge document without a CRM sale can post in several months (a sale and its later reversal): with one month
  // chosen the list shows only that month's part, so its total equals the month cell; the other months are named beside it
  function monthPart(a, m) {
    if (!a.only || m < 0) return a;
    const cut = x => { const s = x.sByM.filter(p => p[0] === m), c = x.cByM.filter(p => p[0] === m); return { ...x, sByM: s, cByM: c, sale: sum1(s), cogs: sum1(c) }; };
    const also = [...new Set(SIDES.flatMap(sd => postings(a[sd]).map(p => p[0])))].filter(k => k !== m).sort((x, y) => x - y);
    return { ...a, o: cut(a.o), r: cut(a.r), also };
  }
  function listed() {
    const m = listMonth();
    return apps.concat(extra).filter(a => {
      if (!hasAny(a, F.side, F.reason, m)) return false;
      if (!F.q) return true;
      const t = a.only ? [a.doc, D.items[a.item], a.oid || ''] : [a.key, a.doc, ...a.lines.map(l => D.items[l[2]])];
      return t.join(' ').toLowerCase().includes(F.q);
    }).map(a => monthPart(a, m));
  }
  const catName = i => D.buckets[i] === 'Uncategorized' ? (lang() === 'en' ? 'Uncategorized' : 'კატეგორიის გარეშე') : D.buckets[i];
  const rName = k => L().rs[k][0], rShort = k => L().rs[k][1];
  const seg = (key, opts) => `<span class="cr-seg">${opts.map(([v, l]) => `<button type="button" data-f="${key}" data-v="${v}" aria-pressed="${String(F[key]) === String(v)}">${l}</button>`).join('')}</span>`;

  function renderControls() {
    const t = L(), cats = D.buckets.map((b, i) => [i, catName(i)]).sort((a, b) => a[1].localeCompare(b[1]));
    $('crCtl').innerHTML =
      `<label class="cr-lab">${t.month}<select data-s="month"><option value="-1">${t.all}</option>${D.periods.map((p, i) => `<option value="${i}"${F.month === i ? ' selected' : ''}>${p}</option>`).join('')}</select></label>` +
      `<label class="cr-lab">${t.cat}<select data-s="cat"><option value="-1">${t.all}</option>${cats.map(([i, l]) => `<option value="${i}"${F.cat === i ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></label>` +
      [['pay', t.pay, t.payO], ['ret', t.ret, t.retO], ['vat', t.vat, t.vatO], ['tol', t.tol, [[0, '0%'], [0.01, '1%']]]].map(([k, l, o]) => `<div class="cr-lab">${l}${seg(k, o)}</div>`).join('');
  }
  function renderMain(B) {
    const t = L(), row = kind => {
      const crm = sumM(B.o[kind].crm), v = SIDES.map(sd => sumM(B[sd][kind].total));
      const gap = (x, base) => { const d = x - base; return `<td>${signed(d)}${base && Math.round(d) ? ` <small>(${(p => p < 0.005 ? '<0.01' : (d < 0 ? '−' : '+') + p.toFixed(p < 0.05 ? 2 : 1))(Math.abs(d / base * 100)).replace('<', '&lt;')}%)</small>` : ''}</td>`; };   // % of the second system named in the header
      return `<tr class="rpt-plain"><td><b>${t.mainRows[kind]}</b></td><td>${n0(crm)}</td>${v.map(x => `<td>${n0(x)}</td>`).join('')}${v.map(x => gap(x, crm)).join('')}${gap(v[0], v[1])}</tr>`; };
    const all = apps.filter(a => inMonth(a, 'o', F.month)), ok = sd => { const n = all.filter(a => a[sd].reason === 'match').length; return `<td>${int(n)}${all.length ? ` <small>(${(n / all.length * 100).toFixed(1)}%)</small>` : ''}</td>`; };
    $('crMain').tBodies[0].innerHTML = `<tr class="rpt-colhead"><td></td><td>CRM</td><td>Oris</td><td>RS.ge</td><td>${t.gap}: Oris − CRM</td><td>${t.gap}: RS.ge − CRM</td><td>${t.gap}: Oris − RS.ge</td></tr>` +
      row('sale') + row('cogs') + `<tr class="rpt-section"><td>${t.mainRows.apps}</td><td>${t.of} ${int(all.length)}</td>${ok('o')}${ok('r')}<td></td><td></td><td></td></tr>`;
  }
  function renderWhy(B) {
    const t = L(), gapOf = sd => signed(sumM(B[sd].sale.total) - sumM(B[sd].sale.crm));
    $('crMainLead').textContent = t.mainLead; $('crWhyLead').textContent = t.whyLead(gapOf('o'), gapOf('r'));
    const per = fn => ({ o: int(fn('o')), r: int(fn('r')) }), hits = (sd, k) => apps.filter(a => has(a, sd, k, F.month));
    const info = { tol: F.tol, weak: per(sd => hits(sd, 'saleDiff').filter(a => a.flags & 4).length), small: per(sd => hits(sd, 'cogsDiff').filter(a => Math.abs(a[sd].cogs - a.cogs) < 5).length), n: per(sd => count(sd, 'timing')) };
    const cells = (ks, key) => SIDES.map(sd => {
      const n = ks.filter(k => k !== 'timing').reduce((x, k) => x + count(sd, k), 0), add = kind => ks.reduce((x, k) => x + sumM(B[sd][kind][k]), 0);
      return `<td class="cr-sep">${n ? (key ? `<button type="button" class="cr-link" data-reason="${key}" data-sd="${sd}">${int(n)}</button>` : int(n)) : '–'}</td><td>${signed(add('sale'))}</td><td>${signed(add('cogs'))}</td>`; }).join('');
    const line = k => SIDES.every(sd => !count(sd, k) && Math.abs(sumM(B[sd].sale[k])) < 0.5 && Math.abs(sumM(B[sd].cogs[k])) < 0.5) ? '' :
      `<tr class="${k === 'match' ? 'rpt-green' : 'rpt-plain'}"><td><button type="button" class="cr-link" data-reason="${k}" data-sd="any">${rName(k)}</button></td><td class="cr-txt">${t.rs[k][2](info)}</td>${cells([k], k)}</tr>`;
    const group = (label, ks, key) => `<tr class="${key === 'check' ? 'rpt-peach' : 'rpt-section'}"><td><b>${key === 'check' ? `<button type="button" class="cr-link" data-reason="check" data-sd="any">${label}</button>` : label}</b></td><td class="cr-txt">${t.gTxt[key]}</td>${cells(ks, key === 'check' ? 'check' : '')}</tr>`;
    const sub = `<td class="cr-sep">${t.why.n}</td><td>${t.why.sale}</td><td>${t.why.cogs}</td>`;
    $('crWhy').tBodies[0].innerHTML = `<tr class="rpt-colhead"><td rowspan="2">${t.why.r}</td><td class="cr-txt" rowspan="2">${t.why.txt}</td><td class="cr-grp cr-sep" colspan="3">Oris − CRM</td><td class="cr-grp cr-sep" colspan="3">RS.ge − CRM</td></tr><tr class="rpt-colhead">${sub}${sub}</tr>` +
      group(t.gCheck, CHECK, 'check') + CHECK.map(line).join('') + group(t.gExpl, EXPLAINED, 'expl') + EXPLAINED.map(line).join('') + line('match') + group(t.gAll, REASONS, 'all');
  }
  function renderMonths(B) {
    const t = L(), months = shownMonths(), cols = months.length + 2;
    let h = `<tr class="rpt-colhead"><td></td>${months.map(m => `<td>${D.periods[m]}</td>`).join('')}<td>${t.total}</td></tr>`;
    const tr = (cls, name, arr, fmt, cell) => `<tr class="${cls}"><td${cell ? ` data-cell="${cell}|-1"` : ''}>${name}</td>${months.map(m => `<td${cell ? ` data-cell="${cell}|${m}"` : ''}>${fmt(arr[m])}</td>`).join('')}<td${cell ? ` data-cell="${cell}|-1"` : ''}>${fmt(sumM(arr))}</td></tr>`;
    ['sale', 'cogs'].forEach(kind => {
      h += `<tr class="rpt-section"><td colspan="${cols}"><b>${kind === 'sale' ? t.saleL : t.cogsL}</b></td></tr>` + tr('rpt-plain', 'CRM', B.o[kind].crm, n0) + SIDES.map(sd => tr('rpt-plain', NAME[sd], B[sd][kind].total, n0)).join('');
      SIDES.forEach(sd => {
        const X = B[sd][kind], key = sd + kind, open = F.months.has(key);
        h += tr('rpt-peach', `<button type="button" class="cr-link" data-open="${key}" aria-expanded="${open}">${open ? '▾' : '▸'} ${t.gap}: ${NAME[sd]} − CRM</button>`, X.total.map((v, m) => v - X.crm[m]), signed);
        if (open) REASONS.filter(k => months.some(m => Math.abs(X[k][m]) >= 0.5)).forEach(k => { h += tr('rpt-plain cr-sub', rName(k), X[k], signed, `${sd}|${k}`); });
      });
    });
    $('crMonths').tBodies[0].innerHTML = h;
  }

  const gaps = x => [x.o - x.sale, x.r - x.sale, x.oc - x.cogs, x.noPrice && x.a.only ? 0 : x.rc - x.cogs], big = x => Math.max(...gaps(x).map(Math.abs));
  const tag = a => { const t = L(), g = l => `<span class="cr-tag">${l}</span>`, is = k => SIDES.some(sd => a[sd].reason === k);
    return (a.flags & 4 ? g(t.weak) : '') + (a.returned && !is('ret') ? g(t.tRet) : '') + (a.crmMissing && !is('crmMissing') ? g(t.tNoCogs) : '') + (a.flags & 2 ? g(t.noVat) : ''); };
  const alsoIn = a => a.also && a.also.length ? `${L().alsoIn}: ${a.also.map(k => D.periods[k]).join(', ')}` : '';
  const label = (a, sd) => a.only && !a[sd].has ? L().noRec : rShort(a[sd].reason);
  const status = a => { const o = label(a, 'o'), r = label(a, 'r');
    return (o === r ? `Oris, RS.ge: ${o}` : `Oris: ${o}<br>RS.ge: ${r}`) + (a.only ? (L().only[a.why] ? `<br>${L().only[a.why]}` : '') + (a.oid ? ` (#${a.oid})` : '') + (alsoIn(a) ? `<br>${alsoIn(a)}` : '') : tag(a)) + (a.r.noCogs ? `<br><small>${a.only ? L().tNoRsU : L().tNoRs}</small>` : ''); };
  const rowClass = a => SIDES.every(sd => a[sd].reason === 'match') ? 'rpt-green' : 'rpt-plain';
  // a list row: sales in CRM, Oris, RS.ge and the two gaps; then cost of goods the same way
  const figures = (x, fmt) => `<td class="cr-sep">${n0(x.sale)}</td><td>${n0(x.o)}</td><td>${n0(x.r)}</td><td>${fmt(x.o - x.sale)}</td><td>${fmt(x.r - x.sale)}</td>` +
    `<td class="cr-sep">${n0(x.cogs)}</td><td>${n0(x.oc)}</td><td>${x.noPrice ? '?' : n0(x.rc)}</td><td>${fmt(x.oc - x.cogs)}</td><td>${x.noPrice && x.a.only ? '?' : fmt(x.rc - x.cogs)}</td>`;
  const flat = a => ({ a, sale: a.sale, cogs: a.cogs, o: a.o.sale, r: a.r.sale, oc: a.o.cogs, rc: a.r.cogs, noPrice: a.r.noCogs });
  const FIG = ['sale', 'o', 'r', 'cogs', 'oc', 'rc'];
  function head(lead, tail) {
    const t = L(), s = k => F.view === 'flat' ? ` data-sort="${k}"` : '', sub = k => `<td class="cr-sep">CRM</td><td>Oris</td><td>RS.ge</td><td${s(k)}>Oris − CRM</td><td${s(k + 1)}>RS.ge − CRM</td>`;
    return `<tr class="rpt-colhead">${lead}<td class="cr-grp cr-sep" colspan="5">${t.saleL}</td><td class="cr-grp cr-sep" colspan="5">${t.cogsL}</td>${tail}</tr><tr class="rpt-colhead">${sub(0)}${sub(2)}</tr>`;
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
    const t = L(), list = listed(), rows = list.map(flat), total = {}, exc = list.filter(toCheck).length;
    FIG.forEach(k => { total[k] = rows.reduce((s, x) => s + x[k], 0); });
    let h = '';
    if (F.view === 'tree') {
      const cats = [...tree(list)].sort((a, b) => big(b[1]) - big(a[1])), cut = !F.allCats && !F.q && cats.length > TOP + 1;
      h = head(`<td class="cr-left" rowspan="2">${t.h.name}</td><td rowspan="2">${t.h.n}</td><td rowspan="2">${t.h.exc}</td>`, '');
      const group = (cls, key, name, g) => `<tr class="${cls}" data-tree="${key}">${name}<td>${int(g.apps.size)}</td><td>${g.exc.size ? int(g.exc.size) : '–'}</td>${figures(g, signed)}</tr>`;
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
            h += `<tr class="${rowClass(a)}"><td class="cr-left cr-l3" colspan="3"><b>${name}</b><br>${status(a)}</td>${figures(x, gapText)}</tr>`;
          });
        });
      });
      if (list.length) h += `<tr class="rpt-section"><td class="cr-left"><b>${t.total}</b></td><td>${int(list.length)}</td><td>${exc ? int(exc) : '–'}</td>${figures(total, signed)}</tr>`;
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
  // why the "booked in another month" list does not add up to the table above, for the month (or the year) chosen
  function timingNote() {
    const t = L(), m = listMonth(), old = sd => others.reduce((s, a) => s + a[sd].sByM.reduce((x, [k, v]) => x + (k >= 0 && (m < 0 || k === m) ? v : 0), 0), 0), o = old('o'), r = old('r');
    return (m < 0 ? t.timingYear : t.timingNote) + (Math.abs(o) + Math.abs(r) >= 1 ? ' ' + t.timingOld(m < 0 ? t.timingTotal : t.timingCell(D.periods[m]), int(Math.round(o)), int(Math.round(r))) : '');
  }
  function renderBar() {
    const t = L(), sd = F.side, m = listMonth(), opt = (v, l) => `<option value="${v}"${F.reason === v ? ' selected' : ''}>${l} (${int(count(sd, v, m))})</option>`;
    $('crListLead').innerHTML = F.reason === 'timing' ? `<b>${timingNote()}</b>` : t.listLead;
    $('crBar').innerHTML = `<label class="cr-lab">${t.reasonL}<select data-s="reason">${opt('all', t.rAll)}${opt('check', t.rCheck)}<optgroup label="${t.gCheck}">${CHECK.map(k => opt(k, rName(k))).join('')}</optgroup>` +
      `<optgroup label="${t.gExpl}">${EXPLAINED.map(k => opt(k, rName(k))).join('')}</optgroup><optgroup label="${t.rOther}">${opt('match', rName('match'))}${opt('nocrmcogs', t.rNoCogs)}</optgroup></select></label>` +
      `<div class="cr-lab">${t.viewL}${seg('view', t.views)}</div>` +
      `<label class="cr-lab">${t.searchL}<input type="search" id="crQ" placeholder="${t.search}" value="${esc(F.q)}"></label>` +
      (sd !== 'any' ? `<button type="button" class="cr-btn" id="crSideOff">${NAME[sd]} ✕</button>` : '') +
      (F.listMonth >= 0 ? `<button type="button" class="cr-btn" id="crMonthOff">${t.month}: ${D.periods[F.listMonth]} ✕</button>` : '') +
      `<button type="button" class="cr-btn" id="crXlsx">${t.excel}</button>`;
  }
  function renderTexts() {
    const t = L(), d = { asof: D.orisAsOf, rs: D.rsAsOf, gen: D.generatedAt }, ids = ['crMainTitle', 'crWhyTitle', 'crMonthsTitle', 'crListTitle'];
    $('crTitle').textContent = t.title;
    $('crNote').textContent = t.note;
    $('crSys').innerHTML = t.sys(d).map(([n, s, w]) => `<div><b>${n}</b>${s}<small>${w}</small></div>`).join('');
    $('crMonthsLead').textContent = t.monthsLead;
    $('crHowTitle').textContent = t.howT;
    $('crHow').innerHTML = t.how(F.pay === 'all' && F.cat < 0).map(s => `<li>${s}</li>`).join('');
    let box = $('tabToc-cogsrec');
    if (!box) { box = document.createElement('div'); box.className = 'tab-toc'; box.id = 'tabToc-cogsrec'; $('crSys').insertAdjacentElement('afterend', box); }
    box.innerHTML = `<div class="tab-toc-head">${t.tocHead}</div><div class="tab-toc-grid">${t.toc.map(([title, desc], k) => `<div class="tab-toc-card"><div class="tab-toc-title">${k + 1}. ${title}</div><div class="tab-toc-desc">${desc}</div><div class="tab-toc-links"><a href="#" data-tgo="${ids[k]}">${t.go}</a></div></div>`).join('')}</div>`;
    [t.h1, t.h2, t.h3, t.h4].forEach((title, k) => { const el = $(ids[k]); el.innerHTML = `${k + 1}. ${title} <a href="#" class="tab-top" data-tgo="tabToc-cogsrec">${t.top}</a>`; el.classList.add('tab-toc-target'); });
  }
  const bridges = () => { const B = {}; ['o', 'r'].forEach(sd => { B[sd] = { sale: bridge(sd, 'sale'), cogs: bridge(sd, 'cogs') }; }); return B; };
  let B = null;
  function render() {
    compute(); B = bridges();
    renderTexts(); renderControls(); renderMain(B); renderWhy(B); renderMonths(B); renderBar(); renderList();
  }
  // What is open in the list, and folding it back: the strip's button, or a second click on the same reason, count or month
  const filtered = () => F.reason !== 'all' || F.side !== 'any' || F.listMonth >= 0;
  const srcOf = (reason, month, sd) => month >= 0 ? `td[data-cell="${sd}|${reason}|${month}"]` : `button[data-reason="${reason}"][data-sd="${sd}"]`;
  function renderOpen(n) {
    const t = L(), tree = F.view === 'tree' && F.open.size && !F.q, on = filtered();
    const name = { all: t.rAll, check: t.rCheck, nocrmcogs: t.rNoCogs }[F.reason] || rName(F.reason);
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
    Object.assign(F, { reason: 'all', side: 'any', listMonth: -1, sort: 'big', pageNo: 0, q: '', src: '' });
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
    if (d.f) {
      F[d.f] = d.f === 'tol' ? +d.v : d.v; F.pageNo = 0;
      if (d.f === 'view') { renderBar(); renderList(); }
      else render();
    } else if (d.reason) showList(d.reason, -1, d.sd);
    else if (d.open) { F.months.has(d.open) ? F.months.delete(d.open) : F.months.add(d.open); renderMonths(B); }
    else if (d.cell) { const [sd, reason, m] = d.cell.split('|'); showList(reason, +m, sd); }
    else if (d.sort) { F.sort = d.sort; F.pageNo = 0; renderList(); }
    else if (d.tree) { F.open.has(d.tree) ? F.open.delete(d.tree) : F.open.add(d.tree); if (!filtered()) F.src = `tr[data-tree="${d.tree}"]`; renderList(); }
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
    if (s === 'reason') { if (!filtered()) { F.back = F.view; F.src = ''; } F.reason = e.target.value; F.side = 'any'; renderBar(); renderList(); return; }
    F[s] = +e.target.value; F.listMonth = -1; render();
  });
  let timer;
  page.addEventListener('input', e => {
    if (e.target.id !== 'crQ') return;
    clearTimeout(timer);
    timer = setTimeout(() => { const q = e.target.value.trim().toLowerCase(); if (!q !== !F.q) F.open.clear(); F.q = q; F.pageNo = 0; renderList(); }, 250);
  });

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
      const r2 = v => Math.round(v * 100) / 100, kinds = [['sale', t.saleL], ['cogs', t.cogsL]];
      sheet(t.h1, [['', 'CRM', 'Oris', 'RS.ge', 'Oris − CRM', 'RS.ge − CRM', 'Oris − RS.ge'], ...kinds.map(([k, l]) => { const c = sumM(B.o[k].crm), o = sumM(B.o[k].total), r = sumM(B.r[k].total); return [l, r2(c), r2(o), r2(r), r2(o - c), r2(r - c), r2(o - r)]; })], [32, 16, 16, 16, 16, 16, 16]);
      ['o', 'r'].forEach(sd => {
        const x = NAME[sd], ms = shownMonths(), rows = [['', ...ms.map(m => D.periods[m]), t.total]];
        kinds.forEach(([k, l]) => { const X = B[sd][k], put = (n, arr) => rows.push([n, ...ms.map(m => r2(arr[m])), r2(sumM(arr))]);
          put(`${l} · CRM`, X.crm); REASONS.forEach(c => put('   ' + rName(c), X[c])); put(`${l} · ${x}`, X.total); });
        sheet(`CRM - ${x}`, rows, [46, ...ms.map(() => 13), 15]);
      });
      const cols = k => ['CRM', 'Oris', 'RS.ge', 'Oris − CRM', 'RS.ge − CRM'].map(c => `${k}: ${c}`);
      const plain = (a, sd) => a.only && !a[sd].has ? '' : rShort(a[sd].reason);
      const figs = (a, k) => { const q = k === 'cogs' && a.r.noCogs; return [r2(a[k]), r2(a.o[k]), q ? '?' : r2(a.r[k]), r2(a.o[k] - a[k]), q && a.only ? '?' : r2(a.r[k] - a[k])]; };   // no RS.ge cost: the whole CRM cost is the difference, as in the page's totals
      const notes = a => a.only ? [t.only[a.why] + (a.oid ? ` (#${a.oid})` : ''), alsoIn(a), a.r.noCogs && t.tNoRsU].filter(Boolean).join('; ') : [a.flags & 4 && t.weak, a.returned && t.tRet, a.crmMissing && t.tNoCogs, a.r.noCogs && t.tNoRs, a.flags & 2 && t.noVat].filter(Boolean).join('; ');
      sheet(t.h4, [[t.h.app, t.h.date, `${t.h.status} (Oris)`, `${t.h.status} (RS.ge)`, t.h.note, t.h.cat, t.h.model, t.h.doc, ...cols(t.sale), ...cols(t.cogs)],
        ...listed().map(a => [a.only ? '' : a.key, a.only ? a.date : a.cdate, plain(a, 'o'), plain(a, 'r'), notes(a), a.only ? '' : [...new Set(a.lines.map(l => catName(l[1])))].join(', '), a.only ? D.items[a.item] : a.lines.map(l => D.items[l[2]]).join('; '), a.doc, ...figs(a, 'sale'), ...figs(a, 'cogs')])],
        [12, 12, 34, 34, 34, 24, 56, 16, ...new Array(10).fill(16)]);
      return wb.xlsx.writeBuffer();
    }).then(buf => {
      const blob = new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
      const filename = 'Volta - Sales COGS reconciliation - ' + D.generatedAt + '.xlsx';
      const plain = () => { const u = URL.createObjectURL(blob), a = document.createElement('a'); a.href = u; a.download = filename; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 1000); };
      if (window.claude && window.claude.use) return window.claude.use('downloads').then(d => d ? d.save({ filename, data: blob }) : plain()).catch(plain);
      plain();
    }).catch(e => console.error(e)).finally(() => { btn.disabled = false; });
  }

  window.addEventListener('voltalang', render);
  render();
})();
