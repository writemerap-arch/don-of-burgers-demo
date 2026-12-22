#!/usr/bin/env bash
# Renders every burger film (about 2-3 hours on 4 cores). Safe to stop and re-run: finished frames are kept.
#   python3 -m venv .venv && .venv/bin/pip install bpy scipy pillow
#   PY=.venv/bin/python OUT=/tmp/burger-film ./render-all.sh [scroll|cards]
# Then: $PY encode.py $OUT ../../clients/don-of-burgers/assets
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
PY=${PY:-python3}
OUT=${OUT:-/tmp/burger-film}
T=${THREADS:-2}
mkdir -p "$OUT"
film() { "$PY" -W ignore "$HERE/film.py" "$@" --threads "$T" 2>&1 | grep -E "png [0-9.]+s|Error|Traceback|layer " || true; }

if [[ ${1:-all} != cards ]]; then
  film hero the-godfather "$OUT/hero" --w 800 --h 1000 --spp 20 --frames 36 --sweep 32
  film build the-godfather "$OUT/build" --w 900 --h 1000 --spp 16 --frames 90
  [[ -f "$OUT/relief/godfather.json" ]] || { mkdir -p "$OUT/relief"; film relief the-godfather "$OUT/relief/godfather" --w 1500 --h 1640 --spp 32; }
fi
if [[ ${1:-all} != scroll ]]; then
  for b in the-godfather don-of-zingoo smokey-brando don-montana juicy-joe premium-zingoo the-django don-carlo chota-don; do
    film card "$b" "$OUT/card/$b" --w 640 --h 480 --spp 17 --frames 22
    [[ -f "$OUT/still/$b.png" ]] || { mkdir -p "$OUT/still"; film still "$b" "$OUT/still/$b.tmp.png" --w 1200 --h 900 --spp 40; mv "$OUT/still/$b.tmp.png" "$OUT/still/$b.png"; }
  done
fi
