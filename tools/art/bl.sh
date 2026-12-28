#!/bin/bash
# One Blender job through the shared queue: sh tools/art/bl.sh <script.py> [args]. A gap afterwards lets other work of this project have a turn
WAIT=1 sh tools/pc/heavy.sh "/c/Program Files/Blender Foundation/Blender 5.2/blender.exe" -b --factory-startup --python-exit-code 1 --python "$1" -- "${@:2}" 2>&1 | grep --line-buffered -vE "^HOLD|render  |HIPEW|Deprecation|^  cam = |^(Fra:|Blender 5|Saved:|Time:| *$|free .* GB|GO$|Blender quit)" ; sleep 8
