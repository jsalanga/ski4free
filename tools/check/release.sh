#!/bin/sh
# Everything to pass before publishing, in one heavy job: build, then the menu, touch, update and offline checks.
cd "$(dirname "$0")/../.." || exit 1; bad=0
npm run build > shots/build.log 2>&1 || { tail -5 shots/build.log; exit 1; }
for k in loop touch update pwa bigbear snowvalley utah; do echo "== $k"; out=$(LIMIT=${LIMIT:-240} node tools/check/e2e.mjs $k 2>&1) || true; echo "$out" | grep -v "^PASS"; echo "$out" | grep -q "^all passed" || bad=1; done
exit $bad
