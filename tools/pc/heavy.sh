#!/bin/sh
# Runs a heavy command only when the PC is free: sh tools/pc/heavy.sh <command...>. On HOLD it does nothing and exits 75.
pwsh -NoProfile -File "$(dirname "$0")/ready.ps1" || { echo "HELD, not run: $*"; exit 75; }
exec "$@"
