// Domain logic: timezone-aware dates, 5-stage reminder engine, validation, state transitions, metrics, sample data.
const crypto = require('crypto');

const DEFAULT_TZ = 'Asia/Kolkata';
const COMMON_TIMEZONES = [
  'Asia/Kolkata',
  'UTC',
  'Asia/Singapore',
  'Asia/Dubai',
  'Europe/London',
  'Europe/Berlin',
  'America/New_York',
  'America/Chicago',
  'America/Los_Angeles',
  'Australia/Sydney'
];

const CORE_FIELDS = ['client', 'work', 'amount', 'due_date', 'upi_id', 'phone', 'friendly', 'firm', 'final'];
const OPTIONAL_TEXT_FIELDS = ['upcoming', 'due_today', 'business_name', 'notes'];
const ALL_FIELDS = [...CORE_FIELDS, ...OPTIONAL_TEXT_FIELDS];
const REQUIRED_FIELDS = ['client', 'work', 'amount', 'due_date', 'upi_id', 'friendly', 'firm', 'final'];

function validTimezone(tz) {
  if (!tz || typeof tz !== 'string') return false;
  try {
    Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

function getSpaceMeta(db, key) {
  const raw = db.spaces[key];
  if (typeof raw === 'string') {
    return { createdAt: raw, timezone: DEFAULT_TZ, businessName: '', defaultUpi: '', seq: 0, mcp: null };
  }
  return {
    createdAt: raw?.createdAt || todayInTz(DEFAULT_TZ),
    timezone: validTimezone(raw?.timezone) ? raw.timezone : DEFAULT_TZ,
    businessName: String(raw?.businessName || '').slice(0, 120),
    defaultUpi: String(raw?.defaultUpi || '').slice(0, 120),
    seq: Number.isInteger(raw?.seq) ? raw.seq : 0,
    mcp: raw?.mcp || null
  };
}

function ensureSpaceObj(db, key) {
  const meta = getSpaceMeta(db, key);
  db.spaces[key] = meta;
  return meta;
}

function todayInTz(tz = DEFAULT_TZ) {
  const zone = validTimezone(tz) ? tz : DEFAULT_TZ;
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: zone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(new Date());
}

function nowIso() {
  return new Date().toISOString();
}

function formatDateTimeTz(iso, tz = DEFAULT_TZ) {
  if (!iso) return '';
  try {
    const zone = validTimezone(tz) ? tz : DEFAULT_TZ;
    return new Intl.DateTimeFormat('en-IN', {
      timeZone: zone,
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true
    }).format(new Date(iso));
  } catch {
    return String(iso).slice(0, 16).replace('T', ' ');
  }
}

function formatShortDate(ymd) {
  if (!realDate(ymd)) return String(ymd || '');
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'short',
    year: 'numeric'
  }).format(dt);
}

function addDays(ymd, delta) {
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + delta));
  return dt.toISOString().slice(0, 10);
}

const realDate = v =>
  typeof v === 'string' &&
  /^\d{4}-\d\d-\d\d$/.test(v) &&
  !isNaN(Date.parse(v + 'T00:00:00Z')) &&
  new Date(v + 'T00:00:00Z').toISOString().slice(0, 10) === v;

const inr = n => {
  const num = Number(n);
  if (!Number.isFinite(num)) return '₹0';
  return '₹' + num.toLocaleString('en-IN', { maximumFractionDigits: 2 });
};

function invoiceNumber(inv) {
  if (inv.number) return inv.number;
  return 'PN-' + String(inv.id || '').slice(0, 6).toUpperCase();
}

function nextInvoiceNumber(db, key) {
  const space = ensureSpaceObj(db, key);
  const existingMax = Object.values(db.invoices)
    .filter(i => i.space === key)
    .reduce((max, i) => {
      const m = /^PN-(\d+)$/.exec(i.number || '');
      return m ? Math.max(max, Number(m[1])) : max;
    }, 0);
  space.seq = Math.max(space.seq || 0, existingMax) + 1;
  return `PN-${String(space.seq).padStart(4, '0')}`;
}

function daysLate(inv, tz = DEFAULT_TZ) {
  const today = todayInTz(tz);
  if (!realDate(inv.due_date)) return 0;
  return Math.round((Date.parse(today + 'T00:00:00Z') - Date.parse(inv.due_date + 'T00:00:00Z')) / 864e5);
}

