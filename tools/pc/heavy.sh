#!/bin/sh
# Runs a heavy command only when the PC is free, one at a time across all sessions and worktrees of this project.
#   sh tools/pc/heavy.sh <command...>         on HOLD: does nothing, exits 75
#   WAIT=1 sh tools/pc/heavy.sh <command...>  on HOLD: tries again every 30 s
D="$(cd "$(dirname "$0")" && pwd)"; L="${TMPDIR:-/tmp}/ski4free-heavy.lock"
while :; do
  # A lock whose owner is gone does not count
  [ -d "$L" ] && ! kill -0 "$(cat "$L/pid" 2>/dev/null)" 2>/dev/null && rm -rf "$L"
  if mkdir "$L" 2>/dev/null; then
    echo $$ > "$L/pid"; trap 'rm -rf "$L"' EXIT; trap 'exit 130' INT TERM
    if pwsh -NoProfile -File "$D/ready.ps1"; then "$@"; exit $?; fi
    rm -rf "$L"; trap - EXIT
  else echo "HOLD: another heavy job of this project is running"; fi
  [ -n "$WAIT" ] || { echo "HELD, not run: $*"; exit 75; }; sleep 30
done
