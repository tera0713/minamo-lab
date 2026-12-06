/*
 * max-lab-tags.js（検証ラボ用）
 *
 * 本番の LP では、GA のタグは別のコンテナ（MST・LAMP など）から入り、
 * Amplitude の部品は GTM-MM5ZX4VF に入っています。
 * ラボではこのファイルがその2つの代わりに、GA4（gtag.js）と自分の GTM コンテナを読み込みます。
 * 各テストページの <head> の先頭で読み込みます。
 *
 * ▼ 書き換えるのはこの2行だけ
 */
var MAX_LAB_GA4_ID = 'G-WEFY67FSJS'; // 自分の GA4 の測定ID（G- で始まる）
var MAX_LAB_GTM_ID = 'GTM-MPH855JK';  // 自分の GTM のコンテナID（GTM- で始まる）
/* ▲ ここまで */

(function () {
  'use strict';

  // ---------------------------------------------------------------
  // 実験用のスイッチ（URL の末尾に付ける）
  //   ?ga=off        GA4 を読み込まない（_ga ができない → timeout の経路）
  //   ?ga=delay3000  GA4 を 3000 ミリ秒遅らせて読み込む（waited の経路）
  //   ?lab=dup       値の違う _ga をこのページのパスにもう1つ作る（曖昧の経路）
  //   ?lab=clear     ?lab=dup で作った _ga を消す
  // ---------------------------------------------------------------
  // 先頭の2行を書き換え忘れていないか
  var notSet = [];
  if (/X{4}/.test(MAX_LAB_GA4_ID)) notSet.push('GA4 の測定ID');
  if (/X{4}/.test(MAX_LAB_GTM_ID)) notSet.push('GTM のコンテナID');
  if (notSet.length) {
    console.warn('[max-lab] max-lab-tags.js の先頭で ' + notSet.join('・') + ' を書き換えてください');
  }

  var params = new URLSearchParams(location.search);
  var gaMode = params.get('ga') || '';
  var labMode = params.get('lab') || '';

  function readCookie(name) {
    var m = document.cookie.match(new RegExp('(?:^|;\\s*)' + name + '=([^;]*)'));
    return m ? decodeURIComponent(m[1]) : '';
  }

  if (labMode === 'dup') {
    var real = readCookie('_ga');
    var pm = real.match(/^(GA\d+\.\d+\.)/);
    if (pm) {
      document.cookie = '_ga=' + pm[1] + '1111111111.1111111111; path=' + location.pathname + '; max-age=3600';
      console.info('[max-lab] 値の違う _ga をもう1つ作りました（path=' + location.pathname + '）');
    } else {
      console.warn('[max-lab] まだ _ga がありません。一度ふつうに開いてから ?lab=dup を付けてください');
    }
  }
  if (labMode === 'clear') {
    document.cookie = '_ga=; path=' + location.pathname + '; max-age=0';
    console.info('[max-lab] ?lab=dup で作った _ga を消しました');
  }

  // ---------------------------------------------------------------
  // GTM（本番の GTM-MM5ZX4VF の代わり）
  // ---------------------------------------------------------------
  window.dataLayer = window.dataLayer || [];
  if (!/X{4}/.test(MAX_LAB_GTM_ID)) {
    window.dataLayer.push({ 'gtm.start': new Date().getTime(), event: 'gtm.js' });
    var gtm = document.createElement('script');
    gtm.async = true;
    gtm.src = 'https://www.googletagmanager.com/gtm.js?id=' + encodeURIComponent(MAX_LAB_GTM_ID);
    document.head.appendChild(gtm);
  }

  // ---------------------------------------------------------------
  // GA4（本番では別のコンテナから入る GA のタグの代わり）
  // ---------------------------------------------------------------
  window.gtag = window.gtag || function () { window.dataLayer.push(arguments); };
  function loadGa() {
    var ga = document.createElement('script');
    ga.async = true;
    ga.src = 'https://www.googletagmanager.com/gtag/js?id=' + encodeURIComponent(MAX_LAB_GA4_ID);
    document.head.appendChild(ga);
    window.gtag('js', new Date());
    window.gtag('config', MAX_LAB_GA4_ID);
  }
  var delay = /^delay(\d+)$/.exec(gaMode);
  if (/X{4}/.test(MAX_LAB_GA4_ID)) {
    // 測定IDが未設定のときは読み込まない（上で警告済み）
  } else if (gaMode === 'off') {
    console.info('[max-lab] GA4 を読み込みません（?ga=off）');
  } else if (delay) {
    console.info('[max-lab] GA4 を ' + delay[1] + ' ミリ秒遅らせて読み込みます');
    setTimeout(loadGa, Number(delay[1]));
  } else {
    loadGa();
  }

  // ---------------------------------------------------------------
  // 検証パネル（画面の右下）：_ga・診断値・Amplitude の Device ID を並べて見る
  // ---------------------------------------------------------------
  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function gaCookies() {
    var out = [];
    document.cookie.split(';').forEach(function (part) {
      var c = part.replace(/^\s+/, '');
      if (c.indexOf('_ga=') === 0) out.push(decodeURIComponent(c.substring(4)));
    });
    return out;
  }

  // Amplitude の Device ID：GTM テンプレートの SDK から取り、取れなければ Cookie（AMP_…）から読む
  function ampDeviceIds() {
    var ids = [];
    try {
      if (window.amplitudeGTM && typeof window.amplitudeGTM.getDeviceId === 'function') {
        var d = window.amplitudeGTM.getDeviceId();
        if (typeof d === 'string' && d) ids.push({ from: 'SDK', id: d });
      }
    } catch (e) { /* 読めなければ Cookie を見る */ }
    if (ids.length) return ids;
    document.cookie.split(';').forEach(function (part) {
      var c = part.replace(/^\s+/, '');
      if (c.indexOf('AMP_') !== 0 || c.indexOf('AMP_MKTG_') === 0) return;
      var name = c.substring(0, c.indexOf('='));
      var val = c.substring(c.indexOf('=') + 1);
      var decoders = [
        function (v) { return JSON.parse(decodeURIComponent(atob(decodeURIComponent(v)))); },
        function (v) { return JSON.parse(atob(decodeURIComponent(v))); }
      ];
      for (var i = 0; i < decoders.length; i++) {
        try {
          var o = decoders[i](val);
          if (o && o.deviceId) { ids.push({ from: name, id: o.deviceId }); return; }
        } catch (e) { /* 次の読み方を試す */ }
      }
    });
    return ids;
  }

  function render(panel) {
    var gas = gaCookies();
    var first = gas[0] || '';
    var prefix = (first.match(/^(GA\d+\.\d+\.)/) || [null, ''])[1];
    var cid = (first.match(/^GA\d+\.\d+\.(\d+\.\d+)$/) || [null, ''])[1];
    var diag = window.__amp_max_upsell_cid_diag;
    var amp = ampDeviceIds();
    var ampText = amp.length ? amp.map(function (a) { return a.id + '（' + a.from + '）'; }).join(' / ') : '（まだ初期化されていない）';
    var match = '—';
    if (cid && amp.length) {
      match = amp.some(function (a) { return a.id === cid; }) ? '一致' : '不一致';
    }
    var rows = [];
    if (notSet.length) rows.push(['未設定', notSet.join('・')]);
    rows = rows.concat([
      ['ページのパス', location.pathname],
      ['_ga の数', String(gas.length)],
      ['_ga の前置き', prefix || '（まだない）'],
      ['GA の Client ID', cid || '（まだない）'],
      ['diag_cid_path', diag ? diag.path : '（取得タグはまだ動いていない）'],
      ['diag_cid_wait_ms', diag ? String(diag.waitMs) : '—'],
      ['Amplitude の Device ID', ampText],
      ['Client ID と一致', match]
    ]);
    var html = '<div class="lab-panel-title">検証パネル（max-lab）</div>' +
      rows.map(function (r) {
        return '<div class="lab-panel-row"><span>' + escapeHtml(r[0]) + '</span><code>' + escapeHtml(r[1]) + '</code></div>';
      }).join('');
    // 中身が変わった時だけ書き換える（Session Replay に余計な画面の変化を残さないため）
    if (html !== panel.getAttribute('data-last')) {
      panel.innerHTML = html;
      panel.setAttribute('data-last', html);
    }
  }

  function startPanel() {
    var panel = document.createElement('div');
    panel.id = 'max-lab-panel';
    // amp-block：Session Replay の録画からこのパネルを外す（LP の一部ではないため）
    panel.className = 'amp-block';
    document.body.appendChild(panel);
    render(panel);
    setInterval(function () { render(panel); }, 1000);
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', startPanel);
  } else {
    startPanel();
  }
})();
