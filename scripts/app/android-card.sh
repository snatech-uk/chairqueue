#!/bin/bash
# Used by .github/workflows/app.yml: checks the queue place on the lock screen (LiveCardTest) on the
# running Android emulator, and takes its picture in the notification list and on the lock screen.
#   bash scripts/app/android-card.sh <name for the pictures>
set -e
A=com.chairqueue.app
mkdir -p shots
adb install -r android/app/build/outputs/apk/debug/app-debug.apk
adb install -r android/app/build/outputs/apk/androidTest/debug/app-debug-androidTest.apk
adb shell pm grant $A android.permission.POST_NOTIFICATIONS
adb shell am instrument -w -e class com.chairqueue.app.LiveCardTest $A.test/androidx.test.runner.AndroidJUnitRunner | tee shots/$1-card.txt
grep -q "^OK" shots/$1-card.txt || { echo "The lock screen card does not work"; exit 1; }
adb shell cmd statusbar expand-notifications; sleep 3; adb exec-out screencap -p > "shots/$1-card-list.png"
adb shell cmd statusbar collapse; adb shell input keyevent KEYCODE_SLEEP; sleep 2; adb shell input keyevent KEYCODE_WAKEUP; sleep 3; adb exec-out screencap -p > "shots/$1-card-locked.png"
adb shell wm dismiss-keyguard || true
echo "The lock screen card shows, changes and goes away."
