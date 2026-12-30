window.AttendanceFeatureViews = window.AttendanceFeatureViews || {};
  /* ============================================================
     VIEW — উস্তাজা (শুধু Admin)
     দুইটি ট্যাব:
       • উস্তাজা        — প্রোফাইল/রেজিস্ট্রেশন তালিকা: অনুমোদন, তথ্য সম্পাদনা ও
                         মুছে ফেলা (ustaza_profiles; লিংকড সদস্য memberships role = ustaza)।
       • মোট আয়       — প্রতিটি উস্তাজা তাঁর ব্যাচগুলো থেকে মোট কত টাকা পাবেন
                         (ভর্তি হাদিয়া + মাসিক হাদিয়া + মার্কেটিং বোনাস — সব
                         মিলিয়ে; admin_ustaza_income_list RPC)। নাম ও মাস অনুযায়ী
                         ফিল্টার করা যায়।
     ============================================================ */
  var USTAZA_MONTHS = ['জানুয়ারি', 'ফেব্রুয়ারি', 'মার্চ', 'এপ্রিল', 'মে', 'জুন', 'জুলাই', 'আগস্ট', 'সেপ্টেম্বর', 'অক্টোবর', 'নভেম্বর', 'ডিসেম্বর'];
  function viewUstaza(main, token) {
    if (!isAdmin()) { go('dashboard'); return; }

    var T = S.uz || (S.uz = {});
    if (T.tab !== 'list' && T.tab !== 'income') T.tab = 'list';
    var rp = takeRouteParams('ustaza');
    if (rp.section === 'income') T.tab = 'income';
    if (rp.month && USTAZA_MONTHS.indexOf(rp.month) !== -1) T.incMonth = rp.month;
    if (T.incMonth == null || (T.incMonth && USTAZA_MONTHS.indexOf(T.incMonth) === -1)) T.incMonth = '';
    if (T.incQ == null) T.incQ = '';
    var seq = 0;
    var profiles = [];
    main.appendChild(band('উস্তাজা',
      h('p', { style:'margin:0;color:var(--band-soft)', text:'উস্তাজার রেজিস্ট্রেশন অনুমোদন করুন, তথ্য সম্পাদনা করুন ও প্রয়োজন হলে মুছে ফেলুন (শুধু Admin)।' })));
    var content = h('div', { class:'content list-page' });
    main.appendChild(content);

    /* ---------- ট্যাব বার ---------- */
    var tabListBtn = h('button', {
      type:'button', class:'uz-tab', role:'tab', 'aria-selected':'true', text:'উস্তাজা তালিকা',
      onclick: function () { setTab('list'); }
    });
    var tabIncomeBtn = h('button', {
      type:'button', class:'uz-tab', role:'tab', 'aria-selected':'false', text:'মোট আয়',
      onclick: function () { setTab('income'); }
    });
    var tabsBar = h('div', { class:'uz-tabs', role:'tablist', 'aria-label':'উস্তাজা' },
      tabListBtn, tabIncomeBtn);
    var listPanel = h('div', { class:'uz-panel', role:'tabpanel', 'aria-label':'উস্তাজা তালিকা' });
    var incomePanel = h('div', { class:'uz-panel', role:'tabpanel', 'aria-label':'মোট আয়', hidden:'' });
    content.appendChild(h('section', { class:'uz-tabs-card' }, tabsBar, listPanel, incomePanel));

    var body = listPanel;
    var listLoaded = false;
    var incLoaded = false;
    var incLoading = false;
    var incRows = [];
    var incData = null;
    var incError = null;
    var incSeq = 0;

    function paintTabs() {
      var isList = T.tab === 'list';
      tabListBtn.classList.toggle('on', isList);
      tabIncomeBtn.classList.toggle('on', !isList);
      tabListBtn.setAttribute('aria-selected', isList ? 'true' : 'false');
      tabIncomeBtn.setAttribute('aria-selected', !isList ? 'true' : 'false');
      listPanel.hidden = !isList;
      incomePanel.hidden = isList;
    }
    function setTab(tab) {
      T.tab = tab === 'income' ? 'income' : 'list';
      paintTabs();
      if (T.tab === 'income') { if (!incLoaded && !incLoading) loadIncomeList(); }
      else if (!listLoaded) refresh();
    }

    /* ---------- মোট আয় ট্যাব ---------- */
    function uzAmtText(n) { return bnDigits(String(Math.round((Number(n) || 0) * 100) / 100)) + ' টাকা'; }
    function incStat(label, value, cls) {
      return h('div', { class:'uz-stat' + (cls ? ' ' + cls : '') },
        h('b', { text: value }), h('span', { text: label }));
    }
    var incStatsEl = h('div', { class:'uz-stats' });
    var incListBox = h('div', { class:'uz-inc-list' });
    var incCountEl = h('span', { class:'count', text:'…' });
    var incNoteEl = h('span', { class:'uz-inc-note', text:'' });

    var incMonthSel = h('select', { class:'sel', id:'uzIncomeMonth' });
    incMonthSel.appendChild(h('option', { value:'', text:'সব মাস' }));
    USTAZA_MONTHS.forEach(function (m) {
      incMonthSel.appendChild(h('option', { value:m, text:m }));
    });
    incMonthSel.value = T.incMonth || '';
    incMonthSel.addEventListener('change', function () {
      T.incMonth = incMonthSel.value || '';
      loadIncomeList();
    });
    var incSearchTimer = null;
    var incSearch = searchInput({
      placeholder:'উস্তাজার নাম দিয়ে খুঁজুন',
      value: T.incQ,
      ariaLabel:'উস্তাজার নাম দিয়ে খুঁজুন',
      onInput: function (v) {
        T.incQ = v;
        if (incSearchTimer) clearTimeout(incSearchTimer);
        incSearchTimer = setTimeout(function () { incSearchTimer = null; loadIncomeList(); }, 350);
      }
    });

    incomePanel.appendChild(h('div', { class:'section-head' },
      h('h2', {}, 'উস্তাজার মোট আয় ', incCountEl),
      incNoteEl));
    incomePanel.appendChild(h('p', { class:'hint', style:'margin:0 0 10px', text:'প্রতিটি উস্তাজা তাঁর ব্যাচগুলো থেকে যা পাবেন, সব মিলিয়ে — ভর্তি হাদিয়া (received), মাসিক হাদিয়া (যাচাইকৃত) ও মার্কেটিং বোনাস (ভর্তি চলমান ব্যাচের ভর্তি থেকে তাঁর রেফারেলের শতাংশ)। মাস নির্বাচন করলে ভর্তি চালু ব্যাচ থাকলে তবেই ভর্তি হাদিয়া ও মার্কেটিং বোনাস যোগ হয়; ভর্তি চালু না থাকলে শুধু ওই মাসের ডাটা দেখানো হয়।' }));
    incomePanel.appendChild(incStatsEl);
    incomePanel.appendChild(h('div', { class:'uz-inc-filters' },
      h('div', { class:'uz-inc-month' },
        h('label', { class:'field-label', for:'uzIncomeMonth', text:'মাস অনুযায়ী দেখুন' }),
        h('div', { class:'select-wrap' }, incMonthSel)),
      h('div', { class:'uz-inc-search' }, incSearch)));
    incomePanel.appendChild(incListBox);

    /* মাস নির্বাচিত থাকলে ভর্তি চালু ব্যাচ থাকলে তবেই ভর্তি হাদিয়া/মার্কেটিং
       বোনাস দেখানো হয়; ভর্তি চালু না থাকলে শুধু মাসের ডাটা (মাসিক হাদিয়া) */
    function incShowAdmission(d) {
      return !!(d && (!d.month || d.active_batch_open));
    }

    function renderIncomeStats() {
      incStatsEl.textContent = '';
      var d = incData || {};
      var showAdm = incShowAdmission(d);
      var monthNote = d.month ? (' · ' + d.month) : '';
      var activeNote = d.active_batch_name
        ? (' · ভর্তি চলমান ব্যাচ: ' + d.active_batch_name)
        : (d.month && !d.active_batch_open ? ' · এখন কোনো ব্যাচে ভর্তি চালু নেই' : '');
      incNoteEl.textContent = (d.total_amount != null ? uzAmtText(d.total_amount) : '…') + monthNote + activeNote;
      function amtOrDash(v) { return v == null ? '…' : uzAmtText(v); }
      incStatsEl.appendChild(incStat('সকল উস্তাজার মোট', amtOrDash(d.total_amount), 'good'));
      if (showAdm) {
        incStatsEl.appendChild(incStat('ভর্তি হাদিয়া (উস্তাজার অংশ)', amtOrDash(d.total_admission), ''));
      }
      incStatsEl.appendChild(incStat('মাসিক হাদিয়া (উস্তাজার অংশ)', amtOrDash(d.total_hadiya), ''));
      if (showAdm) {
        incStatsEl.appendChild(incStat('মার্কেটিং বোনাস' + (d.active_batch_name ? ' (' + d.active_batch_name + ')' : ''), amtOrDash(d.total_marketing), 'warn'));
      }
    }

    function renderIncome() {
      renderIncomeStats();
      incListBox.textContent = '';
      if (incLoading) {
        incCountEl.textContent = '…';
        incListBox.appendChild(loader('মোট আয়ের তালিকা লোড হচ্ছে…'));
        return;
      }
      if (incError) {
        incCountEl.textContent = '…';
        incListBox.appendChild(errorBox(incError, function () { loadIncomeList(); }));
        return;
      }
      incRows = Array.isArray(incData && incData.rows) ? incData.rows : [];
      incCountEl.textContent = bnDigits(String(incRows.length));
      if (!incRows.length) {
        incListBox.appendChild(emptyState((T.incQ || T.incMonth)
          ? 'কোনো উস্তাজা পাওয়া যায়নি।'
          : 'এখনো কোনো উস্তাজার আয়ের হিসাব নেই।'));
        return;
      }
      var list = h('div', { class:'uz-inc-items' });
      incRows.forEach(function (r) {
        var op = r.payout_operator ? payoutLabel(r.payout_operator) : '';
        var meta = [];
        if (r.payout_number) meta.push((op ? op + ': ' : '') + r.payout_number);
        var showAdm = incShowAdmission(incData);
        var breakdown = showAdm
          ? ('ভর্তি হাদিয়া: ' + uzAmtText(r.admission_earning)
            + ' · মাসিক হাদিয়া: ' + uzAmtText(r.hadiya_earning)
            + ' · মার্কেটিং: ' + uzAmtText(r.marketing_earning))
          : ('মাসিক হাদিয়া: ' + uzAmtText(r.hadiya_earning));
        if (showAdm && Number(r.marketing_active_earning) > 0 && incData && incData.active_batch_name) {
          breakdown += ' (ভর্তি চলমান ' + incData.active_batch_name + ': ' + uzAmtText(r.marketing_active_earning) + ')';
        }
        list.appendChild(h('div', { class:'member record-row uz-inc-row' },
          h('div', { class:'member-main' },
            h('b', { text: r.name || 'উস্তাজা' }),
            meta.length ? h('small', { text: meta.join(' · ') }) : null,
            h('small', { class:'uz-inc-break', text: breakdown })),
          h('div', { class:'uz-inc-amt' },
            h('b', { text: uzAmtText(r.total) }),
            h('small', { text: showAdm ? 'মোট পাবেন' : 'মাসিক হাদিয়া থেকে পাবেন' }))));
      });
      incListBox.appendChild(list);
    }

    async function loadIncomeList() {
      if (token !== S.rid) return;
      var s = ++incSeq;
      incLoading = true;
      incError = null;
      renderIncome();
      try {
        var r = await withRetry(function () {
          return sb.rpc('admin_ustaza_income_list', {
            p_month: T.incMonth || '',
            p_search: cleanText(T.incQ || '')
          });
        });
        if (r.error) throw r.error;
        if (s !== incSeq || token !== S.rid) return;
        incData = r.data || {};
        incRows = Array.isArray(incData.rows) ? incData.rows : [];
        incLoading = false;
        incLoaded = true;
        incError = null;
        renderIncome();
      } catch (e) {
        if (s !== incSeq || token !== S.rid) return;
        incLoading = false;
        incLoaded = true;
        incError = e;
        incData = null;
        incRows = [];
        renderIncome();
      }
    }

    function payoutLabel(op) {
      return { bkash:'বিকাশ', nagad:'নগদ', rocket:'রকেট', bank:'ব্যাংক' }[op] || '';
    }
    /* তালিকার সারিতে বিস্তারিত (যোগ্যতা/ফোন/WhatsApp/পেআউট/জেলা-উপজেলা) দেখানো হয় না —
       শুধু 👁 (View) বাটনে চাপলে মোডালে দেখা যায়। */
    function ustazaComplete(p) {
      return !!(p && p.full_name && p.education && p.phone && p.whatsapp && p.facebook_link
        && p.payout_operator && p.payout_number && p.upazila && p.district
        && (p.payout_operator !== 'bank' || p.payout_details));
    }
    function profileOf(userId) {
      return profiles.filter(function (p) { return p.user_id && p.user_id === userId; })[0] || null;
    }

    async function refresh() {
      var my = ++seq;
      listLoaded = false;
      body.textContent = '';
      body.appendChild(loader());
      try {
        await loadMembers();
        var uz = await sb.from('ustaza_profiles').select('*')
          
          .order('created_at', { ascending: false });
        if (uz.error) throw uz.error;
        profiles = Array.isArray(uz.data) ? uz.data : [];
      } catch (e) {
        if (my !== seq) return;
        body.textContent = '';
        body.appendChild(errorBox(e, refresh));
        return;
      }
      if (my !== seq) return;
      body.textContent = '';
      listLoaded = true;
      render();
    }

    function render() {
      var memberUserIds = {};
      S.members.forEach(function (m) { memberUserIds[m.user_id] = true; });
      var ustazaMembers = S.members.filter(function (m) { return m.role === 'ustaza'; });
      var standalone = profiles.filter(function (p) { return !p.user_id || !memberUserIds[p.user_id]; });
      var rows = ustazaMembers.map(function (m) {
        return { member: m, profile: profileOf(m.user_id) };
      }).concat(standalone.map(function (p) {
        return { member: null, profile: p };
      }));
      rows.sort(function (a, b) {
        var at = (a.profile && a.profile.created_at) || (a.member && a.member.joined_at) || '';
        var bt = (b.profile && b.profile.created_at) || (b.member && b.member.joined_at) || '';
        return bt < at ? -1 : bt > at ? 1 : 0;
      });
      var pendingCount = rows.filter(function (r) { return r.profile && !r.profile.approved; }).length;

      var regLink;
      try { regLink = new URL('ustaza-register/', document.baseURI).href; } catch (e) { regLink = '../ustaza-register/'; }

      var card = h('section', { class:'card' },
        h('div', { class:'section' },
          h('div', { class:'section-head' },
            h('h2', {}, 'উস্তাজা তালিকা ', h('span', { class:'count', text: bnDigits(String(rows.length)) })),
            h('a', {
              class:'btn ghost small', href:regLink, target:'_blank', rel:'noopener noreferrer',
              title:'উস্তাজা রেজিস্ট্রেশন ফর্ম নতুন ট্যাবে খুলুন'
            }, ico('link'), 'উস্তাজা রেজিস্ট্রেশন ফর্ম')),
          h('p', { class:'hint', style:'margin:0', text: pendingCount
            ? ('অনুমোদনের অপেক্ষায় ' + bnDigits(String(pendingCount)) + 'টি প্রোফাইল আছে। অনুমোদন করলে সবুজ ব্যাজ দেখানো হবে।')
            : 'সব উস্তাজা প্রোফাইল অনুমোদিত। তথ্য সম্পাদনা করতে Edit এবং মুছতে Delete ব্যবহার করুন।' })));

      var list = h('div', { class:'section' });
      if (!rows.length) {
        list.appendChild(h('p', { class:'hint', style:'margin:0', text:'এখনো কোনো উস্তাজা নেই।' }));
      }

      rows.forEach(function (row) {
        var m = row.member;
        var p = row.profile;
        var isLinked = !!m;
        var name = (p && p.full_name) || (m && m.full_name) || 'উস্তাজা';
        var mainBox = h('div', { class:'member-main' },
          h('b', { text: name }),
          h('small', { text: (isLinked ? 'সদস্য · যোগদান: ' : 'রেজিস্ট্রেশন: ')
            + bnDigits(fmtTime(isLinked ? m.joined_at : p.created_at)) }));
        if (p) {
          if (!ustazaComplete(p)) {
            mainBox.appendChild(h('small', { class:'record-empty-note', style:'margin-top:2px', text:'প্রোফাইল অসম্পূর্ণ — Edit থেকে তথ্য পূরণ করুন।' }));
          }
        } else {
          mainBox.appendChild(h('small', { class:'record-empty-note', style:'margin-top:2px', text:'উস্তাজা প্রোফাইল নেই — Edit থেকে তথ্য যোগ করুন।' }));
        }

        var badges = [];
        if (p) {
          badges.push(h('span', { class:'badge ' + (p.approved ? 'green' : 'amber'), text: p.approved ? 'অনুমোদিত' : 'অপেক্ষমাণ' }));
        } else {
          badges.push(h('span', { class:'badge gray', text:'প্রোফাইল নেই' }));
        }
        if (!isLinked) badges.push(h('span', { class:'badge gray', text:'অ্যাকাউন্ট নেই' }));

        var actions = [];
        if (p && !p.approved) {
          actions.push(h('button', {
            type:'button', class:'btn ghost small',
            title:'প্রোফাইল অনুমোদন করুন', 'aria-label': name + '-এর প্রোফাইল অনুমোদন করুন',
            onclick: function () { approveProfile(p, name); }
          }, ico('tick'), ' অনুমোদন'));
        }
        actions.push(h('button', {
          type:'button', class:'stu-action action-eye', title:'উস্তাজার তথ্য দেখুন',
          'aria-label': name + '-এর তথ্য দেখুন',
          onclick: function () { openUstazaView(row, name); }
        }, ico('eye')));
        actions.push(h('button', {
          type:'button', class:'stu-action action-edit', title:'তথ্য সম্পাদনা',
          'aria-label': name + '-এর তথ্য সম্পাদনা করুন',
          onclick: function () { openUstazaForm(m, p); }
        }, ico('edit')));
        actions.push(h('button', {
          type:'button', class:'btn action-delete small', title:'মুছে ফেলুন',
          'aria-label': name + ' মুছে ফেলুন',
          onclick: function () { deleteUstaza(row, name); }
        }, ico('trash')));

        list.appendChild(h('div', { class:'member record-row' },
          mainBox,
          h('div', { class:'record-actions' },
            h('div', { class:'record-summary' }, badges),
            h('div', { style:'display:flex;gap:4px' }, actions))));
      });
      card.appendChild(list);
      body.appendChild(card);
    }

    function approveProfile(p, name) {
      confirmBox('"' + name + '"-এর প্রোফাইল অনুমোদন করবেন?', 'হ্যাঁ, অনুমোদন করুন', async function () {
        try {
          var r = await sb.rpc('admin_set_ustaza_approved', { p_id: p.id, p_approved: true });
          if (r.error) throw r.error;
          toast('উস্তাজার প্রোফাইল অনুমোদিত হয়েছে — এখন তিনি লগইন করে ড্যাশবোর্ডে ঢুকতে পারবেন');
          refresh();
        } catch (e) { toastError(e); }
      });
    }

    function deleteUstaza(row, name) {
      var msg = row.member
        ? '"' + name + '" কে মাদ্রাসা থেকে সরিয়ে ফেলবেন? তার উস্তাজা প্রোফাইল (থাকলে) ও সদস্যপদ স্থায়ীভাবে মুছে যাবে।'
        : '"' + name + '"-এর উস্তাজা রেজিস্ট্রেশন স্থায়ীভাবে মুছে ফেলবেন? এটি আর ফিরে আসবে না।';
      confirmBox(msg, 'হ্যাঁ, মুছুন', async function () {
        try {
          if (row.profile) {
            var r = await sb.rpc('admin_delete_ustaza', { p_id: row.profile.id });
            if (r.error) throw r.error;
          }
          if (row.member) {
            var d = await sb.from('memberships').delete()
              .eq('user_id', row.member.user_id);
            if (d.error) throw d.error;
          }
          toast(row.member ? 'উস্তাজা ও সদস্যপদ মুছে ফেলা হয়েছে' : 'উস্তাজা রেজিস্ট্রেশন মুছে ফেলা হয়েছে');
          refresh();
        } catch (e) { toastError(e); }
      });
    }

    /* View — উস্তাজার সব তথ্য read-only রেজিস্ট্রেশন-স্টাইল মডালে */
    function openUstazaView(row, name) {
      var m = row.member;
      var p = row.profile;
      function val(v) { return (v == null || String(v).trim() === '') ? '—' : String(v); }
      function detailRow(label, value) {
        var content = value && value.nodeType ? value : h('b', { text: val(value) });
        return h('div', { class:'record-view-row' }, h('span', { text:label }), h('span', { class:'record-view-val' }, content));
      }
      /* পেআউট/ব্যাংক নাম্বারে ক্লিক করলে ক্লিপবোর্ডে কপি হয় */
      function copyableNumber(value) {
        var v = String(value == null ? '' : value).trim();
        if (!v) return '';
        return h('button', {
          type:'button', class:'record-copy-btn', title:'কপি করতে ক্লিক করুন',
          'aria-label': v + ' কপি করুন',
          onclick: function () { copyText(v); }
        }, h('b', { text: v }), ico('copy'));
      }
      var statusNode = p
        ? h('span', { class:'badge ' + (p.approved ? 'green' : 'amber'), text: p.approved ? 'অনুমোদিত' : 'অপেক্ষমাণ' })
        : h('span', { class:'badge gray', text:'প্রোফাইল নেই' });
      var rows = [
        detailRow('পূর্ণ নাম', (p && p.full_name) || (m && m.full_name) || name),
        detailRow('ইমেইল', p && p.email),
        detailRow('স্ট্যাটাস', statusNode),
        detailRow(m ? 'যোগদানের সময়' : 'রেজিস্ট্রেশনের সময়',
          bnDigits(fmtTime(m ? m.joined_at : (p && p.created_at)))),
        detailRow('শিক্ষাগত যোগ্যতা', p && p.education),
        detailRow('মোবাইল নাম্বার', p && p.phone ? contactTelLink(p.phone) : ''),
        detailRow('WhatsApp নাম্বার', p && p.whatsapp ? contactWhatsAppLink(p.whatsapp) : ''),
        detailRow('Facebook লিংক', p && p.facebook_link ? contactFacebookLink(p.facebook_link) : ''),
        detailRow('টাকা গ্রহণের মাধ্যম', p && p.payout_operator ? payoutLabel(p.payout_operator) : ''),
        detailRow(p && p.payout_operator === 'bank' ? 'ব্যাংক হিসাব নাম্বার' : 'পেআউট নাম্বার', p && p.payout_number ? copyableNumber(p.payout_number) : ''),
        detailRow('ব্যাংকের নাম ও শাখা', p && p.payout_details),
        detailRow('জেলা', p && p.district),
        detailRow('উপজেলা', p && p.upazila)
      ];
      var closeBtn = h('button', { type:'button', class:'btn small', text:'বন্ধ করুন' });
      var card = h('div', { class:'modal-card registration-modal', role:'dialog', 'aria-modal':'true' },
        h('button', { type:'button', class:'modal-close', 'aria-label':'বন্ধ করুন', text:'×', onclick: function () { modal.close(); } }),
        h('h3', { text:'উস্তাজার তথ্য' }),
        h('div', { class:'registration-modal-body' }, h('div', { class:'record-view-list' }, rows)),
        h('div', { class:'modal-actions' }, closeBtn));
      var modal = openCenteredModal(card, { backdropClass:'registration-backdrop', lockScroll:true });
      closeBtn.onclick = modal.close;
    }

    /* উস্তাজার সম্পূর্ণ প্রোফাইল তৈরি/সম্পাদনা (+ Admin designation) */
    function openUstazaForm(member, profile) {
      var linkedUser = member ? member.user_id : (profile ? profile.user_id : null);
      var feedback = formFeedback();
      var nameIn = h('input', { class:'text-input', type:'text', maxlength:'120', autocomplete:'off', placeholder:'NID/BRC অনুযায়ী পূর্ণ নাম', value: (profile && profile.full_name) || (member && member.full_name) || '' });
      var eduIn = h('input', { class:'text-input', type:'text', maxlength:'200', autocomplete:'off', placeholder:'যেমন: স্নাতক (আলিমা), হাফিজা, তাজবীদ কোর্স', value: (profile && profile.education) || '' });
      var phoneIn = h('input', { class:'text-input', type:'tel', inputmode:'numeric', maxlength:'20', autocomplete:'off', placeholder:'01XXXXXXXXX', value: (profile && profile.phone) || '' });
      var waIn = h('input', { class:'text-input', type:'tel', inputmode:'numeric', maxlength:'20', autocomplete:'off', placeholder:'01XXXXXXXXX', value: (profile && profile.whatsapp) || '' });
      var fbIn = h('input', { class:'text-input', type:'text', maxlength:'300', autocomplete:'off', placeholder:'https://www.facebook.com/username', value: (profile && profile.facebook_link) || '' });

      var shareField = linkedUser
        ? h('p', { class:'hint', style:'margin:4px 0 12px', text:'উস্তাজার আয়ের শতাংশ এখন “হিসাব ও খরচ” পেজ থেকে প্রধান ও সহ-উস্তাজার জন্য একসাথে ঠিক করা যায়—এখানে আলাদা শতাংশ সেট করতে হয় না।' })
        : null;

      var opSel = h('select', { class:'sel', 'aria-label':'টাকা গ্রহণের মাধ্যম' });
      [['', 'মাধ্যম নির্বাচন করুন'], ['bkash', 'বিকাশ (bKash)'], ['nagad', 'নগদ (Nagad)'], ['rocket', 'রকেট (Rocket)'], ['bank', 'ব্যাংক হিসাব (Bank)']].forEach(function (o) {
        opSel.appendChild(h('option', { value:o[0], text:o[1], selected: ((profile && profile.payout_operator) || '') === o[0] }));
      });
      var payIn = h('input', { class:'text-input', type:'tel', inputmode:'numeric', maxlength:'20', autocomplete:'off', placeholder:'01XXXXXXXXX',
        value: (profile && profile.payout_operator && profile.payout_operator !== 'bank' && profile.payout_number) || '' });
      var bankAccIn = h('input', { class:'text-input', type:'text', maxlength:'40', autocomplete:'off', placeholder:'যেমন: 0123456789012',
        value: (profile && profile.payout_operator === 'bank' && profile.payout_number) || '' });
      var bankDetailsIn = h('input', { class:'text-input', type:'text', maxlength:'200', autocomplete:'off', placeholder:'যেমন: ইসলামী ব্যাংক বাংলাদেশ, মিরপুর শাখা',
        value: (profile && profile.payout_operator === 'bank' && profile.payout_details) || '' });

      /* জেলা/উপজেলা — শেয়ার্ড BDGeo.searchPair কম্পোনেন্ট */
      var geoNote = h('p', { class:'profile-form-help', hidden:'', style:'margin:0 0 8px;color:var(--warn);font-size:.86rem', text:'জেলা/উপজেলার তালিকা লোড করা যায়নি — ইন্টারনেট সংযোগ দেখে আবার চেষ্টা করুন।' });
      var geoPair = null;
      var geoReady = false;
      if (window.BDGeo && typeof window.BDGeo.searchPair === 'function') {
        geoPair = window.BDGeo.searchPair({
          district: (profile && profile.district) || '',
          upazila: (profile && profile.upazila) || ''
        });
        geoPair.ready.then(function () { geoReady = true; }).catch(function () { geoNote.hidden = false; });
      } else {
        geoNote.hidden = false;
      }
      var districtField = geoPair ? geoPair.district : {
        el: h('input', { class:'text-input', type:'text', value: (profile && profile.district) || '', disabled:'' }),
        getValue: function () { return (profile && profile.district) || ''; }
      };
      var upazilaField = geoPair ? geoPair.upazila : {
        el: h('input', { class:'text-input', type:'text', value: (profile && profile.upazila) || '', disabled:'' }),
        getValue: function () { return (profile && profile.upazila) || ''; }
      };

      var payField = formField('মোবাইল নাম্বার (বিকাশ/নগদ/রকেট)', payIn);
      var bankAccField = formField('ব্যাংক হিসাব নাম্বার', bankAccIn);
      var bankDetailsField = formField('ব্যাংকের নাম ও শাখা', bankDetailsIn);
      function syncPayout() {
        var bank = opSel.value === 'bank';
        payField.hidden = bank;
        bankAccField.hidden = !bank;
        bankDetailsField.hidden = !bank;
      }
      opSel.addEventListener('change', syncPayout);
      syncPayout();

      var adminChk = null;
      var adminRow = null;
      if (member && member.role === 'ustaza') {
        adminChk = h('input', { type:'checkbox', id:'uzMakeAdmin' });
        adminRow = h('label', { for:'uzMakeAdmin', style:'display:flex;gap:8px;align-items:flex-start;margin:4px 0 12px;font-size:.9rem;font-weight:700' },
          adminChk,
          h('span', {}, 'এই উস্তাজাকে Admin হিসেবে designate করুন',
            h('small', { class:'hint', style:'display:block;font-weight: 300;margin-top:2px', text:'টিক দিলে সদস্যের রোল ustaza থেকে admin হয়ে যাবে এবং সে Admin প্যানেলের সব ক্ষমতা পাবে।' })));
      } else if (!linkedUser) {
        adminRow = h('p', { class:'hint', style:'margin:4px 0 12px', text:'অ্যাকাউন্ট নেই — Admin হিসেবে designate করতে আগে অ্যাকাউন্ট তৈরি হতে হবে।' });
      }

      var phoneCtrl = null, waCtrl = null, payCtrl = null;
      function initIntlInputs() {
        if (!window.PhoneInput || typeof window.intlTelInput !== 'function') return;
        try {
          phoneCtrl = PhoneInput.attach(phoneIn, { fullscreenPopup:true, placeholderFallback:'01XXXXXXXXX', initialCountry:'bd' });
          waCtrl = PhoneInput.attach(waIn, { fullscreenPopup:true, placeholderFallback:'01XXXXXXXXX', initialCountry:'bd' });
          payCtrl = PhoneInput.attach(payIn, { fullscreenPopup:true, placeholderFallback:'01XXXXXXXXX', initialCountry:'bd' });
        } catch (e) { phoneCtrl = waCtrl = payCtrl = null; }
      }
      /* যেকোনো দেশের মোবাইল/WhatsApp নাম্বার গ্রহণযোগ্য (intl-tel-input + E.164) */
      function validPhone(ctrl, input) {
        if (!input) return false;
        var raw = input.value.trim();
        if (!raw) return false;
        if (window.PhoneInput && typeof PhoneInput.prepare === 'function') PhoneInput.prepare(input);
        raw = input.value.trim();
        if (!raw) return false;
        if (window.PhoneInput && typeof PhoneInput.isValidPhone === 'function') {
          return PhoneInput.isValidPhone(ctrl && ctrl.iti, !!(ctrl && ctrl.ready), raw);
        }
        var d = (window.PhoneInput ? PhoneInput.normalizeDigits(raw) : raw.replace(/[^0-9]/g, ''));
        return d.length >= 6 && d.length <= 15;
      }
      /* বিকাশ/নগদ/রকেট নাম্বার — বাংলাদেশী মোবাইল নিয়মেই থাকে */
      function validBdPhone(ctrl, input) {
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
      /* স্টোরেজ ফরম্যাট: বাংলাদেশী হলে 01XXXXXXXXX, অন্য দেশ হলে E.164 */
      function phoneOut(ctrl, input) {
        if (!input) return '';
        if (window.PhoneInput && typeof PhoneInput.storagePhone === 'function') {
          return PhoneInput.storagePhone(ctrl && ctrl.iti, input);
        }
        if (window.PhoneInput && ctrl && ctrl.iti) return PhoneInput.number(ctrl.iti) || input.value.trim();
        return input.value.trim();
      }

      var saveBtn = h('button', { type:'submit', class:'btn small', text:'সংরক্ষণ করুন' });
      var saveState = buttonState(saveBtn);
      var closeBtn = h('button', { type:'button', class:'btn small ghost', text:'বন্ধ করুন' });

      var form = h('form', { class:'registration-modal-form', autocomplete:'off', novalidate:'' },
        h('div', { class:'registration-modal-body' },
          feedback.el,
          formField('পূর্ণ নাম (NID/BRC অনুযায়ী)', nameIn),
          formField('শিক্ষাগত যোগ্যতা', eduIn),
          formField('মোবাইল নাম্বার', phoneIn),
          formField('WhatsApp নাম্বার', waIn),
          formField('Facebook আইডি লিংক (প্রধান অ্যাকাউন্ট)', fbIn),
          formField('টাকা গ্রহণের মাধ্যম', opSel, { select:true }),
          payField,
          bankAccField,
          bankDetailsField,
          formField('জেলা', districtField.el),
          formField('উপজেলা', upazilaField.el),
          geoNote,
          shareField,
          adminRow),
        h('div', { class:'modal-actions' }, closeBtn, saveBtn));

      form.addEventListener('submit', async function (e) {
        e.preventDefault();
        feedback.clear();
        if (window.PhoneInput && PhoneInput.ensureAssets) {
          try {
            await PhoneInput.ensureAssets();
            await PhoneInput.waitForUtils(phoneCtrl && phoneCtrl.iti);
            await PhoneInput.waitForUtils(waCtrl && waCtrl.iti);
            await PhoneInput.waitForUtils(payCtrl && payCtrl.iti);
          } catch (err) {}
        }
        if (geoPair && !geoReady) {
          try { await geoPair.ready; } catch (err) {}
        }
        var name = cleanText(nameIn.value);
        var edu = cleanText(eduIn.value);
        var fb = cleanText(fbIn.value);
        var op = opSel.value;
        var upazila = cleanText(upazilaField.getValue());
        var district = cleanText(districtField.getValue());

        if (name.length < 2) return feedback.show('NID/BRC অনুযায়ী পূর্ণ নাম লিখুন (কমপক্ষে ২ অক্ষর)।', nameIn);
        if (!edu) return feedback.show('শিক্ষাগত যোগ্যতা লিখুন।', eduIn);
        if (!validPhone(phoneCtrl, phoneIn)) return feedback.show('সঠিক মোবাইল নাম্বার দিন (যেমন: 01712345678 বা +971501234567)।', phoneIn);
        if (!validPhone(waCtrl, waIn)) return feedback.show('সঠিক WhatsApp নাম্বার দিন (যেমন: 01712345678 বা +971501234567)।', waIn);
        if (!fb || !/^(https?:\/\/)?(www\.|web\.|m\.|fb\.)?facebook\.com\/(profile\.php\?id=[0-9]+|[A-Za-z0-9._-]+)(\/.*|\?.*)?$/i.test(fb)) {
          return feedback.show('সঠিক Facebook প্রোফাইল লিংক দিন (facebook.com/...)।', fbIn);
        }
        if (['bkash', 'nagad', 'rocket', 'bank'].indexOf(op) === -1) return feedback.show('টাকা গ্রহণের মাধ্যম নির্বাচন করুন।', opSel);
        var pay = '', details = '';
        if (op === 'bank') {
          pay = bankAccIn.value.trim().replace(/[^0-9A-Za-z-]/g, '');
          details = cleanText(bankDetailsIn.value);
          if (pay.length < 4 || pay.length > 40) return feedback.show('সঠিক ব্যাংক হিসাব নাম্বার দিন (৪–৪০ অক্ষর/সংখ্যা)।', bankAccIn);
          if (!details) return feedback.show('ব্যাংকের নাম ও শাখা লিখুন।', bankDetailsIn);
        } else {
          if (!validBdPhone(payCtrl, payIn)) return feedback.show('সঠিক বিকাশ/নগদ/রকেট নাম্বার দিন (যেমন: 01712345678)।', payIn);
          pay = phoneOut(payCtrl, payIn);
        }
        if (!district) return feedback.show('জেলা নির্বাচন করুন।', districtField.el);
        if (!upazila) return feedback.show('উপজেলা নির্বাচন করুন।', upazilaField.el);
        saveState.busy('সংরক্ষণ হচ্ছে…');
        try {
          var res = await sb.rpc('admin_save_ustaza', {
            p_id: profile ? profile.id : null,
            p_user_id: linkedUser,
            p_full_name: name,
            p_education: edu,
            p_phone: phoneOut(phoneCtrl, phoneIn),
            p_whatsapp: phoneOut(waCtrl, waIn),
            p_facebook_link: fb,
            p_payout_operator: op,
            p_payout_number: pay,
            p_payout_details: details,
            p_upazila: upazila,
            p_district: district,
            p_make_admin: !!(adminChk && adminChk.checked)
          });
          if (res.error) throw res.error;
          modal.close();
          toast('উস্তাজার তথ্য সংরক্ষণ হয়েছে');
          refresh();
        } catch (err) {
          feedback.show(errText(err, 'সংরক্ষণ করা যায়নি'));
          saveState.idle();
        }
      });

      var card = h('div', { class:'modal-card registration-modal', role:'dialog', 'aria-modal':'true' },
        h('button', { type:'button', class:'modal-close', 'aria-label':'বন্ধ করুন', text:'×', onclick: function () { modal.close(); } }),
        h('h3', { text:'উস্তাজা সম্পাদনা' }),
        form);
      /* ড্যাশবোর্ডের রেজিস্ট্রেশন মডালের মতোই সেন্টারড কার্ড */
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

    paintTabs();
    if (T.tab === 'income') loadIncomeList();
    else refresh();
  }

window.AttendanceFeatureViews.ustaza = viewUstaza;
