/* ===== Windows 11 のウィジェット（ウィジェットボード）
   SOSクイック起動・最新の地震情報・いまの犯罪リスク。
   ウィジェットは自動では更新されないため、ここで表示・更新・ボタン操作を行う ===== */
(function () {
  'use strict';
  if (!('widgets' in self)) return;   // ウィジェットに対応していない環境では何もしない
  try { importScripts('widgets/crime-core.js'); } catch (e) {}
  var BASE = self.registration.scope, WCACHE = 'dwa-sos-widget';
  var url = function (p) { return new URL(p, BASE).href; };
  var SC = { 10: '1', 20: '2', 30: '3', 40: '4', 45: '5弱', 46: '5弱以上', 50: '5強', 55: '6弱', 60: '6強', 70: '7' };
  var hm = function (t) { t = t || new Date(); return ('0' + t.getHours()).slice(-2) + ':' + ('0' + t.getMinutes()).slice(-2); };

  function quickData() { return fetch(url('widgets/quick-data.json'), { cache: 'no-cache' }).then(function (r) { return r.text(); }); }

  // 最新の地震（震源が分かっているもの3件）。取れないときは前回の内容を出す
  function quakeData() {
    return fetch('https://api.p2pquake.net/v2/history?codes=551&limit=20', { cache: 'no-store' }).then(function (r) { if (!r.ok) throw 0; return r.json(); }).then(function (a) {
      var items = a.filter(function (x) { return x.earthquake && x.earthquake.hypocenter && x.earthquake.hypocenter.name; }).slice(0, 3).map(function (x) {
        var e = x.earthquake, h = e.hypocenter, s = SC[e.maxScale] || '−', tm = String(e.time || '').replace(/^\d{4}\//, '').replace(/:\d\d$/, '');
        return { s: s, c: e.maxScale >= 45 ? 'Attention' : e.maxScale >= 40 ? 'Warning' : 'Default', place: h.name,
          detail: tm + (h.magnitude > 0 ? ' ・ M' + h.magnitude : '') + (h.depth > 0 ? ' ・ 深さ' + h.depth + 'km' : h.depth === 0 ? ' ・ ごく浅い' : '') + (e.domesticTsunami && e.domesticTsunami !== 'None' && e.domesticTsunami !== 'Unknown' ? ' ・ 津波に注意' : '') };
      });
      var d = JSON.stringify({ items: items, msg: items.length ? '' : '最近の地震の情報はありません', updated: hm() });
      caches.open(WCACHE).then(function (c) { c.put(url('widgets/_quake-last.json'), new Response(d)); });
      return d;
    }).catch(function () {
      return caches.open(WCACHE).then(function (c) { return c.match(url('widgets/_quake-last.json')); }).then(function (r) { return r ? r.text() : null; }).then(function (t) {
        var o = t ? JSON.parse(t) : { items: [], updated: hm() }; o.msg = 'いまは最新の情報を取れません（前回の内容を表示）'; return JSON.stringify(o);
      });
    });
  }

  function crimeData() {
    var o = self.SOSCrime ? self.SOSCrime.now() : { band: '', items: [], top: '' };
    return Promise.resolve(JSON.stringify(o));
  }

  var DATA = { 'sos-quick': quickData, 'sos-quake': quakeData, 'sos-crime': crimeData };

  function render(widget) {
    var def = widget.definition, f = DATA[def.tag]; if (!f) return Promise.resolve();
    return Promise.all([fetch(def.msAcTemplate, { cache: 'no-cache' }).then(function (r) { return r.text(); }), f()]).then(function (v) {
      return self.widgets.updateByTag(def.tag, { template: v[0], data: v[1] });
    }).catch(function () {});
  }
  function renderAll() {
    return self.widgets.matchAll({ installed: true }).then(function (ws) { return Promise.all((ws || []).map(render)); }).catch(function () {});
  }

  self.addEventListener('widgetinstall', function (e) {
    e.waitUntil((function () {
      var def = e.widget.definition, p = Promise.resolve();
      if (def.update && self.registration.periodicSync) p = self.registration.periodicSync.getTags().then(function (tags) {
        if (tags.indexOf(def.tag) < 0) return self.registration.periodicSync.register(def.tag, { minInterval: def.update * 1000 });
      }).catch(function () {});
      return p.then(function () { return render(e.widget); });
    })());
  });
  self.addEventListener('widgetuninstall', function (e) {
    e.waitUntil((function () {
      var def = e.widget.definition;
      if (e.widget.instances.length === 1 && def.update && self.registration.periodicSync) return self.registration.periodicSync.unregister(def.tag).catch(function () {});
      return Promise.resolve();
    })());
  });
  // ウィジェットボードを開いたとき・再表示されたときに、最新にする
  self.addEventListener('widgetresume', function (e) { e.waitUntil(e.widget ? render(e.widget) : renderAll()); });
  self.addEventListener('periodicsync', function (e) {
    if (!DATA[e.tag]) return;
    e.waitUntil(self.widgets.getByTag(e.tag).then(function (w) { if (w) return render(w); }));
  });
  self.addEventListener('activate', function (e) { e.waitUntil(renderAll()); });

  // ボタン：アプリの画面を開く（開いていれば、その画面に切り替える）
  var OPEN = { sos: 'sos-beacon.html#/beacon', manual: 'sos-beacon.html?w=manual', near: 'sos-beacon.html?w=near', crime: 'sos-beacon.html?w=crime' };
  self.addEventListener('widgetclick', function (e) {
    var a = e.action;
    if (a === 'refresh') { e.waitUntil(e.widget ? render(e.widget) : renderAll()); return; }
    if (a === 'quake') { e.waitUntil(self.clients.openWindow('https://www.jma.go.jp/bosai/map.html#contents=earthquake_map')); return; }
    var to = url(OPEN[a] || 'sos-beacon.html');
    e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (cs) {
      var c = cs.filter(function (x) { return /sos-beacon\.html/.test(x.url); })[0];
      if (c) { c.postMessage({ sosWidget: a }); return c.focus(); }
      return self.clients.openWindow(to);
    }));
  });
})();
