#!/bin/sh
# Tiles pictures, three across. sh tools/check/sheet.sh <out.jpg> <pictures...>
o="$1"; shift; n=$#; a=""; f=""; l=""; i=0
for p in "$@"; do a="$a -i $p"; f="$f[$i:v]scale=${W:-800}:${H:-450}[v$i];"; l="$l[v$i]"; i=$((i+1)); done
x=""; i=0; while [ $i -lt $n ]; do [ $i -gt 0 ] && x="$x|"; x="$x$((i % ${C:-3} * ${W:-800}))_$((i / ${C:-3} * ${H:-450}))"; i=$((i+1)); done
ffmpeg -y -loglevel error $a -filter_complex "$f${l}xstack=inputs=$n:fill=black:layout=$x" -frames:v 1 "$o"
