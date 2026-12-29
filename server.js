// PayNudge: invoices written by Claude (over MCP), hosted and tracked here. No AI, no dependencies.
const http = require('http'), fs = require('fs'), crypto = require('crypto');
const { PORT = 3000, DATA_FILE = 'data.json', UPSTASH_REDIS_REST_URL: RU, UPSTASH_REDIS_REST_TOKEN: RT } = process.env;
let db = { spaces: {}, invoices: {} }, queue = Promise.resolve();

const redis = async cmd => {
  const r = await fetch(RU, { method: 'POST', headers: { authorization: `Bearer ${RT}` }, body: JSON.stringify(cmd) });
  if (!r.ok) throw new Error('Storage error ' + r.status);
  return (await r.json()).result;
};
const load = async () => {
  const raw = RU ? await redis(['GET', 'paynudge']) : fs.existsSync(DATA_FILE) && fs.readFileSync(DATA_FILE, 'utf8');
  if (raw) db = JSON.parse(raw);
};
const save = () => (queue = queue.catch(() => {}).then(() =>
  RU ? redis(['SET', 'paynudge', JSON.stringify(db)]) : fs.promises.writeFile(DATA_FILE, JSON.stringify(db))));

const id = n => crypto.randomBytes(n).toString('base64url');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const inr = n => '₹' + Number(n).toLocaleString('en-IN');
const today = () => new Date(Date.now() + 19800000).toISOString().slice(0, 10); // IST
const realDate = v => /^\d{4}-\d\d-\d\d$/.test(v) && !isNaN(Date.parse(v)) && new Date(v).toISOString().slice(0, 10) === v;
const note = (i, text) => { i.log = [...(i.log || []), `${today()}: ${text}`].slice(-20); };
const late = i => Math.round((Date.parse(today()) - Date.parse(i.due_date)) / 864e5);
const stage = i => (late(i) > 14 ? 'final' : late(i) > 3 ? 'firm' : 'friendly');
const status = i => i.paid ? 'Paid' : i.claimed ? 'Client says paid' : i.promise >= today() ? `Promised ${i.promise}` : i.promise ? `Missed promise of ${i.promise}` : late(i) > 0 ? `${late(i)} days overdue` : `Due ${i.due_date}`;

const FIELDS = ['client', 'work', 'amount', 'due_date', 'upi_id', 'phone', 'friendly', 'firm', 'final'];
function apply(inv, a) {
  const next = { ...inv };
  for (const f of FIELDS) {
    if (f === 'phone') {
      if (a.phone === undefined) continue;
      const raw = String(a.phone).trim();
      if (!raw) { next.phone = ''; continue; }
      const n = raw.replace(/\D/g, '');
      if (!n) throw new Error('phone must contain digits');
      next.phone = n.length === 10 ? '91' + n : n;
      continue;
    }
    if (a[f] !== undefined && a[f] !== '') next[f] = f === 'amount' ? Number(a[f]) : String(a[f]).slice(0, 1000);
  }
  const missing = FIELDS.filter(f => f !== 'phone' && !next[f]);
  if (missing.length) throw new Error('Missing: ' + missing.join(', '));
  if (!Number.isFinite(next.amount) || !(next.amount > 0)) throw new Error('amount must be a positive finite number');
  if (!/^[\w.-]+@[\w.-]+$/.test(next.upi_id)) throw new Error('upi_id must look like name@bank');
  if (!realDate(next.due_date)) throw new Error('due_date must be a real date, YYYY-MM-DD');
  return Object.assign(inv, next);
}
const mine = key => Object.values(db.invoices).filter(i => i.space === key);
const own = (key, iid) => { const i = db.invoices[iid]; if (!i || i.space !== key) throw new Error('Invoice not found'); return i; };
const view = (i, base) => ({ id: i.id, ...Object.fromEntries(FIELDS.map(f => [f, i[f]])), status: status(i), views: i.views, activity: i.log || [], client_link: `${base}/i/${i.id}` });

