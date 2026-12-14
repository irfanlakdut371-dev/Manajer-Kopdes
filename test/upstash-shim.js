'use strict';
// Meniru REST API Upstash di atas redis-server lokal (hanya untuk pengujian).
const http = require('http'), net = require('net');
const enc = (a) => '*' + a.length + '\r\n' + a.map((x) => { const s = Buffer.from(String(x)); return '$' + s.length + '\r\n' + s.toString('binary') + '\r\n'; }).join('');
function parse(buf, i = 0) { // -> [value, nextIndex] atau null bila belum lengkap
  const e = buf.indexOf('\r\n', i); if (e < 0) return null; const t = buf[i], line = buf.slice(i + 1, e).toString();
  if (t === 43) return [line, e + 2]; if (t === 45) return [{ err: line }, e + 2]; if (t === 58) return [+line, e + 2];
  if (t === 36) { const n = +line; if (n < 0) return [null, e + 2]; if (buf.length < e + 2 + n + 2) return null; return [buf.slice(e + 2, e + 2 + n).toString(), e + 2 + n + 2]; }
  if (t === 42) { const n = +line, arr = []; let j = e + 2; for (let k = 0; k < n; k++) { const r = parse(buf, j); if (!r) return null; arr.push(r[0]); j = r[1]; } return [arr, j]; }
}
module.exports = (redisPort, port, token) => http.createServer((req, res) => {
  const c = []; req.on('data', (d) => c.push(d)); req.on('end', () => {
    if (req.headers.authorization !== 'Bearer ' + token) { res.statusCode = 401; return res.end('{"error":"Unauthorized"}'); }
    const args = JSON.parse(Buffer.concat(c).toString()); let acc = Buffer.alloc(0);
    const s = net.connect(redisPort, '127.0.0.1', () => s.write(Buffer.from(enc(args), 'binary')));
    s.on('data', (d) => { acc = Buffer.concat([acc, d]); const r = parse(acc); if (r) { s.end(); res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(r[0] && r[0].err ? { error: r[0].err } : { result: r[0] })); } });
    s.on('error', () => { res.statusCode = 500; res.end('{"error":"conn"}'); });
  });
}).listen(port);
