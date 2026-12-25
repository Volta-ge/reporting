/* ---------- Volta UI language layer (ui/build_ui.py, 2026-12-08) ----------
   Standing rule: every page opens in Georgian with a ქარ / EN switch (localStorage voltaLang, shared by all Volta pages).
   The report builders keep writing English; this layer swaps text for Georgian in the browser from the dictionary KA
   (ui/ka.json): key = English text with every number replaced by '#', value = Georgian with {0},{1}.. for those numbers.
   An element whose children are only text and formatting tags (b, i, br..) is translated as one unit (so a sentence keeps
   its word order); otherwise each text node on its own, never replacing elements (event listeners stay intact).
   Data (product, brand, vendor names) is simply not in the dictionary and stays as it is. */
(function () {
  'use strict';
  var KA = __KA__;   // gzip + base64 of ka.json (build_ui.py), unpacked below before the first walk: ~1/3 of the raw size
  var FMT = { B: 1, STRONG: 1, I: 1, EM: 1, BR: 1, SMALL: 1, CODE: 1, SUP: 1, SUB: 1, U: 1, MARK: 1, WBR: 1 };
  var SKIP_TAG = { SCRIPT: 1, STYLE: 1, TEXTAREA: 1, INPUT: 1, NOSCRIPT: 1, SVG: 1, svg: 1 };
  var LAT = /[A-Za-z]/, NUM = /\d[\d,.]*/g, WS = /\s+/g;
  var LANG = 'ka';
  try { LANG = localStorage.getItem('voltaLang') === 'en' ? 'en' : 'ka'; } catch (e) {}
  var root = document.documentElement;
  root.setAttribute('data-lang', LANG);
  root.lang = LANG;
  var done = [];                      // [node, kind, original] for switching back to English
  var miss = window.__i18nCollect ? (window.__i18nMiss = new Map()) : null;

  // month names inside a label ("Dec 1–8", "November 2026") are matched generically: key '@', value {m0},{m1}..
  var MF = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  var KF = ['იანვარი', 'თებერვალი', 'მარტი', 'აპრილი', 'მაისი', 'ივნისი', 'ივლისი', 'აგვისტო', 'სექტემბერი', 'ოქტომბერი', 'ნოემბერი', 'დეკემბერი'];
  var KS = ['იან', 'თებ', 'მარ', 'აპრ', 'მაი', 'ივნ', 'ივლ', 'აგვ', 'სექ', 'ოქტ', 'ნოე', 'დეკ'];
  var MON = /\b(January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sept|Sep|Oct|Nov|Dec)\b/g;
  // case forms: {m0:dan} = "from August" (აგვისტოდან), {m0:mde} = "until" (აგვისტომდე), {m0:shi} = "in" (აგვისტოში)
  var KC = {
    dan: ['იანვრიდან', 'თებერვლიდან', 'მარტიდან', 'აპრილიდან', 'მაისიდან', 'ივნისიდან', 'ივლისიდან', 'აგვისტოდან', 'სექტემბრიდან', 'ოქტომბრიდან', 'ნოემბრიდან', 'დეკემბრიდან'],
    mde: ['იანვრამდე', 'თებერვლამდე', 'მარტამდე', 'აპრილამდე', 'მაისამდე', 'ივნისამდე', 'ივლისამდე', 'აგვისტომდე', 'სექტემბრამდე', 'ოქტომბრამდე', 'ნოემბრამდე', 'დეკემბრამდე'],
    shi: ['იანვარში', 'თებერვალში', 'მარტში', 'აპრილში', 'მაისში', 'ივნისში', 'ივლისში', 'აგვისტოში', 'სექტემბერში', 'ოქტომბერში', 'ნოემბერში', 'დეკემბერში'],
    is: ['იანვრის', 'თებერვლის', 'მარტის', 'აპრილის', 'მაისის', 'ივნისის', 'ივლისის', 'აგვისტოს', 'სექტემბრის', 'ოქტომბრის', 'ნოემბრის', 'დეკემბრის']
  };
  function monKa(m, c) {
    var i = MF.indexOf(m), full = i >= 0;
    if (!full) i = MF.findIndex(function (x) { return x.slice(0, 3) === m.slice(0, 3); });
    if (i < 0) return m;
    if (c && KC[c]) return KC[c][i];
    return full ? KF[i] : KS[i];
  }
  function look(s) {
    var nums = [], mons = [];
    var k = s.replace(WS, ' ').trim().replace(NUM, function (m) { nums.push(m); return '#'; });
    var v = KA[k];
    if (v == null) {
      var mk = k.replace(MON, function (m) { mons.push(m); return '@'; });
      if (mons.length) v = KA[mk];
      if (v == null) {
        if (miss && LAT.test(mk) && !miss.has(mk)) miss.set(mk, where() + KIND);
        return null;
      }
    }
    return v.replace(/\{(m?)(\d+)(?::(\w+))?\}/g, function (m, isM, ix, c) {
      if (isM) { var mo = mons[+ix]; return mo == null ? '' : monKa(mo, c); }
      var n = nums[+ix]; return n == null ? '' : n;
    });
  }
  var cur = null, KIND = '';
  function where() { var p = cur && cur.closest ? cur.closest('.page') : null; return p ? p.getAttribute('data-page') : '_shell'; }
  function skip(el) {
    return SKIP_TAG[el.tagName] || el.isContentEditable || (el.hasAttribute && el.hasAttribute('data-i18n-skip'));
  }
  function attrs(el) {
    for (var a of ['title', 'placeholder', 'aria-label']) {
      var v = el.getAttribute(a);
      if (v && LAT.test(v)) { var t = look(v); if (t != null) { done.push([el, '@' + a, v]); el.setAttribute(a, t); } }
    }
  }
  function walk(el, inF) {
    if (el.nodeType !== 1) return;
    if (skip(el)) { if ((el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') && !el.closest('[data-i18n-skip]')) attrs(el); return; }
    if (el.closest && el.closest('[data-i18n-skip]')) return;
    cur = el;
    if (el.hasAttribute('title') || el.hasAttribute('placeholder') || el.hasAttribute('aria-label')) attrs(el);
    var leaf = true, hasText = false;
    for (var c = el.firstChild; c; c = c.nextSibling) {
      if (c.nodeType === 1) { if (!FMT[c.tagName] || c.attributes.length) leaf = false; }
      else if (c.nodeType === 3 && LAT.test(c.nodeValue)) hasText = true;
    }
    if (!leaf && !inF && rich(el)) return;
    if (leaf) {
      if (!hasText && !el.firstElementChild) return;
      var html = el.innerHTML;
      if (!LAT.test(html)) return;
      KIND = inF ? ':f' : el.firstElementChild ? ':u' : '';
      var t = look(html);
      KIND = '';
      if (t != null && !(miss && inF)) { done.push([el, 'html', html]); el.innerHTML = t; return; }
      if (!el.firstElementChild) return;
      // a formatted sentence with no whole-unit entry: fall through to its text nodes
      inF = true;
    }
    for (var n = el.firstChild; n; n = n.nextSibling) {
      if (n.nodeType === 3) {
        var s = n.nodeValue;
        if (!LAT.test(s)) continue;
        cur = el; KIND = inF ? ':f' : '';
        var r = look(s);
        if (r != null && !(miss && inF)) { /* collect mode leaves fragments English so unit keys stay clean */ done.push([n, 'text', s]); var m = s.match(/^\s*/)[0], e = s.match(/\s*$/)[0]; n.nodeValue = m + r + e; }
      } else if (n.nodeType === 1) walk(n, inF);
    }
    KIND = '';
  }
  // a sentence carrying styled inline tags (code, span.x, a[href]..): one unit, tags written as [[A]]..[[/A]], [[B/]]
  var INL = { B: 1, STRONG: 1, I: 1, EM: 1, BR: 1, SMALL: 1, CODE: 1, SUP: 1, SUB: 1, U: 1, MARK: 1, WBR: 1, SPAN: 1, A: 1, ABBR: 1, KBD: 1, VAR: 1, Q: 1, S: 1 };
  function ser(el, tags) {
    var s = '';
    for (var c = el.firstChild; c; c = c.nextSibling) {
      if (c.nodeType === 3) s += c.nodeValue;
      else if (c.nodeType === 1) {
        if (!INL[c.tagName] || tags.length > 25) return null;
        if (c.tagName === 'A' && !/^https?:/.test(c.getAttribute('href') || '')) return null;
        if (c.hasAttribute('onclick') || c.hasAttribute('data-page') || c.hasAttribute('data-i18n-skip')) return null;
        var L = String.fromCharCode(65 + tags.length); tags.push(c);
        if (c.tagName === 'BR' || c.tagName === 'WBR') s += '[[' + L + '/]]';
        else { var r = ser(c, tags); if (r == null) return null; s += '[[' + L + ']]' + r + '[[/' + L + ']]'; }
      }
    }
    return s;
  }
  function esc(t) { return t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
  function rich(el) {
    var tags = [], k = ser(el, tags);
    if (k == null || !tags.length || !LAT.test(k.replace(/\[\[\/?[A-Z]\/?\]\]/g, ''))) return false;
    KIND = ':r'; var t = look(k); KIND = '';
    if (t == null) return false;
    var out = '', parts = t.split(/\[\[(\/?)([A-Z])(\/?)\]\]/);
    for (var i = 0; i < parts.length; i += 4) {
      out += esc(parts[i]);
      if (i + 1 >= parts.length) break;
      var tg = tags[parts[i + 2].charCodeAt(0) - 65]; if (!tg) return false;
      if (parts[i + 1]) out += '</' + tg.tagName.toLowerCase() + '>';
      else { var o = tg.cloneNode(false).outerHTML, j = o.lastIndexOf('</'); out += j > 0 ? o.slice(0, j) : o; }
    }
    done.push([el, 'html', el.innerHTML]); el.innerHTML = out;
    return true;
  }
  var obs = null, pending = new Set(), queued = false;
  function flush() {
    queued = false;
    if (LANG !== 'ka') { pending.clear(); return; }
    var set = pending, list = [];
    // walk only the outermost changed elements: a re-rendered sentence must be keyed as a whole, before its <b> parts
    for (var el of set) {
      var up = el.parentNode, inner = false;
      while (up && up !== document) { if (set.has(up)) { inner = true; break; } up = up.parentNode; }
      if (!inner) list.push(el);
    }
    pending = new Set();
    for (var el2 of list) if (el2.isConnected) walk(el2);
    if (obs) obs.takeRecords();
  }
  function onMut(recs) {
    for (var r of recs) {
      if (r.type === 'childList') { for (var a of r.addedNodes) pending.add(a.nodeType === 1 ? a : r.target); }
      else if (r.type === 'characterData') { if (r.target.parentNode) pending.add(r.target.parentNode); }
      else if (r.type === 'attributes') pending.add(r.target);
    }
    if (!queued) { queued = true; (window.queueMicrotask || setTimeout)(flush); }
  }
  function start() {
    if (LANG !== 'ka') return;
    walk(document.body);
    if (!obs) obs = new MutationObserver(onMut);
    obs.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['title', 'placeholder'] });
    obs.takeRecords();
  }
  function setLang(l) {
    if (l === LANG) return;
    try { localStorage.setItem('voltaLang', l); } catch (e) {}
    LANG = l; root.setAttribute('data-lang', l); root.lang = l;
    if (l === 'en') {
      if (obs) obs.disconnect();
      for (var i = done.length - 1; i >= 0; i--) {
        var d = done[i];
        if (!d[0].isConnected) continue;
        if (d[1] === 'html') d[0].innerHTML = d[2]; else if (d[1] === 'text') d[0].nodeValue = d[2]; else d[0].setAttribute(d[1].slice(1), d[2]);
      }
      done = [];
    } else start();
    paintSw();
    var pv = document.querySelector('[data-pvlang="' + l + '"]');            // tabs with their own bilingual text follow
    if (pv) pv.click();
    try { window.dispatchEvent(new CustomEvent('voltalang', { detail: l })); } catch (e) {}
  }
  var sw;
  function paintSw() { if (sw) for (var b of sw.querySelectorAll('button')) b.setAttribute('aria-pressed', b.getAttribute('data-l') === LANG ? 'true' : 'false'); }
  function addSwitch() {
    sw = document.createElement('div');
    sw.className = 'lang-sw'; sw.setAttribute('data-i18n-skip', '');
    sw.innerHTML = '<button type="button" data-l="ka" title="ქართული">ქარ</button><button type="button" data-l="en" title="English">EN</button>';
    sw.addEventListener('click', function (e) { var b = e.target.closest('button'); if (b) setLang(b.getAttribute('data-l')); });
    document.body.appendChild(sw);
    paintSw();
  }
  window.voltaSetLang = setLang;
  window.voltaKa = function (s) { return KA && typeof KA === 'object' ? look(s) : null; };   // English text -> Georgian (the dashboard search)
  // Georgian pages stay hidden until the dictionary is unpacked and applied (a few ms), so English never flashes;
  // a 3 s safety net shows the page whatever happens.
  var held = LANG === 'ka';
  if (held) {
    var hs = document.createElement('style'); hs.textContent = 'html.i18n-wait body{visibility:hidden}';
    (document.head || root).appendChild(hs); root.classList.add('i18n-wait');
    setTimeout(release, 3000);
  }
  function release() { root.classList.remove('i18n-wait'); }
  function unpack(cb) {
    if (typeof KA !== 'string') return cb();
    try {
      var bin = atob(KA), u = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
      new Response(new Blob([u]).stream().pipeThrough(new DecompressionStream('gzip'))).text()
        .then(function (t) { KA = JSON.parse(t); cb(); }, function () { KA = {}; cb(); });
    } catch (e) { KA = {}; cb(); }    // no DecompressionStream (very old browser): the page simply stays English
  }
  var domOk = document.readyState !== 'loading', kaOk = false;
  function boot() { if (!domOk || !kaOk) return; addSwitch(); start(); release(); }
  unpack(function () { kaOk = true; boot(); });
  if (!domOk) {
    // reporting.volta.ge streams: it sends the page shell, then keeps the response open ~15 s while live data arrives,
    // so DOMContentLoaded comes late. The shell ends with build_ui's <style id="ui-style">: start as soon as it is parsed.
    var iv = setInterval(function () { if (document.getElementById('ui-style')) domReady(); }, 50);
    document.addEventListener('DOMContentLoaded', domReady);
  }
  function domReady() { if (domOk) return; domOk = true; clearInterval(iv); boot(); }
})();
