'use strict';
// Penyimpanan data. Produksi: Upstash Redis (REST, lewat fetch, tanpa library). Uji coba: memori.
const HEAD_SCRIPT = `
local v = redis.call('GET', KEYS[1])
local cur = ''
if v then cur = string.match(v, '^(%d+)|') or '' end
if cur ~= ARGV[1] then return 0 end
redis.call('SET', KEYS[1], ARGV[2])
redis.call('SET', KEYS[2], ARGV[3])
redis.call('SET', KEYS[3], ARGV[4])
return 1`;

function config() {
  const env = process.env, missing = [];
  const secret = env.AUTH_SECRET || '';
  if (secret.length < 32) missing.push('AUTH_SECRET (minimal 32 karakter)');
  const mem = env.STORE === 'memory';
  const url = env.KV_REST_API_URL || env.UPSTASH_REDIS_REST_URL || '';
  const token = env.KV_REST_API_TOKEN || env.UPSTASH_REDIS_REST_TOKEN || '';
  if (!mem && (!url || !token)) missing.push('database Upstash Redis (KV_REST_API_URL dan KV_REST_API_TOKEN)');
  return { secret, mem, url: url.replace(/\/$/, ''), token, missing, tenant: (env.TENANT_ID || 'main').replace(/[^\w-]/g, '') || 'main' };
}

function redisStore(c) {
  const p = `kw:${c.tenant}:`;
  const cmd = async (...args) => {
    const r = await fetch(c.url, { method: 'POST', headers: { Authorization: 'Bearer ' + c.token, 'Content-Type': 'application/json' }, body: JSON.stringify(args) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || j.error) throw new Error('redis: ' + (j.error || r.status));
    return j.result;
  };
  return {
    getHead: () => cmd('GET', p + 'head'),
    getDb: () => cmd('GET', p + 'db'),
    getAuth: () => cmd('GET', p + 'auth'),
    async cas(expect, head, db, auth) { return (await cmd('EVAL', HEAD_SCRIPT, 3, p + 'head', p + 'db', p + 'auth', expect, head, db, auth)) === 1; },
    getFile: (id) => cmd('GET', p + 'f:' + id),
    setFile: (id, v) => cmd('SET', p + 'f:' + id, v),
    delFile: (id) => cmd('DEL', p + 'f:' + id),
    backup: (day, dbStr) => cmd('SET', p + 'bak:' + day, dbStr, 'NX', 'EX', 30 * 86400),
    async incrFail(k) { const n = await cmd('INCR', p + 'fail:' + k); if (n === 1) await cmd('EXPIRE', p + 'fail:' + k, 60); return n; },
    getFails: async (k) => +(await cmd('GET', p + 'fail:' + k)) || 0,
    clearFail: (k) => cmd('DEL', p + 'fail:' + k)
  };
}

function memoryStore() {
  const m = new Map();
  return {
    getHead: async () => m.get('head') ?? null, getDb: async () => m.get('db') ?? null, getAuth: async () => m.get('auth') ?? null,
    async cas(expect, head, db, auth) {
      const cur = m.has('head') ? (m.get('head').match(/^(\d+)\|/) || [, ''])[1] : '';
      if (cur !== expect) return false; m.set('head', head); m.set('db', db); m.set('auth', auth); return true;
    },
    getFile: async (id) => m.get('f:' + id) ?? null, setFile: async (id, v) => { m.set('f:' + id, v); }, delFile: async (id) => { m.delete('f:' + id); },
    backup: async (day, s) => { if (!m.has('bak:' + day)) m.set('bak:' + day, s); },
    async incrFail(k) { const n = (m.get('fail:' + k) || 0) + 1; m.set('fail:' + k, n); setTimeout(() => m.delete('fail:' + k), 60e3).unref?.(); return n; },
    getFails: async (k) => m.get('fail:' + k) || 0, clearFail: async (k) => { m.delete('fail:' + k); }
  };
}

let cached;
function getStore(c) { return cached || (cached = c.mem ? memoryStore() : redisStore(c)); }
module.exports = { config, getStore };
