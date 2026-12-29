// PayNudge HTTP Server — zero npm dependencies, zero AI inside.
// "Claude creates the invoice. PayNudge makes sure you get paid."
const http = require('http');
const { createStore } = require('./lib/store');
const {
  DEFAULT_TZ,
  validTimezone,
  getSpaceMeta,
  ensureSpaceObj,
  todayInTz,
  addDays,
  nowIso,
  realDate,
  nextInvoiceNumber,
  recordEvent,
  applyFields,
  fingerprintInvoice,
  buildSampleInvoices
} = require('./lib/domain');
const {
  safeId,
  nonce,
  timingSafeMatch,
  log,
  getClientIp,
  createRateLimiter,
  PayloadTooLargeError,
  readBody,
  parseCorsOrigins,
  getCorsHeaders,
  isSameOriginPost,
  securityHeaders
} = require('./lib/security');
const { handleRpc } = require('./lib/mcp');
const {
  landingPage,
  dashboardPage,
  invoiceDetailPage,
  clientInvoicePage,
  errorPage
} = require('./lib/ui');

const PORT = Number(process.env.PORT || 3000);
const TRUST_PROXY = process.env.TRUST_PROXY === 'true' || process.env.RENDER === 'true';
const CORS_ORIGINS = parseCorsOrigins(process.env.CORS_ORIGINS || '');
const MAX_SPACES = Number(process.env.MAX_SPACES || 1000);
const MAX_INVOICES_PER_SPACE = 250;
const RATE_LIMIT_DISABLED = process.env.DISABLE_RATE_LIMIT === 'true';
const BOT_UA_RE = /bot|crawler|spider|preview|whatsapp|slackbot|facebookexternalhit|twitterbot|linkedinbot|discordbot|telegrambot/i;

const store = createStore(process.env);
const limiter = createRateLimiter();

function getBaseUrl(req) {
  if (process.env.BASE_URL && process.env.BASE_URL.trim()) {
    return process.env.BASE_URL.trim().replace(/\/+$/, '');
  }
  const proto = TRUST_PROXY && req.headers['x-forwarded-proto']
    ? String(req.headers['x-forwarded-proto']).split(',')[0].trim()
    : 'http';
  const host = req.headers.host || `localhost:${PORT}`;
  return `${proto}://${host}`.replace(/\/+$/, '');
}

function isHttpsRequest(req, base) {
  if (base.startsWith('https://')) return true;
  const proto = req.headers['x-forwarded-proto'];
  return typeof proto === 'string' && proto.split(',')[0].trim() === 'https';
}

function checkRate(ip, bucket, limit, windowMs) {
  if (RATE_LIMIT_DISABLED) return { allowed: true, retryAfter: 1 };
  return limiter.check(`${bucket}:${ip}`, limit, windowMs);
}

function ownInvoice(db, key, iid) {
  if (!iid || !Object.hasOwn(db.invoices, iid)) {
    const err = new Error('Invoice not found');
    err.status = 404;
    throw err;
  }
  const inv = db.invoices[iid];
  if (inv.space !== key) {
    const err = new Error('Invoice not found');
    err.status = 404;
    throw err;
  }
  return inv;
}

function safeReturnPath(req, key, fallback) {
  const ref = req.headers.referer;
  if (!ref) return fallback;
  try {
    const u = new URL(ref);
    if (u.pathname === `/d/${key}` || u.pathname.startsWith(`/d/${key}/invoices/`)) {
      return u.pathname;
    }
  } catch {}
  return fallback;
}

function parseForm(raw) {
  const params = new URLSearchParams(raw);
  return Object.fromEntries(params.entries());
}

