#!/bin/sh
# Runs a test against the local Firebase emulators, never a real project (a "demo-" project cannot
# reach one):  sh scripts/emulators.sh auth,firestore "node scripts/test-rules.mjs"
set -e
node scripts/test-rules-file.mjs
exec firebase emulators:exec --config firebase.test.json --only "$1" --project demo-chairqueue "$2"
