#!/bin/sh
set -e
WORK=$1
PY=$2
HERE=$(cd "$(dirname "$0")" && pwd)
OUT="$HERE/../../public/models"
mkdir -p "$WORK" "$OUT"
"$PY" "$HERE/build_drone.py" "$WORK"
"$PY" -c "import sys; from PIL import Image; Image.open(sys.argv[1]).convert('L').save(sys.argv[2], quality=72, method=6)" "$WORK/ao.png" "$OUT/drone_ao.webp"
npx --yes @gltf-transform/cli meshopt "$WORK/raw.glb" "$OUT/drone.glb" --level high --quantize-texcoord 14
