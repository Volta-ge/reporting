/* ---------- Customers > Risk Management (risk/build_risk.py) ---------- */
window.__registerPage(['riskmgmt'], function () {
  const D = typeof RISK_JSON !== 'undefined' ? RISK_JSON : null;
  if (!D || !document.getElementById('page-riskmgmt')) return;
  const MN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const DASH = '&ndash;';
  const LBL = { low: 'Low risk', medium: 'Medium risk', high: 'High risk', none: 'No risk level' };
  const CLS = { low: 'rk-low', medium: 'rk-med', high: 'rk-high', none: 'rk-none' };
  const RATED = ['low', 'medium', 'high'];
  const M = D.months, cur = D.through.slice(0, 7), done = D.through.slice(5) === '12-31';
  const n0 = v => (v === null || v === undefined) ? DASH : Math.round(v).toLocaleString('en-US');
  const pct = (a, b) => b ? (a / b * 100).toFixed(1) + '%' : DASH;
  const mLabel = m => MN[+m.slice(5) - 1] + ' ' + m.slice(0, 4) + (m === cur && !done ? ' (MTD)' : '');
  const g = (m, r, k) => D.d[m][r][k];
  const yr = (r, k) => M.reduce((s, m) => s + g(m, r, k), 0);
  const all = (m, k) => D.risks.reduce((s, r) => s + g(m, r, k), 0);
  const rated = (m, k) => RATED.reduce((s, r) => s + g(m, r, k), 0);
  const undec = (m, r) => g(m, r, 'apps') - g(m, r, 'appr') - g(m, r, 'rej');
  const head = first => '<tr class="logi-head"><td>' + first + '</td>' + M.map(m => '<td>' + mLabel(m) + '</td>').join('') + '<td>2026</td></tr>';
  const row = (cls, label, fn, yfn) => '<tr class="' + cls + '"><td>' + label + '</td>' + M.map(m => '<td>' + fn(m) + '</td>').join('') + '<td>' + yfn() + '</td></tr>';
  const set = (id, h) => { const t = document.getElementById(id); if (t) t.querySelector('tbody').innerHTML = h; };

  const ym = M.length ? mLabel(M[0]).replace(' (MTD)', '') + ' &ndash; ' + mLabel(M[M.length - 1]) : '';
  document.getElementById('riskBanner').innerHTML = '<b>Period:</b> applications submitted ' + ym + ', data through ' + D.through +
    ' (refreshed daily, ' + D.generatedAt + '). <b>Source:</b> before ' + D.cutover + ' the old CRM (myvolta.info, frozen), from ' + D.cutover +
    ' the new CRM (VoltaStoreDB) &mdash; the same cutover as Daily Mail.';

  // 1.1 counts
  let h = head('Risk level');
  D.risks.forEach(r => { h += row(CLS[r], LBL[r], m => n0(g(m, r, 'apps')), () => n0(yr(r, 'apps'))); });
  h += row('logi-total', 'All applications', m => n0(all(m, 'apps')), () => n0(D.risks.reduce((s, r) => s + yr(r, 'apps'), 0)));
  set('riskMixTable', h);

  // 1.2 shares
  const yRated = k => RATED.reduce((s, r) => s + yr(r, k), 0), yAll = k => D.risks.reduce((s, r) => s + yr(r, k), 0);
  h = head('Share');
  h += row('logi-total', 'Applications with a risk level', m => pct(rated(m, 'apps'), all(m, 'apps')), () => pct(yRated('apps'), yAll('apps')));
  RATED.forEach(r => { h += row(CLS[r] + ' rk-l1', LBL[r] + ' (of rated)', m => pct(g(m, r, 'apps'), rated(m, 'apps')), () => pct(yr(r, 'apps'), yRated('apps'))); });
  set('riskShareTable', h);

  // 2.1 2026 total by risk level
  h = '<tr class="logi-head"><td>Risk level</td><td>Applications</td><td>Approved</td><td>Approval rate</td><td>Not approved</td><td>&nbsp;&nbsp;of which rejected</td><td>&nbsp;&nbsp;of which no decision</td><td>Became a loan</td><td>Loan rate (of approved)</td></tr>';
  const sumRow = (cls, label, a, ap, rj, sg) => '<tr class="' + cls + '"><td>' + label + '</td><td>' + n0(a) + '</td><td>' + n0(ap) + '</td><td>' + pct(ap, a) + '</td><td>' + n0(a - ap) +
    '</td><td>' + n0(rj) + '</td><td>' + n0(a - ap - rj) + '</td><td>' + n0(sg) + '</td><td>' + pct(sg, ap) + '</td></tr>';
  D.risks.forEach(r => { h += sumRow(CLS[r], LBL[r], yr(r, 'apps'), yr(r, 'appr'), yr(r, 'rej'), yr(r, 'signed')); });
  h += sumRow('logi-total', 'All applications', yAll('apps'), yAll('appr'), yAll('rej'), yAll('signed'));
  set('riskSumTable', h);

  // 2.2 by month, one block per risk level
  h = head('Risk level / outcome');
  D.risks.forEach(r => {
    h += '<tr class="logi-sub"><td colspan="' + (M.length + 2) + '">' + LBL[r] + '</td></tr>';
    h += row(CLS[r], 'Applications', m => n0(g(m, r, 'apps')), () => n0(yr(r, 'apps')));
    h += row('logi-white rk-l1', 'Approved', m => n0(g(m, r, 'appr')), () => n0(yr(r, 'appr')));
    h += row('logi-white rk-l1', 'Not approved', m => n0(g(m, r, 'apps') - g(m, r, 'appr')), () => n0(yr(r, 'apps') - yr(r, 'appr')));
    h += row('logi-plain rk-l1', '&nbsp;&nbsp;of which rejected', m => n0(g(m, r, 'rej')), () => n0(yr(r, 'rej')));
    h += row('logi-plain rk-l1', '&nbsp;&nbsp;of which no decision', m => n0(undec(m, r)), () => n0(yr(r, 'apps') - yr(r, 'appr') - yr(r, 'rej')));
    h += row('ops-rate rk-l1', 'Approval rate', m => pct(g(m, r, 'appr'), g(m, r, 'apps')), () => pct(yr(r, 'appr'), yr(r, 'apps')));
    h += row('logi-white rk-l1', 'Became a loan', m => n0(g(m, r, 'signed')), () => n0(yr(r, 'signed')));
  });
  set('riskMonthTable', h);

  const notes = [
    '<b>The risk level is written only once an application is approved.</b> In 2026, practically every application that carries a risk level was approved by underwriting (or, in the new CRM, already signed as a loan); rejected and undecided applications carry none. So the &ldquo;not approved&rdquo; columns of the low / medium / high rows are close to zero by construction &mdash; the level is the CRM&rsquo;s note on an approved loan, not an input to the approval decision. The approve / reject decision itself is visible in the <i>No risk level</i> rows.',
    '<b>Old CRM (to ' + D.cutover + '):</b> <code>instalments.Risk_Status</code> &mdash; დაბალი / საშუალო / მაღალი = low / medium / high, &ldquo;0&rdquo; = none. Almost every rated application was &ldquo;medium&rdquo;; &ldquo;high&rdquo; was used 3 times and &ldquo;low&rdquo; 13 times in January&ndash;August. Approved = <code>UnderWriter_Status_ID</code> 16, rejected = 6, loan = <code>Order_Status</code> 5. In January the underwriting status was not always filled in, so loans can exceed approvals there.',
    '<b>New CRM (from ' + D.cutover + '):</b> <code>orders.crm_risk_status</code> (low / medium; &ldquo;high&rdquo; has not been used) &mdash; written when the loan is signed. Approved = <code>crm_underwriter_status_id</code> 16, rejected = 6, loan = <code>crm_order_status</code> 1 / 5 / 11.',
    '<b>Month</b> = the month the application was submitted. Recent months keep moving: applications still in progress get their decision (and risk level) later. Single-payment sales are excluded. How the risk levels actually performed against later payment delays was checked separately (2024&ndash;2025 loans: 30+ days late 4.4% low / 9.7% medium / 17.4% high).',
  ];
  document.getElementById('riskNotes').innerHTML = notes.map(t => '<li>' + t + '</li>').join('');
});
