window.AttendanceFeatureViews = window.AttendanceFeatureViews || {};
  /* ============================================================
     VIEW — হিসাব ও খরচ (শুধু admin)
     ভর্তি হাদিয়া (payment_status = 'received') ও মাসিক হাদিয়া
     (status = 'verified') থেকে আসা টাকার বণ্টন, admin-নিয়ন্ত্রিত
     শতাংশ এবং অন্যান্য খাতের খরচ (sql/expenses.sql)।
     ============================================================ */
  function viewExpenses(main, token) {
    if (!isAdmin()) { go('dashboard'); return; }

    var T = S.exp || (S.exp = { tab: '' });
    var VALID_TABS = ['admission', 'monthly', 'spends', 'withdrawals'];
    var savedTab = LS.get('exp.lastTab') || '';
    var savedBatch = LS.get('exp.lastBatch') || '';
    var savedMonth = LS.get('exp.lastMonth') || '';
    var EXP_MONTHS = ['জানুয়ারি', 'ফেব্রুয়ারি', 'মার্চ', 'এপ্রিল', 'মে', 'জুন', 'জুলাই', 'আগস্ট', 'সেপ্টেম্বর', 'অক্টোবর', 'নভেম্বর', 'ডিসেম্বর'];
    if (VALID_TABS.indexOf(T.tab) === -1) {
      T.tab = VALID_TABS.indexOf(savedTab) !== -1 ? savedTab : 'admission';
    }
    if (T.batch === undefined || (T.batch && !batchById(T.batch))) {
      T.batch = (savedBatch && batchById(savedBatch)) ? savedBatch : '';
    }
    if (T.q === undefined) T.q = '';
    if (T.month === undefined || (T.month && EXP_MONTHS.indexOf(T.month) === -1)) {
      T.month = EXP_MONTHS.indexOf(savedMonth) !== -1 ? savedMonth : '';
    }
    var rp = takeRouteParams('expenses');
    if (rp.tab && VALID_TABS.indexOf(rp.tab) !== -1) {
      T.tab = rp.tab;
      LS.set('exp.lastTab', T.tab);
    }

    function setBatch(v) {
      T.batch = v;
      LS.set('exp.lastBatch', v);
      [batchFieldWrap, monthlyBatchFieldWrap].forEach(function (w) {
        if (w && w.__select && w.__select.searchSelect) w.__select.searchSelect.setValue(v);
      });
      renderActive();
    }
    function makeBatchField() {
      var selEl = S.batches.length
        ? batchSelect(T.batch, function (v) { setBatch(v); }, true)
        : h('div', { class:'select-wrap', style:'color:var(--ink-soft)', text:'কোনো ব্যাচ নেই' });
      var wrap = h('div', { class:'exp-accounts-batch' },
        h('label', { class:'field-label', text:'ব্যাচ' }),
        selEl);
      wrap.__select = selEl;
      return wrap;
    }
    var batchFieldWrap = makeBatchField();
    var monthlyBatchFieldWrap = makeBatchField();
    main.appendChild(band('হিসাব ও খরচ',
      h('p', { style:'margin:0;color:var(--band-soft)', text:'ভর্তি হাদিয়া ও মাসিক হাদিয়ার বণ্টন, শতাংশ ও অন্যান্য খাতের খরচ দেখুন।' })));

    var content = h('div', { class:'content exp-page' });
    main.appendChild(content);

    var tabAdmissionBtn = h('button', {
      type:'button', class:'exp-tab', 'aria-pressed':'false', text:'ভর্তি হাদিয়া',
      onclick: function () { setTab('admission'); }
    });
    var tabMonthlyBtn = h('button', {
      type:'button', class:'exp-tab', 'aria-pressed':'false', text:'মাসিক হাদিয়া',
      onclick: function () { setTab('monthly'); }
    });
    var tabSpendsBtn = h('button', {
      type:'button', class:'exp-tab', 'aria-pressed':'false', text:'খরচ',
      onclick: function () { setTab('spends'); }
    });
    var tabWithdrawalsBtn = h('button', {
      type:'button', class:'exp-tab', 'aria-pressed':'false', text:'উত্তোলন অনুরোধ',
      onclick: function () { setTab('withdrawals'); }
    });
    var tabsBar = h('div', { class:'exp-tabbar', role:'tablist', 'aria-label':'হিসাব ও খরচ' },
      tabAdmissionBtn, tabMonthlyBtn, tabSpendsBtn, tabWithdrawalsBtn);
    var tabPanel = h('div', { class:'exp-tab-panel', role:'tabpanel' });
    var admissionRoot = h('div');
    var monthlyRoot = h('div');
    var spendsRoot = h('div');
    var withdrawalsRoot = h('div');

    function makeMonthSelect(id) {
      var sel = h('select', { class:'sel', id:id });
      sel.appendChild(h('option', { value:'', text:'সব মাস' }));
      EXP_MONTHS.forEach(function (m) {
        sel.appendChild(h('option', { value:m, text:m }));
      });
      sel.value = T.month || '';
      sel.addEventListener('change', function () {
        T.month = sel.value || '';
        LS.set('exp.lastMonth', T.month);
        if (accountsMonthSel) accountsMonthSel.value = T.month;
        if (spendsMonthSel) spendsMonthSel.value = T.month;
        renderActive();
      });
      return sel;
    }
    var accountsMonthSel = makeMonthSelect('expAccountMonthFilter');
    var spendsMonthSel = makeMonthSelect('expSpendMonthFilter');
    var searchTimer = null;
    var search = searchInput({
      placeholder:'খরচের বিবরণ দিয়ে খুঁজুন',
      value:T.q,
      onInput: function (v) {
        T.q = v;
        if (searchTimer) clearTimeout(searchTimer);
        searchTimer = setTimeout(function () { searchTimer = null; renderActive(); }, 350);
      }
    });
    var admissionView = h('div', {}, batchFieldWrap, admissionRoot);
    var monthlyView = h('div', {}, monthlyBatchFieldWrap, monthlyRoot);
    var spendsView = h('div', {},
      h('div', { class:'exp-list-filters' },
        h('div', { class:'exp-month-filter' },
          h('label', { class:'field-label', for:'expSpendMonthFilter', text:'মাস অনুযায়ী দেখুন' }),
          h('div', { class:'select-wrap' }, spendsMonthSel)),
        h('div', { class:'exp-search-field' }, search)),
      spendsRoot);
    var withdrawalsView = h('div', {}, withdrawalsRoot);
    tabPanel.appendChild(admissionView);
    tabPanel.appendChild(monthlyView);
    tabPanel.appendChild(spendsView);
    tabPanel.appendChild(withdrawalsView);
    content.appendChild(h('div', { class:'exp-toolbar' },
      h('button', { type:'button', class:'btn small', onclick: openSettingsModal }, ico('gear'), ' শতাংশ পরিবর্তন'),
      h('span', { class:'hint', style:'margin:0', text:'শতাংশ বদলালে সব হিসাব সাথে সাথে নতুন নিয়মে হবে।' })));
    content.appendChild(tabsBar);
    content.appendChild(tabPanel);

    var data = null;
    var SETTING_KEYS = [
      'admission_it_percent',
      'admission_primary_percent', 'admission_assistant_percent',
      'hadiya_primary_percent', 'hadiya_assistant_percent', 'hadiya_it_percent'
    ];
    var SETTING_DEFAULTS = {
      admission_it_percent: 10,
      admission_primary_percent: 15, admission_assistant_percent: 15,
      hadiya_primary_percent: 20, hadiya_assistant_percent: 40, hadiya_it_percent: 25
    };

    /* বাংলাদেশ সময় (UTC+6) অনুযায়ী আজকের তারিখ — ব্রাউজারের টাইমজোন
       ভিন্ন হলেও আজকের তারিখ 'ভবিষ্যতের' হিসেবে আটকাবে না */
    function bdTodayYmd() {
      return new Date(Date.now() + 6 * 60 * 60 * 1000).toISOString().slice(0, 10);
    }
    function money(v) {
      var n = Math.round((Number(v) || 0) * 100) / 100;
      var neg = n < 0;
      n = Math.abs(n);
      var s = n % 1 === 0 ? String(n) : n.toFixed(2);
      return (neg ? '-৳ ' : '৳ ') + bnDigits(s);
    }
    function pctText(v) {
      var n = Math.round((Number(v) || 0) * 100) / 100;
      var s = n % 1 === 0 ? String(n) : String(n);
      return bnDigits(s) + '%';
    }
    function remainPercent(list) {
      var totalCents = 0;
      list.forEach(function (v) { totalCents += Math.round((Number(v) || 0) * 100); });
      return Math.max(0, Math.round(10000 - totalCents) / 100);
    }
    function statCard(label, value, cls) {
      return h('div', { class:'exp-stat' + (cls ? ' ' + cls : '') },
        h('b', { text: value }), h('span', { text: label }));
    }
    function headRow(label, percent, amount, extra) {
      return h('div', { class:'exp-head-row' },
        h('div', { class:'exp-head-main' },
          h('b', { text: label }),
          percent != null ? h('span', { class:'exp-pct', text: pctText(percent) }) : null,
          extra ? h('small', { text: extra }) : null),
        h('span', { class:'exp-amount', text: money(amount) }));
    }

    /* ব্যাচ/ট্যাবভিত্তিক ক্যাশ — হাদিয়া পেজের মতোই: যে ট্যাব একবার লোড হয়েছে
       তা ক্যাশ থেকে দেখানো হয়, মিউটেশনের পর ক্যাশ বাতিল হয় */
    var EXP_CACHE_TTL = 5 * 60 * 1000;
    var reportCache = {};
    var reportLoading = {};
    var reportError = {};
    var cacheEpoch = 0;

    function paintTab() {
      var tabs = [
        { key:'admission', btn:tabAdmissionBtn, label:'ভর্তি হাদিয়া' },
        { key:'monthly', btn:tabMonthlyBtn, label:'মাসিক হাদিয়া' },
        { key:'spends', btn:tabSpendsBtn, label:'খরচ' },
        { key:'withdrawals', btn:tabWithdrawalsBtn, label:'উত্তোলন অনুরোধ' }
      ];
      tabs.forEach(function (t) {
        var on = T.tab === t.key;
        t.btn.classList.toggle('on', on);
        t.btn.setAttribute('aria-pressed', on ? 'true' : 'false');
        if (on) tabPanel.setAttribute('aria-label', t.label);
      });
      admissionView.hidden = T.tab !== 'admission';
      monthlyView.hidden = T.tab !== 'monthly';
      spendsView.hidden = T.tab !== 'spends';
      withdrawalsView.hidden = T.tab !== 'withdrawals';
    }
    function setTab(tab) {
      T.tab = ['monthly', 'spends', 'withdrawals'].indexOf(tab) !== -1 ? tab : 'admission';
      LS.set('exp.lastTab', T.tab);
      paintTab();
      renderActive();
    }

    /* খরচের ট্যাব ব্যাচভিত্তিক নয় — সবসময় সব ব্যাচের খরচই দেখা যায় */
    function effectiveBatch(tab) {
      return tab === 'spends' ? '' : (T.batch || '');
    }
    function cacheKey(tab, batchId, month, q) {
      return tab + '|' + (batchId || '') + '|' + (month || '') + '|' + String(q || '').toLowerCase();
    }
    function effectiveMonth(tab) {
      return (tab === 'monthly' || tab === 'spends') ? (T.month || '') : '';
    }
    function tabSearchQuery(tab) {
      return tab === 'spends' ? enDigits(String(T.q || '')).trim() : '';
    }
    function currentCacheKey(tab) {
      return cacheKey(tab, effectiveBatch(tab), effectiveMonth(tab), tabSearchQuery(tab));
    }

    function ensureLoaded(tab) {
      var batchId = effectiveBatch(tab);
      var month = effectiveMonth(tab);
      var q = tab === 'spends' ? cleanText(T.q || '') : '';
      var key = cacheKey(tab, batchId, month, q);
      var cached = reportCache[key];
      if (cached && (Date.now() - cached.at) < EXP_CACHE_TTL) return;
      if (reportLoading[key]) return;
      var viewToken = token;
      var epoch = cacheEpoch;
      reportError[key] = null;
      reportLoading[key] = true;
      (async function () {
        try {
          var res = await sb.rpc('admin_expense_report', {
            p_batch_id: (tab === 'spends') ? null : (batchId || null),
            p_month: month,
            p_search: q
          });
          if (res.error) throw res.error;
          if (viewToken !== S.rid || epoch !== cacheEpoch) return;
          reportCache[key] = { data: res.data || {}, at: Date.now() };
          data = reportCache[key].data;
        } catch (e) {
          if (viewToken !== S.rid || epoch !== cacheEpoch) return;
          reportError[key] = e;
        } finally {
          delete reportLoading[key];
          if (viewToken !== S.rid || epoch !== cacheEpoch) return;
          if (T.tab === tab) renderActive();
        }
      })();
    }

    /* সামারি বক্স সবসময় সব ব্যাচের ডাটা দেখায় — ব্যাচ নির্বাচনে বদলায় না */
    var summaryReportCache = {};
    var summaryReportLoading = {};
    var summaryReportError = {};
    function summaryReportKey(month) { return month || ''; }
    function ensureSummaryLoaded(month) {
      var key = summaryReportKey(month);
      var cached = summaryReportCache[key];
      if (cached && (Date.now() - cached.at) < EXP_CACHE_TTL) return;
      if (summaryReportLoading[key]) return;
      var viewToken = token;
      var epoch = cacheEpoch;
      summaryReportError[key] = null;
      summaryReportLoading[key] = true;
      (async function () {
        try {
          var res = await sb.rpc('admin_expense_report', {
            p_batch_id: null,
            p_month: month || '',
            p_search: ''
          });
          if (res.error) throw res.error;
          if (viewToken !== S.rid || epoch !== cacheEpoch) return;
          summaryReportCache[key] = { data: res.data || {}, at: Date.now() };
        } catch (e) {
          if (viewToken !== S.rid || epoch !== cacheEpoch) return;
          summaryReportError[key] = e;
        } finally {
          delete summaryReportLoading[key];
          if (viewToken !== S.rid || epoch !== cacheEpoch) return;
          if (T.tab === 'admission' || T.tab === 'monthly') renderActive();
        }
      })();
    }

    function invalidateData() {
      cacheEpoch++;
      reportCache = {};
      reportError = {};
      summaryReportCache = {};
      summaryReportError = {};
      data = null;
      renderActive();
    }
    function load() { invalidateData(); }

    function renderActive() {
      if (T.tab === 'withdrawals') renderWithdrawalsTab();
      else if (T.tab === 'spends') renderSpendsTab();
      else if (T.tab === 'monthly') renderMonthlyTab();
      else renderAdmissionTab();
    }

    /* ট্যাবের সামারি — নির্বাচিত ব্যাচ/মাস অনুযায়ী; শুধু 'অন্যান্য খাতের অবশিষ্ট'
       সব ব্যাচ ও সব মাসের জন্য একই থাকে */
    function appendTabSummary(root, data) {
      var sumEntry = summaryReportCache[''];
      var sum = sumEntry ? sumEntry.data : null;
      if (!sum) ensureSummaryLoaded('');
      var sumOf = (sum && sum.other_fund) || {};
      var isMonthly = T.tab === 'monthly';
      var categoryTotal = isMonthly
        ? ((data.hadiya || {}).total)
        : ((data.admission || {}).total);
      /* প্রথম কার্ড শুধুই ওই ট্যাবের টাকা (ভর্তি নয় মাসিক, মাসিক নয় ভর্তি);
         দ্বিতীয় কার্ডটি সব খাতের সমন্বিত অন্যান্য খাতের অবশিষ্ট — লেবেলে তা স্পষ্ট */
      root.appendChild(h('div', { class:'exp-stats' },
        statCard(isMonthly ? 'মাসিক হাদিয়ার মোট আয়' : 'ভর্তি হাদিয়ার মোট আয়', money(categoryTotal), 'brand'),
        statCard('অন্যান্য খাতের অবশিষ্ট (সব মিলিয়ে)', sum ? money(sumOf.balance) : '…', sum && Number(sumOf.balance) < 0 ? 'bad' : 'ok')));
    }

    function renderAdmissionTab() {
      admissionRoot.textContent = '';
      var key = currentCacheKey(T.tab);
      if (reportError[key]) {
        admissionRoot.appendChild(errorBox(reportError[key], function () { renderActive(); }));
        return;
      }
      var cached = reportCache[key];
      if (!cached) {
        admissionRoot.appendChild(loader('ভর্তি হাদিয়ার হিসাব লোড হচ্ছে…'));
        ensureLoaded(T.tab);
        return;
      }
      var data = cached.data;
      var st = data.settings || {};
      var adm = data.admission || {};
      var ab = adm.breakdown || {};
      var batches = Array.isArray(data.batches) ? data.batches : [];
      var cfg = {};
      SETTING_KEYS.forEach(function (k) {
        cfg[k] = (st[k] != null) ? Number(st[k]) : SETTING_DEFAULTS[k];
      });

      appendTabSummary(admissionRoot, data);

      admissionRoot.appendChild(h('section', { class:'card' },
        h('div', { class:'section' },
          h('div', { class:'section-head' },
            h('h2', {}, 'ভর্তি হাদিয়ার বণ্টন ', h('span', { class:'count', text: money(adm.total) })),
            h('span', { class:'hint', text: bnDigits(String(adm.count || 0)) + 'টি ভর্তি (পেমেন্ট পাওয়া গেছে)' })),
          h('p', { class:'hint', style:'margin:0 0 8px', text:'শুধু পেমেন্ট Received হওয়া ভর্তির টাকা হিসাবে ধরা হয়। রেফারেলের মার্কেটিং প্রোফাইলে নির্ধারিত শতাংশ রেফারার পান; বাকি টাকা অন্যান্য খাতে যায়।' }),
          h('div', { class:'exp-breakdown' },
            headRow('মার্কেটিং (রেফারেল)', null, ab.marketing, 'রেফারেলের মার্কেটিং প্রোফাইলের শতাংশ অনুযায়ী'),
            headRow('আই টি', cfg.admission_it_percent, ab.it),
            headRow('প্রধান উস্তাজা', cfg.admission_primary_percent, ab.primary_ustaza, 'প্রতি ব্যাচে একজন'),
            headRow('সহ-উস্তাজা', cfg.admission_assistant_percent, ab.assistant_ustaza, 'ব্যাচের সব সহ-উস্তাজায় সমান ভাগ'),
            headRow('অন্যান্য খাত', null, ab.other, 'মার্কেটিং কমিশন ও বাকি সব')))));

      if (batches.length) {
        var tbl = h('table', { class:'exp-table' },
          h('thead', {}, h('tr', {},
            ['ব্যাচ', 'ভর্তি হাদিয়া', 'মার্কেটিং', 'প্রধান উস্তাজা', 'সহ-উস্তাজা', 'আই টি', 'অন্যান্য খাত']
              .map(function (t) { return h('th', { text: t }); }))));
        var tb = h('tbody');
        batches.forEach(function (b) {
          var meta = (b.principal_name ? 'প্রধান: ' + b.principal_name : 'প্রধান উস্তাজা নেই')
            + ' · সহ-উস্তাজা: ' + bnDigits(String(b.assistant_count || 0));
          tb.appendChild(h('tr', {},
            h('td', {}, h('b', { text: b.name || 'ব্যাচ নেই' }), h('small', { class:'exp-td-sub', text: meta })),
            h('td', { text: money(b.admission_total) }),
            h('td', { text: money(b.admission_marketing) }),
            h('td', { text: money(b.admission_primary_ustaza) }),
            h('td', { text: money(b.admission_assistant_ustaza) }),
            h('td', { text: money(b.admission_it) }),
            h('td', { text: money(b.admission_other) })));
        });
        tbl.appendChild(tb);
        admissionRoot.appendChild(h('section', { class:'card' },
          h('div', { class:'section' },
            h('div', { class:'section-head' },
              h('h2', {}, 'ব্যাচ অনুযায়ী ভর্তি হাদিয়ার হিসাব ', h('span', { class:'count', text: bnDigits(String(batches.length)) }))),
            h('p', { class:'hint', style:'margin:0 0 8px', text:'প্রতিটি ব্যাচের ভর্তি হাদিয়া থেকে খাতভিত্তিক বণ্টন।' }),
            h('div', { class:'exp-table-wrap' }, tbl))));
      } else {
        admissionRoot.appendChild(h('section', { class:'card' }, h('div', { class:'section' },
          h('h2', { text:'ব্যাচ অনুযায়ী ভর্তি হাদিয়ার হিসাব' }),
          emptyState('এখনো কোনো আয়ের হিসাব নেই।', { muted:true, style:'margin-top:8px' }))));
      }
    }

    function renderMonthlyTab() {
      monthlyRoot.textContent = '';
      var key = currentCacheKey(T.tab);
      if (reportError[key]) {
        monthlyRoot.appendChild(errorBox(reportError[key], function () { renderActive(); }));
        return;
      }
      var cached = reportCache[key];
      if (!cached) {
        monthlyRoot.appendChild(loader('মাসিক হাদিয়ার হিসাব লোড হচ্ছে…'));
        ensureLoaded(T.tab);
        return;
      }
      var data = cached.data;
      var st = data.settings || {};
      var had = data.hadiya || {};
      var hb = had.breakdown || {};
      var cfg = {};
      SETTING_KEYS.forEach(function (k) {
        cfg[k] = (st[k] != null) ? Number(st[k]) : SETTING_DEFAULTS[k];
      });

      appendTabSummary(monthlyRoot, data);

      monthlyRoot.appendChild(h('div', { class:'exp-list-filters exp-accounts-month' },
        h('div', { class:'exp-month-filter' },
          h('label', { class:'field-label', for:'expAccountMonthFilter', text:'মাস অনুযায়ী দেখুন' }),
          h('div', { class:'select-wrap' }, accountsMonthSel))));

      var hadOtherPct = remainPercent([
        cfg.hadiya_primary_percent, cfg.hadiya_assistant_percent, cfg.hadiya_it_percent
      ]);

      monthlyRoot.appendChild(h('section', { class:'card' },
        h('div', { class:'section' },
          h('div', { class:'section-head' },
            h('h2', {}, 'মাসিক হাদিয়ার বণ্টন ', h('span', { class:'count', text: money(had.total) })),
            h('span', { class:'hint', text: bnDigits(String(had.count || 0)) + 'টি হাদিয়া (যাচাইকৃত)' })),
          h('p', { class:'hint', style:'margin:0 0 8px', text:'শুধু যাচাইকৃত মাসিক হাদিয়ার টাকা হিসাবে ধরা হয়।' }),
          h('div', { class:'exp-breakdown' },
            headRow('প্রধান উস্তাজা', cfg.hadiya_primary_percent, hb.primary_ustaza, 'প্রতি ব্যাচে একজন'),
            headRow('সহ-উস্তাজা', cfg.hadiya_assistant_percent, hb.assistant_ustaza, 'ব্যাচের সব সহ-উস্তাজায় সমান ভাগ'),
            headRow('আই টি', cfg.hadiya_it_percent, hb.it),
            headRow('অন্যান্য খাত', hadOtherPct, hb.other, 'বাকি টাকা')))));

      /* ---------- মাসিক হাদিয়ার এন্ট্রি — কোন মাসের জন্য কত টাকা এসেছে ---------- */
      var entries = Array.isArray(data.hadiya_entries) ? data.hadiya_entries : [];
      if (entries.length) {
        var entryList = h('div', { class:'exp-entry-list' });
        entries.forEach(function (e) {
          var meta = [(e.month || '—'), (e.batch_name || 'ব্যাচ নেই')];
          if (e.admission_id) meta.push(e.admission_id);
          if (e.hadiya_id) meta.push(e.hadiya_id);
          entryList.appendChild(h('div', { class:'exp-entry-row' },
            h('div', { class:'exp-entry-main' },
              h('b', { text: e.student_name || e.admission_id || 'মাসিক হাদিয়া' }),
              h('small', { text: meta.join(' · ') })),
            h('span', { class:'exp-amount', text: money(e.amount) })));
        });
        monthlyRoot.appendChild(h('section', { class:'card' }, h('div', { class:'section' },
          h('div', { class:'section-head' },
            h('h2', {}, 'মাসিক হাদিয়ার এন্ট্রি ',
              h('span', { class:'count', text: bnDigits(String(entries.length)) }))),
          h('p', { class:'hint', style:'margin:0 0 8px', text:'কোন মাসের জন্য কত টাকা এসেছে (যাচাইকৃত) '
            + (T.month ? '— ' + T.month : '— সব মাস') + '।' }),
          entryList)));
      }

      var batches = Array.isArray(data.batches) ? data.batches : [];
      if (batches.length) {
        var tbl = h('table', { class:'exp-table' },
          h('thead', {}, h('tr', {},
            ['ব্যাচ', 'মাসিক হাদিয়া', 'প্রধান উস্তাজা', 'সহ-উস্তাজা', 'আই টি', 'অন্যান্য খাত']
              .map(function (t) { return h('th', { text: t }); }))));
        var tb = h('tbody');
        batches.forEach(function (b) {
          var meta = (b.principal_name ? 'প্রধান: ' + b.principal_name : 'প্রধান উস্তাজা নেই')
            + ' · সহ-উস্তাজা: ' + bnDigits(String(b.assistant_count || 0));
          tb.appendChild(h('tr', {},
            h('td', {}, h('b', { text: b.name || 'ব্যাচ নেই' }), h('small', { class:'exp-td-sub', text: meta })),
            h('td', { text: money(b.hadiya_total) }),
            h('td', { text: money(b.hadiya_primary_ustaza) }),
            h('td', { text: money(b.hadiya_assistant_ustaza) }),
            h('td', { text: money(b.hadiya_it) }),
            h('td', { text: money(b.hadiya_other) })));
        });
        tbl.appendChild(tb);
        monthlyRoot.appendChild(h('section', { class:'card' },
          h('div', { class:'section' },
            h('div', { class:'section-head' },
              h('h2', {}, 'ব্যাচ অনুযায়ী মাসিক হাদিয়ার হিসাব ', h('span', { class:'count', text: bnDigits(String(batches.length)) }))),
            h('p', { class:'hint', style:'margin:0 0 8px', text:'প্রতিটি ব্যাচের মাসিক হাদিয়া থেকে খাতভিত্তিক বণ্টন।' }),
            h('div', { class:'exp-table-wrap' }, tbl))));
      } else {
        monthlyRoot.appendChild(h('section', { class:'card' }, h('div', { class:'section' },
          h('h2', { text:'ব্যাচ অনুযায়ী মাসিক হাদিয়ার হিসাব' }),
          emptyState('এখনো কোনো মাসিক হাদিয়ার হিসাব নেই।', { muted:true, style:'margin-top:8px' }))));
      }
    }

    var withdrawalRequestState = { loading:false, loaded:false, error:null, marketing:[], ustaza:[] };
    var withdrawalListMode = 'open';
    async function loadWithdrawalRequests(force) {
      if (withdrawalRequestState.loading && !force) return;
      withdrawalRequestState.loading = true;
      withdrawalRequestState.error = null;
      renderWithdrawalsTab();
      try {
        var mRes = await sb.rpc('admin_marketing_withdrawal_requests');
        if (mRes.error) throw mRes.error;
        var uResults = await Promise.all(['pending', 'processing', 'approved'].map(function (status) {
          return sb.rpc('admin_ustaza_withdrawal_requests', { p_status:status, p_month:'', p_search:'' });
        }));
        uResults.forEach(function (result) {
          if (result.error) throw result.error;
        });
        withdrawalRequestState.marketing = Array.isArray(mRes.data) ? mRes.data
          : (mRes.data && Array.isArray(mRes.data.requests) ? mRes.data.requests : []);
        withdrawalRequestState.ustaza = uResults.reduce(function (requests, result) {
          var rows = result.data && Array.isArray(result.data.requests) ? result.data.requests : [];
          return requests.concat(rows);
        }, []);
        withdrawalRequestState.loading = false;
        withdrawalRequestState.loaded = true;
        renderWithdrawalsTab();
      } catch (e) {
        withdrawalRequestState.loading = false;
        withdrawalRequestState.loaded = true;
        withdrawalRequestState.error = e;
        renderWithdrawalsTab();
      }
    }
    function marketingRequestsWithoutUstazaMirrors() {
      return withdrawalRequestState.marketing.filter(function (marketingRequest) {
        if (marketingRequest.linked_ustaza_request_id || marketingRequest.withdrawal_source === 'ustaza') {
          return false;
        }
        return !withdrawalRequestState.ustaza.some(function (ustazaRequest) {
          return ustazaRequest.user_id === marketingRequest.user_id
            && Number(ustazaRequest.amount) === Number(marketingRequest.amount)
            && ustazaRequest.created_at === marketingRequest.created_at;
        });
      });
    }
    function openRequests() {
      var isOpen = function (q) { return q.status === 'pending' || q.status === 'processing'; };
      var marketing = marketingRequestsWithoutUstazaMirrors().filter(isOpen);
      var ustaza = withdrawalRequestState.ustaza.filter(isOpen);
      return { marketing:marketing, ustaza:ustaza };
    }
    function completedRequests() {
      var isCompleted = function (q) { return q.status === 'approved'; };
      return {
        marketing:marketingRequestsWithoutUstazaMirrors().filter(isCompleted),
        ustaza:withdrawalRequestState.ustaza.filter(isCompleted)
      };
    }
    function processWithdrawalRequest(type, q, action) {
      var isPayoutForm = action === 'complete' || action === 'edit_payout';
      var amount = money(q.amount);
      if (isPayoutForm) {
        var feedback = formFeedback();
        var senderIn = h('input', {
          class:'text-input', type:'text', inputmode:'numeric', maxlength:'20',
          pattern:'[0-9]{6,20}', autocomplete:'off',
          placeholder:'ইংরেজি অঙ্কে ৬–২০ সংখ্যা'
        });
        var trxIn = h('input', {
          class:'text-input', type:'text', maxlength:'100',
          pattern:'[A-Za-z0-9]{4,100}', autocomplete:'off',
          placeholder:'৪–১০০ ইংরেজি অক্ষর/অঙ্ক'
        });
        var editing = action === 'edit_payout';
        if (editing) {
          senderIn.value = q.sender_number || '';
          trxIn.value = q.transaction_id || '';
        }
        var submitBtn = h('button', {
          type:'submit', class:'btn small',
          text: editing ? 'পরিবর্তন সংরক্ষণ' : 'পাঠানো হয়েছে, সম্পন্ন করুন'
        });
        var submitState = buttonState(submitBtn);
        var closeBtn = h('button', { type:'button', class:'btn small ghost', text:'বন্ধ করুন' });
        var form = h('form', { class:'registration-modal-form', autocomplete:'off', novalidate:'' },
          h('div', { class:'registration-modal-body' },
            feedback.el,
            h('p', { class:'hint', style:'margin:0 0 12px', text: editing
              ? 'সম্পন্ন উত্তোলনের সংরক্ষিত পেমেন্ট তথ্য পরিবর্তন করুন।'
              : 'টাকা পাঠানোর পর পাঠানো নম্বর ও Transaction ID দিয়ে অনুরোধটি সম্পন্ন করুন।' }),
            formField('যে অ্যাকাউন্ট নম্বর থেকে টাকা পাঠানো হয়েছে', senderIn),
            formField('Transaction ID', trxIn)),
          h('div', { class:'modal-actions' }, closeBtn, submitBtn));
        form.addEventListener('submit', async function (e) {
          e.preventDefault();
          feedback.clear();
          var senderNumber = cleanText(senderIn.value);
          var transactionId = cleanText(trxIn.value);
          if (!/^[0-9]{6,20}$/.test(senderNumber)) {
            return feedback.show('অ্যাকাউন্ট নম্বর ৬–২০টি ইংরেজি অঙ্কে লিখুন', senderIn);
          }
          if (!/^[A-Za-z0-9]{4,100}$/.test(transactionId)) {
            return feedback.show('Trx ID ৪–১০০টি ইংরেজি অক্ষর/অঙ্কে লিখুন', trxIn);
          }
          submitState.busy('সংরক্ষণ হচ্ছে…');
          try {
            var rpc = type === 'marketing'
              ? 'admin_process_marketing_withdrawal_request'
              : 'admin_process_ustaza_withdrawal_request';
            var res = await sb.rpc(rpc, {
              p_id:q.id, p_action:action, p_admin_note:'',
              p_sender_number:senderNumber, p_transaction_id:transactionId
            });
            if (res.error) throw res.error;
            modal.close();
            toast(editing ? 'পেমেন্ট তথ্য পরিবর্তন হয়েছে ✓' : 'উত্তোলন অনুরোধ সম্পন্ন হয়েছে ✓');
            withdrawalRequestState.marketing = [];
            withdrawalRequestState.ustaza = [];
            loadWithdrawalRequests(true);
            load();
          } catch (e) {
            toastError(e);
            submitState.idle();
          }
        });
        var card = h('div', { class:'modal-card registration-modal', role:'dialog', 'aria-modal':'true' },
          h('button', { type:'button', class:'modal-close', 'aria-label':'বন্ধ করুন', text:'✕', onclick:function () { modal.close(); } }),
          h('h3', { text:editing ? 'পেমেন্ট তথ্য সম্পাদনা' : 'উত্তোলন সম্পন্ন করুন' }),
          form);
        var modal = openCenteredModal(card, { backdropClass:'registration-backdrop', lockScroll:true });
        closeBtn.onclick = modal.close;
        try { senderIn.focus(); } catch (e) {}
        return;
      }
      var requesterName = q.name || (type === 'marketing' ? 'মার্কেটিং সদস্য' : 'উস্তাজা');
      var label = action === 'accept' ? 'গ্রহণ' : (action === 'cancel' ? 'বাতিল' : 'প্রত্যাখ্যান');
      var message = action === 'accept'
        ? '"' + requesterName + '"-এর ' + amount + ' টাকার উত্তোলন অনুরোধ গ্রহণ করবেন?'
        : action === 'cancel'
          ? '"' + requesterName + '"-এর সম্পন্ন উত্তোলন বাতিল করবেন? শুধু টাকা পাঠানো না হলে বা ফেরত এলে বাতিল করুন। এতে ব্যালেন্স ফেরত যাবে এবং খরচ reverse হবে।'
          : '"' + requesterName + '"-এর ' + amount + ' টাকার উত্তোলন অনুরোধ প্রত্যাখ্যান করবেন?';
      confirmBox(message, 'হ্যাঁ, ' + label, async function () {
        try {
          var rpc = type === 'marketing'
            ? 'admin_process_marketing_withdrawal_request'
            : 'admin_process_ustaza_withdrawal_request';
          var res = await sb.rpc(rpc, {
            p_id:q.id, p_action:action, p_admin_note:'',
            p_sender_number:'', p_transaction_id:''
          });
          if (res.error) throw res.error;
          toast(action === 'accept' ? 'উত্তোলন অনুরোধ গ্রহণ করা হয়েছে ✓'
            : action === 'cancel' ? 'উত্তোলন বাতিল; ব্যালেন্স ফেরত গেছে ✓'
              : 'উত্তোলন অনুরোধ প্রত্যাখ্যান করা হয়েছে');
          withdrawalRequestState.marketing = [];
          withdrawalRequestState.ustaza = [];
          loadWithdrawalRequests(true);
          load();
        } catch (e) { toastError(e); }
      });
    }
    function renderWithdrawalsTab() {
      withdrawalsRoot.textContent = '';
      if (withdrawalRequestState.loading && !withdrawalRequestState.error) {
        withdrawalsRoot.appendChild(loader('উত্তোলনের অনুরোধ লোড হচ্ছে…'));
        return;
      }
      if (withdrawalRequestState.error) {
        withdrawalsRoot.appendChild(errorBox(withdrawalRequestState.error, function () { loadWithdrawalRequests(true); }));
        return;
      }
      if (!withdrawalRequestState.loading && !withdrawalRequestState.loaded) {
        loadWithdrawalRequests();
        withdrawalsRoot.appendChild(loader('উত্তোলনের অনুরোধ লোড হচ্ছে…'));
        return;
      }
      var open = openRequests();
      var completed = completedRequests();
      var selected = withdrawalListMode === 'completed' ? completed : open;
      var rows = h('div', { class:'exp-withdraw-list' });
      function addRows(type, list) {
        list.forEach(function (q) {
          var name = q.name || (type === 'marketing' ? 'মার্কেটিং সদস্য' : 'উস্তাজা');
          var isPending = q.status === 'pending';
          var isCompleted = q.status === 'approved';
          var meta = [
            type === 'marketing' ? ('কোড: ' + (q.referral_code || '—')) : ('পেমেন্ট: ' + (q.payout_operator || '—') + (q.payout_number ? (' · ' + q.payout_number) : '')),
            q.note || '',
            isCompleted ? 'সম্পন্ন' : (isPending ? 'অপেক্ষমাণ' : 'গৃহীত — টাকা পাঠানো বাকি'),
            isCompleted && q.sender_number ? 'পাঠানোর অ্যাকাউন্ট: ' + q.sender_number : '',
            isCompleted && q.transaction_id ? 'Trx ID: ' + q.transaction_id : '',
            isCompleted && q.processed_at ? 'সম্পন্ন: ' + bnDigits(fmtTime(q.processed_at)) : 'অনুরোধ: ' + bnDigits(fmtTime(q.created_at))
          ].filter(Boolean).join(' · ');
          var actions = h('div', { class:'exp-withdraw-actions' });
          if (isCompleted) {
            actions.appendChild(h('button', {
              type:'button', class:'btn small',
              title:'পেমেন্ট তথ্য সম্পাদনা',
              onclick:function () { processWithdrawalRequest(type, q, 'edit_payout'); }
            }, ico('edit'), 'সম্পাদনা'));
            actions.appendChild(h('button', {
              type:'button', class:'btn action-delete small',
              title:'সম্পন্ন উত্তোলন বাতিল করুন',
              onclick:function () { processWithdrawalRequest(type, q, 'cancel'); }
            }, 'সম্পন্ন বাতিল'));
          } else {
            if (isPending) {
              actions.appendChild(h('button', {
                type:'button', class:'btn small',
                onclick:function () { processWithdrawalRequest(type, q, 'accept'); }
              }, 'অনুরোধ গ্রহণ'));
            } else {
              actions.appendChild(h('button', {
                type:'button', class:'btn small',
                onclick:function () { processWithdrawalRequest(type, q, 'complete'); }
              }, 'টাকা পাঠিয়ে সম্পন্ন'));
            }
            actions.appendChild(h('button', {
              type:'button', class:'btn small ghost',
              onclick:function () { processWithdrawalRequest(type, q, 'reject'); }
            }, 'প্রত্যাখ্যান'));
          }
          rows.appendChild(h('div', { class:'exp-withdraw-row' },
            h('div', { class:'exp-withdraw-info' },
              h('b', { text:name + ' — ' + money(q.amount) }),
              h('small', { text:meta }),
              isCompleted ? null : h('small', { text:'বর্তমান ব্যালেন্স: ' + money(q.balance || 0) })),
            actions));
        });
      }
      addRows('marketing', selected.marketing);
      addRows('ustaza', selected.ustaza);
      var selectedCount = selected.marketing.length + selected.ustaza.length;
      if (!selectedCount) {
        rows.appendChild(emptyState(withdrawalListMode === 'completed'
          ? 'এখনো কোনো উত্তোলন অনুরোধ সম্পন্ন হয়নি।'
          : 'কোনো অপেক্ষমাণ উত্তোলনের অনুরোধ নেই।'));
      }
      var filterBar = h('div', { class:'exp-withdraw-filters', role:'group', 'aria-label':'উত্তোলন অনুরোধের অবস্থা' },
        h('button', {
          type:'button', class:'exp-tab' + (withdrawalListMode === 'open' ? ' on' : ''),
          'aria-pressed':withdrawalListMode === 'open' ? 'true' : 'false',
          onclick:function () { withdrawalListMode = 'open'; renderWithdrawalsTab(); }
        }, 'চলমান (' + bnDigits(String(open.marketing.length + open.ustaza.length)) + ')'),
        h('button', {
          type:'button', class:'exp-tab' + (withdrawalListMode === 'completed' ? ' on' : ''),
          'aria-pressed':withdrawalListMode === 'completed' ? 'true' : 'false',
          onclick:function () { withdrawalListMode = 'completed'; renderWithdrawalsTab(); }
        }, 'সম্পন্ন (' + bnDigits(String(completed.marketing.length + completed.ustaza.length)) + ')'));
      withdrawalsRoot.appendChild(h('section', { class:'card' },
        h('div', { class:'section' },
          h('div', { class:'section-head' },
            h('h2', {}, withdrawalListMode === 'completed' ? 'সম্পন্ন উত্তোলন অনুরোধ ' : 'উত্তোলনের অনুরোধ ',
              h('span', { class:'count', text:bnDigits(String(selectedCount)) }))),
          filterBar,
          h('p', { class:'hint', style:'margin:0 0 8px', text:withdrawalListMode === 'completed'
            ? 'সম্পন্ন অনুরোধের পাঠানোর অ্যাকাউন্ট নম্বর ও Transaction ID।'
            : 'প্রথমে অনুরোধ গ্রহণ করুন; টাকা পাঠানোর পর সম্পন্ন করলে তা খরচে যোগ হবে।' }),
          rows)));
    }

    function renderSpendsTab() {
      spendsRoot.textContent = '';
      var key = currentCacheKey(T.tab);
      if (reportError[key]) {
        spendsRoot.appendChild(errorBox(reportError[key], function () { renderActive(); }));
        return;
      }
      var cached = reportCache[key];
      if (!cached) {
        spendsRoot.appendChild(loader('খরচের হিসাব লোড হচ্ছে…'));
        ensureLoaded(T.tab);
        return;
      }
      var data = cached.data;
      var of = data.other_fund || {};
      var spends = Array.isArray(data.spends) ? data.spends : [];
      var balance = Number(of.balance) || 0;
      var totals = data.totals || {};
      var incomeRows = [
        ['মোট আয়', totals.income],
        ['ভর্তি হাদিয়া', data.admission ? data.admission.total : 0],
        ['মাসিক হাদিয়া', data.hadiya ? data.hadiya.total : 0],
        ['মোট খরচ', of.spent]
      ];
      var summary = h('div', { class:'exp-stats' });
      incomeRows.forEach(function (row) {
        summary.appendChild(statCard(row[0], money(row[1]), row[0] === 'মোট আয়' ? 'brand' : (row[0] === 'মোট খরচ' ? 'bad' : '')));
      });

      var ledgerRows = [];
      var admissionEntries = Array.isArray(data.admission_entries) ? data.admission_entries : [];
      var hadiyaEntries = Array.isArray(data.hadiya_entries) ? data.hadiya_entries : [];
      admissionEntries.forEach(function (e) {
        ledgerRows.push({
          date: String(e.created_at || '').slice(0, 10),
          sort: String(e.created_at || ''),
          detail: 'ভর্তি হাদিয়া — ' + (e.student_name || e.admission_id || 'শিক্ষার্থী')
            + ' — ' + (e.batch_name || 'ব্যাচ নেই')
            + (e.admission_id ? ' — ' + e.admission_id : ''),
          income: Number(e.amount) || 0,
          expense: 0
        });
      });
      hadiyaEntries.forEach(function (e) {
        ledgerRows.push({
          date: String(e.created_at || '').slice(0, 10),
          sort: String(e.created_at || ''),
          detail: 'মাসিক হাদিয়া — ' + (e.student_name || e.admission_id || 'শিক্ষার্থী')
            + ' — ' + (e.batch_name || 'ব্যাচ নেই')
            + (e.month ? ' — ' + e.month : '')
            + (e.hadiya_id ? ' — ' + e.hadiya_id : ''),
          income: Number(e.amount) || 0,
          expense: 0
        });
      });
      spends.forEach(function (sp) {
        var reversed = !!sp.reversed_at;
        ledgerRows.push({
          date: String(sp.spent_on || '').slice(0, 10),
          sort: String(sp.spent_on || '') + 'T23:59:59',
          detail: (reversed ? 'বাতিল/রিভার্স — ' : '') + (sp.description || 'খরচ'),
          income: 0,
          expense: reversed ? 0 : (Number(sp.amount) || 0)
        });
      });
      ledgerRows.sort(function (a, b) {
        return b.sort.localeCompare(a.sort);
      });

      var accountingTable = h('div', { class:'exp-table-wrap' });
      var table = h('table', { class:'exp-table exp-ledger-table' },
        h('thead', {}, h('tr', {},
          h('th', { text:'তারিখ' }),
          h('th', { text:'বিবরণ' }),
          h('th', { text:'আয়' }),
          h('th', { text:'ব্যয়' }))),
        h('tbody'));
      if (!ledgerRows.length) {
        table.querySelector('tbody').appendChild(h('tr', {},
          h('td', { text:'—' }),
          h('td', { text:'এখনো কোনো আয় বা ব্যয়ের এন্ট্রি নেই।' }),
          h('td', { text:'—' }),
          h('td', { text:'—' })));
      } else {
        ledgerRows.forEach(function (row) {
          var detailText = h('span', { class:'exp-ledger-detail-text', text:row.detail });
          var detailToggle = h('button', {
            type:'button',
            class:'exp-ledger-see-more',
            text:'আরও দেখুন'
          });
          detailToggle.addEventListener('click', function () {
            var expanded = detailText.classList.toggle('expanded');
            detailToggle.textContent = expanded ? 'কম দেখুন' : 'আরও দেখুন';
            detailToggle.setAttribute('aria-expanded', expanded ? 'true' : 'false');
            detailText.closest('td').classList.toggle('expanded', expanded);
          });
          detailToggle.setAttribute('aria-expanded', 'false');
          var detailCell = h('td', { class:'exp-ledger-detail-cell', title:row.detail },
            detailText,
            detailToggle);
          table.querySelector('tbody').appendChild(h('tr', {},
            h('td', { text:row.date ? bnDigits(fmtDate(row.date)) : '—' }),
            detailCell,
            h('td', { class:'exp-income-cell', 'data-label':'আয়', text:row.income ? money(row.income) : '—' }),
            h('td', { class:'exp-expense-cell', 'data-label':'ব্যয়', text:row.expense ? money(row.expense) : '—' })));
        });
        var totalIncome = ledgerRows.reduce(function (sum, row) { return sum + row.income; }, 0);
        var totalExpense = ledgerRows.reduce(function (sum, row) { return sum + row.expense; }, 0);
        table.querySelector('tbody').appendChild(h('tr', { class:'exp-ledger-total' },
          h('td', { text:'মোট' }),
          h('td', { text:'', 'aria-hidden':'true' }),
          h('td', { class:'exp-income-cell', 'data-label':'মোট আয়', text:money(totalIncome) }),
          h('td', { class:'exp-expense-cell', 'data-label':'মোট ব্যয়', text:money(totalExpense) })));
      }
      accountingTable.appendChild(table);
      spendsRoot.appendChild(h('section', { class:'card' },
        h('div', { class:'section' },
          h('div', { class:'section-head' },
            h('h2', {}, 'আয় ও ব্যয়ের হিসাব ',
              h('span', { class:'count', text:bnDigits(String(ledgerRows.length)) }))),
          summary,
          accountingTable)));
      var spendList = h('div', { class:'exp-spend-list' });
      if (!spends.length) {
        spendList.appendChild(h('p', { class:'hint', style:'margin:0', text:(T.q || T.month)
          ? 'এই ফিল্টারে কোনো খরচ পাওয়া যায়নি।'
          : 'এখনো কোনো খরচ যোগ করা হয়নি।' }));
      } else {
        spends.forEach(function (sp) {
          var actions = h('div', { class:'stu-acts' },
            h('button', {
              type:'button', class:'stu-action action-eye', title:'খরচের বিস্তারিত দেখুন',
              'aria-label':'খরচের বিস্তারিত দেখুন', onclick: function () { openSpendView(sp); }
            }, ico('eye')));
          if (!sp.reversed_at) {
            actions.appendChild(h('button', {
              type:'button', class:'stu-action action-edit', title:'খরচের এন্ট্রি সম্পাদনা',
              'aria-label':'খরচের এন্ট্রি সম্পাদনা', onclick: function () { openSpendEditModal(sp); }
            }, ico('edit')));
            actions.appendChild(h('button', {
              type:'button', class:'stu-action action-delete', title:'খরচের এন্ট্রি মুছুন',
              'aria-label':'খরচের এন্ট্রি মুছুন', onclick: function () { deleteSpend(sp); }
            }, ico('trash')));
          }
          spendList.appendChild(h('div', { class:'exp-spend-row' },
            h('div', { class:'exp-spend-info' },
              h('div', { class:'exp-spend-line' },
                h('b', { text: money(sp.amount) }),
                h('span', { class:'exp-spend-desc', title: sp.description || '', text: sp.description || '' }),
                sp.reversed_at ? h('span', { class:'badge gray', text:'বাতিল — রিভার্স' }) : null),
              h('small', { class:'hint', text:'তারিখ: ' + bnDigits(fmtDate(String(sp.spent_on || ''))) })),
            actions));
        });
      }
      spendsRoot.appendChild(h('section', { class:'card' },
        h('div', { class:'section' },
          h('div', { class:'section-head' },
            h('h2', {}, 'অন্যান্য খাতের খরচ ', h('span', { class:'count', text: money(balance) })),
            h('button', {
              type:'button', class:'btn small', disabled: balance <= 0,
              title: balance <= 0 ? 'অন্যান্য খাতে টাকা নেই' : 'খরচ যোগ করুন',
              onclick: openSpendModal
            }, ico('plus'), ' খরচ যোগ করুন')),
          h('p', { class:'hint', style:'margin:0 0 8px', text:'অন্যান্য খাতের বরাদ্দ: ' + money(of.allocated)
            + ' · মোট খরচ: ' + money(of.spent) + ' · অবশিষ্ট: ' + money(of.balance)
            + (((T.q || T.month) && of.filtered_spent != null)
                ? ' · এই ফিল্টারে দেখানো খরচ: ' + money(of.filtered_spent)
                : '') }),
          spendList)));
    }

    /* ---------- শতাংশ পরিবর্তনের মডাল (শেয়ার্ড registration-modal) ---------- */
    function openSettingsModal() {
      if (!data) return;
      var st = data.settings || {};
      var feedback = formFeedback();
      var inputs = {};
      var admHint = h('p', { class:'exp-modal-hint' });
      var hadHint = h('p', { class:'exp-modal-hint' });

      function toCents(inp) {
        var raw = enDigits(String(inp.value == null ? '' : inp.value)).trim();
        if (raw === '') return NaN;
        var n = Number(raw);
        if (isNaN(n)) return NaN;
        return Math.round(n * 100);
      }
      function sumCents(keys) {
        var bad = false;
        var sum = 0;
        keys.forEach(function (k) {
          var c = toCents(inputs[k]);
          if (isNaN(c)) bad = true;
          else sum += c;
        });
        return { sum: sum, bad: bad };
      }
      function centsText(c) {
        return bnDigits(String(Math.round(c) / 100));
      }
      function syncSums() {
        var a = sumCents(['admission_it_percent',
          'admission_primary_percent', 'admission_assistant_percent']);
        var hd = sumCents(['hadiya_primary_percent', 'hadiya_assistant_percent', 'hadiya_it_percent']);
        var aOther = Math.max(0, 10000 - a.sum);
        var hOther = Math.max(0, 10000 - hd.sum);
        admHint.textContent = 'যোগফল: ' + centsText(a.sum) + '% · বাকি (মার্কেটিং কমিশনের পর) অন্যান্য খাতে: ' + centsText(aOther) + '%';
        hadHint.textContent = 'যোগফল: ' + centsText(hd.sum) + '% · অন্যান্য খাত: ' + centsText(hOther) + '%';
        admHint.classList.toggle('over', a.sum > 10000);
        hadHint.classList.toggle('over', hd.sum > 10000);
      }
      function makePct(key) {
        var val = (st[key] != null) ? st[key] : SETTING_DEFAULTS[key];
        var inp = h('input', {
          class:'text-input', type:'text', inputmode:'decimal', maxlength:'6', autocomplete:'off',
          value: String(Number(val) || 0)
        });
        inp.addEventListener('input', function () {
          inp.value = enDigits(inp.value).replace(/[^0-9.]/g, '').replace(/(\..*)\./g, '$1');
          syncSums();
        });
        inputs[key] = inp;
        return inp;
      }

      var saveBtn = h('button', { type:'submit', class:'btn small', text:'সংরক্ষণ করুন' });
      var saveState = buttonState(saveBtn);
      var closeBtn = h('button', { type:'button', class:'btn small ghost', text:'বন্ধ করুন' });

      var form = h('form', { class:'registration-modal-form', autocomplete:'off', novalidate:'' },
        h('div', { class:'registration-modal-body' },
          feedback.el,
          h('h4', { class:'exp-modal-sub', text:'ভর্তি হাদিয়া (পেমেন্ট পাওয়া গেছে)' }),
          h('p', { class:'exp-modal-hint', style:'margin:0 0 8px', text:'মার্কেটিং কমিশন রেফারেলের মার্কেটিং প্রোফাইল অনুযায়ী আলাদা হয় — এখানে সেট করতে হয় না।' }),
          formField('আই টি (%)', makePct('admission_it_percent')),
          formField('প্রধান উস্তাজা (%)', makePct('admission_primary_percent')),
          formField('সহ-উস্তাজা (%)', makePct('admission_assistant_percent')),
          admHint,
          h('h4', { class:'exp-modal-sub', text:'মাসিক হাদিয়া (যাচাইকৃত)' }),
          formField('প্রধান উস্তাজা (%)', makePct('hadiya_primary_percent')),
          formField('সহ-উস্তাজা (%)', makePct('hadiya_assistant_percent')),
          formField('আই টি (%)', makePct('hadiya_it_percent')),
          hadHint,
          h('p', { class:'exp-modal-hint', text:'সহ-উস্তাজারা ব্যাচের সব সহ-উস্তাজার মধ্যে সমান ভাগ পান। যোগফল ১০০-এর কম হলে বাকি সব (মার্কেটিং কমিশনের পর) অন্যান্য খাতে যায়; ১০০-এর বেশি দেওয়া যাবে না।' })),
        h('div', { class:'modal-actions' }, closeBtn, saveBtn));

      syncSums();

      form.addEventListener('submit', async function (e) {
        e.preventDefault();
        feedback.clear();
        var vals = {};
        for (var i = 0; i < SETTING_KEYS.length; i++) {
          var key = SETTING_KEYS[i];
          var c = toCents(inputs[key]);
          var label = {
            admission_it_percent:'ভর্তি হাদিয়া — আই টি',
            admission_primary_percent:'ভর্তি হাদিয়া — প্রধান উস্তাজা',
            admission_assistant_percent:'ভর্তি হাদিয়া — সহ-উস্তাজা',
            hadiya_primary_percent:'মাসিক হাদিয়া — প্রধান উস্তাজা',
            hadiya_assistant_percent:'মাসিক হাদিয়া — সহ-উস্তাজা',
            hadiya_it_percent:'মাসিক হাদিয়া — আই টি'
          }[key];
          if (isNaN(c) || c < 0 || c > 10000) {
            return feedback.show(label + '-এর শতাংশ ০ থেকে ১০০-এর মধ্যে লিখুন।', inputs[key]);
          }
          vals[key] = c / 100;
        }
        var aSum = sumCents(['admission_it_percent',
          'admission_primary_percent', 'admission_assistant_percent']).sum;
        var hSum = sumCents(['hadiya_primary_percent', 'hadiya_assistant_percent', 'hadiya_it_percent']).sum;
        if (aSum > 10000) {
          return feedback.show('ভর্তি হাদিয়ার শতাংশের যোগফল ১০০-এর বেশি হতে পারবে না (বর্তমান ' + centsText(aSum) + '%)।', inputs.admission_it_percent);
        }
        if (hSum > 10000) {
          return feedback.show('মাসিক হাদিয়ার শতাংশের যোগফল ১০০-এর বেশি হতে পারবে না (বর্তমান ' + centsText(hSum) + '%)।', inputs.hadiya_primary_percent);
        }

        saveState.busy('সংরক্ষণ হচ্ছে…');
        try {
          var res = await sb.rpc('admin_save_expense_settings', {
            p_admission_it: vals.admission_it_percent,
            p_admission_primary: vals.admission_primary_percent,
            p_admission_assistant: vals.admission_assistant_percent,
            p_hadiya_primary: vals.hadiya_primary_percent,
            p_hadiya_assistant: vals.hadiya_assistant_percent,
            p_hadiya_it: vals.hadiya_it_percent
          });
          if (res.error) throw res.error;
          modal.close();
          toast('শতাংশ সংরক্ষণ হয়েছে ✓');
          load();
        } catch (err) {
          feedback.show(errText(err, 'শতাংশ সংরক্ষণ করা যায়নি'));
          saveState.idle();
        }
      });

      var card = h('div', { class:'modal-card registration-modal', role:'dialog', 'aria-modal':'true' },
        h('button', { type:'button', class:'modal-close', 'aria-label':'বন্ধ করুন', text:'✕', onclick: function () { modal.close(); } }),
        h('h3', { text:'বণ্টনের শতাংশ' }),
        form);
      var modal = openCenteredModal(card, { backdropClass:'registration-backdrop', lockScroll:true });
      closeBtn.onclick = modal.close;
      var first = modal.host.querySelector('input');
      if (first) { try { first.focus(); } catch (e) {} }
    }

    /* ---------- অন্যান্য খাতের খরচ যোগ করার মডাল ---------- */
    function openSpendModal() {
      if (!data) return;
      var balance = Number((data.other_fund || {}).balance) || 0;
      if (balance <= 0) { toast('অন্যান্য খাতে টাকা নেই'); return; }
      var feedback = formFeedback();
      var amountIn = h('input', {
        class:'text-input', type:'text', inputmode:'decimal', maxlength:'12', autocomplete:'off',
        placeholder:'সর্বোচ্চ ' + money(balance)
      });
      amountIn.addEventListener('input', function () {
        amountIn.value = enDigits(amountIn.value).replace(/[^0-9.]/g, '').replace(/(\..*)\./g, '$1');
      });
      var descIn = h('input', {
        class:'text-input', type:'text', maxlength:'300', autocomplete:'off',
        placeholder:'যেমন: অফিস খরচ, যাতায়াত'
      });
      var todayBd = bdTodayYmd();
      var dateF = dateField({ value: todayBd, allowClear:false, ariaLabel:'খরচের তারিখ' });

      var submitBtn = h('button', { type:'submit', class:'btn small', text:'খরচ যোগ করুন' });
      var submitState = buttonState(submitBtn);
      var closeBtn = h('button', { type:'button', class:'btn small ghost', text:'বন্ধ করুন' });

      var form = h('form', { class:'registration-modal-form', autocomplete:'off', novalidate:'' },
        h('div', { class:'registration-modal-body' },
          feedback.el,
          h('p', { class:'hint', style:'margin:0 0 12px', text:'অন্যান্য খাতের বর্তমান অবশিষ্ট: ' + money(balance) + ' — এর বেশি খরচ যোগ করা যাবে না।' }),
          formField('পরিমাণ (টাকা)', amountIn),
          formField('বিবরণ', descIn),
          formField('খরচের তারিখ', dateF.el)),
        h('div', { class:'modal-actions' }, closeBtn, submitBtn));

      form.addEventListener('submit', async function (e) {
        e.preventDefault();
        feedback.clear();
        var amount = Number(enDigits(String(amountIn.value || '')).trim());
        var desc = cleanText(descIn.value);
        var spentOn = dateF.get() || bdTodayYmd();
        if (!amount || amount <= 0 || isNaN(amount)) return feedback.show('সঠিক খরচের পরিমাণ লিখুন।', amountIn);
        if (amount > balance) return feedback.show('অন্যান্য খাতে এত টাকা নেই (বর্তমান অবশিষ্ট ' + money(balance) + ')।', amountIn);
        if (!desc) return feedback.show('খরচের বিবরণ লিখুন।', descIn);
        if (desc.length > 300) return feedback.show('খরচের বিবরণ ৩০০ অক্ষরের বেশি হতে পারবে না।', descIn);

        submitState.busy('জমা হচ্ছে…');
        try {
          var res = await sb.rpc('admin_add_expense_other_spend', {
            p_amount: Math.round(amount * 100) / 100,
            p_description: desc,
            p_spent_on: spentOn
          });
          if (res.error) throw res.error;
          modal.close();
          toast('খরচ যোগ হয়েছে ✓');
          load();
        } catch (err) {
          feedback.show(errText(err, 'খরচ যোগ করা যায়নি'));
          submitState.idle();
        }
      });

      var card = h('div', { class:'modal-card registration-modal', role:'dialog', 'aria-modal':'true' },
        h('button', { type:'button', class:'modal-close', 'aria-label':'বন্ধ করুন', text:'✕', onclick: function () { modal.close(); } }),
        h('h3', { text:'অন্যান্য খাতের খরচ' }),
        form);
      var modal = openCenteredModal(card, { backdropClass:'registration-backdrop', lockScroll:true });
      closeBtn.onclick = modal.close;
      var first = modal.host.querySelector('input');
      if (first) { try { first.focus(); } catch (e) {} }
    }

    /* খরচের এন্ট্রি দেখা */
    function openSpendView(sp) {
      function row(label, value) {
        return h('div', { class:'record-view-row' },
          h('span', { text: label }),
          h('span', { class:'record-view-val' }, h('b', { text: value })));
      }
      var details = h('div', { class:'record-view-list' },
        row('পরিমাণ', money(sp.amount)),
        row('বিবরণ', sp.description || '—'),
        row('তারিখ', bnDigits(fmtDate(String(sp.spent_on || '')))),
        row('যোগ করার সময়', bnDigits(fmtTime(sp.created_at))));
      var closeBtn = h('button', { type:'button', class:'btn small ghost', text:'বন্ধ করুন' });
      var card = h('div', { class:'modal-card registration-modal', role:'dialog', 'aria-modal':'true' },
        h('button', { type:'button', class:'modal-close', 'aria-label':'বন্ধ করুন', text:'✕', onclick: function () { modal.close(); } }),
        h('h3', { text:'খরচের বিস্তারিত' }),
        h('div', { class:'registration-modal-body' }, details),
        h('div', { class:'modal-actions' }, closeBtn));
      var modal = openCenteredModal(card, { backdropClass:'registration-backdrop', lockScroll:true });
      closeBtn.onclick = modal.close;
    }

    /* খরচের এন্ট্রি সম্পাদনা */
    function openSpendEditModal(sp) {
      if (!isAdmin()) return;
      var balance = Number((data && data.other_fund ? data.other_fund.balance : 0)) || 0;
      var available = balance + Number(sp.amount || 0);
      var feedback = formFeedback();
      var amountIn = h('input', {
        class:'text-input', type:'text', inputmode:'decimal', maxlength:'12', autocomplete:'off',
        placeholder:'সর্বোচ্চ ' + money(available),
        value: String(Math.round(Number(sp.amount) || 0))
      });
      amountIn.addEventListener('input', function () {
        amountIn.value = enDigits(amountIn.value).replace(/[^0-9.]/g, '').replace(/(\..*)\./g, '$1');
      });
      var descIn = h('input', {
        class:'text-input', type:'text', maxlength:'300', autocomplete:'off',
        placeholder:'যেমন: অফিস খরচ, যাতায়াত',
        value: sp.description || ''
      });
      var dateF = dateField({
        value: String(sp.spent_on || bdTodayYmd()),
        allowClear:false, ariaLabel:'খরচের তারিখ'
      });

      var submitBtn = h('button', { type:'submit', class:'btn small', text:'সংরক্ষণ করুন' });
      var submitState = buttonState(submitBtn);
      var closeBtn = h('button', { type:'button', class:'btn small ghost', text:'বন্ধ করুন' });

      var form = h('form', { class:'registration-modal-form', autocomplete:'off', novalidate:'' },
        h('div', { class:'registration-modal-body' },
          feedback.el,
          h('p', { class:'hint', style:'margin:0 0 12px', text:'সর্বোচ্চ ব্যবহারযোগ্য: ' + money(available) }),
          formField('পরিমাণ (টাকা)', amountIn),
          formField('বিবরণ', descIn),
          formField('খরচের তারিখ', dateF.el)),
        h('div', { class:'modal-actions' }, closeBtn, submitBtn));

      form.addEventListener('submit', async function (e) {
        e.preventDefault();
        feedback.clear();
        var amount = Number(enDigits(String(amountIn.value || '')).trim());
        var desc = cleanText(descIn.value);
        var spentOn = dateF.get() || bdTodayYmd();
        if (!amount || amount <= 0 || isNaN(amount)) return feedback.show('সঠিক খরচের পরিমাণ লিখুন।', amountIn);
        if (amount > available) return feedback.show('অন্যান্য খাতে এত টাকা নেই (সর্বোচ্চ ' + money(available) + ')।', amountIn);
        if (!desc) return feedback.show('খরচের বিবরণ লিখুন।', descIn);
        if (desc.length > 300) return feedback.show('খরচের বিবরণ ৩০০ অক্ষরের বেশি হতে পারবে না।', descIn);

        submitState.busy('সংরক্ষণ হচ্ছে…');
        try {
          var res = await sb.rpc('admin_update_expense_other_spend', {
            p_id: sp.id,
            p_amount: Math.round(amount * 100) / 100,
            p_description: desc,
            p_spent_on: spentOn
          });
          if (res.error) throw res.error;
          modal.close();
          toast('খরচ আপডেট হয়েছে ✓');
          load();
        } catch (err) {
          feedback.show(errText(err, 'খরচ সম্পাদনা করা যায়নি'));
          submitState.idle('সংরক্ষণ করুন');
        }
      });

      var card = h('div', { class:'modal-card registration-modal', role:'dialog', 'aria-modal':'true' },
        h('button', { type:'button', class:'modal-close', 'aria-label':'বন্ধ করুন', text:'✕', onclick: function () { modal.close(); } }),
        h('h3', { text:'খরচ সম্পাদনা' }),
        form);
      var modal = openCenteredModal(card, { backdropClass:'registration-backdrop', lockScroll:true });
      var first = modal.host.querySelector('input');
      if (first) { try { first.focus(); } catch (e) {} }
      closeBtn.onclick = modal.close;
    }

    function deleteSpend(sp) {
      if (!isAdmin()) return;
      confirmBox('"' + money(sp.amount) + '" টাকার খরচের এন্ট্রিটি (' + (sp.description || '') + ') মুছে ফেলবেন?',
        'হ্যাঁ, মুছুন', async function () {
          try {
            var res = await sb.rpc('admin_delete_expense_other_spend', { p_id: sp.id });
            if (res.error) throw res.error;
            toast('খরচের এন্ট্রি মুছে ফেলা হয়েছে');
            load();
          } catch (e) { toastError(e); }
        });
    }

    paintTab();
    renderActive();
  }

window.AttendanceFeatureViews.expenses = viewExpenses;
