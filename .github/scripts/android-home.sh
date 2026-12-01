#!/usr/bin/env bash
set -euo pipefail

mkdir -p android-evidence
adb install -r apps/mobile/android/app/build/outputs/apk/debug/app-debug.apk
adb shell cmd connectivity airplane-mode enable
bash .github/scripts/metro-ready.sh
trap 'adb logcat -d -t 2000 >android-evidence/logcat.log' EXIT
adb shell am start -W -a android.intent.action.VIEW -d "'pitchpro://expo-development-client/?url=http%3A%2F%2F127.0.0.1%3A8081&__expo_disable_onboarding=1&__expo_disable_fab=1&__expo_disable_auto_launch=1'" app.pitchpro.mobile
python3 .github/scripts/check-home.py
python3 .github/scripts/check-squad.py


adb shell wm size 1080x2400
adb shell wm density 320
# Maestro can lose its adb connection on a hosted emulator. Begin a failed
# journey again at Home; keep the guest database and rerun every assertion.
run_flow() {
  local flow="$1"
  if maestro test --debug-output android-evidence/maestro "$flow"; then return 0; fi
  adb wait-for-device
  adb shell am force-stop app.pitchpro.mobile
  bash .github/scripts/metro-ready.sh
  adb shell am start -W -a android.intent.action.VIEW -d "'pitchpro://expo-development-client/?url=http%3A%2F%2F127.0.0.1%3A8081&__expo_disable_onboarding=1&__expo_disable_fab=1&__expo_disable_auto_launch=1'" app.pitchpro.mobile
  maestro test --debug-output android-evidence/maestro "$flow"
}
run_flow .maestro/home.yaml
run_flow .maestro/corrections.yaml
run_flow .maestro/single.yaml
adb shell am force-stop app.pitchpro.mobile
bash .github/scripts/metro-ready.sh
adb shell am start -W -a android.intent.action.VIEW -d "'pitchpro://expo-development-client/?url=http%3A%2F%2F127.0.0.1%3A8081&__expo_disable_onboarding=1&__expo_disable_fab=1&__expo_disable_auto_launch=1'" app.pitchpro.mobile
run_flow .maestro/resume.yaml
run_flow .maestro/gully.yaml
adb wait-for-device
# Release Maestro's instrumentation before uiautomator requests the same service.
adb shell am force-stop dev.mobile.maestro
adb shell am force-stop dev.mobile.maestro.test
adb shell am force-stop app.pitchpro.mobile
bash .github/scripts/metro-ready.sh
adb shell am start -W -a android.intent.action.VIEW -d "'pitchpro://expo-development-client/?url=http%3A%2F%2F127.0.0.1%3A8081&__expo_disable_onboarding=1&__expo_disable_fab=1&__expo_disable_auto_launch=1'" app.pitchpro.mobile
python3 .github/scripts/check-analysis.py
python3 .github/scripts/chart-frames.py
python3 -m pip install --quiet --target "$RUNNER_TEMP/pitchpro-image-check" Pillow
PYTHONPATH="$RUNNER_TEMP/pitchpro-image-check" python3 .github/scripts/check-exports.py
adb shell am force-stop app.pitchpro.mobile
bash .github/scripts/metro-ready.sh
adb shell am start -W -a android.intent.action.VIEW -d "'pitchpro://expo-development-client/?url=http%3A%2F%2F127.0.0.1%3A8081&__expo_disable_onboarding=1&__expo_disable_fab=1&__expo_disable_auto_launch=1'" app.pitchpro.mobile
run_flow .maestro/tournaments.yaml
