#!/usr/bin/env bash
# Daily background launcher invoked by macOS launchd.
# Checks if today's date (UTC+8) is already recorded on GitHub; if not, opens
# Xiaohongshu Creator Center in the background so Tampermonkey syncs & closes it.
set -euo pipefail

FORCE=0
BROWSER_APP="${REDNOTE_SYNC_BROWSER:-}"
CREATOR_URL="https://creator.xiaohongshu.com/new/home?autosync=1"
LIVE_CSV_URL="https://testingcf.jsdelivr.net/gh/0917Ray/0917Ray.github.io@main/backup/rednote-followers-latest.csv"
FALLBACK_CSV_URL="https://0917ray.github.io/backup/rednote-followers-latest.csv"

while [[ $# -gt 0 ]]; do
  case "$1" in
    --force)
      FORCE=1
      shift
      ;;
    --browser)
      BROWSER_APP="${2:-}"
      shift 2
      ;;
    *)
      shift
      ;;
  esac
done

TODAY="$(TZ=Asia/Shanghai date '+%Y/%m/%d')"
NOW_LOG="$(date '+%Y-%m-%d %H:%M:%S')"

if [[ "$FORCE" -eq 0 ]] && command -v curl >/dev/null 2>&1; then
  csv_content="$(curl -fsSL --connect-timeout 5 --max-time 10 "${LIVE_CSV_URL}?_t=$(date +%s)" 2>/dev/null || \
                 curl -fsSL --connect-timeout 5 --max-time 10 "${FALLBACK_CSV_URL}?_t=$(date +%s)" 2>/dev/null || true)"
  if [[ -n "$csv_content" ]] && printf '%s\n' "$csv_content" | grep -qE "^${TODAY},[0-9]+"; then
    echo "[${NOW_LOG}] [SKIP] ${TODAY} is already recorded in remote CSV."
    exit 0
  fi
fi

echo "[${NOW_LOG}] [SYNC] Opening Creator Center in background for ${TODAY}..."
if [[ -n "$BROWSER_APP" ]]; then
  open -g -a "$BROWSER_APP" "$CREATOR_URL"
else
  open -g "$CREATOR_URL"
fi
