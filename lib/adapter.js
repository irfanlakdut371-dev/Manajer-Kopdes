'use strict';
const { handle } = require('./core');
async function readBody(req) {
  if (req.body !== undefined) return req.body; // sudah diurai oleh Vercel (JSON -> objek, binary -> Buffer)
  const c = []; for await (const d of req) c.push(d); return Buffer.concat(c);
}
async function run(name, req, res) {
  const url = new URL(req.url, 'http://x');
  const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || (req.socket && req.socket.remoteAddress) || 'x';
  const out = await handle(name, { method: req.method, headers: req.headers, query: url.searchParams, ip, body: () => readBody(req) });
  res.statusCode = out.status;
  res.setHeader('Content-Type', out.type);
  res.setHeader('Cache-Control', 'no-store');
  for (const [k, v] of Object.entries(out.headers || {})) res.setHeader(k, v);
  res.end(out.buffer || out.body);
}
module.exports = { run };
