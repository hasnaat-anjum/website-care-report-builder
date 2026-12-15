/**
 * website-care-report-builder — js/app.js
 *
 * UI layer only: renders state and wires events. All rules (money,
 * alerts, report building, import validation) live in js/care.js;
 * persistence lives in js/store.js.
 */

'use strict';

(function () {
  var core = window.CareCore;
  var store = window.CareStore;
  var esc = core.escapeHtml;

  var state = store.load();

  function todayISO() {
    var now = new Date();
    var pad = function (n) { return String(n).padStart(2, '0'); };
    return now.getFullYear() + '-' + pad(now.getMonth() + 1) + '-' + pad(now.getDate());
  }

  function $(id) { return document.getElementById(id); }

  function save() {
    if (!store.save(state)) {
      window.alert('Could not save to browser storage (it may be full or blocked). ' +
        'Export a JSON backup from Data & settings to keep your work safe.');
    }
  }

  function showError(id, errors) {
    var el = $(id);
    if (!errors || errors.length === 0) { el.hidden = true; el.textContent = ''; return; }
    el.hidden = false;
    el.textContent = errors.join(' ');
  }

  function emptyStateHtml(message) {
    return '<div class="empty">' + esc(message) + '</div>';
  }

  // ---------------------------------------------------------------------
  // Tabs
  // ---------------------------------------------------------------------

  document.querySelectorAll('.tab-btn').forEach(function (btn) {
    btn.addEventListener('click', function () {
      document.querySelectorAll('.tab-btn').forEach(function (b) {
        b.classList.toggle('active', b === btn);
      });
      document.querySelectorAll('.tab-panel').forEach(function (panel) {
        panel.classList.toggle('active', panel.id === 'tab-' + btn.dataset.tab);
      });
    });
  });

  // ---------------------------------------------------------------------
  // Shared select options
  // ---------------------------------------------------------------------

  function fillSelect(el, options, keepValue) {
    var current = keepValue ? el.value : '';
    el.innerHTML = options.map(function (o) {
      return '<option value="' + esc(o.value) + '">' + esc(o.label) + '</option>';
    }).join('');
    if (current && options.some(function (o) { return o.value === current; })) {
      el.value = current;
    }
  }

  function siteOptions(includeAll) {
    var opts = state.sites.map(function (s) {
      return { value: s.id, label: (s.siteName || s.clientName) + ' — ' + s.clientName };
    });
    return includeAll ? [{ value: 'all', label: 'All sites' }].concat(opts) : opts;
  }

  function refreshSelects() {
    fillSelect($('site-platform'), core.PLATFORMS.map(function (p) {
      return { value: p.id, label: p.label };
    }), true);
    fillSelect($('site-currency'), core.CURRENCIES.map(function (c) {
      return { value: c.code, label: c.code };
    }), true);
    fillSelect($('entry-site'), siteOptions(false), true);
    fillSelect($('metrics-site'), siteOptions(false), true);
    fillSelect($('report-site'), siteOptions(false), true);
    fillSelect($('filter-site'), siteOptions(true), true);
    fillSelect($('entry-category'), core.CATEGORIES.map(function (c) {
      return { value: c.id, label: c.label };
    }), true);
    fillSelect($('filter-category'),
      [{ value: 'all', label: 'All categories' }].concat(core.CATEGORIES.map(function (c) {
        return { value: c.id, label: c.label };
      })), true);
    fillSelect($('metrics-security'), core.SECURITY_RESULTS.map(function (s) {
      return { value: s.id, label: s.label };
    }), true);
  }

  // ---------------------------------------------------------------------
  // Dashboard
  // ---------------------------------------------------------------------

  function renderDashboard() {
    var today = todayISO();
    var stats = core.dashboardStats(state, today);
    var cards = [
      { value: String(stats.siteCount), label: 'sites on care plans' },
      { value: stats.revenueLabel, label: 'care-plan revenue / month' },
      { value: stats.hoursThisMonthLabel, label: 'care work in ' + core.monthLabel(core.monthKey(today)) },
      { value: stats.reportsReady + ' ready · ' + stats.reportsDue + ' due',
        label: core.monthLabel(stats.reportMonth) + ' reports' },
    ];
    $('dash-stats').innerHTML = cards.map(function (c) {
      return '<div class="stat"><div class="stat-value">' + esc(c.value) +
        '</div><div class="stat-label">' + esc(c.label) + '</div></div>';
    }).join('');

    $('dash-alerts').innerHTML = stats.alerts.length === 0
      ? emptyStateHtml(state.sites.length === 0
          ? 'No sites yet. Add your first client site, or load the demo data from Data & settings to see how it works.'
          : 'All clear — no renewals, overdue work or missing logs need attention.')
      : stats.alerts.map(function (a) {
          return '<div class="alert ' + esc(a.severity) + '"><span class="sev">' +
            esc(a.severity) + '</span>' + esc(a.message) + '</div>';
        }).join('');

    $('dash-renewals').innerHTML = stats.renewalsSoon.length === 0
      ? emptyStateHtml('Nothing renews in the next 45 days.')
      : '<table class="table"><tr><th>Site</th><th>Renews</th><th>Date</th><th>In</th></tr>' +
        stats.renewalsSoon.map(function (r) {
          var when = r.daysLeft < 0 ? Math.abs(r.daysLeft) + 'd ago'
            : r.daysLeft === 0 ? 'today' : r.daysLeft + 'd';
          return '<tr><td>' + esc(r.siteName) + '</td><td>' + esc(r.typeLabel) +
            '</td><td>' + esc(core.prettyDate(r.date)) + '</td><td>' + esc(when) +
            '</td></tr>';
        }).join('') + '</table>';

    $('dash-sites').innerHTML = state.sites.length === 0
      ? emptyStateHtml('No client sites yet — add one in the Sites tab.')
      : '<table class="table"><tr><th>Site</th><th>Client</th><th>Platform</th>' +
        '<th>Fee / month</th><th>Work this month</th></tr>' +
        state.sites.map(function (s) {
          var done = core.filterEntries(state.entries, {
            siteId: s.id, month: core.monthKey(today), status: 'done',
          });
          return '<tr><td><strong>' + esc(s.siteName || s.clientName) + '</strong>' +
            (s.url ? '<br><span class="muted">' + esc(s.url) + '</span>' : '') +
            '</td><td>' + esc(s.clientName) + '</td><td>' +
            esc(core.platformLabel(s.platform)) + '</td><td>' +
            esc(core.formatMoney(s.feeMinor, s.currency)) + '</td><td>' +
            done.length + ' tasks · ' + esc(core.hoursLabel(core.totalMinutes(done))) +
            '</td></tr>';
        }).join('') + '</table>';
  }

  // ---------------------------------------------------------------------
  // Sites
  // ---------------------------------------------------------------------

  function resetSiteForm() {
    $('site-form').reset();
    $('site-id').value = '';
    $('site-form-title').textContent = 'Add a site';
    $('site-submit').textContent = 'Add site';
    $('site-cancel').hidden = true;
    showError('site-error', []);
  }

  function renderSites() {
    $('site-list').innerHTML = state.sites.length === 0
      ? emptyStateHtml('No sites yet. Add your first client site with the form.')
      : state.sites.map(function (s) {
          var renewals = core.RENEWAL_TYPES
            .filter(function (r) { return s.renewals[r.id]; })
            .map(function (r) {
              return r.label + ' ' + core.prettyDate(s.renewals[r.id]);
            }).join(' · ');
          return '<div class="list-item"><span class="title">' +
            esc(s.siteName || s.clientName) + '</span> ' +
            '<span class="badge">' + esc(core.platformLabel(s.platform)) + '</span>' +
            '<div class="meta">' + esc(s.clientName) +
            (s.url ? ' · ' + esc(s.url) : '') + ' · ' +
            esc(core.formatMoney(s.feeMinor, s.currency)) + '/month' +
            (s.contactName ? ' · report to ' + esc(s.contactName) : '') + '</div>' +
            (renewals ? '<div class="meta">Renewals: ' + esc(renewals) + '</div>' : '') +
            (s.notes ? '<div class="detail">' + esc(s.notes) + '</div>' : '') +
            '<div class="actions"><button class="btn small" data-edit-site="' +
            esc(s.id) + '">Edit</button>' +
            '<button class="btn small danger" data-delete-site="' + esc(s.id) +
            '">Delete</button></div></div>';
        }).join('');

    document.querySelectorAll('[data-edit-site]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var s = core.siteById(state, btn.dataset.editSite);
        if (!s) return;
        $('site-id').value = s.id;
        $('site-client').value = s.clientName;
        $('site-name').value = s.siteName;
        $('site-url').value = s.url;
        $('site-platform').value = s.platform;
        $('site-fee').value = s.feeMinor ? String(s.feeMinor / 100) : '';
        $('site-currency').value = s.currency;
        $('site-contact').value = s.contactName;
        $('site-email').value = s.contactEmail;
        $('site-renew-domain').value = s.renewals.domain;
        $('site-renew-hosting').value = s.renewals.hosting;
        $('site-renew-ssl').value = s.renewals.ssl;
        $('site-notes').value = s.notes;
        $('site-form-title').textContent = 'Edit site';
        $('site-submit').textContent = 'Save changes';
        $('site-cancel').hidden = false;
        $('site-client').focus();
      });
    });

    document.querySelectorAll('[data-delete-site]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var s = core.siteById(state, btn.dataset.deleteSite);
        if (!s) return;
        var entryCount = state.entries.filter(function (e) {
          return e.siteId === s.id;
        }).length;
        if (!window.confirm('Delete ' + (s.siteName || s.clientName) +
            ' and its ' + entryCount + ' work-log entries? This cannot be undone.')) return;
        state.sites = state.sites.filter(function (x) { return x.id !== s.id; });
        state.entries = state.entries.filter(function (e) { return e.siteId !== s.id; });
        state.metrics = state.metrics.filter(function (m) { return m.siteId !== s.id; });
        save();
        resetSiteForm();
        renderAll();
      });
    });
  }

  $('site-form').addEventListener('submit', function (event) {
    event.preventDefault();
    var currency = $('site-currency').value;
    var feeText = $('site-fee').value.trim();
    var feeMinor = feeText === '' ? 0 : core.parseMoney(feeText, currency);
    if (feeMinor === null) {
      showError('site-error', ['Care-plan fee does not look like an amount. Try e.g. 15000 or 49.99.']);
      return;
    }
    var site = core.newSite({
      id: $('site-id').value || undefined,
      clientName: $('site-client').value,
      siteName: $('site-name').value,
      url: $('site-url').value,
      platform: $('site-platform').value,
      feeMinor: feeMinor,
      currency: currency,
      contactName: $('site-contact').value,
      contactEmail: $('site-email').value,
      renewals: {
        domain: $('site-renew-domain').value,
        hosting: $('site-renew-hosting').value,
        ssl: $('site-renew-ssl').value,
      },
      notes: $('site-notes').value,
    });
    var check = core.validateSite(site);
    if (!check.ok) { showError('site-error', check.errors); return; }
    var index = state.sites.findIndex(function (s) { return s.id === site.id; });
    if (index >= 0) state.sites[index] = site; else state.sites.push(site);
    save();
    resetSiteForm();
    renderAll();
  });

  $('site-cancel').addEventListener('click', resetSiteForm);

  // ---------------------------------------------------------------------
  // Work log
  // ---------------------------------------------------------------------

  function resetEntryForm() {
    $('entry-form').reset();
    $('entry-id').value = '';
    $('entry-date').value = todayISO();
    $('entry-minutes').value = '30';
    $('entry-form-title').textContent = 'Log work';
    $('entry-submit').textContent = 'Add entry';
    $('entry-cancel').hidden = true;
    showError('entry-error', []);
  }

  function renderEntries() {
    var today = todayISO();
    var entries = core.filterEntries(state.entries, {
      siteId: $('filter-site').value || 'all',
      month: $('filter-month').value || '',
      category: $('filter-category').value || 'all',
      status: $('filter-status').value || 'all',
    });
    var done = entries.filter(function (e) { return e.status === 'done'; });
    $('entry-summary').textContent = entries.length === 0 ? ''
      : entries.length + ' entries shown · ' + done.length + ' done (' +
        core.hoursLabel(core.totalMinutes(done)) + ')';

    $('entry-list').innerHTML = entries.length === 0
      ? emptyStateHtml(state.sites.length === 0
          ? 'Add a client site first, then log the work you do for it here.'
          : 'No entries match these filters. Log your first piece of work with the form.')
      : entries.slice().reverse().map(function (e) {
          var site = core.siteById(state, e.siteId);
          var overdue = e.status === 'planned' && e.date < today;
          return '<div class="list-item"><span class="badge">' +
            esc(core.categoryLabel(e.category)) + '</span>' +
            '<span class="badge ' + (overdue ? 'overdue' : e.status) + '">' +
            (overdue ? 'overdue' : e.status) + '</span>' +
            '<span class="title">' + esc(e.title) + '</span>' +
            '<div class="meta">' + esc(site ? (site.siteName || site.clientName) : 'Unknown site') +
            ' · ' + esc(core.prettyDate(e.date)) + ' · ' +
            esc(core.hoursLabel(e.minutes)) + '</div>' +
            (e.detail ? '<div class="detail">' + esc(e.detail) + '</div>' : '') +
            '<div class="actions"><button class="btn small" data-edit-entry="' +
            esc(e.id) + '">Edit</button>' +
            (e.status === 'planned'
              ? '<button class="btn small" data-done-entry="' + esc(e.id) +
                '">Mark done</button>' : '') +
            '<button class="btn small danger" data-delete-entry="' + esc(e.id) +
            '">Delete</button></div></div>';
        }).join('');

    document.querySelectorAll('[data-edit-entry]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var e = state.entries.find(function (x) { return x.id === btn.dataset.editEntry; });
        if (!e) return;
        $('entry-id').value = e.id;
        $('entry-site').value = e.siteId;
        $('entry-date').value = e.date;
        $('entry-category').value = e.category;
        $('entry-title').value = e.title;
        $('entry-detail').value = e.detail;
        $('entry-minutes').value = String(e.minutes);
        $('entry-status').value = e.status;
        $('entry-form-title').textContent = 'Edit entry';
        $('entry-submit').textContent = 'Save changes';
        $('entry-cancel').hidden = false;
        $('entry-title').focus();
      });
    });

    document.querySelectorAll('[data-done-entry]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var e = state.entries.find(function (x) { return x.id === btn.dataset.doneEntry; });
        if (!e) return;
        e.status = 'done';
        e.date = todayISO();
        save();
        renderAll();
      });
    });

    document.querySelectorAll('[data-delete-entry]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var e = state.entries.find(function (x) { return x.id === btn.dataset.deleteEntry; });
        if (!e || !window.confirm('Delete "' + e.title + '"?')) return;
        state.entries = state.entries.filter(function (x) { return x.id !== e.id; });
        save();
        resetEntryForm();
        renderAll();
      });
    });
  }

  $('entry-form').addEventListener('submit', function (event) {
    event.preventDefault();
    var entry = core.newEntry({
      id: $('entry-id').value || undefined,
      siteId: $('entry-site').value,
      date: $('entry-date').value,
      category: $('entry-category').value,
      title: $('entry-title').value,
      detail: $('entry-detail').value,
      minutes: Number($('entry-minutes').value),
      status: $('entry-status').value,
    });
    var check = core.validateEntry(entry, state.sites);
    if (!check.ok) { showError('entry-error', check.errors); return; }
    var index = state.entries.findIndex(function (e) { return e.id === entry.id; });
    if (index >= 0) state.entries[index] = entry; else state.entries.push(entry);
    save();
    resetEntryForm();
    renderAll();
  });

  $('entry-cancel').addEventListener('click', resetEntryForm);
  ['filter-site', 'filter-month', 'filter-category', 'filter-status'].forEach(function (id) {
    $(id).addEventListener('change', renderEntries);
  });

  // ---------------------------------------------------------------------
  // Monthly metrics
  // ---------------------------------------------------------------------

  function renderMetrics() {
    var sorted = state.metrics.slice().sort(function (a, b) {
      return a.month < b.month ? 1 : a.month > b.month ? -1 : 0;
    });
    $('metrics-list').innerHTML = sorted.length === 0
      ? emptyStateHtml('No metrics saved yet. Record uptime, backups, updates and the security scan result for each site and month.')
      : sorted.map(function (m) {
          var site = core.siteById(state, m.siteId);
          var bits = [];
          if (m.uptimePct != null) bits.push('uptime ' + m.uptimePct + '%');
          bits.push(m.backups + ' backups', m.updates + ' updates',
            'security: ' + core.securityLabel(m.security).toLowerCase());
          if (m.speedBefore != null || m.speedAfter != null) {
            bits.push('speed ' + (m.speedBefore == null ? '—' : m.speedBefore) +
              ' → ' + (m.speedAfter == null ? '—' : m.speedAfter));
          }
          return '<div class="list-item"><span class="title">' +
            esc(site ? (site.siteName || site.clientName) : 'Unknown site') +
            '</span> <span class="badge">' + esc(core.monthLabel(m.month)) + '</span>' +
            '<div class="meta">' + esc(bits.join(' · ')) + '</div>' +
            '<div class="actions"><button class="btn small" data-edit-metrics="' +
            esc(m.id) + '">Edit</button>' +
            '<button class="btn small danger" data-delete-metrics="' + esc(m.id) +
            '">Delete</button></div></div>';
        }).join('');

    document.querySelectorAll('[data-edit-metrics]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var m = state.metrics.find(function (x) { return x.id === btn.dataset.editMetrics; });
        if (!m) return;
        $('metrics-site').value = m.siteId;
        $('metrics-month').value = m.month;
        $('metrics-uptime').value = m.uptimePct == null ? '' : String(m.uptimePct);
        $('metrics-backups').value = String(m.backups);
        $('metrics-updates').value = String(m.updates);
        $('metrics-security').value = m.security;
        $('metrics-speed-before').value = m.speedBefore == null ? '' : String(m.speedBefore);
        $('metrics-speed-after').value = m.speedAfter == null ? '' : String(m.speedAfter);
      });
    });

    document.querySelectorAll('[data-delete-metrics]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var m = state.metrics.find(function (x) { return x.id === btn.dataset.deleteMetrics; });
        if (!m || !window.confirm('Delete these metrics?')) return;
        state.metrics = state.metrics.filter(function (x) { return x.id !== m.id; });
        save();
        renderAll();
      });
    });
  }

  $('metrics-form').addEventListener('submit', function (event) {
    event.preventDefault();
    var existing = core.metricsFor(state, $('metrics-site').value, $('metrics-month').value);
    var metrics = core.newMetrics({
      id: existing ? existing.id : undefined,
      siteId: $('metrics-site').value,
      month: $('metrics-month').value,
      uptimePct: $('metrics-uptime').value,
      backups: Number($('metrics-backups').value),
      updates: Number($('metrics-updates').value),
      security: $('metrics-security').value,
      speedBefore: $('metrics-speed-before').value,
      speedAfter: $('metrics-speed-after').value,
    });
    var check = core.validateMetrics(metrics);
    if (!check.ok) { showError('metrics-error', check.errors); return; }
    showError('metrics-error', []);
    var index = state.metrics.findIndex(function (m) { return m.id === metrics.id; });
    if (index >= 0) state.metrics[index] = metrics; else state.metrics.push(metrics);
    save();
    renderAll();
  });

  // ---------------------------------------------------------------------
  // Report builder
  // ---------------------------------------------------------------------

  function currentReport() {
    return core.buildReport(state, $('report-site').value,
      $('report-month').value, todayISO());
  }

  function renderReport() {
    var report = currentReport();
    if (!report) {
      $('report-preview').srcdoc = '<p style="font-family:sans-serif;padding:24px;color:#64748b">' +
        'Add a client site first — then pick it here to preview its monthly report.</p>';
      $('report-email').value = '';
      return;
    }
    $('report-preview').srcdoc = core.renderReportHTML(report);
    $('report-email').value = core.emailDraft(report);
  }

  function reportFilename(report) {
    var slug = (report.site.siteName || report.site.clientName)
      .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    return slug + '-care-report-' + report.month + '.html';
  }

  $('report-site').addEventListener('change', renderReport);
  $('report-month').addEventListener('change', renderReport);

  $('report-download').addEventListener('click', function () {
    var report = currentReport();
    if (!report) { showError('report-error', ['Pick a site and month first.']); return; }
    showError('report-error', []);
    store.download(reportFilename(report), core.renderReportHTML(report), 'text/html');
  });

  $('report-print').addEventListener('click', function () {
    var report = currentReport();
    if (!report) { showError('report-error', ['Pick a site and month first.']); return; }
    showError('report-error', []);
    var win = window.open('', '_blank');
    if (!win) {
      showError('report-error', ['Your browser blocked the print window. ' +
        'Download the HTML report instead and print that file.']);
      return;
    }
    win.document.write(core.renderReportHTML(report));
    win.document.close();
    win.focus();
    win.setTimeout(function () { win.print(); }, 300);
  });

  $('report-copy-email').addEventListener('click', function () {
    var report = currentReport();
    if (!report) { showError('report-error', ['Pick a site and month first.']); return; }
    showError('report-error', []);
    var text = core.emailDraft(report);
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () {
        $('report-copy-email').textContent = '✓ Copied!';
        window.setTimeout(function () {
          $('report-copy-email').textContent = '✉ Copy email draft';
        }, 2000);
      });
    } else {
      $('report-email').select();
      document.execCommand('copy');
    }
  });

  // ---------------------------------------------------------------------
  // Data & settings
  // ---------------------------------------------------------------------

  function renderSettings() {
    $('settings-business').value = state.settings.businessName || '';
    $('settings-accent').value = core.isValidAccent(state.settings.accent)
      ? state.settings.accent : core.DEFAULT_ACCENT;
  }

  $('settings-form').addEventListener('submit', function (event) {
    event.preventDefault();
    var accent = $('settings-accent').value;
    if (!core.isValidAccent(accent)) {
      showError('settings-error', ['Accent colour is not a valid colour.']);
      return;
    }
    showError('settings-error', []);
    state.settings.businessName = $('settings-business').value.trim();
    state.settings.accent = accent;
    save();
    renderAll();
    $('data-status').textContent = 'Branding saved — reports now use it.';
  });

  $('data-export-json').addEventListener('click', function () {
    store.download('website-care-report-builder-backup-' + todayISO() + '.json',
      core.exportJSON(state), 'application/json');
  });

  $('data-export-csv').addEventListener('click', function () {
    store.download('work-log-' + todayISO() + '.csv', core.workLogCSV(state), 'text/csv');
  });

  $('data-import-json').addEventListener('change', function (event) {
    var file = event.target.files[0];
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function () {
      var result = core.importJSON(String(reader.result));
      if (!result.ok) {
        $('data-status').textContent = 'Import failed: ' + result.warnings.join(' ');
        return;
      }
      state = result.state;
      save();
      renderAll();
      $('data-status').textContent = 'Imported ' + state.sites.length + ' sites and ' +
        state.entries.length + ' work entries.' +
        (result.warnings.length ? ' Notes: ' + result.warnings.join(' ') : '');
    };
    reader.readAsText(file);
    event.target.value = '';
  });

  $('data-demo').addEventListener('click', function () {
    if (state.sites.length > 0 &&
        !window.confirm('Replace your current data with the fictional demo data? ' +
          'Export a backup first if you want to keep it.')) return;
    state = core.demoData();
    save();
    renderAll();
    $('data-status').textContent =
      'Demo data loaded: 3 fictional clients with November + December 2026 work logs.';
  });

  $('data-clear').addEventListener('click', function () {
    if (!window.confirm('Delete ALL sites, work entries and metrics from this browser? ' +
        'This cannot be undone.')) return;
    state = core.emptyState();
    store.clear();
    save();
    renderAll();
    $('data-status').textContent = 'All data cleared.';
  });

  // ---------------------------------------------------------------------
  // Init
  // ---------------------------------------------------------------------

  function renderAll() {
    refreshSelects();
    renderDashboard();
    renderSites();
    renderEntries();
    renderMetrics();
    renderReport();
    renderSettings();
  }

  var thisMonth = core.monthKey(todayISO());
  $('entry-date').value = todayISO();
  $('metrics-month').value = thisMonth;
  $('report-month').value = core.addMonths(thisMonth, -1);
  renderAll();
})();
