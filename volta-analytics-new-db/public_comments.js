// The staff comments of the Full Sales Funnel list for the PUBLIC page (docs/for-sales.html on GitHub Pages, no login). User,
// 2026-12-14: show every comment in full and blur only the first name, surname, personal number and phone number ("ზედმეტი
// შეზღუდვაც არ არის მართებული"). A CSS blur alone would leave the text in the file, so a masked piece is replaced by MARK here
// (always the same length) and the page draws MARK blurred.
//
// Names come from files that live only on this computer: the customers, contacts and interview references of
// Volta_Waybills/customer360, comment_names_extra.json (misspelled names found by eye) and funnel_pii.tsv (today's applications).
// Without them publicComments() throws and build_funnel.js keeps the previous public file: never publish unmasked text.
// comment_words.json holds ordinary words, reviewed on 2026-12-14, no names: those are always shown (except the applicant's own
// name). A word seen for the first time is shown when it resembles a known word and not a name; otherwise only that word is blurred.
const fs = require('fs');
const path = require('path');
const MARK = '▒▒▒▒▒';
const SITES = /^(facebook|instagram|tiktok|linkedin|google|youtube|rs|reestri|napr|mymarket|myhome|ss)$/i;
const LOCAL = path.join(__dirname, '..', '..', 'Volta_Waybills');
const fold = t => t.normalize('NFKC').toLowerCase();   // also capital Georgian (Mtavruli)
const words = t => fold(t || '').match(/[\p{L}\p{M}]{2,}/gu) || [];
const tsv = f => {
  const L = fs.readFileSync(f, 'utf8').split('\n').filter(Boolean).map(l => l.replace(/\r$/, '').split('\t')), h = L.shift();
  return L.map(r => Object.fromEntries(h.map((k, i) => [k, r[i] || ''])));
};

// case endings: თამუნასთან → თამუნა
const END = ['ი', 'ს', 'მა', 'მ', 'ის', 'თან', 'სთან', 'ისთან', 'ზე', 'ით', 'ად', 'ო', 'იო', 'ც', 'იც', 'სა', 'ისა', 'მაც', 'საც', 'ისგან', 'სგან',
  'ისთვის', 'სთვის', 'ია', 'აა', 'ა', 'ე', 'ში', 'სო', 'მო', 'ისო', 'ვით'];
const forms = w => {
  const r = new Set([w]);
  for (const e of END) if (w.endsWith(e) && w.length - e.length >= 2) { const b = w.slice(0, -e.length); for (const v of ['', 'ი', 'ა', 'ე', 'ო']) r.add(b + v); }
  return [...r];
};
const SURNAME = /^.{3,}(შვილ|ძე(ს|მ|ზე|ო|სთან|სთვის)?$|ძის)|^.{3,}(shvili|dze)$/;
function dist(a, b, max) {   // Damerau-Levenshtein with a cut-off
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let pp, p = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const c = [i]; let low = i;
    for (let j = 1; j <= b.length; j++) {
      c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] !== b[j - 1]));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) c[j] = Math.min(c[j], pp[j - 2] + 1);
      low = Math.min(low, c[j]);
    }
    if (low > max) return max + 1;
    pp = p; p = c;
  }
  return p[b.length];
}

function load() {
  const known = new Set(JSON.parse(fs.readFileSync(path.join(__dirname, 'comment_words.json'), 'utf8')));
  const count = new Map(), own = new Map(), C360 = path.join(LOCAL, 'customer360');
  const add = t => { const w = words(t); if (w.length <= 4) for (const x of w) count.set(x, (count.get(x) || 0) + 1); return w; };
  for (const r of tsv(path.join(C360, 'customers.tsv'))) { add(r.fn); add(r.ln); }
  for (const r of tsv(path.join(C360, 'orders.tsv'))) { add(r.fn); add(r.ln); }
  for (const r of tsv(path.join(C360, 'contacts.tsv'))) if (/^(family_contact|friend_contact|coworker_info)$/.test(r.field_code)) add(r.v);
  for (const r of tsv(path.join(C360, 'interviews.tsv'))) { add(r.ref1_name); add(r.ref2_name); }
  for (const r of tsv(path.join(C360, 'ccontacts.tsv'))) add(r.label);
  for (const r of tsv(path.join(__dirname, 'funnel_pii.tsv'))) own.set(r.id, [...new Set([...add(r.oname), ...add(r.cname)])].filter(w => w.length >= 3));
  const extra = new Set(JSON.parse(fs.readFileSync(path.join(LOCAL, 'comment_names_extra.json'), 'utf8')));
  if (count.size < 5000 || own.size < 5000) throw new Error('name list too small: ' + count.size + ' names, ' + own.size + ' applications');
  return { known, count, own, extra, common: [...known].filter(w => w.length >= 5), names: [...count].filter(e => e[1] >= 5 && e[0].length >= 5).map(e => e[0]) };
}

