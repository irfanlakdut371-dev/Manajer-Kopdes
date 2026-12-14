'use strict';
const crypto = require('crypto');
const { config, getStore } = require('./store');

const FORMULA = { weights: { selesai: 30, waktu: 20, kualitas: 25, bukti: 15, disiplin: 10 }, revisionPenalty: 10, reportEveryDays: 3, noteOnlyEvidence: 50,
  categories: [{ min: 85, label: 'Sangat Baik' }, { min: 70, label: 'Baik' }, { min: 55, label: 'Cukup' }, { min: 0, label: 'Perlu Pembinaan' }] };
const MAX_FILE = 4 * 1048576 + 1024;
const out = (status, obj) => ({ status, type: 'application/json', body: JSON.stringify(obj) });
const fail = (status, msg) => out(status, { error: msg });
const asJson = (b) => Buffer.isBuffer(b) ? JSON.parse(b.toString('utf8') || '{}') : typeof b === 'string' ? JSON.parse(b || '{}') : (b || {});
const asBuf = (b) => Buffer.isBuffer(b) ? b : Buffer.from(typeof b === 'string' ? b : JSON.stringify(b || {}));

const hashPin = (p) => { const s = crypto.randomBytes(16); return s.toString('hex') + ':' + crypto.scryptSync(p, s, 32).toString('hex'); };
const checkPin = (p, h) => { try { const [s, k] = String(h).split(':'); const x = crypto.scryptSync(String(p), Buffer.from(s, 'hex'), 32), y = Buffer.from(k, 'hex'); return x.length === y.length && crypto.timingSafeEqual(x, y); } catch { return false; } };
const sign = (secret, s) => crypto.createHmac('sha256', secret).update(s).digest('hex');
const makeToken = (secret, id) => { const b = id + '.' + (Date.now() + 12 * 3600e3); return b + '.' + sign(secret, b); };
const readToken = (secret, t) => { const p = String(t || '').split('.'); if (p.length !== 3) return null; const b = p[0] + '.' + p[1]; const a = Buffer.from(sign(secret, b)), z = Buffer.from(p[2]); return a.length === z.length && crypto.timingSafeEqual(a, z) && +p[1] > Date.now() ? p[0] : null; };

const parseHead = (s) => { const i = s.indexOf('|'); return { rev: +s.slice(0, i), acl: JSON.parse(s.slice(i + 1)) }; };
const mkAcl = (db) => ({ active: db.employees.filter((e) => e.status !== 'Nonaktif').map((e) => e.id), managers: db.employees.filter((e) => e.isManager && e.status !== 'Nonaktif').map((e) => e.id) });
const strip = (db) => ({ ...db, employees: db.employees.map(({ pin, ...e }) => e) });
const validDb = (db) => db && db.version === 1 && ['units', 'employees', 'tasks', 'workplans', 'reviews'].every((k) => Array.isArray(db[k])) && db.settings && db.settings.formula && db.employees.some((e) => e.isManager);

async function ready() {
  const c = config();
  if (c.missing.length) throw Object.assign(new Error('Konfigurasi belum lengkap: ' + c.missing.join(', ') + '. Isi di Vercel > Settings > Environment Variables lalu Redeploy.'), { status: 503 });
  const store = getStore(c);
  if ((await store.getHead()) == null) { // pertama kali: buat akun manajer dari environment variable
    const pin = process.env.MANAGER_PIN || '';
    if (!/^\d{4,6}$/.test(pin)) throw Object.assign(new Error('MANAGER_PIN belum diatur (isi 4 sampai 6 angka) di Environment Variables, lalu Redeploy.'), { status: 503 });
    const db = { version: 1, meta: { isSample: false, taskSeq: 0, empSeq: 1 },
      settings: { koperasi: process.env.KOPERASI_NAME || 'Koperasi Desa Merah Putih', dueSoonDays: 3, formula: FORMULA },
      units: [], workplans: [], tasks: [], reviews: [],
      employees: [{ id: 'KDMP-001', name: process.env.MANAGER_NAME || 'Manajer Koperasi', position: 'Manajer Koperasi', unitId: '', phone: '', status: 'Tetap', joined: new Date().toISOString().slice(0, 10), isManager: true }] };
    await store.cas('', '1|' + JSON.stringify(mkAcl(db)), JSON.stringify(db), JSON.stringify({ 'KDMP-001': hashPin(pin) }));
  }
  return { c, store };
}

async function authed(req, r) {
  const id = readToken(r.c.secret, (req.headers.authorization || '').replace(/^Bearer /, ''));
  const head = parseHead(await r.store.getHead());
  if (!id || !head.acl.active.includes(id)) return null;
  return { id, head, mgr: head.acl.managers.includes(id) };
}