const str = description => ({ type: 'string', description });
const props = {
  client: str('Client name'), work: str('What was delivered, as line items or a short summary'),
  amount: { type: 'number', description: 'Total in INR' }, due_date: str('YYYY-MM-DD'),
  upi_id: str('UPI ID that receives the money. Ask the user; never invent it'), phone: str('Client WhatsApp number with country code'),
  friendly: str('Reminder shown up to 3 days overdue'), firm: str('Reminder shown 4 to 14 days overdue'), final: str('Reminder shown after 14 days overdue')
};
const tool = (name, description, properties, required = []) => ({ name, description, inputSchema: { type: 'object', properties, required } });
const TOOLS = [
  tool('create_invoice', 'Create a live invoice page. Write all three reminders yourself; they appear automatically as the invoice ages.', props, FIELDS.filter(f => f !== 'phone')),
  tool('list_invoices', 'List invoices with status, views, promises and links. Use it to decide whom to chase.', {}),
  tool('update_invoice', 'Change fields of an invoice, or set paid to true once money has arrived.', { id: str('Invoice id'), paid: { type: 'boolean' }, ...props }, ['id'])
];

async function callTool(key, name, a, base) {
  if (name === 'list_invoices') return mine(key).map(i => view(i, base));
  let inv;
  if (name === 'create_invoice') {
    if (mine(key).length >= 200) throw new Error('Invoice limit reached');
    inv = apply({ id: id(9), space: key, views: 0 }, a);
    db.invoices[inv.id] = inv;
    note(inv, 'Invoice created');
  } else if (name === 'update_invoice') {
    inv = apply(own(key, a.id), a);
    if (typeof a.paid === 'boolean') { inv.paid = a.paid; inv.claimed = false; note(inv, a.paid ? 'Marked paid' : 'Marked unpaid'); }
  } else throw new Error('Unknown tool');
  await save();
  return view(inv, base);
}

