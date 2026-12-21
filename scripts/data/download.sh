#!/bin/sh
# Developer-time only. Downloads Overture data for the zone bbox + margin into scripts/data/.cache/
set -e
cd "$(dirname "$0")/../.."
RELEASE=2026-12-16.0
BBOX=100.553,13.712,100.575,13.743
mkdir -p scripts/data/.cache
for t in building segment infrastructure land_use; do
  .venv/bin/overturemaps download --bbox=$BBOX -f geojson -r "$RELEASE" --type=$t -o scripts/data/.cache/$t.geojson
done
