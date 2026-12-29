// Remote MCP Server (Streamable HTTP, stateless JSON-RPC 2.0) — zero AI inside.
// Preserves /mcp/:key URL format and tool names: create_invoice, list_invoices, update_invoice.
const { safeId } = require('./security');
const {
  CORE_FIELDS,
  getSpaceMeta,
  ensureSpaceObj,
  todayInTz,
  nowIso,
  nextInvoiceNumber,
  recordEvent,
  applyFields,
  buildInvoiceView,
  fingerprintInvoice
} = require('./domain');

const SUPPORTED_PROTOCOLS = ['2024-11-05', '2025-03-26', '2025-06-18', '2025-11-25'];
const MAX_INVOICES_PER_SPACE = 250;
const DUPLICATE_WINDOW_MS = 5 * 60 * 1000;

const str = description => ({ type: 'string', description });

const INVOICE_PROPS = {
  client: str('Client or company name.'),
  work: str('Deliverables or line items (supports newlines and bullet points).'),
  amount: { type: 'number', description: 'Total invoice amount in INR (positive finite number).' },
  due_date: str('Payment due date in YYYY-MM-DD format.'),
  upi_id: str('UPI ID that receives the money (e.g. name@bank). Ask the user; never invent it.'),
  phone: str('Optional client WhatsApp phone number with country code (10-digit Indian numbers default to +91).'),
  upcoming: str('Optional reminder shown BEFORE the due date. Do not use overdue wording.'),
  due_today: str('Optional reminder shown ON the due date. Do not use overdue wording.'),
  friendly: str('First overdue reminder shown 1–7 days after the due date.'),
  firm: str('Firm reminder shown 8–14 days after the due date.'),
  final: str('Final reminder shown 15+ days after the due date.'),
  business_name: str('Optional sender business name shown on the client payment portal.'),
  notes: str('Optional internal note visible only on the dashboard.'),
  draft: { type: 'boolean', description: 'If true, saves as draft without enabling client payment yet.' }
};

const makeTool = (name, description, properties, required = []) => ({
  name,
  description,
  inputSchema: { type: 'object', properties, required, additionalProperties: true }
});

const TOOLS = [
  makeTool(
    'create_invoice',
    'Create a live invoice page (or draft) with UPI payment instructions. Supply the overdue reminders (friendly: 1-7d, firm: 8-14d, final: 15+d) and optionally upcoming/due_today reminders. Never invent a UPI ID; ask the user first. Automatically prevents duplicate submissions within 5 minutes unless allow_duplicate is true.',
    {
      ...INVOICE_PROPS,
      idempotency_key: str('Optional unique client key to prevent duplicate invoice creation on retries.'),
      allow_duplicate: { type: 'boolean', description: 'Set true only if intentionally creating an identical invoice again.' }
    },
    CORE_FIELDS.filter(f => f !== 'phone')
  ),
  makeTool(
    'list_invoices',
    'List invoices in this workspace with status, aging stage, active reminder message, views, promised payment dates, unverified client claims, and payment links. Use this to decide whom to follow up with.',
    {
      status: {
        type: 'string',
        enum: ['all', 'open', 'overdue', 'due_today', 'pending', 'promised', 'missed_promise', 'claimed', 'paid', 'draft'],
        description: 'Optional status filter.'
      },
      query: str('Optional case-insensitive filter matching client name, invoice number, or deliverable text.')
    },
    []
  ),
  makeTool(
    'update_invoice',
    'Update fields of an existing invoice, publish a draft (draft: false), or manually mark paid/unpaid once money actually reflects in the bank account. Pass phone: "" to clear a phone number.',
    {
      id: str('Invoice ID returned by create_invoice or list_invoices.'),
      paid: { type: 'boolean', description: 'Set true ONLY after the user confirms money was received. Clears any unverified client claim.' },
      ...INVOICE_PROPS
    },
    ['id']
  )
];

function spaceInvoices(db, key) {
  return Object.values(db.invoices).filter(i => i.space === key);
}

function ownInvoice(db, key, iid) {
  if (typeof iid !== 'string' || !Object.hasOwn(db.invoices, iid)) {
    throw new Error('Invoice not found');
  }
  const inv = db.invoices[iid];
  if (inv.space !== key) throw new Error('Invoice not found');
  return inv;
}

