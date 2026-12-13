// Counts how often each character appears in map labels (frequency.tsv for `build`).
//
// Inputs, by file extension:
//   .geojson / .json with "features"   GeoJSON; counts the given properties
//   .json with "elements"              Overpass / OSM JSON; counts the given tags
//   anything else                      plain text, one label per line
// One name field of one feature is one label; each character in it adds one.

import {readFileSync} from 'node:fs';
import {basename} from 'node:path';

export function countLabels(paths, fields = ['name']) {
    const counts = new Map();
    let labels = 0;
    const add = (text) => {
        if (typeof text !== 'string' || !text) return;
        labels++;
        for (const ch of text) {
            if (/\s/u.test(ch)) continue;
            const cp = ch.codePointAt(0);
            counts.set(cp, (counts.get(cp) || 0) + 1);
        }
    };
    for (const path of paths) {
        const text = readFileSync(path, 'utf8');
        if (/\.(geo)?json$/i.test(path)) {
            const data = JSON.parse(text);
            const items = data.features ? data.features.map((f) => f.properties || {})
                : (data.elements || []).map((e) => e.tags || {});
            for (const props of items) for (const f of fields) add(props[f]);
        } else {
            for (const line of text.split('\n')) add(line.trim());
        }
    }
    return {counts, labels};
}

export function formatFrequency({counts, labels}, paths, fields) {
    const lines = [
        `# source: ${paths.map((p) => basename(p)).join(', ')}`,
        `# fields: ${fields.join(',')}`,
        `# labels: ${labels}`,
        `# unicode: ${process.versions.unicode || ''}`,
        `# counted: ${new Date().toISOString().slice(0, 10)}`
    ];
    const rows = [...counts].sort((a, b) => b[1] - a[1] || a[0] - b[0]);
    for (const [cp, n] of rows) lines.push(`U+${cp.toString(16).toUpperCase().padStart(4, '0')}\t${n}`);
    return lines.join('\n') + '\n';
}
