/* ---------- Marketing Budget 2027 ---------- */
window.__registerPage(['mktbudget'], function () {
  const D = typeof MKTB_JSON !== 'undefined' ? MKTB_JSON : null;
  const root = document.getElementById('page-mktbudget');
  if (!D || !root) return;
  const MN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  // December is a forecast column until the year closes (forecastIdx = 11); from January 2027 the weekly refresh
  // sends forecastIdx = null and every month is actual
  const FC = (D.forecastIdx === null || D.forecastIdx === undefined) ? -1 : D.forecastIdx;
  const ACT = FC < 0 ? [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] : [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10];   // actual months
  const ACTL = FC < 0 ? 'Jan&ndash;Dec' : 'Jan&ndash;Nov', YL = FC < 0 ? '2026' : '2026 (Dec F)';
  const MAT = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];               // Jan..Oct: cohorts mature enough for approval / take-up
  const DASH = '&ndash;';
  const fin = v => v !== null && v !== undefined && isFinite(v);
  const n0 = v => fin(v) ? Math.round(v).toLocaleString('en-US') : DASH;
  const n1 = v => fin(v) ? v.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) : DASH;
  const gel = v => fin(v) ? '&#8382;' + Math.round(v).toLocaleString('en-US') : DASH;
  const gelK = v => fin(v) ? (Math.abs(v) >= 1e6 ? '&#8382;' + (v / 1e6).toFixed(2) + 'M' : '&#8382;' + Math.round(v / 1000).toLocaleString('en-US') + 'k') : DASH;
  const pct = (v, d) => fin(v) ? (v * 100).toFixed(d === undefined ? 1 : d) + '%' : DASH;
  const div = (a, b) => b ? a / b : null;
  const sumI = (a, idx) => idx.reduce((s, i) => s + (a[i] || 0), 0);
  const Y = FC < 0 ? ACT.slice() : [...ACT, FC];
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const F = D.funnel;
  const add = (a, b) => a.map((x, i) => x + b[i]);
  const zero = () => D.months.map(() => 0);
  const media = D.media.reduce((s, c) => add(s, D.spend[c]), zero());
  const nonm = D.nonMedia.reduce((s, c) => add(s, D.spend[c]), zero());
  const total = add(media, nonm);
  const paidSess = D.paidCh.reduce((s, c) => add(s, D.gaCh[c] || zero()), zero());
  const gpPct = D.gmPct.map((g, i) => g + (D.mkPct[i] || 0));
  const head = (label, extra) => '<tr class="logi-head"><td>' + label + '</td>' + D.months.map((m, i) => '<td' + (i === FC ? ' class="mb-fc" title="Forecast: average of October and November"' : '') + '>' + MN[i] + (i === FC ? ' (F)' : '') + '</td>').join('') + (extra || '<td>' + ACTL + '</td><td>' + YL + '</td>') + '</tr>';
  const title = (t, cols) => '<tr class="logi-title"><td colspan="' + (cols || 15) + '">' + t + '</td></tr>';
  const sub = (t, cols) => '<tr class="logi-sub"><td colspan="' + (cols || 15) + '">' + t + '</td></tr>';
  let zebra = 0;
  // a row of monthly values + Jan-Nov and full-year totals; agg(idx) computes the total cell (sum by default)
  const row = (label, arr, f, opts) => {
    opts = opts || {};
    const cls = opts.rate ? 'mb-rate' : (zebra++ % 2 ? 'logi-light' : 'logi-white');
    const agg = opts.agg || (idx => sumI(arr, idx));
    const cells = arr.map((v, i) => '<td' + (i === FC ? ' class="mb-fc"' : '') + (opts.mark && opts.mark[i] ? ' class="' + opts.mark[i] + '"' : '') + '>' + f(v) + '</td>').join('');
    return '<tr class="' + cls + '"><td>' + label + '</td>' + cells + '<td>' + f(agg(ACT)) + '</td><td>' + f(agg(Y)) + '</td></tr>';
  };
  const ratio = (num, den) => ({ arr: num.map((v, i) => div(v, den[i])), agg: idx => div(sumI(num, idx), sumI(den, idx)) });
  const rrow = (label, num, den, f) => { const r = ratio(num, den); return row(label, r.arr, f || pct, { rate: true, agg: r.agg }); };

  // ---------- headline figures (Jan-Nov actual) ----------
  const A = k => sumI(F.all[k], ACT), Nw = k => sumI(F.new[k], ACT), Rp = k => sumI(F.repeat[k], ACT);
  const sessA = sumI(D.sessions, ACT), mediaA = sumI(media, ACT), nonmA = sumI(nonm, ACT), totA = mediaA + nonmA;
  const crA = A('apps') / sessA;
  const arAll = div(sumI(F.all.appr, MAT), sumI(F.all.apps, MAT)), tuAll = div(sumI(F.all.disb, MAT), sumI(F.all.appr, MAT));
  const arNew = div(sumI(F.new.appr, MAT), sumI(F.new.apps, MAT)), arRep = div(sumI(F.repeat.appr, MAT), sumI(F.repeat.apps, MAT));
  const tuNew = div(sumI(F.new.disb, MAT), sumI(F.new.appr, MAT)), tuRep = div(sumI(F.repeat.disb, MAT), sumI(F.repeat.appr, MAT));
  const avgLoan = A('amt') / A('disb');
  const cacMedia = mediaA / Nw('disb'), cacTotal = totA / Nw('disb'), cacBlend = totA / A('disb');
  const gpRecent = div(sumI(gpPct.map((g, i) => g * F.all.amt[i]), [8, 9, 10]), sumI(F.all.amt, [8, 9, 10]));
  const gpYear = div(sumI(gpPct.map((g, i) => g * F.all.amt[i]), ACT), A('amt'));
  const gpLoan = avgLoan * gpYear;
  // LTV: loans per customer within 24 months of the first loan, cohorts 2023 + 2024 (both fully observed for 24 months by now only for 2023; 2024 nearly)
  const L = D.ltv.filter(r => r.y === '2023' || r.y === '2024');
  const loansPerCust = L.reduce((s, r) => s + r.loans_24m, 0) / L.reduce((s, r) => s + r.customers, 0);
  const cameBack = L.reduce((s, r) => s + r.came_back_24m, 0) / L.reduce((s, r) => s + r.customers, 0);
  const ltv = loansPerCust * gpLoan;

  document.getElementById('mbBanner').innerHTML = '<b>Period:</b> 1 January &ndash; ' + Number(D.through.slice(8, 10)) + ' ' + MN[Number(D.through.slice(5, 7)) - 1] + ' 2026; ' + (FC < 0 ? '<b>all months are actuals</b>.' : '<b>January&ndash;November are actuals, December is a forecast</b> (the average of October and November, columns marked <i>(F)</i>; December month-to-date: ' + n0(D.decMtd.all.apps) + ' applications, ' + n0(D.decMtd.all.disb) + ' disbursements, ' + n0(D.gaDecMtd.sessions) + ' sessions).') + ' <b>Refreshed weekly.</b> Sources: VoltaStoreDB (applications, approvals, disbursements, UTM conversions, application-form / call-interview source), GA4 (sessions), Meta Ads &amp; Google Ads APIs (media spend, USD &rarr; GEL at the NBG daily rate), Oris accounting (non-media marketing costs, accounts 7&nbsp;4&nbsp;90&nbsp;10 / 7&nbsp;4&nbsp;90&nbsp;39). Snapshot built ' + esc(D.generatedAt) + '.';

  // ---------- Summary ----------
  const kpi = (l, v, s) => '<div class="mb-kpi"><div class="l">' + l + '</div><div class="v">' + v + '</div><div class="s">' + (s || '') + '</div></div>';
  document.getElementById('mbKpis').innerHTML = [
    kpi('Sessions (' + ACTL + ')', n0(sessA), n0(sumI(D.users, ACT)) + ' users (sum of months)'),
    kpi('Applications', n0(A('apps')), 'Visit &rarr; application ' + pct(crA, 2)),
    kpi('Approvals', n0(A('appr')), 'Approval rate ' + pct(arAll) + ' (Jan&ndash;Oct)'),
    kpi('Disbursements', n0(A('disb')), 'Take-up ' + pct(tuAll) + ' &middot; ' + pct(Nw('disb') / A('disb'), 0) + ' new clients'),
    kpi('Disbursed amount', gelK(A('amt')), 'Average loan ' + gel(avgLoan)),
    kpi('Marketing spend', gelK(totA), 'Media ' + gelK(mediaA) + ' &middot; non-media ' + gelK(nonmA)),
    kpi('CAC, new clients', gel(cacTotal), 'Media only ' + gel(cacMedia) + ' &middot; blended ' + gel(cacBlend)),
    kpi('LTV / CAC', fin(ltv / cacTotal) ? (ltv / cacTotal).toFixed(1) + '&times;' : DASH, 'LTV ' + gel(ltv) + ' gross profit, 24 months')
  ].join('');

  // ---------- 1.1 funnel table ----------
  zebra = 0;
  let h = title('Monthly funnel, 2026 (applications by application month; approval and disbursement = the status of those applications at the end of yesterday)');
  h += head('Metric');
  h += sub('Traffic (GA4)');
  h += row('Sessions', D.sessions, n0) + row('Users (GA4 monthly users)', D.users, n0) + row('Paid sessions (Meta + Google Ads)', paidSess, n0);
  h += sub('Volumes');
  h += row('Applications &mdash; all', F.all.apps, n0) + row('&nbsp;&nbsp;new clients', F.new.apps, n0) + row('&nbsp;&nbsp;repeat clients', F.repeat.apps, n0);
  h += row('Approvals &mdash; all', F.all.appr, n0) + row('&nbsp;&nbsp;new clients', F.new.appr, n0) + row('&nbsp;&nbsp;repeat clients', F.repeat.appr, n0);
  h += row('Disbursements &mdash; all', F.all.disb, n0) + row('&nbsp;&nbsp;new clients', F.new.disb, n0) + row('&nbsp;&nbsp;repeat clients', F.repeat.disb, n0);
  h += row('Disbursed amount (&#8382;)', F.all.amt, n0) + row('&nbsp;&nbsp;new clients (&#8382;)', F.new.amt, n0);
  h += sub('Conversion rates');
  h += rrow('Visit &rarr; Application (sessions)', F.all.apps, D.sessions, v => pct(v, 2));
  h += rrow('Visit &rarr; Application (users)', F.all.apps, D.users, v => pct(v, 2));
  h += rrow('Application &rarr; Approval &mdash; all', F.all.appr, F.all.apps) + rrow('&nbsp;&nbsp;new clients', F.new.appr, F.new.apps) + rrow('&nbsp;&nbsp;repeat clients', F.repeat.appr, F.repeat.apps);
  h += rrow('Approval &rarr; Disbursement (take-up) &mdash; all', F.all.disb, F.all.appr) + rrow('&nbsp;&nbsp;new clients', F.new.disb, F.new.appr) + rrow('&nbsp;&nbsp;repeat clients', F.repeat.disb, F.repeat.appr);
  h += rrow('End-to-end (disbursements &divide; sessions)', F.all.disb, D.sessions, v => pct(v, 2));
  h += rrow('Average loan (&#8382;)', F.all.amt, F.all.disb, n0);
  h += rrow('Repeat clients&rsquo; share of disbursements', F.repeat.disb, F.all.disb);
  document.querySelector('#mbFunnelT tbody').innerHTML = h;
  document.getElementById('mbFunnelNote').innerHTML = '<b>Cohort view:</b> every application is counted in the month it was submitted, and its approval / disbursement in that same month, whatever day it happened (so November&rsquo;s approvals and take-up are still moving; approval and take-up defaults for the model use the mature months January&ndash;October). <b>New client</b> = no earlier loan with Volta (first application, or re-application after earlier applications that never became a loan); <b>repeat</b> = had at least one earlier loan (VoltaStoreDB history back to 2019, matched by personal number). <b>Approval</b> = underwriting approved (status 16) or signed; <b>disbursement</b> = signed loan (CRM status 1 / 5 / 11), amount = the fixed sale amount (<code>base_grand_total</code>). Single-payment sales (' + n0(sumI(D.single, ACT)) + ' in ' + ACTL + ') are outside the loan funnel. Applications are not de-duplicated: ' + pct(sumI(D.dup7, ACT) / A('apps')) + ' are a repeat application by the same person within 7 days.';

  // ---------- 1.2 GA4 ----------
  zebra = 0;
  const gaOrder = Object.keys(D.gaCh).sort((a, b) => sumI(D.gaCh[b], ACT) - sumI(D.gaCh[a], ACT));
  h = title('GA4 sessions by channel, 2026') + head('Channel', '<td>' + ACTL + '</td><td>Share</td>');
  const gaRow = (label, arr, cls) => '<tr class="' + (cls || (zebra++ % 2 ? 'logi-light' : 'logi-white')) + '"><td>' + label + '</td>' + arr.map((v, i) => '<td' + (i === FC ? ' class="mb-fc"' : '') + '>' + n0(v) + '</td>').join('') + '<td>' + n0(sumI(arr, ACT)) + '</td><td>' + pct(sumI(arr, ACT) / sessA) + '</td></tr>';
  gaOrder.forEach(c => { h += gaRow(esc(c) + (D.paidCh.includes(c) ? ' <small>(paid)</small>' : ''), D.gaCh[c]); });
  h += gaRow('Total', D.sessions, 'logi-total');
  h += '<tr class="mb-rate"><td>Paid share of sessions</td>' + D.months.map((m, i) => '<td>' + pct(div(paidSess[i], D.sessions[i]), 0) + '</td>').join('') + '<td>' + pct(sumI(paidSess, ACT) / sessA) + '</td><td></td></tr>';
  document.querySelector('#mbGaT tbody').innerHTML = h;

  // ---------- 1.3 UTM ----------
  const utmMediaSpend = { 'Meta (paid social)': sumI(D.spend['Meta Ads'], [9, 10]), 'Google Ads': sumI(D.spend['Google Ads'], [9, 10]), 'SMS / Email': sumI(D.spend['SMS'] || zero(), [9, 10]) };
  const renderUtm = mode => {
    const U = mode === 'first' ? D.utmFirst : D.utmLast;
    const chs = Object.keys(U).sort((a, b) => (U[b].new.disb + U[b].repeat.disb) - (U[a].new.disb + U[a].repeat.disb));
    const T = { apps: 0, appr: 0, disb: 0, nd: 0, amt: 0, na: 0 };
    chs.forEach(c => { const u = U[c]; T.apps += u.new.apps + u.repeat.apps; T.appr += u.new.appr + u.repeat.appr; T.disb += u.new.disb + u.repeat.disb; T.nd += u.new.disb; T.na += u.new.apps; T.amt += u.new.amt + u.repeat.amt; });
    zebra = 0;
    let t = title('Oct&ndash;Nov 2026, ' + (mode === 'first' ? 'first-click' : 'last-click') + ' UTM channel of the application', 13);
    t += '<tr class="logi-head"><td>Channel</td><td>Applications</td><td>of which new</td><td>Approvals</td><td>Disbursements</td><td>of which new</td><td>Share of new disb.</td><td>Disbursed &#8382;</td><td>App &rarr; approval</td><td>Approval &rarr; disb.</td><td>Media spend Oct&ndash;Nov</td><td>CAC (media, new)</td><td>CPA (media)</td></tr>';
    chs.forEach(c => {
      const u = U[c], apps = u.new.apps + u.repeat.apps, appr = u.new.appr + u.repeat.appr, disb = u.new.disb + u.repeat.disb, sp = utmMediaSpend[c];
      t += '<tr class="' + (zebra++ % 2 ? 'logi-light' : 'logi-white') + '"><td>' + esc(c) + '</td><td>' + n0(apps) + '</td><td>' + n0(u.new.apps) + '</td><td>' + n0(appr) + '</td><td>' + n0(disb) + '</td><td>' + n0(u.new.disb) + '</td><td>' + pct(u.new.disb / T.nd) + '</td><td>' + n0(u.new.amt + u.repeat.amt) + '</td><td>' + pct(div(appr, apps)) + '</td><td>' + pct(div(disb, appr)) + '</td><td>' + (sp ? gel(sp) : (c === 'No UTM' ? DASH : '&#8382;0')) + '</td><td>' + (sp ? gel(div(sp, u.new.disb)) : DASH) + '</td><td>' + (sp ? gel(div(sp, apps)) : DASH) + '</td></tr>';
    });
    t += '<tr class="logi-total"><td>Total</td><td>' + n0(T.apps) + '</td><td>' + n0(T.na) + '</td><td>' + n0(T.appr) + '</td><td>' + n0(T.disb) + '</td><td>' + n0(T.nd) + '</td><td>100%</td><td>' + n0(T.amt) + '</td><td>' + pct(T.appr / T.apps) + '</td><td>' + pct(T.disb / T.appr) + '</td><td>' + gel(sumI(media, [9, 10])) + '</td><td>' + gel(sumI(media, [9, 10]) / T.nd) + '</td><td>' + gel(sumI(media, [9, 10]) / T.apps) + '</td></tr>';
    document.querySelector('#mbUtmT tbody').innerHTML = t;
  };
  renderUtm('last');
  document.getElementById('mbAttr').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; [...e.currentTarget.children].forEach(x => x.classList.toggle('active', x === b)); renderUtm(b.dataset.v); });
  const covOct = div(D.utmCov[9] + D.utmCov[10], F.all.apps[9] + F.all.apps[10]);
  document.getElementById('mbUtmNote').innerHTML = '<b>Attribution model:</b> the website&rsquo;s own UTM tracking (<code>utm_conversions</code>, one row per application) &mdash; <b>last click</b> = the channel of the session that submitted the application, <b>first click</b> = the channel of the person&rsquo;s first tracked visit. Only October&ndash;November are shown because tracking became reliable on 23 September 2026 (cookie / customer stitching): UTM covers ' + pct(covOct, 0) + ' of applications in Oct&ndash;Nov, against ' + D.months.slice(3, 8).map((m, i) => pct(div(D.utmCov[i + 3], F.all.apps[i + 3]), 0)).join(' / ') + ' in April&ndash;August (IP-based, low confidence). Organic search last-clicks are largely brand searches (&ldquo;volta&rdquo;) by people who first saw an ad &mdash; compare the first-click view. Media spend: Meta = paid social, Google Ads = paid search incl. Shopping / Display / Performance Max; organic channels have no media cost (non-media costs are not split by channel).';

  // ---------- 1.4 self-reported ----------
  const SRC = Object.keys(D.self).sort((a, b) => sumI(D.self[b].disb, ACT) - sumI(D.self[a].disb, ACT));
  zebra = 0;
  h = title('Disbursements by self-reported source &mdash; all clients (new clients in brackets)') + head('Source', '<td>' + ACTL + '</td><td>Share</td>');
  const selfTot = sumI(SRC.reduce((s, c) => add(s, D.self[c].disb), zero()), ACT);
  SRC.forEach(c => {
    const d = D.self[c];
    h += '<tr class="' + (zebra++ % 2 ? 'logi-light' : 'logi-white') + '"><td>' + esc(c) + '</td>' + d.disb.map((v, i) => '<td' + (i === FC ? ' class="mb-fc"' : '') + '>' + n0(v) + ' <small>(' + n0(d.newDisb[i]) + ')</small></td>').join('') + '<td>' + n0(sumI(d.disb, ACT)) + ' <small>(' + n0(sumI(d.newDisb, ACT)) + ')</small></td><td>' + pct(sumI(d.disb, ACT) / selfTot) + '</td></tr>';
  });
  h += '<tr class="mb-rate"><td>Applications with a source answer</td>' + D.months.map((m, i) => '<td>' + pct(div(D.selfCov[i], F.all.apps[i]), 0) + '</td>').join('') + '<td>' + pct(sumI(D.selfCov, ACT) / A('apps'), 0) + '</td><td></td></tr>';
  document.querySelector('#mbSelfT tbody').innerHTML = h;
  document.getElementById('mbSelfNote').innerHTML = 'What the client answered to &ldquo;how did you hear about Volta&rdquo;: the <b>application form</b> (March&ndash;August; the question left the form with the new CRM) and, from mid-September, the <b>operator&rsquo;s call interview</b> (asked only of the applications that reach a call, hence the low coverage). This is the only channel signal for the spring&ndash;summer months and the only one that sees <b>TikTok, influencers and recommendations</b>; it is a stated source, not tracked attribution.';

  // ---------- 2.1 spend ----------
  zebra = 0;
  h = title('Marketing spend, 2026 (&#8382;)') + head('Category');
  h += sub('Media (paid advertising)');
  D.media.forEach(c => { h += row(esc(c), D.spend[c], n0); });
  h += row('<b>Media total</b>', media, n0);
  h += sub('Non-media (agency, content, tools, events)');
  D.nonMedia.forEach(c => { h += row(esc(c), D.spend[c], n0); });
  h += row('<b>Non-media total</b>', nonm, n0);
  h += '<tr class="logi-total"><td>Total marketing</td>' + total.map(v => '<td>' + n0(v) + '</td>').join('') + '<td>' + n0(sumI(total, ACT)) + '</td><td>' + n0(sumI(total, Y)) + '</td></tr>';
  h += rrow('Non-media share', nonm, total);
  h += sub('Cross-check: what the platforms charged vs what Oris booked');
  const OC = D.orisCheck, pad = a => [...a, null];
  h += row('Meta &mdash; platform (API)', pad(OC['Meta (platform)']), n0) + row('Meta &mdash; Oris (ფეისბუქის ხარჯები)', pad(OC['Meta (Oris)']), n0);
  h += row('Google &mdash; platform (API)', pad(OC['Google (platform)']), n0) + row('Google &mdash; Oris (GOOGLE)', pad(OC['Google (Oris)']), n0);
  document.querySelector('#mbSpendT tbody').innerHTML = h;
  const gapMeta = sumI(OC['Meta (platform)'], ACT) - sumI(OC['Meta (Oris)'], ACT), gapG = sumI(OC['Google (platform)'], ACT) - sumI(OC['Google (Oris)'], ACT);
  document.getElementById('mbSpendNote').innerHTML = '<b>Media</b> = the platforms&rsquo; own spend (Meta Ads and Google Ads APIs, USD converted at the NBG rate of each day; Meta January from Oris, the ad account starts on 6 February), plus outdoor advertising (ALMA, booked under &ldquo;advertising services&rdquo;; the GA4 source <i>outdoor_banners / metro</i> suggests metro banners &mdash; to confirm) and the SMS panel. <b>Non-media</b> = Oris marketing accounts by counterparty: Claret Horizon service fees (largest item; to confirm whether these include any media buying), Web Expert (digital agency), video production / influencers / content creators, software, events, branding and print. Oris is booked through ' + esc(D.orisThrough || '') + '; non-media costs are by booking date (e.g. Claret&rsquo;s December 2025 fee is booked in February), so single months are lumpy &mdash; read CAC over several months. <b>Gap:</b> the platforms charged ' + gelK(gapMeta) + ' (Meta) and ' + gelK(gapG) + ' (Google) more than Oris shows on those lines in ' + ACTL + ' &mdash; part of the ad spend is paid in a way Oris does not record under marketing (another card / entity?); the media figures here use the platforms&rsquo; numbers.';

  // ---------- 2.2 CAC ----------
  zebra = 0;
  const newGp = F.new.amt.map((a, i) => a * gpPct[i]);
  h = title('Acquisition cost, 2026 (&#8382;) &mdash; media only and total marketing') + head('Metric');
  h += sub('Media only');
  h += rrow('Cost per paid session (CPS)', media, paidSess, v => fin(v) ? '&#8382;' + v.toFixed(2) : DASH);
  h += rrow('Cost per session (all sessions)', media, D.sessions, v => fin(v) ? '&#8382;' + v.toFixed(2) : DASH);
  h += rrow('Cost per application (CPA)', media, F.all.apps, n1);
  h += rrow('Cost per approval', media, F.all.appr, n0);
  h += rrow('CAC &mdash; per new-client disbursement', media, F.new.disb, n0);
  h += rrow('CAC as % of new clients&rsquo; disbursed amount', media, F.new.amt);
  h += rrow('CAC as % of new clients&rsquo; gross profit', media, newGp);
  h += sub('Total marketing (media + non-media)');
  h += rrow('Cost per application (CPA)', total, F.all.apps, n1);
  h += rrow('Cost per approval', total, F.all.appr, n0);
  h += rrow('CAC &mdash; per new-client disbursement', total, F.new.disb, n0);
  h += rrow('CAC as % of new clients&rsquo; disbursed amount', total, F.new.amt);
  h += rrow('CAC as % of new clients&rsquo; gross profit', total, newGp);
  h += rrow('Blended cost per disbursement (new + repeat)', total, F.all.disb, n0);
  document.querySelector('#mbCacT tbody').innerHTML = h;
  document.getElementById('mbCacNote').innerHTML = '<b>CAC</b> counts only disbursements to <b>new clients</b> &mdash; repeat clients come back with almost no marketing cost (' + pct(Rp('disb') / A('disb'), 0) + ' of all disbursements), and including them would make CAC look ' + pct(1 - cacBlend / cacTotal, 0) + ' cheaper than it is. <b>Gross profit</b> of a loan = retail margin (sale price &minus; cost of goods, Sales Monthly) + the installment markup (from September, when the schedule markup is separate from the price) &mdash; contractual, before credit losses. Cohort months: cost of the month &divide; the month&rsquo;s applications that were disbursed.';

  // ---------- 2.3 channel ranking ----------
  const U = D.utmLast;
  const rk = [];
  [['Meta (paid social)', 'Meta Ads'], ['Google Ads', 'Google Ads']].forEach(([ch, sp]) => { const s = sumI(D.spend[sp], [9, 10]); rk.push({ ch, basis: 'UTM last click, Oct&ndash;Nov', spend: s, nd: U[ch] ? U[ch].new.disb : 0, apps: U[ch] ? U[ch].new.apps + U[ch].repeat.apps : 0 }); });
  // first-click view of the same two channels
  [['Meta (paid social)', 'Meta Ads'], ['Google Ads', 'Google Ads']].forEach(([ch, sp]) => { const s = sumI(D.spend[sp], [9, 10]); const u = D.utmFirst[ch]; rk.push({ ch: ch, basis: 'UTM first click, Oct&ndash;Nov', spend: s, nd: u ? u.new.disb : 0, apps: u ? u.new.apps + u.repeat.apps : 0 }); });
  // self-reported, April-August: Facebook + Instagram vs Meta; Google vs Google Ads
  const AU = [3, 4, 5, 6, 7];
  const sr = k => D.self[k] ? sumI(D.self[k].newDisb, AU) : 0;
  rk.push({ ch: 'Facebook + Instagram (stated)', basis: 'Self-reported, Apr&ndash;Aug', spend: sumI(D.spend['Meta Ads'], AU), nd: sr('Facebook') + sr('Instagram'), apps: null });
  rk.push({ ch: 'Google (stated)', basis: 'Self-reported, Apr&ndash;Aug', spend: sumI(D.spend['Google Ads'], AU), nd: sr('Google'), apps: null });
  rk.push({ ch: 'TikTok (stated)', basis: 'Self-reported, Apr&ndash;Aug', spend: 0, nd: sr('TikTok'), apps: null, note: 'no TikTok spend found in the ad APIs or Oris' });
  rk.push({ ch: 'Outdoor banners (stated)', basis: 'Self-reported, Apr&ndash;Aug', spend: sumI(D.spend['Outdoor (ALMA)'], AU), nd: sr('Outdoor banner'), apps: null });
  ['SEO / organic search', 'Organic social', 'Direct', 'Referral / partners', 'SMS / Email'].forEach(ch => { if (U[ch]) rk.push({ ch, basis: 'UTM last click, Oct&ndash;Nov', spend: ch === 'SMS / Email' ? sumI(D.spend['SMS'], [9, 10]) : 0, nd: U[ch].new.disb, apps: U[ch].new.apps + U[ch].repeat.apps }); });
  rk.forEach(r => { r.cac = r.nd ? r.spend / r.nd : null; });
  zebra = 0;
  h = title('Channels ranked by media CAC within each attribution source (cheapest first); channels without media cost below', 7);
  h += '<tr class="logi-head"><td>Channel</td><td>Basis</td><td>Media spend</td><td>New-client disbursements</td><td>CAC (media)</td><td>Applications</td><td>Comment</td></tr>';
  ['UTM last click, Oct&ndash;Nov', 'UTM first click, Oct&ndash;Nov', 'Self-reported, Apr&ndash;Aug'].forEach(basis => {
    h += sub(basis.replace('UTM', 'Tracked UTM,').replace('Self-reported', 'Client&rsquo;s own answer,'), 7);
    const grp = rk.filter(r => r.basis === basis);
    const paidRk = grp.filter(r => r.spend > 0 && r.cac !== null).sort((a, b) => a.cac - b.cac);
    paidRk.forEach((r, k) => { h += '<tr class="' + (zebra++ % 2 ? 'logi-light' : 'logi-white') + '"><td>' + (k + 1) + '. ' + r.ch + '</td><td>' + r.basis + '</td><td>' + gel(r.spend) + '</td><td>' + n0(r.nd) + '</td><td' + (paidRk.length > 1 && k === 0 ? ' class="mb-best"' : (paidRk.length > 1 && k === paidRk.length - 1 ? ' class="mb-worst"' : '')) + '>' + gel(r.cac) + '</td><td>' + (r.apps === null ? DASH : n0(r.apps)) + '</td><td class="mb-l">' + (r.note || '') + '</td></tr>'; });
    grp.filter(r => !(r.spend > 0 && r.cac !== null)).forEach(r => { h += '<tr class="' + (zebra++ % 2 ? 'logi-light' : 'logi-white') + '"><td>' + r.ch + '</td><td>' + r.basis + '</td><td>' + gel(r.spend) + '</td><td>' + n0(r.nd) + '</td><td>' + (r.spend ? DASH : '&#8382;0 media') + '</td><td>' + (r.apps === null ? DASH : n0(r.apps)) + '</td><td class="mb-l">' + (r.note || (r.spend ? 'almost nobody names it as their source' : 'no direct media cost; partly driven by paid exposure (brand search, retargeting)')) + '</td></tr>'; });
  });
  document.querySelector('#mbRankT tbody').innerHTML = h;
  document.getElementById('mbRankNote').innerHTML = 'Two independent attribution sources are shown side by side because neither covers the whole year: tracked UTM (reliable from October) and the client&rsquo;s own answer (April&ndash;August). They agree on the order: <b>Meta brings new clients far cheaper than Google Ads</b>. Non-media costs are not attributable to channels and are left out of channel CAC.';

  // ---------- 2.4 seasonality ----------
  const disbIdx = F.all.disb.map(v => v / (sumI(F.all.disb, Y) / 12));
  const e2e = F.all.disb.map((v, i) => div(v, D.sessions[i]));
  const cacM = total.map((v, i) => div(v, F.new.disb[i]));
  const crM = F.all.apps.map((v, i) => div(v, D.sessions[i]));
  const ext = (arr, idx, best) => { let b = null; idx.forEach(i => { if (fin(arr[i]) && (b === null || (best ? arr[i] > arr[b] : arr[i] < arr[b]))) b = i; }); return b; };
  const markOf = (arr, lowGood) => { const m = {}; const hi = ext(arr, ACT, true), lo = ext(arr, ACT, false); m[hi] = lowGood ? 'mb-worst' : 'mb-best'; m[lo] = lowGood ? 'mb-best' : 'mb-worst'; return m; };
  zebra = 0;
  h = title('Seasonality, 2026 &mdash; green = best month, red = worst (' + (FC < 0 ? 'January&ndash;December' : 'January&ndash;November; December forecast') + ')') + head('Metric', '<td>' + ACTL + '</td><td></td>');
  const srow = (label, arr, f, mark, aggv) => '<tr class="' + (zebra++ % 2 ? 'logi-light' : 'logi-white') + '"><td>' + label + '</td>' + arr.map((v, i) => '<td class="' + (i === FC ? 'mb-fc ' : '') + (mark[i] || '') + '">' + f(v) + '</td>').join('') + '<td>' + f(aggv) + '</td><td></td></tr>';
  h += srow('Disbursements (seasonality index, average month = 1.00)', disbIdx, v => fin(v) ? v.toFixed(2) : DASH, markOf(disbIdx), null);
  h += srow('Visit &rarr; application', crM, v => pct(v, 2), markOf(crM), crA);
  h += srow('End-to-end (disb. &divide; sessions)', e2e, v => pct(v, 2), markOf(e2e), A('disb') / sessA);
  h += srow('Approval rate &mdash; new clients', F.new.appr.map((v, i) => div(v, F.new.apps[i])), pct, markOf(F.new.appr.map((v, i) => div(v, F.new.apps[i]))), arNew);
  h += srow('CAC, total marketing (&#8382;)', cacM, n0, markOf(cacM, true), cacTotal);
  document.querySelector('#mbSeasT tbody').innerHTML = h;

  // ---------- 2.5 LTV ----------
  zebra = 0;
  h = title('Revenue per client and LTV / CAC', 3) + '<tr class="logi-head"><td>Item</td><td>Value</td><td>How it is calculated</td></tr>';
  const lrow = (a, b, c) => '<tr class="' + (zebra++ % 2 ? 'logi-light' : 'logi-white') + '"><td>' + a + '</td><td>' + b + '</td><td class="mb-l">' + c + '</td></tr>';
  h += lrow('Average loan (sale amount)', gel(avgLoan), 'Disbursed amount &divide; disbursements, ' + ACTL + ' 2026');
  h += lrow('Retail gross margin', pct(div(sumI(D.gmPct.map((g, i) => g * F.all.amt[i]), ACT), A('amt'))), '(sale price &minus; cost of goods) &divide; sale price, installment sales, Sales Monthly');
  h += lrow('Installment markup (Sep&ndash;Nov)', pct(div(sumI(D.mkPct.map((g, i) => g * F.all.amt[i]), [8, 9, 10]), sumI(F.all.amt, [8, 9, 10]))), 'Schedule + advance &minus; price, as % of the price (before September the markup is inside the price, so it is already in the margin)');
  h += lrow('Gross profit per loan', gel(gpLoan) + ' <small>(' + pct(gpYear) + ')</small>', '' + ACTL + ' weighted; current pricing (Sep&ndash;Nov) gives ' + pct(gpRecent) + ' = ' + gel(avgLoan * gpRecent) + ' per loan');
  h += lrow('Loans per client in 24 months', loansPerCust.toFixed(2), 'Clients whose first loan was in 2023&ndash;2024: all their loans within 24 months of the first (' + pct(cameBack, 0) + ' came back for at least one more)');
  h += lrow('LTV (gross profit, 24 months)', gel(ltv), 'Gross profit per loan &times; loans per client; before credit losses and funding cost');
  h += lrow('CAC &mdash; total marketing / media only', gel(cacTotal) + ' / ' + gel(cacMedia), '' + ACTL + ' 2026, new-client disbursements');
  h += lrow('<b>LTV / CAC</b>', '<b>' + (ltv / cacTotal).toFixed(1) + '&times;</b> / ' + (ltv / cacMedia).toFixed(1) + '&times;', 'Rule of thumb: above 3&times; acquisition is profitable; here even the first loan&rsquo;s gross profit covers CAC ' + (gpLoan / cacTotal).toFixed(1) + '&times;');
  document.querySelector('#mbLtvT tbody').innerHTML = h;
  document.getElementById('mbLtvNote').innerHTML = 'Volta earns on a client mainly through the <b>retail margin</b> on the goods and, since September, the <b>installment markup</b>; there is no separate interest or commission line. Credit losses are not deducted (the portfolio carries about 12% of loans 90+ days overdue) &mdash; LTV here is an upper bound.';

  // ---------- Findings ----------
  const newApprBefore = div(sumI(F.new.appr, [0, 1, 2, 3, 4, 5, 6, 7]), sumI(F.new.apps, [0, 1, 2, 3, 4, 5, 6, 7])), newApprAfter = div(sumI(F.new.appr, [8, 9]), sumI(F.new.apps, [8, 9]));
  const metaR = rk[0], gR = rk[1];
  const best = ext(disbIdx, ACT, true), worst = ext(disbIdx, ACT, false), cBest = ext(cacM, ACT, false), cWorst = ext(cacM, ACT, true);
  const fnd = [
    '<b>The funnel leaks most at approval.</b> Of every 100 applications ' + Math.round(arAll * 100) + ' are approved and ' + Math.round(arAll * tuAll * 100) + ' become a loan; ' + pct(crA, 1) + ' of sessions turn into an application. New clients are approved far less often than repeat clients (' + pct(arNew, 0) + ' vs ' + pct(arRep, 0) + ') &mdash; most marketing-driven applications are rejected or withdrawn before underwriting.',
    '<b>Approval of new clients fell from ' + pct(newApprBefore, 0) + ' (Jan&ndash;Aug) to ' + pct(newApprAfter, 0) + ' (Sep&ndash;Oct)</b> after the new CRM / scoring went live, while applications kept growing &mdash; so the same spend now buys fewer loans and CAC rose from ' + gel(div(sumI(total, [0, 1, 2, 3, 4, 5, 6, 7]), sumI(F.new.disb, [0, 1, 2, 3, 4, 5, 6, 7]))) + ' to ' + gel(div(sumI(total, [8, 9, 10]), sumI(F.new.disb, [8, 9, 10]))) + '. The biggest 2027 lever is pre-qualifying traffic (eligibility check on the site, targeting) rather than buying more sessions.',
    '<b>Repeat clients are ' + pct(Rp('disb') / A('disb'), 0) + ' of disbursements and cost almost nothing to bring.</b> CAC on new clients is ' + gel(cacTotal) + ' (total marketing) vs a misleading blended ' + gel(cacBlend) + '. ' + pct(cameBack, 0) + ' of first-time clients take another loan within two years; a re-offer program at payoff (SMS, call-backs, pre-approved limits) is the cheapest way to grow volume.',
    '<b>Meta is the cheapest paid channel, Google Ads the most expensive:</b> ' + gel(metaR.cac) + ' vs ' + gel(gR.cac) + ' per new-client loan (last click, Oct&ndash;Nov); first-click UTM and the client&rsquo;s own answers (Apr&ndash;Aug) give the same order. Grow Meta; cut Google Shopping / Performance Max back to search on brand and high-intent terms and re-test.',
    '<b>Non-media costs are ' + pct(nonmA / totA, 0) + ' of marketing spend</b> (agency fees alone ' + gelK(sumI(D.spend['Agency fee (Claret Horizon)'], ACT)) + '), which doubles CAC from ' + gel(cacMedia) + ' (media) to ' + gel(cacTotal) + '. The 2027 budget should plan media and fixed costs separately: fixed costs do not scale with volume.',
    '<b>Seasonality:</b> the strongest month was ' + MN[best] + ' (index ' + disbIdx[best].toFixed(2) + '), the weakest ' + MN[worst] + ' (' + disbIdx[worst].toFixed(2) + '); CAC was best in ' + MN[cBest] + ' (' + gel(cacM[cBest]) + ') and worst in ' + MN[cWorst] + ' (' + gel(cacM[cWorst]) + '). 2026 is a growth year, so part of the low January&ndash;March level is growth, not season.',
    '<b>Unit economics are healthy:</b> gross profit per loan ' + gel(gpLoan) + ' covers total CAC ' + (gpLoan / cacTotal).toFixed(1) + '&times; on the first loan; LTV / CAC ' + (ltv / cacTotal).toFixed(1) + '&times; before credit losses. There is room to spend more per client if approval rates hold. <b>Fix tracking first</b>: platform spend vs Oris differs by ' + gelK(gapMeta + gapG) + ', TikTok spend is not recorded anywhere, and UTM only became reliable in late September.'
  ];
  document.getElementById('mbFindings').innerHTML = fnd.map(x => '<li>' + x + '</li>').join('');

  // ---------- 3. 2027 model ----------
  const recent = [8, 9, 10];
  const R3 = [7, 8, 9];   // last three mature months for approval / take-up
  const base = {
    cr: crA, ar: arAll, tu: tuAll, loan: avgLoan, gp: gpRecent, cac: cacMedia,
    newShare: Nw('disb') / A('disb'), paidShare: sumI(paidSess, ACT) / sessA, cps: mediaA / sumI(paidSess, ACT),
    nonMedia: sumI(nonm, Y)
  };
  const SC = {
    cons: { name: 'Conservative', cr: div(sumI(F.all.apps, recent), sumI(D.sessions, recent)), ar: div(sumI(F.all.appr, R3), sumI(F.all.apps, R3)), tu: div(sumI(F.all.disb, R3), sumI(F.all.appr, R3)), cac: div(sumI(media, recent), sumI(F.new.disb, recent)) * 1.1, loan: div(sumI(F.all.amt, recent), sumI(F.all.disb, recent)),
      why: 'Today&rsquo;s run-rate carried into 2027: conversion and approval as in the last mature months (after the new scoring), CAC = Sep&ndash;Nov level +10% (rising auction prices, no channel shift), average loan as in Sep&ndash;Nov (smaller tickets, so more loans for the same volume).' },
    base: { name: 'Base', cr: base.cr, ar: base.ar, tu: base.tu, cac: base.cac, loan: base.loan,
      why: '2026 full-year actuals (approval / take-up on the mature months Jan&ndash;Oct): assumes the post-September dip in approvals is partly recovered by scoring calibration.' },
    amb: { name: 'Ambitious', cr: base.cr * 1.15, ar: base.ar * 1.10, tu: Math.min(0.95, base.tu + 0.05), cac: base.cac * 0.85, loan: base.loan,
      why: 'Site / form optimization and an on-site eligibility pre-check (+15% visit &rarr; application), scoring tuned for repeat and pre-qualified clients (+10% approval), faster signing and delivery (+5 pp take-up), budget shifted from Google to Meta and retention (&minus;15% CAC).' }
  };
  const seasDef = disbIdx.slice();
  const st = window.__mbState || (window.__mbState = { mode: 'target', ttype: 'volume', target: '', budget: '', cr: base.cr, ar: base.ar, tu: base.tu, loan: base.loan, gp: base.gp, cac: base.cac, newShare: base.newShare, paidShare: base.paidShare, cps: base.cps, nonMedia: base.nonMedia, seas: seasDef.slice(), chShare: null });
  // channel shares (Oct-Nov): sessions from GA4, applications / new disbursements from UTM last click
  const CHS = ['Meta (paid social)', 'Google Ads', 'SEO / organic search', 'Organic social', 'Direct', 'Referral / partners', 'SMS / Email', 'Other / unassigned'];
  const chKey = c => (c === 'No UTM' || c === 'Other / unassigned') ? 'Other / unassigned' : c;
  const shS = {}, shA = {}, shN = {};
  CHS.forEach(c => { shS[c] = 0; shA[c] = 0; shN[c] = 0; });
  let tS = 0, tA = 0, tN = 0;
  Object.keys(D.gaCh).forEach(c => { const v = sumI(D.gaCh[c], [9, 10]); shS[chKey(c)] += v; tS += v; });
  Object.keys(D.utmLast).forEach(c => { const u = D.utmLast[c]; shA[chKey(c)] += u.new.apps + u.repeat.apps; shN[chKey(c)] += u.new.disb; tA += u.new.apps + u.repeat.apps; tN += u.new.disb; });
  CHS.forEach(c => { shS[c] /= tS; shA[c] /= tA; shN[c] /= tN; });
  if (!st.chShare) { const m = sumI(D.spend['Meta Ads'], [9, 10]), g = sumI(D.spend['Google Ads'], [9, 10]); st.chShare = { 'Meta (paid social)': m / (m + g), 'Google Ads': g / (m + g) }; }

  const FIELDS = [
    ['loan', 'Average loan (&#8382;)', '2026: ' + gel(base.loan), 1, 0],
    ['gp', 'Gross profit per loan, % of loan', 'Sep&ndash;Nov 2026: ' + pct(base.gp), 100, 1],
    ['cr', 'Visit &rarr; Application CR, %', '2026: ' + pct(base.cr, 2), 100, 2],
    ['ar', 'Approval rate, %', '2026 (Jan&ndash;Oct): ' + pct(base.ar), 100, 1],
    ['tu', 'Take-up (approval &rarr; disbursement), %', '2026 (Jan&ndash;Oct): ' + pct(base.tu), 100, 1],
    ['newShare', 'New clients&rsquo; share of disbursements, %', '2026: ' + pct(base.newShare), 100, 1],
    ['cac', 'Target CAC, media (&#8382; per new client)', '2026: ' + gel(base.cac) + ' (total incl. non-media ' + gel(cacTotal) + ')', 1, 0],
    ['paidShare', 'Paid share of sessions, %', '2026: ' + pct(base.paidShare), 100, 1],
    ['cps', 'Media cost per paid session (&#8382;)', '2026: &#8382;' + base.cps.toFixed(2), 1, 2],
    ['nonMedia', 'Non-media budget 2027 (&#8382;, year)', (FC < 0 ? '2026: ' : '2026 incl. Dec F: ') + gel(base.nonMedia), 1, 0]
  ];
  const inp = (k, v, dec) => '<input type="number" step="any" data-k="' + k + '" value="' + (v === '' || v === null ? '' : (+v).toFixed(dec)) + '">';
  const renderInputs = () => {
    let t = '<h4>Inputs &mdash; change the yellow cells</h4>';
    t += '<div class="mb-row"><span>Mode</span><select data-k="mode"><option value="target"' + (st.mode === 'target' ? ' selected' : '') + '>Target &rarr; budget</option><option value="budget"' + (st.mode === 'budget' ? ' selected' : '') + '>Fixed budget &rarr; result</option></select></div>';
    t += '<div class="mb-row"><span>Target type</span><select data-k="ttype"><option value="volume"' + (st.ttype === 'volume' ? ' selected' : '') + '>Disbursed volume (&#8382;)</option><option value="gp"' + (st.ttype === 'gp' ? ' selected' : '') + '>Gross profit (&#8382;)</option><option value="count"' + (st.ttype === 'count' ? ' selected' : '') + '>Number of disbursements</option></select></div>';
    t += '<div class="mb-row"><span><b>Target 2027</b><small>empty = enter your own figure</small></span>' + inp('target', st.target, 0) + '</div>';
    t += '<div class="mb-row"><span><b>Total marketing budget 2027 (&#8382;)</b><small>used in &ldquo;Fixed budget&rdquo; mode</small></span>' + inp('budget', st.budget, 0) + '</div>';
    t += '<div class="mb-btns"><button type="button" class="mb-btn alt" data-fill="1">Target = 2026 level</button><button type="button" class="mb-btn alt" data-fill="1.25">2026 +25%</button><button type="button" class="mb-btn alt" data-fill="1.5">2026 +50%</button></div>';
    t += '<div class="mb-sep"></div>';
    FIELDS.forEach(([k, l, s, mul, dec]) => { t += '<div class="mb-row"><span>' + l + '<small>' + s + '</small></span>' + inp(k, st[k] * mul, dec) + '</div>'; });
    t += '<div class="mb-btns"><span style="font-size:11.5px;align-self:center">Load scenario:</span><button type="button" class="mb-btn" data-sc="cons">Conservative</button><button type="button" class="mb-btn" data-sc="base">Base</button><button type="button" class="mb-btn" data-sc="amb">Ambitious</button></div>';
    document.getElementById('mbInputs').innerHTML = t;
  };
  const mulOf = k => { const f = FIELDS.find(x => x[0] === k); return f ? f[3] : 1; };
  const y26 = { volume: sumI(F.all.amt, Y), gp: sumI(F.all.amt.map((a, i) => a * gpPct[i]), Y), count: sumI(F.all.disb, Y) };
  // the chain for a parameter set p and target t -> everything
  const calc = (p, t, ttype) => {
    const disb = ttype === 'count' ? t : ttype === 'gp' ? t / (p.loan * p.gp) : t / p.loan;
    const nw = disb * p.newShare, appr = disb / p.tu, apps = appr / p.ar, sess = apps / p.cr, paid = sess * p.paidShare;
    const mCac = nw * p.cac, mCps = paid * p.cps;
    return { disb, nw, rep: disb - nw, appr, apps, sess, paid, mCac, mCps, total: mCac + p.nonMedia, vol: disb * p.loan, gpv: disb * p.loan * p.gp, cacT: (mCac + p.nonMedia) / nw };
  };
  const calcBudget = (p, B) => {
    const m = Math.max(0, B - p.nonMedia), nw = m / p.cac, disb = nw / p.newShare, appr = disb / p.tu, apps = appr / p.ar, sess = apps / p.cr, paid = sess * p.paidShare;
    return { disb, nw, rep: disb - nw, appr, apps, sess, paid, mCac: m, mCps: paid * p.cps, total: B, vol: disb * p.loan, gpv: disb * p.loan * p.gp, cacT: B / nw };
  };
  const step = (l, v, s, key) => '<div class="mb-step' + (key ? ' key' : '') + '"><div class="l">' + l + '</div><div class="v">' + v + '</div><div class="s">' + (s || '') + '</div></div>';
  const arrow = '<span class="mb-arrow">&rarr;</span>';
  const renderPlan = () => {
    const p = st, t = +st.target, B = +st.budget;
    const haveT = st.target !== '' && t > 0, haveB = st.budget !== '' && B > 0;
    let r = null;
    if (st.mode === 'target' && haveT) r = calc(p, t, st.ttype);
    if (st.mode === 'budget' && haveB) r = calcBudget(p, B);
    const ch = document.getElementById('mbChain'), ck = document.getElementById('mbCheck');
    if (!r) {
      ch.innerHTML = '<div class="mb-warn">' + (st.mode === 'target' ? 'Enter the 2027 target (or click &ldquo;Target = 2026 level&rdquo;): 2026 incl. the December forecast = ' + gel(y26.volume) + ' disbursed, ' + gel(y26.gp) + ' gross profit, ' + n0(y26.count) + ' disbursements.' : 'Enter the total 2027 marketing budget (2026 incl. December forecast: ' + gel(sumI(total, Y)) + ').') + '</div>';
      ck.innerHTML = ''; ['mbMonthT', 'mbChanT', 'mbScenT', 'mbSensT'].forEach(id => { document.querySelector('#' + id + ' tbody').innerHTML = ''; });
      return;
    }
    ch.innerHTML = '<h3 style="margin-top:0">' + (st.mode === 'target' ? 'Backwards from the target' : 'Forward from the budget') + '</h3><div class="mb-chain">' +
      step('Website sessions', n0(r.sess), 'paid ' + n0(r.paid)) + arrow + step('Applications', n0(r.apps), 'CR ' + pct(p.cr, 2)) + arrow + step('Approvals', n0(r.appr), 'approval ' + pct(p.ar)) + arrow +
      step('Disbursements', n0(r.disb), 'new ' + n0(r.nw) + ' &middot; repeat ' + n0(r.rep), true) + arrow + step('Disbursed volume', gelK(r.vol), 'gross profit ' + gelK(r.gpv)) + '</div><div class="mb-chain">' +
      step('Media budget (new clients &times; CAC)', gelK(r.mCac), 'CAC ' + gel(p.cac)) + step('+ Non-media', gelK(p.nonMedia), '') + step('= Total marketing budget', gelK(r.total), 'total CAC ' + gel(r.cacT), true) +
      step('Budget per month', gelK(r.total / 12), 'average') + step('Marketing % of volume', pct(r.total / r.vol), 'LTV / CAC ' + (loansPerCust * p.loan * p.gp / r.cacT).toFixed(1) + '&times;') + '</div>';
    const gap = r.mCps / r.mCac - 1;
    let c = '<div class="' + (Math.abs(gap) <= 0.1 ? 'mb-ok' : 'mb-warn') + '"><b>Check:</b> paid sessions &times; CPS = ' + gelK(r.mCps) + ' vs new clients &times; CAC = ' + gelK(r.mCac) + ' (' + (gap >= 0 ? '+' : '') + pct(gap, 0) + '). ' + (Math.abs(gap) <= 0.1 ? 'The two ways agree.' : 'They disagree: with these conversion rates the sessions you need cost ' + (gap > 0 ? 'more' : 'less') + ' than the CAC allows &mdash; either CAC ' + gel(p.cac * (1 + gap)) + ' is realistic, or the conversions must change (visit &rarr; application ' + pct(p.cr * (1 + gap), 2) + ' would close the gap at this CAC).') + '</div>';
    if (st.mode === 'budget' && haveT) {
      const need = calc(p, t, st.ttype), sessB = r.sess;
      c += '<div class="' + (r.disb >= need.disb ? 'mb-ok' : 'mb-warn') + '"><b>Against the target:</b> this budget gives ' + n0(r.disb) + ' disbursements / ' + gelK(r.vol) + ' vs the target&rsquo;s ' + n0(need.disb) + ' / ' + gelK(need.vol) + '. To reach the target with this budget you need CAC ' + gel(r.mCac / need.nw) + ' (now ' + gel(p.cac) + '), or &mdash; keeping CAC and the traffic this budget buys (' + n0(sessB) + ' sessions) &mdash; visit &rarr; application ' + pct(need.apps / sessB, 2) + ' (now ' + pct(p.cr, 2) + '), or approval ' + pct(p.ar * need.disb / r.disb) + ' (now ' + pct(p.ar) + ').</div>';
    }
    ck.innerHTML = c;

    // scenarios
    const tgtFor = () => st.mode === 'target' ? [t, st.ttype] : [r.vol, 'volume'];
    const [tt, ty] = tgtFor();
    let s = title('The three scenarios ' + (st.mode === 'target' ? 'for the target entered' : 'for the volume this budget gives') + ' (other inputs as on the left)', 5);
    s += '<tr class="logi-head"><td>Item</td><td>Conservative</td><td>Base</td><td>Ambitious</td><td>Current inputs</td></tr>';
    const P = k => Object.assign({}, st, { cr: SC[k].cr, ar: SC[k].ar, tu: SC[k].tu, cac: SC[k].cac, loan: SC[k].loan });
    const res = { cons: calc(P('cons'), tt, ty), base: calc(P('base'), tt, ty), amb: calc(P('amb'), tt, ty), cur: calc(st, tt, ty) };
    zebra = 0;
    const scr = (l, f) => '<tr class="' + (zebra++ % 2 ? 'logi-light' : 'logi-white') + '"><td>' + l + '</td>' + ['cons', 'base', 'amb', 'cur'].map(k => '<td>' + f(k) + '</td>').join('') + '</tr>';
    const pv = k => k === 'cur' ? st : SC[k];
    s += scr('Visit &rarr; application', k => pct(pv(k).cr, 2)) + scr('Approval rate', k => pct(pv(k).ar)) + scr('Take-up', k => pct(pv(k).tu)) + scr('CAC, media (&#8382;)', k => gel(pv(k).cac)) + scr('Average loan (&#8382;)', k => gel(pv(k).loan));
    s += scr('Disbursements', k => n0(res[k].disb)) + scr('Applications needed', k => n0(res[k].apps)) + scr('Sessions needed', k => n0(res[k].sess)) + scr('Media budget', k => gel(res[k].mCac)) + scr('<b>Total budget</b>', k => '<b>' + gel(res[k].total) + '</b>') + scr('Total CAC', k => gel(res[k].cacT));
    s += '<tr class="logi-white"><td>Rationale</td><td class="mb-l">' + SC.cons.why + '</td><td class="mb-l">' + SC.base.why + '</td><td class="mb-l">' + SC.amb.why + '</td><td class="mb-l">Your own inputs.</td></tr>';
    document.querySelector('#mbScenT tbody').innerHTML = s;

    // sensitivity
    const SENS = [['cr', 'Visit &rarr; application CR'], ['ar', 'Approval rate'], ['tu', 'Take-up'], ['loan', 'Average loan'], ['newShare', 'New clients&rsquo; share'], ['cac', 'CAC'], ['paidShare', 'Paid share of sessions'], ['cps', 'Cost per paid session']];
    const b0 = calc(st, tt, ty);
    zebra = 0;
    s = title('Total budget needed for the same target when one input changes (others unchanged)', 7) + '<tr class="logi-head"><td>Input</td><td>&minus;10%</td><td>Base</td><td>+10%</td><td>Budget via CAC: &minus;10% / +10%</td><td>Budget via sessions &times; CPS: &minus;10%</td><td>+10%</td></tr>';
    SENS.forEach(([k, l]) => {
      const lo = calc(Object.assign({}, st, { [k]: st[k] * 0.9 }), tt, ty), hi = calc(Object.assign({}, st, { [k]: st[k] * 1.1 }), tt, ty);
      const d = (x, y) => (x / y - 1 >= 0 ? '+' : '') + pct(x / y - 1, 1);
      s += '<tr class="' + (zebra++ % 2 ? 'logi-light' : 'logi-white') + '"><td>' + l + '</td><td>' + gelK(lo.total) + '</td><td>' + gelK(b0.total) + '</td><td>' + gelK(hi.total) + '</td><td>' + d(lo.total, b0.total) + ' / ' + d(hi.total, b0.total) + '</td><td>' + gelK(lo.mCps + st.nonMedia) + ' <small>(' + d(lo.mCps, b0.mCps) + ')</small></td><td>' + gelK(hi.mCps + st.nonMedia) + ' <small>(' + d(hi.mCps, b0.mCps) + ')</small></td></tr>';
    });
    document.querySelector('#mbSensT tbody').innerHTML = s;

    // months
    const cs = st.seas.reduce((a, b) => a + b, 0) || 12;
    const w = st.seas.map(v => v / cs);
    zebra = 0;
    s = title('2027 by month') + '<tr class="logi-head"><td>Item</td>' + MN.map(m => '<td>' + m + '</td>').join('') + '<td>Total</td><td></td></tr>';
    s += '<tr class="mb-rate"><td>Seasonality coefficient <small>(2026 disbursement index)</small></td>' + st.seas.map((v, i) => '<td><input class="mb-cell" type="number" step="0.01" data-seas="' + i + '" value="' + v.toFixed(2) + '"></td>').join('') + '<td>' + cs.toFixed(2) + '</td><td><button type="button" class="mb-btn alt" data-seasreset="1" style="padding:2px 7px">Reset</button> <button type="button" class="mb-btn alt" data-seasflat="1" style="padding:2px 7px">Flat</button></td></tr>';
    const mrow = (l, tot, f) => '<tr class="' + (zebra++ % 2 ? 'logi-light' : 'logi-white') + '"><td>' + l + '</td>' + w.map(x => '<td>' + f(tot * x) + '</td>').join('') + '<td>' + f(tot) + '</td><td></td></tr>';
    s += mrow('Sessions', r.sess, n0) + mrow('Paid sessions', r.paid, n0) + mrow('Applications', r.apps, n0) + mrow('Approvals', r.appr, n0) + mrow('Disbursements', r.disb, n0) + mrow('&nbsp;&nbsp;new clients', r.nw, n0) + mrow('Disbursed volume (&#8382;)', r.vol, n0) + mrow('Media budget (&#8382;)', r.mCac, n0);
    s += '<tr class="' + (zebra++ % 2 ? 'logi-light' : 'logi-white') + '"><td>Non-media (&#8382;, flat)</td>' + w.map(() => '<td>' + n0(st.nonMedia / 12) + '</td>').join('') + '<td>' + n0(st.nonMedia) + '</td><td></td></tr>';
    s += '<tr class="logi-total"><td>Total budget (&#8382;)</td>' + w.map(x => '<td>' + n0(r.mCac * x + st.nonMedia / 12) + '</td>').join('') + '<td>' + n0(r.total) + '</td><td></td></tr>';
    document.querySelector('#mbMonthT tbody').innerHTML = s;

    // channels
    zebra = 0;
    s = title('2027 by channel (shares from Oct&ndash;Nov 2026: sessions = GA4, applications and new-client loans = UTM last click)', 9) + '<tr class="logi-head"><td>Channel</td><td>Media budget share</td><td>Media budget</td><td>Sessions</td><td>Applications</td><td>Approvals</td><td>New-client loans</td><td>CAC (media)</td><td>Cost per application</td></tr>';
    const sumSh = Object.values(st.chShare).reduce((a, b) => a + b, 0) || 1;
    CHS.forEach(c => {
      const paidc = c in st.chShare, bsh = paidc ? st.chShare[c] / sumSh : 0, bud = r.mCac * bsh;
      const apps = r.apps * shA[c], nwc = r.nw * shN[c];
      s += '<tr class="' + (zebra++ % 2 ? 'logi-light' : 'logi-white') + '"><td>' + esc(c) + '</td><td>' + (paidc ? '<input class="mb-cell" type="number" step="1" data-ch="' + esc(c) + '" value="' + (st.chShare[c] * 100).toFixed(0) + '">%' : DASH) + '</td><td>' + (paidc ? n0(bud) : DASH) + '</td><td>' + n0(r.sess * shS[c]) + '</td><td>' + n0(apps) + '</td><td>' + n0(apps * div(r.appr, r.apps)) + '</td><td>' + n0(nwc) + '</td><td>' + (paidc ? gel(div(bud, nwc)) : '&#8382;0') + '</td><td>' + (paidc ? gel(div(bud, apps)) : '&#8382;0') + '</td></tr>';
    });
    s += '<tr class="logi-total"><td>Total</td><td>100%</td><td>' + n0(r.mCac) + '</td><td>' + n0(r.sess) + '</td><td>' + n0(r.apps) + '</td><td>' + n0(r.appr) + '</td><td>' + n0(r.nw) + '</td><td>' + gel(r.mCac / r.nw) + '</td><td>' + gel(r.mCac / r.apps) + '</td></tr>';
    document.querySelector('#mbChanT tbody').innerHTML = s;
    document.getElementById('mbPlanNote').innerHTML = 'The chain follows the brief: disbursements = target &divide; revenue per disbursement; approvals = disbursements &divide; take-up; applications = approvals &divide; approval rate; sessions = applications &divide; visit &rarr; application CR; paid sessions = sessions &times; paid share; media budget = new-client disbursements &times; target CAC, checked against paid sessions &times; CPS. Gross-profit targets use average loan &times; gross-profit %. Channel rows split the totals by the October&ndash;November shares; a paid channel&rsquo;s budget share changes only its budget and CAC, not the volumes (the volume mix would follow in practice &mdash; use the shares as a starting allocation).';
  };
  const rerender = () => renderPlan();
  renderInputs(); renderPlan();
  const pi = document.getElementById('mbInputs');
  pi.addEventListener('change', e => {
    const k = e.target.dataset.k; if (!k) return;
    if (k === 'mode' || k === 'ttype') st[k] = e.target.value;
    else if (k === 'target' || k === 'budget') st[k] = e.target.value === '' ? '' : +e.target.value;
    else if (e.target.value !== '' && +e.target.value > 0) st[k] = +e.target.value / mulOf(k);
    rerender();
  });
  pi.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.fill) { st.target = Math.round(y26[st.ttype] * +b.dataset.fill); if (st.mode === 'budget') st.budget = Math.round(sumI(total, Y) * +b.dataset.fill); }
    if (b.dataset.sc) { const S = SC[b.dataset.sc]; Object.assign(st, { cr: S.cr, ar: S.ar, tu: S.tu, cac: S.cac, loan: S.loan }); }
    renderInputs(); rerender();
  });
  root.querySelector('[data-sec="plan"]').addEventListener('change', e => {
    if (e.target.dataset.seas !== undefined) { st.seas[+e.target.dataset.seas] = Math.max(0, +e.target.value || 0); rerender(); }
    if (e.target.dataset.ch !== undefined) { st.chShare[e.target.dataset.ch] = Math.max(0, +e.target.value || 0) / 100; rerender(); }
  });
  root.querySelector('[data-sec="plan"]').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.seasreset) { st.seas = seasDef.slice(); rerender(); }
    if (b.dataset.seasflat) { st.seas = seasDef.map(() => 1); rerender(); }
  });

  // ---------- data gaps ----------
  zebra = 0;
  const gp = [
    ['Attribution model', 'Tracked UTM (website, <code>utm_conversions</code>): <b>last click</b> for the channel tables and channel CAC, first click shown for comparison. Reliable from 23 September 2026 (cookie / customer stitching, ' + pct(covOct, 0) + ' of Oct&ndash;Nov applications matched); before that IP-based, low confidence, ' + pct(div(sumI(D.utmCov, [3, 4, 5, 6, 7]), sumI(F.all.apps, [3, 4, 5, 6, 7])), 0) + ' coverage Apr&ndash;Aug and none before 15 April. For the spring&ndash;summer months the client&rsquo;s own answer (application form / call interview) is used instead. Not data-driven attribution: GA4 is not linked to applications.'],
    ['Application month vs disbursement month', '<b>Cohort</b>: an application and everything that happened to it count in the month it was submitted. Recent cohorts (November) are not final yet; the model&rsquo;s approval and take-up defaults use January&ndash;October.'],
    ['New vs repeat', 'Matched by personal number across all applications since 2019 (VoltaStoreDB keeps the full history). Applications without a personal number fall back to the customer account / e-mail and may be counted as new.'],
    ['Missing UTM', pct(1 - sumI(D.utmCov, ACT) / A('apps'), 0) + ' of ' + ACTL + ' applications have no UTM record (all of January&ndash;mid-April). GA4 also has ' + n0(sumI(D.gaCh['Other / unassigned'] || zero(), ACT)) + ' sessions in Unassigned / AI-assistant / other groups. Paid social traffic in January&ndash;March was barely tagged (GA4 shows Paid Social from February, almost none in March), so early Meta traffic sits in Organic social / Referral.'],
    ['Bot / low-quality traffic', 'GA4 engaged sessions are about two thirds of all sessions; the rest bounce within 10 seconds. No separate bot filter was applied beyond GA4&rsquo;s own.'],
    ['Duplicate applications', pct(sumI(D.dup7, ACT) / A('apps')) + ' of applications are a repeat application by the same person within 7 days; they are kept (the CRM counts them), which lowers the approval rate per application. The CRM also rejects some as &ldquo;duplicate application&rdquo;.'],
    ['Spend completeness', 'Meta / Google spend from the platforms; Oris shows ' + gelK(sumI(OC['Meta (Oris)'], ACT) + sumI(OC['Google (Oris)'], ACT)) + ' on those lines against the platforms&rsquo; ' + gelK(sumI(OC['Meta (platform)'], ACT) + sumI(OC['Google (platform)'], ACT)) + '. <b>TikTok</b>: clients name it as a source but no TikTok spend was found (no API access, nothing in Oris). Claret Horizon fees treated as non-media agency fees &mdash; to confirm with finance. Oris through 30 November.'],
    ['December', 'Forecast = average of October and November for every series (funnel, sessions, spend); month-to-date actuals are in the banner.'],
    ['Revenue', 'Gross profit = retail margin + installment markup (contractual), before credit losses, funding cost and VAT effects; no separate interest / commission income exists for Volta loans.']
  ];
  h = title('Method, definitions and data gaps', 2) + '<tr class="logi-head"><td>Topic</td><td>Detail</td></tr>';
  gp.forEach(([a, b]) => { h += '<tr class="' + (zebra++ % 2 ? 'logi-light' : 'logi-white') + '"><td>' + a + '</td><td class="mb-l" style="max-width:900px">' + b + '</td></tr>'; });
  document.querySelector('#mbGapsT tbody').innerHTML = h;

  // ---------- view switch + Excel ----------
  const showSec = v => {
    document.querySelectorAll('#mbViews button').forEach(x => x.classList.toggle('active', x.dataset.v === v));
    root.querySelectorAll('.mb-sec').forEach(s => s.classList.toggle('active', s.dataset.sec === v));
  };
  document.getElementById('mbViews').addEventListener('click', e => { const b = e.target.closest('button'); if (b) showSec(b.dataset.v); });
  // contents links: open the section first; the dashboard's shared tab-toc handler (on document, runs after this) then scrolls to data-tgo
  root.addEventListener('click', e => { const a = e.target.closest('a[data-mbsec]'); if (a) showSec(a.dataset.mbsec); });
  document.getElementById('mbXlsx').addEventListener('click', () => {
    if (typeof MKTB_XLSX === 'undefined' || !MKTB_XLSX) { alert('The Excel model is not embedded in this copy.'); return; }
    const bin = atob(MKTB_XLSX), u8 = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([u8], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
    a.download = 'Volta_Marketing_Budget_2027.xlsx'; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  });
});
/* ---------- /Marketing Budget 2027 ---------- */
