// Security utilities: escaping, rate limiting, CSRF, CORS, safe body reading, structured logging.
const crypto = require('crypto');

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);

const safeHref = raw => {
  const s = String(raw ?? '').trim();
  if (!s) return '#';
  if (s.startsWith('/') && !s.startsWith('//')) return s;
  if (s.startsWith('#')) return s;
  try {
    const u = new URL(s);
    if (['https:', 'http:', 'upi:'].includes(u.protocol)) return s;
  } catch {}
  return '#';
};

const safeId = (bytes = 12) => crypto.randomBytes(bytes).toString('base64url');
const nonce = () => crypto.randomBytes(16).toString('base64');

function timingSafeMatch(candidate, map) {
  if (typeof candidate !== 'string' || !candidate || candidate.length > 128) return null;
  const candBuf = Buffer.from(candidate);
  let found = null;
  for (const key of Object.keys(map)) {
    const keyBuf = Buffer.from(key);
    if (candBuf.length === keyBuf.length && crypto.timingSafeEqual(candBuf, keyBuf)) {
      found = key;
    }
  }
  return found;
}

const redactPath = url => String(url || '/')
  .replace(/(\/(?:d|mcp)\/)[^/?#]+/g, '$1[redacted]')
  .replace(/(\/i\/)[^/?#]+/g, '$1[id]');

function log(level, event, meta = {}) {
  const entry = { ts: new Date().toISOString(), level, event, ...meta };
  if (entry.path) entry.path = redactPath(entry.path);
  const line = JSON.stringify(entry);
  if (level === 'error') console.error(line);
  else if (process.env.NODE_ENV !== 'test') console.log(line);
}

function getClientIp(req, trustProxy) {
  if (trustProxy) {
    const fwd = req.headers['x-forwarded-for'];
    if (typeof fwd === 'string' && fwd.trim()) {
      return fwd.split(',')[0].trim().slice(0, 64);
    }
  }
  return req.socket?.remoteAddress || 'unknown';
}

function createRateLimiter() {
  const buckets = new Map();
  let ops = 0;

  const gc = now => {
    for (const [k, b] of buckets) {
      if (now >= b.resetAt) buckets.delete(k);
    }
  };

  return {
    check(key, limit, windowMs) {
      const now = Date.now();
      if (++ops % 500 === 0) gc(now);
      let b = buckets.get(key);
      if (!b || now >= b.resetAt) {
        b = { count: 0, resetAt: now + windowMs };
        buckets.set(key, b);
      }
      b.count += 1;
      const retryAfter = Math.max(1, Math.ceil((b.resetAt - now) / 1000));
      return {
        allowed: b.count <= limit,
        remaining: Math.max(0, limit - b.count),
        retryAfter
      };
    },
    reset() {
      buckets.clear();
    }
  };
}

class PayloadTooLargeError extends Error {
  constructor() {
    super('Request body too large');
    this.status = 413;
  }
}

const readBody = (req, maxBytes = 100_000) => new Promise((ok, no) => {
  const chunks = [];
  let size = 0;
  let aborted = false;
  req.on('data', chunk => {
    if (aborted) return;
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buf.length;
    if (size > maxBytes) {
      aborted = true;
      no(new PayloadTooLargeError());
      return;
    }
    chunks.push(buf);
  });
  req.on('end', () => {
    if (!aborted) ok(Buffer.concat(chunks).toString('utf8'));
  });
  req.on('error', err => {
    if (!aborted) no(err);
  });
});

function parseCorsOrigins(raw = '') {
  return String(raw).split(',').map(s => s.trim().replace(/\/+$/, '')).filter(Boolean);
}

function getCorsHeaders(req, allowedOrigins) {
  const origin = req.headers.origin;
  if (!origin || !allowedOrigins.length) return {};
  if (allowedOrigins.includes(origin)) {
    return {
      'access-control-allow-origin': origin,
      'access-control-allow-methods': 'POST, OPTIONS',
      'access-control-allow-headers': 'content-type, accept, mcp-protocol-version, mcp-session-id',
      'access-control-max-age': '86400',
      vary: 'Origin'
    };
  }
  return {};
}

function isSameOriginPost(req, base) {
  const secFetchSite = req.headers['sec-fetch-site'];
  if (secFetchSite && secFetchSite === 'cross-site') return false;
  const origin = req.headers.origin;
  if (!origin) return true; // Non-browser clients (curl, automated tests)
  try {
    const o = new URL(origin);
    const b = new URL(base);
    if (o.origin === b.origin) return true;
    if (req.headers.host && o.host === req.headers.host) return true;
  } catch {
    return false;
  }
  return false;
}

function securityHeaders(cspNonce, isHttps) {
  const h = {
    'referrer-policy': 'no-referrer',
    'x-content-type-options': 'nosniff',
    'x-frame-options': 'DENY',
    'permissions-policy': 'camera=(), microphone=(), geolocation=(), payment=()',
    'content-security-policy': [
      "default-src 'self'",
      cspNonce ? `script-src 'self' 'nonce-${cspNonce}'` : "script-src 'none'",
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data:",
      "font-src 'self'",
      "connect-src 'self'",
      "form-action 'self'",
      "frame-ancestors 'none'",
      "base-uri 'self'"
    ].join('; ')
  };
  if (isHttps) h['strict-transport-security'] = 'max-age=31536000; includeSubDomains';
  return h;
}

module.exports = {
  esc,
  safeHref,
  safeId,
  nonce,
  timingSafeMatch,
  redactPath,
  log,
  getClientIp,
  createRateLimiter,
  PayloadTooLargeError,
  readBody,
  parseCorsOrigins,
  getCorsHeaders,
  isSameOriginPost,
  securityHeaders
};
