/* check.js … 改善案の受け入れ条件5つを、実際に LP を動かして確かめる */
(function () {
  'use strict';
  var FLAG = 'benefit-detail';
  var OPENED = '特典の詳細を開いた';
  var CONDITIONS = [
    'control の人には、今と同じ画面を見せる（ボタンを押しても何も開かない）',
    'treatment の人が「特典の詳細を見る」（#benefit-button）を押すと、詳細（#benefit-detail-panel）が開く',
    '開いた詳細の中に、来店予約へ進むリンク（#benefit-reserve-link）がある',
    '詳細を開いた時に、イベント「' + OPENED + '」を1回だけ送る（flag_key と variant つき）',
    'スイッチ ' + FLAG + ' が入っていて50%ずつに分かれ、$exposure は1回の表示につき1回だけ送られる'
  ];
  var $ = function (id) { return document.getElementById(id); };
  function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

  function open(variant) {
    return new Promise(function (resolve, reject) {
      var frame = $('frame-' + variant);
      var timer = setTimeout(function () { reject(new Error('LP を開けませんでした')); }, 10000);
      frame.onload = function () {
        var w = frame.contentWindow;
        Promise.resolve(w.loopReady).then(function () { return wait(200); }).then(function () {
          clearTimeout(timer);
          if (!w.loopReady || !w.loopSent) reject(new Error('lp.js が最後まで動いていません（loopReady か loopSent がありません）'));
          else resolve(w);
        }, function (e) { clearTimeout(timer); reject(e); });
      };
      frame.src = 'lp.html?check=1&variant=' + variant + '&t=' + Date.now(); // t は、古い内容を読まないため
    });
  }
  function visible(w, selector) {
    var el = w.document.querySelector(selector);
    return !!el && el.getClientRects().length > 0 && w.getComputedStyle(el).visibility !== 'hidden';
  }
  function sent(w, name) { return w.loopSent.filter(function (e) { return e.event_type === name; }); }
  async function press(w) {
    var button = w.document.getElementById('benefit-button');
    if (!button) throw new Error('#benefit-button が見つかりません');
    button.click();
    await wait(500);
  }

  async function run() {
    var results = [];
    function put(ok, found) { results.push({ no: results.length + 1, condition: CONDITIONS[results.length], ok: !!ok, found: found }); }

    var flags = await fetch('flags.json', { cache: 'no-store' }).then(function (r) { return r.json(); });
    var control = await open('control');
    var treatment = await open('treatment');

    // 1. control
    await press(control);
    var controlOpened = visible(control, '#benefit-detail-panel') || sent(control, OPENED).length > 0;
    var controlBlocked = control.document.querySelector('dialog[open], [aria-modal="true"]');
    put(!controlOpened && !controlBlocked, controlOpened || controlBlocked ? 'control でも詳細が開いた' : '何も開かなかった');

    // 2. treatment：押すと開く
    var before = visible(treatment, '#benefit-detail-panel');
    await press(treatment);
    var after = visible(treatment, '#benefit-detail-panel');
    put(!before && after, before ? '押す前から開いている' : (after ? '押すと開いた' : '押しても開かない'));

    // 3. リンク
    var link = treatment.document.querySelector('#benefit-detail-panel #benefit-reserve-link');
    var linkOk = link && visible(treatment, '#benefit-reserve-link') && link.getAttribute('href') === '#reserve' && link.getAttribute('data-reserve') === 'benefit_detail';
    put(linkOk, !link ? '詳細の中にリンクがない' : (linkOk ? 'リンクがある（href と data-reserve も正しい）' : 'リンクはあるが、href か data-reserve が違う、または見えない'));

    // 4. イベント（もう一度押しても増えないこと）
    await press(treatment);
    var opened = sent(treatment, OPENED);
    var p = (opened[0] || {}).event_properties || {};
    put(opened.length === 1 && p.flag_key === FLAG && p.variant === 'treatment',
      opened.length === 0 ? 'イベントが送られていない' : opened.length + '回送られた（flag_key: ' + p.flag_key + '、variant: ' + p.variant + '）');

    // 5. スイッチと $exposure
    var flag = flags[FLAG] || {};
    var ex = [sent(control, '$exposure'), sent(treatment, '$exposure')];
    put(flag.enabled === true && flag.treatment_percent === 50 && ex[0].length === 1 && ex[1].length === 1,
      'スイッチ：' + (flag.enabled ? '入' : '切') + '・' + flag.treatment_percent + '%、$exposure：control ' + ex[0].length + '回・treatment ' + ex[1].length + '回');
    return results;
  }

  function finish(results, error) {
    var ok = results.filter(function (r) { return r.ok; }).length;
    var box = $('summary');
    box.className = 'note ' + (error || ok < 5 ? 'bad' : 'ok');
    box.textContent = error ? '確かめられませんでした：' + error : '5つのうち' + ok + 'つを満たしています';
    $('rows').replaceChildren.apply($('rows'), results.map(function (r) {
      var tr = document.createElement('tr');
      [String(r.no), r.condition, r.ok ? '○' : '×', r.found].forEach(function (text, i) {
        var td = document.createElement('td');
        td.textContent = text;
        if (i === 2) td.className = 'mark ' + (r.ok ? 'ok' : 'bad');
        tr.append(td);
      });
      return tr;
    }));
    $('result').textContent = JSON.stringify({ done: true, passed: ok, total: 5, error: error || null, results: results }, null, 2);
    try { localStorage.setItem('wave-loop:check', $('result').textContent); } catch (e) { /* 保存できなくても続ける */ }
  }

  $('copy').addEventListener('click', function () {
    var data = JSON.parse($('result').textContent || '{}');
    var text = '### 受け入れ条件の確認結果（' + data.passed + '/' + data.total + '）\n' +
      (data.results || []).map(function (r) { return '- [' + (r.ok ? 'x' : ' ') + '] ' + r.no + '. ' + r.condition + ' … ' + r.found; }).join('\n');
    var failed = function () { $('copied').textContent = 'コピーできませんでした。表を選んでコピーしてください'; };
    if (!navigator.clipboard) { failed(); return; }
    navigator.clipboard.writeText(text).then(function () { $('copied').textContent = 'コピーしました'; }, failed);
  });

  run().then(function (r) { finish(r); }, function (e) { finish([], e.message); });
})();