async function rpc(key, m, base) {
  if (m.method === 'initialize') return { protocolVersion: ['2024-11-05', '2025-03-26', '2025-06-18'].includes(m.params?.protocolVersion) ? m.params.protocolVersion : '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'PayNudge', version: '1.0.0' }, instructions: `Today is ${today()} (IST). Dashboard: ${base}/d/${key}` };
  if (m.method === 'ping') return {};
  if (m.method === 'tools/list') return { tools: TOOLS };
  if (m.method === 'tools/call') {
    const p = m.params;
    if (!p || typeof p !== 'object' || Array.isArray(p) || typeof p.name !== 'string' || !p.name ||
      (p.arguments !== undefined && (!p.arguments || typeof p.arguments !== 'object' || Array.isArray(p.arguments)))) {
      return { __error: { code: -32602, message: 'Invalid params: expected { name, arguments }' } };
    }
    try { return { content: [{ type: 'text', text: JSON.stringify(await callTool(key, p.name, p.arguments || {}, base)) }] }; }
    catch (e) { return { isError: true, content: [{ type: 'text', text: e.message }] }; }
  }
}

const CSS = `:root{--bg:#eef3f1;--card:#fff;--ink:#10312b;--line:#c5d5cf;--go:#0b6e4f;color-scheme:light dark}
@media(prefers-color-scheme:dark){:root{--bg:#0d1f1b;--card:#142c27;--ink:#e6f1ed;--line:#2d4a43;--go:#1f9d75}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.5 system-ui,sans-serif}
main{max-width:620px;margin:auto;padding:24px 16px}section,details{background:var(--card);border:1px solid var(--line);border-radius:6px;padding:16px;margin:12px 0}
h1{font-size:1.6rem;margin:0 0 8px}.sum{font:700 2.8rem/1.1 Georgia,serif;margin:8px 0}a{color:inherit;overflow-wrap:anywhere}
input,textarea{width:100%;padding:8px;margin:2px 0 10px;font:inherit;background:var(--card);color:var(--ink);border:1px solid var(--line);border-radius:4px}
button,.btn{display:inline-block;background:var(--go);color:#fff;border:0;border-radius:4px;padding:10px 16px;font:inherit;text-decoration:none;cursor:pointer;margin:4px 4px 4px 0}
summary{cursor:pointer;font-weight:600}p{white-space:pre-line}`;
const page = (title, body) => `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${esc(title)}</title><style>${CSS}</style><main>${body}</main>`;
const input = (f, v) => `<label>${f.replace('_', ' ')}${['work', 'friendly', 'firm', 'final'].includes(f) ? `<textarea name="${f}" rows="3">${esc(v)}</textarea>` : `<input name="${f}" value="${esc(v)}"${f === 'due_date' ? ' type="date"' : ''}>`}</label>`;

const home = () => page('PayNudge', `<h1>Get your invoices paid</h1><p>Tell Claude what you delivered. PayNudge does the waiting.</p><section><p>1. Claude writes the invoice and three reminders.\n2. Your client gets a live page with UPI payment.\n3. The reminder gets firmer as days pass, and you see opens and promised dates.</p></section><form method="post" action="/new"><button>Create my workspace</button></form>`);

function dashboard(key, base) {
  const rank = i => i.paid ? -1e6 : i.claimed ? 1e6 : late(i);
  const list = mine(key).sort((x, y) => rank(y) - rank(x));
  const total = f => inr(list.filter(f).reduce((s, i) => s + i.amount, 0)), due = total(i => !i.paid);
  return page('PayNudge dashboard', `<h1>Waiting to be paid</h1><div class="sum">${due}</div><p>${total(i => !i.paid && late(i) > 0)} overdue, ${total(i => i.paid)} collected</p>
<details${list.length ? '' : ' open'}><summary>Connect Claude</summary><p>In Claude, open Settings, then Connectors, and add a custom connector with this URL. Keep it private.</p><a>${esc(base)}/mcp/${key}</a><p>Then ask: “Invoice Acme ₹15,000 for a logo, due Friday, UPI me@bank.”</p><p>Bookmark this page. Its address is your login.</p></details>
${list.map(i => {
    const link = `${base}/i/${i.id}`, wa = `https://wa.me/${(i.phone || '').replace(/\D/g, '')}?text=${encodeURIComponent(`${i[stage(i)]}\n${link}`)}`;
    return `<section><b>${esc(i.client)}</b>, ${inr(i.amount)}<br>${status(i)}. Opened ${i.views} times.<br><a href="${esc(link)}?preview">Preview client page</a><br>
${i.paid ? '' : `<a class="btn" href="${esc(wa)}">Send on WhatsApp</a>`}
<form method="post" action="/d/${key}/${i.id}/paid" style="display:inline"><button>${i.paid ? 'Mark unpaid' : 'Mark paid'}</button></form>
${i.claimed ? `<form method="post" action="/d/${key}/${i.id}/reject" style="display:inline"><button>Not received</button></form>` : ''}
<details><summary>History</summary><p>${esc((i.log || []).join('\n'))}</p></details>
<details><summary>Edit</summary><form method="post" action="/d/${key}/${i.id}/edit">${FIELDS.map(f => input(f, i[f])).join('')}<button>Save changes</button></form></details></section>`;
  }).join('') || '<p>No invoices yet. Ask Claude to create one, then refresh.</p>'}`);
}

function invoicePage(i) {
  const upi = `upi://pay?pa=${encodeURIComponent(i.upi_id)}&am=${i.amount}&cu=INR&tn=${encodeURIComponent('Invoice ' + i.id)}`;
  return page('Invoice for ' + i.client, `<h1>Invoice for ${esc(i.client)}</h1><div class="sum">${inr(i.amount)}</div><b>${status(i)}</b>
<section><p>${esc(i.work)}</p></section>
${i.paid ? '<section>Payment received. Thank you.</section>' : i.claimed ? '<section><p>Waiting for confirmation. You marked this invoice as paid; it has not been verified yet.</p></section>' : `<section><p>${esc(i[stage(i)])}</p><a class="btn" href="${esc(upi)}">Pay with UPI app</a><p>Or pay to UPI ID ${esc(i.upi_id)}</p></section>
<section><form method="post" action="/i/${i.id}/promise">I will pay on <input type="date" name="date" min="${today()}" required><button>Share this date</button></form>
<form method="post" action="/i/${i.id}/claim"><button>I have paid</button></form></section>`}`);
}

