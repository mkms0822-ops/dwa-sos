/* SOSビーコン専用 Service Worker（対象は sos/ フォルダ内だけ。サイト本体の sw.js とは別物）
   電波が無くてもアプリを起動できるよう、必要なファイルを端末に保存しておく。
   sos-beacon.html などを更新したら CACHE_NAME の日付を変えると、利用者の端末も新しい版に入れ替わる。 */
var CACHE_NAME = 'dwa-sos-2026-12-29f';
// Windows 11 のウィジェット（対応していない環境では読み込んでも何もしない）
try { importScripts('widgets/sw-widgets.js'); } catch (e) {}
var FILES = [
  './dwa-alert.js',
  './index.html',
  './sos-beacon.html',
  './sos-app.webmanifest',
  './app/index.html',
  './qrcode.js',
  './talk.js',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-192.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png',
  './icons/favicon-32.png',
  // 機能ごとの専用アプリ（app/〜/）のアイコン。ページ本体は開いたときに保存する
  './app/drive/manifest.webmanifest',
  './app/drive/icon-192.png',
  './app/drive/icon-512.png',
  './app/drive/icon-maskable-192.png',
  './app/drive/icon-maskable-512.png',
  './app/drive/apple-touch-icon.png',
  './app/panel/manifest.webmanifest',
  './app/panel/icon-192.png',
  './app/panel/icon-512.png',
  './app/panel/icon-maskable-192.png',
  './app/panel/icon-maskable-512.png',
  './app/panel/apple-touch-icon.png',
  './app/night/manifest.webmanifest',
  './app/night/icon-192.png',
  './app/night/icon-512.png',
  './app/night/icon-maskable-192.png',
  './app/night/icon-maskable-512.png',
  './app/night/apple-touch-icon.png',
  './app/mimamori/manifest.webmanifest',
  './app/mimamori/icon-192.png',
  './app/mimamori/icon-512.png',
  './app/mimamori/icon-maskable-192.png',
  './app/mimamori/icon-maskable-512.png',
  './app/mimamori/apple-touch-icon.png',
  './app/sec/manifest.webmanifest',
  './app/sec/icon-192.png',
  './app/sec/icon-512.png',
  './app/sec/icon-maskable-192.png',
  './app/sec/icon-maskable-512.png',
  './app/sec/apple-touch-icon.png',
  './app/quake/manifest.webmanifest',
  './app/quake/icon-192.png',
  './app/quake/icon-512.png',
  './app/quake/icon-maskable-192.png',
  './app/quake/icon-maskable-512.png',
  './app/quake/apple-touch-icon.png',
  './app/fall/manifest.webmanifest',
  './app/fall/icon-192.png',
  './app/fall/icon-512.png',
  './app/fall/icon-maskable-192.png',
  './app/fall/icon-maskable-512.png',
  './app/fall/apple-touch-icon.png',
  './app/phone/manifest.webmanifest',
  './app/phone/icon-192.png',
  './app/phone/icon-512.png',
  './app/phone/icon-maskable-192.png',
  './app/phone/icon-maskable-512.png',
  './app/phone/apple-touch-icon.png',
  './app/chikan/manifest.webmanifest',
  './app/chikan/icon-192.png',
  './app/chikan/icon-512.png',
  './app/chikan/icon-maskable-192.png',
  './app/chikan/icon-maskable-512.png',
  './app/chikan/apple-touch-icon.png',
  './app/beacon/manifest.webmanifest',
  './app/beacon/icon-192.png',
  './app/beacon/icon-512.png',
  './app/beacon/icon-maskable-192.png',
  './app/beacon/icon-maskable-512.png',
  './app/beacon/apple-touch-icon.png'
];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE_NAME).then(function (c) { return c.addAll(FILES.map(function (f) { return new Request(f, { cache: 'reload' }); })); }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k.indexOf('dwa-sos-') === 0 && k !== CACHE_NAME && k !== 'dwa-sos-face-1' && k !== 'dwa-sos-voice-1' && k !== 'dwa-sos-hinan' && k !== 'dwa-sos-widget' && k !== 'dwa-sos-i18n'; })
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
    // app/〜/ の入口ページは別に保存（本体の保存を上書きしない）
    var entry = /\/app\/([a-z]+\/)?(index\.html)?$/.test(url.pathname) ? url.pathname.replace(/index\.html$/, '') : '';
    // ルート（転送ページ）と本体は別々に保存する（転送ページで本体の保存を上書きしない）
    var pageKey = entry || (url.pathname === '/' || /\/index\.html$/.test(url.pathname) ? './index.html' : './sos-beacon.html');
    e.respondWith(new Promise(function (resolve) {
      var done = false;
      function fromCache() {
        if (done) return; done = true;
        caches.match(pageKey).then(function (r) { return r || caches.match('./sos-beacon.html'); }).then(function (r) { resolve(r); });
      }
      var timer = setTimeout(fromCache, 3000);
      // ブラウザのキャッシュ（最大10分）に古い版が残っていても、必ずサーバーに確認する
      fetch(req, { cache: 'no-cache' }).then(function (res) {
        if (res && res.ok) {
          var copy = res.clone();
          caches.open(CACHE_NAME).then(function (c) { c.put(pageKey, copy); });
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
