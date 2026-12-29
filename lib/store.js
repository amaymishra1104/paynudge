// Persistent store: Upstash Redis REST in production, atomic local JSON in development.
// Serializes mutations and rolls back in-memory state if persistence fails.
const fs = require('fs');
const path = require('path');
const { log } = require('./security');

function createStore(env = process.env) {
  const ru = (env.UPSTASH_REDIS_REST_URL || '').trim();
  const rt = (env.UPSTASH_REDIS_REST_TOKEN || '').trim();
  const dataFile = env.DATA_FILE || 'data.json';
  const isProd = env.NODE_ENV === 'production' || env.RENDER === 'true';
  const allowLocalInProd = env.ALLOW_LOCAL_FILE === 'true';
  const redisKey = env.REDIS_KEY || 'paynudge';

  if ((ru && !rt) || (!ru && rt)) {
    throw new Error('Both UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN must be set together.');
  }
  if (isProd && !ru && !allowLocalInProd) {
    throw new Error('Production environment requires UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN (or ALLOW_LOCAL_FILE=true to override).');
  }

  const mode = ru ? 'redis' : 'file';
  let db = { spaces: {}, invoices: {} };
  let queue = Promise.resolve();
  let lastSavedAt = null;
  let lastError = null;

  async function redis(cmd, attempt = 1) {
    try {
      const r = await fetch(ru, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${rt}`,
          'content-type': 'application/json'
        },
        body: JSON.stringify(cmd),
        signal: AbortSignal.timeout(8000)
      });
      const text = await r.text();
      let payload;
      try { payload = JSON.parse(text); } catch { payload = null; }
      if (!r.ok || payload?.error) {
        const msg = payload?.error || `Storage HTTP ${r.status}`;
        throw new Error(msg);
      }
      return payload?.result;
    } catch (err) {
      if (attempt < 2) {
        await new Promise(ok => setTimeout(ok, 250));
        return redis(cmd, attempt + 1);
      }
      throw err;
    }
  }

  async function atomicWriteFile(filePath, content) {
    const abs = path.resolve(filePath);
    const tmp = `${abs}.${process.pid}.${Date.now()}.tmp`;
    await fs.promises.mkdir(path.dirname(abs), { recursive: true });
    await fs.promises.writeFile(tmp, content, 'utf8');
    await fs.promises.rename(tmp, abs);
  }

  async function persist(snapshot) {
    const json = JSON.stringify(snapshot);
    if (mode === 'redis') {
      await redis(['SET', redisKey, json]);
    } else {
      await atomicWriteFile(dataFile, json);
    }
    lastSavedAt = new Date().toISOString();
    lastError = null;
  }

  async function load() {
    let raw = null;
    if (mode === 'redis') {
      raw = await redis(['GET', redisKey]);
    } else if (fs.existsSync(dataFile)) {
      raw = await fs.promises.readFile(dataFile, 'utf8');
    }
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        db = {
          spaces: parsed.spaces && typeof parsed.spaces === 'object' ? parsed.spaces : {},
          invoices: parsed.invoices && typeof parsed.invoices === 'object' ? parsed.invoices : {}
        };
      }
    }
    log('info', 'store_loaded', {
      mode,
      spaces: Object.keys(db.spaces).length,
      invoices: Object.keys(db.invoices).length
    });
  }

  async function ping() {
    if (mode === 'redis') {
      const res = await redis(['PING']);
      return res === 'PONG' || Boolean(res);
    }
    return true;
  }

  // Serialized transactional mutation: snapshots before mutating, rolls back if persist fails
  function mutate(fn) {
    const run = async () => {
      const backup = JSON.stringify(db);
      let result;
      try {
        result = await fn(db);
        await persist(db);
        return result;
      } catch (err) {
        db = JSON.parse(backup);
        lastError = err.message;
        throw err;
      }
    };
    const next = queue.catch(() => {}).then(run);
    queue = next;
    return next;
  }

  async function flush() {
    await queue.catch(() => {});
  }

  return {
    mode,
    get db() { return db; },
    get status() {
      return {
        mode,
        lastSavedAt,
        lastError,
        spaces: Object.keys(db.spaces).length,
        invoices: Object.keys(db.invoices).length
      };
    },
    load,
    ping,
    mutate,
    flush
  };
}

module.exports = { createStore };
