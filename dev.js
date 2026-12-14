'use strict';
// Server lokal untuk uji coba (meniru perilaku Vercel). Jalankan: npm run dev  -> http://localhost:3000
const http = require('http'), fs = require('fs'), path = require('path');
const PUB = path.join(__dirname, 'public');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml' };
function parseBody(req) { return new Promise((res) => { const c = []; req.on('data', (d) => c.push(d)); req.on('end', () => {
  const b = Buffer.concat(c), t = req.headers['content-type'] || '';
  if (!b.length) return res(undefined);
  if (t.includes('application/json')) { try { return res(JSON.parse(b.toString())); } catch { return res(undefined); } }
  res(t.includes('text/') ? b.toString() : b); }); }); }
http.createServer(async (req, res) => {
  const p = new URL(req.url, 'http://x').pathname;
  const m = p.match(/^\/api\/(public|login|db|files)$/);
  if (m) { req.body = await parseBody(req); try { return require('./api/' + m[1] + '.js')(req, res); } catch (e) { res.statusCode = 500; return res.end('{"error":"x"}'); } }
  const f = path.join(PUB, p === '/' ? 'index.html' : path.normalize(p));
  if (!f.startsWith(PUB) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.statusCode = 404; return res.end('Not found'); }
  res.setHeader('Content-Type', MIME[path.extname(f)] || 'application/octet-stream'); fs.createReadStream(f).pipe(res);
}).listen(process.env.PORT || 3000, () => console.log('http://localhost:' + (process.env.PORT || 3000)));