// 5-stage reminder engine aligned strictly with actual due date
function reminderStage(inv, tz = DEFAULT_TZ) {
  const late = daysLate(inv, tz);
  if (late < 0) return 'upcoming';
  if (late === 0) return 'due_today';
  if (late <= 7) return 'first_overdue';
  if (late <= 14) return 'firm';
  return 'final';
}

const STAGE_META = {
  upcoming: { key: 'upcoming', label: 'Upcoming payment reminder', short: 'Upcoming', range: 'Before due date', field: 'upcoming' },
  due_today: { key: 'due_today', label: 'Payment due today', short: 'Due today', range: 'On due date', field: 'due_today' },
  first_overdue: { key: 'first_overdue', label: 'First overdue reminder', short: '1–7d overdue', range: '1–7 days overdue', field: 'friendly' },
  firm: { key: 'firm', label: 'Firm reminder', short: '8–14d overdue', range: '8–14 days overdue', field: 'firm' },
  final: { key: 'final', label: 'Final reminder', short: '15+d overdue', range: '15+ days overdue', field: 'final' }
};

const STAGE_ORDER = ['upcoming', 'due_today', 'first_overdue', 'firm', 'final'];

const OVERDUE_PHRASE_RE = /\b(overdue|past\s+due|already\s+due|missed\s+the\s+due|days?\s+late|running\s+late|final\s+notice|urgent\s+reminder|still\s+unpaid|haven['’]?t\s+received)\b/i;
const FUTURE_PHRASE_RE = /\b(upcoming|not\s+yet\s+due|due\s+in\s+\d+\s+days?|ahead\s+of\s+the\s+due\s+date)\b/i;

function defaultStageMessage(inv, stageKey) {
  const amt = inr(inv.amount);
  const due = formatShortDate(inv.due_date);
  if (stageKey === 'upcoming') {
    return `Hi ${inv.client}, this is a quick heads-up that invoice ${invoiceNumber(inv)} for ${amt} is due on ${due}. You can pay anytime using the UPI details below.`;
  }
  if (stageKey === 'due_today') {
    return `Hi ${inv.client}, invoice ${invoiceNumber(inv)} for ${amt} is due today (${due}). Please complete payment using the UPI details below.`;
  }
  return inv[STAGE_META[stageKey].field] || '';
}

function getReminderWarning(stageKey, text) {
  if (!text || typeof text !== 'string') return null;
  if ((stageKey === 'upcoming' || stageKey === 'due_today') && OVERDUE_PHRASE_RE.test(text)) {
    return `Custom "${STAGE_META[stageKey].short}" text mentions overdue/late wording, so PayNudge shows a neutral date-accurate message instead.`;
  }
  if ((stageKey === 'first_overdue' || stageKey === 'firm' || stageKey === 'final') && FUTURE_PHRASE_RE.test(text)) {
    return `Custom "${STAGE_META[stageKey].short}" text says upcoming/not yet due even though this invoice is overdue.`;
  }
  return null;
}

function resolveReminder(inv, tz = DEFAULT_TZ) {
  const stageKey = reminderStage(inv, tz);
  const meta = STAGE_META[stageKey];
  const rawCustom = stageKey === 'upcoming'
    ? (inv.upcoming || '')
    : stageKey === 'due_today'
      ? (inv.due_today || '')
      : (inv[meta.field] || '');

  const warning = getReminderWarning(stageKey, rawCustom);
  const safeCustom = (stageKey === 'upcoming' || stageKey === 'due_today') && warning ? '' : rawCustom;
  const message = safeCustom || defaultStageMessage(inv, stageKey);
  const source = safeCustom ? 'custom' : 'default';

  const today = todayInTz(tz);
  const hasActivePromise = !inv.paid && !inv.claimed && realDate(inv.promise) && inv.promise >= today;
  const effectiveMessage = hasActivePromise
    ? `Thank you for confirming you will pay invoice ${invoiceNumber(inv)} (${inr(inv.amount)}) on ${formatShortDate(inv.promise)}. UPI details remain below whenever you are ready.`
    : message;

  return {
    stageKey,
    label: meta.label,
    short: meta.short,
    range: meta.range,
    message: effectiveMessage,
    stageMessage: message,
    rawCustom,
    source: hasActivePromise ? 'promise' : source,
    warning,
    hasActivePromise
  };
}

function statusKey(inv, tz = DEFAULT_TZ) {
  if (inv.paid) return 'paid';
  if (inv.draft) return 'draft';
  if (inv.claimed) return 'claimed';
  const today = todayInTz(tz);
  if (realDate(inv.promise)) {
    if (inv.promise >= today) return 'promised';
    return 'missed_promise';
  }
  const late = daysLate(inv, tz);
  if (late > 0) return 'overdue';
  if (late === 0) return 'due_today';
  return 'pending';
}

function statusLabel(inv, tz = DEFAULT_TZ) {
  const k = statusKey(inv, tz);
  const late = daysLate(inv, tz);
  if (k === 'paid') return 'Paid';
  if (k === 'draft') return 'Draft';
  if (k === 'claimed') return 'Client says paid (unverified)';
  if (k === 'promised') return `Promised ${formatShortDate(inv.promise)}`;
  if (k === 'missed_promise') return `Missed promise (${formatShortDate(inv.promise)})`;
  if (k === 'overdue') return `${late} ${late === 1 ? 'day' : 'days'} overdue`;
  if (k === 'due_today') return 'Due today';
  const ahead = Math.abs(late);
  return ahead === 1 ? 'Due tomorrow' : `Due in ${ahead} days`;
}

function relativeDueText(inv, tz = DEFAULT_TZ) {
  if (inv.paid) return inv.paid_at ? `Confirmed ${formatShortDate(String(inv.paid_at).slice(0, 10))}` : 'Confirmed';
  if (inv.draft) return `Scheduled for ${formatShortDate(inv.due_date)}`;
  const late = daysLate(inv, tz);
  if (late > 0) return `${late} ${late === 1 ? 'day' : 'days'} overdue`;
  if (late === 0) return 'Due today';
  const ahead = Math.abs(late);
  return ahead === 1 ? 'Due tomorrow' : `Due in ${ahead} days`;
}

function recordEvent(inv, text, actor = 'system', type = 'info', tz = DEFAULT_TZ) {
  const date = todayInTz(tz);
  const ts = nowIso();
  inv.log = [...(inv.log || []), `${date}: ${text}`].slice(-50);
  inv.events = [...(inv.events || []), { at: ts, date, actor, type, text }].slice(-50);
}

function getNormalizedEvents(inv) {
  if (Array.isArray(inv.events) && inv.events.length) return inv.events;
  return (inv.log || []).map(line => {
    const m = /^(\d{4}-\d\d-\d\d):\s*(.*)$/.exec(line);
    return {
      at: m ? m[1] : '',
      date: m ? m[1] : '',
      actor: 'system',
      type: 'info',
      text: m ? m[2] : String(line)
    };
  });
}

function validationError(msg) {
  const err = new Error(msg);
  err.status = 400;
  return err;
}

function applyFields(inv, a, { requireAll = true } = {}) {
  const next = { ...inv };

  for (const f of ALL_FIELDS) {
    if (a[f] === undefined) continue;
    if (f === 'phone') {
      const raw = String(a.phone ?? '').trim();
      if (!raw) {
        next.phone = '';
        continue;
      }
      const digits = raw.replace(/\D/g, '');
      if (!digits) throw validationError('phone must contain digits');
      if (digits.length < 7 || digits.length > 15) {
        throw validationError('phone must have between 7 and 15 digits');
      }
      next.phone = digits.length === 10 ? '91' + digits : digits;
      continue;
    }
    if (f === 'amount') {
      if (a.amount === '') continue;
      const num = Number(a.amount);
      if (!Number.isFinite(num) || num <= 0) {
        throw validationError('amount must be a positive finite number');
      }
      if (num > 1e9) throw validationError('amount exceeds maximum supported value');
      next.amount = Math.round(num * 100) / 100;
      continue;
    }
    if (OPTIONAL_TEXT_FIELDS.includes(f)) {
      next[f] = String(a[f] ?? '').trim().slice(0, 1000);
      continue;
    }
    if (a[f] !== '') {
      next[f] = String(a[f]).trim().slice(0, f === 'client' ? 160 : f === 'upi_id' ? 120 : 2000);
    }
  }

  if (requireAll) {
    const missing = REQUIRED_FIELDS.filter(f => next[f] === undefined || next[f] === null || next[f] === '');
    if (missing.length) throw validationError('Missing required fields: ' + missing.join(', '));
  }

  if (!Number.isFinite(next.amount) || next.amount <= 0) {
    throw validationError('amount must be a positive finite number');
  }
  if (!/^[\w.-]+@[a-zA-Z0-9.-]+$/.test(next.upi_id)) {
    throw validationError('upi_id must look like name@bank');
  }
  if (!realDate(next.due_date)) {
    throw validationError('due_date must be a real date in YYYY-MM-DD format');
  }
  if (typeof a.draft === 'boolean') {
    next.draft = a.draft;
  }

  // Track which fields changed for audit logging
  const changed = ALL_FIELDS.filter(f => inv[f] !== next[f] && a[f] !== undefined);
  Object.assign(inv, next);
  return { inv, changed };
}

function buildInvoiceView(inv, base, tz = DEFAULT_TZ) {
  const reminder = resolveReminder(inv, tz);
  const stKey = statusKey(inv, tz);
  return {
    id: inv.id,
    number: invoiceNumber(inv),
    ...Object.fromEntries(ALL_FIELDS.map(f => [f, inv[f] ?? ''])),
    draft: Boolean(inv.draft),
    paid: Boolean(inv.paid),
    claimed: Boolean(inv.claimed),
    utr: inv.utr || '',
    promise: inv.promise || '',
    paid_at: inv.paid_at || '',
    claimed_at: inv.claimed_at || '',
    status: statusLabel(inv, tz),
    status_key: stKey,
    days_late: daysLate(inv, tz),
    reminder_stage: reminder.stageKey,
    reminder_stage_label: reminder.label,
    active_reminder_message: reminder.message,
    reminder_warning: reminder.warning || undefined,
    views: inv.views || 0,
    activity: inv.log || [],
    client_link: `${base}/i/${inv.id}`,
    created_at: inv.created_at || '',
    sample: Boolean(inv.sample)
  };
}

function buildUpiUrl(inv, businessName = '') {
  const pn = businessName || inv.business_name || 'PayNudge Invoice';
  const params = new URLSearchParams({
    pa: inv.upi_id,
    pn: pn.slice(0, 80),
    am: Number(inv.amount).toFixed(2),
    cu: 'INR',
    tn: `Invoice ${invoiceNumber(inv)}`
  });
  return `upi://pay?${params.toString()}`;
}

function buildWhatsappUrl(inv, base, tz = DEFAULT_TZ) {
  const reminder = resolveReminder(inv, tz);
  const link = `${base}/i/${inv.id}`;
  const text = `${reminder.message}\n\nInvoice: ${invoiceNumber(inv)} · ${inr(inv.amount)}\n${link}`;
  const phone = String(inv.phone || '').replace(/\D/g, '');
  return `https://wa.me/${phone}?text=${encodeURIComponent(text)}`;
}

function fingerprintInvoice(a) {
  const norm = s => String(s || '').trim().toLowerCase().replace(/\s+/g, ' ');
  return crypto.createHash('sha256')
    .update([norm(a.client), Number(a.amount).toFixed(2), String(a.due_date || '').trim(), norm(a.work)].join('|'))
    .digest('hex')
    .slice(0, 16);
}

function computeMetrics(list, tz = DEFAULT_TZ) {
  const active = list.filter(i => !i.draft);
  const paid = active.filter(i => i.paid);
  const open = active.filter(i => !i.paid);
  const claimed = open.filter(i => i.claimed);
  const overdue = open.filter(i => {
    const k = statusKey(i, tz);
    return k === 'overdue' || k === 'missed_promise';
  });
  const dueToday = open.filter(i => statusKey(i, tz) === 'due_today');
  const promised = open.filter(i => statusKey(i, tz) === 'promised');
  const pending = open.filter(i => statusKey(i, tz) === 'pending');
  const drafts = list.filter(i => i.draft && !i.paid);

  const upcoming7 = open.filter(i => {
    const late = daysLate(i, tz);
    return late <= 0 && late >= -7;
  }).sort((a, b) => a.due_date.localeCompare(b.due_date));

  const sum = arr => arr.reduce((s, i) => s + Number(i.amount || 0), 0);
  const totalOutstanding = sum(open);
  const totalOverdue = sum(overdue);
  const totalCollected = sum(paid);
  const totalClaimed = sum(claimed);
  const totalBilled = totalOutstanding + totalCollected;
  const collectionRate = totalBilled > 0 ? Math.round((totalCollected / totalBilled) * 100) : 0;

  // Aging buckets for chart
  const aging = {
    collected: sum(paid),
    upcoming: sum(open.filter(i => !i.claimed && statusKey(i, tz) === 'pending')),
    dueToday: sum(open.filter(i => !i.claimed && statusKey(i, tz) === 'due_today')),
    promised: sum(open.filter(i => !i.claimed && statusKey(i, tz) === 'promised')),
    claimed: totalClaimed,
    overdue1_7: sum(open.filter(i => !i.claimed && statusKey(i, tz) !== 'promised' && daysLate(i, tz) >= 1 && daysLate(i, tz) <= 7)),
    overdue8_14: sum(open.filter(i => !i.claimed && statusKey(i, tz) !== 'promised' && daysLate(i, tz) >= 8 && daysLate(i, tz) <= 14)),
    overdue15: sum(open.filter(i => !i.claimed && statusKey(i, tz) !== 'promised' && daysLate(i, tz) >= 15))
  };

  return {
    totalInvoices: list.length,
    activeCount: active.length,
    openCount: open.length,
    paidCount: paid.length,
    claimedCount: claimed.length,
    overdueCount: overdue.length,
    dueTodayCount: dueToday.length,
    promisedCount: promised.length,
    pendingCount: pending.length,
    draftCount: drafts.length,
    upcoming7Count: upcoming7.length,
    totalOutstanding,
    totalOverdue,
    totalCollected,
    totalClaimed,
    totalBilled,
    collectionRate,
    overdueShare: totalOutstanding > 0 ? Math.round((totalOverdue / totalOutstanding) * 100) : 0,
    upcoming7,
    aging
  };
}

function getRecentActivity(list, limit = 8) {
  const items = [];
  for (const inv of list) {
    for (const ev of getNormalizedEvents(inv)) {
      items.push({
        invoiceId: inv.id,
        number: invoiceNumber(inv),
        client: inv.client,
        at: ev.at || ev.date,
        date: ev.date,
        actor: ev.actor,
        type: ev.type,
        text: ev.text
      });
    }
  }
  return items.sort((a, b) => String(b.at).localeCompare(String(a.at))).slice(0, limit);
}

function buildSampleInvoices(tz = DEFAULT_TZ) {
  const today = todayInTz(tz);
  return [
    {
      client: 'Kaveri Design Labs (Sample)',
      work: 'Q4 Design System Audit\n• Component inventory & accessibility review\n• Token handoff documentation in Figma',
      amount: 42000,
      due_date: addDays(today, -18),
      upi_id: 'demo.studio@okaxis',
      phone: '919000000001',
      upcoming: 'Quick reminder: Q4 Design System Audit invoice is coming due soon.',
      due_today: 'The Q4 Design System Audit invoice is due today.',
      friendly: 'Hi Kaveri team, following up gently on the Q4 Design System Audit invoice. Please let us know if you need the PDF resent.',
      firm: 'Hi Kaveri team, this invoice is now over a week past due. Please share an expected payment date this week.',
      final: 'Final reminder: invoice for Q4 Design System Audit is 18 days overdue. Please clear this balance today or reply with your accounts team contact.',
      views: 4,
      sample: true,
      log: [`${addDays(today, -28)}: Invoice created (sample data)`, `${addDays(today, -19)}: Client opened the invoice`]
    },
    {
      client: 'Deccan Logistics Pvt Ltd (Sample)',
      work: 'Landing Page Conversion Sprint\n• Copy architecture & responsive frontend\n• Analytics event specification',
      amount: 28500,
      due_date: addDays(today, -5),
      upi_id: 'demo.studio@okaxis',
      phone: '919000000002',
      friendly: 'Hi Deccan team, just nudging on the Landing Page Conversion Sprint invoice — it is a few days past due.',
      firm: 'Second follow-up: the Landing Page invoice is over a week overdue. Could you share an update on processing?',
      final: 'Final notice for the Landing Page Conversion Sprint balance. Kindly settle via UPI at the earliest.',
      views: 3,
      claimed: true,
      utr: '435289104218',
      claimed_at: addDays(today, -1) + 'T11:20:00Z',
      sample: true,
      log: [`${addDays(today, -15)}: Invoice created (sample data)`, `${addDays(today, -6)}: Client opened the invoice`, `${addDays(today, -1)}: Client says they paid (UTR: 435289104218 — unverified)`]
    },
    {
      client: 'Northstar Analytics (Sample)',
      work: 'Executive Dashboard Prototypes\n• 6 interactive reporting views\n• Stakeholder walkthrough session',
      amount: 55000,
      due_date: addDays(today, -3),
      upi_id: 'demo.studio@okaxis',
      phone: '919000000003',
      friendly: 'Hi Northstar team, friendly nudge on the Executive Dashboard Prototypes invoice.',
      firm: 'Following up on the overdue Executive Dashboard Prototypes invoice. Please confirm settlement timeline.',
      final: 'Final reminder on the overdue balance for Executive Dashboard Prototypes.',
      views: 2,
      promise: addDays(today, 3),
      sample: true,
      log: [`${addDays(today, -17)}: Invoice created (sample data)`, `${addDays(today, -2)}: Client promised ${addDays(today, 3)}`]
    },
    {
      client: 'Malabar Roasters Co (Sample)',
      work: 'Monthly Brand Retainer — December\n• Social templates & product photography edits\n• Packaging print proofs',
      amount: 18000,
      due_date: today,
      upi_id: 'demo.studio@okaxis',
      phone: '919000000004',
      upcoming: 'Your December brand retainer invoice is coming up soon.',
      due_today: 'Hi Malabar team, your December brand retainer invoice is due today. Thanks in advance!',
      friendly: 'Checking in on the December brand retainer invoice, now slightly past due.',
      firm: 'Reminder: December brand retainer invoice is overdue by over a week.',
      final: 'Final reminder for the December brand retainer invoice.',
      views: 1,
      sample: true,
      log: [`${addDays(today, -7)}: Invoice created (sample data)`, `${today}: Client opened the invoice`]
    },
    {
      client: 'Verve Health Tech (Sample)',
      work: 'Onboarding Flow UX Sprint\n• Wireframes & user testing synthesis\n• Developer handoff specs',
      amount: 36000,
      due_date: addDays(today, 10),
      upi_id: 'demo.studio@okaxis',
      phone: '919000000005',
      upcoming: 'Hi Verve team, sharing the invoice for the Onboarding Flow UX Sprint. Due in 10 days — no rush!',
      due_today: 'Invoice for the Onboarding Flow UX Sprint is due today.',
      friendly: 'Friendly follow-up on the Onboarding Flow UX Sprint invoice.',
      firm: 'Firm follow-up: Onboarding Flow UX Sprint invoice is overdue.',
      final: 'Final reminder: please settle the Onboarding Flow UX Sprint invoice.',
      views: 0,
      sample: true,
      log: [`${today}: Invoice created (sample data)`]
    },
    {
      client: 'Banyan Cloud Systems (Sample)',
      work: 'Pricing Page Redesign\n• Tier comparison matrix & FAQ layout\n• Mobile responsiveness QA',
      amount: 24000,
      due_date: addDays(today, -12),
      upi_id: 'demo.studio@okaxis',
      phone: '919000000006',
      friendly: 'Quick reminder on the Pricing Page Redesign invoice.',
      firm: 'Checking in on the overdue Pricing Page Redesign invoice.',
      final: 'Final reminder for the Pricing Page Redesign balance.',
      views: 5,
      paid: true,
      paid_at: addDays(today, -10) + 'T09:15:00Z',
      sample: true,
      log: [`${addDays(today, -22)}: Invoice created (sample data)`, `${addDays(today, -10)}: Payment manually confirmed by workspace owner`]
    },
    {
      client: 'Tamarind Media (Sample)',
      work: 'Annual Report Typesetting (Draft)\n• 40-page editorial layout\n• Print-ready export',
      amount: 31000,
      due_date: addDays(today, 14),
      upi_id: 'demo.studio@okaxis',
      phone: '',
      friendly: 'Friendly reminder for the Annual Report Typesetting invoice.',
      firm: 'Firm reminder for the Annual Report Typesetting invoice.',
      final: 'Final reminder for the Annual Report Typesetting invoice.',
      views: 0,
      draft: true,
      sample: true,
      log: [`${today}: Draft created (sample data)`]
    }
  ];
}

module.exports = {
  DEFAULT_TZ,
  COMMON_TIMEZONES,
  CORE_FIELDS,
  OPTIONAL_TEXT_FIELDS,
  ALL_FIELDS,
  REQUIRED_FIELDS,
  STAGE_META,
  STAGE_ORDER,
  validTimezone,
  getSpaceMeta,
  ensureSpaceObj,
  todayInTz,
  nowIso,
  formatDateTimeTz,
  formatShortDate,
  addDays,
  realDate,
  inr,
  invoiceNumber,
  nextInvoiceNumber,
  daysLate,
  reminderStage,
  resolveReminder,
  statusKey,
  statusLabel,
  relativeDueText,
  recordEvent,
  getNormalizedEvents,
  validationError,
  applyFields,
  buildInvoiceView,
  buildUpiUrl,
  buildWhatsappUrl,
  fingerprintInvoice,
  computeMetrics,
  getRecentActivity,
  buildSampleInvoices
};
