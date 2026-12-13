// Static server for the demo: gzip like a real tile/font server, and no caching so every load is cold.
//   node demo/serve.mjs [port]          HTTP/1.1, then open http://localhost:<port>/demo/
//   node demo/serve.mjs [port] --h2     HTTP/2 over TLS like a CDN (self-signed certificate made with openssl in
//                                       demo/data/cert), then open https://localhost:<port>/demo/
// Over HTTP/1.1 a browser opens at most 6 connections per host, so many small glyph requests queue; CDNs serve
// HTTP/2, which sends them all at once. Use --h2 for timings.
import {execFileSync} from 'node:child_process';
import {createReadStream, existsSync, mkdirSync, readFileSync, statSync} from 'node:fs';
import {createServer} from 'node:http';
import {createSecureServer} from 'node:http2';
import {extname, join, normalize, resolve} from 'node:path';
import {createGzip} from 'node:zlib';

const root = resolve(import.meta.dirname, '..');
const args = process.argv.slice(2);
const h2 = args.includes('--h2');
const port = Number(args.find((a) => /^\d+$/.test(a)) ?? 8766);
const TYPES = {'.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript',
    '.css': 'text/css', '.json': 'application/json', '.geojson': 'application/json', '.pbf': 'application/x-protobuf',
    '.map': 'application/json', '.gif': 'image/gif', '.mp4': 'video/mp4'};

function handle(req, res) {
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
}

if (h2) {
    const dir = join(root, 'demo/data/cert');
    if (!existsSync(join(dir, 'cert.pem'))) {
        mkdirSync(dir, {recursive: true});
        execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '365', '-subj', '/CN=localhost',
            '-keyout', join(dir, 'key.pem'), '-out', join(dir, 'cert.pem')], {stdio: 'ignore'});
    }
    createSecureServer({key: readFileSync(join(dir, 'key.pem')), cert: readFileSync(join(dir, 'cert.pem')),
        allowHTTP1: true}, handle)
        .listen(port, '127.0.0.1', () => console.log(`https://localhost:${port}/demo/ (HTTP/2)`));
} else {
    createServer(handle).listen(port, '127.0.0.1', () => console.log(`http://localhost:${port}/demo/`));
}
