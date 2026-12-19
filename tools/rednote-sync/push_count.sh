#!/usr/bin/env bash
# Trigger Rednote follower update on GitHub Actions directly from CLI.
# Usage:
#   GITHUB_PAT=github_pat_xxx bash tools/rednote-sync/push_count.sh 3205 [2026/12/19]
set -euo pipefail

COUNT="${1:-}"
DATE_STR="${2:-}"
TOKEN="${GITHUB_PAT:-}"

if [[ -z "$COUNT" ]]; then
  echo "Usage: GITHUB_PAT=<fine-grained-token> bash $0 <follower_count> [YYYY/MM/DD]" >&2
  exit 1
fi

if [[ -z "$TOKEN" ]]; then
  read -r -s -p "Enter GitHub Fine-grained PAT: " TOKEN
  echo ""
fi

if [[ -z "$DATE_STR" ]]; then
  DATE_STR="$(TZ=Asia/Shanghai date '+%Y/%m/%d')"
fi

API_URL="https://api.github.com/repos/0917Ray/0917Ray.github.io/actions/workflows/rednote_sync.yml/dispatches"

HTTP_CODE="$(curl -sS -o /tmp/rednote_dispatch_resp.txt -w '%{http_code}' \
  -X POST \
  -H "Accept: application/vnd.github+json" \
  -H "Authorization: Bearer ${TOKEN}" \
  -H "X-GitHub-Api-Version: 2022-11-28" \
  -H "Content-Type: application/json" \
  "$API_URL" \
  -d "{\"ref\":\"main\",\"inputs\":{\"followers\":\"${COUNT}\",\"date\":\"${DATE_STR}\",\"source\":\"mac-cli\"}}")"

if [[ "$HTTP_CODE" == "204" ]]; then
  echo "Success (HTTP 204): Dispatched follower update (${DATE_STR} -> ${COUNT}) to GitHub Actions."
  echo "View run status: https://github.com/0917Ray/0917Ray.github.io/actions/workflows/rednote_sync.yml"
else
  echo "Failed (HTTP ${HTTP_CODE}):" >&2
  cat /tmp/rednote_dispatch_resp.txt >&2
  echo "" >&2
  exit 1
fi
