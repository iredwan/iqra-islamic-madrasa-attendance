window.AttendanceFeatureViews = window.AttendanceFeatureViews || {};
  /* ============================================================
     VIEW — স্টুডেন্ট রেজিস্ট্রেশন
     ওয়েবসাইটের রেজিস্ট্রেশন ফর্ম (index.html #regForm) থেকে Supabase-এর
     student_registrations টেবিলে জমা হওয়া ডাটা দেখা ও সম্পাদনা (admin)।
     ============================================================ */
  /* রেজিস্ট্রেশন তালিকা — সার্ভার-সাইড পেজিনেশন (প্রতি পেজে ১০০) ও ক্যাশ।
     ক্যাশ শুধু মেমোরিতে; লগইন করা ইউজার বদলালে বা ডাটা বদলালে মুছে যায়। */
  var REG_PAGE_SIZE = 100;
  var REG_CACHE_TTL = 5 * 60 * 1000;
  var REG_CACHE_USER = null;
  var regListCache = {};
  var regStatsCache = {};
  function ensureRegCacheOwner() {
    var owner = S.user ? String(S.user.id) : '';
    if (REG_CACHE_USER === owner) return;
    REG_CACHE_USER = owner;
    regListCache = {};
    regStatsCache = {};
  }
  function clearRegCache() {
    regListCache = {};
    regStatsCache = {};
  }
  function regBatchPrefKey() {
    return 'att.reg.batch.' + (S.user ? S.user.id : '');
  }

  function viewRegistrations(main, token) {
    ensureRegCacheOwner();
    var T = S.reg || (S.reg = { q: '', batch: '', page: 1, tab: 'pending' });
    if (!T.page || T.page < 1) T.page = 1;
    if (!T.batchInit) {
      T.batchInit = true;
      var savedBatch = LS.get(regBatchPrefKey());
      if (savedBatch && S.batches.some(function (b) { return b.id === savedBatch; })) T.batch = savedBatch;
      var savedTab = LS.get('reg.lastTab');
      if (savedTab === 'admitted' || savedTab === 'pending') T.tab = savedTab;
    }
    if (T.tab !== 'admitted' && T.tab !== 'pending') T.tab = 'pending';
    if (T.batch && !S.batches.some(function (b) { return b.id === T.batch; })) T.batch = '';
    /* নোটিফিকেশন থেকে এলে batch / tab / q (রেজিস্ট্রেশন আইডি) প্রয়োগ */
    var rp = takeRouteParams('registrations');
    if (rp.batch && S.batches.some(function (b) { return b.id === rp.batch; })) {
      T.batch = rp.batch;
      T.batchInit = true;
      T.page = 1;
      LS.set(regBatchPrefKey(), T.batch);
    }
    if (rp.tab === 'admitted' || rp.tab === 'pending') {
      T.tab = rp.tab;
      LS.set('reg.lastTab', T.tab);
    }
    if (rp.q) { T.q = rp.q; T.page = 1; }
    var marketing = isMarketingRole();

    /* পরিধির বার্তা সার্ভারের উত্তর অনুযায়ী বদলায় (নিচে my_registration_scope) */
    var scopeNote = h('p', { style:'margin:0;color:var(--band-soft)', text: marketing
      ? 'আপনার রেফারেলের মাধ্যমে আসা রেজিস্ট্রেশনগুলো দেখা হচ্ছে…'
      : ('ওয়েবসাইটের রেজিস্ট্রেশন ফর্মে জমা হওয়া স্টুডেন্টদের তথ্য।' + (isAdmin() ? ' যেকোনো ডাটা সম্পাদনা করা যায়।' : '')) });

    main.appendChild(band('স্টুডেন্ট রেজিস্ট্রেশন',
      scopeNote,
      h('label', { class:'field-label', text:'ব্যাচ' }),
      S.batches.length
        ? batchSelect(T.batch, function (v) {
            T.batch = v || '';
            T.page = 1;
            LS.set(regBatchPrefKey(), T.batch);
            loadPage();
          }, true)
        : h('div', { class:'select-wrap', style:'flex:1;align-self:center;color:var(--band-soft)', text:'কোনো ব্যাচ নেই' })));

    var content = h('div', { class:'content' });
    main.appendChild(content);

    var listBox = h('div');
    var countEl = h('span', { class:'count', text:'…' });
    var statsEl = h('div', { class:'reg-stats' });
    var batchInfo = h('div', { class:'muted-box reg-batch-line', text:'রেজিস্ট্রেশনের অবস্থা দেখা হচ্ছে…' });
    var tabPendingBtn = h('button', {
      type:'button', class:'adm-tab', 'aria-pressed':'false', text:'ভর্তি বাকি',
      onclick: function () { setTab('pending'); }
    });
    var tabAdmittedBtn = h('button', {
      type:'button', class:'adm-tab', 'aria-pressed':'false', text:'ভর্তি হয়েছে',
      onclick: function () { setTab('admitted'); }
    });
    var tabsBar = h('div', { class:'adm-tabbar', role:'tablist', 'aria-label':'রেজিস্ট্রেশন তালিকা' },
      tabPendingBtn, tabAdmittedBtn);
    var tabPanel = h('div', { class:'adm-tab-panel', role:'tabpanel' });
    function paintTab() {
      var tabs = [
        { key:'pending', btn:tabPendingBtn, label:'ভর্তি বাকি' },
        { key:'admitted', btn:tabAdmittedBtn, label:'ভর্তি হয়েছে' }
      ];
      tabs.forEach(function (t) {
        var on = T.tab === t.key;
        t.btn.classList.toggle('on', on);
        t.btn.setAttribute('aria-pressed', on ? 'true' : 'false');
        if (on) tabPanel.setAttribute('aria-label', t.label);
      });
    }
    function setTab(tab) {
      T.tab = tab === 'admitted' ? 'admitted' : 'pending';
      T.page = 1;
      LS.set('reg.lastTab', T.tab);
      paintTab();
      loadPage();
    }
    var searchTimer = null;
    var search = searchInput({
      placeholder:'নাম, রেজিস্ট্রেশন আইডি, ফোন বা রেফারেল দিয়ে খুঁজুন',
      value:T.q,
      onInput: function (v) {
        T.q = v;
        T.page = 1;
        if (searchTimer) clearTimeout(searchTimer);
        searchTimer = setTimeout(function () { searchTimer = null; loadPage(); }, 350);
      }
    });

    content.appendChild(countHeading('রেজিস্ট্রেশন তালিকা', countEl,
      h('button', {
        type:'button', class:'btn small', title:'নতুন রেজিস্ট্রেশন যোগ করুন',
        'aria-label':'নতুন রেজিস্ট্রেশন যোগ করুন',
        onclick: function () { openNewRegistrationForm(); }
      }, ico('plus'), 'নতুন')));
    content.appendChild(statsEl);
    content.appendChild(tabsBar);
    tabPanel.appendChild(h('div', { style:'margin:0 0 12px' }, batchInfo));
    tabPanel.appendChild(h('div', { style:'margin-bottom:12px' }, search));
    tabPanel.appendChild(listBox);
    var pagerEl = h('div', { class:'reg-pager', hidden:'' });
    tabPanel.appendChild(pagerEl);
    content.appendChild(tabPanel);
    paintTab();

    var rows = [];
    var totalCount = 0;
    var totalPages = 1;
    var loaded = false;
    var reqSeq = 0;
    var statsSeq = 0;
    var openBatchId = null;
    var scopeCodes = [];
    var scopeLoaded = !marketing;
    var scopePromise = null;
    var statsData = { total: null, admitted: null };

    /* সার্ভার-নির্ধারিত পরিধি (all / team / own / none) — ফ্রন্টএন্ড অনুমান করে না */
    function marketingScopeText(scope) {
      if (scope === 'team') return 'আপনার রেফারেল ও আপনার টিম মেম্বারদের রেফারেলের মাধ্যমে যারা যুক্ত হয়েছে তাদের রেজিস্ট্রেশন (শুধু দেখা যায়)।';
      if (scope === 'own') return 'শুধু আপনার রেফারেল কোডের মাধ্যমে যারা যুক্ত হয়েছে তাদের রেজিস্ট্রেশন (শুধু দেখা যায়)।';
      return 'আপনার মার্কেটিং প্রোফাইল পাওয়া যায়নি — রেজিস্ট্রেশন দেখা যাচ্ছে না।';
    }

    function renderStats() {
      statsEl.textContent = '';
      var total = statsData.total;
      var admitted = statsData.admitted;
      var pending = (total != null && admitted != null) ? (total - admitted) : null;
      function val(v) { return v == null ? '…' : bnDigits(String(v)); }
      statsEl.appendChild(h('div', { class:'reg-stat' },
        h('b', { text: val(total) }), h('span', { text:'মোট রেজিস্ট্রেশন' })));
      statsEl.appendChild(h('div', { class:'reg-stat ok' },
        h('b', { text: val(admitted) }), h('span', { text:'ভর্তি হয়েছে' })));
      statsEl.appendChild(h('div', { class:'reg-stat' },
        h('b', { text: val(pending) }), h('span', { text:'ভর্তি বাকি' })));
    }

    /* tel:/wa.me লিংক — সংরক্ষিত "+8801712345678 BD" ধাঁচের মান থেকেও
       শুধু ডিজিট ও দেশের কোড বের করে সঠিক ডায়ালার/WhatsApp লিংক বানায় */
    function phoneLinkParts(v) {
      var s = enDigits(String(v == null ? '' : v)).trim();
      var d = s.replace(/[^0-9]/g, '');
      var plus = s.charAt(0) === '+';
      if (d.indexOf('00') === 0) { d = d.slice(2); plus = true; }
      return { digits: d, plus: plus };
    }
    function telHref(v) {
      var p = phoneLinkParts(v);
      return p.digits ? 'tel:' + (p.plus ? '+' : '') + p.digits : '';
    }
    function whatsappHref(v) {
      var d = phoneLinkParts(v).digits;
      if (!d) return '';
      if (d.indexOf('880') !== 0) {
        if (d.charAt(0) === '0') d = '88' + d;
        else if (d.length === 10 && d.charAt(0) === '1') d = '880' + d;
      }
      return 'https://wa.me/' + d;
    }

    function renderList() {
      countEl.textContent = loaded ? bnDigits(String(totalCount)) : '…';
      listBox.textContent = '';

      if (!loaded) { listBox.appendChild(loader('রেজিস্ট্রেশন লোড হচ্ছে…')); return; }
      if (marketing && !scopeCodes.length) {
        listBox.appendChild(emptyState('আপনার রেফারেল কোডে এখনো কোনো রেজিস্ট্রেশন আসেনি।'));
        return;
      }
      if (!totalCount) {
        listBox.appendChild(emptyState(enDigits(String(T.q || '')).trim()
          ? 'কেউ পাওয়া যায়নি।'
          : (T.batch
              ? (T.tab === 'admitted' ? 'এই ব্যাচে ভর্তি হওয়া কোনো রেজিস্ট্রেশন নেই।' : 'এই ব্যাচে ভর্তি বাকি এমন কোনো রেজিস্ট্রেশন নেই।')
              : 'এখনো কোনো রেজিস্ট্রেশন জমা হয়নি।')));
        return;
      }
      if (!rows.length) {
        listBox.appendChild(emptyState('কেউ পাওয়া যায়নি।'));
        return;
      }

      rows.forEach(function (r) {
        /* লিস্ট ছোট রাখা — শুধু নাম + নিচে রেজিস্ট্রেশন নাম্বার; বাকি সব ভিউ-তে */
        var acts = h('div', { class:'stu-acts' });
        /* অর্ডার: ফোন → WhatsApp → ডিটেলস (eye) → সম্পাদনা → মুছে ফেলা;
           ডিটেলস বাটনটি সবসময় সম্পাদনা (edit)-এর ঠিক বাম পাশে থাকে */
        if (r.phone) {
          acts.appendChild(h('a', {
            class:'stu-action action-call', href:telHref(r.phone), title:'ফোন করুন',
            'aria-label': r.full_name + ' কে ফোন করুন: ' + r.phone
          }, ico('phone')));
        }
        if (r.whatsapp) {
          acts.appendChild(h('a', {
            class:'stu-action action-wa', href:whatsappHref(r.whatsapp),
            target:'_blank', rel:'noopener', title:'WhatsApp-এ মেসেজ করুন',
            'aria-label': r.full_name + '-এর WhatsApp চ্যাট খুলুন: ' + r.whatsapp
          }, h('img', { src:'assets/icons/whatsapp.png', alt:'', 'aria-hidden':'true' })));
        }
        acts.appendChild(h('button', {
          type:'button', class:'stu-action action-eye', title:'সব ডিটেলস দেখুন',
          'aria-label': r.full_name + ' এর সব ডিটেলস দেখুন',
          onclick: function () { openRegistrationDetails(r); }
        }, ico('eye')));
        if (isAdmin() && !r.admitted) {
          acts.appendChild(h('button', {
            type:'button', class:'stu-action action-migrate', title:'ব্যাচ মাইগ্রেশন',
            'aria-label': r.full_name + ' কে অন্য ব্যাচে মাইগ্রেট করুন',
            onclick: function () { openMigrateForm(r); }
          }, ico('layers')));
        }
        if (isAdmin()) {
          acts.appendChild(h('button', {
            type:'button', class:'stu-action action-edit', title:'সম্পাদনা',
            'aria-label': r.full_name + ' এর তথ্য সম্পাদনা করুন',
            onclick: function () { openRegistrationForm(r); }
          }, ico('edit')));
          acts.appendChild(h('button', {
            type:'button', class:'stu-action rm action-delete', title:'মুছে ফেলুন',
            'aria-label': r.full_name + ' এর রেজিস্ট্রেশন মুছে ফেলুন',
            onclick: function () { deleteRegistration(r); }
          }, ico('trash')));
        }

        /* নামের নিচে সম্পূর্ণ রেজিস্ট্রেশন আইডি — ক্লিক করলে কপি হয় */
        var regIdEl = r.reg_id
          ? h('button', {
              type:'button', class:'reg-id-copy', title:'রেজিস্ট্রেশন আইডি কপি করুন',
              'aria-label': r.full_name + ' এর রেজিস্ট্রেশন আইডি কপি করুন',
              onclick: function () { copyText(r.reg_id); }
            }, ico('copy'), r.reg_id)
          : h('span', { class:'reg-id-copy', text:'—' });
        listBox.appendChild(h('div', { class:'stu' },
          h('div', { class:'stu-info' },
            h('b', { text:r.full_name }),
            regIdEl),
          acts));
      });
    }

    /* ভিউ — একটি রেজিস্ট্রেশনের সব ডিটেলস (শেয়ার্ড confirmHost মডাল);
       admin হলে এডিট শিট খোলার বাটনও থাকে */
    function openRegistrationDetails(r) {
      var host = $('confirmHost');
      host.textContent = '';
      function detailRow(label, valueEl) {
        return h('div', { class:'reg-detail-row' }, h('span', { text:label }), valueEl);
      }
      function textVal(v) { return h('b', { text:(v == null || v === '') ? '—' : v }); }
      var details = h('div', { class:'reg-detail-list' },
        detailRow('রেজিস্ট্রেশন আইডি', r.reg_id
          ? h('button', {
              type:'button', class:'reg-id-copy', title:'রেজিস্ট্রেশন আইডি কপি করুন',
              'aria-label':'রেজিস্ট্রেশন আইডি কপি করুন',
              onclick: function () { copyText(r.reg_id); }
            }, ico('copy'), r.reg_id)
          : textVal('—')),
        detailRow('ব্যাচ', textVal(batchName(r.batch_id))),
        detailRow('ফোন নম্বর', r.phone ? contactTelLink(r.phone) : textVal('')),
        detailRow('WhatsApp', r.whatsapp ? contactWhatsAppLink(r.whatsapp) : textVal('')),
        detailRow('Facebook', r.facebook
          ? contactFacebookLink(r.facebook)
          : textVal('')),
        detailRow('প্রতিষ্ঠানে যুক্ত', textVal(r.institution)),
        detailRow('রেফার করেছেন', withReferrerName(r.referral_id)),
        detailRow('ভর্তি হয়েছে কিনা', h('span', { class:'reg-badge' + (r.admitted ? ' ok' : ' pending'), text: r.admitted ? 'ভর্তি হয়েছে' : 'ভর্তি হয়নি' })),
        detailRow('সময়', textVal(bnDigits(fmtTime(r.created_at))))
      );
      var card = h('div', { class:'modal-card registration-modal', role:'dialog', 'aria-modal':'true' },
        h('button', { type:'button', class:'modal-close', 'aria-label':'বন্ধ করুন', text:'✕', onclick: closeDetails }),
        h('h3', { text:r.full_name || 'রেজিস্ট্রেশন ডিটেলস' }),
        h('div', { class:'registration-modal-body' }, details),
        h('div', { class:'modal-actions' },
          isAdmin() && !r.admitted
            ? h('button', { type:'button', class:'btn small', text:'ব্যাচ মাইগ্রেশন', onclick: function () { closeDetails(); openMigrateForm(r); } })
            : null,
          isAdmin()
            ? h('button', { type:'button', class:'btn small', text:'সম্পাদনা', onclick: function () { closeDetails(); openRegistrationForm(r); } })
            : null,
          h('button', { type:'button', class:'btn small', text:'বন্ধ করুন', onclick: closeDetails })));
      host.appendChild(card);
      host.classList.add('open', 'registration-backdrop');
      document.body.classList.add('noscroll');
      function closeDetails() {
        document.removeEventListener('keydown', onEscDetails);
        host.classList.remove('open', 'registration-backdrop');
        host.textContent = '';
        document.body.classList.remove('noscroll');
      }
      function onEscDetails(e) { if (e.key === 'Escape') closeDetails(); }
      document.addEventListener('keydown', onEscDetails);
    }

    /* ব্যাচ মাইগ্রেশন (শুধু admin) — রেজিস্ট্রেশন নতুন ব্যাচে সরানো হয়;
       এর pending ভর্তি আবেদন থাকলে সেটিও নতুন ব্যাচে যায় */
    function openMigrateForm(r) {
      if (!isAdmin()) return;
      var feedback = formFeedback();
      var targetOptions = S.batches.map(function (b) {
        return {
          value:b.id,
          label:b.name
            + (b.registration_open ? ' (রেজিস্ট্রেশন চালু)' : '')
            + (b.admission_open ? ' (ভর্তি চালু)' : '')
        };
      });
      var targetComp = searchSelect({
        options: targetOptions,
        value: r.batch_id || (targetOptions[0] ? targetOptions[0].value : ''),
        label:'নতুন ব্যাচ',
        placeholder:'ব্যাচের নাম লিখে খুঁজুন',
        emptyText:'এই নামে কোনো ব্যাচ নেই'
      });
      var targetSel = targetComp.el;
      var SAVE_LABEL = 'মাইগ্রেট করুন';
      var saveBtn = h('button', { type:'submit', class:'btn small', text: SAVE_LABEL });
      var saveState = buttonState(saveBtn);
      var closeBtn = h('button', { type:'button', class:'btn small', text:'বন্ধ করুন' });
      var form = h('form', { class:'registration-modal-form', autocomplete:'off', novalidate:'' },
        h('div', { class:'registration-modal-body' },
          feedback.el,
          h('p', { class:'sheet-sub', text:(r.full_name || '') + ' — ' + (r.reg_id || '—') }),
          h('div', { class:'reg-detail-list', style:'margin-bottom:12px' },
            h('div', { class:'reg-detail-row' },
              h('span', { text:'বর্তমান ব্যাচ' }),
              h('b', { text: batchName(r.batch_id) }))),
          formField('নতুন ব্যাচ', targetSel),
          h('p', { class:'hint', style:'margin:-6px 0 12px', text:'মাইগ্রেশনে রেজিস্ট্রেশন নতুন ব্যাচে যাবে। এই রেজিস্ট্রেশনের পেন্ডিং ভর্তি আবেদন থাকলে সেটিও নতুন ব্যাচে যাবে।' })),
        h('div', { class:'modal-actions' }, closeBtn, saveBtn));
      form.addEventListener('submit', async function (e) {
        e.preventDefault();
        feedback.clear();
        var targetBatchId = targetComp.getValue();
        if (!targetBatchId) return feedback.show('নতুন ব্যাচ নির্বাচন করুন', targetComp.input);
        if (targetBatchId === r.batch_id) {
          return feedback.show('রেজিস্ট্রেশন আগেই এই ব্যাচেই আছে।', targetComp.input);
        }
        saveState.busy('মাইগ্রেশন হচ্ছে…');
        try {
          var res = await sb.rpc('admin_migrate_registration', {
            p_registration_id: r.id,
            p_batch_id: targetBatchId
          });
          if (res.error) throw res.error;
          var d = res.data || {};
          modal.close();
          clearRegCache();
          loadPage();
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

    /* রেজিস্ট্রেশন মুছে ফেলা (শুধু admin) — কনফার্ম ডায়ালগের পরে স্থায়ী ডিলিট */
    function deleteRegistration(r) {
      if (!isAdmin()) return;
      confirmBox('"' + r.full_name + '"-এর রেজিস্ট্রেশন (' + (r.reg_id || 'আইডি নেই') + ') স্থায়ীভাবে মুছে ফেলবেন? এটি আর ফিরে আসবে না।', 'হ্যাঁ, মুছুন', async function () {
        try {
          var res = await sb.from('student_registrations').delete().eq('id', r.id);
          if (res.error) throw res.error;
          clearRegCache();
          loadPage();
          toast('রেজিস্ট্রেশন মুছে ফেলা হয়েছে');
        } catch (e) { toastError(e); }
      });
    }

    /* সম্পূর্ণ সম্পাদনা ফর্ম — রেজিস্ট্রেশনের সব ডাটা বদলানো যায় (শুধু admin) */
    function openRegistrationForm(r) {
      if (!isAdmin()) return;
      var feedback = formFeedback();
      var SAVE_LABEL = 'সংরক্ষণ করুন';

      /* পুরনো সংরক্ষিত নাম্বার "+8801712345678 BD" ধাঁচের — দেশের ISO2 আলাদা করে
         intl-tel-input-এ শুধু নাম্বারটি দেখানো হয়, যাতে পতাকা ও দেশ ঠিক থাকে */
      function storedPhoneParts(v) {
        var s = cleanText(v || '');
        var m = s.match(/^(.*?)\s+([A-Za-z]{2})$/);
        if (m) return { number: cleanText(m[1]), country: m[2].toLowerCase() };
        return { number: s, country: 'bd' };
      }
      var phoneParts = storedPhoneParts(r.phone);
      var waParts = storedPhoneParts(r.whatsapp);

      var nameIn = h('input', { class:'text-input', type:'text', maxlength:'100', value:r.full_name || '', placeholder:'স্টুডেন্টের পূর্ণ নাম' });
      var phoneIn = h('input', { class:'text-input', type:'tel', inputmode:'tel', maxlength:'40', value:phoneParts.number, placeholder:'+8801712345678' });
      var waIn = h('input', { class:'text-input', type:'tel', inputmode:'tel', maxlength:'40', value:waParts.number, placeholder:'+8801712345678' });
      var fbIn = h('input', { class:'text-input', type:'text', maxlength:'1000', value:r.facebook || '', placeholder:'https://www.facebook.com/...' });
      var refIn = h('input', { class:'text-input', type:'text', maxlength:'100', value:r.referral_id || '', placeholder:'যেমন: iimr3305 (ঐচ্ছিক)' });

      var instSel = h('select', { class:'sel', 'aria-label':'প্রতিষ্ঠান সংক্রান্ত উত্তর' });
      ['হ্যাঁ, যুক্ত আছি', 'না, যুক্ত নেই'].forEach(function (v) {
        instSel.appendChild(h('option', { value:v, text:v, selected:r.institution === v }));
      });
      if (r.institution && ['হ্যাঁ, যুক্ত আছি', 'না, যুক্ত নেই'].indexOf(r.institution) === -1) {
        instSel.appendChild(h('option', { value:r.institution, text:r.institution, selected:true }));
      }

      var batchOptions = S.batches.map(function (b) {
        return {
          value:b.id,
          label:b.name
            + (b.admission_open ? ' (ভর্তি চালু)' : '')
            + (b.registration_open ? ' (রেজিস্ট্রেশন চালু)' : '')
        };
      });
      var batchComp = searchSelect({
        options: batchOptions,
        value: r.batch_id || (batchOptions[0] ? batchOptions[0].value : ''),
        label:'ব্যাচ',
        placeholder:'ব্যাচের নাম লিখে খুঁজুন',
        emptyText:'এই নামে কোনো ব্যাচ নেই'
      });
      var batchSel = batchComp.el;

      var admSel = h('select', { class:'sel', 'aria-label':'ভর্তি হয়েছে কিনা' });
      admSel.appendChild(h('option', { value:'no', text:'না', selected:!r.admitted }));
      admSel.appendChild(h('option', { value:'yes', text:'হ্যাঁ', selected:!!r.admitted }));

      /* ভর্তি চালু ব্যাচ — একাধিক চালু থাকলে সর্বশেষ তৈরি ব্যাচ (S.batches created_at অনুযায়ী সাজানো)।
         ভর্তি হয়েছে = হ্যাঁ হলে স্টুডেন্ট সরাসরি এই ব্যাচে যুক্ত হবে; এখানে সরাসরি রেজিস্ট্রেশন হয় না। */
      var admissionBatch = null;
      for (var bi = S.batches.length - 1; bi >= 0; bi--) {
        if (S.batches[bi].admission_open) { admissionBatch = S.batches[bi]; break; }
      }
      var admissionNote = h('p', { class:'hint', style:'margin:-8px 0 14px', hidden:'' });
      function syncAdmissionBatch() {
        var admittedNow = admSel.value === 'yes';
        if (admittedNow && admissionBatch) {
          batchComp.setValue(admissionBatch.id);
          batchComp.setDisabled(true);
          admissionNote.textContent = 'ভর্তি সম্পন্ন হলে স্টুডেন্ট সরাসরি "' + admissionBatch.name + '" ব্যাচে যুক্ত হবে — এই ব্যাচে ভর্তি চালু আছে।';
          admissionNote.hidden = false;
        } else {
          batchComp.setDisabled(false);
          admissionNote.hidden = true;
          admissionNote.textContent = '';
        }
      }
      admSel.addEventListener('change', syncAdmissionBatch);

      /* ফোন/WhatsApp/Facebook যাচাই শেয়ার্ড PhoneInput উইজেটে (js/phone-input.js) */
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

      var nameErr = fieldError(nameIn);
      var phoneErr = fieldError(phoneIn);
      var waErr = fieldError(waIn);
      var fbErr = fieldError(fbIn);
      function validateNameField(show) {
        var v = cleanText(nameIn.value);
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
      nameIn.addEventListener('input', function () { if (!nameErr.el.hidden) validateNameField(true); });
      nameIn.addEventListener('blur', function () { validateNameField(true); });
      phoneIn.addEventListener('blur', function () { validatePhoneField(true); });
      phoneIn.addEventListener('input', function () { if (!phoneErr.el.hidden) validatePhoneField(true); });
      phoneIn.addEventListener('countrychange', function () { if (!phoneErr.el.hidden) validatePhoneField(true); });
      waIn.addEventListener('blur', function () { validateWaField(true); });
      waIn.addEventListener('input', function () { if (!waErr.el.hidden) validateWaField(true); });
      waIn.addEventListener('countrychange', function () { if (!waErr.el.hidden) validateWaField(true); });
      fbIn.addEventListener('blur', function () { validateFbField(true); });
      fbIn.addEventListener('input', function () { if (!fbErr.el.hidden) validateFbField(true); });

      var saveBtn = h('button', { type:'submit', class:'btn small', text: SAVE_LABEL });
      var saveState = buttonState(saveBtn);
      var closeBtn2 = h('button', { type:'button', class:'btn small', text:'বন্ধ করুন' });

      var form = h('form', { class:'registration-modal-form', autocomplete:'off', novalidate:'' },
        h('div', { class:'registration-modal-body' },
          h('p', { class:'sheet-sub', text:'রেজিস্ট্রেশন আইডি: ' + (r.reg_id || '—') }),
          feedback.el,
          formField('পূর্ণ নাম', nameIn, { error:nameErr.el }),
          formField('ব্যাচ', batchSel),
          formField('ফোন নম্বর', phoneIn, { error:phoneErr.el }),
          formField('WhatsApp নম্বর', waIn, { optional:true, error:waErr.el }),
          formField('Facebook আইডি (লিংক)', fbIn, { optional:true, error:fbErr.el }),
          h('p', { class:'hint', style:'margin:-6px 0 14px', text:'উপরের দুইটি ফিল্ডের (WhatsApp / Facebook) যেকোনো একটি পূরণ করা আবশ্যক।' }),
          formField('বর্তমানে কুরআন শিখার জন্য কোনো প্রতিষ্ঠানে যুক্ত আছেন কি?', instSel, { select:true }),
          formField('রেফার করেছেন', refIn, { optional:true }),
          formField('ভর্তি হয়েছে কিনা', admSel, { select:true }),
          admissionNote),
        h('div', { class:'modal-actions' }, closeBtn2, saveBtn));

      form.addEventListener('submit', async function (e) {
        e.preventDefault();
        feedback.clear();
        /* সব ফিল্ড একসাথে যাচাই — খালি ও পূরণ করা Name/ফোন/WhatsApp/Facebook
           দুটোই নতুন রেজিস্ট্রেশন মডালের নিয়মে চেক হয় */
        var checks = [
          [validateNameField(true), nameIn],
          [validatePhoneField(true), phoneIn],
          [validateWaField(true), waIn],
          [validateFbField(true), fbIn]
        ];
        var firstBad = null;
        for (var ci = 0; ci < checks.length; ci++) {
          if (!checks[ci][0]) { firstBad = checks[ci][1]; break; }
        }
        if (firstBad) { firstBad.focus(); return; }
        /* WhatsApp নম্বর অথবা Facebook আইডি — যেকোনো একটি আবশ্যক */
        if (!cleanText(waIn.value) && !cleanText(fbIn.value)) {
          feedback.show('WhatsApp নম্বর অথবা Facebook আইডি — যেকোনো একটি অবশ্যই দিতে হবে।');
          return waIn.focus();
        }

        saveState.busy('সংরক্ষণ হচ্ছে…');
        try {
          await PhoneInput.ensureAssets();
          await PhoneInput.waitForUtils(phoneCtrl && phoneCtrl.iti);
          await PhoneInput.waitForUtils(waCtrl && waCtrl.iti);
          if (!validateNameField(true)) { saveState.idle(SAVE_LABEL); return nameIn.focus(); }
          if (!validatePhoneField(true)) { saveState.idle(SAVE_LABEL); return phoneIn.focus(); }
          if (!validateWaField(true)) { saveState.idle(SAVE_LABEL); return waIn.focus(); }
          if (!validateFbField(true)) { saveState.idle(SAVE_LABEL); return fbIn.focus(); }
          var name = cleanText(nameIn.value);
          var fbVal = cleanText(fbIn.value);
          var phoneNum = PhoneInput.number(phoneCtrl && phoneCtrl.iti) || PhoneInput.normalizeDigits(phoneIn.value);
          var phoneCc = PhoneInput.countryIso(phoneCtrl && phoneCtrl.iti);
          var waRaw = waIn.value.trim();
          var waNum = waRaw ? (PhoneInput.number(waCtrl && waCtrl.iti) || PhoneInput.normalizeDigits(waIn.value)) : '';
          var waCc = waRaw ? PhoneInput.countryIso(waCtrl && waCtrl.iti) : '';
          var payload = {
            full_name: name,
            /* নতুন রেজিস্ট্রেশনের RPC-র মতোই ক্যানোনিকাল ফরম্যাট: "+8801XXXXXXXXX BD" */
            phone: phoneNum + (phoneCc ? ' ' + phoneCc : ''),
            whatsapp: waNum ? (waNum + (waCc ? ' ' + waCc : '')) : null,
            facebook: fbVal || null,
            referral_id: cleanText(refIn.value) || null,
            institution: instSel.value,
            admitted: admSel.value === 'yes',
            batch_id: (admSel.value === 'yes' && admissionBatch)
              ? admissionBatch.id
              : (batchComp.getValue() || r.batch_id)
          };

          var res = await sb.from('student_registrations').update(payload).eq('id', r.id).select().single();
          if (res.error) throw res.error;
          modal.close();
          clearRegCache();
          loadPage();
          toast('সংরক্ষণ হয়েছে ✓');
        } catch (err) {
          feedback.show(errText(err, 'সংরক্ষণ করা যায়নি'));
          saveState.idle(SAVE_LABEL);
        }
      });

      var card = h('div', { class:'modal-card registration-modal', role:'dialog', 'aria-modal':'true' },
        h('button', { type:'button', class:'modal-close', 'aria-label':'বন্ধ করুন', text:'✕', onclick: function () { modal.close(); } }),
        h('h3', { text:'রেজিস্ট্রেশন সম্পাদনা' }),
        form);
      /* নতুন রেজিস্ট্রেশন মডালের মতোই সেন্টারড কার্ড; বন্ধে intl-tel-input ইনস্ট্যান্স ধ্বংস হয় */
      var modal = openCenteredModal(card, {
        backdropClass:'registration-backdrop',
        lockScroll:true,
        onClose: function () {
          if (phoneCtrl) phoneCtrl.destroy();
          if (waCtrl) waCtrl.destroy();
        }
      });
      syncAdmissionBatch();
      var first = modal.host.querySelector('input, select');
      if (first) { try { first.focus(); } catch (e) {} }
      /* ইনপুট DOM-এ যুক্ত হওয়ার পরেই intl-tel-input চালু — পতাকা ও দেশ-নির্বাচক নিশ্চিত */
      PhoneInput.ensureAssets().then(function (ok) {
        if (ok && modal.host.classList.contains('open')) initIntlInputs();
      });
      closeBtn2.onclick = modal.close;
    }

    /* চলমান রেজিস্ট্রেশন ব্যাচ — ফর্মের সাবমিশন কোন ব্যাচে যাবে */
    (async function () {
      try {
        var r = await withRetry(function () { return sb.rpc('registration_open_batch'); });
        if (r.error) throw r.error;
        var d = r.data || {};
        if (token !== S.rid) return;
        openBatchId = d.status === 'open' ? (d.batch_id || null) : null;
        batchInfo.textContent = d.status === 'open'
          ? 'চলমান রেজিস্ট্রেশন ব্যাচ: ' + d.batch_name + ' — ওয়েবসাইটের ফর্মে নতুন রেজিস্ট্রেশন এই ব্যাচে জমা হবে।'
          : 'এই মুহূর্তে কোনো ব্যাচে রেজিস্ট্রেশন চালু নেই — ব্যাচ ম্যানেজমেন্ট পেজে "রেজিস্ট্রেশন চালু" টগল দিয়ে চালু করুন।';
      } catch (e) {
        if (token !== S.rid) return;
        batchInfo.textContent = 'রেজিস্ট্রেশনের অবস্থা দেখা যায়নি।';
      }
    })();

    /* ---- সার্ভার-সাইড পেজিনেশন (১০০/পেজ), সার্চ ও ক্যাশ ---- */
    function searchParts() {
      var raw = enDigits(String(T.q || '')).trim();
      if (!raw) return null;
      var safe = raw.replace(/[(),*"%_\\+]/g, ' ').replace(/\s+/g, ' ').trim();
      if (!safe) return [];
      var parts = [
        'full_name.ilike.%' + safe + '%',
        'reg_id.ilike.%' + safe + '%',
        'referral_id.ilike.%' + safe + '%'
      ];
      var digits = raw.replace(/[^0-9]/g, '');
      if (digits) parts.push('phone.ilike.%' + digits + '%');
      return parts;
    }

    function listCacheKey() {
      var q = enDigits(String(T.q || '')).trim().toLowerCase();
      return (T.batch || 'all') + '|' + T.tab + '|' + q + '|' + T.page;
    }

    function statsCacheKey() { return T.batch || 'all'; }

    /* মার্কেটিং ভূমিকা: সার্ভারের দেওয়া কোড দিয়ে কোয়েরিতেই ছাঁকা হয় —
       মেম্বারের ক্ষেত্রে শুধু নিজের রেফারেল কোডের রেজিস্ট্রেশনই আসে। */
    function scopeOrParts() {
      if (!marketing) return [];
      return scopeCodes
        .filter(function (c) { return /^[a-z0-9._-]+$/.test(c); })
        .map(function (c) { return 'referral_id.ilike.' + c; });
    }

    function ensureScope() {
      if (!marketing || scopeLoaded) return Promise.resolve();
      if (!scopePromise) {
        scopePromise = (async function () {
          /* মার্কেটিং ভূমিকা: কোন কোডগুলো দেখা যাবে সেটি সার্ভার ঠিক করে
             (লিডারের ক্ষেত্রে নিজের + টিম মেম্বারদের কোড)। সারিগুলোও RLS-ই
             ছাঁকা দেয় — ক্লায়েন্ট শুধু সার্ভারের দেওয়া তালিকা মানে। */
          var pr = await sb.rpc('ensure_my_marketing_profile', {});
          if (pr.error) throw pr.error;
          var sr = await sb.rpc('my_registration_scope', {});
          if (sr.error) throw sr.error;
          var sd = sr.data || {};
          var codes = Array.isArray(sd.codes) ? sd.codes : [];
          scopeCodes = codes
            .map(function (c) { return String(c || '').trim().toLowerCase(); })
            .filter(function (c) { return !!c; });
          if (scopeNote) scopeNote.textContent = marketingScopeText(sd.scope);
          scopeLoaded = true;
        })();
        scopePromise.catch(function () { scopePromise = null; });
      }
      return scopePromise;
    }

    /* বর্তমান ব্যাচ (+ সার্চ) অনুযায়ী সরাসরি ডাটাবেজ থেকে এক পেজ (১০০টি) আনে */
    function fetchPage(page) {
      var batch = T.batch;
      var parts = searchParts();
      if (parts && !parts.length) return Promise.resolve({ rows: [], total: 0 });
      var from = (page - 1) * REG_PAGE_SIZE;
      var to = from + REG_PAGE_SIZE - 1;
      return withRetry(function () {
        var q = sb.from('student_registrations').select('*', { count:'exact' });
        if (batch) q = q.eq('batch_id', batch);
        q = q.eq('admitted', T.tab === 'admitted');
        var scopeParts = scopeOrParts();
        if (parts) {
          var searchOr = 'or(' + parts.join(',') + ')';
          if (scopeParts.length) q = q.or('and(' + searchOr + ',or(' + scopeParts.join(',') + '))');
          else q = q.or(searchOr);
        } else if (scopeParts.length) {
          q = q.or(scopeParts.join(','));
        }
        return q.order('created_at', { ascending: false }).order('id').range(from, to);
      }).then(function (r) {
        if (r.error) throw r.error;
        return { rows: r.data || [], total: r.count || 0 };
      });
    }

    /* সামারি সংখ্যা — বর্তমান ব্যাচের মোট ও ভর্তি হওয়া (সার্চ বাদে) */
    function loadStats() {
      if (token !== S.rid) return;
      var my = ++statsSeq;
      var key = statsCacheKey();
      if (marketing && !scopeCodes.length) {
        statsData = { total: 0, admitted: 0 };
        renderStats();
        return;
      }
      var cachedStats = regStatsCache[key];
      if (cachedStats && (Date.now() - cachedStats.at) < REG_CACHE_TTL) {
        statsData = { total: cachedStats.total, admitted: cachedStats.admitted };
        renderStats();
        return;
      }
      statsData = { total: null, admitted: null };
      renderStats();
      var batch = T.batch;
      var scopeParts = scopeOrParts();
      function countQuery(admittedOnly) {
        return withRetry(function () {
          var q = sb.from('student_registrations').select('id', { count:'exact', head:true });
          if (batch) q = q.eq('batch_id', batch);
          if (admittedOnly) q = q.eq('admitted', true);
          if (scopeParts.length) q = q.or(scopeParts.join(','));
          return q;
        });
      }
      Promise.all([countQuery(false), countQuery(true)]).then(function (res) {
        if (my !== statsSeq || token !== S.rid) return;
        if (res[0].error) throw res[0].error;
        if (res[1].error) throw res[1].error;
        var total = res[0].count || 0;
        var admitted = res[1].count || 0;
        regStatsCache[key] = { total: total, admitted: admitted, at: Date.now() };
        statsData = { total: total, admitted: admitted };
        renderStats();
      }).catch(function () {
        if (my !== statsSeq || token !== S.rid) return;
        statsData = { total: null, admitted: null };
        renderStats();
      });
    }

    function pageNumbers(page, pages) {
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

    function renderPager() {
      pagerEl.textContent = '';
      if (!loaded || totalPages <= 1) { pagerEl.hidden = true; return; }
      pagerEl.hidden = false;
      function goPage(p) {
        if (p < 1 || p > totalPages || p === T.page) return;
        T.page = p;
        loadPage();
        try { listBox.scrollIntoView({ behavior:'smooth', block:'start' }); } catch (e) {}
      }
      pagerEl.appendChild(h('button', {
        type:'button', class:'btn small', text:'আগের', disabled: T.page <= 1,
        onclick: function () { goPage(T.page - 1); }
      }));
      pageNumbers(T.page, totalPages).forEach(function (n) {
        if (n === '…') { pagerEl.appendChild(h('span', { class:'reg-pager-dots', text:'…' })); return; }
        var props = {
          type:'button', class:'btn small reg-pager-num' + (n === T.page ? ' active' : ''),
          text: bnDigits(String(n)), onclick: function () { goPage(n); }
        };
        if (n === T.page) props['aria-current'] = 'page';
        pagerEl.appendChild(h('button', props));
      });
      pagerEl.appendChild(h('button', {
        type:'button', class:'btn small', text:'পরের', disabled: T.page >= totalPages,
        onclick: function () { goPage(T.page + 1); }
      }));
      pagerEl.appendChild(h('span', {
        class:'reg-pager-info',
        text:'মোট ' + bnDigits(String(totalCount)) + ' টি — পৃষ্ঠা ' + bnDigits(String(T.page)) + ' / ' + bnDigits(String(totalPages))
      }));
    }

    async function loadPage(force) {
      if (token !== S.rid) return;
      var seq = ++reqSeq;
      var key = listCacheKey();
      var cached = !force ? regListCache[key] : null;
      if (cached && (Date.now() - cached.at) < REG_CACHE_TTL) {
        rows = cached.rows;
        totalCount = cached.total;
        totalPages = Math.max(1, Math.ceil(totalCount / REG_PAGE_SIZE));
        loaded = true;
        renderList();
        renderPager();
        loadStats();
        return;
      }
      loaded = false;
      renderList();
      renderPager();
      try {
        await ensureScope();
        if (seq !== reqSeq || token !== S.rid) return;
        if (marketing && !scopeCodes.length) {
          rows = [];
          totalCount = 0;
          totalPages = 1;
          loaded = true;
          statsData = { total: 0, admitted: 0 };
          renderStats();
          renderList();
          renderPager();
          return;
        }
        var res = await fetchPage(T.page);
        if (seq !== reqSeq || token !== S.rid) return;
        var pages = Math.max(1, Math.ceil(res.total / REG_PAGE_SIZE));
        if (T.page > pages) {
          T.page = pages;
          return loadPage();
        }
        rows = res.rows;
        totalCount = res.total;
        totalPages = pages;
        regListCache[key] = { rows: rows, total: totalCount, at: Date.now() };
        loaded = true;
        renderList();
        renderPager();
        loadStats();
      } catch (e) {
        if (seq !== reqSeq || token !== S.rid) return;
        loaded = true;
        listBox.textContent = '';
        listBox.appendChild(errorBox(e, function () { loadPage(true); }));
        pagerEl.hidden = true;
        statsData = { total: null, admitted: null };
        renderStats();
      }
    }

    renderStats();
    renderList();
    loadPage();

    /* নতুন রেজিস্ট্রেশন — এডমিনের নিজ হাতে যোগ করা (ফোনে/অফলাইনে আসা স্টুডেন্ট)।
       রেজিস্ট্রেশন আইডি (IIM-REG-#######) সংরক্ষণের সময় সার্ভারেই তৈরি হয় —
       ওয়েবসাইট ফর্মের register_student RPC-র একই sequence থেকে।
       মডালটি রেজাল্ট পেজের নম্বর-এন্ট্রি মডালের মতো সেন্টারড কার্ড (confirmHost)। */
    function openNewRegistrationForm() {
      var feedback = formFeedback();
      var nameIn = h('input', { class:'text-input', type:'text', maxlength:'100', placeholder:'স্টুডেন্টের পূর্ণ নাম' });
      var phoneIn = h('input', { class:'text-input', type:'tel', inputmode:'tel', maxlength:'40', placeholder:'+8801712345678' });
      var waIn = h('input', { class:'text-input', type:'tel', inputmode:'tel', maxlength:'40', placeholder:'+8801712345678' });
      var fbIn = h('input', { class:'text-input', type:'text', maxlength:'1000', placeholder:'https://www.facebook.com/...' });
      var refIn = h('input', { class:'text-input', type:'text', maxlength:'100', placeholder:'যেমন: iimr3305 (ঐচ্ছিক)' });

      /* ফোন/WhatsApp/Facebook যাচাই শেয়ার্ড PhoneInput উইজেটে (js/phone-input.js) */
      var phoneCtrl = null, waCtrl = null;
      function initIntlInputs() {
        try {
          phoneCtrl = PhoneInput.attach(phoneIn, { fullscreenPopup:true });
          waCtrl = PhoneInput.attach(waIn, { fullscreenPopup:true });
        } catch (e) { phoneCtrl = null; waCtrl = null; }
      }
      function isValidPhoneNum(ctrl, input) {
        var raw = input.value.trim();
        if (!raw) return false;
        return PhoneInput.isValidNumber(ctrl && ctrl.iti, ctrl && ctrl.ready, raw);
      }

      var instSel = h('select', { class:'sel', 'aria-label':'প্রতিষ্ঠান সংক্রান্ত উত্তর' });
      ['হ্যাঁ, যুক্ত আছি', 'না, যুক্ত নেই'].forEach(function (v) {
        instSel.appendChild(h('option', { value:v, text:v, selected:v === 'না, যুক্ত নেই' }));
      });

      /* চলমান রেজিস্ট্রেশনের ব্যাচ অটোমেটিক নির্বাচিত হয় — ম্যানুয়াল সিলেক্ট করার প্রয়োজন নেই;
         কোনো ব্যাচে চালু না থাকলে "রেজিস্ট্রেশন বন্ধ আছে" দেখায় ও সাবমিট বন্ধ রাখে */
      var regOpen = !!openBatchId;
      var openBatch = regOpen ? batchById(openBatchId) : null;
      var batchNote = h('div', { class:'muted-box reg-batch-note', text: regOpen
        ? 'ব্যাচ: ' + (openBatch ? openBatch.name : 'চলমান রেজিস্ট্রেশন ব্যাচ') + ' — চলমান ব্যাচটি অটোমেটিক নির্বাচিত হবে।'
        : 'রেজিস্ট্রেশন বন্ধ আছে — কোনো ব্যাচে রেজিস্ট্রেশন চালু নেই।' });

      var saveBtn = h('button', { type:'submit', class:'btn small', text: regOpen ? 'রেজিস্ট্রেশন করুন' : 'রেজিস্ট্রেশন বন্ধ আছে', disabled: !regOpen });
      var saveState = buttonState(saveBtn);
      var closeBtn2 = h('button', { type:'button', class:'btn small', text:'বন্ধ করুন' });

      var nameErr = fieldError(nameIn);
      var phoneErr = fieldError(phoneIn);
      var waErr = fieldError(waIn);
      var fbErr = fieldError(fbIn);
      function validateNameField(show) {
        var v = cleanText(nameIn.value);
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
      nameIn.addEventListener('input', function () { if (!nameErr.el.hidden) validateNameField(true); });
      nameIn.addEventListener('blur', function () { validateNameField(true); });
      phoneIn.addEventListener('blur', function () { validatePhoneField(true); });
      phoneIn.addEventListener('input', function () { if (!phoneErr.el.hidden) validatePhoneField(true); });
      phoneIn.addEventListener('countrychange', function () { if (!phoneErr.el.hidden) validatePhoneField(true); });
      waIn.addEventListener('blur', function () { validateWaField(true); });
      waIn.addEventListener('input', function () { if (!waErr.el.hidden) validateWaField(true); });
      waIn.addEventListener('countrychange', function () { if (!waErr.el.hidden) validateWaField(true); });
      fbIn.addEventListener('blur', function () { validateFbField(true); });
      fbIn.addEventListener('input', function () { if (!fbErr.el.hidden) validateFbField(true); });

      var form = h('form', { class:'registration-modal-form', autocomplete:'off', novalidate:'' },
        h('div', { class:'registration-modal-body' },
        feedback.el,
        formField('পূর্ণ নাম', nameIn, { error:nameErr.el }),
        formField('ব্যাচ', batchNote, { required:false }),
        formField('ফোন নম্বর', phoneIn, { error:phoneErr.el }),
        formField('WhatsApp নম্বর', waIn, { optional:true, error:waErr.el }),
        formField('Facebook আইডি (লিংক)', fbIn, { optional:true, error:fbErr.el }),
        h('p', { class:'hint', style:'margin:-6px 0 14px', text:'উপরের দুইটি ফিল্ডের (WhatsApp / Facebook) যেকোনো একটি পূরণ করা আবশ্যক।' }),
        formField('বর্তমানে কুরআন শিখার জন্য কোনো প্রতিষ্ঠানে যুক্ত আছেন কি?', instSel, { select:true }),
        formField('রেফার করেছেন', refIn, { optional:true })),
        h('div', { class:'modal-actions' }, closeBtn2, saveBtn));

      form.addEventListener('submit', async function (e) {
        e.preventDefault();
        feedback.clear();
        /* সব ফিল্ড একসাথে যাচাই — ভুলগুলো প্রতিটি ফিল্ডের নিচে সাথে সাথে দেখায় */
        var checks = [
          [validateNameField(true), nameIn]
        ];
        checks.push([validatePhoneField(true), phoneIn]);
        checks.push([validateWaField(true), waIn]);
        checks.push([validateFbField(true), fbIn]);
        var firstBad = null;
        for (var ci = 0; ci < checks.length; ci++) {
          if (!checks[ci][0]) { firstBad = checks[ci][1]; break; }
        }
        if (firstBad) { firstBad.focus(); return; }
        /* WhatsApp নম্বর অথবা Facebook আইডি — যেকোনো একটি আবশ্যক */
        if (!cleanText(waIn.value) && !cleanText(fbIn.value)) {
          feedback.show('WhatsApp নম্বর অথবা Facebook আইডি — যেকোনো একটি অবশ্যই দিতে হবে।');
          return waIn.focus();
        }

        saveState.busy('সংরক্ষণ হচ্ছে…');
        try {
          /* ল্যান্ডিং ফর্মের মতোই: intl-tel-input এর utils লোড হওয়ার পর
             ফোন/WhatsApp/Facebook আবার যাচাই — ভুল হলে সরাসরি ফিল্ডের নিচে দেখায় */
          await PhoneInput.ensureAssets();
          await PhoneInput.waitForUtils(phoneCtrl && phoneCtrl.iti);
          await PhoneInput.waitForUtils(waCtrl && waCtrl.iti);
          if (!validateNameField(true)) { saveState.idle('রেজিস্ট্রেশন করুন'); return nameIn.focus(); }
          if (!validatePhoneField(true)) { saveState.idle('রেজিস্ট্রেশন করুন'); return phoneIn.focus(); }
          if (!validateWaField(true)) { saveState.idle('রেজিস্ট্রেশন করুন'); return waIn.focus(); }
          if (!validateFbField(true)) { saveState.idle('রেজিস্ট্রেশন করুন'); return fbIn.focus(); }
          var name = cleanText(nameIn.value);
          var waVal = waIn.value.trim();
          var fbVal = cleanText(fbIn.value);
          var res = await sb.rpc('admin_register_student', {
            p_batch_id: openBatchId,
            p_full_name: name,
            p_phone: PhoneInput.number(phoneCtrl && phoneCtrl.iti) || PhoneInput.normalizeDigits(phoneIn.value),
            p_phone_country: PhoneInput.countryIso(phoneCtrl && phoneCtrl.iti),
            p_whatsapp: waVal ? (PhoneInput.number(waCtrl && waCtrl.iti) || PhoneInput.normalizeDigits(waIn.value)) : '',
            p_whatsapp_country: waVal ? PhoneInput.countryIso(waCtrl && waCtrl.iti) : '',
            p_facebook: fbVal,
            p_institution: instSel.value,
            p_referral_id: cleanText(refIn.value)
          });
          if (res.error) throw res.error;
          var d = res.data || {};
          modal.close();
          clearRegCache();
          loadPage();
          toast('রেজিস্ট্রেশন হয়েছে ✓ আইডি: ' + (d.regId || '—'));
        } catch (err) {
          feedback.show(errText(err, 'রেজিস্ট্রেশন করা যায়নি'));
          saveState.idle('রেজিস্ট্রেশন করুন');
        }
      });

      var card = h('div', { class:'modal-card registration-modal', role:'dialog', 'aria-modal':'true' },
        h('button', { type:'button', class:'modal-close', 'aria-label':'বন্ধ করুন', text:'✕', onclick: function () { modal.close(); } }),
        h('h3', { text:'নতুন রেজিস্ট্রেশন' }),
        form);
      /* মডাল খোলা থাকলে শুধু তার ভেতরের বডি স্ক্রল করে; বন্ধে intl-tel-input ইনস্ট্যান্স ধ্বংস হয় */
      var modal = openCenteredModal(card, {
        backdropClass:'registration-backdrop',
        lockScroll:true,
        onClose: function () {
          if (phoneCtrl) phoneCtrl.destroy();
          if (waCtrl) waCtrl.destroy();
        }
      });
      var first = modal.host.querySelector('input, select');
      if (first) { try { first.focus(); } catch (e) {} }
      /* ইনপুট DOM-এ যুক্ত হওয়ার পরেই intl-tel-input চালু — পতাকা ও দেশ-নির্বাচক নিশ্চিত */
      PhoneInput.ensureAssets().then(function (ok) {
        if (ok && modal.host.classList.contains('open')) initIntlInputs();
      });
      closeBtn2.onclick = modal.close;
    }
  }

window.AttendanceFeatureViews.registrations = viewRegistrations;