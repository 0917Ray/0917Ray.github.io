#!/usr/bin/env bash
# One-click installer / uninstaller for the macOS launchd daily Rednote sync agent.
set -euo pipefail

LABEL="io.github.0917ray.rednote-sync"
PLIST_PATH="${HOME}/Library/LaunchAgents/${LABEL}.plist"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
RUNNER_SCRIPT="${SCRIPT_DIR}/run_daily_sync.sh"
LOG_DIR="${HOME}/Library/Logs/rednote-sync"
BROWSER_APP=""
ACTION="install"
HOUR_1=12
MIN_1=30
HOUR_2=22
MIN_2=30

usage() {
  cat <<EOF
Usage: bash install_macos_launchd.sh [options]

Options:
  --browser "Google Chrome"  Specify browser app where Tampermonkey is installed (default: system default browser)
  --time HH:MM               Set primary daily sync time (default runs twice: 12:30 and 22:30; skips if already synced)
  --test                     Immediately trigger a test run after installing
  --uninstall                Unload and remove the launchd agent
  -h, --help                 Show this help message
EOF
}

SINGLE_TIME=""
RUN_TEST=0

while [[ $# -gt 0 ]]; do
  case "$1" in
    --browser)
      BROWSER_APP="${2:-}"
      shift 2
      ;;
    --time)
      SINGLE_TIME="${2:-}"
      shift 2
      ;;
    --test)
      RUN_TEST=1
      shift
      ;;
    --uninstall)
      ACTION="uninstall"
      shift
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      echo "Unknown option: $1" >&2
      usage
      exit 1
      ;;
  esac
done

UID_NUM="$(id -u)"

if [[ "$ACTION" == "uninstall" ]]; then
  launchctl bootout "gui/${UID_NUM}" "$PLIST_PATH" >/dev/null 2>&1 || true
  rm -f "$PLIST_PATH"
  echo "Uninstalled launchd agent: ${PLIST_PATH}"
  exit 0
fi

chmod +x "$RUNNER_SCRIPT"
mkdir -p "${HOME}/Library/LaunchAgents" "$LOG_DIR"

if [[ -n "$SINGLE_TIME" ]]; then
  if [[ ! "$SINGLE_TIME" =~ ^([01]?[0-9]|2[0-3]):([0-5][0-9])$ ]]; then
    echo "Invalid --time '${SINGLE_TIME}' (expected HH:MM, e.g. 23:00)" >&2
    exit 1
  fi
  H=$((10#${BASH_REMATCH[1]}))
  M=$((10#${BASH_REMATCH[2]}))
  CALENDAR_XML="    <dict>
      <key>Hour</key>
      <integer>${H}</integer>
      <key>Minute</key>
      <integer>${M}</integer>
    </dict>"
  SCHEDULE_DESC="daily at $(printf '%02d:%02d' "$H" "$M")"
else
  CALENDAR_XML="    <array>
      <dict>
        <key>Hour</key>
        <integer>${HOUR_1}</integer>
        <key>Minute</key>
        <integer>${MIN_1}</integer>
      </dict>
      <dict>
        <key>Hour</key>
        <integer>${HOUR_2}</integer>
        <key>Minute</key>
        <integer>${MIN_2}</integer>
      </dict>
    </array>"
  SCHEDULE_DESC="daily at 12:30 & 22:30 (auto-skips if already synced; catches up on wake)"
fi

PROGRAM_ARGS_XML="    <array>
      <string>/bin/bash</string>
      <string>${RUNNER_SCRIPT}</string>"
if [[ -n "$BROWSER_APP" ]]; then
  PROGRAM_ARGS_XML="${PROGRAM_ARGS_XML}
      <string>--browser</string>
      <string>${BROWSER_APP}</string>"
fi
PROGRAM_ARGS_XML="${PROGRAM_ARGS_XML}
    </array>"

cat > "$PLIST_PATH" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>${LABEL}</string>
  <key>ProgramArguments</key>
${PROGRAM_ARGS_XML}
  <key>StartCalendarInterval</key>
${CALENDAR_XML}
  <key>StandardOutPath</key>
  <string>${LOG_DIR}/sync.log</string>
  <key>StandardErrorPath</key>
  <string>${LOG_DIR}/sync.log</string>
</dict>
</plist>
EOF

launchctl bootout "gui/${UID_NUM}" "$PLIST_PATH" >/dev/null 2>&1 || true
launchctl bootstrap "gui/${UID_NUM}" "$PLIST_PATH"

echo "Installed launchd agent: ${PLIST_PATH}"
echo "Schedule: ${SCHEDULE_DESC}"
echo "Logs:     ${LOG_DIR}/sync.log"

if [[ "$RUN_TEST" -eq 1 ]]; then
  echo "Running immediate test..."
  if [[ -n "$BROWSER_APP" ]]; then
    /bin/bash "$RUNNER_SCRIPT" --force --browser "$BROWSER_APP"
  else
    /bin/bash "$RUNNER_SCRIPT" --force
  fi
fi
