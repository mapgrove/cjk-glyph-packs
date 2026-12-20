#!/usr/bin/env node
// cjk-glyph-packs count --fields name,name:ko --out frequency.tsv labels.geojson ...
// cjk-glyph-packs build --glyphs fonts/"Noto Sans Regular" --fontstack "Noto Sans Regular" \
//                       --frequency frequency.tsv --out packs

import {mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {parseArgs} from 'node:util';

import {buildPacks} from '../tools/build.ts';
import {countLabels, formatFrequency} from '../tools/count.ts';
import {formatEmbeddedIndex} from '../tools/embed.ts';

const USAGE = `usage:
  cjk-glyph-packs count [--fields name,name:ko] --out frequency.tsv <labels...>
      labels: GeoJSON, Overpass/OSM JSON, or text with one label per line
  cjk-glyph-packs build --glyphs <dir of {start}-{end}.pbf> --fontstack <name> --frequency <tsv> --out <dir>
                        [--embed-index <file.ts>]
      --embed-index also writes the index as a module (plain JS, .ts or .js) to bundle with the client`;

function main(argv: string[]): void {
    const [command, ...rest] = argv;
    if (command === 'count') {
        const {values, positionals} = parseArgs({args: rest, allowPositionals: true,
            options: {fields: {type: 'string', default: 'name'}, out: {type: 'string'}}});
        if (!values.out || !positionals.length) throw new Error(USAGE);
        const fields = values.fields.split(',').filter(Boolean);
        const result = countLabels(positionals, fields);
        writeFileSync(values.out, formatFrequency(result, positionals, fields));
        console.log(`${result.labels} labels, ${result.counts.size} characters -> ${values.out}`);
    } else if (command === 'build') {
        const {values} = parseArgs({args: rest, options: {
            glyphs: {type: 'string'}, fontstack: {type: 'string'}, frequency: {type: 'string'}, out: {type: 'string'},
            'embed-index': {type: 'string'}}});
        if (!values.glyphs || !values.fontstack || !values.frequency || !values.out) throw new Error(USAGE);
        const r = buildPacks({glyphsDir: values.glyphs, fontstack: values.fontstack,
            frequency: readFileSync(values.frequency, 'utf8'), outDir: values.out});
        console.log(`${r.cjkGlyphs} of ${r.glyphs} glyphs are CJK ${JSON.stringify(r.groups)}`);
        console.log(`${r.packs} packs (${(r.packBytes / 1024).toFixed(0)} KB), index ${r.indexBytes} B, build ${r.build}`);
        if (values['embed-index']) {
            const index = readFileSync(join(values.out, values.fontstack, 'index.pbf'));
            mkdirSync(dirname(values['embed-index']), {recursive: true});
            writeFileSync(values['embed-index'], formatEmbeddedIndex(index, values.fontstack, r.build));
            console.log(`embedded index -> ${values['embed-index']}`);
        }
    } else {
        throw new Error(USAGE);
    }
}

try {
    main(process.argv.slice(2));
} catch (e) {
    console.error((e as Error).message);
    process.exit(1);
}
