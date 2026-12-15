/**
 * tests/test-care.js — unit tests for js/care.js (pure logic).
 *
 * Run:  node tests/test-care.js   (or: npm test)
 * No dependencies — plain node:assert plus a tiny runner. Exits non-zero
 * when any test fails.
 *
 * The fixed "today" used everywhere is 2026-12-15, so renewal math,
 * alerts and the demo-data numbers are deterministic.
 */

'use strict';

const assert = require('node:assert/strict');
const C = require('../js/care.js');

const TODAY = '2026-12-15';

let passed = 0;
let failed = 0;
const failures = [];

function test(name, fn) {
  try {
    fn();
    passed++;
    console.log('  ok  ' + name);
  } catch (err) {
    failed++;
    failures.push(name + ' — ' + err.message);
    console.log(' FAIL  ' + name + '\n       ' + err.message);
  }
}

function baseSite(overrides) {
  return C.newSite(Object.assign({
    id: 'site-1', clientName: 'Test Client', siteName: 'Test Site',
    url: 'example.com', platform: 'wordpress',
    feeMinor: 1000000, currency: 'PKR',
  }, overrides || {}));
}

console.log('Website Care Report Builder — test suite (today = ' + TODAY + ')');
console.log('');

// ---------------------------------------------------------------------------
// Money (integer minor units)
// ---------------------------------------------------------------------------

test('parseMoney parses plain, comma and decimal amounts', () => {
  assert.equal(C.parseMoney('15000', 'PKR'), 1500000);
  assert.equal(C.parseMoney('15,000', 'PKR'), 1500000);
  assert.equal(C.parseMoney('49.99', 'USD'), 4999);
  assert.equal(C.parseMoney('0', 'GBP'), 0);
});

test('parseMoney strips a typed currency symbol or code', () => {
  assert.equal(C.parseMoney('Rs 8500', 'PKR'), 850000);
  assert.equal(C.parseMoney('$120', 'USD'), 12000);
  assert.equal(C.parseMoney('AED 300', 'AED'), 30000);
});

test('parseMoney rounds extra decimals half-up to the minor unit', () => {
  assert.equal(C.parseMoney('10.005', 'USD'), 1001);
  assert.equal(C.parseMoney('10.004', 'USD'), 1000);
  assert.equal(C.parseMoney('10.999', 'USD'), 1100);
});

test('parseMoney rejects junk, negatives and empty input', () => {
  assert.equal(C.parseMoney('', 'PKR'), null);
  assert.equal(C.parseMoney('abc', 'PKR'), null);
  assert.equal(C.parseMoney('-50', 'PKR'), null);
  assert.equal(C.parseMoney(null, 'PKR'), null);
  assert.equal(C.parseMoney('1.2.3', 'PKR'), null);
});

test('formatMoney formats whole and fractional amounts per currency', () => {
  assert.equal(C.formatMoney(1500000, 'PKR'), 'Rs 15,000');
  assert.equal(C.formatMoney(4999, 'USD'), '$49.99');
  assert.equal(C.formatMoney(12000, 'GBP'), '£120');
  assert.equal(C.formatMoney(0, 'EUR'), '€0');
  assert.equal(C.formatMoney(123456789, 'INR'), '₹1,234,567.89');
});

test('revenueByCurrency groups fees and revenueLabel joins them', () => {
  const sites = [
    baseSite({ feeMinor: 1500000, currency: 'PKR' }),
    baseSite({ id: 's2', feeMinor: 850000, currency: 'PKR' }),
    baseSite({ id: 's3', feeMinor: 12000, currency: 'GBP' }),
  ];
  assert.deepEqual(C.revenueByCurrency(sites), { PKR: 2350000, GBP: 12000 });
  assert.equal(C.revenueLabel(sites), 'Rs 23,500 + £120');
  assert.equal(C.revenueLabel([]), 'Rs 0');
});

// ---------------------------------------------------------------------------
// Dates & months
// ---------------------------------------------------------------------------

