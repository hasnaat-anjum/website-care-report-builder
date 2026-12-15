# 🛡️ Website Care Report Builder

**Log the maintenance work you do for each client website — then send a polished monthly report that proves your care plan is worth every rupee/dollar.**

Free, offline, no account. Works for **any** platform (WordPress, Shopify, Webflow, custom code…), with **unlimited sites**, and your client data never leaves your browser.

![License: MIT](https://img.shields.io/badge/license-MIT-green.svg)
![Dependencies: none](https://img.shields.io/badge/dependencies-none-blue.svg)
![Tests: 55 passing](https://img.shields.io/badge/tests-55%20passing-brightgreen.svg)

## The problem it fills

If you maintain client websites on a monthly care plan, the hardest part is not the work — it is **proving** the work. Clients who never hear from you start wondering what they are paying for, and quietly cancel.

The existing tools for this are paid SaaS dashboards built only for WordPress (ManageWP / MainWP style), or free tiers limited to a single site behind an account. If your clients are on Shopify, Webflow or hand-coded sites — or you simply do not want your client list sitting on someone else's server — there was nothing simple and free.

Website Care Report Builder is that missing tool: log the work as you do it, and at month end generate a client-ready report in one click.

## Who it benefits

- **Freelancers** running monthly website care / maintenance plans
- **Small agencies** looking after a handful of client sites on mixed platforms
- **eBay/Shopify store managers** who also maintain client stores
- Anyone who needs to show a client, in plain English, what was done this month

## Features

- **Sites** — add/edit/delete client sites: client, site name/URL, platform, care-plan monthly fee (PKR, USD, GBP, EUR, INR, AED), report contact, and domain / hosting / SSL renewal dates. Money is handled in integer minor units, never floats.
- **Work log** — entries per site with date, category (Updates, Backups, Security, Content edits, Fixes, Checks, Speed, Other), a plain-English title + detail, minutes spent, and done/planned status. Filter by site, month, category and status. Mark planned work done in one click.
- **Monthly metrics** — per site + month: uptime %, backups taken, updates applied, security scan result, and optional speed score before → after.
- **Dashboard** — total sites, care-plan monthly revenue (grouped by currency), hours logged this month, last month's reports ready vs due, renewals coming in the next 45 days, and severity-ranked alerts: expired renewal (critical), renewal within 14 days or security issues (high), no work logged this month / overdue planned work / uptime below 99% (medium), and more.
- **Report builder** — pick a site + month and get a live preview of a client-ready report with your business name and accent colour: summary stats, work grouped by category in plain English, health-check metrics, upcoming renewals, and next month's planned work.
- **Three ways to send it** — download one self-contained HTML file (inline CSS, no JavaScript, no external files — safe to email as an attachment), Print / Save as PDF, or copy a ready-to-send email draft that summarises the month.
- **Your data, your browser** — everything persists in `localStorage` only. JSON backup export/import (tolerant: valid records are kept, invalid ones reported), CSV export of the whole work log, one-click fictional demo data, and clear-all.
- **Validation + empty states everywhere** — bad fees, emails, dates and imports are caught with plain-English messages, never silent corruption.

## How to use

No build step, no install, no server:

1. Download or clone this repo.
2. Open `index.html` in any modern browser.
3. (Optional) Go to **Data & settings → Load demo data** to explore with three fictional clients.
4. Add your real client sites, log work as you do it, record monthly metrics, and build each client's report at month end.

> Tip: bookmark the file or pin the tab. Because data lives in your browser's localStorage, use the same browser each time — and export a JSON backup regularly.

## Demo

Click **Load demo data** to get three fictional care-plan clients — a dental clinic (WordPress, Rs 15,000/month), a bakery (Shopify, Rs 8,500/month) and a law firm (Webflow, £120/month) — with November + December 2026 work logs, a domain renewal expiring soon, and one overdue planned item, so the dashboard alerts have something to show.

Real output generated from that demo data lives in [`examples/`](examples/):

- [`sample-care-report.html`](examples/sample-care-report.html) — the exported December 2026 report for the dental clinic (open it in a browser)
- [`sample-email-draft.txt`](examples/sample-email-draft.txt) — the matching ready-to-send email
- [`demo-data.json`](examples/demo-data.json) — the demo data in the app's own backup format (import it to try)

Regenerate them any time with `npm run example`.

## Technologies

- Plain **HTML / CSS / vanilla JavaScript** — zero dependencies, no build step
- Pure-logic core (`js/care.js`) with no DOM dependency, unit-tested in Node; persistence (`js/store.js`) is versioned localStorage with a corrupt-data fallback; UI (`js/app.js`) only renders and wires events
- All dates are ISO strings; "today" is injected into the pure logic so renewal/alert math is fully testable

## Project structure

```
website-care-report-builder/
├── index.html                  # the app (open this)
├── css/
│   └── styles.css              # navy professional theme
├── js/
│   ├── care.js                 # pure core: money, dates, alerts, reports, CSV/JSON
│   ├── store.js                # localStorage persistence + file downloads
│   └── app.js                  # UI rendering and event wiring
├── tests/
│   └── test-care.js            # Node test suite (no dependencies)
├── examples/                   # real generated sample report, email, demo data
├── scripts/
│   └── generate-example.js     # regenerates examples/ from demo data
├── package.json
└── LICENSE
```

## Tests

```bash
npm test          # or: node tests/test-care.js
```

55 tests cover money parsing/formatting, renewal alert thresholds, month filtering, report grouping, the self-contained HTML export, HTML escaping, the email draft, CSV escaping, tolerant JSON import, and demo-data integrity (hand-verified numbers).

## Privacy

There is no server, no account, no analytics and no tracking. Your client names, fees and work logs are stored only in your own browser's localStorage. Exported reports contain only what you choose to put in them. Private site notes are never included in a report.

## License

MIT — free to use, modify and share. See [LICENSE](LICENSE).

---

Built by **Hasnaat Anjum** ([@hasnaat-anjum](https://github.com/hasnaat-anjum)) as Day 36 of a daily open-source project series — one complete, practical, free tool every day for freelancers, sellers, marketers and small businesses.