const routes = {
  async public(req, r) {
    const d = JSON.parse(await r.store.getDb());
    return out(200, { settings: { koperasi: d.settings.koperasi }, meta: { isSample: false },
      units: d.units.map((u) => ({ id: u.id, name: u.name, headId: u.headId })),
      employees: d.employees.map((e) => ({ id: e.id, name: e.name, unitId: e.unitId, status: e.status, isManager: !!e.isManager })) });
  },
  async login(req, r) {
    if (req.method !== 'POST') return fail(405, 'Metode tidak didukung.');
    const { id, pin } = asJson(await req.body());
    const key = (req.ip || 'x') + '|' + String(id).slice(0, 40);
    if ((await r.store.getFails(key)) >= 5) return fail(429, 'Terlalu banyak percobaan. Tunggu 1 menit.');
    const head = parseHead(await r.store.getHead());
    const auth = JSON.parse((await r.store.getAuth()) || '{}');
    if (!head.acl.active.includes(id) || !checkPin(pin, auth[id])) { await r.store.incrFail(key); return fail(401, 'PIN salah. Coba lagi.'); }
    await r.store.clearFail(key);
    return out(200, { token: makeToken(r.c.secret, id) });
  },
  async db(req, r) {
    const a = await authed(req, r); if (!a) return fail(401, 'Sesi berakhir. Silakan masuk lagi.');
    if (req.method === 'GET') {
      if (req.query.get('since') === String(a.head.rev)) return out(200, { rev: a.head.rev, changed: false });
      return out(200, { rev: a.head.rev, me: a.id, changed: true, db: strip(JSON.parse(await r.store.getDb())) });
    }
    if (req.method !== 'PUT') return fail(405, 'Metode tidak didukung.');
    const { db, rev } = asJson(await req.body());
    const conflict = async () => { const h = parseHead(await r.store.getHead()); return out(409, { error: 'Data sudah diubah pengguna lain.', rev: h.rev, db: strip(JSON.parse(await r.store.getDb())) }); };
    if (rev !== a.head.rev) return conflict();
    if (!validDb(db)) return fail(400, 'Format data tidak valid.');
    const curStr = await r.store.getDb(), cur = JSON.parse(curStr);
    if (!a.mgr) { // non-manajer tidak boleh mengubah pegawai, unit, dan pengaturan
      const A = strip(cur), B = strip(db), same = (k) => JSON.stringify(A[k]) === JSON.stringify(B[k]);
      if (!same('employees') || !same('units') || !same('settings')) return fail(403, 'Hanya manajer yang boleh mengubah pegawai, unit, dan pengaturan.');
    }
    const auth = JSON.parse((await r.store.getAuth()) || '{}');
    for (const e of db.employees) { if (/^\d{4,6}$/.test(String(e.pin || ''))) auth[e.id] = hashPin(String(e.pin)); delete e.pin; }
    const ids = new Set(db.employees.map((e) => e.id)); for (const k of Object.keys(auth)) if (!ids.has(k)) delete auth[k];
    const ok = await r.store.cas(String(a.head.rev), (a.head.rev + 1) + '|' + JSON.stringify(mkAcl(db)), JSON.stringify(db), JSON.stringify(auth));
    if (!ok) return conflict();
    try { await r.store.backup(new Date().toISOString().slice(0, 10), curStr); } catch {}
    return out(200, { rev: a.head.rev + 1 });
  },
  async files(req, r) {
    const a = await authed(req, r); if (!a) return fail(401, 'Sesi berakhir. Silakan masuk lagi.');
    const id = req.query.get('id') || '';
    if (!/^[\w.-]{1,80}$/.test(id)) return fail(400, 'ID berkas tidak valid.');
    if (req.method === 'GET') {
      const v = await r.store.getFile(id); if (v == null) return fail(404, 'Berkas tidak ada.');
      const i = v.indexOf('|');
      return { status: 200, type: v.slice(0, i) || 'application/octet-stream', buffer: Buffer.from(v.slice(i + 1), 'base64'), headers: { 'Cache-Control': 'private, max-age=3600' } };
    }
    if (req.method === 'PUT') {
      const buf = asBuf(await req.body());
      if (!buf.length || buf.length > MAX_FILE) return fail(413, 'Ukuran berkas maksimal 4 MB.');
      const mime = /^[\w.+-]+\/[\w.+-]+$/.test(req.headers['x-file-type'] || '') ? req.headers['x-file-type'] : 'application/octet-stream';
      await r.store.setFile(id, mime + '|' + buf.toString('base64')); return out(200, { ok: true });
    }
    if (req.method === 'DELETE') { await r.store.delFile(id); return out(200, { ok: true }); }
    return fail(405, 'Metode tidak didukung.');
  }
};

async function handle(name, req) {
  try { const r = await ready(); return await routes[name](req, r); }
  catch (e) { if (e.status) return fail(e.status, e.message); console.error(e); return fail(500, 'Terjadi kesalahan di server. Coba lagi sebentar.'); }
}
module.exports = { handle };
