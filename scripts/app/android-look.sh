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
sleep 15
shot 1-shops
words > shots/1-shops.xml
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
if adb logcat -d | grep -q "FATAL EXCEPTION"; then adb logcat -d | grep -A25 "FATAL EXCEPTION"; exit 1; fi
echo "The app opened, its tab bar works, and nothing crashed."