const readBody = req => new Promise((ok, no) => {
  const chunks = []; let size = 0;
  req.on('data', c => {
    const buf = Buffer.isBuffer(c) ? c : Buffer.from(c);
    size += buf.length;
    if (size > 1e5) { no(new Error('Request too large')); req.destroy(); return; }
    chunks.push(buf);
  });
  req.on('end', () => ok(Buffer.concat(chunks).toString('utf8'))); req.on('error', no);
});

async function handle(req, res) {
  const send = (code, body, type = 'text/html; charset=utf-8') => { res.writeHead(code, { 'content-type': type, 'referrer-policy': 'no-referrer', 'cache-control': 'no-store' }); res.end(body); };
  const go = url => { res.writeHead(303, { location: url }); res.end(); };
  const base = (process.env.BASE_URL || `${req.headers['x-forwarded-proto'] || 'http'}://${req.headers.host}`).replace(/\/+$/, '');
  const [a, b, c, d] = req.url.split('?')[0].split('/').slice(1), post = req.method === 'POST';

  if (!a) return send(200, home());
  if (a === 'new' && post) {
    if (Object.keys(db.spaces).length >= 1000) return send(429, 'Signups are full', 'text/plain');
    const key = id(18); db.spaces[key] = today(); await save(); return go('/d/' + key);
  }
  if (a === 'i' && Object.hasOwn(db.invoices, b)) {
    const i = db.invoices[b];
    if (!post) { if (!req.url.includes('?preview') && !/bot|preview|whatsapp/i.test(req.headers['user-agent'] || '')) { if (!i.views++) note(i, 'Client opened the invoice'); await save(); } return send(200, invoicePage(i)); }
    const f = new URLSearchParams(await readBody(req));
    if (i.paid) return go('/i/' + b);
    if (c === 'claim' && !i.claimed) { i.claimed = true; note(i, 'Client says they paid'); }
    if (c === 'promise' && /^\d{4}-\d\d-\d\d$/.test(f.get('date')) && realDate(f.get('date')) && f.get('date') >= today()) { i.promise = f.get('date'); note(i, 'Client promised ' + i.promise); }
    await save(); return go('/i/' + b);
  }
  if ((a === 'd' || a === 'mcp') && Object.hasOwn(db.spaces, b)) {
    if (a === 'mcp') {
      if (!post) return send(405, '', 'text/plain');
      let m; try { m = JSON.parse(await readBody(req)); } catch { return send(400, 'Bad JSON', 'text/plain'); }
      if (m?.id === undefined) return send(202, '', 'text/plain');
      const result = await rpc(b, m, base);
      return send(200, JSON.stringify({ jsonrpc: '2.0', id: m.id, ...(result?.__error ? { error: result.__error } : result ? { result } : { error: { code: -32601, message: 'Method not found' } }) }), 'application/json');
    }
    if (!post) return send(200, dashboard(b, base));
    try {
      const i = own(b, c), f = Object.fromEntries(new URLSearchParams(await readBody(req)));
      if (d === 'paid') { i.paid = !i.paid; i.claimed = false; note(i, i.paid ? 'Marked paid' : 'Marked unpaid'); }
      if (d === 'reject') { i.claimed = false; note(i, 'Payment not received'); }
      if (d === 'edit') apply(i, f);
      await save(); return go('/d/' + b);
    } catch (e) { return send(400, page('Not saved', `<h1>Not saved</h1><p>${esc(e.message)}. Go back and try again.</p>`)); }
  }
  send(404, page('Not found', '<h1>Page not found</h1>'));
}

load().then(() => http.createServer((q, s) => handle(q, s).catch(e => { console.error(e); if (!s.headersSent) s.writeHead(500); s.end('Something went wrong'); }))
  .listen(PORT, () => console.log('PayNudge on ' + PORT)));
