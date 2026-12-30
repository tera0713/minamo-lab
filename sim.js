/* sim.js … 架空の来訪者の動きを作る（検証用）。人数と割合はすべてダミー */
(function (root) {
  'use strict';

  var VISITORS = 600; // 1回に送る人数
  var FLAG = 'benefit-detail';
  var MIN = 60 * 1000;
  var DAY = 24 * 60 * MIN;

  // 同じ種からは、いつも同じ並びが出る乱数
  function random(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function shuffled(n, rnd) {
    var list = [];
    for (var i = 0; i < n; i++) list.push(i);
    for (var j = n - 1; j > 0; j--) {
      var k = Math.floor(rnd() * (j + 1));
      var tmp = list[j]; list[j] = list[k]; list[k] = tmp;
    }
    return list;
  }

  // lp.js と同じ割り振り方（同じ人は、いつも同じ版になる）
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

  function pad(n, len) { return String(n).padStart(len, '0'); }

  function recorder(deviceId, start, common) {
    var events = [];
    return {
      events: events,
      add: function (name, at, props) {
        events.push({
          device_id: deviceId,
          event_type: name,
          time: Math.round(at),
          session_id: Math.round(start),
          insert_id: deviceId + '-' + pad(events.length + 1, 2), // 同じ番号のイベントは、二重に数えられない
          event_properties: Object.assign({}, common, props || {})
        });
      }
    };
  }

  // ---- 直す前：600人。人数はちょうどの数にそろえてある（改善案の根拠の数字と一致する） ----
  function buildBefore(now) {
    var rnd = random(20261230);
    var order = shuffled(VISITORS, rnd);
    var presses = {};
    var reserve = {};
    // 押した人は240人。押した回数の内訳：1回96人・2回48人・3回58人・4回26人・5回12人
    var plan = [[1, 96], [2, 48], [3, 58], [4, 26], [5, 12]];
    var at = 0;
    plan.forEach(function (p) { for (var i = 0; i < p[1]; i++) presses[order[at++]] = p[0]; });
    var pressers = shuffled(240, rnd).map(function (i) { return order[i]; });
    pressers.slice(0, 24).forEach(function (v) { reserve[v] = true; });             // 押した人の10%
    var others = shuffled(360, rnd).map(function (i) { return order[240 + i]; });
    others.slice(0, 72).forEach(function (v) { reserve[v] = true; });               // 押さなかった人の20%

    var events = [];
    for (var v = 0; v < VISITORS; v++) {
      var id = 'sim-before-' + pad(v + 1, 4);
      var start = now - DAY * 14 + rnd() * (DAY * 14 - 60 * MIN);
      var r = recorder(id, start, { stage: 'before' });
      r.add('LPを見た', start);
      var t = start + (15 + rnd() * 40) * 1000;
      for (var n = 1; n <= (presses[v] || 0); n++) {
        r.add('特典ボタンを押した', t, { press_no: n });
        t += (0.6 + rnd()) * 1000;
      }
      if (reserve[v]) {
        t += (10 + rnd() * 60) * 1000;
        r.add('来店予約へ進んだ', t, { from: 'hero', pressed_benefit: presses[v] ? 'yes' : 'no' });
      }
      events = events.concat(r.events);
    }
    return { stage: 'before', visitors: VISITORS, events: events, counts: count(events) };
  }

  // ---- 直した後：1回に600人。control と treatment に分かれる ----
  function buildAb(batch, now) {
    var rnd = random(199000 + batch);
    var events = [];
    for (var v = 0; v < VISITORS; v++) {
      var id = 'sim-ab' + pad(batch, 2) + '-' + pad(v + 1, 4);
      var variant = bucket(FLAG + ':' + id) < 50 ? 'treatment' : 'control';
      var start = now - 11 * MIN + rnd() * 9 * MIN;
      var r = recorder(id, start, { stage: 'ab', flag_key: FLAG, variant: variant });
      r.add('$exposure', start);
      r.add('LPを見た', start + 5);
      var t = start + (5 + rnd() * 15) * 1000;
      var pressed = rnd() < 0.4;
      var opened = false;
      if (pressed) {
        var times = variant === 'treatment' ? 1 : 1 + Math.floor(rnd() * 3);
        for (var n = 1; n <= times; n++) {
          r.add('特典ボタンを押した', t, { press_no: n });
          t += 700;
        }
        if (variant === 'treatment') {
          r.add('特典の詳細を開いた', t);
          opened = true;
        }
      }
      var rate = !pressed ? 0.20 : (opened ? 0.22 : 0.10); // ここで決めた割合どおりの結果が出る
      if (rnd() < rate) {
        t += (5 + rnd() * 20) * 1000;
        r.add('来店予約へ進んだ', t, { from: opened ? 'benefit_detail' : 'hero', pressed_benefit: pressed ? 'yes' : 'no' });
      }
      events = events.concat(r.events);
    }
    return { stage: 'ab', batch: batch, visitors: VISITORS, events: events, counts: count(events) };
  }

  // 人数で数える（同じ人が何回押しても1人）
  function count(events) {
    var sets = {};
    function put(key, id) { (sets[key] = sets[key] || {})[id] = true; }
    events.forEach(function (e) {
      var p = e.event_properties;
      put(e.event_type, e.device_id);
      if (e.event_type === '特典ボタンを押した' && p.press_no === 3) put('3回以上押した', e.device_id);
      if (e.event_type === '来店予約へ進んだ') put('来店予約へ進んだ（ボタンを押した人＝' + p.pressed_benefit + '）', e.device_id);
      if (p.variant) put(e.event_type + '｜' + p.variant, e.device_id);
    });
    var out = {};
    Object.keys(sets).forEach(function (k) { out[k] = Object.keys(sets[k]).length; });
    return out;
  }

  root.WaveLoopSim = { VISITORS: VISITORS, buildBefore: buildBefore, buildAb: buildAb, count: count, bucket: bucket };
})(typeof window !== 'undefined' ? window : globalThis);
