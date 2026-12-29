# PayNudge

**Claude creates the invoice. PayNudge makes sure you get paid.**

PayNudge is a zero-AI accounts receivable and invoice follow-up web app for freelancers, consultants, and small agencies. You talk to Claude over remote MCP; Claude drafts the invoice details and reminder messages. PayNudge persists the data, hosts a mobile-ready UPI payment portal, enforces a 5-stage date-accurate reminder schedule, and tracks views, payment promises, unverified client payment claims, and manual confirmations.

**Architectural guarantee:** Zero AI SDKs, zero API keys, zero model calls, and **zero npm dependencies** inside PayNudge.

---

## Quick start (local)

```bash
npm start   # http://localhost:3000 (uses local atomic data.json)
npm test    # unit + integration + MCP + security + restart persistence tests
```

Requires Node.js >= 18.

---

## Live deployment

- **App URL:** https://paynudge-yk7k.onrender.com
  *(Note: the earlier v1 build is currently live at this URL. The v2 redesign and backend upgrades in this repo are tested locally and ready to push/deploy once authorized.)*

### Environment variables

| Variable | Required | Purpose |
| --- | --- | --- |
| `UPSTASH_REDIS_REST_URL` | Required in production | Upstash Redis REST endpoint for persistent storage |
| `UPSTASH_REDIS_REST_TOKEN` | Required in production | Upstash Redis REST bearer token (never commit) |
| `BASE_URL` | Strongly recommended | Public HTTPS origin without trailing slash (e.g. `https://paynudge-yk7k.onrender.com`) |
| `PORT` | Optional (default `3000`) | HTTP listen port (set automatically by Render) |
| `NODE_ENV` | Optional | Set to `production` to enforce Redis persistence check |
| `TRUST_PROXY` | Optional (`true` on Render) | Reads client IP and HTTPS proto from proxy headers |
| `CORS_ORIGINS` | Optional | Comma-separated allowlist for cross-origin `/mcp/:key` requests |
| `ALLOW_LOCAL_FILE` | Optional (`false`) | Override production guard to use local JSON file (not recommended on ephemeral hosts) |
| `DATA_FILE` | Optional (`data.json`) | Local JSON storage path in development |
| `REDIS_KEY` | Optional (`paynudge`) | Redis key holding the workspace JSON store |
| `MAX_SPACES` | Optional (`1000`) | Maximum workspaces allowed |

### Render deployment steps

1. Push the repository to GitHub (confirm no `.env`, `data.json`, or secrets are committed).
2. On Render: **New + → Web Service** → connect repo → start command `npm start`.
3. Create a free Upstash Redis database and set `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` directly in Render's Environment tab.
4. Set `BASE_URL` to your HTTPS Render URL (no trailing slash).
5. Health check path: `/healthz` (verifies Redis connectivity via `PING`).

---

## Reviewer steps: connect PayNudge to Claude

1. Open PayNudge and click **Create free workspace** (or open a reviewer workspace URL shared with you).
2. Bookmark the dashboard URL — its 144-bit random path token is the workspace login.
3. Click **Connect Claude** (or **Copy MCP URL**).
4. In Claude, go to **Settings → Connectors → Add custom connector** and paste the URL:
   `https://<your-host>/mcp/<workspace-key>`
5. Keep this URL private — anyone with it can read and update invoices in that workspace.
6. Try these prompts in a new Claude chat:
   - *"Create an invoice for Acme Technologies worth ₹15,000, due on January 15, for a design audit. My UPI ID is name@okaxis."*
   - *"List all overdue or promised invoices and tell me whom to follow up with today."*
   - *"Mark the Acme Technologies invoice as paid — the transfer arrived."*
7. Refresh the dashboard to see the persisted invoice, observed MCP telemetry (`Last MCP call`), and live client link.
8. To explore all states instantly without typing prompts, click **Load sample data** (adds 7 clearly marked fictional clients spanning Draft, Upcoming, Due today, Promised, Client-reported paid with UTR, Overdue 18d, and Paid).

### Exposed MCP tools

- `create_invoice` — creates a live invoice or draft with reminder messages, sequential invoice number (`PN-0001`), and duplicate prevention (idempotency key + 5-minute identical fingerprint window).
- `list_invoices` — lists workspace invoices with status, aging stage, active reminder message, views, promises, unverified claims, and links (supports `status` and `query` filters).
- `update_invoice` — updates any field, publishes drafts, clears `phone` when set to `""`, or manually marks `paid: true/false`.

---

## Architecture overview