test('isValidISODate accepts real dates and rejects bad ones', () => {
  assert.equal(C.isValidISODate('2026-12-15'), true);
  assert.equal(C.isValidISODate('2026-02-29'), false); // 2026 not a leap year
  assert.equal(C.isValidISODate('2024-02-29'), true);
  assert.equal(C.isValidISODate('2026-13-01'), false);
  assert.equal(C.isValidISODate('15/12/2026'), false);
  assert.equal(C.isValidISODate(''), false);
  assert.equal(C.isValidISODate(null), false);
});

test('daysBetween and addDays handle month/year boundaries', () => {
  assert.equal(C.daysBetween('2026-12-15', '2026-12-28'), 13);
  assert.equal(C.daysBetween('2026-12-15', '2026-12-01'), -14);
  assert.equal(C.addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(C.addDays('2026-03-01', -1), '2026-02-28');
});

test('month helpers: key, label, shift, end', () => {
  assert.equal(C.monthKey('2026-12-15'), '2026-12');
  assert.equal(C.monthLabel('2026-12'), 'December 2026');
  assert.equal(C.addMonths('2026-12', 1), '2027-01');
  assert.equal(C.addMonths('2026-01', -1), '2025-12');
  assert.equal(C.monthEnd('2026-02'), '2026-02-28');
  assert.equal(C.monthEnd('2026-12'), '2026-12-31');
  assert.equal(C.isValidMonth('2026-13'), false);
});

test('prettyDate and hoursLabel read naturally', () => {
  assert.equal(C.prettyDate('2026-12-28'), '28 Dec 2026');
  assert.equal(C.hoursLabel(0), '0m');
  assert.equal(C.hoursLabel(45), '45m');
  assert.equal(C.hoursLabel(180), '3h');
  assert.equal(C.hoursLabel(255), '4h 15m');
});

// ---------------------------------------------------------------------------
// Entities & validation
// ---------------------------------------------------------------------------

test('newSite normalises bad platform/currency/renewals to safe defaults', () => {
  const s = C.newSite({ clientName: ' X ', platform: 'drupal', currency: 'JPY',
    renewals: { domain: 'not-a-date', hosting: '2027-01-01' } });
  assert.equal(s.clientName, 'X');
  assert.equal(s.platform, 'wordpress');
  assert.equal(s.currency, 'PKR');
  assert.equal(s.renewals.domain, '');
  assert.equal(s.renewals.hosting, '2027-01-01');
  assert.equal(s.renewals.ssl, '');
});

test('validateSite requires client and site identity, checks email/URL', () => {
  assert.equal(C.validateSite(baseSite()).ok, true);
  assert.equal(C.validateSite(baseSite({ clientName: '' })).ok, false);
  assert.equal(C.validateSite(baseSite({ siteName: '', url: '' })).ok, false);
  assert.equal(C.validateSite(baseSite({ contactEmail: 'nope' })).ok, false);
  assert.equal(C.validateSite(baseSite({ url: 'not a url' })).ok, false);
  assert.equal(C.validateSite(baseSite({ url: 'https://example.co.uk/path' })).ok, true);
});

test('newEntry defaults unknown category/status; validateEntry catches gaps', () => {
  const e = C.newEntry({ siteId: 'site-1', date: '2026-12-01',
    category: 'weird', title: 'Work', minutes: 30, status: 'later' });
  assert.equal(e.category, 'other');
  assert.equal(e.status, 'done');
  assert.equal(C.validateEntry(e, [baseSite()]).ok, true);
  assert.equal(C.validateEntry(C.newEntry({ title: 'x' }), [baseSite()]).ok, false);
  assert.equal(C.validateEntry(C.newEntry({
    siteId: 'ghost', date: '2026-12-01', title: 'x',
  }), [baseSite()]).ok, false);
  assert.equal(C.validateEntry(C.newEntry({
    siteId: 'site-1', date: '2026-12-01', title: 'x', minutes: 2000,
  }), [baseSite()]).ok, false);
});

test('newMetrics clamps scores/uptime and keeps nulls for unknowns', () => {
  const m = C.newMetrics({ siteId: 'site-1', month: '2026-12',
    uptimePct: 104, backups: -3, updates: 5, security: 'bogus',
    speedBefore: 130, speedAfter: '' });
  assert.equal(m.uptimePct, 100);
  assert.equal(m.backups, 0);
  assert.equal(m.security, 'not-run');
  assert.equal(m.speedBefore, 100);
  assert.equal(m.speedAfter, null);
  assert.equal(C.validateMetrics(m).ok, true);
  assert.equal(C.validateMetrics(C.newMetrics({ month: '2026-12' })).ok, false);
});

// ---------------------------------------------------------------------------
// Queries
// ---------------------------------------------------------------------------

test('filterEntries filters by site, month, category and status', () => {
  const demo = C.demoData();
  assert.equal(C.filterEntries(demo.entries, { month: '2026-12', status: 'done' }).length, 9);
  assert.equal(C.filterEntries(demo.entries, { siteId: 'site-dental' }).length, 10);
  assert.equal(C.filterEntries(demo.entries, { category: 'security', status: 'done' }).length, 3);
  assert.equal(C.filterEntries(demo.entries, { status: 'planned' }).length, 4);
  assert.equal(C.filterEntries(demo.entries, {}).length, 21);
});

test('filterEntries sorts by date then title', () => {
  const entries = [
    C.newEntry({ id: 'b', siteId: 's', date: '2026-12-02', title: 'B' }),
    C.newEntry({ id: 'a', siteId: 's', date: '2026-12-01', title: 'A' }),
  ];
  assert.deepEqual(C.filterEntries(entries, {}).map((e) => e.id), ['a', 'b']);
});

test('overduePlanned finds only past-due planned items', () => {
  const demo = C.demoData();
  const overdue = C.overduePlanned(demo.entries, TODAY);
  assert.equal(overdue.length, 1);
  assert.equal(overdue[0].title, 'Renew domain before expiry');
  assert.equal(C.overduePlanned(demo.entries, '2026-12-01').length, 0);
});

// ---------------------------------------------------------------------------
// Renewals & alerts (thresholds)
// ---------------------------------------------------------------------------

test('upcomingRenewals includes expired, sorts soonest, respects window', () => {
  const sites = [baseSite({ renewals: {
    domain: '2026-12-28', hosting: '2026-12-10', ssl: '2027-06-01',
  } })];
  const soon = C.upcomingRenewals(sites, TODAY, 45);
  assert.deepEqual(soon.map((r) => r.type), ['hosting', 'domain']);
  assert.equal(soon[0].daysLeft, -5);
  assert.equal(soon[1].daysLeft, 13);
  assert.equal(C.upcomingRenewals(sites, TODAY, 7).length, 1);
});

test('renewal alert severity: expired=critical, <=14d=high, <=45d=low', () => {
  const state = C.emptyState();
  state.sites = [
    baseSite({ id: 'a', siteName: 'A', renewals: { domain: '2026-12-14' } }),
    baseSite({ id: 'b', siteName: 'B', renewals: { domain: '2026-12-29' } }), // 14d
    baseSite({ id: 'c', siteName: 'C', renewals: { domain: '2026-12-30' } }), // 15d
    baseSite({ id: 'd', siteName: 'D', renewals: { domain: '2027-03-01' } }), // >45d
  ];
  // Give every site work this + last month so only renewal alerts fire.
  state.entries = state.sites.flatMap((s) => [
    C.newEntry({ siteId: s.id, date: '2026-11-10', title: 'Nov work' }),
    C.newEntry({ siteId: s.id, date: '2026-12-10', title: 'Dec work' }),
  ]);
  const alerts = C.buildAlerts(state, TODAY);
  assert.deepEqual(alerts.map((a) => a.severity), ['critical', 'high', 'low']);
  assert.match(alerts[0].message, /expired 1 day ago/);
});

test('alerts flag no-work-this-month, empty last report, overdue planned', () => {
  const state = C.emptyState();
  state.sites = [baseSite()];
  state.entries = [C.newEntry({ siteId: 'site-1', date: '2026-12-01',
    title: 'Promised thing', status: 'planned' })];
  const kinds = C.buildAlerts(state, TODAY).map((a) => a.kind);
  assert.ok(kinds.includes('no-work-this-month'));
  assert.ok(kinds.includes('report-empty'));
  assert.ok(kinds.includes('planned-overdue'));
});

test('alerts flag security issues (high) and uptime below 99% (medium)', () => {
  const state = C.emptyState();
  state.sites = [baseSite()];
  state.entries = [
    C.newEntry({ siteId: 'site-1', date: '2026-11-10', title: 'Nov' }),
    C.newEntry({ siteId: 'site-1', date: '2026-12-10', title: 'Dec' }),
  ];
  state.metrics = [C.newMetrics({ siteId: 'site-1', month: '2026-12',
    uptimePct: 98.5, security: 'issues' })];
  const alerts = C.buildAlerts(state, TODAY);
  assert.equal(alerts.find((a) => a.kind === 'security-issues').severity, 'high');
  assert.equal(alerts.find((a) => a.kind === 'low-uptime').severity, 'medium');
});

test('alerts are severity-ranked critical first', () => {
  const demo = C.demoData();
  const alerts = C.buildAlerts(demo, TODAY);
  const ranks = alerts.map((a) => C.SEVERITIES.indexOf(a.severity));
  assert.deepEqual(ranks, ranks.slice().sort((x, y) => x - y));
});

// ---------------------------------------------------------------------------
// Dashboard + demo data integrity (hand-verified numbers)
// ---------------------------------------------------------------------------

test('demo data: 3 sites, revenue Rs 23,500 + £120', () => {
  const demo = C.demoData();
  assert.equal(demo.sites.length, 3);
  assert.equal(C.revenueLabel(demo.sites), 'Rs 23,500 + £120');
});

test('demo data: December 2026 = 9 done tasks, 255 minutes (4h 15m)', () => {
  const demo = C.demoData();
  const dec = C.filterEntries(demo.entries, { month: '2026-12', status: 'done' });
  assert.equal(dec.length, 9);
  assert.equal(C.totalMinutes(dec), 255);
  assert.equal(C.hoursLabel(C.totalMinutes(dec)), '4h 15m');
});

test('demo dashboard on 2026-12-15: reports 3 ready / 0 due', () => {
  const stats = C.dashboardStats(C.demoData(), TODAY);
  assert.equal(stats.siteCount, 3);
  assert.equal(stats.reportsReady, 3);
  assert.equal(stats.reportsDue, 0);
  assert.equal(stats.reportMonth, '2026-11');
  assert.equal(stats.minutesThisMonth, 255);
});

test('demo alerts: dental domain high (13d), overdue planned medium', () => {
  const alerts = C.buildAlerts(C.demoData(), TODAY);
  const high = alerts.filter((a) => a.severity === 'high');
  assert.equal(high.length, 1);
  assert.match(high[0].message, /Domain for BrightSmile Dental renews in 13 days/);
  assert.ok(alerts.some((a) => a.kind === 'planned-overdue' && a.severity === 'medium'));
  assert.equal(alerts.some((a) => a.severity === 'critical'), false);
});

test('demo renewals within 45 days: dental domain+SSL, law domain', () => {
  const soon = C.upcomingRenewals(C.demoData().sites, TODAY, 45);
  assert.deepEqual(soon.map((r) => r.siteId + ':' + r.type),
    ['site-dental:domain', 'site-law:domain', 'site-dental:ssl']);
});

test('every demo record passes its own validation', () => {
  const demo = C.demoData();
  demo.sites.forEach((s) => assert.equal(C.validateSite(s).ok, true, s.id));
  demo.entries.forEach((e) =>
    assert.equal(C.validateEntry(e, demo.sites).ok, true, e.id));
  demo.metrics.forEach((m) => assert.equal(C.validateMetrics(m).ok, true, m.id));
});

// ---------------------------------------------------------------------------
// Report model
// ---------------------------------------------------------------------------

test('buildReport groups done work by category in report order', () => {
  const report = C.buildReport(C.demoData(), 'site-dental', '2026-12', TODAY);
  assert.deepEqual(report.groups.map((g) => g.category),
    ['update', 'backup', 'security', 'content']);
  assert.equal(report.summary.doneCount, 4);
  assert.equal(report.summary.minutes, 95); // 35+15+20+25
  assert.equal(report.summary.hoursLabel, '1h 35m');
  assert.equal(report.monthLabel, 'December 2026');
});

test('buildReport includes metrics, upcoming renewals and planned work', () => {
  const report = C.buildReport(C.demoData(), 'site-dental', '2026-12', TODAY);
  assert.equal(report.metrics.uptimePct, 100);
  assert.deepEqual(report.renewalsUpcoming.map((r) => r.type), ['domain', 'ssl']);
  assert.deepEqual(report.plannedNext.map((e) => e.id), ['e19']);
  assert.deepEqual(report.plannedOutstanding.map((e) => e.id), ['e18']);
});

test('buildReport returns null for unknown site or bad month', () => {
  const demo = C.demoData();
  assert.equal(C.buildReport(demo, 'ghost', '2026-12', TODAY), null);
  assert.equal(C.buildReport(demo, 'site-dental', 'Dec 2026', TODAY), null);
});

test('buildReport for an empty month has zero summary and no groups', () => {
  const report = C.buildReport(C.demoData(), 'site-bakery', '2026-10', TODAY);
  assert.equal(report.summary.doneCount, 0);
  assert.deepEqual(report.groups, []);
  assert.equal(report.metrics, null);
});

test('report uses branding settings, falls back safely', () => {
  const demo = C.demoData();
  const report = C.buildReport(demo, 'site-law', '2026-11', TODAY);
  assert.equal(report.businessName, 'Northgate Web Care');
  assert.equal(report.accent, '#1d4ed8');
  demo.settings = { businessName: '', accent: 'not-a-colour' };
  const fallback = C.buildReport(demo, 'site-law', '2026-11', TODAY);
  assert.equal(fallback.businessName, 'Your website care team');
  assert.equal(fallback.accent, C.DEFAULT_ACCENT);
});

// ---------------------------------------------------------------------------
// Report HTML export (self-contained) + escaping
// ---------------------------------------------------------------------------

test('renderReportHTML is one self-contained file: inline CSS, no JS, no external refs', () => {
  const html = C.renderReportHTML(
    C.buildReport(C.demoData(), 'site-dental', '2026-12', TODAY));
  assert.match(html, /^<!DOCTYPE html>/);
  assert.match(html, /<style>/);
  assert.equal(/<script/i.test(html), false);
  assert.equal(/https?:\/\//.test(html), false);
  assert.equal(/<link/i.test(html), false);
  assert.equal(/<img/i.test(html), false);
});

test('renderReportHTML contains summary, work, metrics, renewals, planned', () => {
  const html = C.renderReportHTML(
    C.buildReport(C.demoData(), 'site-dental', '2026-12', TODAY));
  assert.match(html, /Website Care Report/);
  assert.match(html, /BrightSmile Dental/);
  assert.match(html, /December 2026/);
  assert.match(html, /Updated WordPress core and 6 plugins/);
  assert.match(html, /100%/); // uptime stat
  assert.match(html, /Coming up for renewal/);
  assert.match(html, /Planned next/);
  assert.match(html, /Northgate Web Care/);
  assert.match(html, /Rs 15,000 \/ month/);
});

test('renderReportHTML escapes user-typed HTML everywhere', () => {
  const state = C.emptyState();
  state.sites = [baseSite({ clientName: '<script>alert(1)</script>',
    siteName: 'A & B "Quotes"' })];
  state.entries = [C.newEntry({ siteId: 'site-1', date: '2026-12-01',
    title: '<b>Bold</b> claim', detail: "It's <i>fine</i>" })];
  const html = C.renderReportHTML(C.buildReport(state, 'site-1', '2026-12', TODAY));
  assert.equal(html.includes('<script>alert(1)</script>'), false);
  assert.equal(html.includes('<b>Bold</b>'), false);
  assert.match(html, /&lt;b&gt;Bold&lt;\/b&gt;/);
  assert.match(html, /A &amp; B &quot;Quotes&quot;/);
});

test('escapeHtml covers all five special characters', () => {
  assert.equal(C.escapeHtml('<a href="x">\'&\'</a>'),
    '&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;');
  assert.equal(C.escapeHtml(null), '');
});

// ---------------------------------------------------------------------------
// Email draft
// ---------------------------------------------------------------------------

test('emailDraft has subject, summary numbers and sign-off', () => {
  const draft = C.emailDraft(
    C.buildReport(C.demoData(), 'site-dental', '2026-12', TODAY));
  assert.match(draft, /^Subject: Your website care report for December 2026/);
  assert.match(draft, /Hi Dr\. Ayesha Khan,/);
  assert.match(draft, /4 maintenance tasks completed \(1h 35m of care work\)/);
  assert.match(draft, /Uptime: 100%/);
  assert.match(draft, /domain renews on 28 Dec 2026/);
  assert.match(draft, /Northgate Web Care$/);
});

test('emailDraft mentions speed improvement only when both scores exist', () => {
  const demo = C.demoData();
  const dental = C.emailDraft(C.buildReport(demo, 'site-dental', '2026-11', TODAY));
  assert.match(dental, /Speed score improved from 71 to 84/);
  const bakery = C.emailDraft(C.buildReport(demo, 'site-bakery', '2026-11', TODAY));
  assert.equal(/Speed score/.test(bakery), false);
});

// ---------------------------------------------------------------------------
// CSV export
// ---------------------------------------------------------------------------

test('workLogCSV has header, one row per entry, site names resolved', () => {
  const csv = C.workLogCSV(C.demoData());
  const lines = csv.trim().split('\n');
  assert.equal(lines[0], 'Date,Client,Site,Category,Title,Detail,Minutes,Status');
  assert.equal(lines.length, 22); // header + 21 entries
  assert.match(csv, /2026-12-02,BrightSmile Dental Clinic,BrightSmile Dental,Updates,/);
});

test('csvCell quotes commas, quotes and newlines', () => {
  assert.equal(C.csvCell('plain'), 'plain');
  assert.equal(C.csvCell('a,b'), '"a,b"');
  assert.equal(C.csvCell('say "hi"'), '"say ""hi"""');
  assert.equal(C.csvCell('line1\nline2'), '"line1\nline2"');
});

test('workLogCSV escapes tricky titles instead of breaking columns', () => {
  const state = C.emptyState();
  state.sites = [baseSite()];
  state.entries = [C.newEntry({ siteId: 'site-1', date: '2026-12-01',
    title: 'Fixed "checkout", finally', minutes: 20 })];
  const csv = C.workLogCSV(state);
  assert.match(csv, /"Fixed ""checkout"", finally"/);
});

// ---------------------------------------------------------------------------
// JSON export / tolerant import
// ---------------------------------------------------------------------------

test('export -> import round-trips the whole demo state', () => {
  const demo = C.demoData();
  const result = C.importJSON(C.exportJSON(demo));
  assert.equal(result.ok, true);
  assert.deepEqual(result.warnings, []);
  assert.equal(result.state.sites.length, 3);
  assert.equal(result.state.entries.length, 21);
  assert.equal(result.state.metrics.length, 6);
  assert.equal(C.revenueLabel(result.state.sites), 'Rs 23,500 + £120');
  assert.equal(result.state.settings.businessName, 'Northgate Web Care');
});

test('importJSON rejects non-JSON and unrecognisable shapes', () => {
  assert.equal(C.importJSON('not json {').ok, false);
  assert.equal(C.importJSON('{"hello": 1}').ok, false);
  assert.equal(C.importJSON('42').ok, false);
});

test('importJSON keeps valid records, drops invalid ones with warnings', () => {
  const text = JSON.stringify({
    settings: { businessName: 'Test Co', accent: 'banana' },
    sites: [
      { id: 'good', clientName: 'Good Client', siteName: 'Good Site' },
      { id: 'bad', clientName: '', siteName: '' },
    ],
    entries: [
      { id: 'e1', siteId: 'good', date: '2026-12-01', title: 'Real work' },
      { id: 'e2', siteId: 'ghost', date: '2026-12-01', title: 'Orphan' },
      { id: 'e3', siteId: 'good', date: 'nope', title: 'Bad date' },
    ],
    metrics: [
      { id: 'm1', siteId: 'good', month: '2026-12', uptimePct: 99.9 },
      { id: 'm2', siteId: 'ghost', month: '2026-12' },
    ],
  });
  const result = C.importJSON(text);
  assert.equal(result.ok, true);
  assert.equal(result.state.sites.length, 1);
  assert.equal(result.state.entries.length, 1);
  assert.equal(result.state.metrics.length, 1);
  assert.equal(result.state.settings.accent, C.DEFAULT_ACCENT);
  assert.ok(result.warnings.length >= 4);
});

// ---------------------------------------------------------------------------
// Misc core behaviour
// ---------------------------------------------------------------------------

test('isValidAccent accepts hex colours only', () => {
  assert.equal(C.isValidAccent('#1d4ed8'), true);
  assert.equal(C.isValidAccent('#abc'), true);
  assert.equal(C.isValidAccent('blue'), false);
  assert.equal(C.isValidAccent('#12345'), false);
  assert.equal(C.isValidAccent(''), false);
});

test('labels fall back gracefully for unknown ids', () => {
  assert.equal(C.platformLabel('shopify'), 'Shopify');
  assert.equal(C.platformLabel('drupal'), 'Other');
  assert.equal(C.categoryLabel('security'), 'Security');
  assert.equal(C.categoryLabel('weird'), 'Other work');
});

test('dashboardStats on empty state is all zeros, no crash', () => {
  const stats = C.dashboardStats(C.emptyState(), TODAY);
  assert.equal(stats.siteCount, 0);
  assert.equal(stats.revenueLabel, 'Rs 0');
  assert.equal(stats.minutesThisMonth, 0);
  assert.deepEqual(stats.alerts, []);
  assert.deepEqual(stats.renewalsSoon, []);
});

test('money round-trips: parse then format returns the same amount', () => {
  assert.equal(C.formatMoney(C.parseMoney('23,500', 'PKR'), 'PKR'), 'Rs 23,500');
  assert.equal(C.formatMoney(C.parseMoney('49.99', 'USD'), 'USD'), '$49.99');
});

test('dashboard counts a site with no last-month work as report due', () => {
  const state = C.emptyState();
  state.sites = [baseSite(), baseSite({ id: 'site-2', siteName: 'Second' })];
  state.entries = [C.newEntry({ siteId: 'site-1', date: '2026-11-05', title: 'Nov work' })];
  const stats = C.dashboardStats(state, TODAY);
  assert.equal(stats.reportsReady, 1);
  assert.equal(stats.reportsDue, 1);
});

test('month filter never leaks entries from neighbouring months', () => {
  const demo = C.demoData();
  const jan = C.filterEntries(demo.entries, { month: '2027-01' });
  assert.equal(jan.length, 3);
  assert.ok(jan.every((e) => e.status === 'planned'));
  assert.equal(C.filterEntries(demo.entries, { month: '2026-11', status: 'done' }).length, 8);
});

test('report HTML for an empty month explains instead of showing blanks', () => {
  const html = C.renderReportHTML(
    C.buildReport(C.demoData(), 'site-bakery', '2026-10', TODAY));
  assert.match(html, /No maintenance tasks were logged this month/);
  assert.equal(/Health check/.test(html), false); // no metrics that month
});

test('report HTML shows the speed before/after line when recorded', () => {
  const html = C.renderReportHTML(
    C.buildReport(C.demoData(), 'site-dental', '2026-11', TODAY));
  assert.match(html, /Speed score \(before → after\)/);
  assert.match(html, /71 → 84/);
});

test('upcomingRenewals ignores sites with no renewal dates set', () => {
  assert.deepEqual(C.upcomingRenewals([baseSite()], TODAY, 365), []);
  assert.deepEqual(C.upcomingRenewals([], TODAY, 45), []);
});

test('importJSON also accepts a bare state object without the app wrapper', () => {
  const bare = JSON.stringify({ sites: [{ id: 'x', clientName: 'C', siteName: 'S' }],
    entries: [], metrics: [] });
  const result = C.importJSON(bare);
  assert.equal(result.ok, true);
  assert.equal(result.state.sites.length, 1);
});

// ---------------------------------------------------------------------------

console.log('');
console.log(passed + ' passed, ' + failed + ' failed');
if (failed > 0) {
  console.log('Failures:');
  failures.forEach((f) => console.log('  - ' + f));
  process.exit(1);
}
