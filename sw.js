/* SOSビーコン専用 Service Worker（対象は sos/ フォルダ内だけ。サイト本体の sw.js とは別物）
   電波が無くてもアプリを起動できるよう、必要なファイルを端末に保存しておく。
   sos-beacon.html などを更新したら CACHE_NAME の日付を変えると、利用者の端末も新しい版に入れ替わる。 */
var CACHE_NAME = 'dwa-sos-2026-12-09w';
var FILES = [
  './sos-beacon.html',
  './sos-app.webmanifest',
  './qrcode.js',
  './talk.js',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-192.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png',
  './icons/favicon-32.png'
];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE_NAME).then(function (c) { return c.addAll(FILES.map(function (f) { return new Request(f, { cache: 'reload' }); })); }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k.indexOf('dwa-sos-') === 0 && k !== CACHE_NAME && k !== 'dwa-sos-face-1' && k !== 'dwa-sos-voice-1'; })
      .map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  if (url.origin !== location.origin) return;

  // ページ本体：通信できれば最新版（3秒で諦める）、ダメなら保存済みの版で即起動
  if (req.mode === 'navigate') {
    e.respondWith(new Promise(function (resolve) {
      var done = false;
      function fromCache() {
        if (done) return; done = true;
        caches.match('./sos-beacon.html').then(function (r) { resolve(r); });
      }
      var timer = setTimeout(fromCache, 3000);
      fetch(req).then(function (res) {
        if (res && res.ok) {
          var copy = res.clone();
          caches.open(CACHE_NAME).then(function (c) { c.put('./sos-beacon.html', copy); });
          if (!done) { done = true; clearTimeout(timer); resolve(res); }
        } else { clearTimeout(timer); fromCache(); }
      }).catch(function () { clearTimeout(timer); fromCache(); });
    }));
    return;
  }

  // アイコン等：保存済みがあればそれを使う
  e.respondWith(caches.match(req, { ignoreSearch: true }).then(function (r) { return r || fetch(req); }));
});

// 録画の合図の通知を押したら、SOSアプリを前面に出す（無ければ開く）
self.addEventListener('notificationclick', function (e) {
  e.notification.close();
  var page = self.registration.scope + (FILES.indexOf('./sos-beacon.html') >= 0 ? 'sos-beacon.html' : '');
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (cs) {
    for (var i = 0; i < cs.length; i++) { if (cs[i].url.indexOf(self.registration.scope) === 0 && 'focus' in cs[i]) return cs[i].focus(); }
    return self.clients.openWindow ? self.clients.openWindow(page) : null;
  }));
});
