#!/bin/sh
# Runs a test against the local Firebase emulators, never a real project (a "demo-" project cannot
# reach one):   npm run build:test && sh scripts/emulators.sh "node scripts/test-queue.mjs"
# SLOT=1 (2, 3...) uses other ports, so several can run at the same time.
set -e
S=${SLOT:-0}
export HB_AUTH=$((9099 + S * 10)) HB_FS=$((8080 + S * 10)) HB_FN=$((5001 + S * 10))
mkdir -p .check
# Each one keeps its own note of what is running, or they trip over each other.
export TMPDIR="${TMPDIR:-/tmp}/cq$S"; mkdir -p "$TMPDIR"
node scripts/test-rules-file.mjs
CFG=firebase.test-$S.json
sed -e "s/9099/$HB_AUTH/" -e "s/8080/$HB_FS/" -e "s/5001/$HB_FN/" -e "s/4400/$((4400 + S * 10))/" -e "s/4500/$((4500 + S * 10))/" -e "s/9150/$((9150 + S * 10))/" -e "s/9499/$((9499 + S * 10))/" -e "s/9299/$((9299 + S * 10))/" firebase.test.json > "$CFG"
export NODE_OPTIONS="--import $(pwd)/scripts/ports.mjs"
exec env NODE_OPTIONS= firebase emulators:exec --config "$CFG" --only auth,firestore,functions --project demo-chairqueue "NODE_OPTIONS='$NODE_OPTIONS' $1"
