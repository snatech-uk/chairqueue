#!/bin/bash
# Used by .github/workflows/app.yml: opens the app on the running Android emulator, checks that its
# own tab bar works, and takes pictures of the main screens.
set -e
A=com.chairqueue.app
mkdir -p shots
shot() { adb exec-out screencap -p > "shots/$1.png"; }
go() { adb shell am start -W -a android.intent.action.VIEW -d "'$1'" $A > /dev/null; sleep 6; }
words() { adb shell uiautomator dump /sdcard/w.xml > /dev/null 2>&1; adb shell cat /sdcard/w.xml; }
adb install -r android/app/build/outputs/apk/debug/app-debug.apk
adb logcat -c
adb shell am start -W -n $A/.MainActivity
# A machine that has only just started can be slow, or show its own "isn't responding" box on top: give the
# app up to a minute, and say what was on screen if it never shows.
for _ in $(seq 12); do
  sleep 5
  words > shots/1-shops.xml
  grep -q "Barber shops" shots/1-shops.xml && break
  echo "Not on the first screen yet. Showing: $(grep -oE '(text|content-desc|package)="[^"]+"' shots/1-shops.xml | sort -u | head -20 | tr '\n' ' ')"
  if grep -q "isn't responding\|isn&apos;t responding" shots/1-shops.xml; then
    if grep -qi "ChairQueue isn" shots/1-shops.xml; then echo "The app itself stopped responding"; exit 1; fi
    adb shell am broadcast -a android.intent.action.CLOSE_SYSTEM_DIALOGS > /dev/null || true
    adb shell am start -n $A/.MainActivity > /dev/null
  fi
done
shot 1-shops
for t in "Shops" "My ticket" "Scan" "Loyalty" "More" "Barber shops"; do grep -q "$t" shots/1-shops.xml || { echo "MISSING on the first screen: $t"; adb logcat -d | grep -iE "capacitor|chairqueue|AndroidRuntime" | tail -60; exit 1; }; done
# Tap "More" on the phone's own tab bar.
at=$(grep -o 'content-desc="More"[^>]*bounds="[^"]*"' shots/1-shops.xml | grep -o '\[[0-9,]*\]' | tr -d '[]' | tr '\n' ',')
IFS=, read -r x1 y1 x2 y2 _ <<< "$at"
adb shell input tap $(( (x1 + x2) / 2 )) $(( (y1 + y2) / 2 ))
sleep 5
shot 2-more
words | grep -q "Watch how it works" || { echo "The More tab did not open"; exit 1; }
go "https://chairqueue.com/queue/hampton-vale/"; shot 3-shop
go "chairqueue://app/guides"; shot 4-guides
go "chairqueue://signin"; shot 5-signin
go "chairqueue://app/loyalty"; shot 6-loyalty
# The queue place on the lock screen: the test puts the card up, then it is looked at locked and open.
adb install -r android/app/build/outputs/apk/androidTest/debug/app-debug-androidTest.apk
adb shell pm grant $A android.permission.POST_NOTIFICATIONS
adb shell am instrument -w -e class com.chairqueue.app.LiveCardTest $A.test/androidx.test.runner.AndroidJUnitRunner | tee shots/card.txt
grep -q "^OK" shots/card.txt || { echo "The lock screen card does not work"; exit 1; }
adb shell cmd statusbar expand-notifications; sleep 3; shot 7-card-list
adb shell cmd statusbar collapse; adb shell input keyevent KEYCODE_SLEEP; sleep 2; adb shell input keyevent KEYCODE_WAKEUP; sleep 3; shot 8-card-locked
adb shell wm dismiss-keyguard || true
if adb logcat -d | grep -q "FATAL EXCEPTION"; then adb logcat -d | grep -A25 "FATAL EXCEPTION"; exit 1; fi
echo "The app opened, its tab bar works, and nothing crashed."
