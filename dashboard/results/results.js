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
  function bn(value) { return calc.bnDigits(value); }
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
        .select('*').eq('madrasa_id', S.madrasa.id)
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
        body.appendChild(h('div', { class:'muted-box', text:'এখনো কোনো রেজাল্ট শিট তৈরি হয়নি।' }));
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
      var start = h('input', { type:'date', class:'text-input' });
      var end = h('input', { type:'date', class:'text-input' });
      var behavior = h('input', { type:'number', class:'text-input', min:'0', max:'100', step:'0.5', value:'5' });
      var batchChecks = h('div', { class:'result-batch-checks' });
      var studentWrap = h('div', { class:'result-student-checks' });
      var studentCount = h('small', { class:'result-student-count', 'aria-live':'polite' });
      var toggleAll = h('button', { type:'button', class:'result-link-btn' });
      function studentBoxes() { return Array.from(studentWrap.querySelectorAll('input[type="checkbox"]')); }
      function syncStudents() {
        var boxes = studentBoxes();
        var on = boxes.filter(function (x) { return x.checked; }).length;
        studentCount.textContent = bn(on) + '/' + bn(boxes.length) + ' জন বাছাই';
        toggleAll.textContent = boxes.length && on === boxes.length ? 'সব বাদ দিন' : 'সব বাছুন';
        toggleAll.disabled = !boxes.length;
      }
      studentWrap.addEventListener('change', syncStudents);
      toggleAll.addEventListener('click', function () {
        var boxes = studentBoxes();
        var all = boxes.every(function (x) { return x.checked; });
        boxes.forEach(function (x) { x.checked = !all; });
        syncStudents();
      });

      function renderStudents() {
        studentWrap.textContent = '';
        var selectedBatches = Array.from(batchChecks.querySelectorAll('input:checked')).map(function (x) { return x.value; });
        var students = S.students.filter(function (s) {
          return s.is_active && selectedBatches.indexOf(s.batch_id) !== -1;
        }).sort(function (a, b) {
          var batchCompare = batchName(a.batch_id).localeCompare(batchName(b.batch_id), 'bn');
          return batchCompare || calc.naturalRoll(a.roll, b.roll) || String(a.name).localeCompare(String(b.name), 'bn');
        });
        if (!students.length) {
          studentWrap.appendChild(h('div', { class:'muted-box', text:'শিক্ষার্থী পাওয়া যায়নি।' }));
          syncStudents();
          return;
        }
        students.forEach(function (student) {
          var check = h('input', { type:'checkbox', value:student.id, checked:true });
          studentWrap.appendChild(h('label', { class:'result-check-row' },
            check, h('span', { text:student.name + ' · রোল ' + bn(student.roll) }),
            h('small', { text:batchName(student.batch_id) })));
        });
        syncStudents();
      }

      S.batches.forEach(function (batch) {
        var check = h('input', { type:'checkbox', value:batch.id, checked:true });
        check.addEventListener('change', renderStudents);
        batchChecks.appendChild(h('label', { class:'result-check-row' }, check, h('span', { text:batch.name })));
      });
      renderStudents();

      var form = h('form', { class:'result-form' },
        h('label', { class:'field-label', text:'পরীক্ষার নাম' }, name),
        h('div', { class:'row-2' },
          h('label', { class:'field-label', text:'শুরুর তারিখ' }, start),
          h('label', { class:'field-label', text:'শেষ তারিখ' }, end)),
        h('label', { class:'field-label', text:'আচরণের পূর্ণমান' }, behavior),
        h('div', { class:'field-label', text:'শিক্ষার্থী ব্যাচ' }),
        batchChecks,
        h('div', { class:'result-student-head' }, h('span', { class:'field-label', text:'অংশগ্রহণকারী শিক্ষার্থী' }), studentCount, toggleAll),
        studentWrap,
        h('button', { type:'submit', class:'btn', text:'শিট তৈরি করো' }));

      form.addEventListener('submit', async function (event) {
        event.preventDefault();
        var examName = byText(name.value);
        var behaviorMax = calc.numberValue(behavior.value, -1);
        var sheet = { name:examName, start_date:start.value, end_date:end.value, behavior_max:behaviorMax };
        var error = calc.validateSheet(sheet);
        if (!examName) error = 'পরীক্ষার নাম দিন';
        if (error) { toast(error, true); return; }
        var studentIds = Array.from(studentWrap.querySelectorAll('input:checked')).map(function (x) { return x.value; });
        if (!studentIds.length) { toast('কমপক্ষে একজন শিক্ষার্থী বাছুন', true); return; }
        var submit = form.querySelector('button[type="submit"]');
        submit.disabled = true;
        try {
          var slug = slugify(examName);
          var insert = await sb.from('result_sheets').insert({
            madrasa_id:S.madrasa.id, name:examName, slug:slug,
            start_date:start.value, end_date:end.value, behavior_max:behaviorMax,
            status:'draft', created_by:S.user.id
          }).select().single();
          if (insert.error) {
            if (/unique|slug/i.test(insert.error.message || '')) {
              insert = await sb.from('result_sheets').insert({
                madrasa_id:S.madrasa.id, name:examName, slug:slug + '-' + Date.now().toString(36),
                start_date:start.value, end_date:end.value, behavior_max:behaviorMax,
                status:'draft', created_by:S.user.id
              }).select().single();
            }
          }
          if (insert.error) throw insert.error;
          var joins = studentIds.map(function (studentId) { return { sheet_id:insert.data.id, student_id:studentId }; });
          var joinRequest = await sb.from('result_sheet_students').insert(joins);
          if (joinRequest.error) throw joinRequest.error;
          closeSheet();
          toast('রেজাল্ট শিট তৈরি হয়েছে');
          openSheetPage(insert.data);
        } catch (e) { toastError(e); }
        submit.disabled = false;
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