import http from 'node:http';
import { createReadStream, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const apk = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../android/app/build/outputs/apk/release/app-release.apk');
const port = Number(process.env.PORT || 3000);

http.createServer((req, res) => {
  if (req.url === '/') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end('<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><title>KAIRO APK</title><h1>KAIRO phone preview</h1><p>Android ARM64 preview build · 47 MB. Data features require a configured API.</p><a href="/KAIRO-phone-preview.apk" download>Download APK</a>');
    return;
  }

  if (req.url !== '/KAIRO-phone-preview.apk' || !['GET', 'HEAD'].includes(req.method)) {
    res.writeHead(404).end();
    return;
  }

  let size;
  try { size = statSync(apk).size; }
  catch { res.writeHead(503).end('APK unavailable'); return; }

  let start = 0;
  let end = size - 1;
  let status = 200;
  if (req.headers.range) {
    const match = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range);
    if (!match) { res.writeHead(416, { 'Content-Range': `bytes */${size}` }).end(); return; }
    start = Number(match[1]);
    end = match[2] ? Number(match[2]) : end;
    if (start > end || end >= size) { res.writeHead(416, { 'Content-Range': `bytes */${size}` }).end(); return; }
    status = 206;
  }

  res.writeHead(status, {
    'Content-Type': 'application/vnd.android.package-archive',
    'Content-Disposition': 'attachment; filename="KAIRO-phone-preview.apk"',
    'Content-Length': end - start + 1,
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'no-store',
    ...(status === 206 ? { 'Content-Range': `bytes ${start}-${end}/${size}` } : {}),
  });
  if (req.method === 'HEAD') res.end();
  else createReadStream(apk, { start, end }).pipe(res);
}).listen(port, '0.0.0.0', () => console.log(`KAIRO APK download server listening on ${port}`));
