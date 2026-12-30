# このリポジトリで AI が守ること

- 検証用のリポジトリ。会社・料金・人数はすべてダミーで、実在の会社名や実データは書かない
- `wave-loop` の LP を直す時に変えてよいのは、`wave-loop/lp.html`・`wave-loop/lp.js`・`wave-loop/flags.json` の3つだけ
- 直す理由と受け入れ条件は `wave-loop/opp_lab_0001.json` にある。条件を勝手に増やしたり、ゆるめたりしない
- `lp.js` の `getVariant`・`track`・`window.loopReady`・`window.loopSent` は、自動テストが使う。名前と動きを変えない
- コミット・push・PR の作成と取り込みの予約は、進行役（wave-0-run）だけが行う。`main` へ直接 push しない
- 自動テスト、`.github`、`check.js`、`ci` を変えてテストを通すことはしない
- 分からないことは推測で埋めず、「不明」と書いて人に聞く
- 返事は日本語で書く