function filterInvoices(views, args = {}) {
  let result = views;
  const st = typeof args.status === 'string' ? args.status : 'all';
  if (st && st !== 'all') {
    if (st === 'open') result = result.filter(v => !v.paid && !v.draft);
    else if (st === 'overdue') result = result.filter(v => v.status_key === 'overdue' || v.status_key === 'missed_promise');
    else result = result.filter(v => v.status_key === st);
  }
  const q = typeof args.query === 'string' ? args.query.trim().toLowerCase() : '';
  if (q) {
    result = result.filter(v =>
      String(v.client).toLowerCase().includes(q) ||
      String(v.number).toLowerCase().includes(q) ||
      String(v.work).toLowerCase().includes(q)
    );
  }
  return result;
}

async function executeTool(store, key, name, args, base) {
  const space = getSpaceMeta(store.db, key);
  const tz = space.timezone;

  if (name === 'list_invoices') {
    const views = spaceInvoices(store.db, key)
      .sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')))
      .map(i => buildInvoiceView(i, base, tz));
    return filterInvoices(views, args);
  }

  if (name === 'create_invoice') {
    return store.mutate(db => {
      const existing = spaceInvoices(db, key);
      if (existing.length >= MAX_INVOICES_PER_SPACE) {
        throw new Error(`Invoice limit reached (${MAX_INVOICES_PER_SPACE} per workspace)`);
      }

      const idemKey = typeof args.idempotency_key === 'string' ? args.idempotency_key.trim().slice(0, 128) : '';
      if (idemKey) {
        const prior = existing.find(i => i.idempotency_key === idemKey);
        if (prior) {
          return { ...buildInvoiceView(prior, base, tz), duplicate_prevented: true };
        }
      }

      // Apply & validate on a fresh candidate object before checking duplicates or storing
      const candidate = {
        id: safeId(9),
        space: key,
        views: 0,
        draft: Boolean(args.draft),
        created_at: nowIso(),
        source: 'mcp'
      };
      if (idemKey) candidate.idempotency_key = idemKey;
      applyFields(candidate, args, { requireAll: true });

      const fp = fingerprintInvoice(candidate);
      if (!args.allow_duplicate) {
        const cutoff = Date.now() - DUPLICATE_WINDOW_MS;
        const dup = existing.find(i =>
          !i.paid &&
          i.fingerprint === fp &&
          i.created_at &&
          Date.parse(i.created_at) >= cutoff
        );
        if (dup) {
          return { ...buildInvoiceView(dup, base, tz), duplicate_prevented: true };
        }
      }

      candidate.number = nextInvoiceNumber(db, key);
      candidate.fingerprint = fp;
      recordEvent(candidate, candidate.draft ? 'Draft invoice created via Claude (MCP)' : 'Invoice created via Claude (MCP)', 'claude', 'create', tz);

      // Persist default business name if workspace doesn't have one yet
      const sp = ensureSpaceObj(db, key);
      if (!candidate.business_name && sp.businessName) candidate.business_name = sp.businessName;

      db.invoices[candidate.id] = candidate;
      return buildInvoiceView(candidate, base, tz);
    });
  }

  if (name === 'update_invoice') {
    if (typeof args.id !== 'string' || !args.id.trim()) {
      throw new Error('id must be a non-empty string');
    }
    return store.mutate(db => {
      const inv = ownInvoice(db, key, args.id.trim());
      const wasDraft = Boolean(inv.draft);
      const { changed } = applyFields(inv, args, { requireAll: true });
      if (changed.length) {
        recordEvent(inv, `Updated via Claude (MCP): ${changed.join(', ')}`, 'claude', 'edit', tz);
      }
      if (wasDraft && inv.draft === false) {
        recordEvent(inv, 'Published from draft via Claude (MCP)', 'claude', 'publish', tz);
      }
      if (typeof args.paid === 'boolean') {
        if (args.paid && !inv.paid) {
          inv.paid = true;
          inv.paid_at = nowIso();
          inv.claimed = false;
          recordEvent(inv, 'Marked paid manually via Claude (MCP)', 'claude', 'paid', tz);
        } else if (!args.paid && inv.paid) {
          inv.paid = false;
          inv.paid_at = '';
          recordEvent(inv, 'Marked unpaid (reopened) via Claude (MCP)', 'claude', 'unpaid', tz);
        }
      }
      inv.fingerprint = fingerprintInvoice(inv);
      return buildInvoiceView(inv, base, tz);
    });
  }

  throw new Error(`Unknown tool: ${name}`);
}

