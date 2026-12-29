// PayNudge UI — fintech design system (deep forest green, warm off-white, charcoal, hairline borders).
// Pure SSR HTML + minimal CSP-nonced vanilla JS. Zero external frameworks, zero AI, zero emoji nav.
const { esc, safeHref } = require('./security');
const {
  COMMON_TIMEZONES,
  STAGE_META,
  STAGE_ORDER,
  getSpaceMeta,
  todayInTz,
  formatDateTimeTz,
  formatShortDate,
  inr,
  invoiceNumber,
  daysLate,
  resolveReminder,
  statusKey,
  statusLabel,
  relativeDueText,
  getNormalizedEvents,
  buildUpiUrl,
  buildWhatsappUrl,
  computeMetrics,
  getRecentActivity
} = require('./domain');

// Crisp 16x16 inline stroke SVG icons (no emojis)
const ICON = {
  logo: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="2.5" y="2.5" width="19" height="19" rx="5" fill="currentColor" opacity="0.12"/><rect x="2.5" y="2.5" width="19" height="19" rx="5" stroke="currentColor" stroke-width="1.8"/><path d="M7.5 12.5l3 3 6-6.5" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  home: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 10.5L12 3l9 7.5V20a1 1 0 0 1-1 1h-5.5v-6h-5v6H4a1 1 0 0 1-1-1z"/></svg>`,
  file: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M8 13h8M8 17h5"/></svg>`,
  plug: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 22v-5M9 8V2M15 8V2M18 8v5a6 6 0 0 1-12 0V8z"/></svg>`,
  settings: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.09a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.09a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>`,
  plus: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>`,
  copy: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>`,
  check: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6L9 17l-5-5"/></svg>`,
  external: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6M15 3h6v6M10 14L21 3"/></svg>`,
  search: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="8"/><path d="M21 21l-4.35-4.35"/></svg>`,
  moon: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>`,
  sun: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="5"/><path d="M12 1v2M12 21v2M4.22 4.22l1.42 1.42M18.36 18.36l1.42 1.42M1 12h2M21 12h2M4.22 19.78l1.42-1.42M18.36 5.64l1.42-1.42"/></svg>`,
  arrowLeft: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 12H5M12 19l-7-7 7-7"/></svg>`,
  trash: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/></svg>`,
  alert: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0zM12 9v4M12 17h.01"/></svg>`,
  download: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/></svg>`,
  printer: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9V2h12v7M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/></svg>`,
  msg: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/></svg>`,
  layers: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 2L2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5"/></svg>`
};

