/* lp.js … LP の動きと計測（検証用）
   送ったイベントは window.loopSent にも残るので、check.html から中身を確かめられる */
(function () {
  'use strict';

  var query = new URLSearchParams(location.search);
  var checking = query.get('check') === '1'; // 受け入れ条件の確認中は、Amplitude へ送らない
  var flags = {};
  var exposed = {};
  var currentVariant = null;
  var detailSent = false;

  window.loopSent = [];

  // イベントを1件送る
  function track(name, props) {
    var properties = Object.assign({ stage: 'real', page: 'wave-loop/lp.html' }, props || {});
    window.loopSent.push({ event_type: name, event_properties: properties });
    if (checking) return;
    try { localStorage.setItem('wave-loop:lp-events', JSON.stringify(window.loopSent)); } catch (e) { /* 保存できなくても続ける */ }
    if (window.amplitude && window.amplitude.track) {
      window.amplitude.track(name, properties);
    }
  }

  // 訪問者ごとの番号（Device ID）
  function visitorId() {
    if (window.amplitude && window.amplitude.getDeviceId && window.amplitude.getDeviceId()) {
      return window.amplitude.getDeviceId();
    }
    return 'no-device-id';
  }

  // 番号を 0〜99 に割り振る。同じ人は、いつも同じ数字になる
  function bucket(text) {
    var h = 2166136261;
    for (var i = 0; i < text.length; i++) {
      h ^= text.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    h ^= h >>> 15;
    h = Math.imul(h, 2246822507);
    h ^= h >>> 13;
    return (h >>> 0) % 100;
  }

  // この人に見せる版（'control' か 'treatment'）を返す。スイッチが切れている間は null
  // URL に ?variant=treatment を付けると、版を指定して見られる
  function getVariant(flagKey) {
    var flag = flags[flagKey];
    if (!flag || !flag.enabled) return null;
    var variant = query.get('variant');
    if (variant !== 'control' && variant !== 'treatment') {
      variant = bucket(flagKey + ':' + visitorId()) < flag.treatment_percent ? 'treatment' : 'control';
    }
    if (!exposed[flagKey]) {
      exposed[flagKey] = true;
      track('$exposure', { flag_key: flagKey, variant: variant }); // どちらの版を見たかの記録（Amplitude の決まった形）
    }
    return variant;
  }

  // 来店予約へ進むリンク（data-reserve を付けたもの）を、まとめて計測する
  document.addEventListener('click', function (e) {
    var link = e.target.closest('[data-reserve]');
    if (link) track('来店予約へ進んだ', { from: link.getAttribute('data-reserve') });
  });

  // 「特典の詳細を見る」：押下回数を記録し、treatment では詳細を開く
  var pressCount = 0;
  document.getElementById('benefit-button').addEventListener('click', function () {
    pressCount += 1;
    track('特典ボタンを押した', { press_no: pressCount });
    if (currentVariant === 'treatment') {
      document.getElementById('benefit-detail-panel').hidden = false;
      if (!detailSent) {
        detailSent = true;
        track('特典の詳細を開いた', { flag_key: 'benefit-detail', variant: currentVariant });
      }
    }
  });

  // スイッチの設定を読み込んでから、LP を見たことを記録する
  window.loopReady = fetch('flags.json', { cache: 'no-store' })
    .then(function (res) { return res.json(); })
    .then(function (json) {
      flags = json;
      currentVariant = getVariant('benefit-detail');
      track('LPを見た');
    });
})();
