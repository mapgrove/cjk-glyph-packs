// Overpass / OSM JSON (elements with tags and lat/lon or center) -> demo GeoJSON:
// one point per named element, with `kind` (poi, road, place) and `class` for the POI icon colour.
//   node demo/osm-to-geojson.mjs seoul.json > demo/data/labels.geojson [--bbox w,s,e,n]
import {readFileSync} from 'node:fs';
import {parseArgs} from 'node:util';

const {values, positionals} = parseArgs({allowPositionals: true, options: {bbox: {type: 'string'}}});
const bbox = values.bbox?.split(',').map(Number);

const CLASSES = [
    ['food', (t) => /^(restaurant|fast_food|food_court|bar|pub|biergarten)$/.test(t.amenity)],
    ['cafe', (t) => /^(cafe|ice_cream)$/.test(t.amenity) || /^(bakery|coffee|tea)$/.test(t.shop)],
    ['transit', (t) => t.public_transport || t.railway || /^(bus_station|ferry_terminal|taxi)$/.test(t.amenity) || t.highway === 'bus_stop'],
    ['health', (t) => /^(hospital|clinic|doctors|dentist|pharmacy|veterinary)$/.test(t.amenity)],
    ['education', (t) => /^(school|kindergarten|college|university|library|language_school)$/.test(t.amenity)],
    ['culture', (t) => t.tourism && /^(museum|gallery|attraction|artwork|viewpoint)$/.test(t.tourism) || t.historic || /^(theatre|cinema|arts_centre)$/.test(t.amenity)],
    ['lodging', (t) => /^(hotel|motel|guest_house|hostel)$/.test(t.tourism)],
    ['park', (t) => t.leisure || t.landuse === 'recreation_ground' || t.natural],
    ['shop', (t) => t.shop],
    ['public', (t) => /^(townhall|police|fire_station|post_office|courthouse|community_centre|bank|place_of_worship)$/.test(t.amenity) || t.office === 'government'],
    ['office', (t) => t.office || t.building]
];

const features = [];
for (const path of positionals) {
    for (const e of JSON.parse(readFileSync(path, 'utf8')).elements ?? []) {
        const t = e.tags ?? {};
        if (!t.name) continue;
        const p = e.lat !== undefined ? [e.lon, e.lat] : e.center ? [e.center.lon, e.center.lat] : null;
        if (!p || (bbox && !(p[0] >= bbox[0] && p[0] <= bbox[2] && p[1] >= bbox[1] && p[1] <= bbox[3]))) continue;
        let kind = 'poi', cls = 'other';
        if (t.place) kind = 'place';
        else if (t.highway && t.highway !== 'bus_stop') kind = 'road';
        else cls = CLASSES.find(([, test]) => test(t))?.[0] ?? 'other';
        features.push({type: 'Feature', properties: {name: t.name, kind, class: cls},
            geometry: {type: 'Point', coordinates: p}});
    }
}
process.stdout.write(JSON.stringify({type: 'FeatureCollection', features}));