async function handle(req, res) {
  const reqUrl = new URL(req.url || '/', 'http://localhost');
  const parts = reqUrl.pathname.split('/').slice(1).filter(Boolean);
  const [a, b, c, d] = parts;
  const method = req.method || 'GET';
  const isPost = method === 'POST';
  const isGet = method === 'GET';
  const isHead = method === 'HEAD';
  const base = getBaseUrl(req);
  const isHttps = isHttpsRequest(req, base);
  const ip = getClientIp(req, TRUST_PROXY);
  const cspNonce = nonce();

  const send = (code, body, type = 'text/html; charset=utf-8', extraHeaders = {}) => {
    const headers = {
      'content-type': type,
      'cache-control': 'no-store',
      ...securityHeaders(type.startsWith('text/html') ? cspNonce : '', isHttps),
      ...extraHeaders
    };
    res.writeHead(code, headers);
    res.end(isHead ? undefined : body);
  };
  const sendJson = (code, obj, extraHeaders = {}) =>
    send(code, JSON.stringify(obj), 'application/json; charset=utf-8', extraHeaders);
  const sendHtmlError = (code, title, message, backHref = '/', backLabel = 'Go home') =>
    send(code, errorPage({ status: code, title, message, backHref, backLabel, cspNonce }));
  const go = url => {
    res.writeHead(303, {
      location: url,
      'cache-control': 'no-store',
      ...securityHeaders('', isHttps)
    });
    res.end();
  };

  // Health check endpoint (Render health check)
  if ((a === 'healthz' || a === 'health') && !b && (isGet || isHead)) {
    try {
      const ok = await store.ping();
      const st = store.status;
      return sendJson(ok ? 200 : 503, {
        ok,
        service: 'paynudge',
        storage: st.mode,
        uptime_s: Math.round(process.uptime()),
        spaces: st.spaces,
        invoices: st.invoices
      });
    } catch (err) {
      log('error', 'healthcheck_failed', { error: err.message });
      return sendJson(503, { ok: false, error: 'Storage unavailable' });
    }
  }

  // Landing page
  if (!a && (isGet || isHead)) {
    return send(200, landingPage({ cspNonce }));
  }

  // Create workspace
  if (a === 'new' && !b && isPost) {
    if (!isSameOriginPost(req, base)) {
      return sendHtmlError(403, 'Forbidden', 'Cross-site request blocked.');
    }
    const rl = checkRate(ip, 'signup', 10, 15 * 60 * 1000);
    if (!rl.allowed) {
      return sendHtmlError(429, 'Too many requests', 'Please wait a few minutes before creating another workspace.');
    }
    if (Object.keys(store.db.spaces).length >= MAX_SPACES) {
      return sendHtmlError(429, 'Workspace limit reached', 'New workspace creation is temporarily full.');
    }
    const key = await store.mutate(db => {
      const k = safeId(18);
      db.spaces[k] = {
        createdAt: todayInTz(DEFAULT_TZ),
        timezone: DEFAULT_TZ,
        businessName: '',
        defaultUpi: '',
        seq: 0,
        mcp: null
      };
      return k;
    });
    log('info', 'workspace_created', { ip });
    return go(`/d/${key}`);
  }

  // Client-facing invoice portal (/i/:id)
  if (a === 'i' && b && Object.hasOwn(store.db.invoices, b)) {
    const inv = store.db.invoices[b];
    const space = getSpaceMeta(store.db, inv.space);
    const tz = space.timezone;

    if (isGet || isHead) {
      const rl = checkRate(ip, 'portal_view', 120, 60 * 1000);
      if (!rl.allowed) {
        return send(429, errorPage({ status: 429, title: 'Too many requests', message: 'Please wait a moment and reload this invoice.', cspNonce }), 'text/html; charset=utf-8', { 'retry-after': String(rl.retryAfter) });
      }
      const isPreview = reqUrl.searchParams.has('preview');
      const isBot = BOT_UA_RE.test(req.headers['user-agent'] || '');
      if (isGet && !isPreview && !isBot && !inv.draft) {
        try {
          await store.mutate(db => {
            const target = db.invoices[b];
            if (!target) return;
            const first = !(target.views > 0);
            target.views = (target.views || 0) + 1;
            if (first) recordEvent(target, 'Client opened the invoice portal', 'client', 'view', tz);
          });
        } catch (err) {
          log('error', 'view_increment_failed', { error: err.message });
        }
      }
      const current = store.db.invoices[b] || inv;
      return send(200, clientInvoicePage({
        inv: current,
        space,
        cspNonce,
        notice: reqUrl.searchParams.get('notice') || ''
      }));
    }

    if (isPost && (c === 'claim' || c === 'promise') && !d) {
      if (!isSameOriginPost(req, base)) {
        return sendHtmlError(403, 'Forbidden', 'Cross-site request blocked.', `/i/${b}`, 'Back to invoice');
      }
      const rl = checkRate(ip, `portal_post:${b}`, 10, 10 * 60 * 1000);
      if (!rl.allowed) {
        return send(429, errorPage({ status: 429, title: 'Too many requests', message: 'Please wait a few minutes before submitting again.', backHref: `/i/${b}`, backLabel: 'Back to invoice', cspNonce }), 'text/html; charset=utf-8', { 'retry-after': String(rl.retryAfter) });
      }
      const form = parseForm(await readBody(req));
      if (inv.draft) return go(`/i/${b}`);
      if (inv.paid) return go(`/i/${b}`);

      if (c === 'claim') {
        if (inv.claimed) return go(`/i/${b}?notice=already_claimed`);
        const rawUtr = String(form.utr || '').replace(/[^\w\-/. ]/g, '').trim().slice(0, 64);
        await store.mutate(db => {
          const t = db.invoices[b];
          if (!t || t.paid || t.claimed || t.draft) return;
          t.claimed = true;
          t.claimed_at = nowIso();
          if (rawUtr) t.utr = rawUtr;
          recordEvent(
            t,
            rawUtr
              ? `Client reported paid (UTR: ${rawUtr} — unverified)`
              : 'Client reported paid (unverified)',
            'client',
            'claim',
            tz
          );
        });
        return go(`/i/${b}?notice=claimed`);
      }

      if (c === 'promise') {
        if (inv.claimed) return go(`/i/${b}?notice=already_claimed`);
        const dateStr = String(form.date || '').trim();
        const today = todayInTz(tz);
        const maxDate = addDays(today, 365);
        if (!realDate(dateStr) || dateStr < today || dateStr > maxDate) {
          return go(`/i/${b}?notice=invalid_date`);
        }
        if (inv.promise !== dateStr) {
          await store.mutate(db => {
            const t = db.invoices[b];
            if (!t || t.paid || t.claimed || t.draft) return;
            t.promise = dateStr;
            recordEvent(t, `Client promised to pay on ${dateStr}`, 'client', 'promise', tz);
          });
        }
        return go(`/i/${b}?notice=promised`);
      }
    }

    return sendHtmlError(405, 'Method not allowed', 'This action is not supported on the invoice portal.', `/i/${b}`, 'Back to invoice');
  }

  // Authenticated workspace routes (/mcp/:key and /d/:key)
  if ((a === 'mcp' || a === 'd') && b) {
    const key = timingSafeMatch(b, store.db.spaces);
    if (!key) {
      if (a === 'mcp') return sendJson(404, { error: 'Workspace not found' });
      return sendHtmlError(404, 'Workspace not found', 'Check the bookmarked workspace URL and try again.');
    }

    // Remote MCP endpoint (/mcp/:key)
    if (a === 'mcp' && !c) {
      const corsHeaders = getCorsHeaders(req, CORS_ORIGINS);
      if (method === 'OPTIONS') {
        res.writeHead(204, {
          ...corsHeaders,
          allow: 'POST, OPTIONS',
          'referrer-policy': 'no-referrer'
        });
        return res.end();
      }
      if (!isPost) {
        return send(405, 'Method Not Allowed', 'text/plain; charset=utf-8', {
          ...corsHeaders,
          allow: 'POST, OPTIONS'
        });
      }
      const rl = checkRate(ip, `mcp:${key.slice(0, 6)}`, 120, 60 * 1000);
      if (!rl.allowed) {
        return sendJson(429, { jsonrpc: '2.0', id: null, error: { code: -32000, message: 'Rate limit exceeded' } }, { ...corsHeaders, 'retry-after': String(rl.retryAfter) });
      }
      const raw = await readBody(req);
      let msg;
      try {
        msg = JSON.parse(raw);
      } catch {
        return sendJson(400, { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error: invalid JSON' } }, corsHeaders);
      }
      const out = await handleRpc(store, key, msg, base);
      if (out.status === 202) {
        res.writeHead(202, { ...corsHeaders, 'referrer-policy': 'no-referrer', 'cache-control': 'no-store' });
        return res.end();
      }
      return sendJson(out.status, out.body, corsHeaders);
    }

    // Dashboard routes (/d/:key*)
    if (a === 'd') {
      const space = getSpaceMeta(store.db, key);
      const tz = space.timezone;

      if (isGet || isHead) {
        // Export workspace JSON (without leaking secret key)
        if (c === 'export' && !d) {
          const invoices = Object.values(store.db.invoices)
            .filter(i => i.space === key)
            .map(({ space: _s, ...rest }) => rest);
          const payload = {
            exported_at: nowIso(),
            workspace: {
              businessName: space.businessName,
              defaultUpi: space.defaultUpi,
              timezone: space.timezone
            },
            invoices
          };
          return send(200, JSON.stringify(payload, null, 2), 'application/json; charset=utf-8', {
            'content-disposition': `attachment; filename="paynudge-export-${todayInTz(tz)}.json"`
          });
        }

        // Invoice detail page (/d/:key/invoices/:id)
        if (c === 'invoices' && d) {
          try {
            const inv = ownInvoice(store.db, key, d);
            return send(200, invoiceDetailPage({
              db: store.db,
              key,
              inv,
              base,
              cspNonce,
              notice: reqUrl.searchParams.get('notice') || '',
              error: reqUrl.searchParams.get('error') || ''
            }));
          } catch {
            return sendHtmlError(404, 'Invoice not found', 'This invoice may have been deleted or belongs to another workspace.', `/d/${key}`, 'Back to dashboard');
          }
        }

        // Main dashboard (/d/:key)
        if (!c) {
          return send(200, dashboardPage({
            db: store.db,
            key,
            base,
            cspNonce,
            notice: reqUrl.searchParams.get('notice') || '',
            error: reqUrl.searchParams.get('error') || ''
          }));
        }

        return sendHtmlError(404, 'Page not found', 'That dashboard route does not exist.', `/d/${key}`, 'Back to dashboard');
      }

      if (isPost) {
        if (!isSameOriginPost(req, base)) {
          return sendHtmlError(403, 'Forbidden', 'Cross-site request blocked.', `/d/${key}`, 'Back to dashboard');
        }
        const rl = checkRate(ip, 'dashboard_post', 60, 60 * 1000);
        if (!rl.allowed) {
          return go(`/d/${key}?notice=rate_limited`);
        }

        const form = parseForm(await readBody(req));

        try {
          // Manual invoice creation (/d/:key/create)
          if (c === 'create' && !d) {
            const created = await store.mutate(db => {
              const count = Object.values(db.invoices).filter(i => i.space === key).length;
              if (count >= MAX_INVOICES_PER_SPACE) {
                const e = new Error(`Invoice limit reached (${MAX_INVOICES_PER_SPACE})`);
                e.status = 400;
                throw e;
              }
              const sp = ensureSpaceObj(db, key);
              const inv = {
                id: safeId(9),
                space: key,
                number: nextInvoiceNumber(db, key),
                views: 0,
                draft: form.draft === '1',
                created_at: nowIso(),
                source: 'manual'
              };
              applyFields(inv, {
                ...form,
                draft: form.draft === '1',
                business_name: form.business_name !== undefined ? form.business_name : sp.businessName
              }, { requireAll: true });
              inv.fingerprint = fingerprintInvoice(inv);
              recordEvent(inv, inv.draft ? 'Draft invoice created manually' : 'Invoice created manually', 'owner', 'create', tz);
              db.invoices[inv.id] = inv;
              return inv;
            });
            return go(`/d/${key}/invoices/${created.id}?notice=created`);
          }

          // Load fictional sample data (/d/:key/sample)
          if (c === 'sample' && !d) {
            await store.mutate(db => {
              const sp = ensureSpaceObj(db, key);
              const existingCount = Object.values(db.invoices).filter(i => i.space === key).length;
              const samples = buildSampleInvoices(sp.timezone);
              if (existingCount + samples.length > MAX_INVOICES_PER_SPACE) {
                const e = new Error('Not enough room in workspace for sample invoices.');
                e.status = 400;
                throw e;
              }
              for (const s of samples) {
                const inv = {
                  ...s,
                  id: safeId(9),
                  space: key,
                  number: nextInvoiceNumber(db, key),
                  created_at: nowIso(),
                  events: (s.log || []).map(line => {
                    const m = /^(\d{4}-\d\d-\d\d):\s*(.*)$/.exec(line);
                    return {
                      at: m ? m[1] + 'T10:00:00Z' : nowIso(),
                      date: m ? m[1] : todayInTz(sp.timezone),
                      actor: /Client/.test(line) ? 'client' : /confirmed/.test(line) ? 'owner' : 'system',
                      type: 'sample',
                      text: m ? m[2] : line
                    };
                  })
                };
                inv.fingerprint = fingerprintInvoice(inv);
                db.invoices[inv.id] = inv;
              }
            });
            return go(`/d/${key}?notice=samples_loaded`);
          }

          // Workspace settings (/d/:key/settings)
          if (c === 'settings' && !d) {
            const upi = String(form.default_upi || '').trim().slice(0, 120);
            if (upi && !/^[\w.-]+@[a-zA-Z0-9.-]+$/.test(upi)) {
              return go(`/d/${key}?error=${encodeURIComponent('Default UPI ID must look like name@bank')}#settings`);
            }
            const nextTz = validTimezone(form.timezone) ? form.timezone : tz;
            const businessName = String(form.business_name || '').trim().slice(0, 120);
            await store.mutate(db => {
              const sp = ensureSpaceObj(db, key);
              sp.businessName = businessName;
              sp.defaultUpi = upi;
              sp.timezone = nextTz;
            });
            return go(`/d/${key}?notice=settings_saved#settings`);
          }

          // Invoice actions (/d/:key/:id/:action)
          const returnTo = safeReturnPath(req, key, `/d/${key}/invoices/${c}`);

          if (d === 'paid') {
            let notice = 'paid';
            await store.mutate(db => {
              const inv = ownInvoice(db, key, c);
              if (inv.paid) {
                inv.paid = false;
                inv.paid_at = '';
                recordEvent(inv, 'Marked unpaid (reopened)', 'owner', 'unpaid', tz);
                notice = 'unpaid';
              } else {
                const wasClaimed = Boolean(inv.claimed);
                inv.paid = true;
                inv.paid_at = nowIso();
                inv.claimed = false;
                inv.draft = false;
                recordEvent(
                  inv,
                  wasClaimed
                    ? 'Payment manually confirmed by workspace owner'
                    : 'Marked paid manually by workspace owner',
                  'owner',
                  'paid',
                  tz
                );
                notice = 'paid';
              }
            });
            return go(`${returnTo}?notice=${notice}`);
          }

          if (d === 'reject') {
            await store.mutate(db => {
              const inv = ownInvoice(db, key, c);
              const utr = inv.utr;
              inv.claimed = false;
              inv.utr = '';
              recordEvent(
                inv,
                utr ? `Client payment claim rejected (UTR ${utr} not received)` : 'Client payment claim marked not received',
                'owner',
                'reject',
                tz
              );
            });
            return go(`${returnTo}?notice=rejected`);
          }

          if (d === 'publish') {
            await store.mutate(db => {
              const inv = ownInvoice(db, key, c);
              inv.draft = false;
              recordEvent(inv, 'Invoice published (client payment portal enabled)', 'owner', 'publish', tz);
            });
            return go(`/d/${key}/invoices/${c}?notice=published`);
          }

          if (d === 'edit') {
            await store.mutate(db => {
              const inv = ownInvoice(db, key, c);
              const editInput = { ...form };
              // Only toggle draft when checkbox is rendered on full edit forms
              if ('client' in form || 'due_date' in form || 'work' in form) {
                editInput.draft = form.draft === '1';
              }
              const { changed } = applyFields(inv, editInput, { requireAll: true });
              inv.fingerprint = fingerprintInvoice(inv);
              if (changed.length) {
                recordEvent(inv, `Edited by owner: ${changed.join(', ')}`, 'owner', 'edit', tz);
              }
            });
            return go(`${returnTo}?notice=saved`);
          }

          if (d === 'delete') {
            await store.mutate(db => {
              const inv = ownInvoice(db, key, c);
              delete db.invoices[inv.id];
            });
            log('info', 'invoice_deleted', { ip });
            return go(`/d/${key}?notice=deleted`);
          }

          return sendHtmlError(404, 'Action not found', 'Unknown dashboard action.', `/d/${key}`, 'Back to dashboard');
        } catch (err) {
          const code = err.status || 400;
          if (code === 404) {
            return sendHtmlError(404, 'Invoice not found', err.message, `/d/${key}`, 'Back to dashboard');
          }
          if (d === 'edit' && c && Object.hasOwn(store.db.invoices, c) && store.db.invoices[c].space === key) {
            return send(code, invoiceDetailPage({
              db: store.db,
              key,
              inv: store.db.invoices[c],
              base,
              cspNonce,
              error: err.message
            }));
          }
          return send(code, dashboardPage({
            db: store.db,
            key,
            base,
            cspNonce,
            error: err.message
          }));
        }
      }
    }
  }

  return sendHtmlError(404, 'Page not found', 'The page you requested does not exist.');
}

const server = http.createServer((req, res) => {
  handle(req, res).catch(err => {
    log('error', 'unhandled_request_error', { path: req.url, method: req.method, error: err.message });
    if (res.headersSent) {
      res.end();
      return;
    }
    if (err instanceof PayloadTooLargeError || err.status === 413) {
      res.writeHead(413, { 'content-type': 'text/plain; charset=utf-8', connection: 'close' });
      res.end('Request body too large');
      return;
    }
    res.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('Internal server error');
  });
});

let shuttingDown = false;
async function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  log('info', 'shutdown_started', { signal });
  server.close(async () => {
    await store.flush();
    log('info', 'shutdown_complete', { signal });
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 5000).unref();
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

store.load()
  .then(() => {
    server.listen(PORT, () => {
      log('info', 'server_listening', { port: PORT, storage: store.mode });
      console.log(`PayNudge listening on ${PORT} (${store.mode})`);
    });
  })
  .catch(err => {
    log('error', 'startup_failed', { error: err.message });
    process.exit(1);
  });