const CSS = `
:root {
  --bg: #f6f5f1;
  --surface: #ffffff;
  --subtle: #faf9f6;
  --surface-hover: #f3f2ed;
  --border: #e3e1da;
  --border-strong: #cfcbc1;
  --ink: #141c19;
  --muted: #5a6560;
  --dim: #7c8782;
  --brand: #0d5c46;
  --brand-hover: #094635;
  --brand-soft: #e7f2ee;
  --brand-border: #bfd9cf;

  --paid-fg: #0d5c46; --paid-bg: #e7f2ee; --paid-bd: #c3ddd3;
  --claimed-fg: #875000; --claimed-bg: #fef3dc; --claimed-bd: #f2d497;
  --promised-fg: #1d4d8b; --promised-bg: #ebf2fb; --promised-bd: #c3d5ed;
  --overdue-fg: #9f2521; --overdue-bg: #fceceb; --overdue-bd: #efc4c2;
  --due-fg: #98490b; --due-bg: #fdf0e4; --due-bd: #f0d0b3;
  --pending-fg: #45514c; --pending-bg: #efefec; --pending-bd: #dadbda;
  --draft-fg: #5c6066; --draft-bg: #f2f3f5; --draft-bd: #d3d6dc;

  --radius: 8px;
  --radius-sm: 6px;
  --radius-lg: 10px;
  --shadow-xs: 0 1px 2px rgba(20, 28, 25, 0.04);
  --shadow-md: 0 10px 30px rgba(20, 28, 25, 0.12), 0 2px 6px rgba(20, 28, 25, 0.06);
  --sans: -apple-system, BlinkMacSystemFont, "Segoe UI", Inter, Roboto, "Helvetica Neue", Arial, sans-serif;
  --mono: ui-monospace, SFMono-Regular, "SF Mono", Menlo, Consolas, "Liberation Mono", monospace;
  color-scheme: light;
}
html[data-theme="dark"] {
  --bg: #0c1210;
  --surface: #121b18;
  --subtle: #16211d;
  --surface-hover: #1b2823;
  --border: #23332d;
  --border-strong: #32473f;
  --ink: #eaf0ed;
  --muted: #98a6a0;
  --dim: #73827c;
  --brand: #2da680;
  --brand-hover: #3ab991;
  --brand-soft: #132d25;
  --brand-border: #245747;

  --paid-fg: #66d4ad; --paid-bg: #112a22; --paid-bd: #1f4f3f;
  --claimed-fg: #f3c166; --claimed-bg: #2c210e; --claimed-bd: #55401a;
  --promised-fg: #8bb8f2; --promised-bg: #122138; --promised-bd: #24406b;
  --overdue-fg: #f28f8b; --overdue-bg: #2d1414; --overdue-bd: #5a2625;
  --due-fg: #f2b079; --due-bg: #2b1b0e; --due-bd: #54341b;
  --pending-fg: #b8c2be; --pending-bg: #1d2623; --pending-bd: #313f3a;
  --draft-fg: #a2a9b2; --draft-bg: #1b1e23; --draft-bd: #323740;

  --shadow-xs: 0 1px 2px rgba(0, 0, 0, 0.25);
  --shadow-md: 0 14px 36px rgba(0, 0, 0, 0.45);
  color-scheme: dark;
}

*, *::before, *::after { box-sizing: border-box; }
html, body { margin: 0; padding: 0; }
body {
  font-family: var(--sans);
  font-size: 14px;
  line-height: 1.5;
  color: var(--ink);
  background: var(--bg);
  -webkit-font-smoothing: antialiased;
  min-height: 100vh;
}
a { color: var(--brand); text-decoration: none; }
a:hover { text-decoration: underline; }
h1, h2, h3, h4 { margin: 0; font-weight: 600; letter-spacing: -0.02em; color: var(--ink); }
p { margin: 0; }
code, .mono { font-family: var(--mono); }
.num { font-variant-numeric: tabular-nums; }
.muted { color: var(--muted); }
.dim { color: var(--dim); }
.small { font-size: 12.5px; }
.xs { font-size: 11.5px; }
.pre { white-space: pre-line; }
.sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0,0,0,0); white-space: nowrap; }

.icon-sun { display: none; }
html[data-theme="dark"] .icon-sun { display: inline-flex; }
html[data-theme="dark"] .icon-moon { display: none; }

/* Focus states */
:focus-visible { outline: 2px solid var(--brand); outline-offset: 2px; border-radius: 4px; }

/* Buttons */
.btn {
  display: inline-flex; align-items: center; justify-content: center; gap: 6px;
  height: 34px; padding: 0 12px;
  font: 500 13px/1 var(--sans);
  border-radius: var(--radius-sm);
  border: 1px solid var(--border-strong);
  background: var(--surface);
  color: var(--ink);
  cursor: pointer;
  white-space: nowrap;
  text-decoration: none !important;
  transition: background 0.12s, border-color 0.12s, color 0.12s;
}
.btn:hover { background: var(--surface-hover); }
.btn:disabled { opacity: 0.6; cursor: not-allowed; }
.btn-lg { height: 40px; padding: 0 18px; font-size: 14px; }
.btn-sm { height: 28px; padding: 0 9px; font-size: 12px; }
.btn-icon { width: 34px; padding: 0; }
.btn-primary {
  background: var(--brand); border-color: var(--brand); color: #ffffff;
}
html[data-theme="dark"] .btn-primary { color: #06140f; font-weight: 600; }
.btn-primary:hover { background: var(--brand-hover); border-color: var(--brand-hover); }
.btn-danger {
  color: var(--overdue-fg); border-color: var(--overdue-bd); background: var(--surface);
}
.btn-danger:hover { background: var(--overdue-bg); }
.btn-ghost { border-color: transparent; background: transparent; color: var(--muted); }
.btn-ghost:hover { background: var(--surface-hover); color: var(--ink); }

/* Badges */
.badge {
  display: inline-flex; align-items: center; gap: 5px;
  height: 22px; padding: 0 8px;
  border-radius: 999px;
  font-size: 11.5px; font-weight: 500;
  border: 1px solid transparent;
  white-space: nowrap;
  letter-spacing: 0.01em;
}
.badge::before { content: ""; width: 6px; height: 6px; border-radius: 50%; background: currentColor; flex-shrink: 0; }
.b-paid { color: var(--paid-fg); background: var(--paid-bg); border-color: var(--paid-bd); }
.b-claimed { color: var(--claimed-fg); background: var(--claimed-bg); border-color: var(--claimed-bd); }
.b-promised { color: var(--promised-fg); background: var(--promised-bg); border-color: var(--promised-bd); }
.b-overdue, .b-missed_promise { color: var(--overdue-fg); background: var(--overdue-bg); border-color: var(--overdue-bd); }
.b-due_today { color: var(--due-fg); background: var(--due-bg); border-color: var(--due-bd); }
.b-pending { color: var(--pending-fg); background: var(--pending-bg); border-color: var(--pending-bd); }
.b-draft { color: var(--draft-fg); background: var(--draft-bg); border-color: var(--draft-bd); border-style: dashed; }
.b-neutral { color: var(--muted); background: var(--subtle); border-color: var(--border); }
.b-neutral::before { display: none; }

/* Card */
.card {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  box-shadow: var(--shadow-xs);
}
.card-pad { padding: 18px 20px; }
.card-head {
  display: flex; align-items: center; justify-content: space-between; gap: 12px;
  padding: 14px 20px; border-bottom: 1px solid var(--border);
}
.card-title { font-size: 13.5px; font-weight: 600; color: var(--ink); }

/* Forms */
.field { display: flex; flex-direction: column; gap: 5px; margin-bottom: 12px; }
.field label { font-size: 12px; font-weight: 500; color: var(--muted); }
.input, .textarea, .select {
  width: 100%; padding: 8px 10px;
  font: 13.5px/1.4 var(--sans);
  color: var(--ink);
  background: var(--surface);
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-sm);
  transition: border-color 0.12s, box-shadow 0.12s;
}
.input:focus, .textarea:focus, .select:focus {
  outline: none; border-color: var(--brand);
  box-shadow: 0 0 0 3px var(--brand-soft);
}
.textarea { resize: vertical; min-height: 70px; }
.form-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
.form-grid-3 { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 12px; }
.form-hint { font-size: 11.5px; color: var(--dim); }
.checkbox-row { display: flex; align-items: center; gap: 8px; font-size: 13px; color: var(--ink); cursor: pointer; margin: 6px 0 12px; }
.checkbox-row input { width: 15px; height: 15px; accent-color: var(--brand); }

/* Alerts / Banners */
.banner {
  display: flex; align-items: flex-start; gap: 10px;
  padding: 11px 14px; border-radius: var(--radius-sm);
  border: 1px solid var(--border); background: var(--surface);
  font-size: 13px; margin-bottom: 16px;
}
.banner-ok { background: var(--paid-bg); border-color: var(--paid-bd); color: var(--paid-fg); }
.banner-warn { background: var(--claimed-bg); border-color: var(--claimed-bd); color: var(--claimed-fg); }
.banner-err { background: var(--overdue-bg); border-color: var(--overdue-bd); color: var(--overdue-fg); }
.banner-info { background: var(--promised-bg); border-color: var(--promised-bd); color: var(--promised-fg); }

/* Brand lockup */
.brand {
  display: inline-flex; align-items: center; gap: 8px;
  font-weight: 600; font-size: 15px; letter-spacing: -0.02em;
  color: var(--ink) !important; text-decoration: none !important;
}
.brand svg { color: var(--brand); }

/* Landing */
.landing-nav {
  max-width: 1120px; margin: 0 auto; padding: 18px 20px;
  display: flex; align-items: center; justify-content: space-between; gap: 12px;
}
.landing-wrap { max-width: 1120px; margin: 0 auto; padding: 28px 20px 64px; }
.hero {
  display: grid; grid-template-columns: 1.08fr 0.92fr; gap: 40px; align-items: center;
  padding: 20px 0 48px;
}
.hero h1 { font-size: clamp(1.9rem, 3.2vw, 2.75rem); line-height: 1.1; letter-spacing: -0.03em; margin: 14px 0 14px; }
.hero-sub { font-size: 15.5px; color: var(--muted); max-width: 48ch; line-height: 1.6; }
.hero-cta { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 22px; align-items: center; }
.pill-tag {
  display: inline-flex; align-items: center; gap: 6px;
  font-size: 12px; font-weight: 500; color: var(--brand);
  background: var(--brand-soft); border: 1px solid var(--brand-border);
  padding: 4px 10px; border-radius: 999px;
}
.preview-frame {
  background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius-lg);
  box-shadow: var(--shadow-xs); overflow: hidden;
}
.preview-bar {
  display: flex; justify-content: space-between; align-items: center;
  padding: 10px 16px; border-bottom: 1px solid var(--border); background: var(--subtle);
  font-size: 12px; color: var(--muted);
}
.preview-body { padding: 18px; }
.preview-kpis { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; margin-bottom: 14px; }
.preview-kpi { border: 1px solid var(--border); border-radius: 6px; padding: 10px 12px; background: var(--subtle); }
.preview-kpi .lbl { font-size: 11px; color: var(--muted); }
.preview-kpi .val { font-size: 16px; font-weight: 600; margin-top: 2px; font-variant-numeric: tabular-nums; }
.preview-row {
  display: flex; justify-content: space-between; align-items: center; gap: 8px;
  padding: 10px 0; border-top: 1px solid var(--border); font-size: 13px;
}
.steps-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 16px; margin-top: 20px; }
.step-num { font-family: var(--mono); font-size: 11.5px; color: var(--brand); font-weight: 600; margin-bottom: 8px; }
.compare-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-top: 28px; }
.clean-list { margin: 10px 0 0; padding: 0; list-style: none; display: flex; flex-direction: column; gap: 8px; font-size: 13px; color: var(--muted); }
.clean-list li { display: flex; gap: 8px; align-items: flex-start; }
.clean-list .dot { width: 5px; height: 5px; border-radius: 50%; background: var(--brand); margin-top: 7px; flex-shrink: 0; }
.landing-footer {
  max-width: 1120px; margin: 0 auto; padding: 20px;
  border-top: 1px solid var(--border);
  display: flex; flex-wrap: wrap; justify-content: space-between; gap: 12px;
  font-size: 12.5px; color: var(--muted);
}

/* Workspace App Shell */
.app-shell { display: grid; grid-template-columns: 232px minmax(0, 1fr); min-height: 100vh; }
.sidebar {
  background: var(--surface);
  border-right: 1px solid var(--border);
  padding: 18px 14px;
  display: flex; flex-direction: column; gap: 20px;
  position: sticky; top: 0; height: 100vh; overflow-y: auto;
}
.side-nav { display: flex; flex-direction: column; gap: 2px; }
.nav-item {
  display: flex; align-items: center; gap: 9px;
  width: 100%; height: 34px; padding: 0 10px;
  font: 500 13px/1 var(--sans);
  color: var(--muted); background: transparent;
  border: 0; border-radius: var(--radius-sm);
  cursor: pointer; text-align: left; text-decoration: none !important;
  transition: background 0.12s, color 0.12s;
}
.nav-item:hover { background: var(--surface-hover); color: var(--ink); }
.nav-item.active { background: var(--brand-soft); color: var(--brand); font-weight: 600; }
.nav-count { margin-left: auto; font-size: 11px; padding: 1px 6px; border-radius: 999px; background: var(--subtle); color: var(--muted); border: 1px solid var(--border); font-variant-numeric: tabular-nums; }
.nav-item.active .nav-count { background: var(--surface); color: var(--brand); border-color: var(--brand-border); }
.side-footer { margin-top: auto; padding-top: 14px; border-top: 1px solid var(--border); display: flex; flex-direction: column; gap: 6px; }
.mcp-status-dot { width: 7px; height: 7px; border-radius: 50%; flex-shrink: 0; }
.mcp-status-dot.on { background: var(--paid-fg); }
.mcp-status-dot.off { background: var(--dim); }

.mobile-bar {
  display: none; align-items: center; justify-content: space-between; gap: 8px;
  padding: 12px 16px; background: var(--surface); border-bottom: 1px solid var(--border);
  position: sticky; top: 0; z-index: 30;
}
.mobile-tabs {
  display: none; gap: 4px; padding: 8px 16px; overflow-x: auto;
  background: var(--surface); border-bottom: 1px solid var(--border);
}

.main-area { min-width: 0; padding: 26px 32px 64px; max-width: 1180px; width: 100%; }
.page-head {
  display: flex; flex-wrap: wrap; align-items: flex-start; justify-content: space-between; gap: 14px;
  margin-bottom: 20px;
}
.page-head h1 { font-size: 20px; letter-spacing: -0.025em; }
.page-actions { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }

/* KPI Strip */
.kpi-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; margin-bottom: 16px; }
.kpi-card {
  background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius);
  padding: 15px 17px; box-shadow: var(--shadow-xs);
}
.kpi-label { font-size: 12px; font-weight: 500; color: var(--muted); display: flex; justify-content: space-between; align-items: center; gap: 6px; }
.kpi-val { font-size: 23px; font-weight: 600; letter-spacing: -0.03em; margin-top: 6px; font-variant-numeric: tabular-nums; color: var(--ink); }
.kpi-sub { font-size: 12px; color: var(--dim); margin-top: 4px; }
.progress-track { height: 5px; background: var(--subtle); border: 1px solid var(--border); border-radius: 999px; overflow: hidden; margin-top: 8px; }
.progress-fill { height: 100%; background: var(--brand); border-radius: 999px; }

/* Dashboard Two-Col Grid */
.dash-grid { display: grid; grid-template-columns: 1.25fr 0.75fr; gap: 16px; margin-bottom: 16px; }
.dash-sub-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-bottom: 16px; }

/* Aging Legend */
.aging-bar { display: flex; height: 12px; border-radius: 999px; overflow: hidden; background: var(--subtle); border: 1px solid var(--border); margin: 14px 0; }
.aging-seg { height: 100%; min-width: 2px; }
.aging-legend { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px 16px; margin-top: 12px; }
.legend-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; font-size: 12.5px; }
.legend-dot { width: 9px; height: 9px; border-radius: 2px; flex-shrink: 0; }

/* Table Controls */
.toolbar {
  display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px;
  padding: 12px 16px; border-bottom: 1px solid var(--border); background: var(--subtle);
}
.search-wrap { position: relative; flex: 1; min-width: 190px; max-width: 300px; }
.search-wrap svg { position: absolute; left: 9px; top: 50%; transform: translateY(-50%); color: var(--dim); pointer-events: none; }
.search-wrap .input { padding-left: 30px; height: 32px; font-size: 13px; background: var(--surface); }
.filter-pills { display: flex; flex-wrap: wrap; gap: 5px; }
.pill-btn {
  height: 28px; padding: 0 10px; border-radius: 999px;
  border: 1px solid var(--border); background: var(--surface); color: var(--muted);
  font: 500 12px/1 var(--sans); cursor: pointer;
}
.pill-btn:hover { color: var(--ink); border-color: var(--border-strong); }
.pill-btn.active { background: var(--ink); color: var(--surface); border-color: var(--ink); }

.table-wrap { overflow-x: auto; }
table.inv-table { width: 100%; border-collapse: collapse; font-size: 13px; }
.inv-table th {
  text-align: left; padding: 10px 16px;
  font-size: 11.5px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.04em;
  color: var(--dim); background: var(--surface); border-bottom: 1px solid var(--border);
  white-space: nowrap;
}
.inv-table td { padding: 12px 16px; border-bottom: 1px solid var(--border); vertical-align: middle; }
.inv-table tbody tr:last-child td { border-bottom: 0; }
.inv-table tbody tr:hover { background: var(--surface-hover); }
.inv-table .right { text-align: right; }
.client-cell { display: flex; flex-direction: column; gap: 2px; min-width: 170px; }
.client-name { font-weight: 600; color: var(--ink); text-decoration: none; }
.client-name:hover { color: var(--brand); }
.row-actions { display: flex; gap: 5px; justify-content: flex-end; align-items: center; }

/* Mobile invoice cards */
.mobile-cards { display: none; }
.m-card { padding: 14px 16px; border-bottom: 1px solid var(--border); }
.m-card:last-child { border-bottom: 0; }
.m-card-top { display: flex; justify-content: space-between; align-items: flex-start; gap: 8px; }
.m-card-meta { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-top: 8px; font-size: 12.5px; color: var(--muted); }
.m-card-actions { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 10px; }

/* Activity / Deadlines Lists */
.feed-list { display: flex; flex-direction: column; }
.feed-item {
  display: flex; align-items: flex-start; justify-content: space-between; gap: 10px;
  padding: 11px 18px; border-bottom: 1px solid var(--border); font-size: 12.5px;
}
.feed-item:last-child { border-bottom: 0; }
.actor-tag {
  display: inline-block; font-size: 10.5px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.04em;
  padding: 1px 5px; border-radius: 3px; background: var(--subtle); border: 1px solid var(--border); color: var(--muted);
}

/* Detail Page */
.detail-grid { display: grid; grid-template-columns: 1.35fr 0.65fr; gap: 16px; align-items: start; }
.meta-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px; }
.meta-item .lbl { font-size: 11.5px; color: var(--dim); text-transform: uppercase; letter-spacing: 0.04em; font-weight: 600; }
.meta-item .val { font-size: 13.5px; color: var(--ink); margin-top: 3px; overflow-wrap: anywhere; }

.stage-item {
  padding: 12px 14px; border: 1px solid var(--border); border-radius: var(--radius-sm);
  margin-bottom: 8px; background: var(--subtle);
}
.stage-item:last-child { margin-bottom: 0; }
.stage-item.active { border-color: var(--brand); background: var(--brand-soft); }
.stage-head { display: flex; justify-content: space-between; align-items: center; gap: 8px; margin-bottom: 5px; }
.stage-name { font-size: 12.5px; font-weight: 600; }

.timeline { display: flex; flex-direction: column; gap: 0; }
.tl-row { display: flex; gap: 10px; padding: 10px 0; border-bottom: 1px solid var(--border); font-size: 12.5px; }
.tl-row:last-child { border-bottom: 0; }
.tl-dot { width: 7px; height: 7px; border-radius: 50%; background: var(--brand); margin-top: 6px; flex-shrink: 0; }

/* Client Portal */
.portal-wrap { max-width: 660px; margin: 0 auto; padding: 28px 16px 64px; }
.portal-top { display: flex; justify-content: space-between; align-items: center; gap: 12px; margin-bottom: 18px; }
.portal-card { background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius-lg); overflow: hidden; box-shadow: var(--shadow-xs); }
.portal-header { padding: 24px 26px; border-bottom: 1px solid var(--border); display: flex; flex-wrap: wrap; justify-content: space-between; gap: 16px; align-items: flex-start; }
.portal-amount { font-size: 32px; font-weight: 600; letter-spacing: -0.03em; font-variant-numeric: tabular-nums; margin-top: 4px; }
.portal-section { padding: 20px 26px; border-bottom: 1px solid var(--border); }
.portal-section:last-child { border-bottom: 0; }
.upi-box {
  display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px;
  padding: 12px 14px; background: var(--subtle); border: 1px solid var(--border); border-radius: var(--radius-sm);
  margin-top: 12px;
}
.portal-actions-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; }
.action-box { border: 1px solid var(--border); border-radius: var(--radius-sm); padding: 14px; background: var(--subtle); }
.portal-header-status { text-align: right; }
.portal-footer { text-align: center; font-size: 12px; color: var(--dim); margin-top: 18px; line-height: 1.6; }

/* MCP Panel */
.url-box {
  display: flex; align-items: center; justify-content: space-between; gap: 10px;
  padding: 10px 12px; background: var(--subtle); border: 1px solid var(--border-strong);
  border-radius: var(--radius-sm); font-family: var(--mono); font-size: 12.5px;
  overflow-wrap: anywhere;
}
.prompt-card {
  display: flex; justify-content: space-between; align-items: flex-start; gap: 10px;
  padding: 10px 12px; background: var(--subtle); border: 1px solid var(--border);
  border-radius: var(--radius-sm); font-size: 13px; margin-bottom: 8px;
}

/* Modal / Dialog */
.modal-backdrop {
  display: none; position: fixed; inset: 0; z-index: 60;
  background: rgba(12, 18, 16, 0.55); align-items: center; justify-content: center; padding: 16px;
}
.modal-backdrop.open { display: flex; }
.modal {
  background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius-lg);
  box-shadow: var(--shadow-md); width: 100%; max-width: 580px; max-height: 92vh; overflow-y: auto;
}
.modal-sm { max-width: 420px; }
.modal-head { display: flex; align-items: center; justify-content: space-between; padding: 16px 20px; border-bottom: 1px solid var(--border); }
.modal-body { padding: 18px 20px; }
.modal-foot { display: flex; justify-content: flex-end; gap: 8px; padding: 12px 20px; border-top: 1px solid var(--border); background: var(--subtle); }

/* Empty state */
.empty { text-align: center; padding: 40px 20px; color: var(--muted); }
.empty h3 { font-size: 15px; margin-bottom: 6px; }
.empty p { font-size: 13px; max-width: 44ch; margin: 0 auto 16px; }

/* Toast */
.toast {
  position: fixed; bottom: 20px; right: 20px; z-index: 80;
  background: var(--ink); color: var(--surface);
  padding: 10px 14px; border-radius: var(--radius-sm);
  font-size: 13px; font-weight: 500; box-shadow: var(--shadow-md);
  opacity: 0; transform: translateY(8px); pointer-events: none;
  transition: opacity 0.16s, transform 0.16s;
}
.toast.show { opacity: 1; transform: translateY(0); }

/* Views */
.view-pane { display: none; }
.view-pane.active { display: block; }
.hidden { display: none !important; }

/* Details accordion */
details.panel { border: 1px solid var(--border); border-radius: var(--radius); background: var(--surface); }
details.panel summary { cursor: pointer; padding: 13px 18px; font-weight: 600; font-size: 13.5px; list-style: none; display: flex; justify-content: space-between; align-items: center; }
details.panel summary::-webkit-details-marker { display: none; }
details.panel summary::after { content: "+"; font-family: var(--mono); color: var(--dim); }
details.panel[open] summary::after { content: "−"; }
details.panel[open] summary { border-bottom: 1px solid var(--border); }
details.panel .panel-body { padding: 16px 18px; }

/* Responsive */
@media (max-width: 960px) {
  .app-shell { grid-template-columns: 1fr; }
  .sidebar { display: none; }
  .mobile-bar { display: flex; }
  .mobile-tabs { display: flex; }
  .main-area { padding: 18px 16px 56px; }
  .hero { grid-template-columns: 1fr; gap: 28px; padding-top: 8px; }
  .steps-grid, .compare-grid { grid-template-columns: 1fr; }
  .kpi-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .dash-grid, .dash-sub-grid, .detail-grid { grid-template-columns: 1fr; }
}
@media (max-width: 640px) {
  .form-grid, .form-grid-3, .portal-actions-grid, .meta-grid, .aging-legend { grid-template-columns: 1fr; }
  .table-wrap { display: none; }
  .mobile-cards { display: block; }
  .portal-header, .portal-section { padding: 18px; }
  .portal-header-status { text-align: left; }
  .portal-amount { font-size: 26px; }
  .kpi-val { font-size: 19px; }
}
@media print {
  body { background: #fff; color: #000; }
  .no-print { display: none !important; }
  .portal-wrap { padding: 0; max-width: 100%; }
  .portal-card { border: 1px solid #ccc; box-shadow: none; }
}
`;

