/**
 * website-care-report-builder — js/care.js
 *
 * Pure core logic with NO DOM dependencies, so the same code runs in the
 * browser and is unit-tested in Node (see tests/test-care.js).
 *
 * What this tool is for: freelancers and small agencies who look after
 * client websites on monthly care plans log the maintenance work they do
 * per site, and once a month turn that log into a polished, client-ready
 * report. Existing tools for this are paid SaaS dashboards tied to
 * WordPress (ManageWP / MainWP style) or free tiers limited to one site
 * behind an account. This one works for ANY platform, unlimited sites,
 * fully offline, with data only in the browser's localStorage.
 *
 * Rules enforced here (never only in the UI):
 *  - Money is stored as integer minor units (paisa / cents), never floats.
 *  - Dates are ISO strings (YYYY-MM-DD); months are YYYY-MM.
 *  - "Today" is always passed in as a parameter, never read from the
 *    clock inside this module — that is what makes the renewal and alert
 *    math testable.
 *  - Everything user-typed is HTML-escaped before it reaches a report.
 */

'use strict';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

/** Website platforms a care-plan site can run on. */
const PLATFORMS = [
  { id: 'wordpress', label: 'WordPress' },
  { id: 'shopify',   label: 'Shopify' },
  { id: 'webflow',   label: 'Webflow' },
  { id: 'custom',    label: 'Custom / hand-coded' },
  { id: 'other',     label: 'Other' },
];

/** Work-log categories, in the order they appear in client reports. */
const CATEGORIES = [
  { id: 'update',   label: 'Updates' },
  { id: 'backup',   label: 'Backups' },
  { id: 'security', label: 'Security' },
  { id: 'content',  label: 'Content edits' },
  { id: 'fix',      label: 'Fixes' },
  { id: 'check',    label: 'Checks & monitoring' },
  { id: 'speed',    label: 'Speed improvements' },
  { id: 'other',    label: 'Other work' },
];

/** Supported care-plan currencies. `decimals` = minor units per major. */
const CURRENCIES = [
  { code: 'PKR', symbol: 'Rs ', decimals: 2 },
  { code: 'USD', symbol: '$',   decimals: 2 },
  { code: 'GBP', symbol: '£',   decimals: 2 },
  { code: 'EUR', symbol: '€',   decimals: 2 },
  { code: 'INR', symbol: '₹',   decimals: 2 },
  { code: 'AED', symbol: 'AED ', decimals: 2 },
];

/** The three renewal dates tracked per site. */
const RENEWAL_TYPES = [
  { id: 'domain',  label: 'Domain' },
  { id: 'hosting', label: 'Hosting' },
  { id: 'ssl',     label: 'SSL certificate' },
];

/** Security-scan outcomes for a month's metrics. */
const SECURITY_RESULTS = [
  { id: 'clean',   label: 'Clean — no issues found' },
  { id: 'issues',  label: 'Issues found (see work log)' },
  { id: 'not-run', label: 'Not run this month' },
];

/** Alert severities, most urgent first. */
const SEVERITIES = ['critical', 'high', 'medium', 'low'];

/** A renewal this many days away (or closer) shows on the dashboard. */
const RENEWAL_SOON_DAYS = 45;
/** A renewal this many days away (or closer) is a high-severity alert. */
const RENEWAL_URGENT_DAYS = 14;

const DEFAULT_ACCENT = '#1d4ed8';
const STATE_VERSION = 1;

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

let uidCounter = 0;
/** Short unique id. Callers may pass their own id (tests, imports). */
function uid(prefix) {
  uidCounter += 1;
  return (prefix || 'id') + '-' + Date.now().toString(36) + '-' +
    uidCounter.toString(36) + Math.floor(Math.random() * 46656).toString(36);
}

function isNonEmptyString(v) {
  return typeof v === 'string' && v.trim().length > 0;
}

function trimOrEmpty(v) {
  return typeof v === 'string' ? v.trim() : '';
}

/** Escape text for safe inclusion in HTML. */
function escapeHtml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function platformLabel(id) {
  const p = PLATFORMS.find((x) => x.id === id);
  return p ? p.label : 'Other';
}

function categoryLabel(id) {
  const c = CATEGORIES.find((x) => x.id === id);
  return c ? c.label : 'Other work';
}

function renewalLabel(id) {
  const r = RENEWAL_TYPES.find((x) => x.id === id);
  return r ? r.label : id;
}

function securityLabel(id) {
  const s = SECURITY_RESULTS.find((x) => x.id === id);
  return s ? s.label : 'Not run this month';
}

/** True for a #rgb or #rrggbb hex colour. */
function isValidAccent(value) {
  return typeof value === 'string' && /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(value.trim());
}

// ---------------------------------------------------------------------------
// Money — integer minor units only, never floats
// ---------------------------------------------------------------------------

function currencyInfo(code) {
  return CURRENCIES.find((c) => c.code === code) || CURRENCIES[0];
}

function isValidCurrency(code) {
  return CURRENCIES.some((c) => c.code === code);
}

/**
 * Parse a user-typed amount ("15,000", "49.99", "Rs 8500") into integer
 * minor units for the given currency. Returns null when unparseable or
 * negative. Extra decimal places are rounded half-up at the minor unit.
 */
function parseMoney(input, currencyCode) {
  if (input == null) return null;
  const info = currencyInfo(currencyCode);
  let text = String(input).trim().replace(/,/g, '');
  // Strip a leading currency symbol/code the user may have typed.
  text = text.replace(/^(rs\.?|pkr|usd|gbp|eur|inr|aed|\$|£|€|₹)\s*/i, '');
  if (!/^\d+(?:\.\d+)?$/.test(text)) return null;
  const parts = text.split('.');
  const major = parseInt(parts[0], 10);
  let frac = parts[1] || '';
  let minor = 0;
  if (info.decimals > 0) {
    const padded = (frac + '0'.repeat(info.decimals + 1)).slice(0, info.decimals + 1);
    minor = parseInt(padded.slice(0, info.decimals), 10);
    if (parseInt(padded[info.decimals], 10) >= 5) minor += 1; // round half-up
  }
  const total = major * Math.pow(10, info.decimals) + minor;
  return Number.isSafeInteger(total) ? total : null;
}

