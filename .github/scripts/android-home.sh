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
maestro test --debug-output android-evidence/maestro .maestro/home.yaml
maestro test --debug-output android-evidence/maestro .maestro/corrections.yaml
maestro test --debug-output android-evidence/maestro .maestro/single.yaml
adb shell am force-stop app.pitchpro.mobile
bash .github/scripts/metro-ready.sh
adb shell am start -W -a android.intent.action.VIEW -d "'pitchpro://expo-development-client/?url=http%3A%2F%2F127.0.0.1%3A8081&__expo_disable_onboarding=1&__expo_disable_fab=1&__expo_disable_auto_launch=1'" app.pitchpro.mobile
maestro test --debug-output android-evidence/maestro .maestro/resume.yaml
maestro test --debug-output android-evidence/maestro .maestro/gully.yaml
maestro test .maestro/result-home.yaml
mkdir -p android-evidence/analysis
for theme in sunlight dark; do
  maestro test -e MODE="${theme^}" .maestro/select-theme.yaml
  maestro test -e THEME="$theme" --test-output-dir android-evidence/analysis --debug-output android-evidence/maestro .maestro/analysis.yaml
done
maestro test .maestro/graphs-open.yaml
python3 .github/scripts/chart-frames.py
python3 -m pip install --quiet --target "$RUNNER_TEMP/pitchpro-image-check" Pillow
PYTHONPATH="$RUNNER_TEMP/pitchpro-image-check" python3 .github/scripts/check-exports.py
