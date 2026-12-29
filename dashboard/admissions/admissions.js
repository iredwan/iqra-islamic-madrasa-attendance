window.AttendanceFeatureViews = window.AttendanceFeatureViews || {};
  /* ============================================================
     VIEW — ভর্তি (এডমিশন)
     রেজিস্ট্রেশন থেকে ভর্তি প্রসেস (শুধু admin)। ভর্তি রেকর্ডে শিক্ষার্থীর
     সম্পূর্ণ তথ্য ও Admission ID (IIM-ADM-#######) থাকে; পেমেন্ট Received
     করলে ভর্তি সম্পন্ন হয় — students-এ admission_row_id (UUID) দিয়ে স্টুডেন্ট
     যুক্ত হয় এবং student_registrations থেকে রেজিস্ট্রেশন সারি মুছে যায়।
     ============================================================ */
  function viewAdmissions(main, token) {
    if (!isAdmin()) { go('dashboard'); return; }
    var T = S.adm || (S.adm = { q: '', batch: '' });
    var VALID_TABS = ['apply', 'pending', 'complete'];
    var savedBatch = LS.get('adm.lastBatch') || '';
    var savedTab = LS.get('adm.lastTab') || '';
    if (!batchById(T.batch)) {
      T.batch = batchById(savedBatch) ? savedBatch : (S.batches.length ? S.batches[0].id : '');
    }
    if (VALID_TABS.indexOf(T.tab) === -1) {
      T.tab = VALID_TABS.indexOf(savedTab) !== -1 ? savedTab : 'apply';
    }
    /* নোটিফিকেশন থেকে এলে batch / tab / q (Admission ID) প্রয়োগ */
    var rp = takeRouteParams('admissions');
    if (rp.batch && batchById(rp.batch)) { T.batch = rp.batch; LS.set('adm.lastBatch', T.batch); }
    if (VALID_TABS.indexOf(rp.tab) !== -1) { T.tab = rp.tab; LS.set('adm.lastTab', T.tab); }
    if (rp.q) T.q = rp.q;

    main.appendChild(band('ভর্তি (এডমিশন)',
      h('p', { style:'margin:0;color:var(--band-soft)', text:'রেজিস্ট্রেশন থেকে ভর্তি প্রসেস করুন। ভর্তি সম্পন্ন হলে স্টুডেন্ট সরাসরি ভর্তি চালু ব্যাচে যুক্ত হবে ও রেজিস্ট্রেশন তালিকা থেকে সরে যাবে।' }),
      h('label', { class:'field-label', text:'ব্যাচ' }),
      S.batches.length
        ? batchSelect(T.batch, function (v) { T.batch = v; LS.set('adm.lastBatch', v); renderStats(); renderList(); })
        : h('div', { class:'select-wrap', style:'flex:1;align-self:center;color:var(--band-soft)', text:'কোনো ব্যাচ নেই' })));

    var content = h('div', { class:'content' });
    main.appendChild(content);

    var listBox = h('div');
    var countEl = h('span', { class:'count', text:'…' });
    var statsEl = h('div', { class:'reg-stats' });
    var batchInfo = h('div', { class:'muted-box reg-batch-line', text:'ভর্তি চালু ব্যাচ দেখা হচ্ছে…' });
    var search = searchInput({
      placeholder:'নাম, রেজিস্ট্রেশন আইডি বা Admission ID দিয়ে খুঁজুন',
      value:T.q,
      onInput: function (v) { T.q = v; renderList(); }
    });

    /* দুই ট্যাব — ভর্তির আবেদনকারী ও ভর্তি বাকি; সক্রিয় ট্যাব ও তার কনটেন্ট
       একই রঙের, বাকি অংশ আলাদা রঙের */
    var tabApplyBtn = h('button', {
      type:'button', class:'adm-tab', 'aria-pressed':'false', text:'ভর্তির আবেদনকারী',
      onclick: function () { setTab('apply'); }
    });
    var tabPendingBtn = h('button', {
      type:'button', class:'adm-tab', 'aria-pressed':'false', text:'ভর্তি বাকি',
      onclick: function () { setTab('pending'); }
    });
    var tabCompleteBtn = h('button', {
      type:'button', class:'adm-tab', 'aria-pressed':'false', text:'ভর্তি সম্পন্ন',
      onclick: function () { setTab('complete'); }
    });
    var tabsBar = h('div', { class:'adm-tabbar', role:'tablist', 'aria-label':'ভর্তি তালিকা' },
      tabApplyBtn, tabPendingBtn, tabCompleteBtn);
    var tabPanel = h('div', { class:'adm-tab-panel', role:'tabpanel' });

    function paintTab() {
      var tabs = [
        { key:'apply', btn:tabApplyBtn, label:'ভর্তির আবেদনকারী' },
        { key:'pending', btn:tabPendingBtn, label:'ভর্তি বাকি' },
        { key:'complete', btn:tabCompleteBtn, label:'ভর্তি সম্পন্ন' }
      ];
      tabs.forEach(function (t) {
        var on = T.tab === t.key;
        t.btn.classList.toggle('on', on);
        t.btn.setAttribute('aria-pressed', on ? 'true' : 'false');
        if (on) tabPanel.setAttribute('aria-label', t.label);
      });
    }
    function setTab(tab) {
      T.tab = (tab === 'pending' || tab === 'complete') ? tab : 'apply';
      LS.set('adm.lastTab', T.tab);
      paintTab();
      renderList();
    }

    content.appendChild(countHeading('ভর্তি তালিকা', countEl));
    content.appendChild(statsEl);
    content.appendChild(tabsBar);
    tabPanel.appendChild(h('div', { style:'margin:0 0 12px' }, batchInfo));
    tabPanel.appendChild(h('div', { style:'margin-bottom:12px' }, search));
    tabPanel.appendChild(listBox);
    content.appendChild(tabPanel);
    paintTab();

    /* ব্যাচ + ট্যাবভিত্তিক ক্যাশ — প্রথমে ব্যাচ, তারপর শুধু সক্রিয় ট্যাবের ডাটা
       লোড হয়; অন্য ট্যাবের ডাটা খোলার আগে আনা হয় না। একবার লোড হলে ক্যাশ
       থেকে দেখানো হয়; মিউটেশনের পর ক্যাশ বাতিল হয় */
    var tabCache = {};
    var tabLoading = {};
    var tabError = {};
    var summaryCache = {};
    var summaryLoading = {};
    var admissionBatch = null;
    var cacheEpoch = 0;

    function cacheKey(tab, batchId) { return tab + '|' + (batchId || ''); }

    function admEntry(a) {
      return {
        kind:'adm', adm:a,
        name: a.full_name || '—',
        phone: a.phone || '',
        reg_id: a.reg_id || '',
        batch_id: a.batch_id || '',
        created_at: a.created_at
      };
    }
    function regEntry(r) {
      return {
        kind:'reg', reg:r,
        name: r.full_name || '—',
        phone: r.phone || '',
        reg_id: r.reg_id || '',
        batch_id: r.batch_id || '',
        created_at: r.created_at
      };
    }
    function sortEntries(list) {
      list.sort(function (a, b) {
        var ta = a.created_at ? Date.parse(a.created_at) : 0;
        var tb = b.created_at ? Date.parse(b.created_at) : 0;
        return tb - ta;
      });
      return list;
    }

    function loadAdmissionsForBatch(batchId) {
      return pagedSelect('student_admissions', '*', function (q) {
        return q
          .eq('batch_id', batchId)
          .order('created_at', { ascending: false })
          .order('id');
      });
    }
    function loadRegistrationsForBatch(batchId) {
      return pagedSelect('student_registrations', '*', function (q) {
        return q
          .eq('batch_id', batchId)
          .order('created_at', { ascending: false })
          .order('id');
      });
    }

    /* শুধু নির্দিষ্ট ব্যাচ + নির্দিষ্ট ট্যাবের ডাটা আনে */
    function fetchTabRows(tab, batchId) {
      if (tab === 'apply') {
        return loadAdmissionsForBatch(batchId).then(function (rows) {
          var list = [];
          (rows || []).forEach(function (a) {
            if (a.payment_status === 'received' || a.student_id) return;
            list.push(admEntry(a));
          });
          return sortEntries(list);
        });
      }
      return Promise.all([
        loadAdmissionsForBatch(batchId),
        loadRegistrationsForBatch(batchId)
      ]).then(function (res) {
        var admissions = res[0] || [];
        var regs = res[1] || [];
        var admByReg = {};
        admissions.forEach(function (a) {
          if (a.registration_id) admByReg[a.registration_id] = a;
        });
        var list = [];
        if (tab === 'complete') {
          admissions.forEach(function (a) {
            if (a.payment_status === 'received' || a.student_id) list.push(admEntry(a));
          });
          regs.forEach(function (r) {
            if (r.admitted && !admByReg[r.id]) list.push(regEntry(r));
          });
        } else {
          regs.forEach(function (r) {
            if (!r.admitted && !admByReg[r.id]) list.push(regEntry(r));
          });
        }
        return sortEntries(list);
      });
    }

    function ensureTabLoaded(tab) {
      var batchId = T.batch;
      if (!batchId) return;
      var key = cacheKey(tab, batchId);
      if (tabCache[key] || tabLoading[key]) return;
      var viewToken = token;
      var epoch = cacheEpoch;
      tabError[key] = null;
      tabLoading[key] = fetchTabRows(tab, batchId).then(function (rows) {
        if (viewToken !== S.rid || epoch !== cacheEpoch) return;
        tabCache[key] = rows;
      }).catch(function (err) {
        if (viewToken !== S.rid || epoch !== cacheEpoch) return;
        tabError[key] = err;
      }).then(function () {
        delete tabLoading[key];
        if (viewToken !== S.rid) return;
        renderStats();
        renderList();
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

    /* সামারি বক্সের ডাটা আলাদাভাবে শুধু নির্বাচিত ব্যাচের জন্য লোড ও ক্যাশ হয়
       (ট্যাবের তালিকা লোডের সাথে মিশে যায় না) */
    function ensureSummaryLoaded(batchId) {
      if (!batchId) return;
      if (summaryCache[batchId] || summaryLoading[batchId]) return;
      var viewToken = token;
      var epoch = cacheEpoch;
      summaryLoading[batchId] = Promise.all([
        fetchCount('student_admissions', function (q) {
          return q.eq('batch_id', batchId).eq('payment_status', 'pending');
        }),
        fetchCount('student_admissions', function (q) {
          return q.eq('batch_id', batchId).eq('payment_status', 'received');
        }),
        fetchCount('student_registrations', function (q) {
          return q.eq('batch_id', batchId).eq('admitted', false);
        }),
        fetchCount('student_registrations', function (q) {
          return q.eq('batch_id', batchId).eq('admitted', true);
        })
      ]).then(function (res) {
        if (viewToken !== S.rid || epoch !== cacheEpoch) return;
        var pendingAdmissions = res[0];
        var receivedAdmissions = res[1];
        var regNotAdmitted = res[2];
        var regAdmitted = res[3];
        var payPending = pendingAdmissions;
        var notApplied = Math.max(0, regNotAdmitted - pendingAdmissions);
        var admitted = receivedAdmissions + regAdmitted;
        summaryCache[batchId] = {
          total: payPending + notApplied + admitted,
          admitted: admitted,
          payPending: payPending,
          notApplied: notApplied
        };
      }).catch(function () {
        if (viewToken !== S.rid || epoch !== cacheEpoch) return;
        summaryCache[batchId] = { total:null, admitted:null, payPending:null, notApplied:null };
      }).then(function () {
        delete summaryLoading[batchId];
        if (viewToken !== S.rid) return;
        renderStats();
      });
    }

    function renderStats() {
      statsEl.textContent = '';
      if (T.batch) ensureSummaryLoaded(T.batch);
      var sum = summaryCache[T.batch] || null;
      var applyRows = tabCache[cacheKey('apply', T.batch)] || null;
      var pendingRows = tabCache[cacheKey('pending', T.batch)] || null;
      var completeRows = tabCache[cacheKey('complete', T.batch)] || null;
      var payPending = sum ? sum.payPending : (applyRows ? applyRows.length : null);
      var notApplied = sum ? sum.notApplied : (pendingRows ? pendingRows.length : null);
      var admitted = sum ? sum.admitted : (completeRows ? completeRows.length : null);
      var total = sum ? sum.total : ((payPending != null && notApplied != null && admitted != null)
        ? (payPending + notApplied + admitted) : null);
      function num(v) { return v == null ? '…' : bnDigits(String(v)); }
      statsEl.appendChild(h('div', { class:'reg-stat' },
        h('b', { text: num(total) }), h('span', { text:'মোট রেজিস্ট্রেশন' })));
      statsEl.appendChild(h('div', { class:'reg-stat ok' },
        h('b', { text: num(admitted) }), h('span', { text:'ভর্তি সম্পন্ন' })));
      statsEl.appendChild(h('div', { class:'reg-stat' },
        h('b', { text: num(payPending) }), h('span', { text:'পেমেন্ট বাকি' })));
      statsEl.appendChild(h('div', { class:'reg-stat' },
        h('b', { text: num(notApplied) }), h('span', { text:'ভর্তি বাকি' })));
    }

    function copyIdChip(regId, label) {
      if (!regId) return h('span', { class:'reg-id-copy', text:'—' });
      return h('button', {
        type:'button', class:'reg-id-copy', title:(label || 'আইডি') + ' কপি করুন',
        'aria-label':(label || 'আইডি') + ' কপি করুন',
        onclick: function () { copyText(regId); }
      }, ico('copy'), regId);
    }

    /* ফিল্টার ধাপ: (১) ব্যাচ অনুযায়ী আনা ডাটা → (২) সক্রিয় ট্যাবের সারি →
       (৩) সেই ট্যাবের ভেতরেই সার্চ বক্সের লেখা দিয়ে ফিল্টার */
    function filterTabBySearch(rows, q) {
      if (!q) return rows;
      var qDigits = q.replace(/[^0-9]/g, '');
      return rows.filter(function (e) {
        var adm = e.kind === 'adm' ? e.adm : null;
        var phoneDigits = enDigits(String(e.phone || '')).replace(/[^0-9]/g, '');
        return String(e.name || '').toLowerCase().indexOf(q) !== -1
          || String(e.reg_id || '').toLowerCase().indexOf(q) !== -1
          || (adm && String(adm.admission_id || '').toLowerCase().indexOf(q) !== -1)
          || (qDigits && phoneDigits.indexOf(qDigits) !== -1);
      });
    }

    function renderList() {
      var activeTab = T.tab;
      var q = enDigits(T.q).toLowerCase().trim();

      if (!T.batch) {
        countEl.textContent = '0';
        listBox.textContent = '';
        listBox.appendChild(emptyState('কোনো ব্যাচ নেই।'));
        return;
      }
      var key = cacheKey(activeTab, T.batch);
      var kindEntries = tabCache[key];
      var err = tabError[key];

      if (err) {
        countEl.textContent = '—';
        listBox.textContent = '';
        listBox.appendChild(errorBox(err, function () {
          delete tabError[key];
          renderList();
        }));
        return;
      }
      if (!kindEntries) {
        countEl.textContent = '…';
        listBox.textContent = '';
        listBox.appendChild(loader('ভর্তি তালিকা লোড হচ্ছে…'));
        ensureTabLoaded(activeTab);
        return;
      }

      var list = filterTabBySearch(kindEntries, q);
      countEl.textContent = bnDigits(String(list.length));
      listBox.textContent = '';

      if (!kindEntries.length) {
        listBox.appendChild(emptyState(activeTab === 'pending'
          ? 'ভর্তি সম্পন্ন করতে হবে এমন কোনো রেজিস্ট্রেশন নেই।'
          : activeTab === 'complete'
            ? 'এখনো কোনো ভর্তি সম্পন্ন হয়নি।'
            : 'এখনো কোনো ভর্তির আবেদন জমা হয়নি।'));
        return;
      }
      if (!list.length) {
        listBox.appendChild(emptyState('কেউ পাওয়া যায়নি।'));
        return;
      }

      list.forEach(function (e) {
        /* তালিকা সংক্ষিপ্ত — শুধু নাম ও তার নিচে Admission ID; বাকি সব eye বাটনে */
        var acts = h('div', { class:'stu-acts' });
        var idEl = null;

        if (e.kind === 'adm') {
          var adm = e.adm;
          idEl = copyIdChip(adm.admission_id, 'Admission ID');

          acts.appendChild(paymentSwitch(e, adm));
          acts.appendChild(h('button', {
            type:'button', class:'stu-action action-eye', title:'ভর্তির ডিটেলস দেখুন',
            'aria-label': e.name + '-এর ভর্তির ডিটেলস দেখুন',
            onclick: function () { openAdmissionDetails(adm); }
          }, ico('eye')));
          acts.appendChild(h('button', {
            type:'button', class:'stu-action action-migrate', title:'ব্যাচ মাইগ্রেশন',
            'aria-label': e.name + '-এর ভর্তি রেকর্ড অন্য ব্যাচে মাইগ্রেট করুন',
            onclick: function () { openMigrateForm('admission', adm, e.name); }
          }, ico('layers')));
          acts.appendChild(h('button', {
            type:'button', class:'stu-action action-edit', title:'ভর্তি রেকর্ড সম্পাদনা',
            'aria-label': e.name + '-এর ভর্তি রেকর্ড সম্পাদনা করুন',
            onclick: function () { openAdmissionForm(null, adm); }
          }, ico('edit')));
          acts.appendChild(h('button', {
            type:'button', class:'stu-action action-delete', title:'ভর্তি রেকর্ড মুছুন',
            'aria-label': e.name + '-এর ভর্তি রেকর্ড মুছে ফেলুন',
            onclick: function () { deleteAdmission(e, adm); }
          }, ico('trash')));
        } else {
          var r = e.reg;
          acts.appendChild(h('button', {
            type:'button', class:'stu-action action-eye', title:'ভর্তির ডিটেলস দেখুন',
            'aria-label': e.name + '-এর ডিটেলস দেখুন',
            onclick: function () { openPendingAdmissionDetails(r); }
          }, ico('eye')));
          acts.appendChild(h('button', {
            type:'button', class:'stu-action action-migrate', title:'ব্যাচ মাইগ্রেশন',
            'aria-label': e.name + '-এর রেজিস্ট্রেশন অন্য ব্যাচে মাইগ্রেট করুন',
            onclick: function () { openMigrateForm('registration', r, e.name); }
          }, ico('layers')));
          acts.appendChild(h('button', {
            type:'button', class:'btn small', text:'ভর্তি সম্পন্ন করুন',
            disabled: !admissionBatch,
            title: admissionBatch ? 'ভর্তি সম্পন্ন করুন' : 'কোনো ব্যাচে ভর্তি চালু নেই',
            onclick: function () { openAdmissionForm(r); }
          }));
        }

        listBox.appendChild(h('div', { class:'stu' },
          h('div', { class:'stu-info' },
            h('b', { text: e.name }),
            idEl),
          acts));
      });
    }

    /* পেমেন্ট স্ট্যাটাস সুইচ — pending ↔ received টগল */
    function paymentSwitch(e, adm) {
      var name = e.name || adm.full_name || '';
      var input = h('input', {
        type:'checkbox', role:'switch',
        checked: adm.payment_status === 'received',
        'aria-label': name + '-এর পেমেন্ট স্ট্যাটাস (Received)'
      });
      input.addEventListener('change', function () {
        var want = input.checked;
        /* কনফার্ম না হলে সুইচ আগের অবস্থায় ফিরে যাবে */
        input.checked = !want;
        if (!isAdmin()) return;
        var msg = want
          ? '"' + name + '"-এর পেমেন্ট Received হিসেবে চিহ্নিত করলে ভর্তি সম্পন্ন হবে ও স্টুডেন্ট '
            + batchName(adm.batch_id) + ' ব্যাচে যুক্ত হবে। নিশ্চিত?'
          : '"' + name + '"-এর পেমেন্ট আবার Pending করলে স্টুডেন্ট '
            + batchName(adm.batch_id) + ' ব্যাচের তালিকা থেকে সরে যাবে ও ভর্তি অসম্পন্ন হবে। নিশ্চিত?';
        confirmBox(msg, want ? 'হ্যাঁ, Received' : 'হ্যাঁ, Pending', async function () {
          try {
            var res = await sb.rpc('set_admission_payment_status', {
              p_id: adm.id, p_status: want ? 'received' : 'pending'
            });
            if (res.error) throw res.error;
            var d = res.data || {};
            toast(want
              ? 'পেমেন্ট Received — ভর্তি সম্পন্ন হয়েছে ✓ Admission ID: ' + (d.admissionId || adm.admission_id)
              : 'পেমেন্ট Pending — স্টুডেন্ট ব্যাচ থেকে সরানো হয়েছে');
            invalidateBatchStudents(d.batch_id || adm.batch_id);
            loadRows();
          } catch (e) { toastError(e); }
        });
      });
      return h('label', {
        class:'pay-switch',
        title:'পেমেন্ট স্ট্যাটাস: ' + (adm.payment_status === 'received' ? 'Received' : 'Pending')
      }, input, h('span', { class:'pay-switch-track', 'aria-hidden':'true' }));
    }

    /* ব্যাচ মাইগ্রেশন (শুধু admin) — kind 'admission' হলে ভর্তি রেকর্ড (ও
       সম্পন্ন স্টুডেন্ট নতুন রোলে) নতুন ব্যাচে যায়; kind 'registration' হলে
       রেজিস্ট্রেশন (ও এর পেন্ডিং ভর্তি আবেদন) নতুন ব্যাচে যায় */
    function openMigrateForm(kind, item, name) {
      if (!isAdmin()) return;
      var isAdm = kind === 'admission';
      var feedback = formFeedback();
      var targetOptions = S.batches.map(function (b) {
        return {
          value:b.id,
          label:b.name
            + (b.admission_open ? ' (ভর্তি চালু)' : '')
            + (b.registration_open ? ' (রেজিস্ট্রেশন চালু)' : '')
        };
      });
      var targetComp = searchSelect({
        options: targetOptions,
        value: item.batch_id || (targetOptions[0] ? targetOptions[0].value : ''),
        label:'নতুন ব্যাচ',
        placeholder:'ব্যাচের নাম লিখে খুঁজুন',
        emptyText:'এই নামে কোনো ব্যাচ নেই'
      });
      var targetSel = targetComp.el;
      var done = isAdm && (item.payment_status === 'received' || item.student_id);
      var note = isAdm
        ? (done
            ? 'মাইগ্রেশনে স্টুডেন্ট নতুন ব্যাচে নতুন রোলে যুক্ত হবে ও ভর্তি রেকর্ড নতুন ব্যাচে যাবে।'
            : 'মাইগ্রেশনে ভর্তি রেকর্ড নতুন ব্যাচে যাবে (পেমেন্ট Pending অবস্থায়ই থাকবে)।')
        : 'মাইগ্রেশনে রেজিস্ট্রেশন নতুন ব্যাচে যাবে; এর পেন্ডিং ভর্তি আবেদন থাকলে সেটিও নতুন ব্যাচে যাবে।';
      var SAVE_LABEL = 'মাইগ্রেট করুন';
      var saveBtn = h('button', { type:'submit', class:'btn small', text: SAVE_LABEL });
      var saveState = buttonState(saveBtn);
      var closeBtn = h('button', { type:'button', class:'btn small', text:'বন্ধ করুন' });
      var form = h('form', { class:'registration-modal-form', autocomplete:'off', novalidate:'' },
        h('div', { class:'registration-modal-body' },
          feedback.el,
          h('p', { class:'sheet-sub', text:(name || item.full_name || '') + ' — ' + (isAdm ? (item.admission_id || '—') : (item.reg_id || '—')) }),
          h('div', { class:'reg-detail-list', style:'margin-bottom:12px' },
            h('div', { class:'reg-detail-row' },
              h('span', { text:'বর্তমান ব্যাচ' }),
              h('b', { text: batchName(item.batch_id) }))),
          formField('নতুন ব্যাচ', targetSel),
          h('p', { class:'hint', style:'margin:-6px 0 12px', text: note })),
        h('div', { class:'modal-actions' }, closeBtn, saveBtn));
      form.addEventListener('submit', async function (e) {
        e.preventDefault();
        feedback.clear();
        var targetBatchId = targetComp.getValue();
        if (!targetBatchId) return feedback.show('নতুন ব্যাচ নির্বাচন করুন', targetComp.input);
        if (targetBatchId === item.batch_id) {
          return feedback.show(isAdm ? 'ভর্তি রেকর্ড আগেই এই ব্যাচেই আছে।' : 'রেজিস্ট্রেশন আগেই এই ব্যাচেই আছে।', targetComp.input);
        }
        saveState.busy('মাইগ্রেশন হচ্ছে…');
        try {
          var res = isAdm
            ? await sb.rpc('admin_migrate_admission', {
                p_admission_row_id: item.id,
                p_batch_id: targetBatchId
              })
            : await sb.rpc('admin_migrate_registration', {
                p_registration_id: item.id,
                p_batch_id: targetBatchId
              });
          if (res.error) throw res.error;
          var d = res.data || {};
          modal.close();
          invalidateBatchStudents(d.old_batch_id || item.batch_id);
          invalidateBatchStudents(d.batch_id);
          loadRows();
          toast(d.message || 'ব্যাচ মাইগ্রেশন সফল হয়েছে ✓');
        } catch (err) {
          feedback.show(errText(err, 'ব্যাচ মাইগ্রেশন করা যায়নি'));
          saveState.idle(SAVE_LABEL);
        }
      });
      var card = h('div', { class:'modal-card registration-modal', role:'dialog', 'aria-modal':'true' },
        h('button', { type:'button', class:'modal-close', 'aria-label':'বন্ধ করুন', text:'✕', onclick: function () { modal.close(); } }),
        h('h3', { text:'ব্যাচ মাইগ্রেশন' }),
        form);
      var modal = openCenteredModal(card, { backdropClass:'registration-backdrop', lockScroll:true });
      closeBtn.onclick = modal.close;
    }

    /* ভর্তি রেকর্ড মুছে ফেলা — received থাকলে স্টুডেন্ট ব্যাচ থেকে সরে যায় */
    function deleteAdmission(e, adm) {
      if (!isAdmin()) return;
      var name = e.name || adm.full_name || '';
      var msg = '"' + name + '"-এর ভর্তি রেকর্ড (' + adm.admission_id + ') স্থায়ীভাবে মুছে ফেলবেন?'
        + (adm.payment_status === 'received'
            ? ' স্টুডেন্ট ' + batchName(adm.batch_id) + ' ব্যাচের তালিকা থেকে সরে যাবে ও ভর্তি অসম্পন্ন হবে।'
            : '')
        + ' এটি আর ফিরে আসবে না।';
      confirmBox(msg, 'হ্যাঁ, মুছুন', async function () {
        try {
          var res = await sb.rpc('admin_delete_admission', { p_id: adm.id });
          if (res.error) throw res.error;
          var d = res.data || {};
          toast('ভর্তি রেকর্ড মুছে ফেলা হয়েছে');
          invalidateBatchStudents(d.batch_id || adm.batch_id);
          loadRows();
        } catch (e) { toastError(e); }
      });
    }

    function detailRow(label, valueEl) {
      return h('div', { class:'reg-detail-row' }, h('span', { text:label }), valueEl);
    }
    function textVal(v) { return h('b', { text:(v == null || v === '') ? '—' : String(v) }); }

    /* সব ডিটেলস মোডাল — শেয়ার্ড registration-modal (confirmHost) */
    function showDetailsModal(title, details) {
      var closeBtn = h('button', { type:'button', class:'btn small', text:'বন্ধ করুন' });
      var card = h('div', { class:'modal-card registration-modal', role:'dialog', 'aria-modal':'true' },
        h('button', { type:'button', class:'modal-close', 'aria-label':'বন্ধ করুন', text:'✕', onclick: function () { modal.close(); } }),
        h('h3', { text:title }),
        h('div', { class:'registration-modal-body' }, details),
        h('div', { class:'modal-actions' }, closeBtn));
      var modal = openCenteredModal(card, { backdropClass:'registration-backdrop', lockScroll:true });
      closeBtn.onclick = modal.close;
    }

    /* ভর্তির ডিটেলস — eye আইকনে ক্লিক করলে সব তথ্য */
    function openAdmissionDetails(adm) {
      var details = h('div', { class:'reg-detail-list' },
        detailRow('নাম', textVal(adm.full_name)),
        detailRow('Admission ID', copyIdChip(adm.admission_id, 'Admission ID')),
        detailRow('রেজিস্ট্রেশন আইডি', copyIdChip(adm.reg_id, 'রেজিস্ট্রেশন আইডি')),
        detailRow('ব্যাচ', textVal(batchName(adm.batch_id))),
        detailRow('ফোন', adm.phone ? contactTelLink(adm.phone) : textVal('')),
        detailRow('WhatsApp', adm.whatsapp ? contactWhatsAppLink(adm.whatsapp) : textVal('')),
        detailRow('Facebook', adm.facebook ? contactFacebookLink(adm.facebook) : textVal('')),
        detailRow('প্রতিষ্ঠান সংক্রান্ত উত্তর', textVal(adm.institution)),
        detailRow('রেফার করেছেন', withReferrerName(adm.referral_id)),
        detailRow('পেমেন্ট মাধ্যম', textVal(adm.payment_method + (adm.payment_method_name ? ' (' + adm.payment_method_name + ')' : ''))),
        detailRow('যে নাম্বার থেকে টাকা পাঠানো হয়েছে', textVal(adm.account_number)),
        detailRow('Trx ID', textVal(adm.trx_id)),
        detailRow('ভর্তি হাদিয়া', textVal(bnDigits(String(adm.amount)))),
        detailRow('পেমেন্ট স্ট্যাটাস', h('span', {
          class:'reg-badge' + (adm.payment_status === 'received' ? ' ok' : ''),
          text: adm.payment_status === 'received' ? 'Received' : 'Pending'
        })),
        detailRow('মতামত', textVal(adm.opinion)),
        detailRow('সময়', textVal(bnDigits(fmtTime(adm.created_at)))));
      showDetailsModal(adm.full_name || 'ভর্তির ডিটেলস', details);
    }

    /* ভর্তি বাকি রেজিস্ট্রেশনের ডিটেলস — eye আইকনে ক্লিক করলে সব তথ্য */
    function openPendingAdmissionDetails(r) {
      var details = h('div', { class:'reg-detail-list' },
        detailRow('নাম', textVal(r.full_name)),
        detailRow('রেজিস্ট্রেশন আইডি', r.reg_id
          ? h('button', {
              type:'button', class:'reg-id-copy', title:'রেজিস্ট্রেশন আইডি কপি করুন',
              'aria-label':'রেজিস্ট্রেশন আইডি কপি করুন',
              onclick: function () { copyText(r.reg_id); }
            }, ico('copy'), r.reg_id)
          : textVal('')),
        detailRow('ব্যাচ', textVal(batchName(r.batch_id))),
        detailRow('ফোন', r.phone ? contactTelLink(r.phone) : textVal('')),
        detailRow('WhatsApp', r.whatsapp ? contactWhatsAppLink(r.whatsapp) : textVal('')),
        detailRow('Facebook', r.facebook ? contactFacebookLink(r.facebook) : textVal('')),
        detailRow('প্রতিষ্ঠান সংক্রান্ত উত্তর', textVal(r.institution)),
        detailRow('রেফার করেছেন', withReferrerName(r.referral_id)),
        detailRow('ভর্তি হয়েছে কিনা', h('span', {
          class:'reg-badge' + (r.admitted ? ' ok' : ' pending'),
          text: r.admitted ? 'ভর্তি হয়েছে' : 'ভর্তি হয়নি'
        })),
        detailRow('সময়', textVal(bnDigits(fmtTime(r.created_at)))));
      showDetailsModal(r.full_name || 'ভর্তির ডিটেলস', details);
    }

    /* ভর্তি প্রসেস/সম্পাদনা মডাল — সেন্টারড কার্ড। নতুন আবেদনে ব্যাচ অটোমেটিক
       (ভর্তি চালু ব্যাচ); দুই মোডেই শিক্ষার্থীর তথ্য (নাম, ফোন, WhatsApp,
       Facebook, প্রতিষ্ঠান, রেফারেল) ও পেমেন্ট তথ্য সম্পাদনা করা যায়।
       হাদিয়ার পরিমাণ বদলালে রেফারেল কমিশন সার্ভারে নতুন পরিমাণ অনুযায়ীই
       হিসাব হয় (marketing_ledger dynamic) */
    function openAdmissionForm(r, adm) {
      if (!isAdmin()) return;
      var isEdit = !!adm;
      if (!isEdit && !admissionBatch) { toast('কোনো ব্যাচে ভর্তি চালু নেই', true); return; }
      var src = isEdit ? adm : r;
      var name = src.full_name || '';
      var code = isEdit ? adm.admission_id : (r.reg_id || '');
      var feedback = formFeedback();
      var targetBatch = admissionBatch;

      /* পুরনো সংরক্ষিত নাম্বার "+8801712345678 BD" ধাঁচের — দেশের ISO2 আলাদা
         করে intl-tel-input-এ শুধু নাম্বারটি দেখানো হয়, যাতে পতাকা ও দেশ ঠিক থাকে */
      function storedPhoneParts(v) {
        var s = cleanText(v || '');
        var m = s.match(/^(.*?)\s+([A-Za-z]{2})$/);
        if (m) return { number: cleanText(m[1]), country: m[2].toLowerCase() };
        return { number: s, country: 'bd' };
      }
      var phoneParts = storedPhoneParts(src.phone);
      var waParts = storedPhoneParts(src.whatsapp);

      var fullNameIn = h('input', {
        class:'text-input', type:'text', maxlength:'80',
        value: src.full_name || '',
        placeholder:'স্টুডেন্টের পূর্ণ নাম'
      });
      var phoneIn = h('input', {
        class:'text-input', type:'tel', inputmode:'tel', maxlength:'40',
        value: phoneParts.number, placeholder:'+8801712345678'
      });
      var waIn = h('input', {
        class:'text-input', type:'tel', inputmode:'tel', maxlength:'40',
        value: waParts.number, placeholder:'+8801712345678'
      });
      var fbIn = h('input', {
        class:'text-input', type:'text', maxlength:'1000',
        value: src.facebook || '',
        placeholder:'https://www.facebook.com/...'
      });
      var refIn = h('input', {
        class:'text-input', type:'text', maxlength:'100',
        value: src.referral_id || '',
        placeholder:'যেমন: iimr3305 (ঐচ্ছিক)'
      });
      var instSel = h('select', { class:'sel', 'aria-label':'প্রতিষ্ঠান সংক্রান্ত উত্তর' });
      if (src.institution == null || src.institution === '') {
        instSel.appendChild(h('option', {
          value:'', text: isEdit ? '— নির্বাচন করুন —' : 'না, যুক্ত নেই',
          selected:true
        }));
      }
      ['হ্যাঁ, যুক্ত আছি', 'না, যুক্ত নেই'].forEach(function (v) {
        instSel.appendChild(h('option', {
          value:v, text:v,
          selected: src.institution ? src.institution === v : false
        }));
      });
      if (src.institution && ['হ্যাঁ, যুক্ত আছি', 'না, যুক্ত নেই'].indexOf(src.institution) === -1) {
        instSel.appendChild(h('option', { value:src.institution, text:src.institution, selected:true }));
      }
      if (!isEdit && (!src.institution || src.institution === '')) instSel.value = 'না, যুক্ত নেই';

      var paySel = h('select', { class:'sel', 'aria-label':'পেমেন্ট মাধ্যম' });
      paySel.appendChild(h('option', { value:'', text:'— পেমেন্ট মাধ্যম নির্বাচন করুন —' }));
      ['বিকাশ', 'নগদ', 'রকেট', 'অন্য'].forEach(function (m) {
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
      var payStatusSel = h('select', { class:'sel', 'aria-label':'পেমেন্ট স্ট্যাটাস' });
      payStatusSel.appendChild(h('option', { value:'pending', text:'Pending (ডিফল্ট) — পরে Received করুন', selected:true }));
      payStatusSel.appendChild(h('option', { value:'received', text:'Received — এখনই ভর্তি সম্পন্ন করুন' }));

      if (isEdit) {
        paySel.value = adm.payment_method || '';
        payNameIn.value = adm.payment_method_name || '';
        payNameField.hidden = paySel.value !== 'অন্য';
        accountIn.value = adm.account_number || '';
        trxIn.value = adm.trx_id || '';
        amountIn.value = adm.amount == null ? '' : String(Math.round(Number(adm.amount) || 0));
        opinionIn.value = adm.opinion || '';
      }

      /* ফোন/WhatsApp/Facebook — রেজিস্ট্রেশন ও স্টুডেন্ট মডালের মতোই শেয়ার্ড
         PhoneInput যাচাই (খালি ও পূরণ করা দুই অবস্থাতেই) */
      var phoneCtrl = null, waCtrl = null;
      function initIntlInputs() {
        try {
          phoneCtrl = PhoneInput.attach(phoneIn, { fullscreenPopup:true, initialCountry:phoneParts.country });
          waCtrl = PhoneInput.attach(waIn, { fullscreenPopup:true, initialCountry:waParts.country });
        } catch (e) { phoneCtrl = null; waCtrl = null; }
      }
      function isValidPhoneNum(ctrl, input) {
        var raw = input.value.trim();
        if (!raw) return false;
        return PhoneInput.isValidNumber(ctrl && ctrl.iti, ctrl && ctrl.ready, raw);
      }
      var nameErr = fieldError(fullNameIn);
      var phoneErr = fieldError(phoneIn);
      var waErr = fieldError(waIn);
      var fbErr = fieldError(fbIn);
      function validateNameField(show) {
        var v = cleanText(fullNameIn.value);
        var msg = '';
        if (!v) msg = 'নাম লিখুন।';
        else if (v.length < 3) msg = 'অনুগ্রহ করে আপনার পূর্ণ নাম লিখুন (কমপক্ষে ৩ অক্ষর)।';
        if (show || !msg || !nameErr.el.hidden) nameErr.set(msg);
        return !msg;
      }
      function validatePhoneField(show) {
        PhoneInput.prepare(phoneIn);
        var v = phoneIn.value.trim();
        var msg = '';
        if (!v) msg = 'ফোন নম্বর দিন।';
        else if (!isValidPhoneNum(phoneCtrl, phoneIn)) {
          msg = (phoneCtrl && phoneCtrl.ready) ? 'নির্বাচিত দেশ অনুযায়ী সঠিক ফোন নাম্বার দিন।' : 'সঠিক ফোন নাম্বার দিন (দেশের কোড সহ)।';
        }
        if (show || !msg || !phoneErr.el.hidden) phoneErr.set(msg);
        return !msg;
      }
      function validateWaField(show) {
        PhoneInput.prepare(waIn);
        var v = waIn.value.trim();
        var msg = '';
        if (v && !isValidPhoneNum(waCtrl, waIn)) {
          msg = (waCtrl && waCtrl.ready) ? 'নির্বাচিত দেশ অনুযায়ী সঠিক WhatsApp নাম্বার দিন।' : 'সঠিক WhatsApp নাম্বার দিন (দেশের কোড সহ)।';
        }
        if (show || !msg || !waErr.el.hidden) waErr.set(msg);
        return !msg;
      }
      function validateFbField(show) {
        var v = cleanText(fbIn.value);
        var msg = (v && !PhoneInput.FACEBOOK_URL_REGEX.test(v)) ? 'শুধুমাত্র সঠিক Facebook প্রোফাইল/আইডির লিংক দিন (facebook.com/...)।' : '';
        if (show || !msg || !fbErr.el.hidden) fbErr.set(msg);
        return !msg;
      }
      fullNameIn.addEventListener('input', function () { if (!nameErr.el.hidden) validateNameField(true); });
      fullNameIn.addEventListener('blur', function () { validateNameField(true); });
      phoneIn.addEventListener('blur', function () { validatePhoneField(true); });
      phoneIn.addEventListener('input', function () { if (!phoneErr.el.hidden) validatePhoneField(true); });
      phoneIn.addEventListener('countrychange', function () { if (!phoneErr.el.hidden) validatePhoneField(true); });
      waIn.addEventListener('blur', function () { validateWaField(true); });
      waIn.addEventListener('input', function () { if (!waErr.el.hidden) validateWaField(true); });
      waIn.addEventListener('countrychange', function () { if (!waErr.el.hidden) validateWaField(true); });
      fbIn.addEventListener('blur', function () { validateFbField(true); });
      fbIn.addEventListener('input', function () { if (!fbErr.el.hidden) validateFbField(true); });

      function commissionNote(data) {
        return data && data.referral_id && data.referral_commission != null
          ? ' রেফারেল কমিশন: ৳' + bnDigits(String(Number(data.referral_commission)))
          : '';
      }

      var SAVE_LABEL = isEdit ? 'সংরক্ষণ করুন' : 'ভর্তি সম্পন্ন করুন';
      var saveBtn = h('button', { type:'submit', class:'btn small', text: SAVE_LABEL });
      var saveState = buttonState(saveBtn);
      var closeBtn = h('button', { type:'button', class:'btn small', text:'বন্ধ করুন' });

      var form = h('form', { class:'registration-modal-form', autocomplete:'off', novalidate:'' },
        h('div', { class:'registration-modal-body' },
          feedback.el,
          h('p', { class:'sheet-sub', text:name + ' — ' + code }),
          isEdit
            ? h('div', { class:'muted-box', style:'margin-bottom:12px', text:'ভর্তি রেকর্ড ও শিক্ষার্থীর তথ্য সম্পাদনা — পেমেন্ট স্ট্যাটাস তালিকার সুইচ থেকে বদলান।' })
            : h('div', { class:'muted-box', style:'margin-bottom:12px', text:'ভর্তি চালু ব্যাচ: ' + targetBatch.name + ' — শিক্ষার্থীর তথ্য প্রয়োজনমতো সম্পাদনা করুন; পেমেন্ট Received হলে স্টুডেন্ট এই ব্যাচে যুক্ত হবে (Pending অবস্থায় ব্যাচে যাবে না)।' }),
          formField('পূর্ণ নাম', fullNameIn, { error:nameErr.el }),
          formField('ফোন নম্বর', phoneIn, { error:phoneErr.el }),
          formField('WhatsApp নম্বর', waIn, { optional:true, error:waErr.el }),
          formField('Facebook আইডি (লিংক)', fbIn, { optional:true, error:fbErr.el }),
          h('p', { class:'hint', style:'margin:-6px 0 14px', text:'উপরের দুইটি ফিল্ডের (WhatsApp / Facebook) যেকোনো একটি পূরণ করা আবশ্যক।' }),
          formField('বর্তমানে কুরআন শিখার জন্য কোনো প্রতিষ্ঠানে যুক্ত আছেন কি?', instSel, { select:true }),
          formField('রেফার করেছেন', refIn, { optional:true }),
          formField('পেমেন্ট মাধ্যম', paySel, { select:true }),
          payNameField,
          formField('যে নাম্বার থেকে টাকা পাঠিয়েছেন', accountIn),
          formField('Trx ID', trxIn, { optional:true }),
          formField('ভর্তি হাদিয়ার পরিমান', amountIn),
          h('p', { class:'hint', style:'margin:-8px 0 14px', text:'হাদিয়ার পরিমাণ বদলালে রেফারেল থাকলে রেফারকারীর শতাংশ অনুযায়ী কমিশনও নতুন পরিমাণের উপর হালনাগাদ হবে।' }),
          isEdit ? null : formField('পেমেন্ট স্ট্যাটাস', payStatusSel, { select:true }),
          formField('আপনার মতামত', opinionIn)),
        h('div', { class:'modal-actions' }, closeBtn, saveBtn));

      form.addEventListener('submit', async function (e) {
        e.preventDefault();
        feedback.clear();
        if (!validateNameField(true)) { fullNameIn.focus(); return; }
        if (!validatePhoneField(true)) { phoneIn.focus(); return; }
        if (!validateWaField(true)) { waIn.focus(); return; }
        if (!validateFbField(true)) { fbIn.focus(); return; }
        if (!cleanText(waIn.value) && !cleanText(fbIn.value)) {
          feedback.show('WhatsApp নম্বর অথবা Facebook আইডি — যেকোনো একটি অবশ্যই দিতে হবে।');
          waIn.focus();
          return;
        }
        var pay = paySel.value;
        var payName = cleanText(payNameIn.value);
        var account = enDigits(accountIn.value).replace(/[^0-9+]/g, '');
        var trx = cleanText(trxIn.value);
        var amount = Number(enDigits(amountIn.value).replace(/[^0-9]/g, ''));
        var opinion = cleanText(opinionIn.value);
        if (!pay) return feedback.show('পেমেন্ট মাধ্যম নির্বাচন করুন', paySel);
        if (pay === 'অন্য' && !payName) return feedback.show('পেমেন্ট মাধ্যমের নাম লিখুন', payNameIn);
        if (!account) return feedback.show('যে নাম্বার থেকে টাকা পাঠিয়েছেন তা লিখুন', accountIn);
        if (!/^(?:\+?880|0)1[3-9][0-9]{8}$/.test(account)) {
          return feedback.show('সঠিক বিকাশ/অ্যাকাউন্ট নাম্বার দিন (যেমনঃ 01XXXXXXXXX)।', accountIn);
        }
        if (trx.length > 100) return feedback.show('Trx ID ১০০ অক্ষরের বেশি হতে পারবে না', trxIn);
        if (!amount || amount <= 0) return feedback.show('ভর্তি হাদিয়ার পরিমান দিন', amountIn);
        if (!opinion) return feedback.show('আপনার মতামত লিখুন', opinionIn);

        saveState.busy('সংরক্ষণ হচ্ছে…');
        try {
          var res, d;
          await PhoneInput.ensureAssets();
          if (!phoneCtrl && !waCtrl) initIntlInputs();
          await PhoneInput.waitForUtils(phoneCtrl && phoneCtrl.iti);
          await PhoneInput.waitForUtils(waCtrl && waCtrl.iti);
          if (!validateNameField(true)) { saveState.idle(SAVE_LABEL); fullNameIn.focus(); return; }
          if (!validatePhoneField(true)) { saveState.idle(SAVE_LABEL); phoneIn.focus(); return; }
          if (!validateWaField(true)) { saveState.idle(SAVE_LABEL); waIn.focus(); return; }
          if (!validateFbField(true)) { saveState.idle(SAVE_LABEL); fbIn.focus(); return; }
          var studentName = cleanText(fullNameIn.value);
          var phoneNum = PhoneInput.number(phoneCtrl && phoneCtrl.iti) || PhoneInput.normalizeDigits(phoneIn.value);
          var phoneCc = PhoneInput.countryIso(phoneCtrl && phoneCtrl.iti);
          var waRaw = waIn.value.trim();
          var waNum = waRaw ? (PhoneInput.number(waCtrl && waCtrl.iti) || PhoneInput.normalizeDigits(waIn.value)) : '';
          var waCc = waRaw ? PhoneInput.countryIso(waCtrl && waCtrl.iti) : '';
          var fbVal = cleanText(fbIn.value);
          var refVal = cleanText(refIn.value);
          if (isEdit) {
            res = await sb.rpc('admin_update_admission', {
              p_id: adm.id,
              p_payment_method: pay,
              p_payment_method_name: payName,
              p_account_number: account,
              p_trx_id: trx,
              p_amount: amount,
              p_opinion: opinion,
              p_full_name: studentName,
              p_phone: phoneNum,
              p_phone_country: phoneCc || '',
              p_whatsapp: waNum || '',
              p_whatsapp_country: waCc || '',
              p_facebook: fbVal || '',
              p_institution: instSel.value,
              p_referral_id: refVal || ''
            });
            if (res.error) throw res.error;
            d = res.data || {};
            modal.close();
            invalidateBatchStudents(adm.batch_id);
            toast('সংরক্ষণ হয়েছে ✓' + commissionNote(d));
            loadRows();
          } else {
            var payStatus = payStatusSel.value === 'received' ? 'received' : 'pending';
            res = await sb.rpc('admin_register_admission', {
              p_registration_id: r.id,
              p_payment_method: pay,
              p_payment_method_name: payName,
              p_account_number: account,
              p_trx_id: trx,
              p_amount: amount,
              p_opinion: opinion,
              p_payment_status: payStatus,
              p_full_name: studentName,
              p_phone: phoneNum,
              p_phone_country: phoneCc || '',
              p_whatsapp: waNum || '',
              p_whatsapp_country: waCc || '',
              p_facebook: fbVal || '',
              p_institution: instSel.value,
              p_referral_id: refVal || ''
            });
            if (res.error) throw res.error;
            d = res.data || {};
            modal.close();
            if ((d.payment_status || payStatus) === 'received') {
              toast('পেমেন্ট Received — ভর্তি সম্পন্ন হয়েছে ✓ Admission ID: ' + (d.admissionId || '—') + commissionNote(d));
              invalidateBatchStudents(d.batch_id || targetBatch.id);
            } else {
              toast('ভর্তি আবেদন সেভ হয়েছে — পেমেন্ট বাকি ✓ Admission ID: ' + (d.admissionId || '—') + commissionNote(d));
            }
            loadRows();
          }
        } catch (err) {
          feedback.show(errText(err, 'ভর্তি সম্পন্ন করা যায়নি'));
          saveState.idle(SAVE_LABEL);
        }
      });

      var card = h('div', { class:'modal-card registration-modal', role:'dialog', 'aria-modal':'true' },
        h('button', { type:'button', class:'modal-close', 'aria-label':'বন্ধ করুন', text:'✕', onclick: function () { modal.close(); } }),
        h('h3', { text: isEdit ? 'ভর্তি রেকর্ড সম্পাদনা' : 'ভর্তি সম্পন্ন করুন' }),
        form);
      var modal = openCenteredModal(card, {
        backdropClass:'registration-backdrop',
        lockScroll:true,
        onClose:function () {
          if (phoneCtrl) phoneCtrl.destroy();
          if (waCtrl) waCtrl.destroy();
        }
      });
      var first = modal.host.querySelector('input, select, textarea');
      if (first) { try { first.focus(); } catch (e) {} }
      PhoneInput.ensureAssets().then(function (ok) {
        if (ok && modal.host.classList.contains('open')) initIntlInputs();
      });
      closeBtn.onclick = modal.close;
    }

    /* ভর্তি হওয়া ব্যাচের স্টুডেন্ট ক্যাশ বাতিল — স্টুডেন্টস পেজ নতুন করে লোড হবে */
    function invalidateBatchStudents(batchId) {
      if (!batchId) return;
      delete S.studentBatches[batchId];
      S.students = S.students.filter(function (s) { return s.batch_id !== batchId; });
      LS.del(studentCacheKey(batchId));
      rebuildIndex();
    }

    /* ভর্তি চালু ব্যাচ — ব্যাচ ম্যানেজমেন্টের admission_open টগল থেকেই আসে */
    (async function () {
      try {
        var r = await withRetry(function () { return sb.rpc('admission_open_batch'); });
        if (r.error) throw r.error;
        var d = r.data || {};
        if (token !== S.rid) return;
        admissionBatch = (d.status === 'open' && d.batch_id)
          ? { id: d.batch_id, name: d.batch_name } : null;
        batchInfo.textContent = admissionBatch
          ? 'ভর্তি চালু ব্যাচ: ' + admissionBatch.name + ' — নতুন ভর্তি সরাসরি এই ব্যাচে যুক্ত হবে।'
          : 'এই মুহূর্তে কোনো ব্যাচে ভর্তি চালু নেই — ব্যাচ ম্যানেজমেন্ট পেজে "ভর্তি চালু" টগল দিয়ে চালু করুন।';
        renderStats();
        renderList();
      } catch (e) {
        if (token !== S.rid) return;
        batchInfo.textContent = 'ভর্তির অবস্থা দেখা যায়নি।';
      }
    })();

    renderStats();
    /* প্রথমে শুধু সক্রিয় ট্যাবের ডাটা লোড হয়; বাকি ট্যাব খোলার সময় ক্যাশ থেকে
       বা ব্যাকএন্ড থেকে আনা হয় */
    function invalidateTabs() {
      cacheEpoch++;
      tabCache = {};
      tabError = {};
      summaryCache = {};
    }

    function loadRows() {
      invalidateTabs();
      renderStats();
      renderList();
    }
    renderList();
  }

window.AttendanceFeatureViews.admissions = viewAdmissions;
