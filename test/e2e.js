'use strict';
// Uji end-to-end: redis-server asli + shim REST Upstash + server dev. Butuh `redis-server` terpasang.
const { spawn } = require('child_process'), assert = require('assert');
const RP = 6391, SP = 8791, DP = 3091, B = `http://localhost:${DP}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const redis = spawn('redis-server', ['--port', RP, '--save', '', '--appendonly', 'no'], { stdio: 'ignore' });
  const shim = require('./upstash-shim')(RP, SP, 'tok');
  const dev = spawn('node', ['dev.js'], { cwd: __dirname + '/..', stdio: 'inherit', env: { ...process.env, PORT: DP, KV_REST_API_URL: `http://localhost:${SP}`, KV_REST_API_TOKEN: 'tok', AUTH_SECRET: 'x'.repeat(40), MANAGER_PIN: '482915', MANAGER_NAME: 'Budi', KOPERASI_NAME: 'Kopdes Uji', STORE: '' } });
  await sleep(1200);
  const j = async (p, o = {}) => { const r = await fetch(B + p, o); let b; try { b = await r.json(); } catch { b = null; } return [r.status, b]; };
  const H = (t) => ({ Authorization: 'Bearer ' + t, 'Content-Type': 'application/json' });
  try {
    assert.equal((await j('/api/public'))[0], 200);
    assert.equal((await j('/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: 'KDMP-001', pin: '000000' }) }))[0], 401);
    let [s, l] = await j('/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: 'KDMP-001', pin: '482915' }) }); assert.equal(s, 200);
    const T = l.token; assert.equal((await j('/api/db'))[0], 401);
    let [, g] = await j('/api/db', { headers: H(T) }); assert.equal(g.db.settings.koperasi, 'Kopdes Uji'); assert(!JSON.stringify(g.db).includes('"pin"'));
    const db = g.db; db.units.push({ id: 'U1', name: 'Simpan Pinjam', headId: '', canAssign: true });
    db.employees.push({ id: 'KDMP-002', name: 'Sari', position: 'Kasir', unitId: 'U1', phone: '081234567890', status: 'Tetap', joined: '2026-01-01', pin: '1111' });
    // dua simpan serentak dengan rev sama: tepat satu boleh berhasil
    const put = () => j('/api/db', { method: 'PUT', headers: H(T), body: JSON.stringify({ db, rev: g.rev }) });
    const rs = (await Promise.all([put(), put()])).map((x) => x[0]).sort(); assert.deepEqual(rs, [200, 409], 'CAS: ' + rs);
    [s, l] = await j('/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: 'KDMP-002', pin: '1111' }) }); assert.equal(s, 200, 'login pegawai');
    let [, g2] = await j('/api/db', { headers: H(l.token) }); g2.db.settings.koperasi = 'HACK';
    assert.equal((await j('/api/db', { method: 'PUT', headers: H(l.token), body: JSON.stringify({ db: g2.db, rev: g2.rev }) }))[0], 403);
    g2.db.settings.koperasi = 'Kopdes Uji'; g2.db.tasks.push({ id: 'T1' });
    assert.equal((await j('/api/db', { method: 'PUT', headers: H(l.token), body: JSON.stringify({ db: g2.db, rev: g2.rev }) }))[0], 200, 'pegawai boleh ubah tugas');
    assert.equal((await j('/api/db?since=' + (g2.rev + 1), { headers: H(T) }))[1].changed, false);
    // berkas
    const f = (m, b, h = {}) => fetch(B + '/api/files?id=ev-1', { method: m, headers: { Authorization: 'Bearer ' + T, ...h }, body: b });
    assert.equal((await f('PUT', Buffer.from([1, 2, 3, 255, 0, 128]), { 'Content-Type': 'application/octet-stream', 'x-file-type': 'image/jpeg' })).status, 200);
    const gr = await f('GET'); assert.equal(gr.headers.get('content-type'), 'image/jpeg'); assert.deepEqual([...Buffer.from(await gr.arrayBuffer())], [1, 2, 3, 255, 0, 128]);
    assert.equal((await f('PUT', Buffer.alloc(4.5 * 1048576, 1), { 'Content-Type': 'application/octet-stream' })).status, 413);
    assert.equal((await f('DELETE')).status, 200); assert.equal((await f('GET')).status, 404);
    // pegawai yang dinonaktifkan langsung kehilangan akses
    let [, g3] = await j('/api/db', { headers: H(T) }); g3.db.employees.find((e) => e.id === 'KDMP-002').status = 'Nonaktif';
    assert.equal((await j('/api/db', { method: 'PUT', headers: H(T), body: JSON.stringify({ db: g3.db, rev: g3.rev }) }))[0], 200);
    assert.equal((await j('/api/db', { headers: H(l.token) }))[0], 401, 'nonaktif ditolak');
    // batas percobaan PIN
    let c; for (let i = 0; i < 6; i++) c = (await j('/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: 'KDMP-001', pin: 'x' }) }))[0]; assert.equal(c, 429);
    assert.equal((await fetch(B + '/vendor/react.production.min.js')).status, 200); assert.equal((await fetch(B + '/')).status, 200);
    console.log('SEMUA UJI LULUS');
  } catch (e) { console.error('GAGAL:', e.message); process.exitCode = 1; }
  dev.kill(); redis.kill(); shim.close(); setTimeout(() => process.exit(), 200);
})();
