// The staff comments of the Full Sales Funnel list for the PUBLIC page (docs/for-sales.html on GitHub Pages, no login). User,
// 2026-12-14: show them there too, with every comment that holds personal information blurred. A blur alone would leave the text
// in the file, so a blurred comment is sent WITHOUT its text: [at, author, 0] instead of [at, author, text].
//
// Whitelist, not blacklist: a comment is shown only if EVERY word in it is in comment_words.json, a fixed list read by eye on
// 2026-12-14 (words on 8+ applications, minus names, family, health, debts, income, work, business status and addresses). A name,
// a typo or any word never seen before hides the whole comment. Long digit runs (phones, personal numbers, accounts, dates),
// birth years, e-mails and links hide it as well. Never add words to the list automatically.
const fs = require('fs');
const path = require('path');
const WORDS = new Set(JSON.parse(fs.readFileSync(path.join(__dirname, 'comment_words.json'), 'utf8')));
const fold = t => t.normalize('NFKC').toLowerCase();   // also capital Georgian (Mtavruli)
const DIGITS = /\d(?:[\s().+\-\/\\_,:]*\d){4,}/, YEAR = /(^|\D)(19\d\d|200\d|201[0-5])(\D|$)/, LINK = /@|https?|www|\.(ge|com|net|org)\b/;

function isSafe(text) {
  const t = fold(text);
  if (DIGITS.test(t) || YEAR.test(t) || LINK.test(t)) return false;
  return (t.match(/[\p{L}\p{M}]+/gu) || []).every(w => WORDS.has(w));
}
function publicComments(com) {
  const c = {}; let shown = 0, hidden = 0;
  for (const id of Object.keys(com.c)) c[id] = com.c[id].map(([at, who, text]) => isSafe(text) ? (shown++, [at, who, text]) : (hidden++, [at, who, 0]));
  return { data: { u: com.u, c }, shown, hidden };
}
module.exports = { publicComments, isSafe };
