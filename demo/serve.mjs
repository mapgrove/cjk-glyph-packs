// Static server for the demo: gzip like a real tile/font server, and no caching so every load is cold.
//   node demo/serve.mjs [port]     then open http://localhost:<port>/demo/
import {createReadStream, statSync} from 'node:fs';
import {createServer} from 'node:http';
import {extname, join, normalize, resolve} from 'node:path';
import {createGzip} from 'node:zlib';

const root = resolve(import.meta.dirname, '..');
const port = Number(process.argv[2] ?? 8766);
const TYPES = {'.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript',
    '.css': 'text/css', '.json': 'application/json', '.geojson': 'application/json', '.pbf': 'application/x-protobuf',
    '.map': 'application/json', '.gif': 'image/gif', '.mp4': 'video/mp4'};

createServer((req, res) => {
    let path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (path.endsWith('/')) path += 'index.html';
    const file = normalize(join(root, path));
    let stat;
    try {
        if (!file.startsWith(root)) throw new Error('outside');
        stat = statSync(file);
        if (!stat.isFile()) throw new Error('not a file');
    } catch {
        res.writeHead(404).end('not found');
        return;
    }
    const type = TYPES[extname(file)] ?? 'application/octet-stream';
    const headers = {'Content-Type': type, 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*',
        'Timing-Allow-Origin': '*'};
    const gzip = /\bgzip\b/.test(req.headers['accept-encoding'] ?? '') && !/gif|mp4/.test(type);
    if (gzip) headers['Content-Encoding'] = 'gzip';
    else headers['Content-Length'] = stat.size;
    res.writeHead(200, headers);
    const body = createReadStream(file);
    (gzip ? body.pipe(createGzip()) : body).pipe(res);
}).listen(port, '127.0.0.1', () => console.log(`http://localhost:${port}/demo/`));