function masker() {
  const N = load(), seen = new Map();
  const isName = w => {   // independent of the application
    if (N.known.has(w)) return false;
    if (N.extra.has(w) || SURNAME.test(w)) return true;
    const least = w.length <= 3 ? 5 : 2;
    if (forms(w).some(f => (N.count.get(f) || 0) >= least)) return true;
    if (w.length < 4) return false;                                        // short unknown fragments say nothing
    const max = w.length >= 8 ? 2 : 1;
    const like = N.common.some(k => dist(w, k, 1) <= 1 || (k.length >= 6 && w.startsWith(k.slice(0, 6))));
    if (like) return false;
    if (forms(w).some(f => f.length >= 5 && N.names.some(n => dist(f, n, 1) <= 1))) return true;
    return !(w.length >= 5 && N.common.some(k => dist(w, k, max) <= max));
  };
  const named = w => { let r = seen.get(w); if (r === undefined) seen.set(w, r = isName(w)); return r; };
  // the applicant's own name: exactly, and for a word that is not an ordinary one also with endings and typos
  const ownName = (w, own) => own.some(n => w === n || (!N.known.has(w) && ((n.length >= 4 && forms(w).includes(n)) ||
    (n.length >= 6 && w.startsWith(n.replace(/[იაეო]$/, '')) && w.length - n.length <= 5) || (n.length >= 6 && dist(w, n, 1) <= 1))));

  return (id, text) => {
    const own = N.own.get(String(id)) || [], keep = [];
    const hold = s => '\uE000' + String.fromCharCode(0xE100 + keep.push(s) - 1) + '\uE001';
    let t = text.normalize('NFKC').replace(/[\uE000-\uF8FF]/g, '');
    t = t.replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, MARK);                    // an e-mail is a name
    // a link: the shop's own pages stay, of any other only the site (a profile link is a name)
    t = t.replace(/(https?:\/\/|www\.)[^\s<>"]+/gi, u => {
      const m = u.match(/^(?:https?:\/\/)?([^\/?#]+)([^?#]*)/i), host = (m && m[1]) || '';
      return /(^|\.)volta\.ge$/i.test(host) && !/\d{7,}/.test(m[2]) ? hold(host + m[2])
        : host.split('.').map(x => /^(ge|com|net|org|www|m|me)$/i.test(x) || SITES.test(x) || (!/\d{5,}/.test(x) && !words(x).some(named)) ? hold(x) : MARK).join('.') + '/' + MARK;
    });
    t = t.replace(/(^|\D)(\d{1,2}[.\/-]\d{1,2}[.\/-](?:20\d\d|\d\d))(?!\d)/g, (_, a, d) => a + hold(d));           // dates stay
    t = t.replace(/(?:\+|00)?\s?995[\s().-]*\d(?:[\s().-]*\d){7,8}(?!\d)/g, MARK)                                  // +995 …
      .replace(/(?<!\d)5(?:[\s().\/_-]{0,2}\d){8}(?!\d)/g, MARK)                                                    // 5xx xx xx xx
      .replace(/(?<!\d)\d{2,3}(?:[\s().\/_-]{1,2}\d{2,4}){2,4}(?!\d)/g, s => { const n = s.replace(/\D/g, '').length; return n === 9 || n === 11 ? MARK : s; })
      .replace(/(?<!\d)\+?\d{2,4}(?:[\s()-]{1,2}\d{2,4}){2,5}(?!\d)/g, x => x.replace(/\D/g, '').length >= 10 ? MARK : x)      // foreign phones
      .replace(/\d{7,}/g, MARK);                                                                                    // personal numbers, phones
    t = t.replace(/[\p{L}\p{M}]+/gu, (raw, i) => {
      const w = fold(raw), before = t[i - 1] || '';
      if (w.length < 2) return raw;
      if (/^(ია|იანი|ანი|ნი|ის)$/.test(w) && /[-\d\uE001]/.test(before)) return raw;                               // an ending: 3-იანი
      if (/^\s*(ქუჩ|გამზ|მეტრო)/.test(t.slice(i + raw.length)) && !ownName(w, own)) return raw;                 // a street name
      return ownName(w, own) || named(w) ? MARK : raw;
    });
    return t.replace(/\uE000([\uE100-\uF8FF])\uE001/g, (_, c) => keep[c.charCodeAt(0) - 0xE100]);
  };
}

function publicComments(com) {
  const mask = masker(), c = {}; let shown = 0, masked = 0;
  for (const id of Object.keys(com.c)) c[id] = com.c[id].map(([at, who, text]) => {
    const t = mask(id, text); t.includes(MARK) ? masked++ : shown++; return [at, who, t];
  });
  return { data: { u: com.u, c }, shown, masked };
}
module.exports = { publicComments, masker, MARK };