// Pre-paint theme init script (prevents FOUC)
const THEME_INIT_JS = `try{var t=localStorage.getItem('pn_theme');if(!t&&matchMedia('(prefers-color-scheme:dark)').matches)t='dark';if(t==='dark')document.documentElement.setAttribute('data-theme','dark');}catch(e){}`;

const CLIENT_JS = `
(function(){
  var toastTimer;
  function toast(msg) {
    var el = document.getElementById('pn-toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function(){ el.classList.remove('show'); }, 2600);
  }

  // Theme toggle
  document.addEventListener('click', function(e){
    var themeBtn = e.target.closest('[data-theme-toggle]');
    if (themeBtn) {
      var dark = document.documentElement.getAttribute('data-theme') === 'dark';
      var next = dark ? 'light' : 'dark';
      document.documentElement.setAttribute('data-theme', next);
      try { localStorage.setItem('pn_theme', next); } catch(err){}
      return;
    }

    // Copy buttons
    var copyBtn = e.target.closest('[data-copy]');
    if (copyBtn) {
      var text = copyBtn.getAttribute('data-copy');
      var label = copyBtn.getAttribute('data-copy-label') || 'Copied';
      var done = function(){
        toast(label);
        var orig = copyBtn.getAttribute('data-orig-text') || copyBtn.textContent;
        if (!copyBtn.getAttribute('data-orig-text')) copyBtn.setAttribute('data-orig-text', orig);
        copyBtn.textContent = 'Copied';
        setTimeout(function(){ copyBtn.textContent = orig; }, 1600);
      };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(done).catch(function(){ fallbackCopy(text, done); });
      } else { fallbackCopy(text, done); }
      return;
    }

    // View tabs in dashboard
    var tabBtn = e.target.closest('[data-view]');
    if (tabBtn) {
      var v = tabBtn.getAttribute('data-view');
      switchView(v);
      return;
    }

    // Open modal
    var openBtn = e.target.closest('[data-open-modal]');
    if (openBtn) {
      var m = document.getElementById(openBtn.getAttribute('data-open-modal'));
      if (m) { m.classList.add('open'); var f = m.querySelector('input,textarea,button'); if (f) f.focus(); }
      return;
    }

    // Close modal
    if (e.target.closest('[data-close-modal]') || e.target.classList.contains('modal-backdrop')) {
      document.querySelectorAll('.modal-backdrop.open').forEach(function(m){ m.classList.remove('open'); });
      return;
    }

    // Filter pills
    var pill = e.target.closest('[data-filter]');
    if (pill) {
      var group = pill.getAttribute('data-filter');
      document.querySelectorAll('[data-filter]').forEach(function(p){ p.classList.toggle('active', p.getAttribute('data-filter') === group); });
      applyFilters();
      return;
    }

    // Confirm destructive action
    var confirmBtn = e.target.closest('[data-confirm]');
    if (confirmBtn) {
      e.preventDefault();
      var form = confirmBtn.closest('form');
      var modal = document.getElementById('confirm-modal');
      if (!modal || !form) { if (window.confirm(confirmBtn.getAttribute('data-confirm')) && form) form.submit(); return; }
      document.getElementById('confirm-title').textContent = confirmBtn.getAttribute('data-confirm-title') || 'Please confirm';
      document.getElementById('confirm-msg').textContent = confirmBtn.getAttribute('data-confirm');
      var goBtn = document.getElementById('confirm-ok');
      goBtn.textContent = confirmBtn.getAttribute('data-confirm-ok') || 'Confirm';
      goBtn.className = 'btn ' + (confirmBtn.getAttribute('data-confirm-danger') === '1' ? 'btn-danger' : 'btn-primary');
      goBtn.onclick = function(){ form.submit(); };
      modal.classList.add('open');
      return;
    }

    // Print
    if (e.target.closest('[data-print]')) { window.print(); return; }
  });

  function fallbackCopy(text, cb) {
    var ta = document.createElement('textarea');
    ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); cb(); } catch(err){}
    document.body.removeChild(ta);
  }

  function switchView(name) {
    var panes = document.querySelectorAll('.view-pane');
    if (!panes.length) return;
    panes.forEach(function(p){ p.classList.toggle('active', p.id === 'view-' + name); });
    document.querySelectorAll('[data-view]').forEach(function(b){ b.classList.toggle('active', b.getAttribute('data-view') === name); });
    try { history.replaceState(null, '', '#' + name); } catch(err){}
  }

  // Restore view from hash on load
  var initHash = (location.hash || '').replace('#', '');
  if (initHash && document.getElementById('view-' + initHash)) switchView(initHash);

  // Search & Sort & Filter
  function applyFilters() {
    var activePill = document.querySelector('[data-filter].active');
    var filter = activePill ? activePill.getAttribute('data-filter') : 'all';
    var qEl = document.getElementById('inv-search');
    var q = (qEl ? qEl.value : '').trim().toLowerCase();
    var sortEl = document.getElementById('inv-sort');
    var sortBy = sortEl ? sortEl.value : 'priority';

    var containers = [document.getElementById('inv-tbody'), document.getElementById('inv-mcards')];
    containers.forEach(function(container){
      if (!container) return;
      var items = Array.prototype.slice.call(container.querySelectorAll('[data-inv-item]'));
      var visible = 0;
      items.forEach(function(el){
        var st = el.getAttribute('data-status');
        var needs = el.getAttribute('data-needs') === '1';
        var hay = (el.getAttribute('data-search') || '').toLowerCase();
        var matchF = filter === 'all'
          || (filter === 'needs_action' && needs)
          || (filter === 'overdue' && (st === 'overdue' || st === 'missed_promise'))
          || st === filter;
        var matchQ = !q || hay.indexOf(q) !== -1;
        var show = matchF && matchQ;
        el.style.display = show ? '' : 'none';
        if (show) visible++;
      });
      items.sort(function(a, b){
        if (sortBy === 'amount_desc') return Number(b.getAttribute('data-amount')) - Number(a.getAttribute('data-amount'));
        if (sortBy === 'amount_asc') return Number(a.getAttribute('data-amount')) - Number(b.getAttribute('data-amount'));
        if (sortBy === 'due_asc') return String(a.getAttribute('data-due')).localeCompare(String(b.getAttribute('data-due')));
        if (sortBy === 'client_asc') return String(a.getAttribute('data-client')).localeCompare(String(b.getAttribute('data-client')));
        if (sortBy === 'newest') return String(b.getAttribute('data-created')).localeCompare(String(a.getAttribute('data-created')));
        return Number(b.getAttribute('data-priority')) - Number(a.getAttribute('data-priority'));
      });
      items.forEach(function(el){ container.appendChild(el); });
      var noRes = document.getElementById('inv-no-results');
      if (noRes && container.id === 'inv-tbody') noRes.classList.toggle('hidden', visible > 0 || items.length === 0);
    });
  }

  var searchInput = document.getElementById('inv-search');
  if (searchInput) searchInput.addEventListener('input', applyFilters);
  var sortSelect = document.getElementById('inv-sort');
  if (sortSelect) sortSelect.addEventListener('change', applyFilters);

  // Keyboard shortcuts
  document.addEventListener('keydown', function(e){
    if (e.key === 'Escape') {
      document.querySelectorAll('.modal-backdrop.open').forEach(function(m){ m.classList.remove('open'); });
    }
    if (e.key === '/' && document.activeElement && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) {
      if (searchInput) { e.preventDefault(); switchView('invoices'); searchInput.focus(); }
    }
  });

  // Loading state on form submit
  document.addEventListener('submit', function(e){
    var form = e.target;
    var btn = form.querySelector('button[type="submit"]:not([data-confirm]), button:not([type]):not([data-confirm])');
    if (btn && !btn.disabled) {
      btn.setAttribute('data-submitting', '1');
      setTimeout(function(){ btn.disabled = true; }, 10);
    }
  });
})();
`;

