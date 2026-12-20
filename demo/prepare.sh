#!/bin/bash
# Builds the demo data from a folder of today's glyph PBFs.
#   demo/prepare.sh <glyphs-dir-of-one-fontstack> "<fontstack>" <labels.geojson> [frequency.tsv]
# Without a frequency file, the labels themselves are counted.
# MapLibre goes in demo/vendor/: copy maplibre-gl.mjs, maplibre-gl-worker.mjs, maplibre-gl-shared.mjs and
# maplibre-gl.css from node_modules/maplibre-gl/dist.
set -euo pipefail
cd "$(dirname "$0")"
GLYPHS=$1; STACK=$2; LABELS=$3; FREQ=${4:-}
mkdir -p data/glyphs
rm -rf "data/glyphs/$STACK"; cp -R "$GLYPHS" "data/glyphs/$STACK"
cp "$LABELS" data/labels.geojson
if [ -z "$FREQ" ]; then node ../dist/bin/cli.js count --out data/frequency.tsv data/labels.geojson; FREQ=data/frequency.tsv; fi
node ../dist/bin/cli.js build --glyphs "data/glyphs/$STACK" --fontstack "$STACK" --frequency "$FREQ" --out data/packs \
    --embed-index data/cjk-glyph-index.js
