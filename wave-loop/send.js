/* send.js … 来訪者の動きを Amplitude へ送る */
(function () {
  'use strict';
  var ENDPOINT = 'https://api2.amplitude.com/batch';
  var PER_REQUEST = 400; // 1回の通信で送るイベントの数
  var STORE = 'wave-loop:sent';
  var key = window.WAVE_LOOP.AMPLITUDE_API_KEY || '';
  var flagKey = window.WAVE_LOOP.FLAG_KEY;
  var stage = null;
  var $ = function (id) { return document.getElementById(id); };

  function load() { try { return JSON.parse(localStorage.getItem(STORE)) || {}; } catch (e) { return {}; } }
  function save(data) { try { localStorage.setItem(STORE, JSON.stringify(data)); } catch (e) { /* 保存できなくても続ける */ } }
  function message(kind, text) {
    var box = document.createElement('div');
    box.className = 'note ' + kind;
    box.textContent = text;
    $('message').replaceChildren(box);
  }
  function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

  function describe() {
    var sent = load();
    var done = (sent.ab || []).length;
    if (stage === 'before') {
      $('stage').textContent = 'いまの LP：直す前（スイッチは切れている）。直す前の14日間に来た600人の動きを送ります。何度押しても、同じ600人として数えられます。';
      $('send').textContent = '600人分を送る（直す前）';
    } else {
      $('stage').textContent = 'いまの LP：直した後（スイッチが入っている）。来訪者を control と treatment に分けて送ります。1回押すごとに、新しい600人が増えます。これまでに送った回数：' + done + '回。';
      $('send').textContent = '600人分を送る（' + (done + 1) + '回目）';
    }
  }

  function totals(ab) {
    var sum = {};
    ab.forEach(function (b) { Object.keys(b.counts).forEach(function (k) { sum[k] = (sum[k] || 0) + b.counts[k]; }); });
    return sum;
  }

  function show() {
    var sent = load();
    var rows = [];
    if (stage === 'before' && sent.before) {
      var c = sent.before.counts;
      rows = [
        ['LPを見た', c['LPを見た']],
        ['特典ボタンを押した', c['特典ボタンを押した']],
        ['　うち3回以上押した', c['3回以上押した']],
        ['来店予約へ進んだ', c['来店予約へ進んだ']],
        ['　うち特典ボタンを押した人', c['来店予約へ進んだ（ボタンを押した人＝yes）']],
        ['　うち特典ボタンを押さなかった人', c['来店予約へ進んだ（ボタンを押した人＝no）']]
      ];
    }
    if (stage === 'ab' && sent.ab && sent.ab.length) {
      var t = totals(sent.ab);
      ['control', 'treatment'].forEach(function (v) {
        rows.push(['LPを見た（' + v + '）', t['LPを見た｜' + v]]);
        rows.push(['特典の詳細を開いた（' + v + '）', t['特典の詳細を開いた｜' + v] || 0]);
        rows.push(['来店予約へ進んだ（' + v + '）', t['来店予約へ進んだ｜' + v]]);
      });
    }
    $('result').hidden = !rows.length;
    $('counts').replaceChildren.apply($('counts'), rows.map(function (r) {
      var tr = document.createElement('tr');
      var a = document.createElement('td'); a.textContent = r[0];
      var b = document.createElement('td'); b.textContent = Number(r[1]).toLocaleString('ja-JP'); b.className = 'num';
      tr.append(a, b);
      return tr;
    }));
    var last = sent.last;
    $('raw').hidden = !last;
    if (last) {
      $('request').textContent = 'POST ' + ENDPOINT + '（' + PER_REQUEST + '件ずつ、' + last.responses.length + '回に分けて送信）\nContent-Type: application/json\n\n{\n  "api_key": "' + last.keyHint + '",\n  "events": [ …' + last.eventCount.toLocaleString('ja-JP') + '件… ]\n}';
      $('sample').textContent = JSON.stringify(last.sample, null, 2);
      $('response').textContent = JSON.stringify(last.responses, null, 2);
    }
  }

  async function post(events) {
    for (var attempt = 1; attempt <= 3; attempt++) {
      var res = await fetch(ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ api_key: key, events: events })
      });
      var text = await res.text();
      var json;
      try { json = JSON.parse(text); } catch (e) { json = { code: res.status, body: text.slice(0, 200) }; }
      if (res.status === 429 && attempt < 3) { // 送りすぎの合図。30秒待ってから送り直す
        $('progress').textContent = '混み合っているため、30秒待っています…';
        await wait(30000);
        continue;
      }
      if (!res.ok) throw new Error('Amplitude の返事：' + res.status + ' ' + JSON.stringify(json));
      return json;
    }
  }

  async function send() {
    $('send').disabled = true;
    $('message').replaceChildren();
    var sent = load();
    var batch = (sent.ab || []).length + 1;
    var data = stage === 'before' ? window.WaveLoopSim.buildBefore(Date.now()) : window.WaveLoopSim.buildAb(batch, Date.now());
    var replies = [];
    try {
      for (var i = 0; i < data.events.length; i += PER_REQUEST) {
        $('progress').textContent = Math.min(i + PER_REQUEST, data.events.length).toLocaleString('ja-JP') + '／' + data.events.length.toLocaleString('ja-JP') + '件を送信中…';
        replies.push(await post(data.events.slice(i, i + PER_REQUEST)));
        await wait(300);
      }
    } catch (e) {
      $('progress').textContent = '';
      message('bad', e instanceof TypeError
        ? '送れませんでした。広告ブロックなどが Amplitude への通信を止めている可能性があります。切ってから、もう一度押してください。'
        : '送れませんでした。' + e.message);
      $('send').disabled = false;
      return;
    }
    var presser = data.events.find(function (e) { return e.event_type === (stage === 'before' ? '特典ボタンを押した' : '特典の詳細を開いた'); });
    var record = { at: new Date().toISOString(), visitors: data.visitors, eventCount: data.events.length, counts: data.counts };
    if (stage === 'before') sent.before = record;
    else sent.ab = (sent.ab || []).concat([Object.assign({ batch: batch }, record)]);
    sent.last = {
      stage: stage,
      at: record.at,
      eventCount: data.events.length,
      keyHint: key.slice(0, 4) + '…（以下は省略）',
      sample: data.events.filter(function (e) { return e.device_id === presser.device_id; }),
      responses: replies
    };
    save(sent);
    var accepted = replies.reduce(function (n, r) { return n + (r.events_ingested || 0); }, 0);
    $('progress').textContent = '';
    message('ok', data.visitors + '人・' + data.events.length.toLocaleString('ja-JP') + '件を送り、Amplitude が ' + accepted.toLocaleString('ja-JP') + '件を受け取りました。グラフに出るまで数分かかることがあります。');
    $('send').disabled = false;
    describe();
    show();
  }

  fetch('flags.json', { cache: 'no-store' })
    .then(function (r) { return r.json(); })
    .then(function (flags) {
      stage = flags[flagKey] && flags[flagKey].enabled ? 'ab' : 'before';
      describe();
      show();
      if (!/^[0-9a-f]{32}$/i.test(key)) {
        message('bad', 'config.js に Amplitude の API Key が入っていません（英数字32文字）。入れて Commit してから、1〜2分後に開き直してください。');
        return;
      }
      $('send').disabled = false;
    })
    .catch(function () { $('stage').className = 'note bad'; $('stage').textContent = 'flags.json を読めませんでした。ファイルが GitHub に入っているか確かめてください。'; });
  $('send').addEventListener('click', send);
})();
