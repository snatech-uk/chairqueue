#!/bin/sh
# Runs a test against the local Firebase emulators, never a real project (a "demo-" project cannot
# reach one):   npm run build:test && sh scripts/emulators.sh "node scripts/test-queue.mjs"
# SLOT=1 (2, 3...) uses other ports, so several can run at the same time.
set -e
S=${SLOT:-0}
# Slot 0 has the usual ports; the others have twenty of their own each.
B=$((20000 + S * 20))
[ "$S" = 0 ] && set -- "$1" 9099 8080 5001 4400 4500 9150 9499 9299 || set -- "$1" $B $((B+1)) $((B+2)) $((B+3)) $((B+4)) $((B+5)) $((B+6)) $((B+7))
export HB_AUTH=$2 HB_FS=$3 HB_FN=$4
mkdir -p .check
# Each one keeps its own note of what is running, or they trip over each other.
export TMPDIR="${TMPDIR:-/tmp}/cq$S"; mkdir -p "$TMPDIR"
node scripts/test-rules-file.mjs
CFG=firebase.test-$S.json
sed -e "s/9099/$2/" -e "s/8080/$3/" -e "s/5001/$4/" -e "s/4400/$5/" -e "s/4500/$6/" -e "s/9150/$7/" -e "s/9499/$8/" -e "s/9299/$9/" firebase.test.json > "$CFG"
export NODE_OPTIONS="--import $(pwd)/scripts/ports.mjs"
exec env NODE_OPTIONS= firebase emulators:exec --config "$CFG" --only auth,firestore,functions --project demo-chairqueue "NODE_OPTIONS='$NODE_OPTIONS' $1"
