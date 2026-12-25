/* Finance > Sales/COGS Reconciliation: CRM sales and cost of goods (the Sales Monthly lines) against the Oris accounting copy and RS.ge (the revenue service). */
(function () {
  const D = COGSREC_JSON, page = document.getElementById('page-cogsrec');
  if (!page) return;
  const VAT = 1.18, PAGE = 100;
  const S_FOUND = 0, S_CRM_MISSING = 1, S_ORIS_NOCOST = 2, S_NO_ORIS = 3, S_REVERSED = 4, S_PENDING = 5;
  const R_ADJ = 6;
  const $ = id => document.getElementById(id);
  const F = { pay: 'all', ret: 'with', vat: 'inc', tol: 0, month: -1, cat: -1, q: '', chip: 'all', line: null, view: 'tree', sort: 'big', pageNo: 0, open: new Set() };
  const state = () => window.__voltaLang || localStorage.getItem('voltaLang') || 'ka';
  const L = () => T[state() === 'en' ? 'en' : 'ka'];
  const T = {
    ka: {
      title: 'გაყიდვებისა და თვითღირებულების შეჯერება (CRM ↔ Oris ↔ RS.ge)',
      note: (d) => `CRM-ის გაყიდვები (იგივე სტრიქონები, რაც „გაყიდვები თვეების მიხედვით“-ში) შედარებულია Oris-ის ბუღალტრულ ასლთან და RS.ge-ის ზედნადებებთან. საერთო ნომერი CRM-სა და Oris-ს შორის არ არის: გაყიდვა დაკავშირებულია მყიდველის პირადი ნომრით, თანხითა და თარიღით (±45 დღე). Oris-ის ასლი არის ${d.asof}-ის მდგომარეობით, RS.ge — ${d.rs}-ის, CRM — ${d.gen}-ის. თვე = CRM-ის გაყიდვის თვე. თანხები ლარში.`,
      pay: 'გადახდა', payO: [['all', 'ყველა'], ['inst', 'განვადება'], ['single', 'ერთჯერადი']],
      ret: 'დაბრუნებები', retO: [['with', 'ჩათვლით'], ['without', 'გარეშე']],
      vat: 'თანხები', vatO: [['inc', 'დღგ-ით'], ['exc', 'დღგ-ს გარეშე']],
      tol: 'ემთხვევა, თუ სხვაობა ≤', month: 'თვე', cat: 'კატეგორია', all: 'ყველა',
      kSCrm: 'CRM-ის გაყიდვები', kSOris: 'Oris-ის გაყიდვები', kSDiff: 'გაყიდვების სხვაობა (Oris − CRM)', kCrm: 'CRM-ის თვითღირებულება', kOris: 'Oris-ის თვითღირებულება', kDiff: 'თვითღირებულების სხვაობა (Oris − CRM)', kMatch: 'თვითღირებულება ემთხვევა', kExc: 'გამონაკლისები (CRM ↔ Oris)', kSRs: 'RS.ge-ის გაყიდვები', kSRsDiff: 'გაყიდვების სხვაობა (RS.ge − CRM)', kRs: 'RS.ge-ის თვითღირებულება', kRsDiff: 'თვითღირებულების სხვაობა (RS.ge − CRM)',
      apps: 'განაცხადი', docs: 'დოკუმენტი', of: 'შედარებადიდან', inDiff: 'შეუსაბამო ფასიანის ჩათვლით',
      sales: 'გაყიდვების შეჯერება თვეების მიხედვით', sCorner: 'გაყიდვის თანხა, ₾', salesTag: 'გაყიდვის თანხა განსხვავდება',
      sLead: 'ამ ცხრილში ყველა რიცხვი გაყიდვის თანხაა. CRM-ის გაყიდვებს შუა სტრიქონები ემატება („+“) ან აკლდება („−“) და მიიღება Oris-ის გაყიდვები. Oris-ის ჩანაწერი CRM-ის გაყიდვასთან თანხითაც არის დაკავშირებული, ამიტომ დაკავშირებული წყვილების უმეტესობაში თანხები ზუსტად ემთხვევა და ძირითადი განსხვავება იმ ჩანაწერებშია, რომლებიც ერთმანეთს არ დაემთხვა. წყვილები, სადაც თანხა სხვაა, ნიშნით „გაყიდვის თანხა განსხვავდება“ ჩანს; მათი უმეტესობა „მიახლ.“ კავშირია და გადასამოწმებელია.',
      sb: { crm: 'CRM-ის გაყიდვები', noOris: '− გაყიდვა, რომელიც Oris-ს არ დაემთხვა', pending: '− გაყიდულია Oris-ის ასლის შემდეგ', reversed: '− Oris-ში დაბრუნებულია', diff: '± თანხის სხვაობა', timing: '± Oris-ში სხვა თვეში გატარდა', only: '+ Oris-ის გაყიდვა, რომელიც CRM-ს არ დაემთხვა', adj: '± დაბრუნებები და კორექტირებები, რომლებიც CRM-ს არ დაემთხვა', oris: 'Oris-ის გაყიდვები' },
      bridge: 'თვითღირებულების (COGS) შეჯერება თვეების მიხედვით', total: 'სულ', corner: 'თვითღირებულება (COGS), ₾',
      salesRs: 'გაყიდვების შეჯერება RS.ge-სთან', rsCorner: 'გაყიდვის თანხა, ₾', rsVs: 'სხვაობა: RS.ge − Oris',
      rsLead: 'RS.ge-ის გაყიდვები — ვოლტას გამოწერილი გაყიდვის ზედნადებები (გაუქმებულისა და შიდა გადაზიდვის გარეშე), დაბრუნების ზედნადებებით შემცირებული. ზედნადები განაცხადს ნომრით (Oris-ის დოკუმენტი) ან მყიდველის პირადი ნომრით, თანხითა და თარიღით უკავშირდება. ამ ცხრილში თვე ზედნადების თვეა.',
      sr: { crm: 'CRM-ის გაყიდვები', noWb: '− გაყიდვა, რომელსაც ზედნადები არ მოეძებნა', returned: '− ზედნადებით დაბრუნებულია', diff: '± თანხის სხვაობა', timing: '± ზედნადები სხვა თვეშია', only: '+ ზედნადები, რომელიც CRM-ს არ დაემთხვა', adj: '± დაბრუნების ზედნადებები, რომლებიც CRM-ს არ დაემთხვა', rs: 'RS.ge-ის გაყიდვები' },
      bridgeRs: 'თვითღირებულების შეჯერება RS.ge-სთან',
      rcLead: 'RS.ge გაყიდვის თვითღირებულებას არ ინახავს, ამიტომ აქ ის გამოთვლილია: გაყიდვის ზედნადებში ჩამოთვლილი საქონელი × იმავე საქონლის ბოლო შესყიდვის ფასი (მომწოდებლის ზედნადებიდან, გაყიდვის თარიღამდე; თუ მანამდე შესყიდვა არ არის — მომდევნო 45 დღის პირველი). საქონელი ემთხვევა ზუსტი სახელით, ან მოდელის კოდით. თუ ზედნადების რომელიმე საქონელს შესყიდვის ფასი არ ეძებნება (მაგ. ზოგი მეორადი ტელეფონი), ის განაცხადი ცალკე სტრიქონში გამოდის.',
      rb: { crm: 'CRM-ის თვითღირებულება', noWb: '− გაყიდვა, რომელსაც ზედნადები არ მოეძებნა', noPrice: '− საქონლის შესყიდვის ფასი RS.ge-ში არ მოიძებნა', returned: '− ზედნადებით დაბრუნებულია', crmMissing: '+ CRM-ში არ აქვს, RS.ge-ით გამოითვლება', diff: '± თვითღირებულების სხვაობა', timing: '± ზედნადები სხვა თვეშია', only: '+ ზედნადები, რომელიც CRM-ს არ დაემთხვა', adj: '± დაბრუნების ზედნადებები, რომლებიც CRM-ს არ დაემთხვა', rs: 'თვითღირებულება RS.ge-ის შესყიდვის ფასით' },
      noWbTag: 'ზედნადები არ არის', rsTag: 'RS.ge-ის თანხა განსხვავდება', toOris: 'Oris-თან', toRs: 'RS.ge-სთან',
      lead: 'ამ ცხრილში ყველა რიცხვი თვითღირებულებაა (COGS). ზედა სტრიქონს შუა სტრიქონები ემატება („+“) ან აკლდება („−“) და მიიღება ბოლო სტრიქონი; „±“ სტრიქონში ნიშანი თავად უჯრაშია.',
      colNote: 'სხვაობა ყოველთვის CRM-ს აკლდება (Oris − CRM, RS.ge − CRM): „+“ — იქ მეტია, „−“ — CRM-შია მეტი. „სტატუსი“ CRM ↔ Oris თვითღირებულების შედარებაა; გაყიდვის თანხისა და RS.ge-ის განსხვავება ცალკე ნიშნით ჩანს. „?“ — RS.ge-ში შესყიდვის ფასი არ მოიძებნა (ჯგუფის ჯამში არ შედის). სიის Oris-ის თანხებში არ შედის ის, რაც 2025 წლის დეკემბრის გაყიდვებზე 2026-ში გატარდა (ზედა ცხრილებში „სხვა თვეში გატარდა“).',
      b: { crm: 'CRM-ის თვითღირებულება', noOris: '− გაყიდვა, რომელიც Oris-ს არ დაემთხვა', pending: '− გაყიდულია Oris-ის ასლის შემდეგ', noCost: '− Oris-ში გაყიდვაა თვითღირებულების გარეშე', reversed: '± Oris-ში დაბრუნებულია', crmMissing: '+ CRM-ში არ აქვს, Oris-ში აქვს', diff: '± თვითღირებულების სხვაობა', timing: '± Oris-ში სხვა თვეში გატარდა', only: '+ Oris-ის თვითღირებულება, რომელიც CRM-ს არ დაემთხვა', adj: '± დაბრუნებები და კორექტირებები, რომლებიც CRM-ს არ დაემთხვა', oris: 'Oris-ის თვითღირებულება' },
      bridgeNote: (ok) => `უჯრაზე ან სტრიქონის დასახელებაზე დაჭერა ქვემოთ სიას ფილტრავს. ${ok ? '„დღგ-ს გარეშე“ რეჟიმში ბოლო სტრიქონი ზუსტად უდრის Oris-ის ბუღალტრულ ბრუნვას (ანგარიში 7 2).' : 'არჩეული ფილტრის დროს გატარებები, რომლებიც CRM-ს არ დაემთხვა, არ ჩანს, ამიტომ ბოლო სტრიქონი სრულ ბუღალტრულ ბრუნვას არ უდრის.'} „დღგ-ით“ რეჟიმში Oris-ის თანხა გამრავლებულია 1.18-ზე (იმ მომწოდებლების გარდა, ვისაც დღგ არ ერიცხება).`,
      list: 'დეტალები და გამონაკლისები',
      chips: [['exc', 'ყველა გამონაკლისი'], ['crmMissing', 'CRM-ში თვითღირებულება არ აქვს'], ['noOris', 'Oris-ს არ დაემთხვა'], ['noCost', 'Oris-ში თვითღირებულება არ აქვს'], ['only', 'CRM-ს არ დაემთხვა'], ['diff', 'თვითღირებულება განსხვავდება'], ['salesDiff', 'გაყიდვის თანხა განსხვავდება'], ['reversed', 'Oris-ში დაბრუნებული'], ['pending', 'ასლის შემდეგ'], ['noWb', 'ზედნადები არ მოეძებნა'], ['rsDiff', 'RS.ge-ის თანხა განსხვავდება'], ['match', 'ემთხვევა'], ['all', 'ყველაფერი']],
      views: [['tree', 'კატეგორია → მოდელი → განაცხადი'], ['flat', 'განაცხადების სია']],
      search: 'ძებნა: განაცხადი, მოდელი, დოკუმენტი…', excel: '⬇ Excel',
      h: { name: 'კატეგორია / მოდელი / განაცხადი', app: 'განაცხადი', date: 'თარიღი', model: 'მოდელი', cat: 'კატეგორია', n: 'განაცხადები / დოკ., ც', exc: 'მათგან გამონაკლისი, ც', status: 'სტატუსი', doc: 'Oris დოკ. / ზედნადები', sRs: 'გაყიდვა RS.ge-ში, ₾', sRsDiff: 'გაყიდვის სხვაობა (RS.ge − CRM), ₾', cRs: 'თვითღირებულება RS.ge-ით, ₾', cRsDiff: 'თვითღირებულების სხვაობა (RS.ge − CRM), ₾', gSales: 'გაყიდვა, ₾', gCogs: 'თვითღირებულება (COGS), ₾', diff: 'სხვაობა', sCrm: 'გაყიდვა CRM-ში, ₾', sOris: 'გაყიდვა Oris-ში, ₾', sDiff: 'გაყიდვის სხვაობა (Oris − CRM), ₾', cCrm: 'თვითღირებულება CRM-ში, ₾', cOris: 'თვითღირებულება Oris-ში, ₾', cDiff: 'თვითღირებულების სხვაობა (Oris − CRM), ₾' },
      onlyCat: 'CRM-ს არ დაემთხვა (Oris / RS.ge)',
      st: { match: 'ემთხვევა', diff: 'თვითღირებულება განსხვავდება', crmMissing: 'CRM-ში არ აქვს', noCost: 'Oris-ში არ აქვს', noOris: 'Oris-ს არ დაემთხვა', reversed: 'Oris-ში დაბრუნებული', pending: 'ასლის შემდეგ', only: 'CRM-ს არ დაემთხვა', rsOnly: 'ზედნადები CRM-სა და Oris-ს არ დაემთხვა', adj: 'კორექტირება' },
      why: ['CRM-ში შეკვეთა სხვა სტატუსითაა', 'მყიდველს CRM-ში გაყიდვა აქვს, თანხა ან თარიღი არ ემთხვევა', 'მყიდველი იურიდიული პირია', 'CRM-ში ამ მყიდველის შესაბამისი გაყიდვა არ არის', 'გაყიდვის გატარების გარეშე', 'მყიდველი მითითებული არ არის', 'დაბრუნება / კორექტირება'],
      weak: 'მიახლ.', negative: 'დაბრუნება მეტია გატარებულ თვითღირებულებაზე', noVat: 'დღგ-ს გარეშე მომწოდებელი', rows: 'სტრიქონი', prev: '← წინა', next: 'შემდეგი →', none: 'ამ ფილტრით ჩანაწერი არ არის.',
      listNote: '„მიახლ.“ — კავშირი მიახლოებითია (თანხა 1%-ზე მეტით განსხვავდება), გადასამოწმებელია. „არ დაემთხვა“ — მყიდველის პირადი ნომრით, თანხითა და თარიღით წყვილი ვერ მოიძებნა; ეს არ ნიშნავს, რომ ჩანაწერი აუცილებლად გაუტარებელია: შეიძლება სხვა თანხით, თარიღით ან მყიდველზე იყოს, და ბუღალტერთან გადასამოწმებელია. 0% — თანხები ემთხვევა თეთრების დამრგვალებამდე (ერთ ნივთზე 0.05 ₾-მდე). „CRM-ში არ აქვს“ — თვითღირებულება ცარიელია, ერთეულზე 1 ლარამდეა ან გასაყიდი ფასის 5%-ზე ნაკლებია. რამდენიმე ნივთიან განაცხადში Oris-ის თანხა მოდელებზე CRM-ის თვითღირებულების პროპორციით ნაწილდება.',
      toc: [['გაყიდვების შეჯერება თვეების მიხედვით', 'CRM-ის გაყიდვებიდან Oris-ისა და RS.ge-ის გაყიდვებამდე.', 'ცხრილი'], ['თვითღირებულების შეჯერება თვეების მიხედვით', 'CRM-ის თვითღირებულებიდან Oris-ისა და RS.ge-ის თვითღირებულებამდე.', 'ცხრილი'], ['დეტალები და გამონაკლისები', 'CRM, Oris და RS.ge გვერდიგვერდ: კატეგორია, მოდელი, განაცხადი.', 'სია']], tocHead: 'რა არის ამ ტაბზე — დააჭირე ბმულს რეპორტზე გადასასვლელად', top: '↑ სარჩევი'
    },
    en: {
      title: 'Sales and COGS reconciliation (CRM ↔ Oris ↔ RS.ge)',
      note: (d) => `CRM sales (the very lines of "Sales by month") against the Oris accounting copy and RS.ge waybills. CRM and Oris share no number: a sale is linked by the buyer's ID, the amount and the date (±45 days). Oris copy as of ${d.asof}, RS.ge as of ${d.rs}, CRM as of ${d.gen}. Month = CRM sale month. Amounts in GEL.`,
      pay: 'Payment', payO: [['all', 'All'], ['inst', 'Instalment'], ['single', 'Single']],
      ret: 'Returns', retO: [['with', 'With'], ['without', 'Without']],
      vat: 'Amounts', vatO: [['inc', 'With VAT'], ['exc', 'Without VAT']],
      tol: 'Matched if the gap ≤', month: 'Month', cat: 'Category', all: 'All',
      kSCrm: 'CRM sales', kSOris: 'Oris sales', kSDiff: 'Sales difference (Oris − CRM)', kCrm: 'CRM cost of goods', kOris: 'Oris cost of goods', kDiff: 'COGS difference (Oris − CRM)', kMatch: 'COGS matched', kExc: 'Exceptions (CRM ↔ Oris)', kSRs: 'RS.ge sales', kSRsDiff: 'Sales difference (RS.ge − CRM)', kRs: 'RS.ge cost of goods', kRsDiff: 'COGS difference (RS.ge − CRM)',
      apps: 'applications', docs: 'documents', of: 'of comparable', inDiff: 'including price differences',
      sales: 'Sales reconciliation by month', sCorner: 'Sales amount, ₾', salesTag: 'sales amount differs',
      sLead: 'Every figure in this table is a sales amount. The middle lines are added to ("+") or taken from ("−") CRM sales to give Oris sales. An Oris record is linked to a CRM sale by its amount too, so most linked pairs agree exactly and the main difference is in the records with no match. Pairs with another amount carry the tag "sales amount differs"; most are "approx." links worth checking.',
      sb: { crm: 'CRM sales', noOris: '− sale with no match in Oris', pending: '− sold after the Oris copy', reversed: '− reversed in Oris', diff: '± amount difference', timing: '± posted in Oris in another month', only: '+ Oris sales with no match in CRM', adj: '± returns and corrections with no match in CRM', oris: 'Oris sales' },
      bridge: 'Cost of goods (COGS) reconciliation by month', total: 'Total', corner: 'Cost of goods (COGS), ₾',
      salesRs: 'Sales reconciliation with RS.ge', rsCorner: 'Sales amount, ₾', rsVs: 'Difference: RS.ge − Oris',
      rsLead: 'RS.ge sales are the sales waybills Volta issued (cancelled and internal moves left out), less return waybills. A waybill is linked to an application by its number (the Oris document) or by the buyer’s ID, amount and date. In this table the month is the waybill month.',
      sr: { crm: 'CRM sales', noWb: '− sale with no waybill found', returned: '− returned by waybill', diff: '± amount difference', timing: '± waybill in another month', only: '+ waybills with no match in CRM', adj: '± return waybills with no match in CRM', rs: 'RS.ge sales' },
      bridgeRs: 'COGS reconciliation with RS.ge',
      rcLead: 'RS.ge holds no cost of goods sold, so it is calculated here: the goods listed on the sales waybill × the latest purchase price of the same goods (from the supplier’s waybill, up to the sale date; if there is none before it, the first one within 45 days after). Goods are matched by the exact name or the model code. If any goods on a waybill have no purchase price (e.g. some used phones), the application is shown on its own line.',
      rb: { crm: 'CRM cost of goods', noWb: '− sale with no waybill found', noPrice: '− no purchase price for the goods in RS.ge', returned: '− returned by waybill', crmMissing: '+ missing in CRM, priced from RS.ge', diff: '± cost difference', timing: '± waybill in another month', only: '+ waybills with no match in CRM', adj: '± return waybills with no match in CRM', rs: 'COGS at RS.ge purchase prices' },
      noWbTag: 'no waybill', rsTag: 'RS.ge amount differs', toOris: 'with Oris', toRs: 'with RS.ge',
      lead: 'Every figure in this table is cost of goods (COGS). The middle lines are added to ("+") or taken from ("−") the top line to give the bottom line; on a "±" line the sign is in the cell.',
      colNote: 'Every difference is taken against CRM (Oris − CRM, RS.ge − CRM): "+" means more there, "−" more in CRM. "Status" compares the CRM and Oris cost of goods; a different sales amount and RS.ge have their own tags. "?" — no purchase price in RS.ge (left out of group totals). The list leaves out what Oris posted in 2026 for December 2025 sales ("posted in another month" in the tables above).',
      b: { crm: 'CRM cost of goods', noOris: '− sale with no match in Oris', pending: '− sold after the Oris copy', noCost: '− sale in Oris without cost', reversed: '± reversed in Oris', crmMissing: '+ missing in CRM, recorded in Oris', diff: '± cost difference', timing: '± posted in Oris in another month', only: '+ Oris cost with no match in CRM', adj: '± returns and corrections with no match in CRM', oris: 'Oris cost of goods' },
      bridgeNote: (ok) => `Click a cell or a line name to filter the list below. ${ok ? 'Without VAT, the last line equals the Oris ledger turnover (account 7 2) exactly.' : 'With this filter, postings with no match in CRM are left out, so the last line is not the whole ledger turnover.'} With VAT, Oris amounts are multiplied by 1.18 (except suppliers without VAT).`,
      list: 'Details and exceptions',
      chips: [['exc', 'All exceptions'], ['crmMissing', 'No cost in CRM'], ['noOris', 'No match in Oris'], ['noCost', 'No cost in Oris'], ['only', 'No match in CRM'], ['diff', 'COGS differs'], ['salesDiff', 'Sales amount differs'], ['reversed', 'Reversed in Oris'], ['pending', 'After the copy'], ['noWb', 'No waybill'], ['rsDiff', 'RS.ge amount differs'], ['match', 'Matched'], ['all', 'Everything']],
      views: [['tree', 'Category → model → application'], ['flat', 'Application list']],
      search: 'Search: application, model, document…', excel: '⬇ Excel',
      h: { name: 'Category / model / application', app: 'Application', date: 'Date', model: 'Model', cat: 'Category', n: 'Applications / docs', exc: 'Of which exceptions', status: 'Status', doc: 'Oris doc. / waybill', sRs: 'Sales in RS.ge, ₾', sRsDiff: 'Sales difference (RS.ge − CRM), ₾', cRs: 'COGS per RS.ge, ₾', cRsDiff: 'COGS difference (RS.ge − CRM), ₾', gSales: 'Sales, ₾', gCogs: 'Cost of goods (COGS), ₾', diff: 'Difference', sCrm: 'Sales in CRM, ₾', sOris: 'Sales in Oris, ₾', sDiff: 'Sales difference (Oris − CRM), ₾', cCrm: 'COGS in CRM, ₾', cOris: 'COGS in Oris, ₾', cDiff: 'COGS difference (Oris − CRM), ₾' },
      onlyCat: 'No match in CRM (Oris / RS.ge)',
      st: { match: 'Matched', diff: 'COGS differs', crmMissing: 'Missing in CRM', noCost: 'Missing in Oris', noOris: 'No match in Oris', reversed: 'Reversed in Oris', pending: 'After the copy', only: 'No match in CRM', rsOnly: 'Waybill with no match in CRM or Oris', adj: 'Correction' },
      why: ['CRM order has another status', 'Buyer has a CRM sale, amount or date differs', 'Buyer is a company', 'No matching CRM sale for this buyer', 'No sale posting', 'No buyer recorded', 'Return / correction'],
      weak: 'approx.', negative: 'return exceeds the posted cost', noVat: 'supplier without VAT', rows: 'rows', prev: '← Previous', next: 'Next →', none: 'Nothing matches this filter.',
      listNote: '"approx." — an approximate link (the amounts differ by more than 1%), worth checking. "No match": no pair was found by the buyer’s ID, amount and date; the record is not necessarily missing (it may be booked with another amount, date or buyer) and is for the accountant to check. 0% — equal up to tetri rounding (to 0.05 GEL on one item). "Missing in CRM": the cost is empty, up to 1 GEL a unit or under 5% of the price. In a multi-item application the Oris cost is split over the models in proportion to CRM cost.',
      toc: [['Sales reconciliation by month', 'From CRM sales to Oris and RS.ge sales.', 'Table'], ['COGS reconciliation by month', 'From CRM cost of goods to Oris and RS.ge cost.', 'Table'], ['Details and exceptions', 'CRM, Oris and RS.ge side by side: category, model, application.', 'List']], tocHead: "What's on this tab — click a link to jump to the report", top: '↑ Contents'
    }
  };
  const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const n0 = v => { const r = Math.round(v); return r === 0 ? '–' : r.toLocaleString('en-US'); };
  const signed = v => { const r = Math.round(v); return r === 0 ? '–' : (r > 0 ? '+' : '−') + Math.abs(r).toLocaleString('en-US'); };

  const gapText = v => Math.abs(v) >= 0.05 && Math.abs(v) < 10 ? (v > 0 ? '+' : '−') + Math.abs(v).toFixed(2) : signed(v);
  const sum1 = a => a.reduce((s, x) => s + x[1], 0);
  const linesOf = D.rows.map(() => []);
  D.lines.forEach(l => linesOf[l[0]].push(l));
  // sales: CRM amounts include VAT; Oris keeps revenue (6 1) and VAT (3 3 30) apart, so "without VAT" is its own figure
  const salesK = () => F.vat === 'inc' ? 1 : 1 / VAT;
  const revOf = (rev, share) => rev.map(([m, gross, net]) => [m, (F.vat === 'inc' ? gross : net) * share]);

  // one application under the current filters -> null when filtered out
  function evalRow(i) {
    const r = D.rows[i], [per, key, single, st, flags, doc, odate, cdate, cost, rev, wb, rsc] = r;
    if (per < 0) return null;
    if (F.pay === 'inst' && single) return null;
    if (F.pay === 'single' && !single) return null;
    let lines = linesOf[i];
    if (F.cat >= 0) lines = lines.filter(l => l[1] === F.cat);
    if (!lines.length) return null;
    const keep = l => F.ret === 'without' && l[5] > 0 ? (l[5] - l[6]) / l[5] : 1;
    const share = lines.reduce((s, l) => s + l[7], 0);
    const salesAll = linesOf[i].reduce((s, l) => s + l[3], 0), salesSel = lines.reduce((s, l) => s + l[3], 0);
    const f = flags & 2 ? 1 : VAT, k = F.vat === 'inc' ? 1 : 1 / f, o = F.vat === 'inc' ? f : 1;
    const crm = lines.reduce((s, l) => s + l[4] * keep(l), 0) * k;
    const byM = cost.map(([m, v]) => [m, v * o * share]);
    const oris = sum1(byM);
    const sales = lines.reduce((s, l) => s + l[3] * keep(l), 0) * salesK();
    const sByM = revOf(rev, salesAll ? salesSel / salesAll : share);
    const oSales = sum1(sByM);
    // RS.ge: sales waybills of the application and the purchase cost of the goods they list (both include VAT)
    const hasWb = !!(flags & 8), noPrice = hasWb && rsc === null;
    const rsByM = wb.map(([m, v]) => [m, v * salesK() * (salesAll ? salesSel / salesAll : share)]);
    const rcByM = (rsc || []).map(([m, v]) => [m, v * k * share]);
    const rSales = sum1(rsByM), rCost = sum1(rcByM), returned = hasWb && Math.abs(rSales) < 0.5;
    const gone = F.ret === 'without' && lines.every(l => keep(l) === 0);
    if (gone && Math.abs(oris) < 0.5 && Math.abs(oSales) < 0.5 && Math.abs(rSales) < 0.5) return null;
    const qty = lines.reduce((s, l) => s + l[5], 0), allow = (a, b) => Math.max(Math.max(0.05, 0.01 * qty), F.tol * Math.max(a, b));
    let code;
    if (st === S_NO_ORIS) code = 'noOris';
    else if (st === S_PENDING) code = 'pending';
    else if (st === S_ORIS_NOCOST) code = 'noCost';
    else if (st === S_REVERSED) code = crm < 0.5 ? 'match' : 'reversed';
    else if (st === S_CRM_MISSING) code = 'crmMissing';
    // 0% = equal up to tetri rounding (Oris keeps cost net of VAT, so x 1.18 lands a few tetri off)
    else code = Math.abs(crm - oris) <= allow(crm, oris) ? 'match' : 'diff';
    const salesDiff = st !== S_NO_ORIS && st !== S_PENDING && st !== S_REVERSED && Math.abs(sales - oSales) > allow(sales, oSales);
    const rsDiff = hasWb && !returned && Math.abs(sales - rSales) > allow(sales, rSales);
    return { i, per, key, single, st, flags, doc, odate, cdate, code, crm, oris, byM, sales, oSales, sByM, salesDiff, salesSel, lines, keep, share, o, k,
      hasWb, noPrice, returned, rsDiff, rSales, rCost, rsByM, rcByM, crmMissing: !!(flags & 1) };
  }
  function evalOnly(o, i) {
    const [mi, date, doc, , , item, why, oid, cost, rev, wb, rsc] = o;
    if (F.pay !== 'all' || F.cat >= 0) return null;
    const f = F.vat === 'inc' ? VAT : 1, byM = cost.map(([m, v]) => [m, v * f]), sByM = revOf(rev, 1);
    const rsByM = wb.map(([m, v]) => [m, v * salesK()]), rcByM = (rsc || []).map(([m, v]) => [m, v / (F.vat === 'inc' ? 1 : VAT)]);
    const code = why === R_ADJ ? 'adj' : cost.length || rev.length ? 'only' : 'rsOnly';
    return { i, only: true, per: mi, date, doc, item, why, oid, code, crm: 0, oris: sum1(byM), byM, sales: 0, oSales: sum1(sByM), sByM,
      hasWb: wb.length > 0, noPrice: wb.length > 0 && rsc === null, rSales: sum1(rsByM), rCost: sum1(rcByM), rsByM, rcByM };
  }
  let apps = [], extra = [], others = [];
  function compute() {
    apps = D.rows.map((_, i) => evalRow(i)).filter(Boolean);
    // Dec 2025 sales: only what they post in 2026
    others = (F.pay === 'all' && F.cat < 0) ? D.rows.filter(r => r[0] < 0).map(r => ({ byM: r[8].map(([m, v]) => [m, v * (F.vat === 'inc' ? (r[4] & 2 ? 1 : VAT) : 1)]), sByM: revOf(r[9], 1),
      rsByM: r[10].map(([m, v]) => [m, v * salesK()]), rcByM: (r[11] || []).map(([m, v]) => [m, v / (F.vat === 'inc' ? 1 : (r[4] & 2 ? 1 : VAT))]) })) : [];
    extra = D.only.map(evalOnly).filter(Boolean);
  }

  // four bridges: the sales amount and the cost of goods, CRM -> Oris (s, c) and CRM -> RS.ge (rs, rc)
  const LINES = { s: ['crm', 'noOris', 'pending', 'reversed', 'diff', 'timing', 'only', 'adj', 'oris'],
    c: ['crm', 'noOris', 'pending', 'noCost', 'reversed', 'crmMissing', 'diff', 'timing', 'only', 'adj', 'oris'],
    rs: ['crm', 'noWb', 'returned', 'diff', 'timing', 'only', 'adj', 'rs'],
    rc: ['crm', 'noWb', 'noPrice', 'returned', 'crmMissing', 'diff', 'timing', 'only', 'adj', 'rs'] };
  const TOTAL = k => LINES[k][LINES[k].length - 1], isRs = k => k[0] === 'r';
  const SIDE = { s: { crm: a => a.sales, oth: a => a.oSales, byM: a => a.sByM }, c: { crm: a => a.crm, oth: a => a.oris, byM: a => a.byM },
    rs: { crm: a => a.sales, oth: a => a.rSales, byM: a => a.rsByM }, rc: { crm: a => a.crm, oth: a => a.rCost, byM: a => a.rcByM } };
  const namesOf = k => ({ s: L().sb, c: L().b, rs: L().sr, rc: L().rb })[k];
  function bridge(kind) {
    const n = D.periods.length, B = {}, side = SIDE[kind];
    LINES[kind].forEach(k => B[k] = new Array(n).fill(0));
    apps.forEach(a => {
      const m = a.per, crm = side.crm(a), oth = side.oth(a);
      B.crm[m] += crm;
      if (isRs(kind)) {
        if (!a.hasWb) B.noWb[m] -= crm;
        else if (kind === 'rc' && a.noPrice) B.noPrice[m] -= crm;
        else if (a.returned) B.returned[m] -= crm - oth;
        else if (kind === 'rc' && a.crmMissing) B.crmMissing[m] += oth - crm;
        else B.diff[m] += oth - crm;
      } else if (a.st === S_NO_ORIS) B.noOris[m] -= crm;
      else if (a.st === S_PENDING) B.pending[m] -= crm;
      else if (kind === 'c' && a.st === S_ORIS_NOCOST) B.noCost[m] -= crm;
      else if (a.st === S_REVERSED) B.reversed[m] -= crm - oth;
      else if (kind === 'c' && a.st === S_CRM_MISSING) B.crmMissing[m] += oth - crm;
      else B.diff[m] += oth - crm;
      let here = 0;
      side.byM(a).forEach(([k, v]) => { if (k === m) here += v; else if (k >= 0) B.timing[k] += v; });
      // "no cost" nets to zero over the months; whatever it posts is timing
      B.timing[m] -= (kind === 'c' && a.st === S_ORIS_NOCOST ? 0 : oth) - here;
    });
    others.forEach(a => side.byM(a).forEach(([k, v]) => { if (k >= 0) B.timing[k] += v; }));
    extra.forEach(a => side.byM(a).forEach(([k, v]) => { if (k >= 0) B[a.code === 'adj' ? 'adj' : 'only'][k] += v; }));
    for (let m = 0; m < n; m++) B[TOTAL(kind)][m] = LINES[kind].slice(0, -1).reduce((s, k) => s + B[k][m], 0);
    return B;
  }

  const EXC = ['crmMissing', 'noOris', 'noCost', 'only', 'diff', 'reversed'];
  const hit = (a, chip) => chip === 'all' ? true : chip === 'exc' ? EXC.includes(a.code) || a.crmMissing || a.salesDiff
    : chip === 'crmMissing' ? !!a.crmMissing : chip === 'salesDiff' ? !!a.salesDiff : chip === 'only' ? a.code === 'only' || a.code === 'rsOnly'
    : chip === 'noWb' ? !a.only && !a.hasWb : chip === 'rsDiff' ? !!a.rsDiff : a.code === chip;
  function matchesSearch(a) {
    if (!F.q) return true;
    const t = a.only ? [a.doc, D.items[a.item], a.oid || ''] : [a.key, a.doc, ...a.lines.map(l => D.items[l[2]])];
    return t.join(' ').toLowerCase().includes(F.q);
  }
  function listed() {
    const all = apps.concat(extra);
    return all.filter(a => {
      if (!matchesSearch(a)) return false;
      if (F.line) {       // a bridge cell
        const [kind, line] = F.line.split('|'), side = SIDE[kind], byM = side.byM(a), total = TOTAL(kind);
        const inMonth = F.month < 0 || a.per === F.month || (['timing', 'only', 'adj', total].includes(line) && byM.some(x => x[0] === F.month));
        if (!inMonth) return false;
        if (line === 'crm') return !a.only;
        if (line === total) return Math.abs(side.oth(a)) > 0.5;
        if (line === 'timing') return !a.only && byM.some(x => x[0] >= 0 && x[0] !== a.per && (F.month < 0 || x[0] === F.month || a.per === F.month));
        if (line === 'only' || line === 'adj') return !!a.only && (a.code === 'adj') === (line === 'adj') && Math.abs(side.oth(a)) > 0.5;
        if (a.only) return false;
        const gap = Math.abs(side.oth(a) - side.crm(a)) >= 0.5;
        if (isRs(kind)) {
          const group = !a.hasWb ? 'noWb' : kind === 'rc' && a.noPrice ? 'noPrice' : a.returned ? 'returned' : kind === 'rc' && a.crmMissing ? 'crmMissing' : 'diff';
          return group === line && (line !== 'diff' || gap);
        }
        if (line === 'diff') return (kind === 's' ? [S_FOUND, S_ORIS_NOCOST, S_CRM_MISSING].includes(a.st) : a.st === S_FOUND) && gap;
        return a.st === { noOris: S_NO_ORIS, pending: S_PENDING, noCost: S_ORIS_NOCOST, reversed: S_REVERSED, crmMissing: S_CRM_MISSING }[line];
      }
      if (F.month >= 0 && a.per !== F.month) return false;
      if (a.code === 'adj') return F.chip === 'all';
      return hit(a, F.chip);
    });
  }
  const gapS = a => a.oSales - a.sales, gapC = a => a.oris - a.crm;
  const big = a => Math.max(Math.abs(gapS(a)), Math.abs(gapC(a)));
  const catName = i => D.buckets[i] === 'Uncategorized' ? (state() === 'en' ? 'Uncategorized' : 'კატეგორიის გარეშე') : D.buckets[i];

  function renderControls() {
    const t = L();
    const seg = (key, opts) => `<span class="cr-seg">${opts.map(([v, l]) => `<button type="button" data-f="${key}" data-v="${v}" aria-pressed="${String(F[key]) === String(v)}">${l}</button>`).join('')}</span>`;
    const cats = D.buckets.map((b, i) => [i, catName(i)]).sort((a, b) => a[1].localeCompare(b[1]));
    $('crCtl').innerHTML =
      `<label class="cr-lab">${t.pay}${seg('pay', t.payO)}</label><label class="cr-lab">${t.ret}${seg('ret', t.retO)}</label>` +
      `<label class="cr-lab">${t.vat}${seg('vat', t.vatO)}</label><label class="cr-lab">${t.tol}${seg('tol', [[0, '0%'], [0.01, '1%']])}</label>` +
      `<label class="cr-lab">${t.month}<select data-s="month"><option value="-1">${t.all}</option>${D.periods.map((p, i) => `<option value="${i}"${F.month === i ? ' selected' : ''}>${p}</option>`).join('')}</select></label>` +
      `<label class="cr-lab">${t.cat}<select data-s="cat"><option value="-1">${t.all}</option>${cats.map(([i, l]) => `<option value="${i}"${F.cat === i ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></label>`;
  }
  const shownMonths = () => D.periods.map((_, i) => i).filter(i => F.month < 0 || i === F.month);
  function renderBridge(id, kind, B, oris) {
    const t = L(), months = shownMonths(), sum = a => months.reduce((s, m) => s + a[m], 0);
    const names = namesOf(kind), total = TOTAL(kind), end = k => k === 'crm' || k === total;
    const cls = k => end(k) ? 'rpt-section' : k === 'diff' ? 'rpt-plain' : 'rpt-peach';
    const shown = LINES[kind].filter(k => end(k) || months.some(m => Math.abs(B[k][m]) >= 0.5));
    let h = `<tr class="rpt-colhead"><td>${kind === 's' ? t.sCorner : kind === 'rs' ? t.rsCorner : t.corner}</td>${months.map(m => `<td>${D.periods[m]}</td>`).join('')}<td>${t.total}</td></tr>`;
    shown.forEach(k => {
      const fmt = end(k) ? n0 : signed;
      h += `<tr class="${cls(k)}"><td data-cell="${kind}|${k}|-1">${names[k]}</td>${months.map(m => `<td data-cell="${kind}|${k}|${m}">${fmt(B[k][m])}</td>`).join('')}<td data-cell="${kind}|${k}|-1">${fmt(sum(B[k]))}</td></tr>`;
    });
    if (oris) {            // RS.ge against Oris, month by month
      const d = oris.map((v, m) => B[total][m] - v);
      h += `<tr class="rpt-plain"><td>${t.rsVs}</td>${months.map(m => `<td>${signed(d[m])}</td>`).join('')}<td>${signed(sum(d))}</td></tr>`;
    }
    $(id).tBodies[0].innerHTML = h;
  }
  function renderKpis(S, B, RS, RC) {
    const t = L(), ms = shownMonths(), sum = (X, k) => ms.reduce((s, m) => s + X[k][m], 0);
    const inM = apps.filter(a => F.month < 0 || a.per === F.month), compared = inM.filter(a => a.code === 'match' || a.code === 'diff'), ok = inM.filter(a => a.code === 'match').length;
    const exc = inM.filter(a => hit(a, 'exc')).length, only = extra.filter(a => a.code === 'only' && (F.month < 0 || a.per === F.month));
    const kpi = (l, v, s) => `<div class="cr-kpi"><small>${l}</small><b>${v}</b><span>${s}</span></div>`;
    const vat = F.vat === 'inc' ? t.vatO[0][1] : t.vatO[1][1];
    const pct = (X, k = 'oris') => sum(X, 'crm') ? `${((sum(X, k) - sum(X, 'crm')) / sum(X, 'crm') * 100).toFixed(1)}%` : '';
    $('crKpis').innerHTML =
      kpi(t.kSCrm, n0(sum(S, 'crm')), `${inM.length.toLocaleString('en-US')} ${t.apps}`) +
      kpi(t.kSOris, n0(sum(S, 'oris')), vat) +
      kpi(t.kSRs, n0(sum(RS, 'rs')), vat) +
      kpi(t.kSDiff, signed(sum(S, 'oris') - sum(S, 'crm')), pct(S)) +
      kpi(t.kSRsDiff, signed(sum(RS, 'rs') - sum(RS, 'crm')), pct(RS, 'rs')) +
      kpi(t.kExc, (exc + only.length).toLocaleString('en-US'), `${exc.toLocaleString('en-US')} ${t.apps} + ${only.length.toLocaleString('en-US')} ${t.docs}`) +
      kpi(t.kCrm, n0(sum(B, 'crm')), `${inM.length.toLocaleString('en-US')} ${t.apps}`) +
      kpi(t.kOris, n0(sum(B, 'oris')), vat) +
      kpi(t.kRs, n0(sum(RC, 'rs')), vat) +
      kpi(t.kDiff, signed(sum(B, 'oris') - sum(B, 'crm')), pct(B)) +
      kpi(t.kRsDiff, signed(sum(RC, 'rs') - sum(RC, 'crm')), pct(RC, 'rs')) +
      kpi(t.kMatch, compared.length ? `${(ok / compared.length * 100).toFixed(1)}%` : '–', `${ok.toLocaleString('en-US')} ${t.of} ${compared.length.toLocaleString('en-US')}`);
  }
  const tag = a => { const t = L(); return (a.salesDiff ? `<span class="cr-tag">${t.salesTag}</span>` : '') + (!a.hasWb ? `<span class="cr-tag">${t.noWbTag}</span>` : a.rsDiff ? `<span class="cr-tag">${t.rsTag}</span>` : '') + (a.code === 'reversed' && a.oris < -1 ? `<span class="cr-tag">${t.negative}</span>` : '') + (a.flags & 4 ? `<span class="cr-tag">${t.weak}</span>` : '') + (a.flags & 2 ? `<span class="cr-tag">${t.noVat}</span>` : ''); };
  const status = a => { const t = L(); return t.st[a.code] + (a.crmMissing && a.code !== 'crmMissing' ? ' · ' + t.st.crmMissing : '') + (a.only ? ': ' + t.why[a.why] + (a.oid ? ` (#${a.oid})` : '') : tag(a)); };
  const rowClass = a => a.code === 'match' ? (a.salesDiff ? 'rpt-plain' : 'rpt-green') : a.code === 'diff' || a.code === 'pending' || a.code === 'adj' ? 'rpt-plain' : 'rpt-peach';
  // the two groups of figures of a list row: sales (CRM, Oris, RS.ge, the two gaps), then cost of goods the same way
  const figures = (x, fmtGap) => `<td class="cr-sep">${n0(x.sales)}</td><td>${n0(x.oSales)}</td><td>${n0(x.rSales)}</td><td>${fmtGap(x.oSales - x.sales)}</td><td>${fmtGap(x.rSales - x.sales)}</td>` +
    `<td class="cr-sep">${n0(x.crm)}</td><td>${n0(x.oris)}</td><td>${x.noPrice ? '?' : n0(x.rCost)}</td><td>${fmtGap(x.oris - x.crm)}</td><td>${x.noPrice ? '?' : fmtGap(x.rCost - x.crm)}</td>`;
  function head(lead, tail, sortable) {
    const h = L().h, s = k => sortable ? ` data-sort="${k}"` : '';
    const sub = (a, b) => `<td class="cr-sep">CRM</td><td>Oris</td><td>RS.ge</td><td${s(a)}>Oris − CRM</td><td${s(b)}>RS.ge − CRM</td>`;
    return `<tr class="rpt-colhead">${lead}<td class="cr-grp cr-sep" colspan="5">${h.gSales}</td><td class="cr-grp cr-sep" colspan="5">${h.gCogs}</td>${tail}</tr>` +
      `<tr class="rpt-colhead">${sub('sdiff', 'srs')}${sub('cdiff', 'crs')}</tr>`;
  }

  // Category -> model -> application: every line of a listed application (the Oris amounts split by the line's share)
  function tree(list) {
    const cats = new Map();
    const blank = () => ({ sales: 0, oSales: 0, rSales: 0, crm: 0, oris: 0, rCost: 0, apps: new Set(), exc: new Set() });
    const add = (cat, model, leaf) => {
      let c = cats.get(cat); if (!c) cats.set(cat, c = { ...blank(), models: new Map() });
      let m = c.models.get(model); if (!m) c.models.set(model, m = { ...blank(), leaves: [] });
      for (const g of [c, m]) { g.sales += leaf.sales; g.oSales += leaf.oSales; g.crm += leaf.crm; g.oris += leaf.oris; g.rSales += leaf.rSales; g.rCost += leaf.rCost; g.apps.add(leaf.id); if (leaf.exc) g.exc.add(leaf.id); }
      m.leaves.push(leaf);
    };
    list.forEach(a => {
      if (a.only) { add(-2, a.item, { id: 'd' + a.i, a, sales: 0, oSales: a.oSales, rSales: a.rSales, crm: 0, oris: a.oris, rCost: a.rCost, noPrice: a.noPrice, exc: a.code === 'only' }); return; }
      a.lines.forEach(l => {
        const sh = a.share ? l[7] / a.share : 0, sold = a.salesSel ? l[3] / a.salesSel : sh;
        add(l[1], l[2], { id: 'a' + a.i, a, sales: l[3] * a.keep(l) * salesK(), oSales: a.oSales * sold, rSales: a.rSales * sold, crm: l[4] * a.keep(l) * a.k, oris: a.oris * sh, rCost: a.rCost * sh, noPrice: a.noPrice, exc: hit(a, 'exc') });
      });
    });
    return cats;
  }
  function renderList() {
    const t = L(), list = listed(), q = $('crList').tBodies[0];
    let h = '';
    if (F.view === 'tree') {
      const cats = tree(list);
      h = head(`<td class="cr-left" rowspan="2">${t.h.name}</td><td class="cr-left" rowspan="2">${t.h.status}</td><td rowspan="2">${t.h.n}</td>`, `<td class="cr-sep" rowspan="2">${t.h.exc}</td>`, false);
      const group = (cls, key, label, g) => `<tr class="${cls}" data-tree="${key}">${label}<td></td><td>${g.apps.size.toLocaleString('en-US')}</td>${figures(g, signed)}<td class="cr-sep">${g.exc.size || '–'}</td></tr>`;
      [...cats].sort((a, b) => big(b[1]) - big(a[1])).forEach(([ci, c]) => {
        const ck = 'c' + ci, co = F.open.has(ck) || !!F.q;
        h += group('rpt-section', ck, `<td>${co ? '▾' : '▸'} ${esc(ci === -2 ? t.onlyCat : catName(ci))}</td>`, c);
        if (!co) return;
        [...c.models].sort((a, b) => big(b[1]) - big(a[1])).forEach(([mi, m]) => {
          const mk = ck + ':' + mi, mo = F.open.has(mk) || !!F.q;
          h += group('rpt-plain', mk, `<td class="cr-l2">${mo ? '▾' : '▸'} ${esc(D.items[mi] || '—')}</td>`, m);
          if (!mo) return;
          m.leaves.sort((a, b) => big(b) - big(a)).forEach(x => {
            const a = x.a, label = a.only ? `${a.date} · ${a.code === 'rsOnly' ? 'RS.ge' : 'Oris'} ${esc(a.doc)}` : `#${a.key} · ${a.cdate}${a.doc ? ' · Oris ' + esc(a.doc) : ''}`;
            h += `<tr class="${rowClass(a)}"><td class="cr-l3">${label}</td><td>${status(a)}</td><td>1</td>${figures(x, gapText)}<td class="cr-sep"></td></tr>`;
          });
        });
      });
      $('crPager').textContent = list.length ? `${list.length.toLocaleString('en-US')} ${t.rows}` : t.none;
    } else {
      const rsView = F.chip === 'noWb' || F.chip === 'rsDiff' || (F.line && F.line[0] === 'r');
      const key = F.sort === 'sdiff' ? a => Math.abs(gapS(a)) : F.sort === 'cdiff' ? a => Math.abs(gapC(a))
        : F.sort === 'srs' ? a => Math.abs(a.rSales - a.sales) : F.sort === 'crs' ? a => a.noPrice ? -1 : Math.abs(a.rCost - a.crm)
        : rsView ? a => Math.abs(a.rSales - a.sales) : big;
      list.sort(F.sort === 'date' ? (a, b) => String(a.only ? a.date : a.cdate).localeCompare(String(b.only ? b.date : b.cdate)) : (a, b) => key(b) - key(a));
      const total = list.length, pages = Math.max(1, Math.ceil(total / PAGE)); F.pageNo = Math.min(F.pageNo, pages - 1);
      h = head(`<td class="cr-left" rowspan="2">${t.h.app}</td><td class="cr-left" rowspan="2">${t.h.status}</td><td data-sort="date" rowspan="2">${t.h.date}</td><td rowspan="2">${t.h.model}</td><td rowspan="2">${t.h.doc}</td>`, '', true);
      list.slice(F.pageNo * PAGE, (F.pageNo + 1) * PAGE).forEach(a => {
        const model = a.only ? D.items[a.item] : D.items[a.lines[0][2]] + (a.lines.length > 1 ? ` +${a.lines.length - 1}` : '');
        h += `<tr class="${rowClass(a)}"><td>${a.only ? '—' : '#' + a.key}</td><td>${status(a)}</td><td class="cr-nw">${a.only ? a.date : a.cdate}</td><td>${esc(model || '—')}</td><td>${esc(a.doc || '—')}</td>${figures(a, gapText)}</tr>`;
      });
      $('crPager').innerHTML = total ? `<button type="button" class="cr-btn" data-page-step="-1">${t.prev}</button><span>${F.pageNo + 1} / ${pages} · ${total.toLocaleString('en-US')} ${t.rows}</span><button type="button" class="cr-btn" data-page-step="1">${t.next}</button>` : t.none;
    }
    q.innerHTML = h;
  }
  function renderChips() {
    const t = L(), [kind, line] = (F.line || '').split('|');
    $('crChips').innerHTML = t.chips.map(([v, l]) => `<button type="button" data-chip="${v}" aria-pressed="${!F.line && F.chip === v}">${l}</button>`).join('') +
      (F.line ? `<button type="button" data-chip="clear" aria-pressed="true">${namesOf(kind)[line]}${isRs(kind) ? ' (RS.ge)' : ''} ✕</button>` : '');
  }
  function renderBar() {
    const t = L();
    $('crBar').innerHTML = `<span class="cr-seg">${t.views.map(([v, l]) => `<button type="button" data-f="view" data-v="${v}" aria-pressed="${F.view === v}">${l}</button>`).join('')}</span>` +
      `<input type="search" id="crQ" placeholder="${t.search}" value="${esc(F.q)}" aria-label="${t.search}"><button type="button" class="cr-btn" id="crXlsx">${t.excel}</button>`;
  }
  function toc() {
    const t = L(), ids = ['crSalesTitle', 'crBridgeTitle', 'crListTitle'];
    let box = $('tabToc-cogsrec');
    if (!box) { box = document.createElement('div'); box.className = 'tab-toc'; box.id = 'tabToc-cogsrec'; $('crNote').insertAdjacentElement('afterend', box); }
    const rsIds = ['crSalesRsTitle', 'crBridgeRsTitle'], link = (target, label) => `<a href="#" data-tgo="${target}">${label}</a>`;
    const card = (k, target) => { const [title, desc, label] = t.toc[k], links = k < 2 ? link(target, t.toOris) + link(rsIds[k], t.toRs) : link(target, label);
      return `<div class="tab-toc-card"><div class="tab-toc-title">${k + 1}. ${title}</div><div class="tab-toc-desc">${desc}</div><div class="tab-toc-links">${links}</div></div>`; };
    box.innerHTML = `<div class="tab-toc-head">${t.tocHead}</div><div class="tab-toc-grid">${ids.map((id, k) => card(k, id)).join('')}</div>`;
    const top = ` <a href="#" class="tab-top" data-tgo="tabToc-cogsrec">${t.top}</a>`;
    [t.sales + ' (CRM → Oris)', t.bridge + ' (CRM → Oris)', t.list, t.salesRs + ' (CRM → RS.ge)', t.bridgeRs + ' (CRM → RS.ge)']
      .forEach((title, k) => { const el = $(ids.concat(rsIds)[k]); el.innerHTML = title + top; el.classList.add('tab-toc-target'); });
  }
  function render(withControls) {
    const t = L();
    compute();
    const S = bridge('s'), B = bridge('c'), RS = bridge('rs'), RC = bridge('rc');
    $('crTitle').textContent = t.title;
    $('crNote').textContent = t.note({ asof: D.orisAsOf, rs: D.rsAsOf, gen: D.generatedAt });
    if (withControls) { renderControls(); renderBar(); toc(); }
    renderKpis(S, B, RS, RC); renderBridge('crSales', 's', S); renderBridge('crBridge', 'c', B);
    renderBridge('crSalesRs', 'rs', RS, S.oris); renderBridge('crBridgeRs', 'rc', RC, B.oris); renderChips(); renderList();
    $('crSalesRsLead').textContent = t.rsLead;
    $('crBridgeRsLead').textContent = t.rcLead;
    $('crSalesLead').textContent = t.sLead;
    $('crBridgeLead').textContent = t.lead;
    $('crColNote').textContent = t.colNote;
    $('crBridgeNote').textContent = t.bridgeNote(F.pay === 'all' && F.cat < 0);
    $('crListNote').textContent = t.listNote;
  }

  page.addEventListener('click', e => {
    const b = e.target.closest('button, td[data-cell], td[data-sort], tr[data-tree]');
    if (!b) return;
    if (b.dataset.f) { F[b.dataset.f] = b.dataset.f === 'tol' ? +b.dataset.v : b.dataset.v; F.pageNo = 0; render(true); }
    else if (b.dataset.chip) { F.chip = b.dataset.chip === 'clear' ? 'all' : b.dataset.chip; F.line = null; F.pageNo = 0; renderChips(); renderList(); }
    else if (b.dataset.cell) {
      const [kind, line, m] = b.dataset.cell.split('|'); F.line = kind + '|' + line; F.month = +m >= 0 ? +m : F.month; F.pageNo = 0; F.view = 'flat';
      render(true); $('crListTitle').scrollIntoView({ behavior: 'smooth', block: 'start' });
    } else if (b.dataset.sort) { F.sort = b.dataset.sort; renderList(); }
    else if (b.dataset.tree) { F.open.has(b.dataset.tree) ? F.open.delete(b.dataset.tree) : F.open.add(b.dataset.tree); renderList(); }
    else if (b.dataset.pageStep) { F.pageNo = Math.max(0, F.pageNo + +b.dataset.pageStep); renderList(); }
    else if (b.id === 'crXlsx') excel(b);
  });
  page.addEventListener('change', e => {
    const s = e.target.dataset && e.target.dataset.s;
    if (!s) return;
    F[s] = +e.target.value; F.pageNo = 0; render(false);
  });
  let timer;
  page.addEventListener('input', e => {
    if (e.target.id !== 'crQ') return;
    clearTimeout(timer);
    timer = setTimeout(() => { F.q = e.target.value.trim().toLowerCase(); F.pageNo = 0; renderList(); }, 250);
  });

  // Excel: both bridges and every row of the current list (not only the page on screen)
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
      const r2 = v => Math.round(v * 100) / 100;
      [['s', t.sales, t.sCorner, t.sb], ['rs', 'RS.ge ' + t.kSCrm.replace('CRM-ის ', '').replace('CRM ', ''), t.rsCorner, t.sr], ['c', t.bridge, t.corner, t.b], ['rc', 'RS.ge COGS', t.corner, t.rb]].forEach(([kind, name, corner, names]) => {
        const B = bridge(kind);
        sheet(name, [[corner, ...D.periods, t.total], ...LINES[kind].map(k => [names[k], ...B[k].map(r2), r2(B[k].reduce((s, v) => s + v, 0))])], [52, ...D.periods.map(() => 13), 15]);
      });
      const headRow = [t.h.app, t.h.date, t.h.status, t.h.cat, t.h.model, t.h.doc, t.h.sCrm, t.h.sOris, t.h.sRs, t.h.sDiff, t.h.sRsDiff, t.h.cCrm, t.h.cOris, t.h.cRs, t.h.cDiff, t.h.cRsDiff];
      const figs = a => [r2(a.sales), r2(a.oSales), r2(a.rSales), r2(gapS(a)), r2(a.rSales - a.sales), r2(a.crm), r2(a.oris), a.noPrice ? '?' : r2(a.rCost), r2(gapC(a)), a.noPrice ? '?' : r2(a.rCost - a.crm)];
      const rows = listed().map(a => a.only
        ? ['', a.date, status(a), t.onlyCat, D.items[a.item], a.doc, ...figs(a)]
        : [a.key, a.cdate, status(a).replace(/<[^>]+>/g, ' ').trim(), [...new Set(a.lines.map(l => catName(l[1])))].join(', '), a.lines.map(l => D.items[l[2]]).join('; '), a.doc, ...figs(a)]);
      sheet(t.list, [headRow, ...rows], [12, 12, 46, 26, 60, 16, 16, 16, 16, 18, 18, 20, 20, 20, 22, 22]);
      return wb.xlsx.writeBuffer();
    }).then(buf => {
      const blob = new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
      const filename = 'Volta - Sales COGS reconciliation - ' + D.generatedAt + '.xlsx';
      const plain = () => { const u = URL.createObjectURL(blob), a = document.createElement('a'); a.href = u; a.download = filename; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 1000); };
      if (window.claude && window.claude.use) return window.claude.use('downloads').then(d => d ? d.save({ filename, data: blob }) : plain()).catch(plain);
      plain();
    }).catch(e => console.error(e)).finally(() => { btn.disabled = false; });
  }

  window.addEventListener('voltalang', () => render(true));
  render(true);
})();
