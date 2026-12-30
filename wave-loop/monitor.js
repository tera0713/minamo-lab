/* monitor.js … 受け渡しの実物を集めて表示する
   GitHub の公開情報（誰でも読める API）と、このブラウザに残した送信の記録だけを使う */
(function () {
  'use strict';
  var OPP = window.WAVE_LOOP.OPPORTUNITY_ID;
  var FLAG = window.WAVE_LOOP.FLAG_KEY;
  var OPENED = '特典の詳細を開いた';
  var SINCE = '2026-12-30'; // このハンズオンより前に出した PR は見ない
  var query = new URLSearchParams(location.search);
  var repo = query.get('repo') || (location.hostname.split('.')[0] + '/' + (location.pathname.split('/')[1] || ''));
  var remaining = null;
  var $ = function (id) { return document.getElementById(id); };

  // ---------- 小さな道具 ----------
  function el(tag, attrs) {
    var node = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      if (k === 'text') node.textContent = attrs[k];
      else if (k === 'class') node.className = attrs[k];
      else node.setAttribute(k, attrs[k]);
    });
    Array.prototype.slice.call(arguments, 2).forEach(function (c) { if (c !== null && c !== undefined) node.append(c); });
    return node;
  }
  function stored(key) { try { return JSON.parse(localStorage.getItem(key)); } catch (e) { return null; } }
  function short(sha) { return (sha || '').slice(0, 7); }
  function when(iso) { return iso ? new Date(iso).toLocaleString('ja-JP', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : ''; }
  function link(url, text) { return el('a', { href: url, target: '_blank', rel: 'noopener', text: text }); }
  function json(value) { return JSON.stringify(value, null, 2); }

  async function gh(path) {
    var res = await fetch('https://api.github.com/repos/' + repo + path, { headers: { Accept: 'application/vnd.github+json' } });
    var left = res.headers.get('x-ratelimit-remaining');
    if (left !== null) remaining = Number(left);
    if (res.status === 403 || res.status === 429) {
      var reset = Number(res.headers.get('x-ratelimit-reset')) * 1000;
      throw new Error('GitHub を読める回数（1時間に60回）を使い切りました。' + (reset ? when(new Date(reset).toISOString()) + ' 以降に、もう一度読んでください。' : '1時間ほど待ってください。'));
    }
    if (!res.ok) throw new Error('GitHub から読めませんでした（' + res.status + '）。リポジトリ名：' + repo);
    return res.json();
  }
  async function local(path, type) {
    var res = await fetch(path, { cache: 'no-store' });
    if (!res.ok) throw new Error(path + ' を読めませんでした');
    return type === 'json' ? res.json() : res.text();
  }

  // ---------- 集める ----------
  async function collect() {
    var d = {
      opp: await local(OPP + '.json', 'json'),
      prompt: await local('prompt.txt', 'text'),
      flags: await local('flags.json', 'json'),
      sent: stored('wave-loop:sent') || {},
      lpEvents: stored('wave-loop:lp-events') || []
    };
    try {
      var list = await gh('/pulls?state=all&per_page=30');
      list = list.filter(function (p) { return p.created_at >= SINCE && !/^Revert /.test(p.title); }); // 元に戻すための PR も除く
      var numbered = function (p) { return [p.title, p.body, p.head.ref].join(' ').replace(/-/g, '_').indexOf(OPP) !== -1; };
      var wanted = Number(query.get('pr')); // URL に ?pr=番号 を付けると、見る PR を選べる
      var hit = list.filter(function (p) { return wanted ? p.number === wanted : numbered(p); })[0];
      if (!wanted) d.unlinked = list.filter(function (p) { return !numbered(p) && p.number > (hit ? hit.number : 0); })[0]; // 番号がなく、つながらない PR
      if (hit) {
        var parts = await Promise.all([
          gh('/pulls/' + hit.number),
          gh('/pulls/' + hit.number + '/files?per_page=50'),
          gh('/pulls/' + hit.number + '/commits?per_page=50'),
          gh('/commits/' + hit.head.sha + '/check-runs?filter=all&per_page=100')
        ]);
        d.pr = parts[0]; d.files = parts[1]; d.commits = parts[2]; d.checks = parts[3].check_runs || [];
        if (d.pr.merged) {
          var deploys = await gh('/deployments?environment=github-pages&per_page=10');
          d.deploy = deploys.filter(function (x) { return x.sha === d.pr.merge_commit_sha; })[0] ||
            deploys.filter(function (x) { return x.created_at >= d.pr.merged_at; }).pop() || null;
          if (d.deploy) d.deployStatus = (await gh('/deployments/' + d.deploy.id + '/statuses?per_page=1'))[0] || null;
        }
      }
    } catch (e) { d.error = e.message; }
    return d;
  }

  // 同じ名前の作業のうち、実際に動いた最新のもの（条件に合わず飛ばされたものは除く）
  function checkRun(d, name) {
    return (d.checks || []).filter(function (c) { return c.name === name && c.conclusion !== 'skipped'; })
      .sort(function (a, b) { return String(b.started_at).localeCompare(String(a.started_at)); })[0] || null;
  }

  // ---------- 状態と鍵 ----------
  function showStatus(d) {
    var status = 'Triage（検討中）';
    var why = 'PR がまだありません。';
    if (d.pr) { status = 'In progress（進行中）'; why = 'PR が開いていて、確認を待っています。'; }
    if (d.pr && d.pr.merged) { status = 'Shipped（取り込み済み）'; why = 'PR が取り込まれました。LP に出たかどうかは、⑦で別に確かめます。'; }
    else if (d.pr && d.pr.state === 'closed') { status = 'Archive（見送り）'; why = 'PR が、取り込まれずに閉じられました。'; }
    if (d.pr && d.pr.merged && stored('wave-loop:measured')) { status = 'Measured（測定済み）'; why = '⑨で判定できました。'; }
    $('wave-status').textContent = status;
    $('wave-status-why').textContent = why + '（Wave の状態の名前に合わせて、GitHub の実物から決めています）';

    var live = d.flags[FLAG] || {};
    var ab = d.sent.ab || [];
    var deployed = d.deployStatus && d.deployStatus.state === 'success';
    var items = [
      ['改善案の番号', d.opp.id, true],
      ['ブランチ', d.pr && d.pr.head.ref],
      ['コミット', d.pr && short(d.pr.head.sha)],
      ['PR', d.pr && '#' + d.pr.number],
      ['取り込みの番号', d.pr && d.pr.merged && short(d.pr.merge_commit_sha)],
      ['公開', deployed && when(d.deployStatus.created_at)],
      ['スイッチ名', live.enabled && FLAG],
      ['見た版つきの行動データ', ab.length && (ab.length * 600).toLocaleString('ja-JP') + '人分']
    ];
    $('chain').replaceChildren.apply($('chain'), items.map(function (i) {
      return el('li', i[1] ? { class: 'done' } : {}, el('span', { class: 'label', text: i[0] }), el('span', { class: 'value', text: i[1] || 'まだ' }));
    }));
  }

  // ---------- 情報の追跡表 ----------
  function showTrace(d) {
    var ab = d.sent.last && d.sent.last.stage === 'ab' ? json(d.sent.last.sample) : null;
    var merged = d.pr && d.pr.merged;
    var checked = checkRun(d, '受け入れ条件の確認');
    var told = checkRun(d, '取り込みを Amplitude に知らせる');
    var places = [
      ['改善案', json(d.opp)],
      ['② 指示文', d.prompt],
      ['④ 差分', d.files ? d.files.map(function (f) { return f.filename + '\n' + (f.patch || ''); }).join('\n') : null],
      ['④ PR の本文', d.pr ? d.pr.title + '\n' + (d.pr.body || '') : null],
      ['⑤ 自動テスト', checked && checked.status === 'completed' ? checked.conclusion : null],
      ['⑥ 取り込みの合図', merged ? 'sha:' + d.pr.merge_commit_sha + '\n' + (d.pr.body || '') : null],
      ['⑧ 行動データ', ab ? ab + (told && told.conclusion === 'success' ? '\nsha:' + d.pr.merge_commit_sha + '\n' + (d.pr.body || '').match(/opp_lab_\d+|$/)[0] : '') : null]
    ];
    var id = /opp_lab_0001/;
    var flag = /benefit-detail(?!-panel)/;
    var rows = [ // [情報, 改善案, 指示文, 差分, PRの本文, 自動テスト, 合図, 行動データ]。null は「載らない」
      ['改善案の番号', id, id, null, id, null, id, id],
      ['課題', /何も起き/, /何も起き/, null, /何も起き|反応(が|し)な|開かな/, null, null, null],
      ['根拠の数字', /240人/, /240人/, null, /240|16(\.0)?\s*%/, null, null, null],
      ['触るファイル', null, /lp\.html[\s\S]*flags\.json/, /lp\.(html|js)[\s\S]*/, null, null, null, null],
      ['受け入れ条件', /acceptance_criteria/, /受け入れ条件/, null, /受け入れ条件/, /success/, null, null],
      ['スイッチ名', flag, flag, flag, flag, null, null, flag],
      ['追加する計測の名前', new RegExp(OPENED), new RegExp(OPENED), new RegExp(OPENED), new RegExp(OPENED), null, null, new RegExp(OPENED)],
      ['上げたい指標', /来店予約率/, /来店予約率/, null, /来店予約率/, null, null, null],
      ['下げてはいけない指標', /押さない人の来店予約率/, /押さない人の来店予約率/, null, /押さない人|押さなかった人/, null, null, null],
      ['見た版（control／treatment）', /treatment/, /treatment/, /treatment/, null, null, null, /"variant"/],
      ['コードの版（番号）', null, null, null, null, null, /sha:[0-9a-f]{7}/, /sha:[0-9a-f]{7}/]
    ];
    var head = el('tr', {}, el('th', { text: '情報' }));
    places.forEach(function (p) { head.append(el('th', { text: p[0] })); });
    var body = el('tbody');
    var lost = [];
    rows.forEach(function (r) {
      var tr = el('tr', {}, el('td', { text: r[0] }));
      places.forEach(function (p, i) {
        var test = r[i + 1];
        var mark = ['wait', '–', 'この場所には載らない情報'];
        if (test && p[1] === null) mark = ['wait', '…', 'まだこの段階に来ていない'];
        else if (test && test.test(p[1])) mark = ['yes', '●', '届いた'];
        else if (test) { mark = ['lost', '×', '載っていない']; lost.push('「' + r[0] + '」が「' + p[0] + '」にない'); }
        tr.append(el('td', {}, el('span', { class: mark[0], text: mark[1], title: mark[2], 'aria-label': mark[2] })));
      });
      body.append(tr);
    });
    $('trace').replaceChildren(el('thead', {}, head), body);
    return lost;
  }

  // ---------- 実物 ----------
  function hop(no, title, state, pairs, raws) {
    var box = el('details', { class: 'hop' }, el('summary', {}, no + ' ' + title, el('span', { class: 'state', text: state })));
    var dl = el('dl');
    pairs.forEach(function (p) {
      if (p[1] === null || p[1] === undefined || p[1] === '') return;
      dl.append(el('dt', { text: p[0] }), el('dd', {}, p[1]));
    });
    if (dl.children.length) box.append(dl);
    (raws || []).forEach(function (r) { if (r[1]) box.append(el('h3', { text: r[0] }), el('pre', { text: r[1] })); });
    return box;
  }

  function showHops(d) {
    var pr = d.pr;
    var merged = pr && pr.merged;
    var checked = checkRun(d, '受け入れ条件の確認');
    var told = checkRun(d, '取り込みを Amplitude に知らせる');
    var last = d.sent.last;
    var files = d.files || [];
    var list = [
      hop('①', 'コードの説明文（GitHub → Wave）', '代役',
        [['本物では', 'リポジトリを読み取り、機能と計測を文章にまとめたもの'], ['ここでは', '設計役（wave-1-plan）がコードを読み、どのファイルをどう直すかの実行計画を作る。計画は VS Code のチャットに残る']]),
      hop('②', '指示文（Wave → AI）', d.prompt.length.toLocaleString('ja-JP') + '文字',
        [['運び方', '1回で渡す時は、prompt.txt を AI の入力欄に貼る。3つの役に分ける時は、改善案のファイルを設計役に読ませる'], ['見出しの数', String((d.prompt.match(/^#+ /gm) || []).length)]],
        [['渡す文の全文', d.prompt], ['もとの改善案（' + d.opp.id + '.json）', json(d.opp)]]),
      hop('③', 'コードの写し（GitHub → AI）', pr ? '済み' : 'まだ',
        pr ? [['どの版から始めたか', short(pr.base.sha) + '（' + pr.base.ref + '）'], ['鍵', checked ? el('span', {}, '自動テストに渡された鍵の種類と権限は、', link(checked.html_url, '実行の記録'), 'の「Set up job」で見られる') : null]] : []),
      hop('④', '差分と PR（AI → GitHub）', pr ? 'PR #' + pr.number + '・+' + pr.additions + '／−' + pr.deletions : 'まだ',
        pr ? [
          ['PR', link(pr.html_url, '#' + pr.number + ' ' + pr.title)],
          ['ブランチ', pr.head.ref + ' → ' + pr.base.ref],
          ['コミット', (d.commits || []).map(function (c) { return short(c.sha) + '（' + c.commit.author.name + '）' + c.commit.message.split('\n')[0]; }).join('／')],
          ['変えたファイル', files.map(function (f) { return f.filename + '（+' + f.additions + '／−' + f.deletions + '）'; }).join('、')]
        ] : [],
        pr ? [['PR の本文', pr.body || '（空）'], ['差分の全文', files.map(function (f) { return '--- ' + f.filename + '\n' + (f.patch || '（表示なし）'); }).join('\n\n')]] : []),
      hop('⑤', '作業の記録（GitHub → Wave）', checked ? '自動テスト：' + (checked.conclusion || checked.status) : 'まだ',
        pr ? [
          ['ブランチ名', pr.head.ref], ['PR の状態', pr.merged ? 'merged' : pr.state],
          ['差分の量', '+' + pr.additions + '／−' + pr.deletions + '、' + pr.changed_files + 'ファイル'],
          ['自動テスト', checked ? link(checked.html_url, checked.conclusion || checked.status) : 'まだ動いていない（.github/workflows/wave-loop.yml があるか確かめる）'],
          ['AI とのやり取り', '本物の Amplitude の AI では記録に残る。ここでは VS Code の「Chat Debug view」で見る']
        ] : []),
      hop('⑥', '取り込みの合図（GitHub → Wave）', merged ? when(pr.merged_at) : 'まだ',
        merged ? [['Amplitude へ知らせたか', told ? link(told.html_url, told.conclusion || told.status) : '知らせる作業の記録がない']] : [],
        merged ? [['GitHub が渡す中身（抜粋）', json({ action: 'closed', number: pr.number, pull_request: { merged: pr.merged, merged_at: pr.merged_at, merge_commit_sha: pr.merge_commit_sha, head: { ref: pr.head.ref, sha: pr.head.sha }, base: { ref: pr.base.ref }, commits: pr.commits, additions: pr.additions, deletions: pr.deletions, changed_files: pr.changed_files } })]] : []),
      hop('⑦', '本番に反映（GitHub → LP）', d.deployStatus ? d.deployStatus.state : 'まだ',
        d.deploy ? [['公開した版', short(d.deploy.sha)], ['取り込みの番号と同じか', pr && d.deploy.sha === pr.merge_commit_sha ? '同じ' : '違う（あとから別の変更も入った）'], ['時刻', d.deployStatus ? when(d.deployStatus.created_at) : null], ['いまの LP のスイッチ', (d.flags[FLAG] || {}).enabled ? '入' : '切']] : []),
      hop('⑧', '行動データ（LP → Amplitude）', last ? (last.stage === 'ab' ? '直した後' : '直す前') + 'を送信済み' : 'まだ',
        last ? [['最後に送った時刻', when(last.at)], ['件数', last.eventCount.toLocaleString('ja-JP') + '件']] : [['次にすること', link('send.html', '来訪者の動きを送る')]],
        [['来訪者1人分の実物', last ? json(last.sample) : null], ['Amplitude からの返事（送った回数ぶん）', last ? json(last.responses) : null], ['あなた自身が LP を見た時に送ったもの', d.lpEvents.length ? json(d.lpEvents) : null]])
    ];
    var open = Array.prototype.map.call($('hops').children, function (n) { return n.open; });
    $('hops').replaceChildren.apply($('hops'), list);
    open.forEach(function (o, i) { if ($('hops').children[i]) $('hops').children[i].open = o; });
  }

  // ---------- 判定 ----------
  function normalTail(z) { // 標準正規分布の上側の確率
    var t = 1 / (1 + 0.2316419 * Math.abs(z));
    var d = 0.3989423 * Math.exp(-z * z / 2);
    return d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
  }
  function judge(n0, x0, n1, x1) {
    var p0 = x0 / n0, p1 = x1 / n1, pool = (x0 + x1) / (n0 + n1);
    var se = Math.sqrt(pool * (1 - pool) * (1 / n0 + 1 / n1));
    var range = 1.96 * Math.sqrt(p0 * (1 - p0) / n0 + p1 * (1 - p1) / n1);
    var z = se ? (p1 - p0) / se : 0;
    return { p0: p0, p1: p1, diff: p1 - p0, low: p1 - p0 - range, high: p1 - p0 + range, p: 2 * normalTail(z), needed: 1447 };
  }
  $('judge-form').addEventListener('submit', function (e) {
    e.preventDefault();
    var f = new FormData(e.target);
    var v = ['n0', 'x0', 'n1', 'x1'].map(function (k) { return Number(f.get(k)); });
    var box = $('verdict');
    if (v[1] > v[0] || v[3] > v[2] || !v[0] || !v[2]) {
      box.replaceChildren(el('div', { class: 'note bad', text: '予約へ進んだ人が、LP を見た人より多くなっています。数字を見直してください。' }));
      return;
    }
    var r = judge(v[0], v[1], v[2], v[3]);
    var pt = function (x) { return (x >= 0 ? '+' : '−') + Math.abs(x * 100).toFixed(1); };
    var enough = Math.min(v[0], v[2]) >= r.needed;
    var clear = r.low > 0 || r.high < 0;
    var kind = 'warn', text;
    if (!enough) text = 'まだ判定しない。片方あたり約1,450人が必要で、今は少ないほうが' + Math.min(v[0], v[2]).toLocaleString('ja-JP') + '人です。';
    else if (clear && r.diff > 0) { kind = 'ok'; text = '差があると言えます。treatment のほうが来店予約率が高い。改善案は Measured（測定済み）へ進めます。'; }
    else if (clear) { kind = 'bad'; text = '差があると言えます。treatment のほうが来店予約率が低い。元に戻す候補です。'; }
    else text = '人数は足りていますが、差があるとは言えません。';
    try { if (enough) localStorage.setItem('wave-loop:measured', '1'); else localStorage.removeItem('wave-loop:measured'); } catch (err) { /* 保存できなくても続ける */ }
    box.replaceChildren(
      el('div', { class: 'note ' + kind, text: text }),
      el('div', { class: 'scroll' }, el('table', {}, el('tbody', {},
        el('tr', {}, el('td', { text: '来店予約率（control → treatment）' }), el('td', { class: 'num', text: (r.p0 * 100).toFixed(1) + '% → ' + (r.p1 * 100).toFixed(1) + '%' })),
        el('tr', {}, el('td', { text: '差' }), el('td', { class: 'num', text: pt(r.diff) + 'ポイント' })),
        el('tr', {}, el('td', { text: '差の幅（95%の確からしさで、この間に入る）' }), el('td', { class: 'num', text: pt(r.low) + '〜' + pt(r.high) + 'ポイント' })),
        el('tr', {}, el('td', { text: '本当は差がないのに、偶然これ以上の差が出る確率（p 値）' }), el('td', { class: 'num', text: r.p < 0.001 ? '0.1%未満' : (r.p * 100).toFixed(1) + '%' }))
      ))),
      el('p', { class: 'muted', text: '必要な人数は、16%から20%への変化を見分ける場合の目安です（見逃す確率を20%まで許す計算）。' }));
    collect().then(showStatus);
  });

  // ---------- 表示 ----------
  async function refresh() {
    $('reload').disabled = true;
    $('status').textContent = '読み込んでいます…';
    $('alerts').replaceChildren();
    try {
      var d = await collect();
      showStatus(d);
      var lost = showTrace(d);
      showHops(d);
      if (d.error) $('alerts').append(el('div', { class: 'note bad', text: d.error }));
      if (d.unlinked) $('alerts').append(el('div', { class: 'note bad', text: 'PR #' + d.unlinked.number + ' は、題名・本文・ブランチ名のどこにも ' + OPP + ' がないため、この改善案とつながりません。' + (d.pr ? '下に出ているのは、前の PR #' + d.pr.number + ' です。' : '') + '本文に番号を書き足すと、つながります。' }));
      if (lost.length) $('alerts').append(el('div', { class: 'note warn', text: '途中で落ちた情報：' + lost.join('、') }));
      $('status').textContent = when(new Date().toISOString()) + ' 時点（リポジトリ：' + repo + (remaining === null ? '' : '、GitHub を読める残り：' + remaining + '回') + '）';
    } catch (e) {
      $('alerts').append(el('div', { class: 'note bad', text: '読み込めませんでした：' + e.message }));
      $('status').textContent = '';
    }
    $('reload').disabled = false;
  }
  $('reload').addEventListener('click', refresh);
  window.WaveLoopJudge = judge;
  refresh();
})();
