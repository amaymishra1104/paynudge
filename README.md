<div align="center">

# PayNudge

### *Claude creates the invoice. PayNudge makes sure you get paid.*

A **zero-AI**, **zero-dependency** accounts receivable and invoice follow-up platform built for freelancers, consultants, and small agencies — powered by your own Claude account over remote MCP.

[**Open Live App →**](https://paynudge-yk7k.onrender.com) &nbsp;·&nbsp; [**Connect Claude (MCP)**](#reviewer-quickstart-30-seconds) &nbsp;·&nbsp; [**Architecture**](#architecture-the-zero-ai-boundary) &nbsp;·&nbsp; [**5-Min Demo Script**](#5-minute-demo-script)

`Live: https://paynudge-yk7k.onrender.com` &nbsp; `Runtime: Node.js >= 18` &nbsp; `Dependencies: 0` &nbsp; `AI Inside: None`

</div>

---

## Why PayNudge exists

Getting paid late is the quiet tax on independent work. You finish the deliverable, send a static PDF, wait in awkward silence, and dread typing the third *"just checking in"* message.

Chatbots don't fix this — **a chat forgets the moment you close the tab.**

PayNudge flips the architecture:

- **Claude** (in *your* account, under *your* subscription) does what LLMs are great at: understanding messy instructions, structuring line items, and writing the right tone for every stage.
- **PayNudge** (zero AI inside) does what real financial software must do: **persist data, enforce dates strictly, host a trustworthy UPI payment portal, track opens and promises, and never lie about whether money arrived.**

No model bills. No API keys. No hallucinated *"payment verified!"* badges.

---

## Live link

| Resource | URL |
| --- | --- |
| **Live App** | https://paynudge-yk7k.onrender.com |
| **Health Check** | https://paynudge-yk7k.onrender.com/healthz |
| **Source Repo** | https://github.com/amaymishra1104/paynudge |
| **MCP Endpoint format** | `https://paynudge-yk7k.onrender.com/mcp/<workspace-key>` |

> **Deployment note:** `main` contains v2 (modular backend, 5-stage reminder engine, security hardening, and redesigned fintech UI). On Render, make sure `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, and `BASE_URL` are set in the **Environment** tab so v2 boots with persistent Redis storage (v2 intentionally refuses to start on ephemeral disk in production).

---

## Architecture: the zero-AI boundary

```mermaid
flowchart LR
    U["Freelancer / Agency"] --> C["Claude (User's Account)"]
    C -- "MCP JSON-RPC 2.0\n(/mcp/:key)" --> P["PayNudge Server\nZero AI · Zero npm deps"]
    P <--> R[("Upstash Redis\n(or atomic local JSON)")]
    U -- "Private Capability URL\n(/d/:key)" --> P
    P -- "Trustworthy UPI Portal\n(/i/:id)" --> CL["Client (Mobile / Desktop)"]
    CL -- "Promise Date /\nClaim + UTR (unverified)" --> P
```

| Layer | Responsibility | Contains AI? |
| --- | --- | --- |
| **Claude** (external) | Natural-language parsing, deliverable drafting, reminder copywriting, chase prioritization | Yes (user's own) |
| **PayNudge MCP** (`lib/mcp.js`) | Protocol negotiation, schema validation, idempotency, workspace isolation, real call telemetry | **No** |
| **Domain Engine** (`lib/domain.js`) | Timezone-aware 5-stage escalation, contradiction guard, state machine, KPI/aging math | **No** |
| **Persistence** (`lib/store.js`) | Upstash Redis REST / atomic JSON writes, serialized mutex with rollback on failure | **No** |
| **Client Portal** (`lib/ui.js`) | UPI deep link, copyable ID/amount, print/PDF invoice, promise picker, UTR self-reporting | **No** |

---

## Reviewer quickstart (30 seconds)

### Path A — Explore immediately (no setup)
1. Open **[paynudge-yk7k.onrender.com](https://paynudge-yk7k.onrender.com)** and click **Create free workspace**.
2. Click **Load sample data** — instantly populates **7 clearly marked fictional clients** covering every lifecycle state:
   - `Draft` · `Upcoming` · `Due today` · `Payment promised` · `Client says paid (unverified + UTR)` · `18 days overdue` · `Paid (confirmed manually)`
3. Test the dashboard KPIs, SVG aging bar chart, collection ring, search (`/`), status filters, sorting, dark mode toggle, Invoice Detail 5-stage timeline, and client payment portal (including mobile view & print/PDF).

### Path B — Connect Claude over remote MCP
1. On your workspace dashboard, click **Connect Claude** and copy the private MCP URL:
   ```text
   https://paynudge-yk7k.onrender.com/mcp/<your-workspace-key>
   ```
2. In Claude, open **Settings → Connectors → Add custom connector** and paste the URL.
3. Try these prompts in a new Claude chat:
   - *"Create an invoice for Acme Technologies worth ₹15,000, due on January 15, for a brand audit. My UPI ID is studio@okaxis."*
   - *"List all overdue or promised invoices and tell me whom I should follow up with today."*
   - *"Mark the Acme Technologies invoice as paid — the transfer just arrived in my bank account."*
4. Refresh the dashboard — you'll see the persisted invoice, sequential invoice number (`PN-0001`), live client link, and **observed MCP telemetry** (method, client name, timestamp — never a fake "Connected" badge).

> Keep your workspace URL and MCP URL private — the 144-bit random token in the URL is your workspace login.

---

## The 5-stage date-accurate reminder engine

A classic invoicing bug is showing *"you're overdue!"* copy before the due date. PayNudge enforces strict alignment between the calendar (in your workspace's IANA timezone, defaulting to `Asia/Kolkata`) and the message your client actually sees:

| Stage | Trigger | Client sees | Contradiction guard |
| --- | --- | --- | --- |
| **Upcoming** | Before due date | Custom `upcoming` or neutral date-accurate heads-up | Blocks overdue wording & flags warning on dashboard |
| **Due today** | On due date | Custom `due_today` or neutral due-today note | Blocks overdue wording & flags warning on dashboard |
| **First overdue** | 1–7 days overdue | `friendly` reminder | Flags warning if text claims invoice isn't due yet |
| **Firm** | 8–14 days overdue | `firm` reminder | Flags warning if text claims invoice isn't due yet |
| **Final** | 15+ days overdue | `final` reminder | Flags warning if text claims invoice isn't due yet |

When a client shares a **future payment promise date**, PayNudge replaces the escalation message with a calm confirmation acknowledging their commitment until that date passes.

---

## Exposed MCP tools

Endpoint: `POST /mcp/:key` (Streamable HTTP, stateless JSON-RPC 2.0)

| Tool | What it does |
| --- | --- |
| `create_invoice` | Creates a live invoice or draft with reminder text, sequential number (`PN-0001`), `idempotency_key` support, and 5-minute duplicate fingerprint protection. |
| `list_invoices` | Returns workspace invoices with status, aging stage, active reminder, views, promises, unverified claims, and client links. Supports `status` and `query` filters. |
| `update_invoice` | Updates fields, publishes drafts (`draft: false`), clears `phone` with `""`, or manually marks `paid: true/false` after the user confirms money arrived. |

Protocol support: `initialize` (`2024-11-05`, `2025-03-26`, `2025-06-18`, `2025-11-25`), `ping`, `notifications/*` (`202`), `tools/list`, `tools/call` (strict `-32602` validation on malformed params), `OPTIONS` preflight, and `405` on `GET` with `Allow: POST, OPTIONS`.

---

## Security & engineering craftsmanship

- **Zero npm dependencies** — built strictly on Node.js `>= 18` built-ins (`http`, `fs`, `crypto`, native `fetch`). Fast builds (~2s on Render), minimal supply-chain surface.
- **Hardened HTTP headers** — per-request CSP nonces (`script-src 'self' 'nonce-...'`), `Referrer-Policy: no-referrer`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Permissions-Policy`, and `HSTS` on HTTPS.
- **Real crypto auth & isolation** — 144-bit CSPRNG workspace keys matched with `crypto.timingSafeEqual`; secret keys are never exposed in client portals, JSON exports, or redacted server logs.
- **CSRF, CORS & rate limiting** — same-origin `Origin`/`Sec-Fetch-Site` checks on mutations (`403`), explicit `CORS_ORIGINS` allowlist on `/mcp/:key`, sliding-window rate limits (`429`) on signup, public claims/promises, MCP, and dashboard writes.
- **Safe streaming & persistence** — UTF-8-safe `Buffer.concat` body reader (`413` on >100KB with clean socket close), transactional `store.mutate()` snapshot rollback if Redis/disk writes fail, atomic temp-file-rename local writes, and strict production startup guard requiring Redis.
- **Accessible fintech UI** — deep forest green (`#0D5C46`), warm off-white parchment (`#F6F5F1`), charcoal typography, `tabular-nums`, inline SVG icons & charts (no external CDNs), keyboard shortcuts (`/` search, `Esc` close), confirmation dialogs for destructive actions, light/dark mode, and `@media print` receipt layout.

---

## What we deliberately left out (honest limitations)

| Limitation | Honest explanation |
| --- | --- |
| **Automated payment verification** | UPI deep links (`upi://pay?...`) cannot confirm bank settlement. When a client clicks *"I have paid"*, PayNudge marks it **"Client says paid (unverified)"**, records an optional UTR reference, hides pay buttons, and waits for manual owner confirmation. |
| **Auto-sending reminders** | No WhatsApp or email APIs. PayNudge stages the right message for the invoice's age and builds pre-filled WhatsApp/copy links so a human always hits send. |
| **Multi-instance horizontal scale** | All workspaces share one JSON key (`paynudge`) in Redis with in-process write serialization. Great for single-instance deployment; scaling out needs per-workspace keys or Postgres. |
| **Email/password accounts & RBAC** | Access uses capability URLs (144-bit secret path token) — no login screen, password reset, or team roles. |
| **Distributed rate limiting** | Sliding-window buckets live in memory and reset on process restart. |
| **Billing / subscriptions** | Not built. Any pricing figure below is an illustrative assumption. |

---

## Project structure

```text
paynudge/
├── server.js          # HTTP server, routing, CSP/CSRF/rate limits, /healthz, graceful shutdown
├── lib/
│   ├── store.js       # Upstash Redis REST + atomic local JSON, mutex & rollback, prod guard
│   ├── domain.js      # Timezone dates, 5-stage reminder engine, validation, metrics, sample data
│   ├── mcp.js         # Remote MCP server (JSON-RPC 2.0), deduping, telemetry
│   ├── security.js    # Escaping, safeHref, timing-safe auth, rate limiter, UTF-8 body reader, logs
│   └── ui.js          # Fintech design system, SSR views, SVG charts, nonced vanilla JS
├── test.js            # Unit + integration + MCP + security + restart persistence tests
├── package.json       # Zero dependencies, engines >= 18
└── README.md
```

### Run locally & test

```bash
npm start   # http://localhost:3000 (atomic local data.json)
npm test    # unit + integration + MCP + security + restart persistence suite
```

---

## Environment variables (Render)

| Variable | Required | Purpose |
| --- | --- | --- |
| `UPSTASH_REDIS_REST_URL` | **Yes (prod)** | Upstash Redis REST URL (no quotes, no trailing slash issues) |
| `UPSTASH_REDIS_REST_TOKEN` | **Yes (prod)** | Upstash Redis REST bearer token (never commit) |
| `BASE_URL` | Recommended | Public HTTPS origin without trailing slash (`https://paynudge-yk7k.onrender.com`) |
| `PORT` | Auto | Listen port (default `3000`; set by Render) |
| `NODE_ENV` | Optional | Set `production` to enforce Redis guard |
| `TRUST_PROXY` | Optional | Reads client IP & HTTPS proto from proxy headers (auto on Render) |
| `CORS_ORIGINS` | Optional | Comma-separated allowlist for cross-origin `/mcp/:key` requests |
| `ALLOW_LOCAL_FILE` | Optional | Set `true` only to bypass Redis guard for local/ephemeral testing |
| `DATA_FILE` | Optional | Dev JSON path (default `data.json`) |
| `REDIS_KEY` | Optional | Redis key name (default `paynudge`) |
| `MAX_SPACES` | Optional | Max workspaces allowed (default `1000`) |

Health check endpoint: **`/healthz`** (runs a real Redis `PING` and returns storage mode + counts without exposing secrets).

---

## 5-minute demo script

Exact timing breakdown (**5:00 total**):

| Time | Segment | Key beats |
| --- | --- | --- |
| **0:00 – 0:45** (45s) | **Who I am** | Amay, final-year CSIT student and AI/ML research intern at IIT Ropar. Focus on practical, reliable software and putting AI only where it belongs. |
| **0:45 – 1:15** (30s) | **Best work** | Kaggle Datasets Expert (rank 328 of 12,280 — show profile briefly). Emphasize shipping clean, usable artifacts with real structure. |
| **1:15 – 2:15** (1m) | **Why it wins** | Freelancers and small agencies hate chasing late invoices. Chatbots forget after the session. PayNudge stays live with **zero AI inside** — zero model bills, zero leaked API keys, zero hallucinated verification. Claude owns drafting over MCP; PayNudge owns persistence, timezone-safe 5-stage reminders, opens, promises, and honest manual confirmation. |
| **2:15 – 4:15** (2m) | **Live demo** | Show Overview (KPIs, aging bar, collection ring, priority queue, observed MCP status). Copy MCP URL → ask Claude to create an invoice due in 10 days → refresh dashboard. Open client portal: prove future-due invoice shows **Upcoming** (never overdue copy), copy UPI ID, submit *"I have paid"* with UTR → show **"Waiting for confirmation"** with pay buttons hidden. Back on dashboard: inspect 5-stage timeline, confirm payment manually, toggle dark mode & mobile view. |
| **4:15 – 5:00** (45s) | **Money** *(assumptions)* | Share the unit economics below, explicitly framing every cost, price, and growth figure as an assumption to validate. |

> **Assumptions to check before presenting (none verified):**
> - *Cost assumption:* Shared hosting on Render + Upstash Redis ≈ **\$7/month** across all users *(verify current pricing tiers)*.
> - *AI cost assumption:* **\$0** inside PayNudge because Claude runs in the user's own account.
> - *Pricing assumption:* **₹299/month** per freelancer *(billing not built; willingness to pay unvalidated)*.
> - *Acquisition assumption:* First **100 users** via Indian freelancer communities and direct outreach *(estimate)*.
> - *Year 1 target assumption:* **500 paying users** (~₹1.5L MRR at ₹299/mo — *unvalidated target*).
> - *Year 3 roadmap assumption:* Opt-in WhatsApp/email sending, Razorpay/Cashfree auto-reconciliation, and Postgres persistence.

---

<div align="center">

Built by [**Amay Mishra**](https://github.com/amaymishra1104) · Take-home for **Volopay**

</div>