/**
 * Format integer minor units for display: formatMoney(1500000, 'PKR')
 * -> "Rs 15,000". Whole amounts drop the decimals; fractional amounts
 * keep exactly the currency's decimal places.
 */
function formatMoney(minorUnits, currencyCode) {
  const info = currencyInfo(currencyCode);
  const value = Math.round(Number(minorUnits) || 0);
  const sign = value < 0 ? '-' : '';
  const abs = Math.abs(value);
  const factor = Math.pow(10, info.decimals);
  const major = Math.floor(abs / factor);
  const minor = abs % factor;
  const majorText = major.toLocaleString('en-US');
  if (minor === 0) return sign + info.symbol + majorText;
  const minorText = String(minor).padStart(info.decimals, '0');
  return sign + info.symbol + majorText + '.' + minorText;
}

/** Total care-plan fees grouped by currency: { PKR: 2350000, GBP: 12000 }. */
function revenueByCurrency(sites) {
  const totals = {};
  (sites || []).forEach((site) => {
    const code = isValidCurrency(site.currency) ? site.currency : 'PKR';
    totals[code] = (totals[code] || 0) + (Math.round(Number(site.feeMinor)) || 0);
  });
  return totals;
}

/** "Rs 23,500 + £120" — one line for the dashboard. Empty when no sites. */
function revenueLabel(sites) {
  const totals = revenueByCurrency(sites);
  const codes = CURRENCIES.map((c) => c.code).filter((code) => totals[code]);
  if (codes.length === 0) return formatMoney(0, 'PKR');
  return codes.map((code) => formatMoney(totals[code], code)).join(' + ');
}

// ---------------------------------------------------------------------------
// Dates & months — ISO strings, "today" always injected
// ---------------------------------------------------------------------------

/** True for a real calendar date in YYYY-MM-DD form. */
function isValidISODate(value) {
  if (typeof value !== 'string') return false;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!m) return false;
  const y = Number(m[1]); const mo = Number(m[2]); const d = Number(m[3]);
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
}

/** True for a YYYY-MM month string with a real month number. */
function isValidMonth(value) {
  if (typeof value !== 'string') return false;
  const m = /^(\d{4})-(\d{2})$/.exec(value);
  return !!m && Number(m[2]) >= 1 && Number(m[2]) <= 12;
}

function toUTC(iso) {
  const p = iso.split('-').map(Number);
  return Date.UTC(p[0], p[1] - 1, p[2]);
}

/** Whole days from `fromISO` to `toISO` (negative when toISO is past). */
function daysBetween(fromISO, toISO) {
  return Math.round((toUTC(toISO) - toUTC(fromISO)) / 86400000);
}

/** ISO date `days` after `iso` (days may be negative). */
function addDays(iso, days) {
  const dt = new Date(toUTC(iso) + days * 86400000);
  return dt.toISOString().slice(0, 10);
}

/** "2026-12-15" -> "2026-12". */
function monthKey(isoDate) {
  return String(isoDate || '').slice(0, 7);
}

const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'];

/** "2026-12" -> "December 2026". */
function monthLabel(month) {
  if (!isValidMonth(month)) return String(month || '');
  return MONTH_NAMES[Number(month.slice(5, 7)) - 1] + ' ' + month.slice(0, 4);
}

/** Shift a YYYY-MM month by n months: addMonths('2026-12', 1) -> '2027-01'. */
function addMonths(month, n) {
  const y = Number(month.slice(0, 4));
  const mo = Number(month.slice(5, 7)) - 1 + n;
  const dt = new Date(Date.UTC(y, mo, 1));
  return dt.toISOString().slice(0, 7);
}

/** Last calendar day of a month, as ISO: monthEnd('2026-02') -> '2026-02-28'. */
function monthEnd(month) {
  const next = addMonths(month, 1) + '-01';
  return addDays(next, -1);
}

/** "15 Dec 2026" — short human date for reports and lists. */
function prettyDate(iso) {
  if (!isValidISODate(iso)) return String(iso || '');
  return Number(iso.slice(8, 10)) + ' ' +
    MONTH_NAMES[Number(iso.slice(5, 7)) - 1].slice(0, 3) + ' ' + iso.slice(0, 4);
}

/** Minutes -> "2h 30m", "45m", "3h". */
function hoursLabel(minutes) {
  const total = Math.max(0, Math.round(Number(minutes) || 0));
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h === 0) return m + 'm';
  if (m === 0) return h + 'h';
  return h + 'h ' + m + 'm';
}

// ---------------------------------------------------------------------------
// Entities — sites, work-log entries, monthly metrics
// ---------------------------------------------------------------------------

/**
 * A client site on a care plan. feeMinor is integer minor units.
 * renewals: { domain, hosting, ssl } — ISO dates or '' when unknown.
 */
function newSite(fields) {
  const f = fields || {};
  const renewals = f.renewals || {};
  return {
    id: f.id || uid('site'),
    clientName: trimOrEmpty(f.clientName),
    siteName: trimOrEmpty(f.siteName),
    url: trimOrEmpty(f.url),
    platform: PLATFORMS.some((p) => p.id === f.platform) ? f.platform : 'wordpress',
    feeMinor: Math.max(0, Math.round(Number(f.feeMinor) || 0)),
    currency: isValidCurrency(f.currency) ? f.currency : 'PKR',
    contactName: trimOrEmpty(f.contactName),
    contactEmail: trimOrEmpty(f.contactEmail),
    renewals: {
      domain: isValidISODate(renewals.domain) ? renewals.domain : '',
      hosting: isValidISODate(renewals.hosting) ? renewals.hosting : '',
      ssl: isValidISODate(renewals.ssl) ? renewals.ssl : '',
    },
    notes: trimOrEmpty(f.notes),
  };
}