async function touchMcpTelemetry(store, key, method, clientName) {
  try {
    await store.mutate(db => {
      const sp = ensureSpaceObj(db, key);
      sp.mcp = {
        lastCallAt: nowIso(),
        lastMethod: String(method || '').slice(0, 64),
        callCount: (sp.mcp?.callCount || 0) + 1,
        clientName: clientName ? String(clientName).slice(0, 80) : (sp.mcp?.clientName || '')
      };
    });
  } catch {
    // Telemetry failure must never break an MCP response
  }
}

async function handleRpc(store, key, msg, base) {
  if (!msg || typeof msg !== 'object' || Array.isArray(msg) || typeof msg.method !== 'string') {
    return { status: 200, body: { jsonrpc: '2.0', id: msg?.id ?? null, error: { code: -32600, message: 'Invalid Request' } } };
  }

  // Notifications have no id -> 202 Accepted
  if (msg.id === undefined) {
    return { status: 202, body: null };
  }

  const sp = getSpaceMeta(store.db, key);
  const method = msg.method;

  if (method === 'initialize') {
    const requested = msg.params?.protocolVersion;
    const protocolVersion = SUPPORTED_PROTOCOLS.includes(requested) ? requested : '2025-06-18';
    const clientName = msg.params?.clientInfo?.name || '';
    await touchMcpTelemetry(store, key, 'initialize', clientName);
    return {
      status: 200,
      body: {
        jsonrpc: '2.0',
        id: msg.id,
        result: {
          protocolVersion,
          capabilities: { tools: { listChanged: false } },
          serverInfo: { name: 'PayNudge', version: '2.0.0' },
          instructions: [
            `Today is ${todayInTz(sp.timezone)} (${sp.timezone}).`,
            `Dashboard: ${base}/d/${key}`,
            'PayNudge contains zero AI. You write the invoice details and reminder text; PayNudge hosts the payment page, tracks opens/promises/manual confirmations, and selects the reminder stage strictly from the due date:',
            '- upcoming (before due date), due_today (on due date), friendly (1-7 days overdue), firm (8-14 days overdue), final (15+ days overdue).',
            'Never invent a UPI ID; ask the user first. Never mark paid=true unless the user confirms the money arrived in their bank account.'
          ].join(' ')
        }
      }
    };
  }

  if (method === 'ping') {
    return { status: 200, body: { jsonrpc: '2.0', id: msg.id, result: {} } };
  }

  if (method === 'tools/list') {
    await touchMcpTelemetry(store, key, 'tools/list');
    return { status: 200, body: { jsonrpc: '2.0', id: msg.id, result: { tools: TOOLS } } };
  }

  if (method === 'tools/call') {
    const p = msg.params;
    if (
      !p || typeof p !== 'object' || Array.isArray(p) ||
      typeof p.name !== 'string' || !p.name ||
      (p.arguments !== undefined && (!p.arguments || typeof p.arguments !== 'object' || Array.isArray(p.arguments)))
    ) {
      return {
        status: 200,
        body: {
          jsonrpc: '2.0',
          id: msg.id,
          error: { code: -32602, message: 'Invalid params: expected { name: string, arguments?: object }' }
        }
      };
    }

    await touchMcpTelemetry(store, key, `tools/call:${p.name}`);
    try {
      const data = await executeTool(store, key, p.name, p.arguments || {}, base);
      return {
        status: 200,
        body: {
          jsonrpc: '2.0',
          id: msg.id,
          result: { content: [{ type: 'text', text: JSON.stringify(data) }] }
        }
      };
    } catch (err) {
      return {
        status: 200,
        body: {
          jsonrpc: '2.0',
          id: msg.id,
          result: { isError: true, content: [{ type: 'text', text: err.message }] }
        }
      };
    }
  }

  return {
    status: 200,
    body: {
      jsonrpc: '2.0',
      id: msg.id,
      error: { code: -32601, message: `Method not found: ${method}` }
    }
  };
}

module.exports = { TOOLS, SUPPORTED_PROTOCOLS, handleRpc };
