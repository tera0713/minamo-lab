/*
 * max-lab-soshin-tag.js（検証ラボ用のダミー）
 *
 * 「このページから外部へ送っている情報の一覧」を画面に出すタグの代わりです。
 * 実在の製品のタグではありません。一覧の文面もすべて架空です。
 *
 * 計測のタグ（GA4・Amplitude）との違い
 *   計測のタグ … 画面には何も出さない。ページのどこで読み込んでも結果は同じ
 *   このタグ   … 画面に一覧を出す。だから「どこに出すか」を HTML の側で決める
 *
 * 使い方：一覧を出したい場所（例：「ご注意事項」の開閉欄の中）に、次の2行を置く
 *   <div id="minamo-soshin-list">（タグが動くと、ここに外部送信の一覧が出ます）</div>
 *   <script src="（このファイルまでの道順）/max-lab-soshin-tag.js" async></script>
 *
 * 実験用のスイッチ（URL の末尾に付ける）
 *   ?soshin=off   このタグを動かさない（枠が空のまま = タグを入れる前の状態）
 */
(function () {
  'use strict';

  var BOX_ID = 'minamo-soshin-list';

  if (new URLSearchParams(location.search).get('soshin') === 'off') {
    console.info('[max-lab] 外部送信の一覧タグを動かしません（?soshin=off）');
    return;
  }

  // ラボの決めごと：/max/ 配下のページだけ Amplitude へ送っている（GTM のトリガーの条件と同じ）
  var sendsToAmplitude = /\/max\//.test(location.pathname);

  // 本物のタグは、この一覧を事業者のサーバーから受け取るはずです（未確認）。ダミーはここに直接書いています
  var LIST = [
    {
      name: 'Google アナリティクス 4',
      to: 'Google LLC',
      what: '見たページの URL、見た日時、Cookie の ID（_ga）、ブラウザの種類',
      why: 'アクセス状況の分析'
    },
    {
      name: 'Google タグ マネージャー',
      to: 'Google LLC',
      what: '見たページの URL、ブラウザの種類',
      why: 'タグの管理と配信'
    }
  ];
  if (sendsToAmplitude) {
    LIST.push({
      name: 'Amplitude',
      to: 'Amplitude, Inc.',
      what: 'ページ上の操作（クリック・スクロールなど）、画面の動きの記録（入力した文字は伏せる）、GA と同じ ID',
      why: 'ページの使いやすさの改善'
    });
  }

  function el(tag, text, className) {
    var e = document.createElement(tag);
    if (text) e.textContent = text;
    if (className) e.className = className;
    return e;
  }

  function render() {
    var box = document.getElementById(BOX_ID);
    if (!box) {
      console.warn('[max-lab] 外部送信の一覧を出す枠（id="' + BOX_ID + '"）がページにありません');
      return;
    }
    // 同じタグが2回読み込まれても、一覧は1つだけにする
    if (box.getAttribute('data-filled') === '1') return;

    var table = document.createElement('table');
    var head = document.createElement('tr');
    ['送信先（事業者）', '送られる情報', '使う目的'].forEach(function (h) {
      head.appendChild(el('th', h));
    });
    table.appendChild(head);
    LIST.forEach(function (s) {
      var tr = document.createElement('tr');
      tr.appendChild(el('td', s.name + '（' + s.to + '）'));
      tr.appendChild(el('td', s.what));
      tr.appendChild(el('td', s.why));
      table.appendChild(tr);
    });

    box.textContent = '';
    box.appendChild(table);
    box.appendChild(el('p', 'この一覧は、タグ（max-lab-soshin-tag.js）が書き込みました。文面はすべてダミーです。', 'soshin-caption'));
    box.setAttribute('data-filled', '1');
    box.classList.add('is-filled');
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', render);
  } else {
    render();
  }
})();
