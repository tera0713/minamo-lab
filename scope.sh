#!/usr/bin/env bash
# scope.sh … AI への「この3つだけ変えてよい」という指示が守られたかを、機械で確かめる
set -euo pipefail
allowed='^wave-loop/(lp\.html|lp\.js|flags\.json)$'
changed=$(git -c core.quotepath=off diff --name-only HEAD^1 HEAD)
extra=$(printf '%s\n' "$changed" | grep -Ev "$allowed" || true)
{
  echo '## 変えたファイル'
  printf '%s\n' "$changed" | sed 's/^/- /'
  if [ -n "$extra" ]; then echo; echo '### 触ってはいけないファイル'; printf '%s\n' "$extra" | sed 's/^/- /'; fi
} | tee -a "${GITHUB_STEP_SUMMARY:-/dev/null}"
if [ -n "$extra" ]; then
  echo '::error title=触ってよいファイルの外が変わっています::くわしくは Summary を見てください'
  exit 1
fi
