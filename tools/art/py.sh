#!/bin/sh
# Blender's own Python (it has numpy) without starting Blender, at low priority: sh tools/art/py.sh tools/art/textures.py paint
exec nice -n 15 "/c/Program Files/Blender Foundation/Blender 5.2/5.2/python/bin/python.exe" "$@"
