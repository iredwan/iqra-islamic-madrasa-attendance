window.AttendanceFeatureViews = window.AttendanceFeatureViews || {};
  /* ============================================================
     VIEW — হাদিয়া (মাসিক হাদিয়া সাবমিশন ব্যবস্থাপনা, শুধু admin)
     ল্যান্ডিং পেজের হাদিয়া ফর্ম থেকে জমা হওয়া রেকর্ড (hadiya_submissions)
     দেখা, যাচাই/বাতিল, সম্পাদনা ও মুছে ফেলা (sql/hadiya.sql)।
     ============================================================ */
  var HADIYA_MONTHS = ['জানুয়ারি', 'ফেব্রুয়ারি', 'মার্চ', 'এপ্রিল', 'মে', 'জুন', 'জুলাই', 'আগস্ট', 'সেপ্টেম্বর', 'অক্টোবর', 'নভেম্বর', 'ডিসেম্বর'];
  /* মাসের তালিকায় অতিরিক্ত বিকল্প — বেছে নিলে Admission ID লাগে না (ব্যাচ ছাড়া এন্ট্রি) */
  var HADIYA_OTHER_MONTH = 'অন্য';
  function hadiyaOtherMonth(m) { return btrimStr(m) === HADIYA_OTHER_MONTH; }
  function btrimStr(s) { return String(s == null ? '' : s).trim(); }
  function hadiyaMonthValid(m) {
    return hadiyaOtherMonth(m) || HADIYA_MONTHS.indexOf(btrimStr(m)) !== -1;
  }
  var HADIYA_STATUS_LABEL = { pending:'অপেক্ষমাণ', verified:'যাচাইকৃত', rejected:'বাতিল' };

  function viewHadiya(main, token) {
    if (!isAdmin()) { go('dashboard'); return; }
    var T = S.had || (S.had = { q: '', batch: '', tab: '', month: '' });
    var VALID_TABS = ['list'];
    var VALID_REQ_FILTERS = ['all', 'pending', 'processing', 'approved', 'rejected', 'cancelled'];
    var VALID_STATUSES = ['pending', 'verified', 'rejected'];
    var savedBatch = LS.get('had.lastBatch') || '';
    var savedTab = LS.get('had.lastTab') || '';
    var savedMonth = LS.get('had.lastMonth') || '';
    var savedStatus = LS.get('had.lastStatus') || '';
    if (!batchById(T.batch)) {
      T.batch = batchById(savedBatch) ? savedBatch : (S.batches.length ? S.batches[0].id : '');
    }
    if (VALID_TABS.indexOf(T.tab) === -1) {
      T.tab = VALID_TABS.indexOf(savedTab) !== -1 ? savedTab : 'list';
    }
    if (VALID_REQ_FILTERS.indexOf(T.reqFilter) === -1) {
      T.reqFilter = 'pending';
    }
    if (T.month === undefined) {
      T.month = hadiyaMonthValid(savedMonth) ? savedMonth : '';
    }
    if (T.month && !hadiyaMonthValid(T.month)) T.month = '';
    if (VALID_STATUSES.indexOf(T.status) === -1) {
      T.status = VALID_STATUSES.indexOf(savedStatus) !== -1 ? savedStatus : 'pending';
    }
    var savedReqMonth = LS.get('had.lastReqMonth') || '';
    if (T.reqMonth === undefined) {
      T.reqMonth = HADIYA_MONTHS.indexOf(savedReqMonth) !== -1 ? savedReqMonth : '';
    }
    if (T.reqQ === undefined) T.reqQ = LS.get('had.lastReqQ') || '';
    /* নোটিফিকেশন থেকে এলে batch / tab / q / month প্রয়োগ */
    var rp = takeRouteParams('hadiya');
    if (rp.batch && batchById(rp.batch)) { T.batch = rp.batch; LS.set('had.lastBatch', T.batch); }
    if (rp.tab === 'list' || rp.tab === 'requests') {
      T.tab = 'list';
      LS.set('had.lastTab', 'list');
      if (rp.tab === 'requests') {
        go('expenses', true, 'tab=withdrawals');
        return;
      }
    }
    if (rp.q) T.q = rp.q;
    if (rp.month && hadiyaMonthValid(rp.month)) { T.month = rp.month; LS.set('had.lastMonth', T.month); }

    main.appendChild(band('হাদিয়া',
      h('p', { style:'margin:0;color:var(--band-soft)', text:'ওয়েবসাইটের হাদিয়া ফর্ম থেকে জমা হওয়া মাসিক হাদিয়া যাচাই, সম্পাদনা ও নিয়ন্ত্রণ করুন।' }),
      h('label', { class:'field-label', text:'ব্যাচ' }),
      S.batches.length
        ? batchSelect(T.batch, function (v) {
            T.batch = v;
            LS.set('had.lastBatch', v);
            onBatchChange();
          })
        : h('div', { class:'select-wrap', style:'flex:1;align-self:center;color:var(--band-soft)', text:'কোনো ব্যাচ নেই' })));

    var content = h('div', { class:'content' });
    main.appendChild(content);

    var listBox = h('div');
    var countEl = h('span', { class:'count', text:'…' });
    var statsEl = h('div', { class:'had-stats' });
    var searchTimer = null;
    var search = searchInput({
      placeholder:'হাদিয়া আইডি, Admission ID, নাম, ফোন বা Trx ID দিয়ে খুঁজুন',
      value:T.q,
      onInput: function (v) {
        T.q = v;
        if (searchTimer) clearTimeout(searchTimer);
        searchTimer = setTimeout(function () { searchTimer = null; loadList(); }, 350);
      }
    });

    /* মাস অনুযায়ী ফিল্টার — হাদিয়া ফর্মে যে মাসগুলোর নাম আছে ঠিক সেগুলোই;
       নির্বাচিত ব্যাচের ভেতরেই ডাটাবেজ থেকে মাস অনুযায়ী ডাটা আনা হয় */
    var monthSel = h('select', { class:'sel', id:'hadMonthFilter' });
    monthSel.appendChild(h('option', { value:'', text:'সব মাস' }));
    HADIYA_MONTHS.forEach(function (m) {
      monthSel.appendChild(h('option', { value:m, text:m }));
    });
    monthSel.appendChild(h('option', { value:HADIYA_OTHER_MONTH, text:HADIYA_OTHER_MONTH }));
    monthSel.value = T.month || '';
    monthSel.addEventListener('change', function () {
      T.month = monthSel.value || '';
      LS.set('had.lastMonth', T.month);
      renderStats();
      loadList();
    });
    var monthField = h('div', { class:'had-month-filter' },
      h('label', { class:'field-label', for:'hadMonthFilter', text:'মাস অনুযায়ী দেখুন' }),
      h('div', { class:'select-wrap' }, monthSel));
    var searchWrap = h('div', { class:'had-list-filters' },
      monthField,
      h('div', { class:'had-search-field' }, search));

    /* দুই ট্যাব — হাদিয়া তালিকা ও উত্তোলন অনুরোধ; ট্যাবগুলো "হাদিয়া তালিকা"
       শিরোনামের উপরে থাকবে। তালিকা ট্যাবে শিরোনাম, সামারি, মাস ফিল্টার, সার্চ
       ও তালিকা; উত্তোলন অনুরোধ ট্যাবে শুধু উত্তোলন অনুরোধ ও তার ফিল্টার থাকে। */
    var tabListBtn = h('button', {
      type:'button', class:'had-tab', 'aria-pressed':'false', text:'হাদিয়া তালিকা',
      onclick: function () { setTab('list'); }
    });
    var tabsBar = h('div', { class:'had-tabbar', role:'tablist', 'aria-label':'হাদিয়া' },
      tabListBtn);
    var tabPanel = h('div', { class:'had-tab-panel', role:'tabpanel' });
    var statusTabsBar = h('div', { class:'had-status-tabs', role:'tablist', 'aria-label':'হাদিয়ার অবস্থা' });
    var listView = h('div', {},
      countHeading('হাদিয়া তালিকা', countEl,
        h('button', {
          type:'button', class:'btn small', title:'নতুন হাদিয়া যোগ করুন',
          'aria-label':'নতুন হাদিয়া যোগ করুন',
          onclick: function () { openNewHadiyaForm(); }
        }, ico('plus'), 'নতুন')),
      statsEl,
      statusTabsBar,
      searchWrap,
      listBox);
    var ustReqBox = h('div');
    var reqMonthSel = h('select', { class:'sel', id:'hadReqMonthFilter' });
    reqMonthSel.appendChild(h('option', { value:'', text:'সব মাস' }));
    HADIYA_MONTHS.forEach(function (m) {
      reqMonthSel.appendChild(h('option', { value:m, text:m }));
    });
    reqMonthSel.value = T.reqMonth || '';
    reqMonthSel.addEventListener('change', function () {
      T.reqMonth = reqMonthSel.value || '';
      LS.set('had.lastReqMonth', T.reqMonth);
      renderUstRequests();
      ensureRequestsLoaded(T.reqFilter);
    });
    var reqSearchTimer = null;
    var reqSearch = searchInput({
      placeholder:'উস্তাজার নাম বা নোট দিয়ে খুঁজুন',
      value:T.reqQ,
      onInput: function (v) {
        T.reqQ = v;
        LS.set('had.lastReqQ', v);
        if (reqSearchTimer) clearTimeout(reqSearchTimer);
        reqSearchTimer = setTimeout(function () {
          reqSearchTimer = null;
          renderUstRequests();
          ensureRequestsLoaded(T.reqFilter);
        }, 350);
      }
    });
    var reqFilters = h('div', { class:'had-list-filters' },
      h('div', { class:'had-month-filter' },
        h('label', { class:'field-label', for:'hadReqMonthFilter', text:'মাস অনুযায়ী দেখুন' }),
        h('div', { class:'select-wrap' }, reqMonthSel)),
      h('div', { class:'had-search-field' }, reqSearch));
    var reqView = h('div', {}, reqFilters, ustReqBox);
    tabPanel.appendChild(listView);

    content.appendChild(tabsBar);
    content.appendChild(tabPanel);

    function paintTab() {
      var tabs = [
        { key:'list', btn:tabListBtn, label:'হাদিয়া তালিকা' }
      ];
      tabs.forEach(function (t) {
        var on = T.tab === t.key;
        t.btn.classList.toggle('on', on);
        t.btn.setAttribute('aria-pressed', on ? 'true' : 'false');
        if (on) tabPanel.setAttribute('aria-label', t.label);
      });
      listView.hidden = T.tab !== 'list';
    }
    function setTab(tab) {
      T.tab = 'list';
      LS.set('had.lastTab', T.tab);
      paintTab();
      renderStats();
      loadList();
    }

    /* ব্যাচ + মাসভিত্তিক ক্যাশ — সামারি সংখ্যা আলাদা সার্ভার কোয়েরি থেকে,
       তালিকার ডাটা আলাদা কোয়েরি থেকে আসে; মিউটেশনের পর ক্যাশ বাতিল হয় */
    var HAD_CACHE_TTL = 5 * 60 * 1000;
    var listCache = {};
    var listData = null;
    var listLoaded = false;
    var listError = null;
    var listSeq = 0;
    var summaryCache = {};
    var summaryLoading = {};
    var cacheEpoch = 0;

    function studentOf(r) {
      var info = listData ? listData.info : null;
      return info ? info[r.admission_row_id] : null;
    }
    function fmtAmount(v) { return bnDigits(String(Math.round(Number(v) || 0))); }
    function methodText(r) {
      return (r.payment_method || '—') + (r.payment_method_name ? ' (' + r.payment_method_name + ')' : '');
    }
    function statusLabel(s) { return HADIYA_STATUS_LABEL[s] || HADIYA_STATUS_LABEL.pending; }
    function statusBadge(r) {
      return h('span', {
        class:'had-badge' + (r.status === 'verified' ? ' ok' : r.status === 'rejected' ? ' bad' : ''),
        text: statusLabel(r.status)
      });
    }

    function fetchCount(table, mod) {
      return withRetry(function () {
        var q = sb.from(table).select('id', { count:'exact', head:true });
        return mod(q);
      }).then(function (r) {
        if (r.error) throw r.error;
        return r.count || 0;
      });
    }
    function summaryCacheKey(batchId, month) {
      return (batchId || '') + '|' + (month || '');
    }
    function fetchVerifiedAmount(batchId, month) {
      return pagedSelect('hadiya_submissions', 'amount', function (q) {
        if (batchId) q = q.eq('batch_id', batchId);
        q = q.eq('status', 'verified');
        if (month) q = q.eq('month', month);
        return q.order('id');
      }).then(function (list) {
        var sum = 0;
        (list || []).forEach(function (r) { sum += Number(r.amount) || 0; });
        return sum;
      });
    }
    function summaryCount(batchId, month, mod) {
      return fetchCount('hadiya_submissions', function (q) {
        if (batchId) q = q.eq('batch_id', batchId);
        if (month) q = q.eq('month', month);
        return mod ? mod(q) : q;
      });
    }
    function ensureSummaryLoaded(batchId, month) {
      if (!batchId && !hadiyaOtherMonth(month)) return;
      var key = summaryCacheKey(batchId, month);
      if (summaryCache[key] || summaryLoading[key]) return;
      var viewToken = token;
      var epoch = cacheEpoch;
      var pending = Promise.all([
        summaryCount(batchId, month),
        summaryCount(batchId, month, function (q) { return q.eq('status', 'pending'); }),
        summaryCount(batchId, month, function (q) { return q.eq('status', 'verified'); }),
        summaryCount(batchId, month, function (q) { return q.eq('status', 'rejected'); }),
        fetchVerifiedAmount(batchId, month)
      ]).then(function (res) {
        if (viewToken !== S.rid || epoch !== cacheEpoch) return;
        summaryCache[key] = {
          total: res[0], pending: res[1], verified: res[2],
          rejected: res[3], verifiedAmount: res[4]
        };
      }).catch(function () {
        if (viewToken !== S.rid || epoch !== cacheEpoch) return;
        summaryCache[key] = {
          total:null, pending:null, verified:null, rejected:null, verifiedAmount:null
        };
      }).then(function () {
        if (summaryLoading[key] === pending) delete summaryLoading[key];
        if (viewToken !== S.rid) return;
        renderStats();
      });
      summaryLoading[key] = pending;
    }

    function renderStats() {
      statsEl.textContent = '';
      var month = T.month || '';
      /* মাস 'অন্য' — ব্যাচ ছাড়া এন্ট্রি, তাই সামারি সংখ্যাও ব্যাচ ফিল্টার ছাড়াই */
      var statBatch = hadiyaOtherMonth(month) ? '' : T.batch;
      if (statBatch || hadiyaOtherMonth(month)) ensureSummaryLoaded(statBatch, month);
      var s = summaryCache[summaryCacheKey(statBatch, month)] || null;
      function num(v) { return v == null ? '…' : bnDigits(String(v)); }
      function amt(v) { return v == null ? '…' : fmtAmount(v) + ' টাকা'; }
      statsEl.appendChild(h('div', { class:'had-stat' },
        h('b', { text: num(s ? s.total : null) }), h('span', { text:'মোট হাদিয়া' })));
      statsEl.appendChild(h('div', { class:'had-stat' },
        h('b', { text: num(s ? s.pending : null) }), h('span', { text:'অপেক্ষমাণ' })));
      statsEl.appendChild(h('div', { class:'had-stat ok' },
        h('b', { text: num(s ? s.verified : null) }), h('span', { text:'যাচাইকৃত' })));
      statsEl.appendChild(h('div', { class:'had-stat bad' },
        h('b', { text: num(s ? s.rejected : null) }), h('span', { text:'বাতিল' })));
      statsEl.appendChild(h('div', { class:'had-stat ok' },
        h('b', { text: amt(s ? s.verifiedAmount : null) }), h('span', { text:'যাচাইকৃত হাদিয়া' })));
      paintStatusTabs();
    }

    /* হাদিয়া তালিকার অবস্থা-ট্যাব — অপেক্ষমাণ / যাচাইকৃত / বাতিল;
       নির্বাচিত ট্যাবের স্ট্যাটাস ডাটাবেজ কোয়েরিতেই বসে */
    var HAD_STATUS_TABS = [
      { key:'pending', label:'অপেক্ষমাণ', countKey:'pending' },
      { key:'verified', label:'যাচাইকৃত', countKey:'verified' },
      { key:'rejected', label:'বাতিল', countKey:'rejected' }
    ];
    function paintStatusTabs() {
      statusTabsBar.textContent = '';
      var sum = summaryCache[summaryCacheKey(T.batch, T.month || '')] || null;
      HAD_STATUS_TABS.forEach(function (st) {
        var on = T.status === st.key;
        var countTxt = (sum && sum[st.countKey] != null) ? ' (' + bnDigits(String(sum[st.countKey])) + ')' : '';
        statusTabsBar.appendChild(h('button', {
          type:'button',
          class:'had-status-tab' + (on ? ' on' : ''),
          role:'tab',
          'aria-selected': on ? 'true' : 'false',
          onclick: function () {
            if (T.status === st.key) return;
            T.status = st.key;
            LS.set('had.lastStatus', T.status);
            paintStatusTabs();
            loadList();
          }
        }, st.label + countTxt));
      });
    }

    /* ---- সার্ভার-সাইড ব্যাচভিত্তিক সার্চ (রেজিস্ট্রেশন পেজের মতো) ---- */
    function listCacheKey(month, status) {
      var q = enDigits(String(T.q || '')).trim().toLowerCase();
      return (T.batch || '') + '|' + (month || '') + '|' + (status || '') + '|' + q;
    }

    /* শিক্ষার্থীর নাম/ফোন দিয়ে মিলে যাওয়া Admission ID খুঁজে আনে (নির্বাচিত ব্যাচে) */
    function searchStudentAdmissionIds(batchId, safe, digits) {
      if (!batchId) return Promise.resolve([]);
      var parts = ['full_name.ilike.%' + safe + '%'];
      if (digits) parts.push('phone.ilike.%' + digits + '%');
      return withRetry(function () {
        return sb.from('student_admissions')
          .select('admission_id')
          .eq('batch_id', batchId)
          .or(parts.join(','))
          .limit(200);
      }).then(function (r) {
        if (r.error) throw r.error;
        var out = [];
        (r.data || []).forEach(function (a) {
          var id = String(a.admission_id || '').trim();
          if (id && /^[A-Za-z0-9_-]+$/.test(id)) out.push(id);
        });
        return out;
      });
    }

    /* সার্চের লেখা থেকে ডাটাবেজ ফিল্টার তৈরি — শুধু নির্বাচিত ব্যাচের ভেতরেই */
    async function buildSearchOr(batchId) {
      var raw = enDigits(String(T.q || '')).trim();
      if (!raw) return null;
      var safe = raw.replace(/[(),*"%_\\+]/g, ' ').replace(/\s+/g, ' ').trim();
      if (!safe) return [];
      var parts = [
        'hadiya_id.ilike.%' + safe + '%',
        'admission_id.ilike.%' + safe + '%',
        'trx_id.ilike.%' + safe + '%',
        'month.ilike.%' + safe + '%',
        'payment_method.ilike.%' + safe + '%',
        'payment_method_name.ilike.%' + safe + '%'
      ];
      var digits = raw.replace(/[^0-9]/g, '');
      if (digits) parts.push('account_number.ilike.%' + digits + '%');
      var admIds = await searchStudentAdmissionIds(batchId, safe, digits);
      if (admIds.length) parts.push('admission_id.in.(' + admIds.join(',') + ')');
      return parts;
    }

    function fetchList(batchId, month, status) {
      return buildSearchOr(batchId).then(function (parts) {
        if (parts && !parts.length) return { rows: [], info: {} };
        return pagedSelect('hadiya_submissions', '*', function (q) {
          /* মাস 'অন্য' — ব্যাচ/Admission ছাড়া এন্ট্রি, তাই ব্যাচ ফিল্টার ছাড়াই দেখানো হয় */
          if (hadiyaOtherMonth(month)) {
            q = q.eq('month', HADIYA_OTHER_MONTH);
          } else {
            q = q.eq('batch_id', batchId);
            if (month) q = q.eq('month', month);
          }
          if (status) q = q.eq('status', status);
          if (parts) q = q.or(parts.join(','));
          return q.order('created_at', { ascending: false }).order('id');
        }).then(function (rows) {
          rows = rows || [];
          var ids = [];
          rows.forEach(function (r) {
            if (r.admission_row_id && ids.indexOf(r.admission_row_id) === -1) ids.push(r.admission_row_id);
          });
          if (!ids.length) return { rows: rows, info: {} };
          return pagedSelect('student_admissions', 'id, full_name, phone', function (q) {
            return q.in('id', ids).order('id');
          }).then(function (admRows) {
            var info = {};
            (admRows || []).forEach(function (a) {
              if (a && a.id) info[a.id] = { full_name: a.full_name, phone: a.phone };
            });
            return { rows: rows, info: info };
          });
        });
      });
    }

    async function loadList(force) {
      if (token !== S.rid) return;
      if (!T.batch && !hadiyaOtherMonth(T.month)) {
        listData = { rows: [], info: {} };
        listLoaded = true;
        listError = null;
        renderList();
        return;
      }
      var seq = ++listSeq;
      var month = T.month || '';
      var status = T.status || 'pending';
      var key = listCacheKey(month, status);
      var cached = !force ? listCache[key] : null;
      if (cached && (Date.now() - cached.at) < HAD_CACHE_TTL) {
        listData = cached;
        listLoaded = true;
        listError = null;
        renderList();
        return;
      }
      listData = null;
      listLoaded = false;
      listError = null;
      renderList();
      try {
        var data = await fetchList(T.batch, month, status);
        if (seq !== listSeq || token !== S.rid) return;
        listCache[key] = { rows: data.rows, info: data.info, at: Date.now() };
        listData = listCache[key];
        listLoaded = true;
        listError = null;
        renderList();
      } catch (err) {
        if (seq !== listSeq || token !== S.rid) return;
        listLoaded = true;
        listError = err;
        renderList();
      }
    }

    function onBatchChange() {
      if (T.tab !== 'list') return;
      renderStats();
      loadList();
    }

    /* হাদিয়া ডাটা বদলালে (status/edit/delete) ক্যাশ বাতিল করে নতুন করে আনে */
    function invalidateData() {
      cacheEpoch++;
      listCache = {};
      listData = null;
      listLoaded = false;
      listError = null;
      summaryCache = {};
      summaryLoading = {};
      if (T.tab !== 'list') return;
      renderStats();
      loadList();
    }

    function copyIdChip(hadiyaId) {
      if (!hadiyaId) return h('span', { class:'had-copy', text:'—' });
      return h('button', {
        type:'button', class:'had-copy', title:'হাদিয়া আইডি কপি করুন',
        'aria-label':'হাদিয়া আইডি কপি করুন: ' + hadiyaId,
        onclick: function () { copyText(hadiyaId); }
      }, ico('copy'), hadiyaId);
    }

    function renderList() {
      var q = enDigits(T.q).trim();
      if (!T.batch && !hadiyaOtherMonth(T.month)) {
        countEl.textContent = '0';
        listBox.textContent = '';
        listBox.appendChild(emptyState('কোনো ব্যাচ নেই।'));
        return;
      }
      if (listError) {
        countEl.textContent = '—';
        listBox.textContent = '';
        listBox.appendChild(errorBox(listError, function () { loadList(); }));
        return;
      }
      if (!listLoaded || !listData) {
        countEl.textContent = '…';
        listBox.textContent = '';
        listBox.appendChild(loader('হাদিয়া তালিকা লোড হচ্ছে…'));
        return;
      }

      var list = listData.rows || [];
      var month = T.month || '';
      var listBatch = hadiyaOtherMonth(month) ? '' : T.batch;
      var sum = summaryCache[summaryCacheKey(listBatch, month)] || null;
      countEl.textContent = bnDigits(q && sum && typeof sum.total === 'number' && list.length !== sum.total
        ? list.length + '/' + sum.total
        : String(list.length));
      listBox.textContent = '';

      if (!list.length) {
        var stLbl = statusLabel(T.status);
        listBox.appendChild(emptyState(q
          ? 'এই খোঁজে কোনো হাদিয়া পাওয়া যায়নি।'
          : (month
            ? 'এই ব্যাচে ' + month + ' মাসে ' + stLbl + ' কোনো হাদিয়া নেই।'
            : 'এই ব্যাচে ' + stLbl + ' কোনো হাদিয়া নেই।')));
        return;
      }

      list.forEach(function (r) {
        var st = studentOf(r);
        var studentName = (st && st.full_name) ? st.full_name : '—';

        var acts = h('div', { class:'stu-acts' });
        acts.appendChild(statusSwitch(r));
        acts.appendChild(h('button', {
          type:'button', class:'stu-action action-eye', title:'বিস্তারিত তথ্য দেখুন',
          'aria-label': r.hadiya_id + '-এর বিস্তারিত তথ্য দেখুন',
          onclick: function () { openHadiyaDetails(r); }
        }, ico('eye')));
        acts.appendChild(h('button', {
          type:'button', class:'stu-action action-edit', title:'হাদিয়া রেকর্ড সম্পাদনা',
          'aria-label': r.hadiya_id + ' সম্পাদনা করুন',
          onclick: function () { openHadiyaForm(r); }
        }, ico('edit')));
        acts.appendChild(h('button', {
          type:'button', class:'stu-action action-delete', title:'হাদিয়া রেকর্ড মুছুন',
          'aria-label': r.hadiya_id + ' মুছে ফেলুন',
          onclick: function () { deleteHadiya(r); }
        }, ico('trash')));

        listBox.appendChild(h('div', { class:'stu' },
          h('div', { class:'stu-info' },
            h('b', { text: studentName }),
            h('div', { class:'had-id-row' },
              copyIdChip(r.hadiya_id),
              statusBadge(r))),
          acts));
      });
    }

    /* যাচাই সুইচ — verified ↔ pending */
    function statusSwitch(r) {
      var input = h('input', {
        type:'checkbox', role:'switch',
        checked: r.status === 'verified',
        'aria-label': r.hadiya_id + ' যাচাইকৃত হিসেবে চিহ্নিত করুন'
      });
      input.addEventListener('change', function () {
        var want = input.checked;
        input.checked = !want;
        var msg = want
          ? '"' + r.hadiya_id + '" যাচাইকৃত হিসেবে চিহ্নিত করবেন?'
          : '"' + r.hadiya_id + '" আবার অপেক্ষমাণ (যাচাই হয়নি) করবেন?';
        confirmBox(msg, want ? 'হ্যাঁ, যাচাই করুন' : 'হ্যাঁ, অপেক্ষমাণ', async function () {
          try {
            var res = await sb.rpc('admin_set_hadiya_status', {
              p_id: r.id, p_status: want ? 'verified' : 'pending'
            });
            if (res.error) throw res.error;
            toast(want ? 'হাদিয়া যাচাইকৃত হয়েছে ✓' : 'হাদিয়া অপেক্ষমাণ করা হয়েছে');
            invalidateData();
          } catch (e) { toastError(e); }
        });
      });
      return h('label', {
        class:'had-switch',
        title:'স্ট্যাটাস: ' + statusLabel(r.status)
      }, input, h('span', { class:'had-switch-track', 'aria-hidden':'true' }));
    }

    function deleteHadiya(r) {
      if (!isAdmin()) return;
      confirmBox('"' + r.hadiya_id + '" হাদিয়া রেকর্ডটি স্থায়ীভাবে মুছে ফেলবেন? এটি আর ফিরে আসবে না।', 'হ্যাঁ, মুছুন', async function () {
        try {
          var res = await sb.rpc('admin_delete_hadiya', { p_id: r.id });
          if (res.error) throw res.error;
          toast('হাদিয়া রেকর্ড মুছে ফেলা হয়েছে');
          invalidateData();
        } catch (e) { toastError(e); }
      });
    }

    /* হাদিয়ার ডিটেলস — শেয়ার্ড registration-modal কার্ড */
    function openHadiyaDetails(r) {
      function detailRow(label, valEl) {
        return h('div', { class:'record-view-row' },
          h('span', { text:label }),
          valEl.nodeType === 1 && valEl.classList && valEl.classList.contains('record-view-val')
            ? valEl
            : h('span', { class:'record-view-val' }, valEl));
      }
      function textVal(v) {
        return h('span', { class:'record-view-val' }, h('b', { text:(v == null || v === '') ? '—' : String(v) }));
      }
      var st = studentOf(r);
      var details = h('div', { class:'record-view-list' },
        detailRow('হাদিয়া আইডি', h('span', { class:'record-view-val' }, copyIdChip(r.hadiya_id))),
        detailRow('শিক্ষার্থীর নাম', textVal(st && st.full_name)),
        detailRow('Admission ID', textVal(r.admission_id)),
        detailRow('ব্যাচ', textVal(r.batch_name)),
        detailRow('মাস', textVal(r.month)),
        detailRow('পেমেন্ট মাধ্যম', textVal(methodText(r))),
        detailRow('যে নাম্বার থেকে টাকা পাঠানো হয়েছে', textVal(r.account_number)),
        detailRow('Trx ID', textVal(r.trx_id)),
        detailRow('হাদিয়ার পরিমাণ', textVal(fmtAmount(r.amount) + ' টাকা')),
        detailRow('স্ট্যাটাস', h('span', { class:'record-view-val' }, statusBadge(r))),
        detailRow('মতামত', textVal(r.opinion)),
        detailRow('জমার সময়', textVal(bnDigits(fmtTime(r.created_at)))),
        r.verified_at ? detailRow('যাচাইয়ের সময়', textVal(bnDigits(fmtTime(r.verified_at)))) : null);

      var card = h('div', { class:'modal-card registration-modal', role:'dialog', 'aria-modal':'true' },
        h('button', { type:'button', class:'modal-close', 'aria-label':'বন্ধ করুন', text:'✕', onclick: function () { modal.close(); } }),
        h('h3', { text: r.hadiya_id || 'হাদিয়ার ডিটেলস' }),
        h('div', { class:'registration-modal-body' }, details),
        h('div', { class:'modal-actions' },
          h('button', { type:'button', class:'btn small', text:'সম্পাদনা', onclick: function () { modal.close(); openHadiyaForm(r); } }),
          h('button', { type:'button', class:'btn small ghost', text:'বন্ধ করুন', onclick: function () { modal.close(); } })));
      var modal = openCenteredModal(card, { backdropClass:'registration-backdrop', lockScroll:true });
    }

    /* নতুন হাদিয়া যোগ — এডমিনের নিজ হাতে যোগ করা (ফোনে/অফলাইনে জমা নেওয়া হাদিয়া)।
       Admission ID থেকে সার্ভারেই শিক্ষার্থী ও ব্যাচ নির্ধারণ করে IIM-HAD-####### তৈরি হয় */
    function openNewHadiyaForm() {
      if (!isAdmin()) return;
      var feedback = formFeedback();

      var admissionIn = h('input', {
        class:'text-input', type:'text', maxlength:'40', autocomplete:'off',
        placeholder:'যেমন: IIM-ADM-0000001'
      });
      var monthSel = h('select', { class:'sel', 'aria-label':'মাস' });
      monthSel.appendChild(h('option', { value:'', text:'— মাস নির্বাচন করুন —' }));
      HADIYA_MONTHS.forEach(function (m) {
        monthSel.appendChild(h('option', { value:m, text:m, selected: m === (T.month || '') }));
      });
      monthSel.appendChild(h('option', { value:HADIYA_OTHER_MONTH, text:HADIYA_OTHER_MONTH, selected: hadiyaOtherMonth(T.month) }));

      /* মাস 'অন্য' হলে Admission ID-এর পুরো ফিল্ডটাই (label + input) লুকিয়ে যায় —
         ব্যাচ/শিক্ষার্থী ছাড়া এন্ট্রি; অন্য মাসে ফিল্ডটি দেখায় ও আবশ্যক থাকে */
      var admReqMark = h('span', { class:'req-mark', text:'*', 'aria-hidden':'true' });
      var admLabelEl = h('label', { class:'field-label' }, 'Admission ID', ' ', admReqMark);
      var admField = formField(admLabelEl, admissionIn);
      function paintAdmissionRequired() {
        var other = hadiyaOtherMonth(monthSel.value);
        admReqMark.hidden = other;
        admField.hidden = other;
        admissionIn.placeholder = 'যেমন: IIM-ADM-0000001';
        if (other) admissionIn.value = '';
      }
      monthSel.addEventListener('change', paintAdmissionRequired);
      paintAdmissionRequired();

      var paySel = h('select', { class:'sel', 'aria-label':'পেমেন্ট মাধ্যম' });
      paySel.appendChild(h('option', { value:'', text:'— পেমেন্ট মাধ্যম নির্বাচন করুন —' }));
      ['বিকাশ', 'নগদ', 'অন্য'].forEach(function (m) {
        paySel.appendChild(h('option', { value:m, text:m }));
      });
      var payNameIn = h('input', { class:'text-input', type:'text', maxlength:'100', placeholder:'যেমন: বিকাশ নম্বর/ব্রাঞ্চ/অন্যান্য' });
      var payNameField = formField('পেমেন্ট মাধ্যমের নাম', payNameIn);
      payNameField.hidden = true;
      paySel.addEventListener('change', function () {
        payNameField.hidden = paySel.value !== 'অন্য';
        if (paySel.value !== 'অন্য') payNameIn.value = '';
      });

      var accountIn = h('input', { class:'text-input', type:'tel', inputmode:'tel', maxlength:'20', placeholder:'01XXXXXXXXX' });
      var trxIn = h('input', { class:'text-input', type:'text', maxlength:'100', placeholder:'যদি থাকে, লিখুন' });
      var amountIn = h('input', { class:'text-input', type:'text', inputmode:'numeric', maxlength:'10', placeholder:'উদাহরণ: 500' });
      amountIn.addEventListener('input', function () {
        amountIn.value = enDigits(amountIn.value).replace(/[^0-9]/g, '');
      });
      var opinionIn = h('textarea', {
        class:'text-input', rows:'3', maxlength:'2000', placeholder:'আপনার মতামত লিখুন',
        style:'padding:12px 16px;min-height:88px;height:auto'
      });
      var statusSel = h('select', { class:'sel', 'aria-label':'স্ট্যাটাস' });
      ['pending', 'verified', 'rejected'].forEach(function (st) {
        statusSel.appendChild(h('option', { value:st, text:statusLabel(st), selected: st === 'pending' }));
      });

      var SAVE_LABEL = 'হাদিয়া যোগ করুন';
      var saveBtn = h('button', { type:'submit', class:'btn small', text: SAVE_LABEL });
      var saveState = buttonState(saveBtn);
      var closeBtn = h('button', { type:'button', class:'btn small ghost', text:'বন্ধ করুন' });

      var form = h('form', { class:'registration-modal-form', autocomplete:'off', novalidate:'' },
        h('div', { class:'registration-modal-body' },
          feedback.el,
          /* আগে মাস, তারপর Admission ID — মাস 'অন্য' হলে Admission ID ফিল্ডই থাকে না */
          formField('মাস', monthSel, { select:true }),
          admField,
          formField('পেমেন্ট মাধ্যম', paySel, { select:true }),
          payNameField,
          formField('যে নাম্বার থেকে টাকা পাঠানো হয়েছে', accountIn),
          formField('Trx ID', trxIn, { optional:true }),
          formField('হাদিয়ার পরিমাণ', amountIn),
          formField('আপনার মতামত', opinionIn),
          formField('স্ট্যাটাস', statusSel, { select:true })),
        h('div', { class:'modal-actions' }, closeBtn, saveBtn));

      form.addEventListener('submit', async function (e) {
        e.preventDefault();
        feedback.clear();
        var admCode = cleanText(admissionIn.value).toUpperCase();
        var month = monthSel.value;
        var pay = paySel.value;
        var payName = cleanText(payNameIn.value);
        var account = enDigits(accountIn.value).replace(/[^0-9+]/g, '');
        var trx = cleanText(trxIn.value);
        var amount = Number(enDigits(amountIn.value).replace(/[^0-9]/g, ''));
        var opinion = cleanText(opinionIn.value);
        /* মাস 'অন্য' হলে Admission ID লাগে না; অন্য মাস হলে আবশ্যক */
        if (!hadiyaOtherMonth(month) && !admCode) return feedback.show('Admission ID লিখুন', admissionIn);
        if (!month) return feedback.show('মাস নির্বাচন করুন', monthSel);
        if (!pay) return feedback.show('পেমেন্ট মাধ্যম নির্বাচন করুন', paySel);
        if (pay === 'অন্য' && !payName) return feedback.show('পেমেন্ট মাধ্যমের নাম লিখুন', payNameIn);
        if (!account) return feedback.show('যে নাম্বার থেকে টাকা পাঠিয়েছেন তা লিখুন', accountIn);
        if (!/^(?:\+?880|0)1[3-9][0-9]{8}$/.test(account)) {
          return feedback.show('সঠিক বিকাশ/অ্যাকাউন্ট নাম্বার দিন (যেমনঃ 01XXXXXXXXX)।', accountIn);
        }
        if (trx.length > 100) return feedback.show('Trx ID ১০০ অক্ষরের বেশি হতে পারবে না', trxIn);
        if (!amount || amount <= 0) return feedback.show('হাদিয়ার পরিমাণ দিন', amountIn);
        if (opinion.length > 2000) return feedback.show('মতামত ২০০০ অক্ষরের বেশি হতে পারবে না', opinionIn);

        saveState.busy('সংরক্ষণ হচ্ছে…');
        try {
          var res = await sb.rpc('admin_register_hadiya', {
            p_admission_id: admCode,
            p_month: month,
            p_payment_method: pay,
            p_payment_method_name: payName,
            p_account_number: account,
            p_trx_id: trx,
            p_amount: amount,
            p_opinion: opinion,
            p_status: statusSel.value
          });
          if (res.error) throw res.error;
          var d = res.data || {};
          modal.close();
          toast('হাদিয়া যোগ হয়েছে ✓ আইডি: ' + (d.hadiyaId || '—'));
          invalidateData();
        } catch (err) {
          feedback.show(errText(err, 'হাদিয়া যোগ করা যায়নি'));
          saveState.idle(SAVE_LABEL);
        }
      });

      var card = h('div', { class:'modal-card registration-modal', role:'dialog', 'aria-modal':'true' },
        h('button', { type:'button', class:'modal-close', 'aria-label':'বন্ধ করুন', text:'✕', onclick: function () { modal.close(); } }),
        h('h3', { text:'নতুন হাদিয়া' }),
        form);
      var modal = openCenteredModal(card, { backdropClass:'registration-backdrop', lockScroll:true });
      var first = modal.host.querySelector('input, select, textarea');
      if (first) { try { first.focus(); } catch (e) {} }
      closeBtn.onclick = modal.close;
    }

    /* হাদিয়া সম্পাদনা মডাল — শেয়ার্ড registration-modal ফর্ম */
    function openHadiyaForm(r) {
      if (!isAdmin()) return;
      var feedback = formFeedback();

      var monthSel = h('select', { class:'sel', 'aria-label':'মাস' });
      monthSel.appendChild(h('option', { value:'', text:'— মাস নির্বাচন করুন —' }));
      HADIYA_MONTHS.forEach(function (m) {
        monthSel.appendChild(h('option', { value:m, text:m }));
      });
      monthSel.appendChild(h('option', { value:HADIYA_OTHER_MONTH, text:HADIYA_OTHER_MONTH }));
      if (r.month && !hadiyaMonthValid(r.month)) {
        monthSel.appendChild(h('option', { value:r.month, text:r.month }));
      }
      monthSel.value = r.month || '';

      var paySel = h('select', { class:'sel', 'aria-label':'পেমেন্ট মাধ্যম' });
      paySel.appendChild(h('option', { value:'', text:'— পেমেন্ট মাধ্যম নির্বাচন করুন —' }));
      ['বিকাশ', 'নগদ', 'অন্য'].forEach(function (m) {
        paySel.appendChild(h('option', { value:m, text:m }));
      });
      var payNameIn = h('input', { class:'text-input', type:'text', maxlength:'100', placeholder:'যেমন: বিকাশ নম্বর/ব্রাঞ্চ/অন্যান্য' });
      var payNameField = formField('পেমেন্ট মাধ্যমের নাম', payNameIn);
      paySel.addEventListener('change', function () {
        payNameField.hidden = paySel.value !== 'অন্য';
        if (paySel.value !== 'অন্য') payNameIn.value = '';
      });

      var accountIn = h('input', { class:'text-input', type:'tel', inputmode:'tel', maxlength:'20', placeholder:'01XXXXXXXXX' });
      var trxIn = h('input', { class:'text-input', type:'text', maxlength:'100', placeholder:'যদি থাকে, লিখুন' });
      var amountIn = h('input', { class:'text-input', type:'text', inputmode:'numeric', maxlength:'10', placeholder:'উদাহরণ: 500' });
      amountIn.addEventListener('input', function () {
        amountIn.value = enDigits(amountIn.value).replace(/[^0-9]/g, '');
      });
      var opinionIn = h('textarea', {
        class:'text-input', rows:'3', maxlength:'2000', placeholder:'আপনার মতামত লিখুন',
        style:'padding:12px 16px;min-height:88px;height:auto'
      });
      var statusSel = h('select', { class:'sel', 'aria-label':'স্ট্যাটাস' });
      ['pending', 'verified', 'rejected'].forEach(function (s) {
        statusSel.appendChild(h('option', { value:s, text:statusLabel(s) }));
      });

      paySel.value = r.payment_method || '';
      payNameIn.value = r.payment_method_name || '';
      payNameField.hidden = paySel.value !== 'অন্য';
      accountIn.value = r.account_number || '';
      trxIn.value = r.trx_id || '';
      amountIn.value = r.amount == null ? '' : String(Math.round(Number(r.amount) || 0));
      opinionIn.value = r.opinion || '';
      statusSel.value = r.status || 'pending';

      var SAVE_LABEL = 'সংরক্ষণ করুন';
      var saveBtn = h('button', { type:'submit', class:'btn small', text: SAVE_LABEL });
      var saveState = buttonState(saveBtn);
      var closeBtn = h('button', { type:'button', class:'btn small ghost', text:'বন্ধ করুন' });

      var form = h('form', { class:'registration-modal-form', autocomplete:'off', novalidate:'' },
        h('div', { class:'registration-modal-body' },
          feedback.el,
          h('p', { class:'sheet-sub', text:(studentOf(r) && studentOf(r).full_name ? studentOf(r).full_name + ' — ' : '') + r.hadiya_id }),
          formField('মাস', monthSel, { select:true }),
          formField('পেমেন্ট মাধ্যম', paySel, { select:true }),
          payNameField,
          formField('যে নাম্বার থেকে টাকা পাঠানো হয়েছে', accountIn),
          formField('Trx ID', trxIn, { optional:true }),
          formField('হাদিয়ার পরিমাণ', amountIn),
          formField('আপনার মতামত', opinionIn),
          formField('স্ট্যাটাস', statusSel, { select:true })),
        h('div', { class:'modal-actions' }, closeBtn, saveBtn));

      form.addEventListener('submit', async function (e) {
        e.preventDefault();
        feedback.clear();
        var month = monthSel.value;
        var pay = paySel.value;
        var payName = cleanText(payNameIn.value);
        var account = enDigits(accountIn.value).replace(/[^0-9+]/g, '');
        var trx = cleanText(trxIn.value);
        var amount = Number(enDigits(amountIn.value).replace(/[^0-9]/g, ''));
        var opinion = cleanText(opinionIn.value);
        var newStatus = statusSel.value;
        if (!month) return feedback.show('মাস নির্বাচন করুন', monthSel);
        if (!pay) return feedback.show('পেমেন্ট মাধ্যম নির্বাচন করুন', paySel);
        if (pay === 'অন্য' && !payName) return feedback.show('পেমেন্ট মাধ্যমের নাম লিখুন', payNameIn);
        if (!account) return feedback.show('যে নাম্বার থেকে টাকা পাঠিয়েছেন তা লিখুন', accountIn);
        if (!/^(?:\+?880|0)1[3-9][0-9]{8}$/.test(account)) {
          return feedback.show('সঠিক বিকাশ/অ্যাকাউন্ট নাম্বার দিন (যেমনঃ 01XXXXXXXXX)।', accountIn);
        }
        if (trx.length > 100) return feedback.show('Trx ID ১০০ অক্ষরের বেশি হতে পারবে না', trxIn);
        if (!amount || amount <= 0) return feedback.show('হাদিয়ার পরিমাণ দিন', amountIn);
        if (opinion.length > 2000) return feedback.show('মতামত ২০০০ অক্ষরের বেশি হতে পারবে না', opinionIn);

        saveState.busy('সংরক্ষণ হচ্ছে…');
        try {
          var res = await sb.rpc('admin_update_hadiya', {
            p_id: r.id,
            p_month: month,
            p_payment_method: pay,
            p_payment_method_name: payName,
            p_account_number: account,
            p_trx_id: trx,
            p_amount: amount,
            p_opinion: opinion
          });
          if (res.error) throw res.error;
          if (newStatus !== (r.status || 'pending')) {
            var sr = await sb.rpc('admin_set_hadiya_status', { p_id: r.id, p_status: newStatus });
            if (sr.error) throw sr.error;
          }
          modal.close();
          toast('সংরক্ষণ হয়েছে ✓');
          invalidateData();
        } catch (err) {
          feedback.show(errText(err, 'হাদিয়া রেকর্ড সংরক্ষণ করা যায়নি'));
          saveState.idle(SAVE_LABEL);
        }
      });

      var card = h('div', { class:'modal-card registration-modal', role:'dialog', 'aria-modal':'true' },
        h('button', { type:'button', class:'modal-close', 'aria-label':'বন্ধ করুন', text:'✕', onclick: function () { modal.close(); } }),
        h('h3', { text:'হাদিয়া সম্পাদনা' }),
        form);
      var modal = openCenteredModal(card, { backdropClass:'registration-backdrop', lockScroll:true });
      var first = modal.host.querySelector('select, input, textarea');
      if (first) { try { first.focus(); } catch (e) {} }
      closeBtn.onclick = modal.close;
    }

    /* ---------- উস্তাজার উত্তোলন অনুরোধ (হাদিয়া থেকে পাওনা অংশ) ----------
       ডিফল্ট ফিল্টার 'pending' — প্রথমে শুধু অপেক্ষমাণ অনুরোধ ডাটাবেজ থেকে
       আনা হয়; অন্য ফিল্টার নির্বাচন করলে সেই স্ট্যাটাসের ডাটা আলাদা করে আনা হয় */
    var ustReqCache = {};
    var ustReqCounts = {};
    var ustReqLoading = {};
    var ustReqError = {};
    var ustReqSeq = {};
    function reqQueryText() { return enDigits(String(T.reqQ || '')).trim().toLowerCase(); }
    function reqKey(status) {
      return status + '|' + (T.reqMonth || '') + '|' + reqQueryText();
    }
    function payoutText(op, num, details) {
      var labels = { bkash:'বিকাশ', nagad:'নগদ', rocket:'রকেট', upay:'উপায়', bank:'ব্যাংক' };
      if (!op && !num) return '—';
      return (labels[op] || op || '') + (num ? ' · ' + num : '') + (details ? ' · ' + details : '');
    }
    function ensureRequestsLoaded(status, force) {
      status = VALID_REQ_FILTERS.indexOf(status) !== -1 ? status : 'pending';
      var month = T.reqMonth || '';
      var q = cleanText(T.reqQ || '');
      var key = reqKey(status);
      if (ustReqLoading[key]) return;
      if (!force && ustReqCache[key]) return;
      var viewToken = token;
      var seq = (ustReqSeq[key] || 0) + 1;
      ustReqSeq[key] = seq;
      ustReqLoading[key] = true;
      ustReqError[key] = null;
      renderUstRequests();
      (async function () {
        try {
          var res = await sb.rpc('admin_ustaza_withdrawal_requests', {
            p_status: status,
            p_month: month,
            p_search: q
          });
          if (res.error) throw res.error;
          if (seq !== ustReqSeq[key] || viewToken !== S.rid) return;
          ustReqCache[key] = (res.data && Array.isArray(res.data.requests)) ? res.data.requests : [];
          if (res.data && res.data.counts && typeof res.data.counts === 'object') {
            ustReqCounts[key] = res.data.counts;
          }
          delete ustReqLoading[key];
          renderUstRequests();
        } catch (e) {
          if (seq !== ustReqSeq[key] || viewToken !== S.rid) return;
          delete ustReqLoading[key];
          ustReqError[key] = e;
          renderUstRequests();
        }
      })();
    }
    function invalidateRequests() {
      ustReqCache = {};
      ustReqCounts = {};
      ustReqLoading = {};
      ustReqError = {};
      ustReqSeq = {};
      renderUstRequests();
      ensureRequestsLoaded(T.reqFilter);
    }
    function renderUstRequests() {
      ustReqBox.textContent = '';
      var reqFilter = VALID_REQ_FILTERS.indexOf(T.reqFilter) !== -1 ? T.reqFilter : 'pending';
      var curKey = reqKey(reqFilter);
      var counts = ustReqCounts[curKey] || null;
      var statusCls = { pending:'had-badge', processing:'had-badge', approved:'had-badge ok', rejected:'had-badge bad', cancelled:'had-badge bad' };
      var statusTxt = { pending:'অপেক্ষমাণ', processing:'গৃহীত — টাকা পাঠানো বাকি', approved:'সম্পন্ন', rejected:'প্রত্যাখ্যাত', cancelled:'বাতিল — ব্যালেন্স ফেরত' };
      var totalCountText = (counts && counts.all != null)
        ? bnDigits(String(counts.all))
        : (ustReqCache[reqKey('all')] ? bnDigits(String(ustReqCache[reqKey('all')].length)) : '…');
      var pending = counts && counts.pending != null ? Number(counts.pending) : null;
      var processing = counts && counts.processing != null ? Number(counts.processing) : null;
      var box = h('div', { class:'had-ustreq' },
        h('div', { class:'had-ustreq-head' },
          h('h2', {}, 'উস্তাজার উত্তোলন অনুরোধ ', h('span', { class:'count', text: totalCountText })),
          h('p', { class:'hint', style:'margin:0', text: pending || processing
            ? ('নতুন অনুরোধ ' + bnDigits(String(pending || 0)) + 'টি · গৃহীত, টাকা পাঠানো বাকি ' + bnDigits(String(processing || 0)) + 'টি।')
            : 'উস্তাজারা ব্যাচের ভর্তি ও মাসিক হাদিয়া থেকে পাওয়া নিজের অংশ তোলার অনুরোধ করলে এখানে দেখা যাবে।' })));

      /* স্ট্যাটাস ফিল্টার — অপেক্ষমাণ, গ্রহণ করা, সম্পন্ন, বাতিল ও প্রত্যাখ্যাত */
      var filterDefs = [
        { key:'pending', label:'অপেক্ষমাণ' },
        { key:'processing', label:'গ্রহণ করা' },
        { key:'all', label:'সব' },
        { key:'approved', label:'সম্পন্ন' },
        { key:'rejected', label:'প্রত্যাখ্যাত' },
        { key:'cancelled', label:'বাতিল' }
      ];
      function filterCountText(key) {
        if (counts && counts[key] != null) return bnDigits(String(counts[key]));
        if (ustReqCache[reqKey(key)]) return bnDigits(String(ustReqCache[reqKey(key)].length));
        return '…';
      }
      var filterBar = h('div', { class:'had-req-filters', role:'group', 'aria-label':'অনুরোধের স্ট্যাটাস ফিল্টার' });
      filterDefs.forEach(function (f) {
        var on = reqFilter === f.key;
        filterBar.appendChild(h('button', {
          type:'button',
          class:'had-filter' + (on ? ' on' : ''),
          'aria-pressed': on ? 'true' : 'false',
          onclick: function () {
            T.reqFilter = f.key;
            renderUstRequests();
            ensureRequestsLoaded(f.key);
          }
        }, f.label + ' (' + filterCountText(f.key) + ')'));
      });
      box.appendChild(filterBar);

      var reqErr = ustReqError[curKey];
      var loading = !!ustReqLoading[curKey];
      var shown = ustReqCache[curKey];
      if (reqErr) {
        box.appendChild(errorBox(reqErr, function () { ensureRequestsLoaded(reqFilter, true); }));
      } else if (loading || !shown) {
        box.appendChild(loader('উত্তোলন অনুরোধ লোড হচ্ছে…'));
      } else if (!shown.length) {
        box.appendChild(h('p', {
          class:'hint', style:'margin:8px 0 0',
          text: (reqFilter === 'all' && !(counts && Number(counts.all)))
            ? 'এখনো কোনো উত্তোলন অনুরোধ নেই।'
            : 'এই ফিল্টারে কোনো উত্তোলন অনুরোধ নেই।'
        }));
      } else {
        var list = h('div', { class:'had-ustreq-list' });
        shown.forEach(function (q) {
          var meta = h('div', { class:'ab-meta' },
            /* অনুরোধের সাথেই ওই উস্তাজার বর্তমান হিসাবের ব্যালেন্স */
            h('span', { class:'had-ustreq-balance', text:'বর্তমান ব্যালেন্স: ' + fmtAmount(q.balance) + ' টাকা' }),
            h('span', { text:'টাকা পাঠানোর তথ্য: ' + payoutText(q.payout_operator, q.payout_number, q.payout_details) }),
            q.note ? h('span', { text:'নোট: ' + q.note }) : null,
            q.sender_number ? h('span', { text:'প্রেরকের অ্যাকাউন্ট নম্বর: ' + q.sender_number }) : null,
            q.transaction_id ? h('span', { text:'Trx ID: ' + q.transaction_id }) : null,
            h('span', { text:'সময়: ' + bnDigits(fmtTime(q.created_at)) }),
            q.admin_note ? h('span', { text:'Admin নোট: ' + q.admin_note }) : null,
            h('span', { class:statusCls[q.status] || 'had-badge', text: statusTxt[q.status] || q.status || '—' }));
          var side = h('div', { class:'had-ustreq-actions' });
          if (q.status === 'pending') {
            side.appendChild(h('button', {
              type:'button', class:'btn small',
              onclick: function () { processUstRequest(q, 'accept'); }
            }, 'অনুরোধ গ্রহণ'));
            side.appendChild(h('button', {
              type:'button', class:'btn small ghost',
              onclick: function () { processUstRequest(q, 'reject'); }
            }, 'প্রত্যাখ্যান'));
          } else if (q.status === 'processing') {
            side.appendChild(h('button', {
              type:'button', class:'btn small',
              onclick: function () { processUstRequest(q, 'complete'); }
            }, 'টাকা পাঠিয়ে সম্পন্ন'));
            side.appendChild(h('button', {
              type:'button', class:'btn small ghost',
              onclick: function () { processUstRequest(q, 'reject'); }
            }, 'প্রত্যাখ্যান'));
          } else if (q.status === 'approved') {
            side.appendChild(h('button', {
              type:'button', class:'btn small ghost',
              onclick: function () { processUstRequest(q, 'edit_payout'); }
            }, 'পেমেন্ট তথ্য সম্পাদনা'));
            side.appendChild(h('button', {
              type:'button', class:'btn small ghost',
              onclick: function () { processUstRequest(q, 'cancel'); }
            }, 'সম্পন্ন বাতিল'));
          }
          list.appendChild(h('div', { class:'had-ustreq-row' },
            h('div', { class:'had-ustreq-info' },
              h('b', { text:(q.name || 'উস্তাজা') + ' — ' + fmtAmount(q.amount) + ' টাকা' }),
              meta),
            side));
        });
        box.appendChild(list);
      }
      ustReqBox.appendChild(box);
    }
    function processUstRequest(q, action) {
      if (!isAdmin()) return;
      var name = q.name || 'উস্তাজা';
      var isPayoutForm = action === 'complete' || action === 'edit_payout';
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
        if (action === 'edit_payout') {
          senderIn.value = q.sender_number || '';
          trxIn.value = q.transaction_id || '';
        }
        var editing = action === 'edit_payout';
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
            var res = await sb.rpc('admin_process_ustaza_withdrawal_request', {
              p_id:q.id, p_action:action, p_admin_note:'',
              p_sender_number:senderNumber, p_transaction_id:transactionId
            });
            if (res.error) throw res.error;
            modal.close();
            toast(editing ? 'পেমেন্ট তথ্য পরিবর্তন হয়েছে ✓' : 'উত্তোলন অনুরোধ সম্পন্ন হয়েছে ✓');
            invalidateRequests();
          } catch (e) {
            toastError(e);
            submitState.idle();
          }
        });
        var card = h('div', { class:'modal-card registration-modal', role:'dialog', 'aria-modal':'true' },
          h('button', { type:'button', class:'modal-close', 'aria-label':'বন্ধ করুন', text:'✕', onclick:function () { modal.close(); } }),
          h('h3', { text:editing ? 'পেমেন্ট তথ্য সম্পাদনা' : 'উস্তাজার উত্তোলন সম্পন্ন করুন' }),
          form);
        var modal = openCenteredModal(card, { backdropClass:'registration-backdrop', lockScroll:true });
        closeBtn.onclick = modal.close;
        try { senderIn.focus(); } catch (e) {}
        return;
      }
      var labels = { accept:'গ্রহণ', reject:'প্রত্যাখ্যান', cancel:'সম্পন্ন বাতিল' };
      var label = labels[action] || 'প্রসেস';
      var msg = action === 'accept'
        ? '"' + name + '"-এর ' + fmtAmount(q.amount) + ' টাকার উত্তোলন অনুরোধ গ্রহণ করবেন?'
        : action === 'cancel'
          ? '"' + name + '"-এর সম্পন্ন উত্তোলন বাতিল করবেন? শুধু টাকা না-পাঠানো বা ফেরত এলে বাতিল করুন; এতে ব্যালেন্স ফেরত যাবে এবং খরচ reverse হবে।'
          : '"' + name + '"-এর ' + fmtAmount(q.amount) + ' টাকার উত্তোলন অনুরোধ প্রত্যাখ্যান করবেন?';
      confirmBox(msg, 'হ্যাঁ, ' + label, async function () {
        try {
          var res = await sb.rpc('admin_process_ustaza_withdrawal_request', {
            p_id: q.id, p_action: action, p_admin_note: '',
            p_sender_number:'', p_transaction_id:''
          });
          if (res.error) throw res.error;
          toast(action === 'accept' ? 'উত্তোলন অনুরোধ গ্রহণ করা হয়েছে ✓'
            : action === 'cancel' ? 'উত্তোলন বাতিল; ব্যালেন্স ফেরত গেছে ✓'
              : 'উত্তোলন অনুরোধ প্রত্যাখ্যান করা হয়েছে');
          invalidateRequests();
        } catch (e) { toastError(e); }
      });
    }

    paintTab();
    renderStats();
    loadList();
  }

window.AttendanceFeatureViews.hadiya = viewHadiya;
