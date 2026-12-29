window.AttendanceFeatureViews = window.AttendanceFeatureViews || {};
(function () {
  'use strict';

  var calc = window.IqraResultCalc;
  var ADD_MARK_URL = '/dashboard/results/add-mark/';

  function byText(value) { return String(value == null ? '' : value).trim(); }
  function slugify(value) {
    var base = byText(value).toLowerCase()
      .normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
      .slice(0, 70);
    return base || ('exam-' + Date.now().toString(36));
  }
  function viewResults(main, token) {
    var state = { sheets: [] };
    var body = null;
    var legacySheetId = new URLSearchParams(location.search).get('sheet');
    if (legacySheetId) {
      /* পুরোনো লিংক (?sheet=…) → নতুন নম্বর এন্ট্রি পেজ */
      var legacyUrl = ADD_MARK_URL + '?sheet=' + encodeURIComponent(legacySheetId);
      history.replaceState(null, '', legacyUrl);
      go('add-mark', true);
      if (S.view !== 'add-mark') location.replace(legacyUrl);
      return;
    }
    main.appendChild(band('ফলাফল'));
    body = h('div', { class:'content' }, loader('রেজাল্ট শিট লোড হচ্ছে…'));
    main.appendChild(body);

    async function loadSheets() {
      var request = await sb.from('result_sheets')
        .select('*')
        .order('created_at', { ascending: false });
      if (request.error) throw request.error;
      state.sheets = request.data || [];
      if (state.sheets.length) {
        var ids = state.sheets.map(function (sheet) { return sheet.id; });
        var links = await sb.from('result_sheet_students')
          .select('sheet_id, students(batch_id)')
          .in('sheet_id', ids);
        if (!links.error) {
          var batchNamesBySheet = {};
          (links.data || []).forEach(function (link) {
            var batchId = link.students && link.students.batch_id;
            if (!batchId) return;
            batchNamesBySheet[link.sheet_id] = batchNamesBySheet[link.sheet_id] || {};
            batchNamesBySheet[link.sheet_id][batchId] = true;
          });
          state.sheets.forEach(function (sheet) {
            sheet.batch_names = Object.keys(batchNamesBySheet[sheet.id] || {}).map(function (batchId) {
              return batchName(batchId);
            }).filter(Boolean);
          });
        }
      }
      renderList();
    }

    function renderList() {
      if (!body) return;
      body.textContent = '';
      var toolbar = h('div', { class:'result-toolbar' },
        h('h2', { class:'result-section-title', text:'রেজাল্ট শিট' }));
      if (isAdmin()) {
        toolbar.appendChild(h('button', {
          type:'button', class:'btn small',
          onclick: openCreate
        }, ico('plus'), ' নতুন শিট'));
      }
      body.appendChild(toolbar);

      if (!state.sheets.length) {
        body.appendChild(emptyState('এখনো কোনো রেজাল্ট শিট তৈরি হয়নি।', { muted:true }));
        return;
      }

      var list = h('div', { class:'result-sheet-list' });
      state.sheets.forEach(function (sheet) {
        var badge = h('span', {
          class:'result-badge ' + (sheet.status === 'published' ? 'published' : 'draft'),
          text:sheet.status === 'published' ? 'প্রকাশিত' : 'খসড়া'
        });
        var batchNames = sheet.batch_names || [];
        list.appendChild(h('button', {
          type:'button', class:'result-sheet-card',
          onclick:function () { openSheetPage(sheet); }
        },
          h('span', { class:'result-sheet-copy' },
            h('span', { class:'result-sheet-name-line' },
              h('strong', { text:sheet.name }),
              batchNames.length ? h('span', { class:'result-sheet-batches', text:batchNames.join(' · ') }) : null),
            h('small', { text:bnDigits(fmtDate(sheet.start_date)) + ' থেকে ' + bnDigits(fmtDate(sheet.end_date)) })),
          badge));
      });
      body.appendChild(list);
    }

    async function openCreate() {
      if (!isAdmin()) return;
      await loadStudentsForBatches(S.batches.map(function (b) { return b.id; }));
      var name = h('input', { type:'text', class:'text-input', placeholder:'পরীক্ষার নাম', maxlength:'120' });
      var startF = dateField({ ariaLabel:'শুরুর তারিখ' });
      var endF = dateField({ ariaLabel:'শেষ তারিখ' });
      var behavior = h('input', { type:'number', class:'text-input', min:'0', max:'100', step:'0.5', value:'5' });
      var batchChecks = h('div', { class:'result-batch-checks' });

      S.batches.forEach(function (batch) {
        var check = h('input', { type:'checkbox', value:batch.id, checked:true });
        batchChecks.appendChild(h('label', { class:'result-check-row' }, check, h('span', { text:batch.name })));
      });

      var submit = h('button', { type:'submit', class:'btn', text:'শিট তৈরি করো' });
      var submitState = buttonState(submit);

      var reqStar = h('span', { class:'req-mark', text:'*', 'aria-hidden':'true' });
      var form = h('form', { class:'result-form' },
        h('label', { class:'field-label' }, 'পরীক্ষার নাম ', reqStar, name),
        h('div', { class:'row-2' },
          h('label', { class:'field-label' }, 'শুরুর তারিখ ', h('span', { class:'req-mark', text:'*', 'aria-hidden':'true' }), startF.el),
          h('label', { class:'field-label' }, 'শেষ তারিখ ', h('span', { class:'req-mark', text:'*', 'aria-hidden':'true' }), endF.el)),
        h('label', { class:'field-label' }, 'আচরণের পূর্ণমান ', h('span', { class:'req-mark', text:'*', 'aria-hidden':'true' }), behavior),
        h('div', { class:'field-label' }, 'শিক্ষার্থী ব্যাচ ', h('span', { class:'req-mark', text:'*', 'aria-hidden':'true' })),
        batchChecks,
        h('p', { class:'result-batch-note', text:'নির্বাচিত ব্যাচের সব সক্রিয় শিক্ষার্থী শিটে যুক্ত হবে; পরে ব্যাচে নতুন শিক্ষার্থী যোগ হলে সে-ও এই শিটে যুক্ত হয়ে যাবে।' }),
        submit);

      form.addEventListener('submit', async function (event) {
        event.preventDefault();
        var examName = byText(name.value);
        var behaviorMax = calc.numberValue(behavior.value, -1);
        var sheet = { name:examName, start_date:startF.get(), end_date:endF.get(), behavior_max:behaviorMax };
        var error = calc.validateSheet(sheet);
        if (!examName) error = 'পরীক্ষার নাম দিন';
        if (error) { toast(error, true); return; }
        var selectedBatches = Array.from(batchChecks.querySelectorAll('input:checked')).map(function (x) { return x.value; });
        if (!selectedBatches.length) { toast('কমপক্ষে একটি ব্যাচ বাছুন', true); return; }
        var batchSet = {};
        selectedBatches.forEach(function (id) { batchSet[id] = true; });
        var studentIds = S.students.filter(function (s) {
          return s.is_active && batchSet[s.batch_id];
        }).map(function (s) { return s.id; });
        submitState.busy();
        try {
          var slug = slugify(examName);
          var insert = await sb.from('result_sheets').insert({
            name:examName, slug:slug,
            start_date:startF.get(), end_date:endF.get(), behavior_max:behaviorMax,
            batch_ids:selectedBatches,
            status:'draft', created_by:S.user.id
          }).select().single();
          if (insert.error) {
            if (/unique|slug/i.test(insert.error.message || '')) {
              insert = await sb.from('result_sheets').insert({
                name:examName, slug:slug + '-' + Date.now().toString(36),
                start_date:startF.get(), end_date:endF.get(), behavior_max:behaviorMax,
                batch_ids:selectedBatches,
                status:'draft', created_by:S.user.id
              }).select().single();
            }
          }
          if (insert.error) throw insert.error;
          if (studentIds.length) {
            var joins = studentIds.map(function (studentId) { return { sheet_id:insert.data.id, student_id:studentId }; });
            var joinRequest = await sb.from('result_sheet_students').insert(joins);
            if (joinRequest.error) throw joinRequest.error;
          }
          closeSheet();
          toast('রেজাল্ট শিট তৈরি হয়েছে');
          openSheetPage(insert.data);
        } catch (e) { toastError(e); }
        submitState.idle();
      });
      openSheet('নতুন রেজাল্ট শিট', form);
    }
    /* শিটে ক্লিক → /dashboard/results/add-mark/?sheet=<id> (নম্বর এন্ট্রি পেজ) */
    function openSheetPage(sheet) {
      var url = ADD_MARK_URL + '?sheet=' + encodeURIComponent(sheet.id);
      history.pushState({ resultSheetFrom:true }, '', url);
      go('add-mark', true);
      /* পুরোনো main.js ক্যাশে থাকলে রাউটার add-mark চিনবে না; তখন পূর্ণ লোডে খোলা হবে */
      if (S.view !== 'add-mark') location.href = url;
    }

    history.replaceState(null, '', '/dashboard/results/');
    loadSheets().catch(function (error) {
      body.textContent = '';
      body.appendChild(errorBox(error, function () { loadSheets(); }));
    });
  }

  window.AttendanceFeatureViews.results = viewResults;
})();