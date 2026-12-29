/* DWA 共通警報画面  v1
   受信: P2P地震情報 WebSocket（即時）＋ 履歴API（切断時の補完）
   対象: 緊急地震速報（警報）/ 最大震度5弱以上 / 津波警報 / 大津波警報（日本全域）
   使い方: このファイルを script タグの src で読み込み、続けて DWAAlert.start() を呼ぶ
   気象庁の発表内容だけを表示し、独自の震度予想はしない。 */
(function (root) {
  'use strict';
  var WS = 'wss://api.p2pquake.net/v2/ws', API = 'https://api.p2pquake.net/v2/history?';
  var MIN = 60000;
  var SCALE = { 10: '1', 20: '2', 30: '3', 40: '4', 45: '5弱', 46: '5弱以上（推定）', 50: '5強', 55: '6弱', 60: '6強', 70: '7' };
  var K = {
    eew:  { rank: 90, tag: '緊急地震速報', big: '強い揺れ', sub: 'に警戒してください', bg: '#0B0B0D', fg: '#FFD600', pbg: '#FFD600', pfg: '#0B0B0D', amp: 0, img: 'eew',
            note: '気象庁が緊急地震速報（警報）を発表しました', acts: ['頭を守り、丈夫な机の下へ', 'あわてて外へ飛び出さない', '火を消すのは揺れが収まってから'] },
    s45:  { rank: 10, tag: '地震情報', num: '5', suf: '弱', bg: '#FFE600', fg: '#0B0B0D', amp: .34, img: '5jaku', note: '大半の人が、物につかまりたいと感じる揺れ' },
    s50:  { rank: 20, tag: '地震情報', num: '5', suf: '強', bg: '#FF9900', fg: '#0B0B0D', amp: .52, img: '5kyo',  note: '物につかまらないと歩くことが難しい揺れ' },
    s55:  { rank: 30, tag: '地震情報', num: '6', suf: '弱', bg: '#FF2800', fg: '#0B0B0D', amp: .7,  img: '6jaku', note: '立っていることが困難になる揺れ' },
    s60:  { rank: 40, tag: '地震情報', num: '6', suf: '強', bg: '#A50021', fg: '#FFFFFF', amp: .86,  img: '6kyo',  note: 'はわないと動くことができない揺れ' },
    s70:  { rank: 50, tag: '地震情報', num: '7', suf: '',   bg: '#B40068', fg: '#FFFFFF', amp: 1,   img: '7',     note: '揺れにほんろうされ、動くこともできない揺れ' },
    tw:   { rank: 70, tag: '津波', big: '津波警報', sub: 'すぐに避難', bg: '#FF2800', fg: '#0B0B0D', wave: .5, img: 'tsunami', note: '高いところで3mの津波が予想されます' },
    tmw:  { rank: 100, tag: '津波', big: '大津波警報', sub: '今すぐ避難', bg: '#9A00C8', fg: '#FFFFFF', wave: 1, img: 'otsunami', note: '3mを超える津波が予想されます' }
  };
  K.s45.acts = K.s50.acts = ['落ちてくる物、割れたガラスに注意', '火の元を確かめる', '同じくらいの地震に注意'];
  K.s55.acts = K.s60.acts = K.s70.acts = ['落ちてくる物、割れたガラスに注意', '傾いた建物や塀に近づかない', '避難するときはブレーカーを切る'];
  K.tw.acts = K.tmw.acts = ['高台や津波避難ビルへ', '海や川に近づかない', '解除されるまで戻らない'];
  Object.keys(K).forEach(function (k) { K[k].pbg = K[k].pbg || '#0B0B0D'; K[k].pfg = K[k].pfg || '#FFFFFF'; });

  /* 色面の下端。地震は震度に応じた揺れの波形、津波は波、緊急地震速報は「小さな揺れだけ届いた」波形 */
  function edge(kind, w, h) {
    var d = K[kind], p = 'M0 ' + h + ' L0 ', x, y, i, n = 150, seed = 7, base = h * .55;
    function r() { seed = (seed * 16807) % 2147483647; return seed / 2147483647 - .5; }
    if (d.wave) {
      var a = h * .42 * (.45 + d.wave * .55); p += (base + a * .6);
      var c = d.wave > .6 ? 2 : 3, s = w / c;
      for (i = 0; i < c; i++) p += ' C' + (i * s + s * .45) + ' ' + (base + a * .7) + ' ' + (i * s + s * .5) + ' ' + (base - a) + ' ' + (i * s + s * .78) + ' ' + (base - a) +
        ' C' + (i * s + s * .66) + ' ' + (base - a * .3) + ' ' + (i * s + s * .8) + ' ' + (base + a * .6) + ' ' + ((i + 1) * s) + ' ' + (base + a * .6);
    } else {
      p += base;
      for (i = 1; i <= n; i++) {
        var t = i / n, e = kind === 'eew' ? (t > .62 ? .16 : 0) : (t < .16 ? 0 : t < .3 ? .12 : Math.exp(-(t - .3) * 2.1));
        x = t * w; y = base + (i % 2 ? 1 : -1) * (.45 + Math.abs(r()) * 1.1) * e * h * .44 * (kind === 'eew' ? 1 : d.amp);
        p += ' L' + x.toFixed(1) + ' ' + y.toFixed(1);
      }
    }
    return '<svg class="edge" viewBox="0 0 ' + w + ' ' + h + '" preserveAspectRatio="none" aria-hidden="true"><path fill="' + d.pbg + '" d="' + p + ' L' + w + ' ' + h + ' Z"/></svg>';
  }

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); }
  function ms(s) { var m = String(s || '').match(/(\d+)\/(\d+)\/(\d+) (\d+):(\d+)(?::(\d+))?/); return m ? Date.UTC(+m[1], m[2] - 1, +m[3], m[4] - 9, +m[5], +(m[6] || 0)) : NaN; }
  function hm(s) { var m = String(s || '').match(/(\d+)\/(\d+)\/(\d+) (\d+):(\d+)/); return m ? (+m[2]) + '月' + (+m[3]) + '日 ' + (+m[4]) + '時' + m[5] + '分' : ''; }
  function uniq(a) { return a.filter(function (x, i) { return x && a.indexOf(x) === i; }); }
  function title(a) { var d = K[a.kind]; return d.num ? '最大震度' + d.num + d.suf : a.kind === 'eew' ? '緊急地震速報' : d.big; }

  /* 受信データ → 警報。対象外は null、解除・取消は {slot, clear:true} */
  function normalize(r) {
    if (!r) return null;
    var e = r.earthquake || {}, hy = e.hypocenter || {}, is = r.issue || {};
    if (r.code === 556) {
      if (r.test) return null;
      if (r.cancelled) return { slot: 'eew', clear: true, why: '緊急地震速報は取り消されました', at: ms(is.time || r.time), ev: is.eventId };
      return { slot: 'eew', kind: 'eew', key: 'eew' + (is.eventId || r.id), at: ms(is.time || r.time), time: is.time || r.time, place: hy.name || '',
        groups: [{ h: '強い揺れに警戒する地域', a: uniq((r.areas || []).map(function (x) { return x.name; })) }] };
    }
    if (r.code === 551) {
      var m = e.maxScale; if (is.type === 'Foreign' || !(m >= 45)) return null;
      if (m === 46) m = 45;
      var g = [70, 60, 55, 50, 46, 45].map(function (s) {
        return { h: '震度' + SCALE[s], a: uniq((r.points || []).filter(function (p) { return p.scale === s; }).map(function (p) { return p.isArea || p.addr.indexOf(p.pref) === 0 ? p.addr : p.pref + p.addr; })) };
      }).filter(function (x) { return x.a.length; });
      return { slot: 'quake', kind: 's' + m, key: 'q' + e.time, at: ms(is.time || r.time), time: e.time, place: hy.name || '', mag: hy.magnitude > 0 ? hy.magnitude : null,
        depth: hy.depth >= 0 ? hy.depth : null, tsu: e.domesticTsunami, prompt: is.type === 'ScalePrompt', groups: g };
    }
    if (r.code === 552) {
      var ar = r.areas || [], M = ar.filter(function (x) { return x.grade === 'MajorWarning'; }), W = ar.filter(function (x) { return x.grade === 'Warning'; });
      if (r.cancelled || (!M.length && !W.length)) return { slot: 'tsunami', clear: true, at: ms(is.time || r.time), why: r.cancelled ? '津波予報は解除されました' : '津波警報は津波注意報などに切り替わりました。海岸には近づかないでください' };
      function f(x) { var o = x.maxHeight && x.maxHeight.description, t = x.firstHeight || {}; return x.name + (o ? '（' + o + (t.arrivalTime ? '、' + String(t.arrivalTime).slice(11, 16) + 'ごろ' : t.condition ? '、' + t.condition : '') + '）' : ''); }
      return { slot: 'tsunami', kind: M.length ? 'tmw' : 'tw', key: 't' + (is.time || r.time), at: ms(is.time || r.time), time: is.time || r.time, place: '',
        groups: [{ h: '大津波警報', a: M.map(f) }, { h: '津波警報', a: W.map(f) }].filter(function (x) { return x.a.length; }) };
    }
    return null;
  }

  var TSU = { None: 'この地震による津波の心配はありません。', Checking: '津波の有無は、気象庁が調査中です。', Unknown: '津波の有無は、まだ分かっていません。', NonEffective: '若干の海面変動があるかもしれませんが、被害の心配はありません。', Watch: '津波注意報が発表されています。海岸から離れてください。', Warning: '津波警報などが発表されています。すぐに高台へ避難してください。' };

  /* 6弱以上で津波の有無が未確定、または警報等が出ているときだけ、高台への避難を先頭に出す */
  function acts(a) { var l = K[a.kind].acts; return a.slot === 'quake' && K[a.kind].rank >= 30 && ['None', 'NonEffective', 'Watch'].indexOf(a.tsu) < 0 ? ['海の近くでは、すぐ高台へ'].concat(l) : l; }

  /* 投稿文。to = 'ig' | 'line' */
  function article(a, to, test) {
    var d = K[a.kind], q = a.slot === 'quake', L = [], lim = to === 'ig' ? 900 : 1500;
    /* 公開投稿に使っても本物と間違われないよう、テストは専用の短い文にする（震度・地域・気象庁の名前・#地震は入れない） */
    if (test) return ['【テスト】これは配信テストです', '', '実際の災害情報ではありません。避難などの必要はありません。', '', '警報が正しく届くかを確かめるため、DWA防災情報センター、DWAニュースデスク、SOSビーコン、Instagram、公式LINEで一斉にテストをしています。', '', '画像は「' + title(a) + '」のときの見本です。本当の警報のときは、「テスト」の文字は付きません。', '', 'この機会に、家族との連絡方法や避難場所を確かめておきましょう。', '', 'https://bousai0111.info/', '発信：DWA防災情報センター'].concat(to === 'ig' ? ['', '#配信テスト #防災 #DWA防災情報センター'] : []).join('\n');
    L.push('【' + title(a) + '】' + (a.kind === 'eew' ? '強い揺れに警戒してください' : a.kind === 'tmw' ? '今すぐ高台へ避難してください' : a.kind === 'tw' ? 'すぐに高台へ避難してください' : '強い揺れを観測しました'), '');
    L.push((q ? '発生：' : '発表：') + hm(a.time));
    if (a.slot !== 'tsunami') L.push('震源：' + (a.place || '調査中'));
    if (q) { if (a.mag) L.push('規模：M' + a.mag.toFixed(1)); if (a.depth != null && a.place) L.push('深さ：' + (a.depth === 0 ? 'ごく浅い' : a.depth + 'km')); L.push('', '■津波', TSU[a.tsu] || TSU.Unknown); }
    a.groups.forEach(function (g) {
      var s = '', i; for (i = 0; i < g.a.length; i++) { if (s.length + g.a[i].length > lim) break; s += (s ? '、' : '') + g.a[i]; }
      L.push('', '■' + g.h, s + (i < g.a.length ? ' ほか' + (g.a.length - i) + 'か所' : '')); lim -= s.length;
    });
    L.push('', '■今すること'); acts(a).forEach(function (x, i) { L.push((i + 1) + '. ' + x); });
    L.push('', '情報は変わることがあります。最新の内容は気象庁やテレビ・ラジオ、お住まいの市区町村の発表で確かめてください。');
    L.push('', '最新情報：https://bousai0111.info/', '情報：気象庁発表（P2P地震情報 経由）', '発信：DWA防災情報センター');
    if (to === 'ig') L.push('', a.slot === 'tsunami' ? '#津波 #' + title(a) + ' #避難 #防災 #DWA防災情報センター' : '#地震 #' + (q ? '地震情報' : '緊急地震速報') + ' #防災 #DWA防災情報センター');
    return L.join('\n');
  }

  var CSS = '#dwaAlert{position:fixed;inset:0;z-index:2147483000;display:none;flex-direction:column;overflow-y:auto;-webkit-overflow-scrolling:touch;font-family:"Hiragino Kaku Gothic ProN","Hiragino Sans","Noto Sans JP","Noto Sans CJK JP","Yu Gothic",Meiryo,sans-serif;line-height:1.4;text-align:left;letter-spacing:0;background:var(--pb);color:var(--pf)}' +
    '#dwaAlert.on{display:flex}#dwaAlert *{box-sizing:border-box;margin:0;padding:0}' +
    '#dwaAlert .test{background:#fff;color:#0B0B0D;text-align:center;font-weight:800;font-size:16px;padding:8px 6px;border-bottom:3px dashed #0B0B0D}' +
    '#dwaAlert .top{background:var(--bg);color:var(--fg);padding:max(16px,env(safe-area-inset-top)) max(18px,calc(50vw - 520px)) 0}' +
    '#dwaAlert .row{display:flex;flex-wrap:wrap;gap:4px 14px;align-items:baseline;font-weight:700;font-size:17px}#dwaAlert .row b{font-size:21px;font-weight:900}' +
    '#dwaAlert h1{font-weight:900;line-height:1.02;margin:10px 0 8px;font-size:clamp(54px,17vw,150px);color:inherit;text-shadow:none;white-space:nowrap}' +
    '#dwaAlert h1 i{font-style:normal;font-size:clamp(25px,6.6vw,58px);display:block;line-height:1.3}#dwaAlert h1.n{font-size:clamp(120px,min(38vw,34vh),300px);line-height:.95}#dwaAlert h1.n small{font-size:.5em;font-weight:900}#dwaAlert h1.n i{font-size:clamp(26px,6vw,48px)}' +
    '#dwaAlert .big5{font-size:clamp(54px,16.5vw,150px)}#dwaAlert .place{font-size:clamp(20px,4.6vw,30px);font-weight:800}#dwaAlert .tsu{font-size:18px;font-weight:700;margin-top:4px}' +
    '#dwaAlert .ew{background:linear-gradient(var(--bg) 97%,var(--pb) 97%);line-height:0;margin-bottom:-1px;position:relative}#dwaAlert .edge{display:block;width:100%;height:clamp(56px,11vh,120px)}' +
    '#dwaAlert .bot{flex:1;padding:14px max(18px,calc(50vw - 520px)) calc(20px + env(safe-area-inset-bottom));display:grid;gap:20px;align-content:start}' +
    '#dwaAlert ol{list-style:none;display:grid;gap:10px}#dwaAlert li{font-size:clamp(20px,5vw,28px);font-weight:800;line-height:1.35;padding-left:1.7em;position:relative}#dwaAlert li b{position:absolute;left:0;font-weight:900}' +
    '#dwaAlert h2{font-size:17px;font-weight:800;color:inherit;margin-bottom:2px}#dwaAlert .ar p{font-size:18px;font-weight:600;line-height:1.6;max-height:9.6em;overflow:auto}#dwaAlert .ar>div+div{margin-top:12px}' +
    '#dwaAlert .bt{display:flex;flex-wrap:wrap;gap:10px}#dwaAlert .bt a,#dwaAlert .bt button{flex:1 1 150px;min-height:54px;font:inherit;font-size:17px;font-weight:800;border:2px solid var(--pf);background:transparent;color:var(--pf);border-radius:4px;display:flex;align-items:center;justify-content:center;text-align:center;text-decoration:none;padding:6px 12px;cursor:pointer}' +
    '#dwaAlert .bt a{background:var(--pf);color:var(--pb)}#dwaAlert :focus-visible{outline:4px solid #00AAFF;outline-offset:2px}#dwaAlert .src{font-size:14px;font-weight:500}' +
    '@media(min-width:900px){#dwaAlert .bot{grid-template-columns:1fr 1fr;gap:24px 48px}#dwaAlert .bt,#dwaAlert .src{grid-column:1/-1}}' +
    '#dwaNote{position:fixed;left:12px;right:12px;bottom:12px;z-index:2147483001;background:#fff;color:#0B0B0D;border:3px solid #0B0B0D;padding:14px 16px;font:700 18px/1.5 "Hiragino Sans","Noto Sans JP",sans-serif;border-radius:4px}';

  var box, act = {}, gone = {}, opt = { sound: true }, ctx, sndT, lastFocus;
  function dom() {
    if (box) return; var s = document.createElement('style'); s.textContent = CSS; document.head.appendChild(s);
    box = document.createElement('div'); box.id = 'dwaAlert'; box.setAttribute('role', 'alertdialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-labelledby', 'dwaAlertT'); box.tabIndex = -1; document.body.appendChild(box);
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && box.classList.contains('on')) hide(); });
  }
  /* 緊急地震速報の直後1分は最優先。以降は大津波警報 > 津波警報 > 震度 */
  function rank(a) { return a.kind === 'eew' && Date.now() - a.got < MIN ? 200 : a.kind === 'eew' ? 5 : K[a.kind].rank; }
  function top() { return Object.keys(act).map(function (k) { return act[k]; }).filter(function (a) { return gone[a.slot] !== a.key + a.kind; }).sort(function (x, y) { return rank(y) - rank(x); }); }
  function render(ring) {
    dom(); var l = top(), a = l[0];
    if (!a) { box.classList.remove('on'); document.documentElement.style.overflow = ''; mute(); if (lastFocus && lastFocus.focus) lastFocus.focus(); return; }
    var d = K[a.kind], ot = l.slice(1).map(title);
    box.style.setProperty('--bg', d.bg); box.style.setProperty('--fg', d.fg); box.style.setProperty('--pb', d.pbg); box.style.setProperty('--pf', d.pfg);
    var info = a.slot === 'tsunami' ? d.note : (a.place ? '震源 ' + a.place : '震源は調査中') + (a.mag ? '　M' + a.mag.toFixed(1) : '') + (a.slot === 'quake' && a.place && a.depth != null ? '　深さ' + (a.depth === 0 ? 'ごく浅い' : a.depth + 'km') : '');
    box.innerHTML = (a.test ? '<div class="test">【テスト】実際の災害情報ではありません</div>' : '') +
      '<div class="top"><div class="row"><b>' + d.tag + '</b><span>' + esc(hm(a.time)) + (a.slot === 'quake' ? ' 発生' : ' 発表') + '</span>' + (ot.length ? '<span>ほかに発表中：' + ot.join('、') + '</span>' : '') + '</div>' +
      (d.num ? '<h1 class="n" id="dwaAlertT"><i>' + (a.test ? '【テスト】' : '') + '最大震度</i>' + d.num + '<small>' + d.suf + '</small></h1>' : '<h1 id="dwaAlertT" class="' + (d.big.length > 4 ? 'big5' : '') + '">' + (a.test ? '<i>【テスト】</i>' : '') + d.big + '<i>' + d.sub + '</i></h1>') +
      '<p class="place">' + esc(info) + '</p>' + (a.slot === 'quake' ? '<p class="tsu">' + (TSU[a.tsu] || TSU.Unknown) + '</p>' : '') + '</div><div class="ew">' + edge(a.kind, 1200, 120) + '</div>' +
      '<div class="bot"><ol>' + acts(a).map(function (x, i) { return '<li><b>' + (i + 1) + '</b>' + x + '</li>'; }).join('') + '</ol><div class="ar">' +
      a.groups.map(function (g) { return '<div><h2>' + g.h + '</h2><p>' + esc(g.a.join('、')) + '</p></div>'; }).join('') + '</div>' +
      '<div class="bt"><a target="_blank" rel="noopener" href="https://www.jma.go.jp/bosai/map.html#contents=' + (a.slot === 'tsunami' ? 'tsunami' : 'earthquake_map') + '">気象庁の情報</a><button type="button" data-m>音を止める</button><button type="button" data-c>閉じる</button></div>' +
      '<p class="src">' + (a.test ? 'これは配信テストです。気象庁の発表ではありません。' : '気象庁発表（P2P地震情報 経由）。') + '通信の状況で遅れたり届かなかったりすることがあります。スマホの緊急速報メールやテレビ・ラジオも合わせて確認してください。</p></div>';
    box.querySelector('[data-m]').onclick = mute; box.querySelector('[data-c]').onclick = hide;
    if (!box.classList.contains('on')) { lastFocus = document.activeElement; box.classList.add('on'); box.scrollTop = 0; box.focus({ preventScroll: true }); }
    document.documentElement.style.overflow = 'hidden';
    if (ring && opt.sound && !a.silent) { if (opt.quiet) setTimeout(function () { if (box.classList.contains('on') && !opt.quiet(a)) play(a.kind); }, 400); else play(a.kind); }
  }
  function hide() { var a = top()[0]; if (a) gone[a.slot] = a.key + a.kind; mute(); render(false); }
  function note(t) { dom(); var n = document.getElementById('dwaNote') || document.body.appendChild(document.createElement('div')); n.id = 'dwaNote'; n.setAttribute('role', 'status'); n.textContent = t; clearTimeout(note.t); note.t = setTimeout(function () { n.remove(); }, 15000); }

  /* 独自の警報音（放送や携帯電話の警報音とは別の音） */
  function unlock() { try { ctx = ctx || new (root.AudioContext || root.webkitAudioContext)(); if (ctx.state === 'suspended') ctx.resume(); } catch (e) {} }
  function play(kind) {
    mute(); if (opt.play) { try { opt.play(kind); } catch (e) {} return; }
    unlock(); if (!ctx) return; var n = 0, seq = K[kind].wave ? [440, 660, 440, 660] : kind === 'eew' ? [880, 1175, 880, 1175] : [740, 740, 988];
    function go() { if (n++ > 9) return mute(); seq.forEach(function (f, i) { var o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + i * .24; o.type = 'square'; o.frequency.value = f; g.gain.setValueAtTime(.16, t); g.gain.exponentialRampToValueAtTime(.001, t + .22); o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + .23); }); }
    go(); sndT = setInterval(go, 1500);
  }
  function mute() { clearInterval(sndT); sndT = 0; if (opt.stop) try { opt.stop(); } catch (e) {} }

  function accept(a, test) {
    if (!a || (!test && opt.enabled && !opt.enabled(a))) return false; var o = act[a.slot];
    if (!test && o && !o.test && a.at < o.at) return false;               /* 古い報は捨てる */
    if (a.clear) { if (o && !(a.ev && o.key !== 'eew' + a.ev)) { delete act[a.slot]; render(false); note(a.why); if (opt.onclear) opt.onclear(a); } return false; }
    if (!test) {
      var lim = a.slot === 'eew' ? 3 * MIN : a.slot === 'quake' ? 60 * MIN : 48 * 60 * MIN;
      if (Date.now() - a.at > lim) return false;
    }
    if (!test) Object.keys(act).forEach(function (k) { if (act[k].test) delete act[k]; }); o = act[a.slot];
    a.test = !!test; a.got = o && o.key === a.key ? o.got : Date.now();
    if (o && o.key === a.key && o.kind === a.kind && a.slot === 'quake') { if (!a.place) { a.place = o.place; a.mag = o.mag; a.depth = o.depth; a.tsu = o.tsu; } }
    var up = !o || o.test !== a.test || (a.slot === 'tsunami' ? K[a.kind].rank > K[o.kind].rank : o.key !== a.key || K[a.kind].rank > K[o.kind].rank);
    if (a.slot === 'tsunami' && !up && gone.tsunami === o.key + o.kind) gone.tsunami = a.key + a.kind;   /* 同じ警報の続報では開き直さない */
    if (a.slot === 'quake' && act.eew) delete act.eew;                     /* 実際の震度が出たら速報は役目を終える */
    var nt = document.getElementById('dwaNote'); if (nt) nt.remove();
    act[a.slot] = a; render(up); if (opt.onalert) opt.onalert(a, up); return true;
  }
  function show(a, test) {
    if (test && Object.keys(act).some(function (k) { return !act[k].test; })) { note('本物の警報が出ているため、テスト表示はできません'); return false; }
    gone = {}; if (test) act = {}; a.at = a.at || Date.now(); return accept(a, test); }

  var ws, back = 1000, seen = {}, stT;
  function stat(s) { if (s !== stat.s) { stat.s = s; if (opt.onstatus) opt.onstatus(s); } }
  function take(r) { if (!r) return; var id = r.id || r._id; if (id) { if (seen[id]) return; seen[id] = 1; } accept(normalize(r)); }
  function pull() {
    return ['codes=551&codes=556&limit=20', 'codes=552&limit=1'].map(function (q) {
      return fetch(API + q, { cache: 'no-store' }).then(function (r) { if (!r.ok) throw 0; return r.json(); }).then(function (l) { l.reverse().forEach(take); if (!ws || ws.readyState !== 1) stat('poll'); }).catch(function () { if (!ws || ws.readyState !== 1) stat('off'); });
    });
  }
  function open() {
    try { ws = new WebSocket(WS); } catch (e) { stat('off'); return setTimeout(open, back = Math.min(back * 2, 30000)); }
    ws.onopen = function () { back = 1000; stat('live'); pull(); };          /* 切れていた間の分を取り戻す */
    ws.onmessage = function (e) { var r; try { r = JSON.parse(e.data); } catch (x) { return; } take(r); };
    ws.onclose = function () { stat('poll'); setTimeout(open, back + Math.random() * 500); back = Math.min(back * 2, 30000); };
  }
  /* 一斉テスト。opt.drill に書いた時刻と、drill.json の予約（タスクボタンから登録）の時刻に【テスト】を出す。
     音は鳴らさず、1回のテストにつき1台1回、1分で自動で閉じる。本物の警報が出ているときは中止する */
  var plans = {}, DRILL = 'https://bousai0111.info/alert-desk/drill.json';
  function plan(d, from) {
    var t = d && /^\d{4}\/\d\d\/\d\d \d\d:\d\d:\d\d$/.test(d.at) ? ms(d.at) : NaN, c = Number(d && d.scale) || 60;
    if (isNaN(t) || [45, 50, 55, 60, 70].indexOf(c) < 0) { delete plans[from]; return; }
    plans[from] = { t: t, at: d.at, scale: c };
  }
  function drillLoad() {
    if (document.hidden) return;
    fetch(DRILL + '?t=' + Math.floor(Date.now() / MIN), { cache: 'no-store' }).then(function (r) { if (!r.ok) throw 0; return r.json(); }).then(function (d) { plan(d, 'net'); }).catch(function () {});
  }
  function drillTick() {
    var n = Date.now(); Object.keys(plans).forEach(function (k) {
      var p = plans[k], key = 'dwa_drill_' + p.t; if (n < p.t || n >= p.t + 3 * MIN) return; delete plans[k];
      if (drillTick[key]) return; drillTick[key] = 1;
      try { if (localStorage.getItem(key)) return; localStorage.setItem(key, '1'); } catch (e) {}
      if (Object.keys(act).length) return;
      var a = normalize({ code: 551, issue: { time: p.at, type: 'DetailScale' }, earthquake: { time: p.at, maxScale: p.scale, domesticTsunami: 'None', hypocenter: { name: 'テスト（実際の地震ではありません）', magnitude: -1, depth: -1 } }, points: [{ pref: '', addr: 'テスト配信（全サイト共通）', scale: p.scale }] });
      a.silent = true; show(a, true); setTimeout(function () { if (act.quake === a) { delete act.quake; render(false); } }, MIN);
    });
  }
  function drill() { plan(opt.drill, 'page'); drillLoad(); setInterval(drillTick, 500); setInterval(drillLoad, MIN); document.addEventListener('visibilitychange', drillLoad); }
  function start(o) {
    for (var k in o || {}) opt[k] = o[k]; if (stT) return;
    ['pointerdown', 'keydown'].forEach(function (e) { document.addEventListener(e, unlock, { once: true, passive: true }); });
    pull(); open(); drill(); var i = 0;
    stT = setInterval(function () { if (!ws || ws.readyState !== 1 || ++i % 4 === 0) pull(); if (act.eew && Date.now() - act.eew.got > 5 * MIN) { delete act.eew; render(false); } }, 15000);
    document.addEventListener('visibilitychange', function () { if (!document.hidden) pull(); });
  }
  root.DWAAlert = { start: start, show: show, hide: hide, article: article, normalize: normalize, title: title, kinds: K, edge: edge, set: function (o) { for (var k in o) opt[k] = o[k]; } };
})(window);
