#!/usr/bin/env bash
set -euo pipefail
adb wait-for-device
adb reverse tcp:8081 tcp:8081
if ! curl -fsS --max-time 3 http://127.0.0.1:8081/status >/dev/null; then
  EXPO_OFFLINE=1 nohup pnpm --filter mobile start --no-dev --minify --localhost --port 8081 --max-workers 2 >>android-evidence/metro.log 2>&1 </dev/null &
fi
curl --retry 30 --retry-connrefused --retry-delay 2 -fsS http://127.0.0.1:8081/status