function validateSite(site) {
  const errors = [];
  if (!isNonEmptyString(site.clientName)) errors.push('Client name is required.');
  if (!isNonEmptyString(site.siteName) && !isNonEmptyString(site.url)) {
    errors.push('Give the site a name or a URL.');
  }
  if (site.url && !/^(https?:\/\/)?[\w-]+(\.[\w-]+)+([/?#]\S*)?$/i.test(site.url)) {
    errors.push('Site URL does not look like a web address.');
  }
  if (!Number.isInteger(site.feeMinor) || site.feeMinor < 0) {
    errors.push('Care-plan fee must be zero or more.');
  }
  if (site.contactEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(site.contactEmail)) {
    errors.push('Contact email does not look valid.');
  }
  RENEWAL_TYPES.forEach((r) => {
    const value = site.renewals && site.renewals[r.id];
    if (value && !isValidISODate(value)) {
      errors.push(r.label + ' renewal date is not a valid date.');
    }
  });
  return { ok: errors.length === 0, errors };
}

/**
 * One work-log entry. status: 'done' (work performed) or 'planned'
 * (promised for a future date — shows in next month's plan and becomes
 * an overdue alert if its date passes while still planned).
 */
function newEntry(fields) {
  const f = fields || {};
  return {
    id: f.id || uid('entry'),
    siteId: trimOrEmpty(f.siteId),
    date: isValidISODate(f.date) ? f.date : '',
    category: CATEGORIES.some((c) => c.id === f.category) ? f.category : 'other',
    title: trimOrEmpty(f.title),
    detail: trimOrEmpty(f.detail),
    minutes: Math.max(0, Math.round(Number(f.minutes) || 0)),
    status: f.status === 'planned' ? 'planned' : 'done',
  };
}

function validateEntry(entry, sites) {
  const errors = [];
  if (!entry.siteId || (sites && !sites.some((s) => s.id === entry.siteId))) {
    errors.push('Pick which site this work was for.');
  }
  if (!isValidISODate(entry.date)) errors.push('Entry date is required (YYYY-MM-DD).');
  if (!isNonEmptyString(entry.title)) errors.push('Give the work a short title.');
  if (!Number.isInteger(entry.minutes) || entry.minutes < 0 || entry.minutes > 24 * 60) {
    errors.push('Minutes spent must be between 0 and 1440.');
  }
  return { ok: errors.length === 0, errors };
}

/**
 * Monthly metrics for one site + month. uptimePct may be null (unknown);
 * speedBefore/speedAfter are optional 0–100 scores.
 */
function newMetrics(fields) {
  const f = fields || {};
  function score(v) {
    if (v == null || v === '') return null;
    const n = Number(v);
    return Number.isFinite(n) ? Math.min(100, Math.max(0, Math.round(n))) : null;
  }
  function pct(v) {
    if (v == null || v === '') return null;
    const n = Number(v);
    return Number.isFinite(n) ? Math.min(100, Math.max(0, Math.round(n * 100) / 100)) : null;
  }
  return {
    id: f.id || uid('metrics'),
    siteId: trimOrEmpty(f.siteId),
    month: isValidMonth(f.month) ? f.month : '',
    uptimePct: pct(f.uptimePct),
    backups: Math.max(0, Math.round(Number(f.backups) || 0)),
    updates: Math.max(0, Math.round(Number(f.updates) || 0)),
    security: SECURITY_RESULTS.some((s) => s.id === f.security) ? f.security : 'not-run',
    speedBefore: score(f.speedBefore),
    speedAfter: score(f.speedAfter),
  };
}

function validateMetrics(metrics) {
  const errors = [];
  if (!metrics.siteId) errors.push('Pick a site for these metrics.');
  if (!isValidMonth(metrics.month)) errors.push('Month must be YYYY-MM.');
  if (metrics.uptimePct != null && (metrics.uptimePct < 0 || metrics.uptimePct > 100)) {
    errors.push('Uptime must be between 0 and 100%.');
  }
  return { ok: errors.length === 0, errors };
}

/** A fresh, empty app state. */
function emptyState() {
  return {
    version: STATE_VERSION,
    settings: { businessName: '', accent: DEFAULT_ACCENT },
    sites: [],
    entries: [],
    metrics: [],
  };
}

// ---------------------------------------------------------------------------
// Queries
// ---------------------------------------------------------------------------

function siteById(state, siteId) {
  return (state.sites || []).find((s) => s.id === siteId) || null;
}

function metricsFor(state, siteId, month) {
  return (state.metrics || []).find((m) => m.siteId === siteId && m.month === month) || null;
}

/**
 * Filter work-log entries. filters: { siteId, month, category, status }
 * — any may be omitted/'all'. Result sorted by date, then title.
 */
function filterEntries(entries, filters) {
  const f = filters || {};
  return (entries || [])
    .filter((e) => !f.siteId || f.siteId === 'all' || e.siteId === f.siteId)
    .filter((e) => !f.month || monthKey(e.date) === f.month)
    .filter((e) => !f.category || f.category === 'all' || e.category === f.category)
    .filter((e) => !f.status || f.status === 'all' || e.status === f.status)
    .slice()
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1
      : a.title.localeCompare(b.title)));
}

function totalMinutes(entries) {
  return (entries || []).reduce((sum, e) => sum + (Math.round(Number(e.minutes)) || 0), 0);
}

/** Planned entries whose date has passed — promised work not yet done. */
function overduePlanned(entries, today) {
  return (entries || [])
    .filter((e) => e.status === 'planned' && e.date && e.date < today)
    .sort((a, b) => (a.date < b.date ? -1 : 1));
}

// ---------------------------------------------------------------------------
// Renewals & alerts
// ---------------------------------------------------------------------------

/**
 * All renewals due within `withinDays` of today (expired ones included,
 * with negative daysLeft), soonest first.
 */
function upcomingRenewals(sites, today, withinDays) {
  const limit = withinDays == null ? RENEWAL_SOON_DAYS : withinDays;
  const out = [];
  (sites || []).forEach((site) => {
    RENEWAL_TYPES.forEach((r) => {
      const date = site.renewals && site.renewals[r.id];
      if (!isValidISODate(date)) return;
      const daysLeft = daysBetween(today, date);
      if (daysLeft <= limit) {
        out.push({
          siteId: site.id,
          siteName: site.siteName || site.clientName,
          clientName: site.clientName,
          type: r.id,
          typeLabel: r.label,
          date,
          daysLeft,
        });
      }
    });
  });
  return out.sort((a, b) => a.daysLeft - b.daysLeft);
}

