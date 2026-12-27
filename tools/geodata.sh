#!/usr/bin/env bash
# Builds web/data/ from OpenStreetMap (Geofabrik extract) and open elevation tiles.
# Needs: osmium-tool, curl, node 22. Runs in GitHub Actions; works the same on any Linux/Mac.
set -euo pipefail
cd "$(dirname "$0")/.."
W=${GEOWORK:-.geowork}
mkdir -p "$W/layers"
PBF="$W/tajikistan.osm.pbf"
[ -s "$PBF" ] || curl -fL --retry 5 --retry-delay 20 -o "$PBF" https://download.geofabrik.de/asia/tajikistan-latest.osm.pbf

# layer <name> <geometry types> <tag filters...>
layer() {
  local name=$1 types=$2; shift 2
  osmium tags-filter "$PBF" "$@" -o "$W/layers/$name.osm.pbf" --overwrite
  osmium export "$W/layers/$name.osm.pbf" -f geojsonseq -x print_record_separator=false --geometry-types="$types" -o "$W/layers/$name.geojsonseq" --overwrite
}
layer places  point               n/place=city,town,village,hamlet
layer admin   polygon             r/boundary=administrative
layer roads   linestring          w/highway=motorway,trunk,primary,secondary,tertiary
layer rivers  linestring          w/waterway=river,canal
layer water   polygon             nwr/natural=water nwr/landuse=reservoir
layer land    polygon             wr/landuse=residential,industrial,farmland,forest,orchard,vineyard wr/natural=wood,glacier
layer aero    point,linestring,polygon nwr/aeroway=aerodrome,runway,terminal

# buildings of the main cities only (the whole country would not fit in a phone)
node -e '
const c = require("./tools/cities.json");
const ex = c.map(x => { const dla = x.km / 111, dlo = x.km / (111 * Math.cos(x.lat * Math.PI / 180)); return { output: x.id + ".osm.pbf", bbox: [x.lon - dlo, x.lat - dla, x.lon + dlo, x.lat + dla] }; });
require("fs").writeFileSync(process.argv[1], JSON.stringify({ directory: process.argv[2], extracts: ex }));
' "$W/extracts.json" "$W/layers"
osmium extract -c "$W/extracts.json" "$PBF" --overwrite
for id in $(node -e 'console.log(require("./tools/cities.json").map(c => c.id).join(" "))'); do
  osmium tags-filter "$W/layers/$id.osm.pbf" wr/building -o "$W/layers/b-$id.osm.pbf" --overwrite
  osmium export "$W/layers/b-$id.osm.pbf" -f geojsonseq -x print_record_separator=false --geometry-types=polygon -o "$W/layers/b-$id.geojsonseq" --overwrite
done

node tools/geodata.js "$W" web/data