- `server.js` — HTTP server, routing, security headers (CSP nonce, `no-referrer`, `nosniff`, `DENY`, HSTS), CSRF same-origin check, rate limits, graceful `SIGTERM`/`SIGINT` shutdown, `/healthz`.
- `lib/store.js` — Upstash Redis REST adapter (with timeout + retry) and atomic local JSON writes; serialized promise mutex with snapshot rollback on failure; strict production guard against ephemeral storage.
- `lib/domain.js` — Timezone-aware date math (`Asia/Kolkata` default, configurable per workspace), strict **5-stage reminder engine** (`upcoming`, `due_today`, `first_overdue` 1–7d, `firm` 8–14d, `final` 15+d), contradiction detection (prevents overdue wording on future/due-today invoices), invoice state machine, duplicate fingerprinting, KPI & aging metrics, sample data generator.
- `lib/mcp.js` — Stateless Streamable HTTP JSON-RPC 2.0 MCP server preserving `/mcp/:key` and all tool names; protocol negotiation, strict parameter validation (`-32602`), workspace isolation, observed MCP call telemetry.
- `lib/security.js` — HTML escaping, URL protocol sanitization (`safeHref`), timing-safe token matching, sliding-window rate limiter, UTF-8-safe chunked `Buffer` body reader (`413` on oversize), CORS allowlist, redacted structured JSON logging.
- `lib/ui.js` — Server-rendered fintech UI (forest green, warm off-white, charcoal, hairline borders, light + dark mode, print stylesheet, pure inline SVG charts, zero external CDNs).

---

## Honest limitations

- **No automated payment verification:** UPI deep links (`upi://pay?...`) cannot confirm bank settlement. When a client clicks *"I have paid"*, PayNudge clearly labels the invoice **"Client says paid (unverified)"** and hides payment buttons until the owner manually checks their bank/UPI app and confirms or rejects.
- **No automated reminder sending:** PayNudge does not integrate with WhatsApp or email APIs. It stages date-accurate reminder text and generates pre-filled WhatsApp/copy links for a human to send manually.
- **Single-key Redis store:** All workspaces are currently stored in one JSON key (`paynudge`) serialized inside a single Node process. This is reliable for a single-instance deployment; horizontal scaling would require per-workspace keys or Postgres with row-level transactions.
- **Capability-URL access:** Workspaces use a 144-bit random secret URL instead of email/password accounts. There is no password recovery or multi-user RBAC.
- **In-memory rate limiting:** Sliding-window rate limits reset on process restart and are per-instance.
- **No billing or subscriptions:** Pricing below is an assumption only; payment collection for PayNudge itself is not built.

---

## 5-minute demo script

Exact timing breakdown (total **5:00**):

- **0:00 – 0:45 (45s) · Who I am**
  - Amay, final-year CSIT student and AI/ML research intern at IIT Ropar.
  - Why I care about practical, shippable software over hype: matching the right tool to the right boundary.

- **0:45 – 1:15 (30s) · Best work**
  - Kaggle Datasets Expert (rank 328 of 12,280 — show profile briefly).
  - Highlight clean execution, curation, and shipping real artifacts people actually use.

- **1:15 – 2:15 (1m) · Why PayNudge wins**
  - Freelancers, consultants, and small agencies hate chasing late invoices.
  - Chatbots forget after the conversation ends. PayNudge keeps the invoice alive while putting **zero AI inside the app** — zero model bills, zero prompt-key management, zero hallucinated "payment verified" claims.
  - Claude does the thinking and writing in the customer's own account via MCP. PayNudge owns persistence, timezone-safe 5-stage reminders, opens, promises, and honest manual verification.

- **2:15 – 4:15 (2m) · Live demo**
  - Show the dashboard Overview (KPI strip, aging bar chart, collection ring, priority queue, observed MCP status).
  - Open **Connect Claude**, copy the MCP URL, switch to Claude, ask: *"Create an invoice for Acme Technologies worth ₹15,000, due in 10 days..."*
  - Refresh dashboard: show the new invoice and honest MCP status timestamp.
  - Open the client payment portal: prove a future-due invoice shows **Upcoming payment reminder** (never contradictory overdue text), copy UPI ID, submit *"I have paid"* with a sample UTR → show **"Waiting for confirmation"** with pay buttons hidden.
  - Back in dashboard: show **"Client says paid (unverified)"**, open Invoice Detail (5-stage reminder timeline + activity log), confirm payment manually, then show mobile responsive view & dark mode.

- **4:15 – 5:00 (45s) · Money & path forward *(ASSUMPTIONS — verify before presenting)***
  - *Assumption to check:* Shared hosting on Render + Upstash Redis ~\$7/month *(check current Render/Upstash pricing tiers)*.
  - *Assumption to check:* Zero AI inference cost inside PayNudge because Claude runs in the user's own subscription.
  - *Assumption to check:* Illustrative pricing **₹299/month** per freelancer *(billing not built; validate willingness to pay)*.
  - *Assumption to check:* First 100 users via Indian freelancer communities & direct outreach *(estimate)*.
  - *Assumption to check:* Year 1 target: **500 paying users** (~₹1.5L MRR if priced at ₹299/mo — *assumption, unvalidated*).
  - *Assumption to check:* Year 3 roadmap: payment gateway auto-reconciliation (Razorpay/Cashfree) + opt-in WhatsApp/email sending + Postgres persistence.
