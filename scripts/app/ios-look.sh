#!/bin/bash
# Used by .github/workflows/app.yml: opens the app on an iPhone simulator and takes pictures.
set -e
A=com.chairqueue.app
mkdir -p shots
D=$(xcrun simctl list devices available -j | python3 -c "
import json,sys
d=[(r,x) for r,l in json.load(sys.stdin)['devices'].items() if 'iOS' in r for x in l if x['name'].startswith('iPhone')]
best=max(r for r,_ in d); print(next((x['udid'] for r,x in d if r==best and 'Pro' in x['name']), [x['udid'] for r,x in d if r==best][0]))")
xcrun simctl boot "$D"
xcrun simctl bootstatus "$D" -b > /dev/null
xcrun simctl install "$D" ios/App/build/Build/Products/Debug-iphonesimulator/App.app
xcrun simctl launch "$D" $A -card-pictures
# A simulator that has only just started is slow: give the first screen up to two minutes.
for _ in $(seq 12); do
  sleep 10
  xcrun simctl io "$D" screenshot shots/1-shops.png 2> /dev/null
  swift scripts/app/words.swift shots/1-shops.png > shots/1-shops.txt
  grep -q "Barber shops" shots/1-shops.txt && break
done
xcrun simctl spawn "$D" log show --last 2m --style compact --predicate 'process == "App"' 2>/dev/null | grep -iE "capacitor|⚡|error" | tail -40 || true
xcrun simctl spawn "$D" launchctl list | grep -q "$A" || { echo "The app stopped after opening"; find ~/Library/Logs/DiagnosticReports -name 'App*' -exec head -c 6000 {} \; ; exit 1; }
echo "On the first screen:"; cat shots/1-shops.txt
for t in "Barber shops" "My ticket" "Scan" "Loyalty" "More"; do grep -q "$t" shots/1-shops.txt || { echo "MISSING on the first screen: $t"; exit 1; }; done
# The lock screen card at each step, drawn by the app itself (AppDelegate.swift, test builds only).
F="$(xcrun simctl get_app_container "$D" $A data)/Documents"
for _ in $(seq 12); do [ -f "$F/card-3-turn.png" ] && break; sleep 5; done
for f in 1-waiting 2-go 3-turn; do cp "$F/card-$f.png" "shots/card-$f.png" || { echo "MISSING lock screen card: $f"; exit 1; }; done
echo "The app opened, shows its first screen and tab bar, and is still running."
