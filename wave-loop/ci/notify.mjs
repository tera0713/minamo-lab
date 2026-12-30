// notify.mjs … PR が取り込まれたことを、GitHub から Amplitude へ知らせる
// 本物の Wave では、GitHub とつながった Wave がこの役をする。ここでは代わりに自分で送る
import fs from 'node:fs';

const received = JSON.parse(fs.readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8')); // GitHub が渡してくる中身
const pr = received.pull_request;
const config = fs.readFileSync(new URL('../config.js', import.meta.url), 'utf8');
const apiKey = (config.match(/AMPLITUDE_API_KEY:\s*['"]([0-9a-fA-F]{32})['"]/) || [])[1];
const opportunity = ((pr.body || '').match(/opp_lab_\d+/) || [])[0] || '';

const event = {
  device_id: 'github-actions',
  event_type: 'LPの変更を取り込んだ',
  time: Date.parse(pr.merged_at),
  insert_id: `merge-${pr.merge_commit_sha}`,
  event_properties: {
    opportunity_id: opportunity || '（PR の本文に番号がない）',
    pr_number: pr.number,
    pr_url: pr.html_url,
    branch: pr.head.ref,
    merge_commit_sha: pr.merge_commit_sha,
    merged_at: pr.merged_at,
    additions: pr.additions,
    deletions: pr.deletions,
    changed_files: pr.changed_files,
  },
};

let reply = '送っていません（config.js に API Key がない）';
if (apiKey) {
  const res = await fetch(process.env.AMPLITUDE_ENDPOINT || 'https://api2.amplitude.com/2/httpapi', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ api_key: apiKey, events: [event] }),
  });
  reply = `${res.status} ${await res.text()}`;
  if (!res.ok) process.exitCode = 1;
}
if (!apiKey) console.log('::warning title=Amplitude へ送っていません::config.js に API Key がありません');
if (!opportunity) console.log('::warning title=改善案の番号がありません::PR の本文に opp_lab_0001 がないため、どの改善案の変更か分かりません');

const token = process.env.GITHUB_TOKEN || '';
const report = `## GitHub から届いた中身（抜粋）

| 項目 | 値 |
|---|---|
| action | \`${received.action}\` |
| pull_request.number | ${pr.number} |
| pull_request.merged | \`${pr.merged}\` |
| pull_request.merged_at | ${pr.merged_at} |
| pull_request.merge_commit_sha | \`${pr.merge_commit_sha}\` |
| pull_request.head.ref | \`${pr.head.ref}\` |
| additions / deletions / changed_files | ${pr.additions} / ${pr.deletions} / ${pr.changed_files} |
| 届いた項目の数 | 大きな区分 ${Object.keys(received).length}、pull_request の中 ${Object.keys(pr).length} |

## この作業にだけ発行された鍵

- 種類：\`${token.slice(0, 4) || 'なし'}\` で始まる鍵（GitHub App の鍵。続きは見せない）
- 期限：この作業が終わると使えなくなる

## Amplitude へ送った中身

\`\`\`json
${JSON.stringify(event, null, 2)}
\`\`\`

Amplitude からの返事：\`${reply}\`
`;
console.log(report);
if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, report);
