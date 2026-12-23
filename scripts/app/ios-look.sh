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
xcrun simctl launch "$D" $A
sleep 20
xcrun simctl io "$D" screenshot shots/1-shops.png
xcrun simctl spawn "$D" log show --last 2m --style compact --predicate 'process == "App"' 2>/dev/null | grep -iE "capacitor|⚡|error" | tail -40 || true
xcrun simctl spawn "$D" launchctl list | grep -q "$A" || { echo "The app stopped after opening"; find ~/Library/Logs/DiagnosticReports -name 'App*' -exec head -c 6000 {} \; ; exit 1; }
echo "The app opened and is still running."
