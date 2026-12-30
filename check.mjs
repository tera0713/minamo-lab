// check.mjs … GitHub の自動テスト。check.html を本物のブラウザで開いた結果を読み、5つの条件を満たすか判定する
import fs from 'node:fs';

const dom = fs.readFileSync(process.argv[2], 'utf8');
const found = dom.match(/<script type="application\/json" id="result">([\s\S]*?)<\/script>/);
const text = found ? found[1].trim() : '';
let data;
try { data = JSON.parse(text); } catch { data = { passed: 0, total: 5, error: '確認ページの結果を読めませんでした', results: [] }; }

const lines = [
  `## 受け入れ条件の確認：${data.passed}/${data.total}`,
  '',
  '| 番号 | 条件 | 結果 | 見つかったこと |',
  '|---|---|---|---|',
  ...data.results.map((r) => `| ${r.no} | ${r.condition} | ${r.ok ? '○' : '×'} | ${r.found} |`),
];
if (data.error) lines.push('', `確かめられませんでした：${data.error}`);
const report = lines.join('\n');
console.log(report);
if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, report + '\n');
if (data.passed !== data.total) {
  console.log(`::error title=受け入れ条件を満たしていません::${data.passed}/${data.total}。くわしくは、この実行の「Summary」を見てください`);
  process.exit(1);
}
