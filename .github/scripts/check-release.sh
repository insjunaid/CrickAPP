#!/usr/bin/env bash
set -eu
first_ball_status=0
python3 .github/scripts/check-first-ball.py || first_ball_status=$?
# The career benchmark seeds its own offline scorebook on this disposable emulator.
adb shell pm clear app.pitchpro.mobile
adb shell cmd connectivity airplane-mode enable
python3 .github/scripts/check-career.py
exit "$first_ball_status"
