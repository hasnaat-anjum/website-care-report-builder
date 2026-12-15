/**
 * scripts/generate-example.js
 *
 * Regenerates the files in examples/ from the built-in fictional demo
 * data, using the exact same export functions the app uses — so the
 * sample report is real output, never hand-written.
 *
 * Run:  node scripts/generate-example.js   (or: npm run example)
 */

'use strict';

const fs = require('node:fs');
const path = require('node:path');
const C = require('../js/care.js');

const TODAY = '2026-12-15'; // fixed, so the example never drifts
const demo = C.demoData();
const examplesDir = path.join(__dirname, '..', 'examples');
fs.mkdirSync(examplesDir, { recursive: true });

// 1. The demo data itself, in the app's own backup format.
fs.writeFileSync(path.join(examplesDir, 'demo-data.json'),
  C.exportJSON(demo) + '\n');

// 2. A real exported client report: BrightSmile Dental, December 2026.
const report = C.buildReport(demo, 'site-dental', '2026-12', TODAY);
fs.writeFileSync(path.join(examplesDir, 'sample-care-report.html'),
  C.renderReportHTML(report));

// 3. The matching ready-to-send email draft.
fs.writeFileSync(path.join(examplesDir, 'sample-email-draft.txt'),
  C.emailDraft(report) + '\n');

console.log('examples/ regenerated: demo-data.json, sample-care-report.html, sample-email-draft.txt');
