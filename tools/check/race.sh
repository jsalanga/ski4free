#!/bin/sh
# Bundles and runs tools/check/race.ts. Start the server first: cd server && npm run dev
cd "$(dirname "$0")/../.." && mkdir -p shots && server/node_modules/.bin/esbuild tools/check/race.ts --bundle --platform=node --format=esm --log-level=warning --outfile=shots/race.mjs && node shots/race.mjs "$@"
