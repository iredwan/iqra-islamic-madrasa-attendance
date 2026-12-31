window.AttendanceFeatureViews = window.AttendanceFeatureViews || {};
  /* ============================================================
     VIEW — মার্কেটিং মেম্বার (মেম্বার, উত্তোলনের অনুরোধ ও ব্যাচভিত্তিক আয়)
     তিনটি ট্যাব:
       • মেম্বার     — স্ট্যাটাস, মার্কেটিং লিডার ও মার্কেটিং ভূমিকা দিয়ে
                       ফিল্টার + সার্চ।
       • উত্তোলন    — স্ট্যাটাস (ডিফল্ট Pending) ও নাম/ইমেইল/ফোন/রেফারেল
                       কোড দিয়ে সার্চ।
       • ব্যাচ আয়   — ব্যাচ অনুযায়ী কোন মেম্বার কত টাকা কমিশন পেয়েছে
                       (admin_marketing_batch_earnings_page)।
     সব ডাটা সার্ভার-সাইড ফিল্টার ও পেজিনেশনে আসে (admin_marketing_members_page,
     admin_marketing_withdrawals_page ও admin_marketing_batch_earnings_page
     RPC) — একবারে পুরো ডাটা নয়।
     ============================================================ */
  var MM_PAGE_SIZE = 25;
  var MM_CACHE_TTL = 5 * 60 * 1000;
  var MM_CACHE_USER = null;
  var mmListCache = {};
  function ensureMmCacheOwner() {
    var owner = S.user ? String(S.user.id) : '';
    if (MM_CACHE_USER === owner) return;
    MM_CACHE_USER = owner;
    mmListCache = {};
  }
  function clearMmCache() { mmListCache = {}; }

  /* পেজিনেশন নম্বর (মাঝখানে … সহ) */
  function mmPageNumbers(page, pages) {
    if (pages <= 7) {
      var all = [];
      for (var i = 1; i <= pages; i++) all.push(i);
      return all;
    }
    var out = [1];
    if (page > 4) out.push('…');
    var start = Math.max(2, page - 1);
    var end = Math.min(pages - 1, page + 1);
    for (var p = start; p <= end; p++) out.push(p);
    if (page < pages - 3) out.push('…');
    out.push(pages);
    return out;
  }

  function paintMmPager(el, page, pages, total, goPage) {
    el.textContent = '';
    if (!pages || pages <= 1) { el.hidden = true; return; }
    el.hidden = false;
    el.appendChild(h('button', {
      type:'button', class:'btn small', text:'আগের', disabled: page <= 1,
      onclick: function () { if (page > 1) goPage(page - 1); }
    }));
    mmPageNumbers(page, pages).forEach(function (n) {
      if (n === '…') { el.appendChild(h('span', { class:'mm-pager-dots', text:'…' })); return; }
      var props = {
        type:'button', class:'btn small mm-pager-num' + (n === page ? ' active' : ''),
        text: bnDigits(String(n)), onclick: function () { if (n !== page) goPage(n); }
      };
      if (n === page) props['aria-current'] = 'page';
      el.appendChild(h('button', props));
    });
    el.appendChild(h('button', {
      type:'button', class:'btn small', text:'পরের', disabled: page >= pages,
      onclick: function () { if (page < pages) goPage(page + 1); }
    }));
    el.appendChild(h('span', {
      class:'mm-pager-info',
      text:'মোট ' + bnDigits(String(total)) + ' টি — পৃষ্ঠা ' + bnDigits(String(page)) + ' / ' + bnDigits(String(pages))
    }));
  }

  function viewMarketingMembers(main, token) {
    if (!isAdmin()) { go('dashboard'); return; }
    ensureMmCacheOwner();
    var T = S.mm || (S.mm = {});
    /* পুরনো স্টেট ({q}) থেকে মাইগ্রেশন */
    if (T.q && T.mq == null) { T.mq = T.q; delete T.q; }
    if (T.tab !== 'members' && T.tab !== 'earnings') T.tab = 'members';
    if (T.mq == null) T.mq = '';
    if (T.mStatus == null) T.mStatus = '';
    if (T.mLeader == null) T.mLeader = '';
    if (T.mRole == null) T.mRole = '';
    if (!(T.mPage >= 1)) T.mPage = 1;
    if (T.wq == null) T.wq = '';
    if (T.wStatus == null) T.wStatus = 'pending';
    if (!(T.wPage >= 1)) T.wPage = 1;
    if (T.eq == null) T.eq = '';
    if (!(T.ePage >= 1)) T.ePage = 1;
    /* ব্যাচ আয় ট্যাবের ডিফল্ট: ভর্তি চালু (admission_open) সর্বশেষ ব্যাচ;
       একটি না থাকলে সর্বশেষ ব্যাচ; কোনো ব্যাচ না থাকলে খালি (সব ব্যাচ) */
    if (T.eBatchInit !== true) {
      T.eBatchInit = true;
      var openBatchId = '';
      for (var ebi = S.batches.length - 1; ebi >= 0; ebi--) {
        if (S.batches[ebi].admission_open) { openBatchId = S.batches[ebi].id; break; }
      }
      if (!openBatchId && S.batches.length) openBatchId = S.batches[S.batches.length - 1].id;
      if (T.eBatch == null || T.eBatch === '') T.eBatch = openBatchId;
    }
    if (T.eBatch && !(S.batches || []).some(function (b) { return b.id === T.eBatch; })) T.eBatch = '';

    /* নোটিফিকেশন থেকে সদস্য তথ্যের সার্চ; উত্তোলনের অনুরোধ এখন হিসাব ও খরচ পেজে */
    var rp = takeRouteParams('marketing-members');
    if (rp.section === 'requests') {
      T.tab = 'members';
      go('expenses', true, 'tab=withdrawals');
      return;
    }
    if (rp.q) {
      T.mq = rp.q;
      T.mPage = 1;
      if (rp.section !== 'requests') T.tab = 'members';
    }
    /* section=earnings → ব্যাচ আয় ট্যাব (ঐচ্ছিক batch / search / q) */
    if (rp.section === 'earnings') {
      T.tab = 'earnings';
      T.ePage = 1;
      if (rp.batch) T.eBatch = rp.batch;
      if (rp.search || rp.q) T.eq = rp.search || rp.q;
    }
    if (rp.section === 'earnings' && !T.eBatch) {
      var routeOpen = '';
      for (var rbi = S.batches.length - 1; rbi >= 0; rbi--) {
        if (S.batches[rbi].admission_open) { routeOpen = S.batches[rbi].id; break; }
      }
      if (!routeOpen && S.batches.length) routeOpen = S.batches[S.batches.length - 1].id;
      T.eBatch = routeOpen;
    }

    main.appendChild(band('মার্কেটিং মেম্বার',
      h('p', { style:'margin:0;color:var(--band-soft)', text:'মার্কেটিং মেম্বার ও তাদের উত্তোলনের অনুরোধ — ট্যাব বদলে দেখুন, ফিল্টার ও সার্চ করুন, তথ্য দেখুন/সম্পাদনা করুন বা অনুরোধ অনুমোদন/প্রত্যাখ্যান করুন।' })));

    var content = h('div', { class:'content list-page' });
    main.appendChild(content);

    var formLink;
    try { formLink = new URL('marketing-register/', document.baseURI).href; } catch (e) { formLink = '../marketing-register/'; }

    var leaders = [];
    var leadersLoaded = false;
    var leadersPromise = null;
    var syncPromise = null;

    /* ---------- ট্যাব বার ---------- */
    var tabMembersBtn = h('button', {
      type:'button', class:'mm-tab', role:'tab', 'aria-selected':'true',
      onclick: function () { setTab('members'); }
    }, 'মেম্বার');
    var tabEarningsBtn = h('button', {
      type:'button', class:'mm-tab', role:'tab', 'aria-selected':'false',
      onclick: function () { setTab('earnings'); }
    }, 'ব্যাচ আয়');
    var tabsBar = h('div', { class:'mm-tabs', role:'tablist', 'aria-label':'মার্কেটিং মেম্বার ভিউ' },
      tabMembersBtn, tabEarningsBtn);

    /* ---------- মেম্বার ট্যাব ---------- */
    var mCountEl = h('span', { class:'count', text:'…' });
    var mListBox = h('div');
    var mPagerEl = h('div', { class:'mm-pager', hidden:'' });

    function makeSelect(labelText, options, value, onChange) {
      var sel = h('select', { class:'sel', 'aria-label': labelText });
      function fill(opts, val) {
        sel.textContent = '';
        opts.forEach(function (o) {
          sel.appendChild(h('option', { value:o[0], text:o[1], selected: o[0] === val }));
        });
      }
      fill(options, value);
      sel.addEventListener('change', function () { onChange(sel.value); });
      var wrap = h('label', { class:'mm-filter' },
        h('span', { class:'mm-filter-label', text: labelText }),
        h('div', { class:'select-wrap' }, sel));
      return { wrap: wrap, el: sel, fill: fill };
    }

    var mSearchTimer = null;
    var mSearch = searchInput({
      placeholder:'নাম, ইমেইল, ফোন, উপজেলা বা জেলা দিয়ে খুঁজুন',
      value: T.mq,
      ariaLabel:'মার্কেটিং মেম্বার খুঁজুন',
      onInput: function (v) {
        T.mq = v;
        T.mPage = 1;
        if (mSearchTimer) clearTimeout(mSearchTimer);
        mSearchTimer = setTimeout(function () { mSearchTimer = null; loadMembersPage(); }, 350);
      }
    });

    var mStatusCtrl = makeSelect('স্ট্যাটাস', [
      ['', 'সব স্ট্যাটাস'],
      ['pending', 'অপেক্ষমাণ'],
      ['approved', 'অনুমোদিত']
    ], T.mStatus, function (v) { T.mStatus = v; T.mPage = 1; loadMembersPage(); });

    function leaderFilterOptions() {
      var opts = [{ value:'', label:'সব লিডার' }];
      leaders.forEach(function (l) {
        opts.push({
          value: l.user_id,
          label: (l.name || 'লিডার') + (l.referral_code ? ' (' + l.referral_code + ')' : '')
        });
      });
      opts.push({ value:'none', label:'লিডার নেই' });
      return opts;
    }
    var mLeaderCtrl = searchSelect({
      options: leaderFilterOptions(),
      value: T.mLeader,
      label: 'মার্কেটিং লিডার',
      placeholder: 'লিডার খুঁজে নির্বাচন করুন',
      emptyText: 'কোনো লিডার পাওয়া যায়নি',
      onChange: function (v) { T.mLeader = v; T.mPage = 1; loadMembersPage(); }
    });
    var mLeaderWrap = h('div', { class:'mm-filter' },
      h('span', { class:'mm-filter-label', text:'মার্কেটিং লিডার' }),
      mLeaderCtrl.el);

    var mRoleCtrl = makeSelect('মার্কেটিং ভূমিকা', [
      ['', 'সব ভূমিকা'],
      ['leader', 'মার্কেটিং লিডার'],
      ['member', 'মার্কেটিং মেম্বার'],
      ['none', 'মার্কেটিং সেট হয়নি']
    ], T.mRole, function (v) { T.mRole = v; T.mPage = 1; loadMembersPage(); });

    function paintLeaderFilter() {
      if (leadersLoaded && T.mLeader && T.mLeader !== 'none'
          && !leaders.some(function (l) { return String(l.user_id) === String(T.mLeader); })) {
        T.mLeader = '';
      }
      mLeaderCtrl.setOptions(leaderFilterOptions());
      mLeaderCtrl.setValue(T.mLeader);
    }

    var mPanel = h('div', { class:'mm-panel', role:'tabpanel', 'aria-label':'মেম্বার' },
      h('div', { class:'section-head' },
        h('h2', {}, 'মেম্বার তালিকা ', mCountEl),
        h('a', {
          class:'btn ghost small', href: formLink, target:'_blank', rel:'noopener noreferrer',
          title:'মার্কেটিং রেজিস্ট্রেশন ফর্ম খুলুন'
        }, ico('link'), 'রেজিস্ট্রেশন ফর্ম')),
      h('p', { class:'hint', style:'margin:0 0 10px', text:'স্ট্যাটাস, লিডার বা ভূমিকা দিয়ে ফিল্টার করুন — বিস্তারিত দেখতে চোখের আইকনে, সম্পাদনায় Edit-এ ও মুছতে Delete-এ চাপুন।' }),
      h('div', { class:'mm-filters' },
        h('div', { class:'mm-filter mm-filter-search' }, mSearch),
        mStatusCtrl.wrap, mLeaderWrap, mRoleCtrl.wrap),
      mListBox, mPagerEl);

    /* ---------- উত্তোলন ট্যাব ---------- */
    var wCountEl = h('span', { class:'count', text:'…' });
    var wListBox = h('div');
    var wPagerEl = h('div', { class:'mm-pager', hidden:'' });

    var wSearchTimer = null;
    var wSearch = searchInput({
      placeholder:'নাম, ইমেইল, ফোন বা রেফারেল কোড দিয়ে খুঁজুন',
      value: T.wq,
      ariaLabel:'উত্তোলনের অনুরোধ খুঁজুন',
      onInput: function (v) {
        T.wq = v;
        T.wPage = 1;
        if (wSearchTimer) clearTimeout(wSearchTimer);
        wSearchTimer = setTimeout(function () { wSearchTimer = null; loadWithdrawalsPage(); }, 350);
      }
    });

    var wStatusCtrl = makeSelect('স্ট্যাটাস', [
      ['pending', 'অপেক্ষমাণ (Pending)'],
      ['processing', 'গৃহীত — টাকা পাঠানো বাকি'],
      ['approved', 'সম্পন্ন'],
      ['rejected', 'প্রত্যাখ্যাত'],
      ['cancelled', 'বাতিল — ব্যালেন্স ফেরত'],
      ['', 'সব স্ট্যাটাস']
    ], T.wStatus, function (v) { T.wStatus = v; T.wPage = 1; loadWithdrawalsPage(); });

    var wPanel = h('div', { class:'mm-panel', role:'tabpanel', 'aria-label':'উত্তোলন', hidden:'' },
      h('div', { class:'section-head' }, h('h2', {}, 'উত্তোলনের অনুরোধ ', wCountEl)),
      h('p', { class:'hint', style:'margin:0 0 10px', text:'প্রথমে অনুরোধ গ্রহণ করুন; টাকা পাঠানোর পর অ্যাকাউন্ট নম্বর ও Transaction ID দিয়ে সম্পন্ন করুন।' }),
      h('div', { class:'mm-filters' },
        h('div', { class:'mm-filter mm-filter-search' }, wSearch),
        wStatusCtrl.wrap),
      wListBox, wPagerEl);

    /* ---------- ব্যাচ আয় ট্যাব ---------- */
    var eCountEl = h('span', { class:'count', text:'…' });
    var eTotalEl = h('span', { class:'mm-e-total', text:'' });
    var eListBox = h('div');
    var ePagerEl = h('div', { class:'mm-pager', hidden:'' });

    var eSearchTimer = null;
    var eSearch = searchInput({
      placeholder:'মেম্বারের নাম বা রেফারেল কোড দিয়ে খুঁজুন',
      value: T.eq,
      ariaLabel:'ব্যাচ আয়ের মেম্বার খুঁজুন',
      onInput: function (v) {
        T.eq = v;
        T.ePage = 1;
        if (eSearchTimer) clearTimeout(eSearchTimer);
        eSearchTimer = setTimeout(function () { eSearchTimer = null; loadEarningsPage(); }, 350);
      }
    });

    function earningBatchOptions() {
      var opts = [{ value:'', label:'সব ব্যাচ' }];
      (S.batches || []).slice().reverse().forEach(function (b) {
        opts.push({ value: b.id, label: b.name || 'ব্যাচ' });
      });
      return opts;
    }
    var eBatchCtrl = searchSelect({
      options: earningBatchOptions(),
      value: T.eBatch,
      label: 'ব্যাচ',
      placeholder: 'ব্যাচের নাম লিখে খুঁজুন',
      emptyText: 'এই নামে কোনো ব্যাচ নেই',
      onChange: function (v) {
        T.eBatch = v || '';
        T.ePage = 1;
        if (T.eBatch) LS.set('mm.lastEarningBatch', T.eBatch);
        loadEarningsPage();
      }
    });
    if (T.eBatch && !(S.batches || []).some(function (b) { return b.id === T.eBatch; })) {
      T.eBatch = '';
      eBatchCtrl.setValue('');
    }
    var eBatchWrap = h('div', { class:'mm-filter' },
      h('span', { class:'mm-filter-label', text:'ব্যাচ' }),
      eBatchCtrl.el);

    var ePanel = h('div', { class:'mm-panel', role:'tabpanel', 'aria-label':'ব্যাচ আয়', hidden:'' },
      h('div', { class:'section-head' },
        h('h2', {}, 'ব্যাচ আয়ের তালিকা ', eCountEl),
        eTotalEl),
      h('p', { class:'hint', style:'margin:0 0 10px', text:'ডিফল্টভাবে যে ব্যাচে ভর্তি চালু আছে সেটি নির্বাচিত থাকে — সেই ব্যাচে কোন মার্কেটিং মেম্বার কত টাকা কমিশন পেয়েছে (শুধু হাদিয়া Received হওয়া ভর্তির হিসাব) তার তালিকা ও মোট দেখানো হয়। অন্য ব্যাচও বেছে নিতে পারেন।' }),
      h('div', { class:'mm-filters mm-filters-2' },
        h('div', { class:'mm-filter mm-filter-search' }, eSearch),
        eBatchWrap),
      eListBox, ePagerEl);

    /* ট্যাব বার ও প্যানেল সরাসরি পেজে (হাদিয়া পেজের মতোই) — কার্ডের বর্ডার/শ্যাডো নেই */
    content.appendChild(h('section', { class:'mm-tabs-card' }, tabsBar, mPanel, ePanel));

    var mRows = [], mTotal = 0, mPages = 1, mLoaded = false, mError = null, mSeq = 0;
    var wRows = [], wTotal = 0, wPages = 1, wLoaded = false, wError = null, wSeq = 0;
    var eRows = [], eTotal = 0, ePages = 1, eLoaded = false, eError = null, eSeq = 0;
    var eTotalAmount = 0;

    function paintTabs() {
      var isM = T.tab === 'members';
      var isE = T.tab === 'earnings';
      tabMembersBtn.classList.toggle('on', isM);
      tabEarningsBtn.classList.toggle('on', isE);
      tabMembersBtn.setAttribute('aria-selected', isM ? 'true' : 'false');
      tabEarningsBtn.setAttribute('aria-selected', isE ? 'true' : 'false');
      mPanel.hidden = !isM;
      ePanel.hidden = !isE;
    }

    function setTab(tab) {
      if (tab !== 'members' && tab !== 'earnings') return;
      if (T.tab === tab) return;
      T.tab = tab;
      paintTabs();
      if (tab === 'members') { if (!mLoaded) loadMembersPage(); }
      else { if (!eLoaded) loadEarningsPage(); }
    }

    /* ---------- ডাটা লোড (সার্ভার-সাইড ফিল্টার + পেজিনেশন) ---------- */
    function ensureSynced() {
      if (!syncPromise) {
        syncPromise = withRetry(function () {
          return sb.rpc('admin_sync_marketing_member_accounts', {});
        }).then(function (r) {
          if (r.error) throw r.error;
          return true;
        }).catch(function () {
          syncPromise = null;
          return false;
        });
      }
      return syncPromise;
    }

    function ensureLeaders() {
      if (leadersLoaded) return Promise.resolve();
      if (!leadersPromise) {
        leadersPromise = withRetry(function () {
          return sb.rpc('admin_marketing_leaders', {});
        }).then(function (r) {
          if (r.error) throw r.error;
          leaders = Array.isArray(r.data) ? r.data : [];
          leadersLoaded = true;
          paintLeaderFilter();
        }).catch(function () {
          leadersPromise = null;
        });
      }
      return leadersPromise;
    }

    function safeSearch(raw) {
      return enDigits(String(raw || '')).trim()
        .replace(/[(),*"%_\\+]/g, ' ')
        .replace(/\s+/g, ' ').trim();
    }

    async function loadMembersPage(force) {
      if (token !== S.rid) return;
      var seq = ++mSeq;
      var raw = enDigits(String(T.mq || '')).trim();
      var key = 'm|' + T.mStatus + '|' + T.mLeader + '|' + T.mRole + '|' + raw.toLowerCase() + '|' + T.mPage;
      var cached = !force ? mmListCache[key] : null;
      if (cached && (Date.now() - cached.at) < MM_CACHE_TTL) {
        mRows = cached.rows;
        mTotal = cached.total;
        mPages = Math.max(1, Math.ceil(mTotal / MM_PAGE_SIZE));
        mLoaded = true;
        mError = null;
        renderMembers();
        return;
      }
      mLoaded = false;
      mError = null;
      renderMembers();
      try {
        await ensureSynced();
        if (seq !== mSeq || token !== S.rid) return;
        var safe = safeSearch(raw);
        var rows = [], total = 0;
        if (!raw || safe) {
          var params = {
            p_status: T.mStatus || '',
            p_leader_id: T.mLeader || '',
            p_role_kind: T.mRole || '',
            p_search: safe || '',
            p_limit: MM_PAGE_SIZE,
            p_offset: (T.mPage - 1) * MM_PAGE_SIZE
          };
          var r = await withRetry(function () {
            return sb.rpc('admin_marketing_members_page', params);
          });
          if (r.error) throw r.error;
          var d = r.data || {};
          rows = Array.isArray(d.rows) ? d.rows : [];
          total = Number(d.total) || 0;
        }
        if (seq !== mSeq || token !== S.rid) return;
        rows.forEach(function (x) { x.__synthetic = !x.id; });
        var pages = Math.max(1, Math.ceil(total / MM_PAGE_SIZE));
        if (T.mPage > pages) {
          T.mPage = pages;
          return loadMembersPage(true);
        }
        mRows = rows;
        mTotal = total;
        mPages = pages;
        mmListCache[key] = { rows: rows, total: total, at: Date.now() };
        mLoaded = true;
        mError = null;
        renderMembers();
      } catch (e) {
        if (seq !== mSeq || token !== S.rid) return;
        try { console.error('[marketing-members] members page:', e); } catch (err) {}
        mRows = [];
        mTotal = 0;
        mPages = 1;
        mLoaded = true;
        mError = e;
        renderMembers();
      }
    }

    async function loadWithdrawalsPage(force) {
      if (token !== S.rid) return;
      var seq = ++wSeq;
      var raw = enDigits(String(T.wq || '')).trim();
      var key = 'w|' + T.wStatus + '|' + raw.toLowerCase() + '|' + T.wPage;
      var cached = !force ? mmListCache[key] : null;
      if (cached && (Date.now() - cached.at) < MM_CACHE_TTL) {
        wRows = cached.rows;
        wTotal = cached.total;
        wPages = Math.max(1, Math.ceil(wTotal / MM_PAGE_SIZE));
        wLoaded = true;
        wError = null;
        renderWithdrawals();
        return;
      }
      wLoaded = false;
      wError = null;
      renderWithdrawals();
      try {
        var safe = safeSearch(raw);
        var rows = [], total = 0;
        if (!raw || safe) {
          var params = {
            p_status: T.wStatus || '',
            p_search: safe || '',
            p_limit: MM_PAGE_SIZE,
            p_offset: (T.wPage - 1) * MM_PAGE_SIZE
          };
          var r = await withRetry(function () {
            return sb.rpc('admin_marketing_withdrawals_page', params);
          });
          if (r.error) throw r.error;
          var d = r.data || {};
          rows = Array.isArray(d.rows) ? d.rows : [];
          total = Number(d.total) || 0;
        }
        if (seq !== wSeq || token !== S.rid) return;
        var pages = Math.max(1, Math.ceil(total / MM_PAGE_SIZE));
        if (T.wPage > pages) {
          T.wPage = pages;
          return loadWithdrawalsPage(true);
        }
        wRows = rows;
        wTotal = total;
        wPages = pages;
        mmListCache[key] = { rows: rows, total: total, at: Date.now() };
        wLoaded = true;
        wError = null;
        renderWithdrawals();
      } catch (e) {
        if (seq !== wSeq || token !== S.rid) return;
        try { console.error('[marketing-members] withdrawals page:', e); } catch (err) {}
        wRows = [];
        wTotal = 0;
        wPages = 1;
        wLoaded = true;
        wError = e;
        renderWithdrawals();
      }
    }

    async function loadEarningsPage(force) {
      if (token !== S.rid) return;
      var seq = ++eSeq;
      var raw = enDigits(String(T.eq || '')).trim();
      var key = 'e|' + T.eBatch + '|' + raw.toLowerCase() + '|' + T.ePage;
      var cached = !force ? mmListCache[key] : null;
      if (cached && (Date.now() - cached.at) < MM_CACHE_TTL) {
        applyEarnings(cached);
        return;
      }
      eLoaded = false;
      eError = null;
      renderEarnings();
      try {
        var safe = safeSearch(raw);
        var rows = [], total = 0, totalAmount = 0;
        if (!raw || safe) {
          var params = {
            p_batch_id: T.eBatch || '',
            p_search: safe || '',
            p_limit: MM_PAGE_SIZE,
            p_offset: (T.ePage - 1) * MM_PAGE_SIZE
          };
          var r = await withRetry(function () {
            return sb.rpc('admin_marketing_batch_earnings_page', params);
          });
          if (r.error) throw r.error;
          var d = r.data || {};
          rows = Array.isArray(d.rows) ? d.rows : [];
          total = Number(d.total) || 0;
          totalAmount = Number(d.total_amount) || 0;
        }
        if (seq !== eSeq || token !== S.rid) return;
        var pages = Math.max(1, Math.ceil(total / MM_PAGE_SIZE));
        if (T.ePage > pages) {
          T.ePage = pages;
          return loadEarningsPage(true);
        }
        var data = { rows: rows, total: total, totalAmount: totalAmount, at: Date.now() };
        mmListCache[key] = data;
        applyEarnings(data);
      } catch (e) {
        if (seq !== eSeq || token !== S.rid) return;
        try { console.error('[marketing-members] batch earnings page:', e); } catch (err) {}
        eRows = [];
        eTotal = 0;
        ePages = 1;
        eTotalAmount = 0;
        eLoaded = true;
        eError = e;
        renderEarnings();
      }
    }

    function applyEarnings(cached) {
      eRows = cached.rows;
      eTotal = cached.total;
      eTotalAmount = cached.totalAmount;
      ePages = Math.max(1, Math.ceil(eTotal / MM_PAGE_SIZE));
      eLoaded = true;
      eError = null;
      renderEarnings();
    }

    /* ---------- লেবেল ও হেল্পার ---------- */
    var MEMBER_ROLE_LABELS = {
      admin: 'Admin', ustaza: 'উস্তাজা', staff: 'স্টাফ',
      'marketing-leader': 'মার্কেটিং লিডার', 'marketing-member': 'মার্কেটিং মেম্বার'
    };
    function membershipLabel(role) { return MEMBER_ROLE_LABELS[role] || 'সদস্য'; }
    function marketingRoleLabel(prof) {
      return prof && prof.role_kind === 'leader' ? 'মার্কেটিং লিডার' : 'মার্কেটিং মেম্বার';
    }
    function profileOf(r) { return (r && r.marketing_profile) ? r.marketing_profile : null; }
    function memberName(uid) {
      var m = S.members.filter(function (x) { return x.user_id === uid; })[0];
      return m && m.full_name ? m.full_name : '';
    }

    function leaderOptions(excludeUserId, selectedId) {
      var sel = h('select', { class:'sel', 'aria-label':'মার্কেটিং লিডার' });
      sel.appendChild(h('option', { value:'', text:'— লিডার নির্বাচন করুন —' }));
      leaders.filter(function (p) { return p.user_id !== excludeUserId; }).forEach(function (p) {
        sel.appendChild(h('option', {
          value:p.user_id,
          text:(p.name || 'লিডার') + ' — ' + bnDigits(String(Number(p.commission_percent) || 0)) + '%',
          selected: selectedId === p.user_id
        }));
      });
      return sel;
    }

    var OP_LABELS = { bkash:'বিকাশ', nagad:'নগদ', rocket:'রকেট', upay:'উপায়' };
    function opLabel(op) { return OP_LABELS[op] || op || '—'; }

    function invalidateLists() {
      clearMmCache();
      mLoaded = false;
      wLoaded = false;
    }

    /* মেম্বার-সম্পর্কিত পরিবর্তনের পর: গ্লোবাল মেম্বার তালিকা, লিডার ও বর্তমান পেজ রিফ্রেশ */
    async function refreshMembersFromMutation() {
      invalidateLists();
      leadersLoaded = false;
      leadersPromise = null;
      try { await loadMembers(); } catch (e) {}
      await ensureLeaders();
      await loadMembersPage(true);
    }

    function refreshWithdrawalsFromMutation() {
      invalidateLists();
      return loadWithdrawalsPage(true);
    }

    /* ---------- মেম্বার রেন্ডার ---------- */
    function renderMembers() {
      mCountEl.textContent = (mLoaded && !mError) ? bnDigits(String(mTotal)) : '…';
      mListBox.textContent = '';

      if (!mLoaded) {
        mListBox.appendChild(loader('তালিকা লোড হচ্ছে…'));
        paintMmPager(mPagerEl, 0, 0, 0, function () {});
        return;
      }
      if (mError) {
        mListBox.appendChild(errorBox(mError, function () { loadMembersPage(true); }));
        paintMmPager(mPagerEl, 0, 0, 0, function () {});
        return;
      }
      var filtered = !!(enDigits(String(T.mq || '')).trim() || T.mStatus || T.mLeader || T.mRole);
      if (!mTotal) {
        mListBox.appendChild(emptyState(filtered
          ? 'কেউ পাওয়া যায়নি।'
          : 'এখনো কোনো মার্কেটিং মেম্বার রেজিস্ট্রেশন জমা হয়নি।'));
        paintMmPager(mPagerEl, 0, 0, 0, function () {});
        return;
      }

      mRows.forEach(function (r) {
        var mainBox = h('div', { class:'member-main' },
          h('b', { text: r.full_name || '—' }),
          h('small', { text: (r.__synthetic ? 'সদস্য · যোগদান: ' : 'রেজিস্ট্রেশন: ') + bnDigits(fmtTime(r.created_at)) }));

        var prof = profileOf(r);
        var baseRole = r.membership_role || '';
        var pending = !!(r.id && r.approved === false);
        var badges = [];
        if (pending) badges.push(h('span', { class:'badge amber', text:'অপেক্ষমাণ' }));
        if (baseRole === 'admin' || baseRole === 'ustaza') {
          badges.push(h('span', { class:'badge ' + (baseRole === 'admin' ? 'admin' : 'gray'), text: membershipLabel(baseRole) }));
        }
        if (prof) {
          badges.push(h('span', { class:'badge ' + (prof.role_kind === 'leader' ? 'green' : 'gray'), text: marketingRoleLabel(prof) }));
        } else if (baseRole === 'marketing-leader' || baseRole === 'marketing-member') {
          badges.push(h('span', { class:'badge gray', text: membershipLabel(baseRole) }));
        } else {
          badges.push(h('span', { class:'badge amber', text:'মার্কেটিং সেট হয়নি' }));
        }
        /* full purge শুধু মার্কেটিং রেজিস্ট্রেশন/সদস্যের জন্য — Admin/উস্তাজা/
           স্টাফের অ্যাকাউন্ট এই বাটনে মুছে ফেলা যাবে না (SQL-ও একই নিয়ম যাচাই করে)। */
        var canDelete = !!(r.id || baseRole === 'marketing-leader' || baseRole === 'marketing-member');
        var actions = [];
        if (pending) {
          actions.push(h('button', {
            type:'button', class:'btn ghost small',
            title:'রেজিস্ট্রেশন অনুমোদন করুন',
            'aria-label': (r.full_name || r.email || '') + '-এর রেজিস্ট্রেশন অনুমোদন করুন',
            onclick: function () { approveMember(r); }
          }, ico('tick'), ' অনুমোদন'));
        }
        actions.push(h('button', {
          type:'button', class:'stu-action action-eye', title:'বিস্তারিত দেখুন',
          'aria-label': (r.full_name || '') + '-এর বিস্তারিত দেখুন',
          onclick: function () { openViewDetails(r); }
        }, ico('eye')));
        actions.push(h('button', {
          type:'button', class:'stu-action action-edit', title:'তথ্য সম্পাদনা',
          'aria-label': (r.full_name || '') + '-এর তথ্য সম্পাদনা করুন',
          onclick: function () { openEditForm(r); }
        }, ico('edit')));
        if (canDelete) {
          actions.push(h('button', {
            type:'button', class:'btn action-delete small', title:'সব জায়গা থেকে মুছে ফেলুন',
            'aria-label': (r.full_name || '') + '-কে সব জায়গা থেকে মুছে ফেলুন',
            onclick: function () { deleteMember(r); }
          }, ico('trash')));
        }

        mListBox.appendChild(h('div', { class:'member record-row' },
          mainBox,
          h('div', { class:'record-actions' },
            h('div', { class:'record-summary' }, badges),
            h('div', { style:'display:flex;gap:4px' }, actions))));
      });

      paintMmPager(mPagerEl, T.mPage, mPages, mTotal, function (p) {
        T.mPage = p;
        loadMembersPage();
        try { mListBox.scrollIntoView({ behavior:'smooth', block:'start' }); } catch (e) {}
      });
    }

    /* ---------- উত্তোলন রেন্ডার ---------- */
    function renderWithdrawals() {
      wCountEl.textContent = (wLoaded && !wError) ? bnDigits(String(wTotal)) : '…';
      wListBox.textContent = '';

      if (!wLoaded) {
        wListBox.appendChild(loader('উত্তোলনের অনুরোধ লোড হচ্ছে…'));
        paintMmPager(wPagerEl, 0, 0, 0, function () {});
        return;
      }
      if (wError) {
        wListBox.appendChild(errorBox(wError, function () { loadWithdrawalsPage(true); }));
        paintMmPager(wPagerEl, 0, 0, 0, function () {});
        return;
      }
      var filtered = !!(enDigits(String(T.wq || '')).trim() || T.wStatus);
      if (!wTotal) {
        wListBox.appendChild(emptyState(filtered
          ? 'কোনো অনুরোধ পাওয়া যায়নি।'
          : 'এখনো কোনো উত্তোলনের অনুরোধ জমা হয়নি।'));
        paintMmPager(wPagerEl, 0, 0, 0, function () {});
        return;
      }

      var statusMap = {
        pending: { text:'অপেক্ষমাণ', cls:'amber' },
        processing: { text:'গৃহীত — টাকা পাঠানো বাকি', cls:'amber' },
        approved: { text:'সম্পন্ন', cls:'green' },
        rejected: { text:'প্রত্যাখ্যাত', cls:'gray' },
        cancelled: { text:'বাতিল — ব্যালেন্স ফেরত', cls:'gray' }
      };
      wRows.forEach(function (q) {
        var st = statusMap[q.status] || { text:q.status || '—', cls:'gray' };
        var actions = [];
        if (q.status === 'pending') {
          actions.push(h('button', {
            type:'button', class:'btn small', title:'উত্তোলনের অনুরোধ গ্রহণ করুন',
            onclick: function () { processRequest(q, 'accept'); }
          }, ico('tick'), 'গ্রহণ'));
          actions.push(h('button', {
            type:'button', class:'btn action-delete small', title:'উত্তোলনের অনুরোধ প্রত্যাখ্যান করুন',
            onclick: function () { processRequest(q, 'reject'); }
          }, ico('trash'), 'প্রত্যাখ্যান'));
        } else if (q.status === 'processing') {
          actions.push(h('button', {
            type:'button', class:'btn small', title:'টাকা পাঠিয়ে অনুরোধ সম্পন্ন করুন',
            onclick: function () { processRequest(q, 'complete'); }
          }, ico('tick'), 'টাকা পাঠিয়ে সম্পন্ন'));
          actions.push(h('button', {
            type:'button', class:'btn action-delete small', title:'উত্তোলনের অনুরোধ প্রত্যাখ্যান করুন',
            onclick: function () { processRequest(q, 'reject'); }
          }, ico('trash'), 'প্রত্যাখ্যান'));
        } else if (q.status === 'approved') {
          actions.push(h('button', {
            type:'button', class:'btn small ghost',
            onclick: function () { processRequest(q, 'edit_payout'); }
          }, 'পেমেন্ট তথ্য সম্পাদনা'));
          actions.push(h('button', {
            type:'button', class:'btn action-delete small',
            onclick: function () { processRequest(q, 'cancel'); }
          }, 'সম্পন্ন বাতিল'));
        }
        var meta = ['কোড: ' + (q.referral_code || '—'), bnDigits(fmtTime(q.created_at))];
        if (q.note) meta.push(q.note);
        if (q.admin_note) meta.push('admin: ' + q.admin_note);
        if (q.sender_number) meta.push('প্রেরকের অ্যাকাউন্ট নম্বর: ' + q.sender_number);
        if (q.transaction_id) meta.push('Trx ID: ' + q.transaction_id);
        var contact = [q.email, q.phone].filter(Boolean).join(' · ');
        var balance = bnDigits(String(Math.round((Number(q.balance) || 0) * 100) / 100));
        wListBox.appendChild(h('div', { class:'member record-row' },
          h('div', { class:'member-main' },
            h('b', { text:(q.name || '-') + ' — ' + bnDigits(String(Math.round((Number(q.amount) || 0) * 100) / 100)) + ' টাকা' }),
            /* অনুরোধের সাথেই ওই সদস্যের বর্তমান হিসাবের ব্যালেন্স */
            h('small', { class:'mm-withdraw-balance', text:'বর্তমান ব্যালেন্স: ' + balance + ' টাকা' }),
            h('small', { text: meta.join(' · ') }),
            contact ? h('small', { text: contact }) : null),
          h('div', { class:'record-actions' },
            h('div', { class:'record-summary' }, h('span', { class:'badge ' + st.cls, text: st.text })),
            h('div', { style:'display:flex;gap:4px' }, actions))));
      });

      paintMmPager(wPagerEl, T.wPage, wPages, wTotal, function (p) {
        T.wPage = p;
        loadWithdrawalsPage();
        try { wListBox.scrollIntoView({ behavior:'smooth', block:'start' }); } catch (e) {}
      });
    }

    /* ---------- ব্যাচ আয় রেন্ডার ---------- */
    function bdMoney(n) {
      var v = Math.round((Number(n) || 0) * 100) / 100;
      var s = v % 1 === 0 ? String(v) : v.toFixed(2);
      return '৳ ' + bnDigits(s);
    }

    function renderEarnings() {
      eCountEl.textContent = (eLoaded && !eError) ? bnDigits(String(eTotal)) : '…';
      eTotalEl.textContent = (eLoaded && !eError) ? ('মোট: ' + bdMoney(eTotalAmount)) : '';
      eListBox.textContent = '';

      if (!eLoaded) {
        eListBox.appendChild(loader('ব্যাচ আয়ের তালিকা লোড হচ্ছে…'));
        paintMmPager(ePagerEl, 0, 0, 0, function () {});
        return;
      }
      if (eError) {
        eListBox.appendChild(errorBox(eError, function () { loadEarningsPage(true); }));
        paintMmPager(ePagerEl, 0, 0, 0, function () {});
        return;
      }
      var searched = !!enDigits(String(T.eq || '')).trim();
      var selBatch = T.eBatch ? (S.batches || []).filter(function (b) { return b.id === T.eBatch; })[0] : null;
      var filtered = !!(searched || T.eBatch);
      if (!eTotal) {
        eListBox.appendChild(emptyState(filtered
          ? (T.eBatch ? 'এই ব্যাচে কোনো মেম্বার কমিশন পায়নি বা খুঁজে পাওয়া যায়নি।' : 'কোনো মেম্বার পাওয়া যায়নি।')
          : 'এখনো কোনো মেম্বার কমিশন পায়নি।'));
        paintMmPager(ePagerEl, 0, 0, 0, function () {});
        return;
      }

      var note = h('p', { class:'hint mm-e-note', style:'margin:0 0 8px;font-weight:700',
        text:(selBatch ? ('ব্যাচ: ' + selBatch.name) : 'সব ব্যাচ') + ' · মোট আয়: ' + bdMoney(eTotalAmount) });
      eListBox.appendChild(note);

      var list = h('div', { class:'mm-e-list' });
      eRows.forEach(function (row, idx) {
        var rank = (T.ePage - 1) * MM_PAGE_SIZE + idx + 1;
        var isLeader = row.role_kind === 'leader';
        var sub = [];
        if (row.referral_code) sub.push('কোড: ' + row.referral_code);
        sub.push(isLeader ? 'মার্কেটিং লিডার' : 'মার্কেটিং মেম্বার');
        sub.push(bnDigits(String(Number(row.entries) || 0)) + ' টি কমিশন এন্ট্রি');
        list.appendChild(h('div', { class:'member record-row mm-e-row' },
          h('span', { class:'mm-e-rank' + (idx < 3 ? ' top' : ''), text: bnDigits(String(rank)) }),
          h('div', { class:'member-main' },
            h('b', { text: row.name || 'মার্কেটিং সদস্য' }),
            h('small', { text: sub.join(' · ') })),
          h('div', { class:'mm-e-amt' },
            h('b', { text: bdMoney(row.commission) }),
            h('small', { text:'মোট আয়' }))));
      });
      eListBox.appendChild(list);

      paintMmPager(ePagerEl, T.ePage, ePages, eTotal, function (p) {
        T.ePage = p;
        loadEarningsPage();
        try { eListBox.scrollIntoView({ behavior:'smooth', block:'start' }); } catch (e) {}
      });
    }

    /* ---------- উত্তোলন অনুরোধ প্রসেস ---------- */
    function processRequest(q, action) {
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
            var res = await sb.rpc('admin_process_marketing_withdrawal_request', {
              p_id:q.id, p_action:action, p_admin_note:'',
              p_sender_number:senderNumber, p_transaction_id:transactionId
            });
            if (res.error) throw res.error;
            modal.close();
            toast(editing ? 'পেমেন্ট তথ্য পরিবর্তন হয়েছে ✓' : 'অনুরোধ সম্পন্ন হয়েছে ✓');
            await refreshWithdrawalsFromMutation();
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
      var label = action === 'accept' ? 'গ্রহণ' : action === 'cancel' ? 'সম্পন্ন বাতিল' : 'প্রত্যাখ্যান';
      var amount = bnDigits(String(Math.round((Number(q.amount) || 0) * 100) / 100));
      var message = action === 'accept'
        ? '"' + (q.name || '') + '"-এর ' + amount + ' টাকার উত্তোলন অনুরোধ গ্রহণ করবেন?'
        : action === 'cancel'
          ? '"' + (q.name || '') + '"-এর সম্পন্ন উত্তোলন বাতিল করবেন? শুধু টাকা না-পাঠানো বা ফেরত এলে বাতিল করুন; এতে ব্যালেন্স ফেরত যাবে এবং খরচ reverse হবে।'
          : '"' + (q.name || '') + '"-এর ' + amount + ' টাকার উত্তোলন অনুরোধ প্রত্যাখ্যান করবেন?';
      confirmBox(message, 'হ্যাঁ, ' + label, async function () {
        try {
          var res = await sb.rpc('admin_process_marketing_withdrawal_request', {
            p_id: q.id, p_action: action, p_admin_note: '',
            p_sender_number:'', p_transaction_id:''
          });
          if (res.error) throw res.error;
          toast(action === 'accept' ? 'উত্তোলন অনুরোধ গ্রহণ করা হয়েছে ✓'
            : action === 'cancel' ? 'উত্তোলন বাতিল; ব্যালেন্স ফেরত গেছে ✓'
              : 'উত্তোলন অনুরোধ প্রত্যাখ্যান করা হয়েছে');
          await refreshWithdrawalsFromMutation();
        } catch (e) { toastError(e); }
      });
    }

    async function purgeMember(member, closeModal) {
      try {
        var res = await sb.rpc('admin_purge_marketing_member', {
          p_marketing_member_id: member.marketing_member_id || null,
          p_user_id: member.user_id || null,
          p_email: member.email || ''
        });
        if (res.error) throw res.error;
        if (closeModal) closeModal();
        toast('সদস্য সব জায়গা থেকে মুছে ফেলা হয়েছে ✓');
        await refreshMembersFromMutation();
      } catch (err) { toastError(err); }
    }

    function removeMarketingMember(member, closeModal) {
      confirmBox('"' + (member.full_name || membershipLabel(member.role)) + '" কে ডাটাবেসের সব জায়গা থেকে স্থায়ীভাবে মুছে ফেলবেন? তার মার্কেটিং প্রোফাইল, সদস্যপদ, উত্তোলনের রেকর্ড ও লগইন অ্যাকাউন্ট মুছে যাবে।', 'হ্যাঁ, মুছুন', async function () {
        await purgeMember(member, closeModal);
      });
    }

    function removeMarketingProfile(member, prof, closeModal) {
      var role = member.membership_role || '';
      var roleNote = role === 'admin'
        ? ' Admin ভূমিকা অপরিবর্তিত থাকবে।'
        : role === 'ustaza'
          ? ' উস্তাজা ভূমিকা অপরিবর্তিত থাকবে।'
          : ' তার ভূমিকা ustaza হয়ে যাবে।';
      confirmBox('"' + (member.full_name || 'সদস্য') + '" এর মার্কেটিং প্রোফাইল সরিয়ে ফেলবেন?' + roleNote, 'হ্যাঁ, সরান', async function () {
        try {
          var dr = await sb.rpc('admin_delete_marketing_profile', {});
          if (dr.error) throw dr.error;
          if (closeModal) closeModal();
          toast('মার্কেটিং থেকে সরানো হয়েছে');
          await refreshMembersFromMutation();
        } catch (err) { toastError(err); }
      });
    }

    /* ---------- View মোডাল ---------- */
    function openViewDetails(r) {
      function val(v) { return (v == null || String(v).trim() === '') ? '—' : String(v); }
      function detailRow(label, value) {
        var content = value && value.nodeType ? value : h('b', { text: val(value) });
        return h('div', { class:'record-view-row' }, h('span', { text:label }), h('span', { class:'record-view-val' }, content));
      }
      var prof = profileOf(r);
      var baseRole = r.membership_role || '';
      var detailRows;
      if (r.__synthetic) {
        detailRows = [
          detailRow('পূর্ণ নাম', r.full_name),
          detailRow('সদস্যপদ', membershipLabel(baseRole)),
          detailRow('মার্কেটিং ভূমিকা', prof ? marketingRoleLabel(prof) : 'সেট হয়নি'),
          detailRow('রেফারেল কোড', prof && prof.referral_code),
          detailRow('কমিশন শতাংশ', prof ? (bnDigits(String(Number(prof.commission_percent) || 0)) + '%') : ''),
          detailRow('লিডার', prof && prof.role_kind === 'member' ? (prof.leader_name || memberName(prof.leader_id) || '—') : '—'),
          detailRow('যোগদানের সময়', bnDigits(fmtTime(r.created_at)))
        ];
      } else {
        detailRows = [
          detailRow('পূর্ণ নাম', r.full_name),
          detailRow('স্ট্যাটাস', r.approved === false ? 'অপেক্ষমাণ (অনুমোদনের অপেক্ষায়)' : (r.approved === true ? 'অনুমোদিত' : '')),
          detailRow('ইমেইল', r.email),
          detailRow('মোবাইল নাম্বার', r.phone ? contactTelLink(r.phone) : ''),
          detailRow('WhatsApp নাম্বার', r.whatsapp ? contactWhatsAppLink(r.whatsapp) : ''),
          detailRow('সোশ্যাল মিডিয়া প্রোফাইল', r.social_profile),
          detailRow('Facebook লিংক', r.facebook_link ? contactFacebookLink(r.facebook_link) : ''),
          detailRow('টাকা গ্রহণের অপারেটর', opLabel(r.payout_operator)),
          detailRow('অপারেটরের নাম্বার', r.payout_number),
          detailRow('জেলা', r.district),
          detailRow('উপজেলা', r.upazila),
          r.membership_role ? detailRow('সদস্যপদ', membershipLabel(r.membership_role)) : null,
          prof ? detailRow('মার্কেটিং ভূমিকা', marketingRoleLabel(prof)) : null,
          prof ? detailRow('রেফারেল কোড', prof.referral_code) : null,
          prof ? detailRow('কমিশন শতাংশ', bnDigits(String(Number(prof.commission_percent) || 0)) + '%') : null,
          prof ? detailRow('লিডার', prof.role_kind === 'member' ? (prof.leader_name || memberName(prof.leader_id) || '—') : '—') : null,
          detailRow('সময়', bnDigits(fmtTime(r.created_at)))
        ].filter(Boolean);
      }
      var closeBtn = h('button', { type:'button', class:'btn small', text:'বন্ধ করুন' });
      var card = h('div', { class:'modal-card registration-modal', role:'dialog', 'aria-modal':'true' },
        h('button', { type:'button', class:'modal-close', 'aria-label':'বন্ধ করুন', text:'✕', onclick: function () { modal.close(); } }),
        h('h3', { text:'মার্কেটিং মেম্বার তথ্য' }),
        h('div', { class:'registration-modal-body' }, h('div', { class:'record-view-list' }, detailRows)),
        h('div', { class:'modal-actions' }, closeBtn));
      var modal = openCenteredModal(card, { backdropClass:'registration-backdrop', lockScroll:true });
      closeBtn.onclick = modal.close;
    }

    /* ---------- Edit মোডাল ---------- */
    function openEditForm(r) {
      var feedback = formFeedback();
      var prof = profileOf(r);
      var memberRow = r.user_id ? (S.members.filter(function (x) { return x.user_id === r.user_id; })[0] || null) : null;
      var memberNameIn = h('input', {
        class:'text-input', type:'text', maxlength:'60', autocomplete:'off',
        value: (memberRow && memberRow.full_name) || r.full_name || ''
      });
      var roleSel = h('select', { class:'sel', 'aria-label':'মার্কেটিং ভূমিকা' });
      roleSel.appendChild(h('option', { value:'member', text:'মার্কেটিং মেম্বার', selected:(prof ? prof.role_kind : 'member') === 'member' }));
      roleSel.appendChild(h('option', { value:'leader', text:'মার্কেটিং লিডার', selected:!!(prof && prof.role_kind === 'leader') }));
      var codeIn = h('input', {
        class:'text-input', type:'text', maxlength:'40', autocomplete:'off',
        placeholder:'যেমন: iimr3305 (ফাঁকা রাখলে অটো তৈরি হবে)',
        value: prof ? (prof.referral_code || '') : ''
      });
      var percentIn = h('input', {
        class:'text-input', type:'text', inputmode:'decimal', maxlength:'6', placeholder:'যেমন: 25',
        value: prof ? String(Number(prof.commission_percent) || 0) : ''
      });
      percentIn.addEventListener('input', function () {
        percentIn.value = enDigits(percentIn.value).replace(/[^0-9.]/g, '').replace(/(\..*)\./g, '$1');
      });
      var leaderSel = leaderOptions(r.user_id, prof && prof.leader_id ? prof.leader_id : '');
      var leaderField = formField('কোন লিডারের অধীনে', leaderSel, { select:true, optional:true });
      function syncRole() { leaderField.hidden = roleSel.value !== 'member'; }
      roleSel.addEventListener('change', syncRole);
      syncRole();
      var membershipFields = r.user_id ? [
        formField('সদস্যের প্রদর্শন নাম (টপবার/হাজিরায়)', memberNameIn),
        formField('ভূমিকা', roleSel, { select:true }),
        formField('রেফারেল কোড', codeIn, { optional:true }),
        formField('কমিশন শতাংশ (%)', percentIn),
        leaderField
      ] : [
        h('p', { class:'hint', style:'margin:8px 0 4px', text:'এই রেজিস্ট্রেশনের সাথে অ্যাকাউন্ট লিংক নেই — ভূমিকা/কমিশন নির্ধারণ করা যাবে না।' })
      ];
      var nameIn = h('input', { class:'text-input', type:'text', maxlength:'120', value: r.full_name || '' });
      var emailIn = h('input', { class:'text-input', type:'email', maxlength:'200', value: r.email || '' });
      var phoneIn = h('input', { class:'text-input', type:'tel', inputmode:'numeric', maxlength:'20', value: r.phone || '' });
      var waIn = h('input', { class:'text-input', type:'tel', inputmode:'numeric', maxlength:'20', value: r.whatsapp || '' });
      var socialIn = h('input', { class:'text-input', type:'text', maxlength:'200', value: r.social_profile || '' });
      var fbIn = h('input', { class:'text-input', type:'text', maxlength:'300', value: r.facebook_link || '' });
      var opSel = h('select', { class:'sel', 'aria-label':'অপারেটর' });
      [['bkash','বিকাশ (bKash)'], ['nagad','নগদ (Nagad)'], ['rocket','রকেট (Rocket)'], ['upay','উপায় (Upay)']].forEach(function (o) {
        opSel.appendChild(h('option', { value:o[0], text:o[1], selected: (r.payout_operator || '') === o[0] }));
      });
      var payIn = h('input', { class:'text-input', type:'tel', inputmode:'numeric', maxlength:'20', value: r.payout_number || '' });
      var geoNote = h('p', { class:'hint', hidden:'', style:'margin:0 0 8px;color:var(--warn);font-size:.86rem', text:'জেলা/উপজেলার তালিকা লোড করা যায়নি — ইন্টারনেট সংযোগ দেখে আবার চেষ্টা করুন।' });
      var geoPair = null;
      var geoReady = false;
      if (window.BDGeo && typeof window.BDGeo.searchPair === 'function') {
        geoPair = window.BDGeo.searchPair({ district: r.district || '', upazila: r.upazila || '' });
        geoPair.ready.then(function () { geoReady = true; }).catch(function () { geoNote.hidden = false; });
      } else {
        geoNote.hidden = false;
      }
      var districtField = geoPair ? geoPair.district : {
        el: h('input', { class:'text-input', type:'text', value: r.district || '', disabled:'' }),
        getValue: function () { return r.district || ''; }
      };
      var upazilaField = geoPair ? geoPair.upazila : {
        el: h('input', { class:'text-input', type:'text', value: r.upazila || '', disabled:'' }),
        getValue: function () { return r.upazila || ''; }
      };

      /* ফোন/WhatsApp/অপারেটর নাম্বারে প্রোজেক্টের PhoneInput (intl-tel-input) যাচাই */
      var phoneCtrl = null, waCtrl = null, payCtrl = null;
      function initIntlInputs() {
        if (!window.PhoneInput || typeof window.intlTelInput !== 'function') return;
        try {
          phoneCtrl = PhoneInput.attach(phoneIn, { fullscreenPopup:true, placeholderFallback:'01XXXXXXXXX', initialCountry:'bd' });
          waCtrl = PhoneInput.attach(waIn, { fullscreenPopup:true, placeholderFallback:'01XXXXXXXXX', initialCountry:'bd' });
          payCtrl = PhoneInput.attach(payIn, { fullscreenPopup:true, placeholderFallback:'01XXXXXXXXX', initialCountry:'bd' });
        } catch (e) { phoneCtrl = waCtrl = payCtrl = null; }
      }
      function validPhone(ctrl, input) {
        if (!input) return false;
        var raw = input.value.trim();
        if (!raw) return false;
        if (window.PhoneInput && typeof PhoneInput.prepare === 'function') PhoneInput.prepare(input);
        raw = input.value.trim();
        if (!raw) return false;
        if (window.PhoneInput && ctrl && ctrl.iti && ctrl.ready) {
          try {
            if (!ctrl.iti.isValidNumber()) return false;
            var c = ctrl.iti.getSelectedCountry();
            if (!c || c.iso2 !== 'bd') return false;
            return PhoneInput.BD_PHONE_REGEX.test(ctrl.iti.getNumber());
          } catch (e) { return false; }
        }
        var d = (window.PhoneInput ? PhoneInput.normalizeDigits(raw) : raw.replace(/[^0-9]/g, ''));
        return /^(?:\+?880|0)1[3-9][0-9]{8}$/.test(d);
      }
      function phoneOut(ctrl, input) {
        if (!input) return '';
        if (window.PhoneInput && ctrl && ctrl.iti) return PhoneInput.number(ctrl.iti) || input.value.trim();
        return input.value.trim();
      }

      var saveBtn = h('button', { type:'submit', class:'btn small', text:'সংরক্ষণ করুন' });
      var saveState = buttonState(saveBtn);
      var closeBtn = h('button', { type:'button', class:'btn small ghost', text:'বন্ধ করুন' });

      var formBody = [feedback.el];
      if (r.__synthetic) {
        formBody.push(
          h('p', { class:'hint', style:'margin:0 0 10px', text:'এই সদস্যের আলাদা রেজিস্ট্রেশন ফর্মের তথ্য নেই — সদস্যপদ ও মার্কেটিং ভূমিকা এখান থেকে পরিচালনা করুন।' }),
          h('p', { class:'hint', style:'margin:8px 0 4px;font-weight:700', text:'সদস্যপদ ও মার্কেটিং ভূমিকা' })
        );
      } else {
        formBody = formBody.concat([
          formField('পূর্ণ নাম', nameIn),
          formField('ইমেইল ঠিকানা', emailIn),
          formField('মোবাইল নাম্বার', phoneIn),
          formField('WhatsApp নাম্বার', waIn, { optional:true }),
          formField('সোশ্যাল মিডিয়া প্রোফাইল নাম', socialIn, { optional:true }),
          formField('Facebook আইডি লিংক', fbIn, { optional:true }),
          formField('টাকা গ্রহণের অপারেটর', opSel, { select:true }),
          formField('অপারেটরের নাম্বার', payIn),
          formField('জেলা', districtField.el),
          formField('উপজেলা', upazilaField.el),
          geoNote,
          r.user_id ? h('p', { class:'hint', style:'margin:8px 0 4px;font-weight:700', text:'সদস্যপদ ও মার্কেটিং ভূমিকা' }) : null
        ]);
      }
      formBody = formBody.concat(membershipFields);
      var form = h('form', { class:'registration-modal-form', autocomplete:'off', novalidate:'' },
        h('div', { class:'registration-modal-body' }, formBody),
        h('div', { class:'modal-actions' },
          (r.user_id && memberRow && (memberRow.role === 'marketing-leader' || memberRow.role === 'marketing-member')) ? h('button', { type:'button', class:'btn action-delete small', text:'সদস্য সরান',
            onclick: function () { removeMarketingMember({ user_id:r.user_id, email:r.email || '', full_name:(memberRow && memberRow.full_name) || r.full_name, role:(memberRow && memberRow.role) }, function () { modal.close(); }); } }) : null,
          prof ? h('button', { type:'button', class:'btn action-delete small', text:'মার্কেটিং থেকে সরান',
            onclick: function () { removeMarketingProfile(r, prof, function () { modal.close(); }); } }) : null,
          closeBtn, saveBtn));

      form.addEventListener('submit', async function (e) {
        e.preventDefault();
        feedback.clear();
        if (window.PhoneInput) {
          try {
            await PhoneInput.ensureAssets();
            await PhoneInput.waitForUtils(phoneCtrl && phoneCtrl.iti);
            await PhoneInput.waitForUtils(waCtrl && waCtrl.iti);
            await PhoneInput.waitForUtils(payCtrl && payCtrl.iti);
          } catch (err) {}
        }
        var name = r.__synthetic ? '' : cleanText(nameIn.value);
        var email = r.__synthetic ? '' : cleanText(emailIn.value).toLowerCase();
        var social = r.__synthetic ? '' : cleanText(socialIn.value);
        var fb = r.__synthetic ? '' : cleanText(fbIn.value);
        var upazila = '', district = '';
        if (!r.__synthetic) {
          if (geoPair && !geoReady) { try { await geoPair.ready; } catch (e) {} }
          upazila = cleanText(upazilaField.getValue());
          district = cleanText(districtField.getValue());
          if (name.length < 2) return feedback.show('পূর্ণ নাম লিখুন।', nameIn);
          if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return feedback.show('সঠিক ইমেইল ঠিকানা লিখুন।', emailIn);
          if (!validPhone(phoneCtrl, phoneIn)) return feedback.show('সঠিক মোবাইল নাম্বার দিন (যেমন: 01712345678)।', phoneIn);
          if (waIn.value.trim() && !validPhone(waCtrl, waIn)) return feedback.show('সঠিক WhatsApp নাম্বার দিন (যেমন: 01712345678)।', waIn);
          if (fb && !/^(https?:\/\/)?(www\.|web\.|m\.|fb\.)?facebook\.com\/(profile\.php\?id=[0-9]+|[A-Za-z0-9._-]+)(\/.*|\?.*)?$/i.test(fb)) {
            return feedback.show('সঠিক Facebook প্রোফাইল লিংক দিন (facebook.com/...)।', fbIn);
          }
          if (!validPhone(payCtrl, payIn)) return feedback.show('সঠিক অপারেটর নাম্বার দিন (যেমন: 01712345678)।', payIn);
          if (!district) return feedback.show('জেলা নির্বাচন করুন।', districtField.el);
          if (!upazila) return feedback.show('উপজেলা নির্বাচন করুন।', upazilaField.el);
        }
        var phone = r.__synthetic ? '' : phoneOut(phoneCtrl, phoneIn);
        var wa = (!r.__synthetic && waIn.value.trim()) ? phoneOut(waCtrl, waIn) : '';
        var pay = r.__synthetic ? '' : phoneOut(payCtrl, payIn);
        var roleKind = roleSel.value;
        var percent = Number(percentIn.value);
        if (r.user_id) {
          if (cleanText(memberNameIn.value).length < 2) {
            return feedback.show('সদস্যের প্রদর্শন নাম কমপক্ষে ২ অক্ষরের হতে হবে।', memberNameIn);
          }
          if (percentIn.value.trim() === '' || isNaN(percent) || percent < 0 || percent > 100) {
            return feedback.show('কমিশন শতাংশ ০ থেকে ১০০-এর মধ্যে লিখুন।', percentIn);
          }
        }

        saveState.busy('সংরক্ষণ হচ্ছে…');
        try {
          if (!r.__synthetic) {
            var res = await sb.rpc('admin_update_marketing_member', {
              p_id: r.id,
              p_email: email,
              p_full_name: name,
              p_phone: phone,
              p_whatsapp: wa,
              p_social_profile: social,
              p_facebook_link: fb,
              p_payout_operator: opSel.value,
              p_payout_number: pay,
              p_upazila: upazila,
              p_district: district
            });
            if (res.error) throw res.error;
          }
          if (r.user_id) {
            var mres = await sb.from('memberships').update({ full_name: cleanText(memberNameIn.value) })
              .eq('user_id', r.user_id);
            if (mres.error) throw mres.error;
            var pres = await sb.rpc('admin_set_marketing_profile', {
              p_user_id: r.user_id,
              p_role_kind: roleKind,
              p_referral_code: cleanText(codeIn.value).toLowerCase(),
              p_commission_percent: percent,
              p_leader_id: (roleKind === 'member' && leaderSel.value) ? leaderSel.value : null
            });
            if (pres.error) throw pres.error;
          }
          modal.close();
          toast('তথ্য সংরক্ষণ হয়েছে ✓');
          await refreshMembersFromMutation();
        } catch (err) {
          feedback.show(errText(err, 'সংরক্ষণ করা যায়নি'));
          saveState.idle();
        }
      });

      var card = h('div', { class:'modal-card registration-modal', role:'dialog', 'aria-modal':'true' },
        h('button', { type:'button', class:'modal-close', 'aria-label':'বন্ধ করুন', text:'✕', onclick: function () { modal.close(); } }),
        h('h3', { text:'মার্কেটিং মেম্বার সম্পাদনা' }),
        form);
      var modal = openCenteredModal(card, {
        backdropClass:'registration-backdrop',
        lockScroll:true,
        onClose: function () {
          if (phoneCtrl) phoneCtrl.destroy();
          if (waCtrl) waCtrl.destroy();
          if (payCtrl) payCtrl.destroy();
        }
      });
      closeBtn.onclick = modal.close;
      var first = modal.host.querySelector('input, select');
      if (first) { try { first.focus(); } catch (e) {} }
      if (window.PhoneInput && PhoneInput.ensureAssets) {
        PhoneInput.ensureAssets().then(function (ok) {
          if (ok && modal.host.classList.contains('open')) initIntlInputs();
        });
      }
    }

    /* ---------- অনুমোদন মোডাল ---------- */
    function approveMember(r) {
      var feedback = formFeedback();
      var prof = profileOf(r);
      var memberRow = r.user_id ? (S.members.filter(function (x) { return x.user_id === r.user_id; })[0] || null) : null;

      var memberNameIn = h('input', {
        class:'text-input', type:'text', maxlength:'60', autocomplete:'off',
        value: (memberRow && memberRow.full_name) || r.full_name || ''
      });
      var roleSel = h('select', { class:'sel', 'aria-label':'মার্কেটিং ভূমিকা' });
      roleSel.appendChild(h('option', { value:'member', text:'মার্কেটিং মেম্বার', selected:(prof ? prof.role_kind : 'member') === 'member' }));
      roleSel.appendChild(h('option', { value:'leader', text:'মার্কেটিং লিডার', selected:!!(prof && prof.role_kind === 'leader') }));
      var codeIn = h('input', {
        class:'text-input', type:'text', maxlength:'40', autocomplete:'off',
        placeholder:'যেমন: iimr3305 (ফাঁকা রাখলে অটো তৈরি হবে)',
        value: prof ? (prof.referral_code || '') : ''
      });
      var percentIn = h('input', {
        class:'text-input', type:'text', inputmode:'decimal', maxlength:'6', placeholder:'যেমন: 25',
        value: prof ? String(Number(prof.commission_percent) || 0) : '0'
      });
      percentIn.addEventListener('input', function () {
        percentIn.value = enDigits(percentIn.value).replace(/[^0-9.]/g, '').replace(/(\..*)\./g, '$1');
      });
      var leaderSel = leaderOptions(r.user_id, prof && prof.leader_id ? prof.leader_id : '');
      var leaderField = formField('কোন লিডারের অধীনে', leaderSel, { select:true, optional:true });
      function syncRole() { leaderField.hidden = roleSel.value !== 'member'; }
      roleSel.addEventListener('change', syncRole);
      syncRole();

      var saveBtn = h('button', { type:'submit', class:'btn small', text:'অনুমোদন করুন' });
      var saveState = buttonState(saveBtn);
      var closeBtn = h('button', { type:'button', class:'btn small ghost', text:'বন্ধ করুন' });

      var form = h('form', { class:'registration-modal-form', autocomplete:'off', novalidate:'' },
        h('div', { class:'registration-modal-body' },
          feedback.el,
          h('p', { class:'hint', style:'margin:0 0 10px', text:(r.full_name || r.email || '') + ' — অনুমোদনের সাথে সদস্যপদ ও মার্কেটিং ভূমিকা ঠিক করে দিন।' }),
          formField('সদস্যের প্রদর্শন নাম (টপবার/হাজিরায়)', memberNameIn),
          formField('ভূমিকা', roleSel, { select:true }),
          formField('রেফারেল কোড', codeIn, { optional:true }),
          formField('কমিশন শতাংশ (%)', percentIn),
          leaderField),
        h('div', { class:'modal-actions' }, closeBtn, saveBtn));

      form.addEventListener('submit', async function (e) {
        e.preventDefault();
        feedback.clear();
        var displayName = cleanText(memberNameIn.value);
        var roleKind = roleSel.value;
        var percent = Number(percentIn.value);
        var code = cleanText(codeIn.value).toLowerCase();
        var leaderId = (roleKind === 'member' && leaderSel.value) ? leaderSel.value : null;
        if (displayName.length < 2) return feedback.show('সদস্যের প্রদর্শন নাম কমপক্ষে ২ অক্ষরের হতে হবে।', memberNameIn);
        if (percentIn.value.trim() === '' || isNaN(percent) || percent < 0 || percent > 100) {
          return feedback.show('কমিশন শতাংশ ০ থেকে ১০০-এর মধ্যে লিখুন।', percentIn);
        }
        saveState.busy('অনুমোদন হচ্ছে…');
        try {
          /* ১) অনুমোদন → pending রো approved, membership (role marketing-member) তৈরি হয় */
          var res = await sb.rpc('admin_set_marketing_member_approved', { p_id: r.id, p_approved: true });
          if (res.error) throw res.error;
          var uid = (res.data && res.data.user_id) || r.user_id || null;
          if (!uid) {
            modal.close();
            toast('অনুমোদিত হয়েছে, তবে এই ইমেইলের কোনো অ্যাকাউন্ট নেই — ভূমিকা/কমিশন পরে সেট করা যাবে');
            await refreshMembersFromMutation();
            return;
          }
          /* ২) টপবার/হাজিরার প্রদর্শন নাম (memberships.full_name) */
          var mres = await sb.from('memberships').update({ full_name: displayName })
            .eq('user_id', uid);
          if (mres.error) throw mres.error;
          /* ৩) মার্কেটিং প্রোফাইল — ভূমিকা, রেফারেল কোড, কমিশন %, লিডার */
          var pres = await sb.rpc('admin_set_marketing_profile', {
            p_user_id: uid,
            p_role_kind: roleKind,
            p_referral_code: code,
            p_commission_percent: percent,
            p_leader_id: leaderId
          });
          if (pres.error) throw pres.error;
          modal.close();
          toast('মার্কেটিং মেম্বার অনুমোদিত হয়েছে — এখন তিনি লগইন করে ড্যাশবোর্ডে ঢুকতে পারবেন');
          await refreshMembersFromMutation();
        } catch (err) {
          feedback.show(errText(err, 'অনুমোদন করা যায়নি'));
          saveState.idle();
        }
      });

      var card = h('div', { class:'modal-card registration-modal', role:'dialog', 'aria-modal':'true' },
        h('button', { type:'button', class:'modal-close', 'aria-label':'বন্ধ করুন', text:'×', onclick: function () { modal.close(); } }),
        h('h3', { text:'মার্কেটিং মেম্বার অনুমোদন' }),
        form);
      var modal = openCenteredModal(card, { backdropClass:'registration-backdrop', lockScroll:true });
      closeBtn.onclick = modal.close;
      var first = modal.host.querySelector('input, select');
      if (first) { try { first.focus(); } catch (e) {} }
    }

    function deleteMember(r) {
      confirmBox('"' + (r.full_name || r.email || '') + '" কে ডাটাবেসের সব জায়গা থেকে স্থায়ীভাবে মুছে ফেলবেন? তার মার্কেটিং প্রোফাইল, সদস্যপদ, উত্তোলনের রেকর্ড ও লগইন অ্যাকাউন্ট মুছে যাবে।', 'হ্যাঁ, মুছুন', async function () {
        await purgeMember({ marketing_member_id: r.id || null, user_id: r.user_id || null, email: r.email || '' });
      });
    }

    /* ---------- ইনিশিয়াল পেইন্ট ও প্রথম লোড ---------- */
    paintTabs();
    paintLeaderFilter();
    renderMembers();
    renderWithdrawals();
    renderEarnings();
    Promise.all([ensureSynced(), ensureLeaders()]).then(function () {
      if (token !== S.rid) return;
      if (T.tab === 'earnings') loadEarningsPage();
      else loadMembersPage();
    });
  }

window.AttendanceFeatureViews['marketing-members'] = viewMarketingMembers;
