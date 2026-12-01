window.AttendanceFeatureViews = window.AttendanceFeatureViews || {};
(function () {
  'use strict';

  var calc = window.IqraResultCalc;

  function byText(value) { return String(value == null ? '' : value).trim(); }
  function slugify(value) {
    var base = byText(value).toLowerCase()
      .normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
      .slice(0, 70);
    return base || ('exam-' + Date.now().toString(36));
  }
  function bn(value) { return calc.bnDigits(value); }
  function ordinalLabel(rank) {
    var labels = { 1:'১ম', 2:'২য়', 3:'৩য়' };
    return labels[rank] || bn(rank) + 'তম';
  }

  function viewResults(main, token) {
    var state = { sheets: [], selected: null, rows: [], sessions: [], marks: {} };
    var wantedSheetId = new URLSearchParams(location.search).get('sheet');
    var body = null;
    if (wantedSheetId) {
      // রিলোডে সরাসরি শিট এডিটর পেজ (লিস্ট ফ্ল্যাশ ছাড়া) — লোডিং এনিমেশনসহ
      var editorWrap = h('div', { class:'result-editor' }, loader('ফলাফল হিসাব করা হচ্ছে…'));
      var editorPage = h('div', { class:'sheet-page' },
        h('div', { class:'sheet-page-head' },
          h('button', { type:'button', class:'sheet-page-back', onclick: closeSheetPage }, ico('left'), 'ব্যাক'),
          h('div', { class:'sheet-page-title' },
            h('b', { text: 'রেজাল্ট শিট' }),
            h('small', { text: '' }))),
        editorWrap);
      main.appendChild(editorPage);
      loadSheets().then(function () {
        var target = null;
        state.sheets.forEach(function (sheet) { if (sheet.id === wantedSheetId) target = sheet; });
        if (!target) { closeSheetPage(); return; }
        editorPage.querySelector('.sheet-page-title b').textContent = target.name;
        editorPage.querySelector('.sheet-page-title small').textContent = bnDigits(fmtDate(target.start_date)) + ' — ' + bnDigits(fmtDate(target.end_date));
        return loadEditorData(target, editorWrap);
      }).catch(function (error) {
        editorWrap.textContent = '';
        editorWrap.appendChild(errorBox(error, function () { loadSheets(); }));
      });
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
      if (!body || !listBox) return;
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
          onclick:function () { openSheetEditor(sheet); }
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
          await loadSheets();
          openSheetEditor(insert.data);
          toast('রেজাল্ট শিট তৈরি হয়েছে');
        } catch (e) { toastError(e); }
        submit.disabled = false;
      });
      openSheet('নতুন রেজাল্ট শিট', form);
    }

    async function openSheetEditor(sheet) {
      state.selected = sheet;
      var main = $('main');
      var wrap = h('div', { class:'result-editor' }, loader('ফলাফল হিসাব করা হচ্ছে…'));
      var page = h('div', { class:'sheet-page' },
        h('div', { class:'sheet-page-head' },
          h('button', { type:'button', class:'sheet-page-back', onclick: closeSheetPage }, ico('left'), 'ব্যাক'),
          h('div', { class:'sheet-page-title' },
            h('b', { text: sheet.name }),
            h('small', { text: bnDigits(fmtDate(sheet.start_date)) + ' — ' + bnDigits(fmtDate(sheet.end_date)) }))),
        wrap);
      main.textContent = '';
      main.appendChild(page);
      window.scrollTo(0, 0);
      history.replaceState(null, '', '/dashboard/results/?sheet=' + sheet.id);
      await loadEditorData(sheet, wrap);
    }

    function closeSheetPage() {
      var page = document.querySelector('.sheet-page');
      if (page) page.remove();
      history.replaceState(null, '', '/dashboard/results/');
      go('results', true);
    }

    async function loadEditorData(sheet, wrap) {
      try {
        var studentRequest = await sb.from('result_sheet_students')
          .select('student_id, students(*)').eq('sheet_id', sheet.id);
        if (studentRequest.error) throw studentRequest.error;
        var students = (studentRequest.data || []).map(function (row) { return row.students; }).filter(Boolean);
        sheet.batch_names = Array.from(new Set(students.map(function (student) { return student.batch_id; }))).map(function (batchId) {
          return batchName(batchId);
        }).filter(Boolean);
        var sheetTitle = document.querySelector('.sheet-page-title b');
        if (sheetTitle) {
          sheetTitle.textContent = sheet.name + (sheet.batch_names.length ? ' — ' + sheet.batch_names.join(' · ') : '');
        }
        var batchIds = Array.from(new Set(students.map(function (s) { return s.batch_id; })));
        var sessionData = [];
        if (batchIds.length) {
          var sessionRequest = await sb.from('sessions')
            .select('batch_id,session_date,present_ids,para_marks')
            .eq('madrasa_id', S.madrasa.id)
            .gte('session_date', sheet.start_date).lte('session_date', sheet.end_date)
            .in('batch_id', batchIds);
          if (sessionRequest.error) throw sessionRequest.error;
          sessionData = sessionRequest.data || [];
        }
        var markRequest = await sb.from('result_marks')
          .select('student_id,oral,oral_absent,behavior,entered_by,updated_at').eq('sheet_id', sheet.id);
        if (markRequest.error) throw markRequest.error;
        state.sessions = sessionData;
        state.marks = {};
        (markRequest.data || []).forEach(function (mark) { state.marks[mark.student_id] = mark; });
        state.rows = students.map(function (student) {
          return calc.calculateRow({ sheet:sheet, student:student, sessions:state.sessions, mark:state.marks[student.id] });
        });
        state.rows = calc.rankRows(state.rows);
        renderEditor(sheet, wrap);
      } catch (e) {
        wrap.textContent = '';
        wrap.appendChild(errorBox(e, function () { openSheetEditor(sheet); }));
      }
    }

    function renderEditor(sheet, wrap) {
      wrap.textContent = '';
      var summary = h('div', { class:'result-live-summary' });
      var table = h('div', { class:'result-mark-table' });

      var topAttendanceMax = {};
      state.rows.forEach(function (row) {
        topAttendanceMax[row.id] = row.attendance_total;
      });
      var pendingCount = state.rows.filter(function (row) { return row.pending; }).length;
      var firstRow = state.rows[0];
      var oralMax = firstRow ? firstRow.oral_max : 100;
      summary.appendChild(h('div', { class:'result-stat' }, h('b', { text:bn(state.sessions.length) }), h('span', { text:'মোট ক্লাস' })));
      summary.appendChild(h('div', { class:'result-stat' }, h('b', { text:bn(firstRow ? firstRow.attendance_total : 0) }), h('span', { text:'উপস্থিতির মোট' })));
      summary.appendChild(h('div', { class:'result-stat' }, h('b', { text:bn(firstRow ? firstRow.reading_total : 0) }), h('span', { text:'পড়া আদায়ের মোট' })));
      summary.appendChild(h('div', { class:'result-stat' }, h('b', { text:bn(sheet.behavior_max) }), h('span', { text:'আচরণের পূর্ণমান' })));
      summary.appendChild(h('div', { class:'result-stat' }, h('b', { text:bn(oralMax) }), h('span', { text:'মৌখিকের পূর্ণমান' })));
      summary.appendChild(h('div', { class:'result-stat' }, h('b', { 'data-pending-count':'', text:bn(pendingCount) }), h('span', { text:'নম্বর বাকি' })));

      var markSearch = h('input', {
        type:'search',
        class:'text-input result-mark-search',
        placeholder:'নাম বা রোল দিয়ে শিক্ষার্থী খুঁজুন',
        autocomplete:'off',
        'aria-label':'নাম বা রোল দিয়ে শিক্ষার্থী খুঁজুন'
      });
      markSearch.addEventListener('input', function () {
        var query = calc.enDigits(markSearch.value).trim().toLowerCase();
        var visible = 0;
        Array.from(table.querySelectorAll('[data-row-id]')).forEach(function (rowEl) {
          var row = state.rows.filter(function (item) { return item.id === rowEl.getAttribute('data-row-id'); })[0];
          if (!row) return;
          var haystack = calc.enDigits(String(row.name || '') + ' ' + String(row.roll || '')).toLowerCase();
          rowEl.hidden = !!query && haystack.indexOf(query) === -1;
          if (!rowEl.hidden) visible++;
        });
        searchWrap.querySelector('.result-mark-search-count').textContent =
          (query ? bn(visible) + ' জন পাওয়া গেছে' : bn(state.rows.length) + ' জন');
      });
      var searchWrap = h('div', { class:'result-mark-search-wrap' },
        markSearch,
        h('span', { class:'result-mark-search-count', 'aria-live':'polite',
          text:bn(state.rows.length) + ' জন'}));

      var header = h('div', { class:'result-mark-head' },
        h('b', { text:'শিক্ষার্থী' }), h('b', { text:'মোট' }), h('b', { text:'নম্বর এন্ট্রি' }));
      table.appendChild(header);

      function updateRow(rowEl, row) {
        var totalEl = rowEl.querySelector('[data-live-total]');
        var rankSub = rowEl.querySelector('[data-rank-sub]');
        var btn = rowEl.querySelector('[data-row-btn]');
        var absentChip = rowEl.querySelector('[data-absent-chip]');
        totalEl.textContent = row.pending ? 'অপেক্ষমাণ' : bn(row.total);
        totalEl.classList.toggle('pending', !!row.pending);
        rankSub.textContent = row.absent ? 'অনুপস্থিত' : (!row.pending && row.rank ? ordinalLabel(row.rank) : '');
        rankSub.classList.toggle('absent', !!row.absent);
        absentChip.hidden = !row.absent;
        btn.textContent = '';
        btn.appendChild(ico(row.pending ? 'plus' : 'edit'));
        btn.appendChild(document.createTextNode(row.pending ? ' নাম্বার যুক্ত করুন' : ' নাম্বার এডিট করুন'));
        btn.classList.toggle('primary', !!row.pending);
        btn.classList.toggle('ghost', !row.pending);
        rowEl.setAttribute('data-rank', (!row.absent && !row.pending && row.rank) ? String(row.rank) : '');
      }

      function refreshLive() {
        state.rows = calc.rankRows(state.rows);
        Array.from(table.querySelectorAll('[data-row-id]')).forEach(function (rowEl) {
          var row = state.rows.filter(function (x) { return x.id === rowEl.getAttribute('data-row-id'); })[0];
          if (!row) return;
          updateRow(rowEl, row);
        });
        var pendingNow = state.rows.filter(function (item) { return item.pending; }).length;
        var pendingEl = summary.querySelector('[data-pending-count]');
        if (pendingEl) pendingEl.textContent = bn(pendingNow);
      }

      function applyRowState(target, marks) {
        target.behavior = marks.behavior;
        target.oral = marks.oral;
        target.absent = marks.absent;
        target.pending = marks.absent ? false : (marks.oral == null || marks.behavior == null);
        target.total = marks.absent
          ? target.attendance_got + target.reading_got + (marks.behavior == null ? 0 : marks.behavior)
          : (target.pending ? null : target.attendance_got + target.reading_got + marks.behavior + marks.oral);
      }

      function openMarkModal(row, returnFocus) {
        var host = $('confirmHost');
        host.textContent = '';
        var behaviorInput = h('input', {
          type:'number', class:'result-mark-input', min:'0', max:String(row.behavior_max),
          step:'0.5', inputmode:'decimal', value:row.behavior == null ? '' : String(row.behavior),
          'aria-label':row.name + ' এর আচরণ নম্বর'
        });
        var oralInput = h('input', {
          type:'number', class:'result-mark-input', min:'0', max:String(row.oral_max),
          step:'0.5', inputmode:'decimal', value:row.oral == null ? '' : String(row.oral),
          disabled:!!row.absent,
          'aria-label':row.name + ' এর মৌখিক নম্বর'
        });
        var absentCheck = h('input', { type:'checkbox', checked:!!row.absent, 'aria-label':row.name + ' মৌখিক পরীক্ষায় অনুপস্থিত' });
        var totalPreview = h('b', { text:'—' });
        var save = h('button', { type:'button', class:'result-row-btn' }, ico('save'), ' সেভ করুন');
        var closeBtn = h('button', { type:'button', class:'result-row-btn neutral', onclick:close, text:'বন্ধ করুন' });
        function setSaveLabel(text) {
          save.textContent = '';
          save.appendChild(ico('save'));
          save.appendChild(document.createTextNode(' ' + text));
        }
        var initialBehavior = row.behavior;
        var initialOral = row.oral;
        var initialAbsent = !!row.absent;

        function markInvalid(input, limit) {
          var number = calc.numberValue(input.value, null);
          input.classList.toggle('invalid', number != null && (number < 0 || number > limit));
        }
        function clampInput(input, limit) {
          var clamped = calc.clampMark(input.value, Math.max(0, limit));
          if (clamped != null && calc.numberValue(input.value, null) !== clamped) input.value = String(clamped);
          input.classList.remove('invalid');
        }
        function applyAbsentState() {
          oralInput.disabled = absentCheck.checked;
          if (absentCheck.checked) oralInput.value = '';
          oralInput.classList.remove('invalid');
        }
        function readMarks() {
          var absent = absentCheck.checked;
          return {
            absent:absent,
            behavior:calc.numberValue(behaviorInput.value, null),
            oral:absent ? null : calc.numberValue(oralInput.value, null)
          };
        }
        function preview() {
          var marks = readMarks();
          var pending = marks.absent ? false : (marks.oral == null || marks.behavior == null);
          if (marks.absent) {
            totalPreview.textContent = bn(row.attendance_got + row.reading_got + (marks.behavior == null ? 0 : marks.behavior));
          } else if (pending) {
            totalPreview.textContent = 'অপেক্ষমাণ';
          } else {
            totalPreview.textContent = bn(row.attendance_got + row.reading_got + marks.behavior + marks.oral);
          }
        }
        function onKey(event) { if (event.key === 'Escape') close(); }
        /* কাস্টম ব্রাউজার/WebView-এর নিজস্ব pull-to-refresh আটকাতে: মডালে ওপর→নিচ টানলে স্ক্রল হবে না, মডাল ভেতরে স্ক্রল করার মতো হলে শুধু সেটুকু চলবে */
        var touchStartY = 0;
        function onTouchStart(event) { if (event.touches.length) touchStartY = event.touches[0].clientY; }
        function onTouchMove(event) {
          if (!event.cancelable || !event.touches.length) return;
          var dy = event.touches[0].clientY - touchStartY;
          var scrollable = host.scrollHeight > host.clientHeight + 1;
          var atTop = host.scrollTop <= 0;
          var atBottom = host.scrollTop + host.clientHeight >= host.scrollHeight - 1;
          if (!scrollable || (dy > 0 && atTop) || (dy < 0 && atBottom)) event.preventDefault();
        }
        function close() {
          host.removeEventListener('touchstart', onTouchStart);
          host.removeEventListener('touchmove', onTouchMove);
          document.removeEventListener('keydown', onKey);
          host.classList.remove('open', 'result-mark-backdrop');
          host.textContent = '';
          if (returnFocus) { try { returnFocus.focus(); } catch (e) {} }
        }

        save.addEventListener('click', async function () {
          var marks = readMarks();
          var saveBehavior = marks.behavior !== initialBehavior;
          var saveOral = marks.absent !== initialAbsent || (!marks.absent && marks.oral !== initialOral);
          if (!saveBehavior && !saveOral) { toast('আচরণ বা মৌখিক অন্তত একটি নম্বর দিন', true); return; }
          var validation = calc.validateTotals({
            oral:marks.absent ? null : (saveOral ? marks.oral : row.oral),
            oral_max:row.oral_max,
            behavior:saveBehavior ? marks.behavior : row.behavior,
            behavior_max:row.behavior_max
          });
          if (validation) {
            toast(validation, true);
            return;
          }
          save.disabled = true;
          setSaveLabel('সেভ হচ্ছে…');
          var rpcArgs = {
            p_sheet_id:sheet.id, p_student_id:row.id,
            p_oral:saveOral && !marks.absent ? marks.oral : null,
            p_behavior:saveBehavior ? marks.behavior : null,
            p_save_oral:saveOral, p_save_behavior:saveBehavior,
            p_oral_absent:marks.absent
          };
          var request = await sb.rpc('upsert_result_mark', rpcArgs);
          if (request.error && /function .*upsert_result_mark.*(does not exist|not found)|PGRST202/i.test(request.error.message || '')) {
            rpcArgs.p_oral = row.oral;
            rpcArgs.p_behavior = row.behavior;
            delete rpcArgs.p_save_oral;
            delete rpcArgs.p_save_behavior;
            delete rpcArgs.p_oral_absent;
            if (rpcArgs.p_oral == null || rpcArgs.p_behavior == null) {
              toast('নতুন partial/অনুপস্থিত সেভ RPC চালানো হয়নি। sql/result-sheets.sql আবার চালান।', true);
              save.disabled = false;
              setSaveLabel('সেভ করুন');
              return;
            }
            request = await sb.rpc('upsert_result_mark', rpcArgs);
          }
          if (request.error) { toastError(request.error); save.disabled = false; setSaveLabel('সেভ করুন'); return; }
          if (saveOral) {
            row.absent = marks.absent;
            row.oral = marks.absent ? null : marks.oral;
            initialAbsent = marks.absent;
            initialOral = row.oral;
          }
          if (saveBehavior) {
            row.behavior = marks.behavior;
            initialBehavior = marks.behavior;
          }
          applyRowState(row, { absent:row.absent, behavior:row.behavior, oral:row.oral });
          refreshLive();
          close();
          toast('নম্বর সেভ হয়েছে');
        });

        behaviorInput.addEventListener('input', function () { markInvalid(behaviorInput, row.behavior_max); preview(); });
        oralInput.addEventListener('input', function () { markInvalid(oralInput, row.oral_max); preview(); });
        behaviorInput.addEventListener('blur', function () { clampInput(behaviorInput, row.behavior_max); preview(); });
        oralInput.addEventListener('blur', function () { if (!absentCheck.checked) clampInput(oralInput, row.oral_max); preview(); });
        absentCheck.addEventListener('change', function () { applyAbsentState(); preview(); });
        [behaviorInput, oralInput].forEach(function (input) {
          input.addEventListener('focus', function () { input.select(); });
          input.addEventListener('keydown', function (event) {
            if (event.key === 'Enter') { event.preventDefault(); save.click(); }
          });
        });
        document.addEventListener('keydown', onKey);

        var card = h('div', { class:'modal-card result-mark-modal', role:'dialog', 'aria-modal':'true' },
          h('button', { type:'button', class:'modal-close', 'aria-label':'বন্ধ করুন', text:'✕', onclick:close }),
          h('h3', { class:'result-mark-modal-title', text:row.name }),
          h('div', { class:'result-mark-modal-sub', text:'রোল ' + bn(row.roll || '—') }),
          h('div', { class:'result-modal-stats' },
            h('div', { class:'result-modal-stat' }, h('span', { text:'উপস্থিতি' }), h('b', { text:bn(row.attendance_got) + ' / ' + bn(row.attendance_total) })),
            h('div', { class:'result-modal-stat' }, h('span', { text:'পড়া আদায়' }), h('b', { text:bn(row.reading_got) + ' / ' + bn(row.reading_total) }))),
          h('label', { class:'result-modal-field' },
            h('span', { class:'result-modal-label' }, h('span', { text:'আচরণের নম্বর' }), h('small', { text:'পূর্ণমান ' + bn(row.behavior_max) })),
            behaviorInput),
          h('label', { class:'result-modal-field' },
            h('span', { class:'result-modal-label' }, h('span', { text:'মৌখিক নম্বর' }), h('small', { text:'পূর্ণমান ' + bn(row.oral_max) })),
            oralInput),
          h('label', { class:'result-absent-row' }, absentCheck, h('span', { text:'মৌখিক পরীক্ষায় অনুপস্থিত' })),
          h('div', { class:'result-modal-total' }, h('span', { text:'মোট নম্বর' }), totalPreview),
          h('div', { class:'modal-actions' }, closeBtn, save));
        host.appendChild(card);
        host.addEventListener('touchstart', onTouchStart, { passive:true });
        host.addEventListener('touchmove', onTouchMove, { passive:false });
        host.classList.add('open', 'result-mark-backdrop');
        applyAbsentState();
        preview();
        behaviorInput.focus();
      }

      state.rows.forEach(function (row) {
        var btn = h('button', {
          type:'button', class:'result-row-btn', 'data-row-btn':'',
          onclick:function () { openMarkModal(row, btn); }
        });
        var rowEl = h('div', { class:'result-mark-row', 'data-row-id':row.id },
          h('div', { class:'result-student-cell' },
            h('div', { class:'result-student-name' },
              h('strong', { text:row.name }),
              h('span', { class:'result-absent-chip', 'data-absent-chip':'', text:'অনুপস্থিত', hidden:!row.absent })),
            h('small', { class:'result-student-roll', text:'রোল ' + bn(row.roll || '—') })),
          h('div', { class:'result-total-cell' },
            h('b', { class:'result-live-total', 'data-live-total':'', text:row.pending ? 'অপেক্ষমাণ' : bn(row.total) }),
            h('small', { class:'result-rank-sub', 'data-rank-sub':'' })),
          h('div', { class:'result-action-cell' }, btn));
        table.appendChild(rowEl);
        updateRow(rowEl, row);
      });

      var actions = h('div', { class:'result-actions' });
      actions.appendChild(h('button', { type:'button', class:'btn ghost', onclick:function () { closeSheetPage(); } }, ico('left'), ' ব্যাক'));
      if (isAdmin()) {
        actions.appendChild(h('button', { type:'button', class:'btn ghost', onclick:function () { editSheet(sheet); } }, ico('edit'), ' সম্পাদনা'));
        actions.appendChild(h('button', { type:'button', class:'btn ghost', onclick:function () { recalculateSheet(sheet); } }, ico('refresh'), ' রিক্যালকুলেট'));
        if (sheet.status === 'published') {
          actions.appendChild(h('button', { type:'button', class:'btn ghost', onclick:function () { unpublishSheet(sheet); } }, ico('lock'), ' প্রকাশ বন্ধ'));
        } else {
          actions.appendChild(h('button', { type:'button', class:'btn', onclick:function () { publishSheet(sheet); } }, ico('share'), ' প্রকাশ করুন'));
        }
        actions.appendChild(h('button', { type:'button', class:'btn danger', onclick:function () { deleteSheet(sheet); } }, ico('trash'), ' ডিলিট'));
      } else {
        actions.appendChild(h('button', { type:'button', class:'btn ghost', onclick:function () { closeSheetPage(); } }, ' বন্ধ করুন'));
      }

      wrap.appendChild(h('div', { class:'result-status-line' },
        h('span', { class:'result-badge ' + (sheet.status === 'published' ? 'published' : 'draft'), text:sheet.status === 'published' ? 'প্রকাশিত' : 'খসড়া' }),
        h('span', { text:bnDigits(fmtDate(sheet.start_date)) + ' — ' + bnDigits(fmtDate(sheet.end_date)) }),
        sheet.batch_names && sheet.batch_names.length
          ? h('span', { class:'result-status-batches', text:sheet.batch_names.join(' · ') })
          : null));
      wrap.appendChild(summary);
      wrap.appendChild(searchWrap);
      wrap.appendChild(table);
      wrap.appendChild(actions);
    }

    function snapshotForSheet(sheet) {
      return state.rows.map(function (row) {
        return {
          id:row.id, name:row.name, roll:row.roll,
          attendance_got:row.attendance_got, attendance_total:row.attendance_total,
          reading_got:row.reading_got, reading_total:row.reading_total,
          behavior:row.behavior, behavior_max:row.behavior_max,
          oral:row.absent ? null : row.oral, oral_max:row.oral_max,
          absent:!!row.absent,
          total:row.total, pending:row.pending, rank:(row.pending || row.absent) ? null : row.rank
        };
      });
    }

    async function recalculateSheet(sheet) {
      if (!isAdmin()) return;
      toast('শিট ও উপস্থিতি ডেটা রিক্যালকুলেট হচ্ছে');
      closeSheetPage();
      await openSheetEditor(sheet);
    }

    async function publishSheet(sheet) {
      if (!isAdmin()) return;
      var pending = state.rows.filter(function (row) { return row.pending; });
        if (pending.length) { toast(bnDigits(String(pending.length)) + ' জনের নম্বর এখনো বাকি', true); return; }
      var invalid = state.rows.find(function (row) { return calc.validateTotals(row); });
      if (invalid) { toast(calc.validateTotals(invalid), true); return; }
      var snapshot = snapshotForSheet(sheet).filter(function (row) { return !row.pending; });
      var request = await sb.rpc('publish_result_sheet', { p_sheet_id:sheet.id, p_snapshot:snapshot });
      if (request.error) { toastError(request.error); return; }
      sheet.status = 'published';
      sheet.snapshot = snapshot;
      await loadSheets();
      toast('ফলাফল প্রকাশ হয়েছে');
      openSheetEditor(sheet);
    }

    async function unpublishSheet(sheet) {
      if (!isAdmin()) return;
      var request = await sb.rpc('unpublish_result_sheet', { p_sheet_id:sheet.id });
      if (request.error) { toastError(request.error); return; }
      sheet.status = 'draft';
      await loadSheets();
      openSheetEditor(sheet);
      toast('ফলাফল প্রকাশ বন্ধ হয়েছে');
    }

    function editSheet(sheet) {
      if (!isAdmin()) return;
      var name = h('input', { type:'text', class:'text-input', value:sheet.name, maxlength:'120' });
      var start = h('input', { type:'date', class:'text-input', value:sheet.start_date });
      var end = h('input', { type:'date', class:'text-input', value:sheet.end_date });
      var behavior = h('input', { type:'number', class:'text-input', min:'0', max:'100', step:'0.5', value:String(sheet.behavior_max) });
      var form = h('form', { class:'result-form' },
        h('label', { class:'field-label', text:'পরীক্ষার নাম' }, name),
        h('div', { class:'row-2' },
          h('label', { class:'field-label', text:'শুরু' }, start),
          h('label', { class:'field-label', text:'শেষ' }, end)),
        h('label', { class:'field-label', text:'আচরণের পূর্ণমান' }, behavior),
        h('button', { type:'submit', class:'btn', text:'সংরক্ষণ' }));
      form.addEventListener('submit', async function (event) {
        event.preventDefault();
        var examName = byText(name.value);
        var behaviorMax = calc.numberValue(behavior.value, -1);
        var updated = { name:examName, start_date:start.value, end_date:end.value, behavior_max:behaviorMax };
        var error = calc.validateSheet(updated);
        if (!examName) error = 'পরীক্ষার নাম দিন';
        if (error) { toast(error, true); return; }
        var submit = form.querySelector('button[type="submit"]');
        submit.disabled = true;
        var request = await sb.from('result_sheets').update(updated).eq('id', sheet.id).select().single();
        if (request.error) { toastError(request.error); submit.disabled = false; return; }
        Object.assign(sheet, request.data);
    closeSheetPage();
    await loadSheets();
    openSheetEditor(sheet);
        toast('শিটের তথ্য সংরক্ষিত হয়েছে');
      });
      openSheet('শিট সম্পাদনা', form);
    }

    function deleteSheet(sheet) {
      if (!isAdmin()) return;
      confirmBox('"' + sheet.name + '" রেজাল্ট শিট ও সব মার্ক মুছে যাবে। নিশ্চিত?', 'হ্যাঁ, মুছুন', async function () {
        var request = await sb.from('result_sheets').delete().eq('id', sheet.id);
        if (request.error) { toastError(request.error); return; }
        closeSheet();
        await loadSheets();
        toast('রেজাল্ট শিট মুছে ফেলা হয়েছে');
      });
    }

    loadSheets().then(function () {
      var wanted = new URLSearchParams(location.search).get('sheet');
      if (wanted) {
        var target = null;
        state.sheets.forEach(function (sheet) { if (sheet.id === wanted) target = sheet; });
        if (target) { history.replaceState(null, '', '/dashboard/results/?sheet=' + wanted); openSheetEditor(target); return; }
      }
      history.replaceState(null, '', '/dashboard/results/');
    }).catch(function (error) {
      body.textContent = '';
      body.appendChild(errorBox(error, function () { loadSheets(); }));
    });
  }

  window.AttendanceFeatureViews.results = viewResults;
})();