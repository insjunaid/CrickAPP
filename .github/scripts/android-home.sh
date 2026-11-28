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