function layout({ title, body, cspNonce = '', bodyClass = '' }) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow">
<title>${esc(title)}</title>
<script nonce="${esc(cspNonce)}">${THEME_INIT_JS}</script>
<style>${CSS}</style>
</head>
<body class="${esc(bodyClass)}">
${body}
<div id="pn-toast" class="toast" role="status" aria-live="polite"></div>
<script nonce="${esc(cspNonce)}">${CLIENT_JS}</script>
</body>
</html>`;
}

function confirmModal() {
  return `<div id="confirm-modal" class="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="confirm-title">
  <div class="modal modal-sm">
    <div class="modal-head"><h3 id="confirm-title" class="card-title">Please confirm</h3><button type="button" class="btn btn-ghost btn-sm" data-close-modal aria-label="Close">Close</button></div>
    <div class="modal-body"><p id="confirm-msg" class="muted" style="font-size:13.5px"></p></div>
    <div class="modal-foot">
      <button type="button" class="btn" data-close-modal>Cancel</button>
      <button type="button" id="confirm-ok" class="btn btn-danger">Confirm</button>
    </div>
  </div>
</div>`;
}

function statusBadge(inv, tz) {
  const k = statusKey(inv, tz);
  return `<span class="badge b-${esc(k)}">${esc(statusLabel(inv, tz))}</span>`;
}

function themeButton() {
  return `<button type="button" class="btn btn-ghost btn-icon" data-theme-toggle title="Toggle light/dark mode" aria-label="Toggle light or dark mode"><span class="icon-moon">${ICON.moon}</span><span class="icon-sun">${ICON.sun}</span></button>`;
}

const NOTICE_MAP = {
  created: ['ok', 'Invoice created. Share the client link whenever you are ready.'],
  saved: ['ok', 'Changes saved.'],
  deleted: ['ok', 'Invoice deleted permanently.'],
  paid: ['ok', 'Marked paid manually. Note: PayNudge does not verify bank transfers automatically.'],
  unpaid: ['info', 'Invoice reopened as unpaid.'],
  rejected: ['warn', 'Client payment claim rejected. Payment buttons are restored on the client page.'],
  published: ['ok', 'Invoice published. The client payment page is now active.'],
  samples_loaded: ['ok', 'Loaded 7 fictional sample invoices across every status state.'],
  settings_saved: ['ok', 'Workspace settings updated.'],
  claimed: ['warn', 'Payment marked as reported. Waiting for manual confirmation from the sender.'],
  already_claimed: ['warn', 'This invoice is already waiting for manual confirmation.'],
  promised: ['info', 'Payment date shared with the sender.'],
  invalid_date: ['err', 'Please choose a valid date today or in the future.'],
  rate_limited: ['err', 'Too many requests. Please wait a moment and try again.']
};

function renderNotice(noticeKey, errorMsg) {
  if (errorMsg) return `<div class="banner banner-err" role="alert">${ICON.alert}<span>${esc(errorMsg)}</span></div>`;
  if (!noticeKey || !Object.hasOwn(NOTICE_MAP, noticeKey)) return '';
  const [tone, text] = NOTICE_MAP[noticeKey];
  return `<div class="banner banner-${tone}" role="status"><span>${esc(text)}</span></div>`;
}

function priorityScore(inv, tz) {
  if (inv.paid) return -1e6;
  if (inv.draft) return -5e5;
  if (inv.claimed) return 1e6;
  const k = statusKey(inv, tz);
  if (k === 'missed_promise') return 5e5 + Math.max(0, daysLate(inv, tz));
  if (k === 'overdue') return 1e4 + daysLate(inv, tz);
  if (k === 'due_today') return 5000;
  if (k === 'promised') return 1000;
  return -Math.abs(daysLate(inv, tz));
}

function invoiceFormFields(inv = {}, defaultUpi = '', defaultBusiness = '', today = '') {
  return `
    <div class="form-grid">
      <div class="field"><label>Client name *</label><input class="input" name="client" value="${esc(inv.client || '')}" placeholder="Acme Technologies" required></div>
      <div class="field"><label>Amount (INR) *</label><input class="input num" name="amount" type="number" step="0.01" min="1" value="${esc(inv.amount || '')}" placeholder="15000" required></div>
    </div>
    <div class="form-grid">
      <div class="field"><label>Due date *</label><input class="input" name="due_date" type="date" value="${esc(inv.due_date || today)}" required></div>
      <div class="field"><label>UPI ID *</label><input class="input mono" name="upi_id" value="${esc(inv.upi_id || defaultUpi || '')}" placeholder="name@okaxis" required></div>
    </div>
    <div class="form-grid">
      <div class="field"><label>Client WhatsApp phone</label><input class="input" name="phone" value="${esc(inv.phone || '')}" placeholder="9876543210 or +91…"><span class="form-hint">Leave blank to clear. 10-digit numbers default to +91.</span></div>
      <div class="field"><label>Sender business name</label><input class="input" name="business_name" value="${esc(inv.business_name || defaultBusiness || '')}" placeholder="Your studio or name"></div>
    </div>
    <div class="field"><label>Deliverables / work summary *</label><textarea class="textarea" name="work" rows="3" placeholder="Website redesign — design, build, and launch QA" required>${esc(inv.work || '')}</textarea></div>
    <details class="panel" style="margin:10px 0 12px"${inv.upcoming || inv.due_today ? ' open' : ''}>
      <summary>Reminder messages (5-stage schedule)</summary>
      <div class="panel-body">
        <div class="field"><label>Upcoming reminder (before due date)</label><textarea class="textarea" name="upcoming" rows="2" placeholder="Optional — neutral date-accurate message used if blank">${esc(inv.upcoming || '')}</textarea></div>
        <div class="field"><label>Due today reminder (on due date)</label><textarea class="textarea" name="due_today" rows="2" placeholder="Optional — neutral date-accurate message used if blank">${esc(inv.due_today || '')}</textarea></div>
        <div class="field"><label>First overdue reminder (1–7 days overdue) *</label><textarea class="textarea" name="friendly" rows="2" required>${esc(inv.friendly || 'Hi, following up gently on this invoice — please let us know if you need any details to process it.')}</textarea></div>
        <div class="field"><label>Firm reminder (8–14 days overdue) *</label><textarea class="textarea" name="firm" rows="2" required>${esc(inv.firm || 'This invoice is now over a week overdue. Please share a confirmed payment date.')}</textarea></div>
        <div class="field"><label>Final reminder (15+ days overdue) *</label><textarea class="textarea" name="final" rows="2" required>${esc(inv.final || 'Final reminder: this invoice is significantly overdue. Please settle via UPI as soon as possible.')}</textarea></div>
      </div>
    </details>
    <div class="field"><label>Internal notes (never shown to client)</label><textarea class="textarea" name="notes" rows="2" placeholder="Accounts contact, PO number, context…">${esc(inv.notes || '')}</textarea></div>
    <label class="checkbox-row"><input type="checkbox" name="draft" value="1"${inv.draft ? ' checked' : ''}> Save as draft (client payment page stays inactive until published)</label>
  `;
}

// LANDING PAGE
function landingPage({ cspNonce }) {
  const body = `
  <header class="landing-nav">
    <a class="brand" href="/">${ICON.logo}<span>PayNudge</span></a>
    <div style="display:flex;align-items:center;gap:8px">
      ${themeButton()}
      <form method="post" action="/new" style="display:inline"><button type="submit" class="btn btn-primary">Open workspace</button></form>
    </div>
  </header>

  <main class="landing-wrap">
    <section class="hero">
      <div>
        <span class="pill-tag">Remote MCP · Zero AI inside PayNudge</span>
        <h1>Claude creates the invoice. PayNudge makes sure you get paid.</h1>
        <p class="hero-sub">Built for freelancers, consultants, and small agencies. Tell Claude what you delivered over MCP — PayNudge persists the invoice, hosts the client UPI portal, stages date-accurate reminders, and tracks opens, promises, and manual confirmations.</p>
        <div class="hero-cta">
          <form method="post" action="/new"><button type="submit" class="btn btn-primary btn-lg">Create free workspace</button></form>
          <a class="btn btn-lg" href="#how-it-works">How it works</a>
        </div>
        <p class="xs dim" style="margin-top:12px">No login required — your private workspace URL is your secret key. Keep it safe.</p>
      </div>

      <div class="preview-frame" aria-label="Sample PayNudge ledger preview">
        <div class="preview-bar">
          <span class="mono">paynudge / ledger</span>
          <span class="badge b-neutral">Sample view</span>
        </div>
        <div class="preview-body">
          <div class="preview-kpis">
            <div class="preview-kpi"><div class="lbl">Outstanding</div><div class="val">₹1,79,500</div></div>
            <div class="preview-kpi"><div class="lbl">Overdue</div><div class="val" style="color:var(--overdue-fg)">₹42,000</div></div>
            <div class="preview-kpi"><div class="lbl">Collection</div><div class="val" style="color:var(--paid-fg)">12%</div></div>
          </div>
          <div class="preview-row">
            <div><strong style="font-size:13px">Deccan Logistics</strong><div class="xs muted mono">PN-0002 · UTR reported</div></div>
            <span class="badge b-claimed">Claimed</span>
            <strong class="num">₹28,500</strong>
          </div>
          <div class="preview-row">
            <div><strong style="font-size:13px">Kaveri Design Labs</strong><div class="xs muted mono">PN-0001 · 18d overdue</div></div>
            <span class="badge b-overdue">Final stage</span>
            <strong class="num">₹42,000</strong>
          </div>
          <div class="preview-row">
            <div><strong style="font-size:13px">Northstar Analytics</strong><div class="xs muted mono">PN-0003 · Promised</div></div>
            <span class="badge b-promised">Promised</span>
            <strong class="num">₹55,000</strong>
          </div>
          <div class="preview-row">
            <div><strong style="font-size:13px">Banyan Cloud</strong><div class="xs muted mono">PN-0006 · Confirmed</div></div>
            <span class="badge b-paid">Paid</span>
            <strong class="num">₹24,000</strong>
          </div>
        </div>
      </div>
    </section>

    <section id="how-it-works" style="padding-top:16px">
      <h2 style="font-size:18px;margin-bottom:4px">How the workflow runs</h2>
      <p class="muted small">Three steps from finished work to reconciled cash, without leaving Claude for drafting.</p>
      <div class="steps-grid">
        <div class="card card-pad">
          <div class="step-num">01 / CONNECT</div>
          <h3 style="font-size:14.5px;margin-bottom:6px">Add PayNudge to Claude</h3>
          <p class="muted small">Paste your private workspace MCP URL into Claude’s custom connectors. Ask Claude to invoice a client in plain English.</p>
        </div>
        <div class="card card-pad">
          <div class="step-num">02 / SHARE</div>
          <h3 style="font-size:14.5px;margin-bottom:6px">Send a calm UPI portal</h3>
          <p class="muted small">Every invoice gets a mobile-ready link with UPI deep link, date-accurate reminders, promise date picker, and UTR reporting.</p>
        </div>
        <div class="card card-pad">
          <div class="step-num">03 / TRACK</div>
          <h3 style="font-size:14.5px;margin-bottom:6px">Confirm payments honestly</h3>
          <p class="muted small">Review opens, promised dates, and unverified client claims in one ledger. Only you confirm money once it hits your bank.</p>
        </div>
      </div>
    </section>

    <section class="compare-grid">
      <div class="card card-pad">
        <h3 style="font-size:14.5px">What Claude does (in your account)</h3>
        <ul class="clean-list">
          <li><span class="dot"></span>Parses natural-language invoice requests</li>
          <li><span class="dot"></span>Drafts deliverables and tailored reminder tones</li>
          <li><span class="dot"></span>Calls <code>create_invoice</code>, <code>list_invoices</code>, and <code>update_invoice</code> via MCP</li>
          <li><span class="dot"></span>Helps prioritize whom to follow up with</li>
        </ul>
      </div>
      <div class="card card-pad">
        <h3 style="font-size:14.5px">What PayNudge does (zero AI inside)</h3>
        <ul class="clean-list">
          <li><span class="dot"></span>Persists workspaces, invoices, and audit history</li>
          <li><span class="dot"></span>Enforces 5 date-accurate reminder stages in your timezone</li>
          <li><span class="dot"></span>Hosts trustworthy client payment pages with UPI links</li>
          <li><span class="dot"></span>Tracks opens, promises, and manual confirmations — never fakes verification</li>
        </ul>
      </div>
    </section>
  </main>

  <footer class="landing-footer">
    <span>PayNudge · No AI SDKs, no API keys, no model calls inside this app.</span>
    <span>Honest note: UPI links cannot auto-verify payments, and reminders are sent manually via WhatsApp/link.</span>
  </footer>`;
  return layout({ title: 'PayNudge — Claude creates the invoice. PayNudge makes sure you get paid.', body, cspNonce });
}

function agingChartHtml(m) {
  const segments = [
    { key: 'Collected', val: m.aging.collected, color: 'var(--paid-fg)' },
    { key: 'Upcoming', val: m.aging.upcoming, color: 'var(--pending-fg)' },
    { key: 'Due today', val: m.aging.dueToday, color: 'var(--due-fg)' },
    { key: 'Promised', val: m.aging.promised, color: 'var(--promised-fg)' },
    { key: 'Reported paid', val: m.aging.claimed, color: 'var(--claimed-fg)' },
    { key: 'Overdue 1–7d', val: m.aging.overdue1_7, color: '#d45d59' },
    { key: 'Overdue 8–14d', val: m.aging.overdue8_14, color: '#b53834' },
    { key: 'Overdue 15+d', val: m.aging.overdue15, color: 'var(--overdue-fg)' }
  ];
  const total = segments.reduce((s, x) => s + x.val, 0);
  if (!total) {
    return `<div class="muted small" style="padding:16px 0">No active invoice amounts yet. Create an invoice or load sample data to see the aging breakdown.</div>`;
  }
  const bars = segments.filter(s => s.val > 0).map(s => {
    const pct = Math.max(1.5, (s.val / total) * 100);
    return `<div class="aging-seg" style="width:${pct.toFixed(2)}%;background:${s.color}" title="${esc(s.key)}: ${esc(inr(s.val))}"></div>`;
  }).join('');
  const legend = segments.filter(s => s.val > 0).map(s => `
    <div class="legend-row">
      <span style="display:flex;align-items:center;gap:7px;color:var(--muted)"><span class="legend-dot" style="background:${s.color}"></span>${esc(s.key)}</span>
      <strong class="num">${esc(inr(s.val))}</strong>
    </div>`).join('');
  return `<div class="aging-bar" role="img" aria-label="Invoice aging and status breakdown">${bars}</div>
    <div class="aging-legend">${legend}</div>`;
}

function collectionRingSvg(rate) {
  const r = 34, c = 2 * Math.PI * r;
  const pct = Math.max(0, Math.min(100, rate));
  const offset = c - (pct / 100) * c;
  return `<svg width="90" height="90" viewBox="0 0 90 90" aria-label="Collection rate ${pct}%">
    <circle cx="45" cy="45" r="${r}" fill="none" stroke="var(--border)" stroke-width="8"/>
    <circle cx="45" cy="45" r="${r}" fill="none" stroke="var(--brand)" stroke-width="8" stroke-linecap="round"
      stroke-dasharray="${c.toFixed(1)}" stroke-dashoffset="${offset.toFixed(1)}" transform="rotate(-90 45 45)"/>
    <text x="45" y="49" text-anchor="middle" font-size="16" font-weight="600" fill="var(--ink)" style="font-variant-numeric:tabular-nums">${pct}%</text>
  </svg>`;
}

// DASHBOARD
function dashboardPage({ db, key, base, cspNonce, notice = '', error = '' }) {
  const space = getSpaceMeta(db, key);
  const tz = space.timezone;
  const today = todayInTz(tz);
  const list = Object.values(db.invoices)
    .filter(i => i.space === key)
    .sort((a, b) => priorityScore(b, tz) - priorityScore(a, tz));
  const m = computeMetrics(list, tz);
  const recent = getRecentActivity(list, 7);
  const mcpUrl = `${base}/mcp/${key}`;
  const mcpSeen = space.mcp?.lastCallAt;
  const needsActionCount = m.overdueCount + m.claimedCount + m.dueTodayCount;
  const workspaceTitle = space.businessName || 'PayNudge Workspace';

  const rowHtml = i => {
    const k = statusKey(i, tz);
    const num = invoiceNumber(i);
    const link = `${base}/i/${i.id}`;
    const detail = `/d/${key}/invoices/${i.id}`;
    const wa = buildWhatsappUrl(i, base, tz);
    const needs = k === 'claimed' || k === 'overdue' || k === 'missed_promise' || k === 'due_today';
    const rem = resolveReminder(i, tz);
    const searchHay = `${num} ${i.client} ${i.work} ${i.upi_id} ${statusLabel(i, tz)}`;
    return `<tr data-inv-item data-status="${esc(k)}" data-needs="${needs ? '1' : '0'}" data-amount="${Number(i.amount)}" data-due="${esc(i.due_date)}" data-client="${esc(i.client)}" data-created="${esc(i.created_at || '')}" data-priority="${priorityScore(i, tz)}" data-search="${esc(searchHay)}">
      <td>
        <div class="client-cell">
          <a class="client-name" href="${esc(detail)}">${esc(i.client)}</a>
          <span class="xs muted mono">${esc(num)}${i.sample ? ' · sample' : ''}${rem.warning ? ' · reminder adjusted' : ''}</span>
        </div>
      </td>
      <td>${statusBadge(i, tz)}</td>
      <td class="num">
        <div>${esc(formatShortDate(i.due_date))}</div>
        <div class="xs dim">${esc(relativeDueText(i, tz))}</div>
      </td>
      <td class="num muted">${Number(i.views || 0)}</td>
      <td class="right num"><strong>${esc(inr(i.amount))}</strong></td>
      <td>
        <div class="row-actions">
          <button type="button" class="btn btn-sm btn-ghost" data-copy="${esc(link)}" data-copy-label="Client link copied" title="Copy client link">Copy link</button>
          ${!i.paid && !i.draft ? `<a class="btn btn-sm btn-ghost" href="${esc(safeHref(wa))}" target="_blank" rel="noopener noreferrer" title="Open WhatsApp draft">WhatsApp</a>` : ''}
          ${i.claimed ? `<form method="post" action="/d/${key}/${i.id}/paid" style="display:inline"><button type="submit" class="btn btn-sm btn-primary">Confirm</button></form>`
            : `<a class="btn btn-sm" href="${esc(detail)}">Open</a>`}
        </div>
      </td>
    </tr>`;
  };

  const mobileCardHtml = i => {
    const k = statusKey(i, tz);
    const num = invoiceNumber(i);
    const link = `${base}/i/${i.id}`;
    const detail = `/d/${key}/invoices/${i.id}`;
    const wa = buildWhatsappUrl(i, base, tz);
    const needs = k === 'claimed' || k === 'overdue' || k === 'missed_promise' || k === 'due_today';
    const searchHay = `${num} ${i.client} ${i.work} ${i.upi_id} ${statusLabel(i, tz)}`;
    return `<div class="m-card" data-inv-item data-status="${esc(k)}" data-needs="${needs ? '1' : '0'}" data-amount="${Number(i.amount)}" data-due="${esc(i.due_date)}" data-client="${esc(i.client)}" data-created="${esc(i.created_at || '')}" data-priority="${priorityScore(i, tz)}" data-search="${esc(searchHay)}">
      <div class="m-card-top">
        <div>
          <a class="client-name" href="${esc(detail)}">${esc(i.client)}</a>
          <div class="xs muted mono">${esc(num)} · ${esc(formatShortDate(i.due_date))}</div>
        </div>
        <strong class="num" style="font-size:15px">${esc(inr(i.amount))}</strong>
      </div>
      <div class="m-card-meta">
        ${statusBadge(i, tz)}
        <span>${Number(i.views || 0)} ${Number(i.views || 0) === 1 ? 'view' : 'views'}</span>
      </div>
      <div class="m-card-actions">
        <a class="btn btn-sm" href="${esc(detail)}">Details</a>
        <button type="button" class="btn btn-sm" data-copy="${esc(link)}" data-copy-label="Client link copied">Copy link</button>
        ${!i.paid && !i.draft ? `<a class="btn btn-sm" href="${esc(safeHref(wa))}" target="_blank" rel="noopener noreferrer">WhatsApp</a>` : ''}
        ${i.claimed ? `<form method="post" action="/d/${key}/${i.id}/paid" style="display:inline"><button type="submit" class="btn btn-sm btn-primary">Confirm paid</button></form>` : ''}
      </div>
    </div>`;
  };

  const navButtons = `
    <button type="button" class="nav-item active" data-view="overview">${ICON.home}<span>Overview</span></button>
    <button type="button" class="nav-item" data-view="invoices">${ICON.file}<span>Invoices</span><span class="nav-count">${m.totalInvoices}</span></button>
    <button type="button" class="nav-item" data-view="connect">${ICON.plug}<span>Connect Claude</span></button>
    <button type="button" class="nav-item" data-view="settings">${ICON.settings}<span>Settings</span></button>
  `;

  const examplePrompts = [
    'Create an invoice for Acme Technologies worth ₹15,000, due on January 15, for a brand audit. My UPI is studio@okaxis.',
    'List all overdue or promised invoices and tell me whom I should follow up with today.',
    'Mark the invoice for Banyan Cloud as paid — the transfer just arrived in my bank account.'
  ];

  const body = `
  <div class="mobile-bar no-print">
    <a class="brand" href="/d/${key}">${ICON.logo}<span>PayNudge</span></a>
    <div style="display:flex;align-items:center;gap:6px">
      ${themeButton()}
      <button type="button" class="btn btn-primary btn-sm" data-open-modal="new-inv-modal">${ICON.plus}<span>New</span></button>
    </div>
  </div>
  <nav class="mobile-tabs no-print" aria-label="Workspace navigation">
    <button type="button" class="pill-btn active" data-view="overview">Overview</button>
    <button type="button" class="pill-btn" data-view="invoices">Invoices (${m.totalInvoices})</button>
    <button type="button" class="pill-btn" data-view="connect">Claude MCP</button>
    <button type="button" class="pill-btn" data-view="settings">Settings</button>
  </nav>

  <div class="app-shell">
    <aside class="sidebar no-print">
      <a class="brand" href="/d/${key}">${ICON.logo}<span>PayNudge</span></a>
      <nav class="side-nav" aria-label="Sidebar">${navButtons}</nav>
      <div class="side-footer">
        <div class="xs muted" style="display:flex;align-items:center;gap:7px;padding:4px 8px">
          <span class="mcp-status-dot ${mcpSeen ? 'on' : 'off'}"></span>
          <span>${mcpSeen ? 'MCP active' : 'MCP not yet seen'}</span>
        </div>
        <div style="display:flex;align-items:center;justify-content:space-between;padding:0 4px">
          <button type="button" class="btn btn-ghost btn-sm" data-copy="${esc(base + '/d/' + key)}" data-copy-label="Workspace link copied">${ICON.copy}<span>Copy link</span></button>
          ${themeButton()}
        </div>
      </div>
    </aside>

    <main class="main-area">
      <div class="page-head">
        <div>
          <h1>${esc(workspaceTitle)}</h1>
          <p class="small muted">${esc(today)} (${esc(tz)}) · ${mcpSeen ? `Last MCP call: ${esc(formatDateTimeTz(mcpSeen, tz))}` : 'No MCP requests received yet'}</p>
        </div>
        <div class="page-actions">
          ${m.totalInvoices === 0 ? `<form method="post" action="/d/${key}/sample" style="display:inline"><button type="submit" class="btn">${ICON.layers}<span>Load sample data</span></button></form>` : ''}
          <button type="button" class="btn" data-copy="${esc(mcpUrl)}" data-copy-label="MCP URL copied">${ICON.copy}<span>Copy MCP URL</span></button>
          <button type="button" class="btn btn-primary" data-open-modal="new-inv-modal">${ICON.plus}<span>New invoice</span></button>
        </div>
      </div>

      ${renderNotice(notice, error)}

      <!-- OVERVIEW VIEW -->
      <section id="view-overview" class="view-pane active">
        <div class="kpi-grid">
          <div class="kpi-card">
            <div class="kpi-label"><span>Total outstanding</span><span>${m.openCount} open</span></div>
            <div class="kpi-val">${esc(inr(m.totalOutstanding))}</div>
            <div class="kpi-sub">${m.draftCount ? `${m.draftCount} draft excluded` : 'Active receivables'}</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-label"><span>Total overdue</span><span style="color:${m.overdueCount ? 'var(--overdue-fg)' : 'var(--dim)'}">${m.overdueCount} inv.</span></div>
            <div class="kpi-val" style="color:${m.overdueCount ? 'var(--overdue-fg)' : 'var(--ink)'}">${esc(inr(m.totalOverdue))}</div>
            <div class="kpi-sub">${m.overdueShare}% of outstanding</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-label"><span>Total collected</span><span>${m.paidCount} paid</span></div>
            <div class="kpi-val" style="color:var(--paid-fg)">${esc(inr(m.totalCollected))}</div>
            <div class="kpi-sub">Manually confirmed</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-label"><span>Collection rate</span><span class="num">${m.collectionRate}%</span></div>
            <div class="kpi-val">${m.collectionRate}%</div>
            <div class="progress-track"><div class="progress-fill" style="width:${m.collectionRate}%"></div></div>
          </div>
          <div class="kpi-card">
            <div class="kpi-label"><span>Awaiting confirmation</span></div>
            <div class="kpi-val" style="color:${m.claimedCount ? 'var(--claimed-fg)' : 'var(--ink)'}">${m.claimedCount}</div>
            <div class="kpi-sub">${m.claimedCount ? `${esc(inr(m.totalClaimed))} unverified` : 'No pending claims'}</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-label"><span>Upcoming deadlines</span></div>
            <div class="kpi-val">${m.upcoming7Count}</div>
            <div class="kpi-sub">Due today or next 7 days</div>
          </div>
        </div>

        <div class="dash-grid">
          <div class="card card-pad">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px">
              <h2 class="card-title">Receivables & aging breakdown</h2>
              <span class="xs dim num">${esc(inr(m.totalBilled))} total billed</span>
            </div>
            ${agingChartHtml(m)}
          </div>
          <div class="card card-pad" style="display:flex;align-items:center;justify-content:space-between;gap:16px">
            <div>
              <h2 class="card-title" style="margin-bottom:6px">Collection health</h2>
              <p class="small muted">${m.paidCount} of ${m.activeCount} active invoices confirmed paid.</p>
              <div class="small" style="margin-top:10px;display:flex;flex-direction:column;gap:4px">
                <span><strong class="num">${needsActionCount}</strong> need attention now</span>
                <span class="muted"><strong class="num">${m.promisedCount}</strong> payment ${m.promisedCount === 1 ? 'date' : 'dates'} promised</span>
              </div>
            </div>
            ${collectionRingSvg(m.collectionRate)}
          </div>
        </div>

        <div class="dash-sub-grid">
          <div class="card">
            <div class="card-head"><h2 class="card-title">Upcoming deadlines (7 days)</h2><button type="button" class="btn btn-ghost btn-sm" data-view="invoices">View all</button></div>
            <div class="feed-list">
              ${m.upcoming7.length ? m.upcoming7.slice(0, 5).map(i => `
                <div class="feed-item">
                  <div>
                    <a class="client-name" href="/d/${key}/invoices/${i.id}">${esc(i.client)}</a>
                    <div class="xs muted mono">${esc(invoiceNumber(i))} · ${esc(relativeDueText(i, tz))}</div>
                  </div>
                  <strong class="num">${esc(inr(i.amount))}</strong>
                </div>`).join('')
              : `<div class="muted small" style="padding:18px">No invoices due in the next 7 days.</div>`}
            </div>
          </div>

          <div class="card">
            <div class="card-head"><h2 class="card-title">Recent activity</h2><span class="xs dim">Latest 7 events</span></div>
            <div class="feed-list">
              ${recent.length ? recent.map(ev => `
                <div class="feed-item">
                  <div>
                    <div><span class="actor-tag">${esc(ev.actor)}</span> <a href="/d/${key}/invoices/${ev.invoiceId}" style="font-weight:500">${esc(ev.client)}</a></div>
                    <div class="xs muted" style="margin-top:2px">${esc(ev.text)}</div>
                  </div>
                  <span class="xs dim num" style="white-space:nowrap">${esc(ev.date)}</span>
                </div>`).join('')
              : `<div class="muted small" style="padding:18px">Activity will appear here once you create or share an invoice.</div>`}
            </div>
          </div>
        </div>

        ${list.length === 0 ? `
          <div class="card empty">
            <h3>Your ledger is ready</h3>
            <p>Connect Claude over MCP to create invoices by prompt, create one manually, or load 7 fictional sample invoices to explore every state.</p>
            <div style="display:flex;flex-wrap:wrap;gap:8px;justify-content:center">
              <button type="button" class="btn btn-primary" data-view="connect">Connect Claude</button>
              <form method="post" action="/d/${key}/sample" style="display:inline"><button type="submit" class="btn">Load sample data</button></form>
              <button type="button" class="btn" data-open-modal="new-inv-modal">Create invoice</button>
            </div>
          </div>`
        : `<div class="card">
            <div class="card-head"><h2 class="card-title">Priority queue</h2><button type="button" class="btn btn-ghost btn-sm" data-view="invoices">Manage all (${m.totalInvoices})</button></div>
            <div class="table-wrap">
              <table class="inv-table">
                <thead><tr><th>Client / Invoice</th><th>Status</th><th>Due date</th><th>Views</th><th class="right">Amount</th><th class="right">Actions</th></tr></thead>
                <tbody>${list.slice(0, 6).map(rowHtml).join('')}</tbody>
              </table>
            </div>
            <div class="mobile-cards">${list.slice(0, 6).map(mobileCardHtml).join('')}</div>
          </div>`}
      </section>

      <!-- INVOICES VIEW -->
      <section id="view-invoices" class="view-pane">
        <div class="card">
          <div class="toolbar">
            <div class="search-wrap">
              ${ICON.search}
              <input id="inv-search" class="input" type="search" placeholder="Search client, #, deliverable… (/)" aria-label="Search invoices">
            </div>
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
              <select id="inv-sort" class="select" style="width:auto;height:32px;padding:4px 10px;font-size:12.5px" aria-label="Sort invoices">
                <option value="priority">Sort: Priority</option>
                <option value="due_asc">Due date (oldest first)</option>
                <option value="amount_desc">Amount (high to low)</option>
                <option value="amount_asc">Amount (low to high)</option>
                <option value="client_asc">Client (A–Z)</option>
                <option value="newest">Recently created</option>
              </select>
            </div>
          </div>
          <div class="toolbar" style="background:var(--surface)">
            <div class="filter-pills" role="group" aria-label="Filter invoices by status">
              <button type="button" class="pill-btn active" data-filter="all">All (${m.totalInvoices})</button>
              <button type="button" class="pill-btn" data-filter="needs_action">Needs action (${needsActionCount})</button>
              <button type="button" class="pill-btn" data-filter="overdue">Overdue (${m.overdueCount})</button>
              <button type="button" class="pill-btn" data-filter="claimed">Claimed (${m.claimedCount})</button>
              <button type="button" class="pill-btn" data-filter="promised">Promised (${m.promisedCount})</button>
              <button type="button" class="pill-btn" data-filter="due_today">Due today (${m.dueTodayCount})</button>
              <button type="button" class="pill-btn" data-filter="pending">Upcoming (${m.pendingCount})</button>
              <button type="button" class="pill-btn" data-filter="draft">Draft (${m.draftCount})</button>
              <button type="button" class="pill-btn" data-filter="paid">Paid (${m.paidCount})</button>
            </div>
          </div>

          ${list.length === 0 ? `<div class="empty"><h3>No invoices yet</h3><p>Ask Claude to invoice a client, create one manually, or load sample data.</p><form method="post" action="/d/${key}/sample" style="display:inline"><button type="submit" class="btn">Load sample data</button></form></div>` : `
          <div class="table-wrap">
            <table class="inv-table">
              <thead><tr><th>Client / Invoice</th><th>Status</th><th>Due date</th><th>Views</th><th class="right">Amount</th><th class="right">Actions</th></tr></thead>
              <tbody id="inv-tbody">${list.map(rowHtml).join('')}</tbody>
            </table>
          </div>
          <div class="mobile-cards" id="inv-mcards">${list.map(mobileCardHtml).join('')}</div>
          <div id="inv-no-results" class="empty hidden"><h3>No matching invoices</h3><p>Try clearing the search box or switching status filters.</p></div>`}
        </div>
      </section>

      <!-- CONNECT CLAUDE VIEW -->
      <section id="view-connect" class="view-pane">
        <div class="dash-grid">
          <div class="card card-pad">
            <h2 class="card-title" style="font-size:15px;margin-bottom:6px">Connect Claude via remote MCP</h2>
            <p class="small muted" style="margin-bottom:14px">PayNudge has zero AI inside it. Claude handles reasoning and writing in your own account, and calls this workspace over MCP.</p>

            <div class="field">
              <label>Your private MCP connector URL (keep confidential)</label>
              <div class="url-box">
                <span class="mono">${esc(mcpUrl)}</span>
                <button type="button" class="btn btn-sm btn-primary" data-copy="${esc(mcpUrl)}" data-copy-label="MCP URL copied">${ICON.copy}<span>Copy</span></button>
              </div>
            </div>

            <div style="margin:18px 0">
              <h3 style="font-size:13.5px;margin-bottom:8px">Setup steps</h3>
              <ol class="small muted" style="padding-left:18px;margin:0;display:flex;flex-direction:column;gap:6px">
                <li>Open Claude → <strong>Settings</strong> → <strong>Connectors</strong>.</li>
                <li>Click <strong>Add custom connector</strong> and paste the MCP URL above.</li>
                <li>Save, open a new Claude chat, and try one of the prompts below.</li>
              </ol>
            </div>

            <h3 style="font-size:13.5px;margin-bottom:8px">Example prompts</h3>
            ${examplePrompts.map(p => `
              <div class="prompt-card">
                <span>“${esc(p)}”</span>
                <button type="button" class="btn btn-sm" data-copy="${esc(p)}" data-copy-label="Prompt copied">Copy</button>
              </div>`).join('')}
          </div>

          <div style="display:flex;flex-direction:column;gap:14px">
            <div class="card card-pad">
              <h3 class="card-title" style="margin-bottom:8px">Connection status (observed)</h3>
              ${mcpSeen
                ? `<div class="banner banner-ok" style="margin-bottom:8px"><span>MCP request received</span></div>
                   <div class="small muted">Last method: <code class="mono">${esc(space.mcp.lastMethod)}</code><br>Last seen: ${esc(formatDateTimeTz(mcpSeen, tz))}<br>Total calls: <strong class="num">${Number(space.mcp.callCount || 1)}</strong>${space.mcp.clientName ? `<br>Client: ${esc(space.mcp.clientName)}` : ''}</div>`
                : `<div class="banner" style="margin-bottom:8px;background:var(--subtle)"><span class="muted">Not yet connected — no MCP requests observed for this workspace yet.</span></div>
                   <p class="xs dim">This updates honestly only after Claude actually calls this workspace URL.</p>`}
            </div>

            <div class="card card-pad">
              <h3 class="card-title" style="margin-bottom:10px">Exposed MCP tools</h3>
              <div style="display:flex;flex-direction:column;gap:10px;font-size:12.5px">
                <div><code class="mono" style="font-weight:600;color:var(--brand)">create_invoice</code><div class="muted">Creates a live invoice or draft with reminder text and duplicate protection.</div></div>
                <div><code class="mono" style="font-weight:600;color:var(--brand)">list_invoices</code><div class="muted">Returns statuses, aging stage, opens, promises, and links (supports status &amp; query filters).</div></div>
                <div><code class="mono" style="font-weight:600;color:var(--brand)">update_invoice</code><div class="muted">Edits fields, publishes drafts, clears phone numbers, or manually marks paid/unpaid.</div></div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <!-- SETTINGS VIEW -->
      <section id="view-settings" class="view-pane">
        <div class="dash-grid">
          <div class="card card-pad">
            <h2 class="card-title" style="font-size:15px;margin-bottom:14px">Workspace settings</h2>
            <form method="post" action="/d/${key}/settings">
              <div class="field">
                <label>Business / sender name</label>
                <input class="input" name="business_name" value="${esc(space.businessName)}" placeholder="Shown on client invoice pages">
              </div>
              <div class="field">
                <label>Default UPI ID</label>
                <input class="input mono" name="default_upi" value="${esc(space.defaultUpi)}" placeholder="studio@okaxis">
                <span class="form-hint">Pre-fills the New Invoice form. Leave blank if you prefer not to set one.</span>
              </div>
              <div class="field">
                <label>Workspace timezone (controls due-today & overdue calculations)</label>
                <select class="select" name="timezone">
                  ${COMMON_TIMEZONES.map(t => `<option value="${esc(t)}"${t === tz ? ' selected' : ''}>${esc(t)}</option>`).join('')}
                </select>
              </div>
              <button type="submit" class="btn btn-primary">Save settings</button>
            </form>
          </div>

          <div style="display:flex;flex-direction:column;gap:14px">
            <div class="card card-pad">
              <h3 class="card-title" style="margin-bottom:8px">Data & demo controls</h3>
              <p class="small muted" style="margin-bottom:12px">Export a JSON backup of this workspace anytime, or load 7 clearly labeled fictional invoices for evaluation.</p>
              <div style="display:flex;flex-wrap:wrap;gap:8px">
                <a class="btn" href="/d/${key}/export">${ICON.download}<span>Export JSON</span></a>
                <form method="post" action="/d/${key}/sample" style="display:inline">
                  <button type="submit" class="btn" ${m.totalInvoices ? `data-confirm="This will add 7 fictional sample invoices to your workspace." data-confirm-title="Load sample data?" data-confirm-ok="Add samples"` : ''}>${ICON.layers}<span>Load sample data</span></button>
                </form>
              </div>
            </div>

            <div class="card card-pad">
              <h3 class="card-title" style="margin-bottom:6px">Workspace access</h3>
              <p class="small muted">Bookmark this page. Its address contains a 144-bit random secret key and is your workspace login — anyone with the URL can view and edit these invoices.</p>
            </div>
          </div>
        </div>
      </section>
    </main>
  </div>

  <!-- NEW INVOICE MODAL -->
  <div id="new-inv-modal" class="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="new-inv-title">
    <div class="modal">
      <div class="modal-head">
        <h2 id="new-inv-title" class="card-title" style="font-size:15px">Create invoice</h2>
        <button type="button" class="btn btn-ghost btn-sm" data-close-modal aria-label="Close">Close</button>
      </div>
      <form method="post" action="/d/${key}/create">
        <div class="modal-body">${invoiceFormFields({}, space.defaultUpi, space.businessName, today)}</div>
        <div class="modal-foot">
          <button type="button" class="btn" data-close-modal>Cancel</button>
          <button type="submit" class="btn btn-primary">Create invoice</button>
        </div>
      </form>
    </div>
  </div>
  ${confirmModal()}`;

  return layout({ title: `${workspaceTitle} — PayNudge`, body, cspNonce });
}

// INVOICE DETAIL PAGE
function invoiceDetailPage({ db, key, inv, base, cspNonce, notice = '', error = '' }) {
  const space = getSpaceMeta(db, key);
  const tz = space.timezone;
  const num = invoiceNumber(inv);
  const rem = resolveReminder(inv, tz);
  const clientLink = `${base}/i/${inv.id}`;
  const wa = buildWhatsappUrl(inv, base, tz);
  const events = getNormalizedEvents(inv).slice().reverse();
  const k = statusKey(inv, tz);

  const stageCards = STAGE_ORDER.map(sk => {
    const meta = STAGE_META[sk];
    const isActive = !inv.paid && !inv.draft && rem.stageKey === sk;
    const text = sk === 'upcoming' ? (inv.upcoming || '(Neutral date-accurate default)')
      : sk === 'due_today' ? (inv.due_today || '(Neutral date-accurate default)')
      : (inv[meta.field] || '(Not provided)');
    return `<div class="stage-item${isActive ? ' active' : ''}">
      <div class="stage-head">
        <span class="stage-name">${esc(meta.label)}</span>
        <span class="xs ${isActive ? '' : 'dim'}" style="font-weight:${isActive ? '600' : '400'}">${isActive ? 'ACTIVE · ' : ''}${esc(meta.range)}</span>
      </div>
      <p class="small muted pre">${esc(text)}</p>
    </div>`;
  }).join('');

  const body = `
  <div style="max-width:1100px;margin:0 auto;padding:22px 20px 64px">
    <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:18px" class="no-print">
      <a class="btn btn-ghost btn-sm" href="/d/${key}">${ICON.arrowLeft}<span>Back to dashboard</span></a>
      <div style="display:flex;align-items:center;gap:6px">${themeButton()}</div>
    </div>

    ${renderNotice(notice, error)}

    <div class="page-head">
      <div>
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:4px">
          <span class="mono xs muted">${esc(num)}</span>
          ${statusBadge(inv, tz)}
          ${inv.sample ? `<span class="badge b-neutral">Sample data</span>` : ''}
        </div>
        <h1 style="font-size:22px">${esc(inv.client)}</h1>
        <div class="num" style="font-size:28px;font-weight:600;letter-spacing:-0.03em;margin-top:4px">${esc(inr(inv.amount))}</div>
      </div>

      <div class="page-actions no-print">
        <a class="btn" href="${esc(clientLink)}?preview" target="_blank" rel="noopener noreferrer">${ICON.external}<span>Preview portal</span></a>
        <button type="button" class="btn" data-copy="${esc(clientLink)}" data-copy-label="Client link copied">${ICON.copy}<span>Copy link</span></button>
        ${!inv.paid && !inv.draft ? `<a class="btn" href="${esc(safeHref(wa))}" target="_blank" rel="noopener noreferrer">${ICON.msg}<span>WhatsApp draft</span></a>` : ''}
        ${inv.draft ? `<form method="post" action="/d/${key}/${inv.id}/publish" style="display:inline"><button type="submit" class="btn btn-primary">Publish invoice</button></form>` : ''}
        ${inv.claimed ? `
          <form method="post" action="/d/${key}/${inv.id}/paid" style="display:inline"><button type="submit" class="btn btn-primary">${ICON.check}<span>Confirm payment</span></button></form>
          <form method="post" action="/d/${key}/${inv.id}/reject" style="display:inline"><button type="submit" class="btn btn-danger" data-confirm="This will reject the client's payment report and restore payment buttons on their invoice link." data-confirm-title="Mark payment not received?" data-confirm-ok="Not received" data-confirm-danger="1">Not received</button></form>
        ` : inv.paid ? `
          <form method="post" action="/d/${key}/${inv.id}/paid" style="display:inline"><button type="submit" class="btn" data-confirm="Reopen this invoice as unpaid? The client payment page will accept payments again." data-confirm-title="Mark unpaid?" data-confirm-ok="Reopen invoice">Mark unpaid</button></form>
        ` : !inv.draft ? `
          <form method="post" action="/d/${key}/${inv.id}/paid" style="display:inline"><button type="submit" class="btn btn-primary">${ICON.check}<span>Mark paid</span></button></form>
        ` : ''}
        <form method="post" action="/d/${key}/${inv.id}/delete" style="display:inline">
          <button type="submit" class="btn btn-danger" data-confirm="Permanently delete ${esc(num)} (${esc(inv.client)})? This cannot be undone and the client link will return 404." data-confirm-title="Delete invoice?" data-confirm-ok="Delete permanently" data-confirm-danger="1">${ICON.trash}<span>Delete</span></button>
        </form>
      </div>
    </div>

    <div class="detail-grid">
      <div style="display:flex;flex-direction:column;gap:16px">
        <div class="card card-pad">
          <h2 class="card-title" style="margin-bottom:14px">Invoice details</h2>
          <div class="meta-grid" style="margin-bottom:16px">
            <div class="meta-item"><div class="lbl">Due date</div><div class="val num">${esc(formatShortDate(inv.due_date))} <span class="muted small">(${esc(relativeDueText(inv, tz))})</span></div></div>
            <div class="meta-item"><div class="lbl">UPI ID</div><div class="val mono">${esc(inv.upi_id)}</div></div>
            <div class="meta-item"><div class="lbl">Client WhatsApp</div><div class="val mono">${inv.phone ? esc('+' + inv.phone) : '<span class="dim">Not set</span>'}</div></div>
            <div class="meta-item"><div class="lbl">Portal opens</div><div class="val num">${Number(inv.views || 0)} ${Number(inv.views || 0) === 1 ? 'view' : 'views'}</div></div>
            ${inv.business_name ? `<div class="meta-item"><div class="lbl">Sender name</div><div class="val">${esc(inv.business_name)}</div></div>` : ''}
            ${inv.promise ? `<div class="meta-item"><div class="lbl">Promised date</div><div class="val num">${esc(formatShortDate(inv.promise))}</div></div>` : ''}
          </div>
          <div class="meta-item">
            <div class="lbl">Deliverables</div>
            <div class="val pre" style="margin-top:6px;padding:12px 14px;background:var(--subtle);border:1px solid var(--border);border-radius:var(--radius-sm)">${esc(inv.work)}</div>
          </div>
          ${inv.notes ? `<div class="meta-item" style="margin-top:14px"><div class="lbl">Internal notes</div><div class="val pre small muted" style="margin-top:4px">${esc(inv.notes)}</div></div>` : ''}
        </div>

        <div class="card card-pad">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:10px">
            <h2 class="card-title">Reminder schedule (5 stages)</h2>
            <button type="button" class="btn btn-sm" data-copy="${esc(rem.message)}" data-copy-label="Active reminder copied">${ICON.copy}<span>Copy active text</span></button>
          </div>
          ${rem.warning ? `<div class="banner banner-warn">${ICON.alert}<span>${esc(rem.warning)}</span></div>` : ''}
          <p class="xs dim" style="margin-bottom:12px">PayNudge never auto-sends reminders. It selects the right stage strictly from the due date (${esc(tz)}). Use WhatsApp draft or copy text to send manually.</p>
          ${stageCards}
        </div>

        <details class="panel"${error ? ' open' : ''}>
          <summary>Edit invoice</summary>
          <div class="panel-body">
            <form method="post" action="/d/${key}/${inv.id}/edit">
              ${invoiceFormFields(inv, space.defaultUpi, space.businessName, todayInTz(tz))}
              <button type="submit" class="btn btn-primary">Save changes</button>
            </form>
          </div>
        </details>
      </div>

      <div style="display:flex;flex-direction:column;gap:16px">
        <div class="card card-pad">
          <h2 class="card-title" style="margin-bottom:10px">Payment verification</h2>
          ${inv.paid ? `
            <div class="banner banner-ok" style="margin-bottom:8px"><span>Confirmed paid manually${inv.paid_at ? ` on ${esc(formatShortDate(String(inv.paid_at).slice(0, 10)))}` : ''}.</span></div>
            <p class="xs muted">Manual confirmation recorded by workspace owner. PayNudge does not integrate with bank feeds or verify UPI settlements automatically.</p>
          ` : inv.claimed ? `
            <div class="banner banner-warn" style="margin-bottom:8px"><span>Client reported paid (unverified)</span></div>
            <p class="small muted">Check your bank or UPI app before confirming.${inv.utr ? `<br>Submitted UTR: <code class="mono" style="color:var(--ink)">${esc(inv.utr)}</code>` : ''}${inv.claimed_at ? `<br>Reported: ${esc(formatDateTimeTz(inv.claimed_at, tz))}` : ''}</p>
          ` : inv.draft ? `
            <p class="small muted">This invoice is saved as a draft. Publish it when ready to accept client views, promises, and payment claims.</p>
          ` : k === 'promised' ? `
            <div class="banner banner-info" style="margin-bottom:8px"><span>Client promised to pay ${esc(formatShortDate(inv.promise))}.</span></div>
            <p class="xs muted">Payment has not been reported yet.</p>
          ` : `
            <p class="small muted">Awaiting payment. Client link is live and shows the <strong>${esc(rem.label)}</strong> message.</p>
          `}
        </div>

        <div class="card card-pad">
          <h2 class="card-title" style="margin-bottom:10px">Activity history</h2>
          <div class="timeline">
            ${events.length ? events.map(ev => `
              <div class="tl-row">
                <span class="tl-dot"></span>
                <div>
                  <div>${esc(ev.text)}</div>
                  <div class="xs dim" style="margin-top:2px"><span class="actor-tag">${esc(ev.actor)}</span> · ${esc(ev.date)}</div>
                </div>
              </div>`).join('') : '<p class="small muted">No events logged yet.</p>'}
          </div>
        </div>
      </div>
    </div>
  </div>
  ${confirmModal()}`;

  return layout({ title: `${num} · ${inv.client} — PayNudge`, body, cspNonce });
}

// CLIENT PAYMENT PORTAL
function clientInvoicePage({ inv, space, cspNonce, notice = '' }) {
  const tz = space.timezone;
  const num = invoiceNumber(inv);
  const sender = inv.business_name || space.businessName || 'Invoice';
  const rem = resolveReminder(inv, tz);
  const today = todayInTz(tz);
  const upiUrl = buildUpiUrl(inv, sender);
  const k = statusKey(inv, tz);

  const body = `
  <main class="portal-wrap">
    <div class="portal-top no-print">
      <span class="brand">${ICON.logo}<span>${esc(sender)}</span></span>
      <div style="display:flex;align-items:center;gap:6px">
        <button type="button" class="btn btn-sm" data-print>${ICON.printer}<span>Print / PDF</span></button>
        ${themeButton()}
      </div>
    </div>

    ${renderNotice(notice)}

    <article class="portal-card">
      <header class="portal-header">
        <div>
          <div class="xs muted mono" style="margin-bottom:4px">INVOICE ${esc(num)}</div>
          <h1 style="font-size:20px">${esc(inv.client)}</h1>
          <div class="portal-amount">${esc(inr(inv.amount))}</div>
        </div>
        <div class="portal-header-status">
          ${statusBadge(inv, tz)}
          <div class="small muted num" style="margin-top:8px">Due ${esc(formatShortDate(inv.due_date))}</div>
          <div class="xs dim">${esc(relativeDueText(inv, tz))}</div>
        </div>
      </header>

      <section class="portal-section">
        <div class="xs dim" style="font-weight:600;text-transform:uppercase;letter-spacing:0.05em;margin-bottom:8px">Summary of work</div>
        <p class="pre" style="font-size:14px;line-height:1.6">${esc(inv.work)}</p>
      </section>

      ${inv.draft ? `
        <section class="portal-section">
          <div class="banner" style="margin:0;background:var(--subtle)">
            <span>This invoice is currently a <strong>draft</strong> and is not ready for payment yet. Please check back once the sender publishes it.</span>
          </div>
        </section>
      ` : inv.paid ? `
        <section class="portal-section">
          <div class="banner banner-ok" style="margin:0">
            ${ICON.check}
            <div>
              <strong>Payment recorded as received. Thank you!</strong>
              <div class="xs" style="margin-top:2px;opacity:0.9">${inv.paid_at ? `Confirmed by sender on ${esc(formatShortDate(String(inv.paid_at).slice(0, 10)))}.` : 'Confirmed by sender.'}</div>
            </div>
          </div>
        </section>
      ` : inv.claimed ? `
        <section class="portal-section">
          <div class="banner banner-warn" style="margin:0">
            ${ICON.alert}
            <div>
              <strong>Waiting for confirmation</strong>
              <div class="small" style="margin-top:4px">You marked this invoice as paid; it has not been independently verified yet. ${esc(sender)} will confirm once the transfer reflects in their bank account.</div>
              ${inv.utr ? `<div class="xs mono" style="margin-top:6px">Reference / UTR submitted: ${esc(inv.utr)}</div>` : ''}
            </div>
          </div>
        </section>
      ` : `
        <section class="portal-section">
          <div class="xs dim" style="font-weight:600;text-transform:uppercase;letter-spacing:0.05em;margin-bottom:6px">${esc(rem.hasActivePromise ? 'Payment commitment noted' : rem.label)}</div>
          <p class="pre" style="font-size:14px;color:var(--ink);line-height:1.55">${esc(rem.message)}</p>
          ${k === 'missed_promise' ? `<p class="xs" style="color:var(--overdue-fg);margin-top:8px">The previously promised date (${esc(formatShortDate(inv.promise))}) has passed without confirmation.</p>` : ''}
        </section>

        <section class="portal-section">
          <div class="xs dim" style="font-weight:600;text-transform:uppercase;letter-spacing:0.05em;margin-bottom:10px">Pay via UPI</div>
          <a class="btn btn-primary btn-lg" href="${esc(safeHref(upiUrl))}" style="width:100%">Pay ${esc(inr(inv.amount))} with UPI app</a>
          <div class="upi-box">
            <div>
              <div class="xs dim">UPI ID</div>
              <strong class="mono" style="font-size:13.5px">${esc(inv.upi_id)}</strong>
            </div>
            <button type="button" class="btn btn-sm" data-copy="${esc(inv.upi_id)}" data-copy-label="UPI ID copied">${ICON.copy}<span>Copy UPI ID</span></button>
          </div>
          <div class="upi-box" style="margin-top:8px">
            <div>
              <div class="xs dim">Amount & reference</div>
              <span class="num" style="font-size:13px"><strong>${esc(inr(inv.amount))}</strong> · Ref <code class="mono">${esc(num)}</code></span>
            </div>
            <button type="button" class="btn btn-sm" data-copy="${Number(inv.amount)}" data-copy-label="Amount copied">${ICON.copy}<span>Copy amount</span></button>
          </div>
        </section>

        <section class="portal-section no-print">
          <div class="portal-actions-grid">
            <div class="action-box">
              <h3 style="font-size:13.5px;margin-bottom:4px">Already transferred?</h3>
              <p class="xs muted" style="margin-bottom:10px">Let the sender know so they can check their bank statement and confirm.</p>
              <form method="post" action="/i/${inv.id}/claim">
                <div class="field" style="margin-bottom:8px">
                  <label>UTR / reference number (optional)</label>
                  <input class="input mono" name="utr" maxlength="64" placeholder="e.g. 435289104218">
                </div>
                <button type="submit" class="btn btn-primary" style="width:100%">I have paid</button>
              </form>
            </div>

            <div class="action-box">
              <h3 style="font-size:13.5px;margin-bottom:4px">Need a few days?</h3>
              <p class="xs muted" style="margin-bottom:10px">Share the date you expect to pay so reminders stay accurate.</p>
              <form method="post" action="/i/${inv.id}/promise">
                <div class="field" style="margin-bottom:8px">
                  <label>Expected payment date</label>
                  <input class="input" type="date" name="date" min="${esc(today)}" required>
                </div>
                <button type="submit" class="btn" style="width:100%">Share this date</button>
              </form>
            </div>
          </div>
        </section>
      `}
    </article>

    <footer class="portal-footer">
      <div>Hosted with <strong>PayNudge</strong> · Payments go directly to the sender's UPI ID.</div>
      <div>UPI deep links cannot verify payments automatically. Confirmation is performed manually by the sender.</div>
    </footer>
  </main>`;

  return layout({ title: `Invoice ${num} · ${inv.client} — ${sender}`, body, cspNonce });
}

function errorPage({ status = 404, title, message, backHref = '/', backLabel = 'Go back', cspNonce = '' }) {
  const body = `<main style="max-width:520px;margin:80px auto;padding:0 16px;text-align:center">
    <div class="card card-pad" style="padding:36px 28px">
      <div class="mono xs dim" style="margin-bottom:8px">HTTP ${Number(status)}</div>
      <h1 style="font-size:20px;margin-bottom:8px">${esc(title)}</h1>
      <p class="muted small" style="margin-bottom:20px">${esc(message)}</p>
      <a class="btn btn-primary" href="${esc(safeHref(backHref))}">${esc(backLabel)}</a>
    </div>
  </main>`;
  return layout({ title: `${title} — PayNudge`, body, cspNonce });
}

module.exports = {
  landingPage,
  dashboardPage,
  invoiceDetailPage,
  clientInvoicePage,
  errorPage
};
