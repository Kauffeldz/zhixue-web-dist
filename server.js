 'use strict';
const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');
const { URL } = require('url');

const PORT = Number(process.env.PORT) || 10000;
const BACKEND = (process.env.BACKEND_URL || 'https://zhixue-app-run-production.up.railway.app').replace(/\/$/, '');
const BU = new URL(BACKEND);
const DOCROOT = __dirname;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.map': 'application/json'
};

function proxyHttp(req, res) {
  const headers = Object.assign({}, req.headers);
  delete headers.origin;
  delete headers.referer;
  headers.host = BU.host;
  headers['x-forwarded-host'] = req.headers.host || '';
  headers['x-forwarded-proto'] = 'https';
  const opts = { hostname: BU.hostname, port: BU.port || 443, path: req.url, method: req.method, headers: headers };
  const preq = https.request(opts, function (pres) {
    res.writeHead(pres.statusCode, pres.headers);
    pres.pipe(res);
  });
  preq.on('error', function (e) { console.error('proxy error: ' + e.message); if (!res.headersSent) res.writeHead(502); res.end('Bad Gateway'); });
  req.pipe(preq);
}

const server = http.createServer(function (req, res) {
  try {
    const pathname = new URL(req.url, 'http://localhost').pathname;
    if (pathname === '/api' || pathname.indexOf('/api/') === 0 || pathname === '/uploads' || pathname.indexOf('/uploads/') === 0 || pathname === '/ws' || pathname.indexOf('/ws/') === 0) return proxyHttp(req, res);
    let rel = decodeURIComponent(pathname);
    if (rel === '/' || rel === '') rel = '/index.html';
    let fpath = path.normalize(path.join(DOCROOT, rel));
    if (fpath.indexOf(DOCROOT) !== 0) { res.writeHead(403); return res.end('Forbidden'); }
    if (!fs.existsSync(fpath) && rel.indexOf('/assets/') === 0) fpath = path.join(DOCROOT, path.basename(rel));
    if (!fs.existsSync(fpath) || !fs.statSync(fpath).isFile()) {
      if (path.extname(rel)) { res.writeHead(404); return res.end('Not Found'); }
      fpath = path.join(DOCROOT, 'index.html');
    }
    const ext = path.extname(fpath).toLowerCase();
    const type = MIME[ext] || 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': type, 'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=3600' });
    fs.createReadStream(fpath).pipe(res);
  } catch (e) { res.writeHead(500); res.end('Internal error'); }
});

server.on('upgrade', function (req, socket, head) {
  const headers = Object.assign({}, req.headers);
  headers.host = BU.host;
  delete headers.origin;
  delete headers.referer;
  const opts = { hostname: BU.hostname, port: 443, path: req.url, method: 'GET', headers: headers };
  const preq = https.request(opts);
  preq.on('upgrade', function (pres, psocket, phead) {
    socket.write('HTTP/1.1 101 Switching Protocols\r\n');
    for (let i = 0; i < pres.rawHeaders.length; i += 2) socket.write(pres.rawHeaders[i] + ': ' + pres.rawHeaders[i + 1] + '\r\n');
    socket.write('\r\n');
    if (phead && phead.length) socket.write(phead);
    psocket.pipe(socket); socket.pipe(psocket);
    psocket.on('error', function () { socket.destroy(); });
    socket.on('error', function () { psocket.destroy(); });
  });
  preq.on('error', function () { socket.destroy(); });
  preq.end();
});

server.listen(PORT, function () { console.log('zhixue-web render proxy listening on ' + PORT + ' -> ' + BACKEND); });