/**
 * Severity-ranked alerts for the dashboard:
 *  critical — a renewal date has already passed
 *  high     — renewal within RENEWAL_URGENT_DAYS, or security issues
 *             recorded in this month's metrics
 *  medium   — no work logged this month for a site, an overdue planned
 *             item, uptime below 99% this month
 *  low      — renewal within RENEWAL_SOON_DAYS, last month's report has
 *             no completed work to report yet
 * Sorted critical → low, then by date.
 */
function buildAlerts(state, today) {
  const alerts = [];
  const thisMonth = monthKey(today);
  const lastMonth = addMonths(thisMonth, -1);

  upcomingRenewals(state.sites, today, RENEWAL_SOON_DAYS).forEach((r) => {
    if (r.daysLeft < 0) {
      alerts.push({
        severity: 'critical', kind: 'renewal-expired', siteId: r.siteId, date: r.date,
        message: r.typeLabel + ' for ' + r.siteName + ' expired ' +
          Math.abs(r.daysLeft) + ' day' + (Math.abs(r.daysLeft) === 1 ? '' : 's') +
          ' ago (' + prettyDate(r.date) + ') — renew now.',
      });
    } else if (r.daysLeft <= RENEWAL_URGENT_DAYS) {
      alerts.push({
        severity: 'high', kind: 'renewal-urgent', siteId: r.siteId, date: r.date,
        message: r.typeLabel + ' for ' + r.siteName + ' renews in ' + r.daysLeft +
          ' day' + (r.daysLeft === 1 ? '' : 's') + ' (' + prettyDate(r.date) + ').',
      });
    } else {
      alerts.push({
        severity: 'low', kind: 'renewal-soon', siteId: r.siteId, date: r.date,
        message: r.typeLabel + ' for ' + r.siteName + ' renews on ' +
          prettyDate(r.date) + ' (' + r.daysLeft + ' days).',
      });
    }
  });

  (state.sites || []).forEach((site) => {
    const name = site.siteName || site.clientName;
    const doneThisMonth = filterEntries(state.entries,
      { siteId: site.id, month: thisMonth, status: 'done' });
    if (doneThisMonth.length === 0) {
      alerts.push({
        severity: 'medium', kind: 'no-work-this-month', siteId: site.id, date: today,
        message: 'No work logged for ' + name + ' yet in ' + monthLabel(thisMonth) + '.',
      });
    }
    const doneLastMonth = filterEntries(state.entries,
      { siteId: site.id, month: lastMonth, status: 'done' });
    if (doneLastMonth.length === 0) {
      alerts.push({
        severity: 'low', kind: 'report-empty', siteId: site.id, date: today,
        message: monthLabel(lastMonth) + ' report for ' + name +
          ' has no completed work to show yet.',
      });
    }
    const m = metricsFor(state, site.id, thisMonth);
    if (m && m.security === 'issues') {
      alerts.push({
        severity: 'high', kind: 'security-issues', siteId: site.id, date: today,
        message: 'Security scan found issues on ' + name + ' in ' +
          monthLabel(thisMonth) + ' — check the work log.',
      });
    }
    if (m && m.uptimePct != null && m.uptimePct < 99) {
      alerts.push({
        severity: 'medium', kind: 'low-uptime', siteId: site.id, date: today,
        message: name + ' uptime is ' + m.uptimePct + '% in ' +
          monthLabel(thisMonth) + ' (below 99%).',
      });
    }
  });

  overduePlanned(state.entries, today).forEach((e) => {
    const site = siteById(state, e.siteId);
    alerts.push({
      severity: 'medium', kind: 'planned-overdue', siteId: e.siteId, date: e.date,
      message: 'Planned work overdue for ' +
        (site ? (site.siteName || site.clientName) : 'a site') + ': "' + e.title +
        '" was due ' + prettyDate(e.date) + '.',
    });
  });

  const rank = (s) => SEVERITIES.indexOf(s);
  return alerts.sort((a, b) =>
    rank(a.severity) - rank(b.severity) ||
    (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

/**
 * Dashboard headline numbers. A site's report for last month is "ready"
 * when it has completed work logged that month, otherwise "due" (nothing
 * to report yet — the freelancer still owes the client an explanation).
 */
function dashboardStats(state, today) {
  const thisMonth = monthKey(today);
  const lastMonth = addMonths(thisMonth, -1);
  const doneThisMonth = filterEntries(state.entries, { month: thisMonth, status: 'done' });
  let reportsReady = 0;
  let reportsDue = 0;
  (state.sites || []).forEach((site) => {
    const done = filterEntries(state.entries,
      { siteId: site.id, month: lastMonth, status: 'done' });
    if (done.length > 0) reportsReady += 1; else reportsDue += 1;
  });
  const minutes = totalMinutes(doneThisMonth);
  return {
    siteCount: (state.sites || []).length,
    revenueByCurrency: revenueByCurrency(state.sites),
    revenueLabel: revenueLabel(state.sites),
    minutesThisMonth: minutes,
    hoursThisMonthLabel: hoursLabel(minutes),
    entriesThisMonth: doneThisMonth.length,
    reportsReady,
    reportsDue,
    reportMonth: lastMonth,
    renewalsSoon: upcomingRenewals(state.sites, today, RENEWAL_SOON_DAYS),
    alerts: buildAlerts(state, today),
  };
}

// ---------------------------------------------------------------------------
// Monthly report model + rendering
// ---------------------------------------------------------------------------

/**
 * Build the client-ready report model for one site + month.
 * Returns null when the site does not exist.
 *  - groups: completed work grouped by category (report order)
 *  - plannedNext: planned items dated in the following month, plus any
 *    planned items still outstanding from earlier (flagged overdue)
 *  - renewalsUpcoming: renewals due in the report month or within 60 days after it
 */
function buildReport(state, siteId, month, today) {
  const site = siteById(state, siteId);
  if (!site || !isValidMonth(month)) return null;
  const settings = state.settings || {};
  const done = filterEntries(state.entries, { siteId, month, status: 'done' });
  const groups = CATEGORIES
    .map((cat) => ({
      category: cat.id,
      label: cat.label,
      entries: done.filter((e) => e.category === cat.id),
    }))
    .filter((g) => g.entries.length > 0);
  const minutes = totalMinutes(done);
  const nextMonth = addMonths(month, 1);
  const plannedNext = (state.entries || [])
    .filter((e) => e.siteId === siteId && e.status === 'planned' &&
      monthKey(e.date) >= nextMonth)
    .sort((a, b) => (a.date < b.date ? -1 : 1));
  const plannedOutstanding = (state.entries || [])
    .filter((e) => e.siteId === siteId && e.status === 'planned' &&
      monthKey(e.date) <= month)
    .sort((a, b) => (a.date < b.date ? -1 : 1));
  // Renewals falling inside the report month itself count too (a domain
  // expiring on the 28th must appear in that month's report), plus the
  // 60 days after the month ends.
  const monthStart = month + '-01';
  const renewalsUpcoming = upcomingRenewals([site], monthStart,
    daysBetween(monthStart, monthEnd(month)) + 60)
    .filter((r) => r.daysLeft >= 0);
  return {
    site,
    month,
    monthLabel: monthLabel(month),
    businessName: trimOrEmpty(settings.businessName) || 'Your website care team',
    accent: isValidAccent(settings.accent) ? settings.accent : DEFAULT_ACCENT,
    generatedOn: today,
    summary: {
      doneCount: done.length,
      minutes,
      hoursLabel: hoursLabel(minutes),
      categoryCount: groups.length,
    },
    groups,
    metrics: metricsFor(state, siteId, month),
    renewalsUpcoming,
    plannedNext,
    plannedOutstanding,
  };
}

function reportTitle(report) {
  const name = report.site.siteName || report.site.clientName;
  return name + ' — Website Care Report, ' + report.monthLabel;
}

/**
 * Render the report as ONE self-contained HTML file: inline CSS, no
 * JavaScript, no external files or fonts — safe to email as an
 * attachment or host anywhere.
 */
function renderReportHTML(report) {
  const esc = escapeHtml;
  const site = report.site;
  const accent = report.accent;
  const m = report.metrics;

  const statCards = [
    { value: String(report.summary.doneCount), label: 'tasks completed' },
    { value: report.summary.hoursLabel, label: 'of care work' },
  ];
  if (m) {
    if (m.uptimePct != null) statCards.push({ value: m.uptimePct + '%', label: 'uptime' });
    statCards.push({ value: String(m.backups), label: 'backups taken' });
    statCards.push({ value: String(m.updates), label: 'updates applied' });
  }
  const statsHtml = statCards.map((s) =>
    '<div class="stat"><div class="stat-value">' + esc(s.value) +
    '</div><div class="stat-label">' + esc(s.label) + '</div></div>').join('');

  let metricsHtml = '';
  if (m) {
    const rows = [];
    if (m.uptimePct != null) rows.push(['Uptime', m.uptimePct + '%']);
    rows.push(['Backups taken', String(m.backups)]);
    rows.push(['Updates applied', String(m.updates)]);
    rows.push(['Security scan', securityLabel(m.security)]);
    if (m.speedBefore != null || m.speedAfter != null) {
      const before = m.speedBefore == null ? '—' : String(m.speedBefore);
      const after = m.speedAfter == null ? '—' : String(m.speedAfter);
      rows.push(['Speed score (before → after)', before + ' → ' + after]);
    }
    metricsHtml = '<h2>Health check</h2><table class="metrics">' +
      rows.map((r) => '<tr><th>' + esc(r[0]) + '</th><td>' + esc(r[1]) + '</td></tr>').join('') +
      '</table>';
  }

  const workHtml = report.groups.length === 0
    ? '<p class="empty">No maintenance tasks were logged this month. ' +
      'Your site was still monitored and backed up as part of your care plan.</p>'
    : report.groups.map((g) =>
      '<h3>' + esc(g.label) + '</h3><ul class="work">' +
      g.entries.map((e) =>
        '<li><div class="work-head"><span class="work-title">' + esc(e.title) +
        '</span><span class="work-date">' + esc(prettyDate(e.date)) + '</span></div>' +
        (e.detail ? '<p class="work-detail">' + esc(e.detail) + '</p>' : '') +
        '</li>').join('') +
      '</ul>').join('');

  const renewalsHtml = report.renewalsUpcoming.length === 0 ? '' :
    '<h2>Coming up for renewal</h2><ul class="plain">' +
    report.renewalsUpcoming.map((r) =>
      '<li><strong>' + esc(r.typeLabel) + '</strong> — renews ' +
      esc(prettyDate(r.date)) + '. We will take care of this for you.</li>').join('') +
    '</ul>';

  const plannedItems = report.plannedOutstanding.concat(report.plannedNext);
  const plannedHtml = plannedItems.length === 0 ? '' :
    '<h2>Planned next</h2><ul class="plain">' +
    plannedItems.map((e) =>
      '<li><strong>' + esc(e.title) + '</strong>' +
      (e.detail ? ' — ' + esc(e.detail) : '') +
      ' <span class="muted">(' + esc(prettyDate(e.date)) + ')</span></li>').join('') +
    '</ul>';

  const feeLine = site.feeMinor > 0
    ? '<p class="fee">Care plan: ' + esc(formatMoney(site.feeMinor, site.currency)) +
      ' / month · ' + esc(platformLabel(site.platform)) + '</p>'
    : '';

  return '<!DOCTYPE html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n' +
    '<meta name="viewport" content="width=device-width, initial-scale=1">\n' +
    '<title>' + esc(reportTitle(report)) + '</title>\n<style>\n' +
    'body{margin:0;font-family:-apple-system,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;' +
    'background:#f1f5f9;color:#1e293b;line-height:1.55}\n' +
    '.page{max-width:760px;margin:32px auto;background:#fff;border-radius:14px;' +
    'overflow:hidden;box-shadow:0 8px 30px rgba(15,23,42,.12)}\n' +
    '.head{background:' + accent + ';color:#fff;padding:32px 40px}\n' +
    '.head .biz{font-size:13px;letter-spacing:.14em;text-transform:uppercase;opacity:.85}\n' +
    '.head h1{margin:6px 0 4px;font-size:28px;line-height:1.2}\n' +
    '.head .sub{opacity:.9;font-size:15px}\n' +
    '.body{padding:28px 40px 36px}\n' +
    'h2{font-size:18px;margin:28px 0 10px;color:#0f172a;border-bottom:2px solid ' +
    accent + ';padding-bottom:6px}\n' +
    'h3{font-size:15px;margin:18px 0 6px;color:' + accent + '}\n' +
    '.stats{display:flex;flex-wrap:wrap;gap:12px;margin:4px 0 8px}\n' +
    '.stat{flex:1 1 120px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;' +
    'padding:14px;text-align:center}\n' +
    '.stat-value{font-size:24px;font-weight:700;color:' + accent + '}\n' +
    '.stat-label{font-size:12px;color:#64748b;text-transform:uppercase;letter-spacing:.06em}\n' +
    'ul.work{list-style:none;margin:0;padding:0}\n' +
    'ul.work li{padding:10px 0;border-bottom:1px solid #eef2f7}\n' +
    '.work-head{display:flex;justify-content:space-between;gap:16px}\n' +
    '.work-title{font-weight:600}\n.work-date{color:#64748b;font-size:13px;white-space:nowrap}\n' +
    '.work-detail{margin:4px 0 0;color:#475569;font-size:14px}\n' +
    'ul.plain{margin:8px 0;padding-left:20px}\n' +
    'table.metrics{border-collapse:collapse;width:100%}\n' +
    'table.metrics th,table.metrics td{text-align:left;padding:8px 10px;' +
    'border-bottom:1px solid #eef2f7;font-size:14px}\n' +
    'table.metrics th{color:#475569;font-weight:600;width:45%}\n' +
    '.fee{color:#475569;font-size:14px;margin:0 0 4px}\n' +
    '.empty{color:#475569}\n.muted{color:#94a3b8}\n' +
    '.foot{padding:18px 40px;background:#f8fafc;color:#64748b;font-size:13px;' +
    'border-top:1px solid #e2e8f0}\n' +
    '@media print{body{background:#fff}.page{box-shadow:none;margin:0;max-width:none}}\n' +
    '</style>\n</head>\n<body>\n<div class="page">\n' +
    '<div class="head"><div class="biz">' + esc(report.businessName) + '</div>' +
    '<h1>Website Care Report</h1>' +
    '<div class="sub">' + esc(site.siteName || site.clientName) +
    (site.url ? ' · ' + esc(site.url) : '') + ' — ' + esc(report.monthLabel) +
    '</div></div>\n<div class="body">\n' +
    '<p>Hi ' + esc(site.contactName || site.clientName) +
    ', here is what we did to keep your website healthy, secure and up to date in ' +
    esc(report.monthLabel) + '.</p>\n' + feeLine +
    '<div class="stats">' + statsHtml + '</div>\n' +
    '<h2>Work completed</h2>\n' + workHtml + '\n' +
    metricsHtml + '\n' + renewalsHtml + '\n' + plannedHtml + '\n' +
    '<p style="margin-top:28px">Questions about anything in this report? ' +
    'Just reply to our email — we are happy to explain in plain words.</p>\n' +
    '</div>\n<div class="foot">Prepared by ' + esc(report.businessName) +
    ' · ' + esc(prettyDate(report.generatedOn)) +
    ' · Generated with Website Care Report Builder</div>\n' +
    '</div>\n</body>\n</html>\n';
}

/** Ready-to-send email text that accompanies the report. */
function emailDraft(report) {
  const site = report.site;
  const lines = [];
  lines.push('Subject: Your website care report for ' + report.monthLabel +
    ' — ' + (site.siteName || site.clientName));
  lines.push('');
  lines.push('Hi ' + (site.contactName || site.clientName) + ',');
  lines.push('');
  lines.push('Your ' + report.monthLabel + ' website care report is attached. ' +
    'The short version:');
  lines.push('');
  lines.push('- ' + report.summary.doneCount + ' maintenance task' +
    (report.summary.doneCount === 1 ? '' : 's') + ' completed (' +
    report.summary.hoursLabel + ' of care work)');
  const m = report.metrics;
  if (m) {
    if (m.uptimePct != null) lines.push('- Uptime: ' + m.uptimePct + '%');
    lines.push('- Backups taken: ' + m.backups + ' · Updates applied: ' + m.updates);
    lines.push('- Security scan: ' + securityLabel(m.security));
    if (m.speedBefore != null && m.speedAfter != null) {
      lines.push('- Speed score improved from ' + m.speedBefore + ' to ' + m.speedAfter);
    }
  }
  report.renewalsUpcoming.forEach((r) => {
    // Lowercase the label, but keep the SSL acronym readable.
    const label = r.type === 'ssl' ? 'SSL certificate' : r.typeLabel.toLowerCase();
    lines.push('- Heads-up: your ' + label +
      ' renews on ' + prettyDate(r.date) + ' — we will handle it.');
  });
  const planned = report.plannedOutstanding.concat(report.plannedNext);
  if (planned.length > 0) {
    lines.push('');
    lines.push('Planned next: ' + planned.map((e) => e.title).join('; ') + '.');
  }
  lines.push('');
  lines.push('Any questions, just reply to this email.');
  lines.push('');
  lines.push('Best regards,');
  lines.push(report.businessName);
  return lines.join('\n');
}

// ---------------------------------------------------------------------------
// CSV & JSON import/export
// ---------------------------------------------------------------------------

function csvCell(value) {
  const text = String(value == null ? '' : value);
  return /[",\n\r]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
}

/** Whole work log as CSV (opens in Excel / Google Sheets). */
function workLogCSV(state) {
  const header = ['Date', 'Client', 'Site', 'Category', 'Title', 'Detail',
    'Minutes', 'Status'];
  const rows = filterEntries(state.entries, {}).map((e) => {
    const site = siteById(state, e.siteId);
    return [
      e.date,
      site ? site.clientName : '',
      site ? (site.siteName || site.url) : '',
      categoryLabel(e.category),
      e.title,
      e.detail,
      e.minutes,
      e.status,
    ].map(csvCell).join(',');
  });
  return header.join(',') + '\n' + rows.join('\n') + (rows.length ? '\n' : '');
}

function exportJSON(state) {
  return JSON.stringify({
    app: 'website-care-report-builder',
    version: STATE_VERSION,
    settings: state.settings,
    sites: state.sites,
    entries: state.entries,
    metrics: state.metrics,
  }, null, 2);
}

/**
 * Tolerant import: accepts this app's export (or a bare state object),
 * keeps every valid record, drops invalid ones with warnings instead of
 * failing the whole import. Returns { ok, state, warnings } — ok=false
 * only when the text is not JSON or has no recognisable shape at all.
 */
function importJSON(text) {
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch (err) {
    return { ok: false, state: null, warnings: ['File is not valid JSON.'] };
  }
  if (!parsed || typeof parsed !== 'object' ||
      (!Array.isArray(parsed.sites) && !Array.isArray(parsed.entries))) {
    return { ok: false, state: null,
      warnings: ['JSON does not look like a Website Care Report Builder export.'] };
  }
  const warnings = [];
  const state = emptyState();
  const settings = parsed.settings || {};
  state.settings.businessName = trimOrEmpty(settings.businessName);
  state.settings.accent = isValidAccent(settings.accent) ? settings.accent : DEFAULT_ACCENT;
  if (settings.accent && !isValidAccent(settings.accent)) {
    warnings.push('Accent colour was not a valid hex colour — reset to default.');
  }

  (parsed.sites || []).forEach((raw, i) => {
    const site = newSite(raw || {});
    const check = validateSite(site);
    if (check.ok) state.sites.push(site);
    else warnings.push('Skipped site #' + (i + 1) + ': ' + check.errors.join(' '));
  });
  const siteIds = new Set(state.sites.map((s) => s.id));

  (parsed.entries || []).forEach((raw, i) => {
    const entry = newEntry(raw || {});
    if (!siteIds.has(entry.siteId)) {
      warnings.push('Skipped work entry #' + (i + 1) + ': unknown site.');
      return;
    }
    const check = validateEntry(entry, state.sites);
    if (check.ok) state.entries.push(entry);
    else warnings.push('Skipped work entry #' + (i + 1) + ': ' + check.errors.join(' '));
  });

  (parsed.metrics || []).forEach((raw, i) => {
    const metrics = newMetrics(raw || {});
    if (!siteIds.has(metrics.siteId) || !validateMetrics(metrics).ok) {
      warnings.push('Skipped metrics #' + (i + 1) + ': unknown site or bad month.');
      return;
    }
    state.metrics.push(metrics);
  });

  return { ok: true, state, warnings };
}

// ---------------------------------------------------------------------------
// Demo data — fictional, so anyone can try the tool in one click
// ---------------------------------------------------------------------------

/**
 * Three fictional care-plan clients (a dental clinic, a bakery and a law
 * firm) with November + December 2026 work logs. Relative to mid-December
 * 2026 it deliberately includes one domain renewal expiring soon and one
 * overdue planned item, so the dashboard alerts have something to show.
 */
function demoData() {
  const state = emptyState();
  state.settings = { businessName: 'Northgate Web Care', accent: '#1d4ed8' };
  state.sites = [
    newSite({
      id: 'site-dental', clientName: 'BrightSmile Dental Clinic',
      siteName: 'BrightSmile Dental', url: 'brightsmiledental.pk',
      platform: 'wordpress', feeMinor: 1500000, currency: 'PKR',
      contactName: 'Dr. Ayesha Khan', contactEmail: 'ayesha@brightsmiledental.pk',
      renewals: { domain: '2026-12-28', hosting: '2027-03-10', ssl: '2027-01-20' },
    }),
    newSite({
      id: 'site-bakery', clientName: 'Golden Crust Bakery',
      siteName: 'Golden Crust Bakery', url: 'goldencrust.pk',
      platform: 'shopify', feeMinor: 850000, currency: 'PKR',
      contactName: 'Bilal Ahmed', contactEmail: 'bilal@goldencrust.pk',
      renewals: { domain: '2027-06-15', hosting: '2027-02-01', ssl: '2027-05-30' },
    }),
    newSite({
      id: 'site-law', clientName: 'Hartley & Cole Solicitors',
      siteName: 'Hartley & Cole', url: 'hartleycole.co.uk',
      platform: 'webflow', feeMinor: 12000, currency: 'GBP',
      contactName: 'Emma Hartley', contactEmail: 'emma@hartleycole.co.uk',
      renewals: { domain: '2027-01-05', hosting: '2027-04-18', ssl: '' },
    }),
  ];
  const entry = (id, siteId, date, category, title, detail, minutes, status) =>
    newEntry({ id, siteId, date, category, title, detail, minutes, status });
  state.entries = [
    // November 2026 — completed work (last month's reports are "ready")
    entry('e01', 'site-dental', '2026-11-06', 'update',
      'Updated WordPress core and plugins',
      'Applied the latest WordPress release and updated 8 plugins. Checked the appointment form afterwards — all working.', 30, 'done'),
    entry('e02', 'site-dental', '2026-11-13', 'backup',
      'Verified off-site backups',
      'Confirmed daily backups are stored off-site and test-restored one to be safe.', 15, 'done'),
    entry('e03', 'site-dental', '2026-11-20', 'security',
      'Security scan — all clean',
      'Full malware and vulnerability scan. No issues found; firewall rules reviewed.', 20, 'done'),
    entry('e04', 'site-dental', '2026-11-27', 'content',
      'Added winter teeth-whitening offer',
      'Published the seasonal offer banner and updated the services page pricing.', 30, 'done'),
    entry('e05', 'site-bakery', '2026-11-05', 'content',
      'Added 12 new products with photos',
      'Uploaded the winter range with resized photos, prices and descriptions.', 35, 'done'),
    entry('e06', 'site-bakery', '2026-11-18', 'check',
      'Checked checkout end to end',
      'Placed a test order and confirmed payment, confirmation email and delivery rates all work.', 15, 'done'),
    entry('e07', 'site-law', '2026-11-09', 'security',
      'Security and privacy check',
      'Reviewed form handling and cookie notice; tightened admin access permissions.', 25, 'done'),
    entry('e08', 'site-law', '2026-11-23', 'fix',
      'Fixed mobile menu overlap',
      'The menu covered the phone number on small screens — fixed and tested on three devices.', 40, 'done'),
    // December 2026 — completed work so far
    entry('e09', 'site-dental', '2026-12-02', 'update',
      'Updated WordPress core and 6 plugins',
      'Security updates applied the same day they were released; site checked after each one.', 35, 'done'),
    entry('e10', 'site-dental', '2026-12-05', 'backup',
      'Weekly off-site backup verified',
      'Downloaded and verified the latest backup archive so a restore is ready if ever needed.', 15, 'done'),
    entry('e11', 'site-dental', '2026-12-08', 'security',
      'Security scan — all clean',
      'Malware scan and login audit. Blocked 14 automated login attempts this month.', 20, 'done'),
    entry('e12', 'site-dental', '2026-12-11', 'content',
      'Added holiday opening hours',
      'Updated opening hours for the winter holidays on the contact page and Google profile link.', 25, 'done'),
    entry('e13', 'site-bakery', '2026-12-03', 'content',
      'Updated Christmas menu and prices',
      'Published the festive menu, gift-box prices and last-order dates.', 40, 'done'),
    entry('e14', 'site-bakery', '2026-12-09', 'check',
      'Checked checkout and payment flow',
      'Tested card and cash-on-delivery orders after the payment app update.', 20, 'done'),
    entry('e15', 'site-bakery', '2026-12-12', 'speed',
      'Compressed product photos',
      'Reduced image sizes by about 60% with no visible quality loss — pages load noticeably faster.', 45, 'done'),
    entry('e16', 'site-law', '2026-12-04', 'fix',
      'Fixed broken contact form',
      'Enquiries were not reaching the inbox after a spam-filter change. Fixed and confirmed with a test enquiry.', 30, 'done'),
    entry('e17', 'site-law', '2026-12-10', 'update',
      'Updated CMS and form tools',
      'Applied platform updates and re-tested every form on the site.', 25, 'done'),
    // Planned — one overdue (due 5 Dec), the rest for January
    entry('e18', 'site-dental', '2026-12-05', 'check',
      'Renew domain before expiry',
      'Domain expires 28 December — renew for two years and confirm auto-renew is on.', 10, 'planned'),
    entry('e19', 'site-dental', '2027-01-06', 'content',
      'Add online appointment booking page',
      'New booking page linked from the homepage, with confirmation emails.', 60, 'planned'),
    entry('e20', 'site-bakery', '2027-01-08', 'content',
      "Valentine's Day landing page",
      'Seasonal landing page with gift-box ordering and delivery cut-off dates.', 50, 'planned'),
    entry('e21', 'site-law', '2027-01-12', 'content',
      'Publish two new case-study pages',
      'Drafts received from Emma — format, add photos and publish.', 45, 'planned'),
  ];
  state.metrics = [
    newMetrics({ id: 'm01', siteId: 'site-dental', month: '2026-11',
      uptimePct: 99.98, backups: 30, updates: 9, security: 'clean',
      speedBefore: 71, speedAfter: 84 }),
    newMetrics({ id: 'm02', siteId: 'site-dental', month: '2026-12',
      uptimePct: 100, backups: 14, updates: 7, security: 'clean',
      speedBefore: 84, speedAfter: 88 }),
    newMetrics({ id: 'm03', siteId: 'site-bakery', month: '2026-11',
      uptimePct: 99.95, backups: 30, updates: 4, security: 'clean' }),
    newMetrics({ id: 'm04', siteId: 'site-bakery', month: '2026-12',
      uptimePct: 99.99, backups: 13, updates: 3, security: 'clean',
      speedBefore: 68, speedAfter: 79 }),
    newMetrics({ id: 'm05', siteId: 'site-law', month: '2026-11',
      uptimePct: 99.9, backups: 30, updates: 5, security: 'clean' }),
    newMetrics({ id: 'm06', siteId: 'site-law', month: '2026-12',
      uptimePct: 99.97, backups: 14, updates: 6, security: 'clean' }),
  ];
  return state;
}

// ---------------------------------------------------------------------------
// Exports (browser global + Node module, same file)
// ---------------------------------------------------------------------------

const CareCore = {
  PLATFORMS, CATEGORIES, CURRENCIES, RENEWAL_TYPES, SECURITY_RESULTS,
  SEVERITIES, RENEWAL_SOON_DAYS, RENEWAL_URGENT_DAYS, DEFAULT_ACCENT,
  STATE_VERSION, uid, escapeHtml, platformLabel, categoryLabel,
  renewalLabel, securityLabel, isValidAccent,
  currencyInfo, isValidCurrency, parseMoney, formatMoney,
  revenueByCurrency, revenueLabel,
  isValidISODate, isValidMonth, daysBetween, addDays, monthKey, monthLabel,
  addMonths, monthEnd, prettyDate, hoursLabel,
  newSite, validateSite, newEntry, validateEntry, newMetrics,
  validateMetrics, emptyState,
  siteById, metricsFor, filterEntries, totalMinutes, overduePlanned,
  upcomingRenewals, buildAlerts, dashboardStats,
  buildReport, reportTitle, renderReportHTML, emailDraft,
  csvCell, workLogCSV, exportJSON, importJSON, demoData,
};

if (typeof module !== 'undefined' && module.exports) {
  module.exports = CareCore;
}
if (typeof window !== 'undefined') {
  window.CareCore = CareCore;
}
