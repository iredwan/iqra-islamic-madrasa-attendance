window.AttendanceFeatureViews = window.AttendanceFeatureViews || {};
  /* ============================================================
     VIEW — Reports
     ============================================================ */
  function viewReports(main, token) {
    var R = S.rep;
    var seq = 0;
    var TICK_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';

    var ustazaLabel = h('span', { class:'picker-label', text:'সব উস্তাজা' });
    var ustazaBtn = h('button', { type:'button', class:'picker-btn', 'aria-haspopup':'dialog', onclick: openUstazaPicker }, ustazaLabel);
    var STUDENT_DD_MAX = 20;
    var studentTyping = false;
    var studentIn = searchInput({
      placeholder:'আগে ব্যাচ বেছে নিন', autocomplete:'off', enterKeyHint:'search',
      onInput: function () { studentTyping = true; renderStudentDrop(); }
    });
    var studentDrop = h('div', { class:'student-dd', role:'listbox' });
    var studentFind = h('div', { class:'student-find' }, studentIn, studentDrop);
    var batchSel = batchSelect(R.batchId, function (v) {
      R.batchId = v;
      R.studentId = '';
      sync();
      if (v) {
        loadStudentsForBatch(v).then(function () {
          if (token !== S.rid || R.batchId !== v) return;
          renderBody();
        }).catch(function (e) { toastError(e); });
        return;
      }
      renderBody();
    }, true);
    /* তারিখের রেঞ্জ ফিল্ড — রিইউজেবল ডেটপিকার (main.js-এর dateField);
       টাইপ করা টেক্সটও চলে (parseDateText), max দিয়ে ভবিষ্যতের তারিখ আটকায় */
    function rangeField(getYmd, onApply) {
      var field = dateField({
        value: getYmd(), max: S.today, allowClear:false, ariaLabel:'তারিখ বাছুন',
        onChange: function (v) { if (v && v !== getYmd()) onApply(v); }
      });
      function paint() { field.set(getYmd()); }
      paint();
      return { el: field.el, paint: paint };
    }

    function applyFromYmd(v) { R.from = v; if (R.from > R.to) R.to = R.from; sync(); refresh(); }
    function applyToYmd(v) { R.to = v; if (R.to < R.from) R.from = R.to; sync(); refresh(); }
    var fromField = rangeField(function () { return R.from; }, applyFromYmd);
    var toField = rangeField(function () { return R.to; }, applyToYmd);
    var chipBox = h('div', { class:'chips' });
    var presets = [
      { label:'আজ', from: function () { return S.today; } },
      { label:'7 দিন', from: function () { return addDays(S.today,-6); } },
      { label:'30 দিন', from: function () { return addDays(S.today,-29); } },
      { label:'এই মাস', from: function () { return monthStart(S.today); } },
      { label:'সব ডাটা', from: function () { return '2000-01-01'; } }
    ];
    function renderChips() {
      chipBox.textContent = '';
      presets.forEach(function (p) {
        var on = R.from === p.from() && R.to === S.today;
        chipBox.appendChild(h('button', { type:'button', class:'chip' + (on ? ' on' : ''), text: p.label, onclick: function () {
          R.from = p.from(); R.to = S.today; sync(); refresh();
        } }));
      });
    }
    function sync() {
      fromField.paint();
      toField.paint();
      renderChips();
      if (R.ustazas.length) {
        ustazaLabel.textContent = R.ustazas.join(', ');
        ustazaBtn.classList.add('set');
      } else {
        ustazaLabel.textContent = 'সব উস্তাজা';
        ustazaBtn.classList.remove('set');
      }
      if (!R.batchId) {
        studentIn.disabled = true;
        studentTyping = false;
        studentIn.value = '';
        studentFind.classList.remove('set');
        closeStudentDrop();
      } else {
        studentIn.disabled = false;
        studentIn.placeholder = 'নাম, রোল বা ফোন দিয়ে খুঁজুন';
        if (!studentTyping) {
          var stu = R.studentId ? S.stuMap[R.studentId] : null;
          studentIn.value = stu ? (stu.name + ' · রোল ' + stu.roll) : '';
          studentFind.classList.toggle('set', !!stu);
        }
      }
    }
    function resetFilters() {
      R.ustazas = [];
      R.batchId = '';
      R.studentId = '';
      R.from = addDays(S.today, -29);
      R.to = S.today;
      if (batchSel.searchSelect) batchSel.searchSelect.setValue('');
      sync();
      refresh();
    }

    main.appendChild(band('রিপোর্ট',
      h('div', { class:'row-2', style:'margin-top:0' },
        h('div', {}, h('label', { class:'field-label', text:'উস্তাজা' }), h('div', { class:'select-wrap' }, ustazaBtn)),
        h('div', {}, h('label', { class:'field-label', text:'ব্যাচ' }), batchSel)),
      h('div', { style:'margin-top:10px' },
        h('label', { class:'field-label', text:'স্টুডেন্ট' }),
        studentFind),
      h('div', { class:'row-2' },
        h('div', {}, h('label', { class:'field-label', text:'শুরু' }), fromField.el),
        h('div', {}, h('label', { class:'field-label', text:'শেষ' }), toField.el)),
      chipBox,
      h('div', { class:'search-actions' },
        h('button', { type:'button', class:'btn search-btn', onclick: function () {
          refresh();
          try { body.scrollIntoView({ behavior:'smooth', block:'start' }); } catch (e) {}
        } }, ico('search'), 'সার্চ করুন'),
        h('button', { type:'button', class:'btn ghost reset-btn', onclick: resetFilters }, ico('refresh'), 'রিসেট'))));
    renderChips();

    var body = h('div', { class:'content' });
    main.appendChild(body);

    function toggleUstaza(n) {
      var i = R.ustazas.indexOf(n);
      if (i === -1) R.ustazas.push(n); else R.ustazas.splice(i, 1);
      sync();
      renderBody();
    }

    function openUstazaPicker() {
      var names = {};
      S.sessions.forEach(function (s) {
        sessUstazaNameList(s).forEach(function (n) { names[n] = true; });
      });
      /* মার্কেটিং লিডার/মেম্বার ও স্টাফ উস্তাজা নন — উস্তাজার তালিকায় দেখানো হবে না */
      S.members.forEach(function (m) {
        if (m.role === MARKETING_LEADER_ROLE || m.role === MARKETING_MEMBER_ROLE || m.role === 'staff') return;
        var n = cleanText(m.full_name || ''); if (n) names[n] = true;
      });
      R.ustazas.forEach(function (n) { names[n] = true; });
      var list = Object.keys(names).sort();

      var searchIn = searchInput({
        className:'picker-search', placeholder:'উস্তাজার নাম দিয়ে খুঁজুন',
        autocomplete:'off', onInput: renderRows
      });
      var clearBtn = h('button', { type:'button', class:'picker-clear-btn', title:'ফিল্টার সরান', 'aria-label':'উস্তাজার ফিল্টার সরান',
        onclick: function () {
          R.ustazas = [];
          sync();
          renderBody();
          renderRows();
          paintClear();
        } }, ico('filterOff'));
      function paintClear() {
        clearBtn.classList.toggle('set', R.ustazas.length > 0);
      }
      var listBox = h('div', { class:'picker-list' });

      function makeRow(n) {
        var tick = h('span', { class:'pick-check' });
        var row = h('button', { type:'button', class:'pick-row', 'aria-pressed':'false' },
          tick, h('span', { class:'pick-row-name', text: n }));
        function paint() {
          var on = R.ustazas.indexOf(n) !== -1;
          row.classList.toggle('on', on);
          row.setAttribute('aria-pressed', String(on));
          tick.innerHTML = on ? TICK_SVG : '';
        }
        row.addEventListener('click', function () {
          toggleUstaza(n);
          paint();
          paintClear();
        });
        paint();
        return row;
      }
      function renderRows() {
        var q = searchIn.value.toLowerCase().trim();
        var shown = q ? list.filter(function (n) { return n.toLowerCase().indexOf(q) !== -1; }) : list;
        listBox.textContent = '';
        if (!shown.length) { listBox.appendChild(emptyState('কেউ পাওয়া যায়নি।', { muted:true })); return; }
        shown.forEach(function (n) { listBox.appendChild(makeRow(n)); });
      }
      var closeBtn = h('button', { type:'button', class:'btn small', text:'বন্ধ করুন' });
      var card = h('div', { class:'modal-card registration-modal', role:'dialog', 'aria-modal':'true' },
        h('button', { type:'button', class:'modal-close', 'aria-label':'বন্ধ করুন', text:'×', onclick: function () { modal.close(); } }),
        h('h3', { text:'উস্তাজা নির্বাচন' }),
        h('div', { class:'registration-modal-form' },
          h('div', { class:'registration-modal-body' },
            h('div', { class:'picker-search-row' }, searchIn, clearBtn),
            listBox),
          h('div', { class:'modal-actions' }, closeBtn)));
      var modal = openCenteredModal(card, { backdropClass:'registration-backdrop', lockScroll:true });
      closeBtn.onclick = modal.close;
      paintClear();
      renderRows();
    }

    function closeStudentDrop() { studentDrop.classList.remove('open'); }

    function selectStudent(st) {
      R.studentId = st ? st.id : '';
      studentTyping = false;
      sync();
      renderBody();
      closeStudentDrop();
    }

    function renderStudentDrop() {
      studentDrop.textContent = '';
      if (!R.batchId) { closeStudentDrop(); return; }
      var all = studentsOf(R.batchId, true);
      if (!all.length) {
        studentDrop.appendChild(emptyState('এই ব্যাচে কোনো স্টুডেন্ট নেই।', { muted:true, className:'dd-pad' }));
        studentDrop.classList.add('open');
        return;
      }
      var q = studentTyping ? enDigits(studentIn.value).toLowerCase().trim() : '';
      var shown = q ? all.filter(function (st) {
        return st.name.toLowerCase().indexOf(q) !== -1
          || String(st.roll).toLowerCase().indexOf(q) !== -1
          || String(st.phone).indexOf(q) !== -1;
      }) : all;
      if (!q) {
        studentDrop.appendChild(h('button', { type:'button', class:'pick-row clear', onclick: function () { selectStudent(null); } },
          h('span', { class:'pick-row-name', text:'সব স্টুডেন্ট (ফিল্টার সরান)' })));
      }
      if (!shown.length) {
        studentDrop.appendChild(emptyState('কেউ পাওয়া যায়নি।', { muted:true, className:'dd-pad' }));
        studentDrop.classList.add('open');
        return;
      }
      shown.slice(0, STUDENT_DD_MAX).forEach(function (st) {
        var on = st.id === R.studentId;
        var tick = h('span', { class:'pick-check' });
        if (on) tick.innerHTML = TICK_SVG;
        studentDrop.appendChild(h('button', { type:'button', class:'pick-row' + (on ? ' on' : ''), onclick: function () { selectStudent(st); } },
          tick,
          h('span', { class:'pick-row-name', text: st.name }),
          h('span', { class:'pick-meta', text:'রোল ' + bnDigits(st.roll) })));
      });
      if (shown.length > STUDENT_DD_MAX) {
        studentDrop.appendChild(h('div', { class:'pick-more', text:'আরও ' + bnDigits(shown.length - STUDENT_DD_MAX) + ' জন আছে — সার্চ লিখুন' }));
      }
      studentDrop.classList.add('open');
    }

    studentIn.addEventListener('focus', function () { renderStudentDrop(); });
    studentIn.addEventListener('blur', function () {
      setTimeout(function () {
        closeStudentDrop();
        if (studentTyping) { studentTyping = false; sync(); }
      }, 150);
    });

    function filtered() {
      var order = {};
      S.batches.forEach(function (b, i) { order[b.id] = i; });
      return S.sessions.filter(function (s) {
        var names = sessUstazaNameList(s);
        var ok = !R.ustazas.length || names.some(function (n) { return R.ustazas.indexOf(n) !== -1; });
        var studentOk = !R.studentId || (s.present_ids || []).indexOf(R.studentId) !== -1 || (s.absent_ids || []).indexOf(R.studentId) !== -1;
        return s.session_date >= R.from && s.session_date <= R.to && ok && studentOk && (!R.batchId || s.batch_id === R.batchId);
      }).sort(function (a, b) {
        if (a.session_date !== b.session_date) return a.session_date < b.session_date ? 1 : -1;
        return (order[a.batch_id]||0) - (order[b.batch_id]||0);
      });
    }

    function renderBody() {
      body.textContent = '';
      var list = filtered();
      if (!list.length) {
        body.appendChild(emptyState('এই ফিল্টারে কিছু পাওয়া যায়নি।', { muted:true }));
        return;
      }
      var p = 0, a = 0;
      list.forEach(function (s) {
        if (R.studentId) {
          if ((s.present_ids || []).indexOf(R.studentId) !== -1) p++;
          if ((s.absent_ids || []).indexOf(R.studentId) !== -1) a++;
        } else {
          p += (s.present_ids||[]).length;
          a += (s.absent_ids||[]).length;
        }
      });
      var rate = (p+a) ? Math.round((p/(p+a))*100) : 0;

      var paraTexts = [];
      if (R.studentId) {
        list.forEach(function (s) {
          var pm = (s.para_marks && typeof s.para_marks === 'object') ? s.para_marks : {};
          var v = cleanText(pm[R.studentId]);
          if (v) paraTexts.push(v);
        });
      }
      var paraSum = 0, paraSumOk = paraTexts.length > 0;
      paraTexts.forEach(function (v) {
        var normalized = enDigits(v).trim();
        if (/^-?(?:\d+(?:\.\d*)?|\.\d+)$/.test(normalized)) {
          var mark = Number(normalized);
          if (isFinite(mark)) paraSum += mark; else paraSumOk = false;
        } else paraSumOk = false;
      });
      var paraFacts = null;
      if (R.studentId && paraTexts.length) {
        paraFacts = h('div', { class:'facts' },
          h('div', { class:'fact' }, h('b', { text: bnDigits(String(paraTexts.length)) }), h('span', { text:'পড়া আদায়' })),
          h('div', { class:'fact' }, h('b', { text: paraSumOk ? bnDigits(String(Math.round(paraSum*100)/100)) : '—' }), h('span', { text:'পড়ায় মোট মার্ক' })));
      }

      body.appendChild(h('section', { class:'panel' },
        h('div', { class:'nums' },
          h('div', { class:'num' }, h('b', { text: bnDigits(String(list.length)) }), h('span', { text:'ক্লাস' })),
          h('div', { class:'num good' }, h('b', { text: bnDigits(String(p)) }), h('span', { text:'উপস্থিতি' })),
          h('div', { class:'num bad' }, h('b', { text: bnDigits(String(a)) }), h('span', { text:'অনুপস্থিতি' }))),
        h('p', { class:'note', text:'গড় হার: ' + bnDigits(String(rate)) + '%' }),
        paraFacts));
      body.appendChild(h('div', { class:'h2', text:'রিপোর্টের তালিকা' }));
      var last = '';
      list.forEach(function (s) {
        if (s.session_date !== last) {
          last = s.session_date;
          body.appendChild(h('div', { class:'day-title', text: bnDigits(fmtDate(s.session_date)) + '  ' + weekdayOf(s.session_date) }));
        }
        var studentPresent = (s.present_ids || []).indexOf(R.studentId) !== -1;
        var paraMap = (s.para_marks && typeof s.para_marks === 'object') ? s.para_marks : {};
        var stuPara = R.studentId ? cleanText(paraMap[R.studentId]) : '';
        var rowMeta = R.studentId
          ? (studentPresent ? 'উপস্থিত' : 'অনুপস্থিত') + ' · উস্তাজা: ' + (sessionUstazaNames(s)||'—') + (stuPara ? ' · পড়া: ' + stuPara : '')
          : 'উস্তাজা: ' + (sessionUstazaNames(s)||'—');
        var rowCounts = R.studentId
          ? h('span', { class: studentPresent ? 'g' : 'r', text: studentPresent ? 'উপস্থিত' : 'অনুপস্থিত' })
          : [h('span', { class:'g', text: bnDigits((s.present_ids||[]).length) + ' উপস্থিত' }), h('span', { class:'r', text: bnDigits((s.absent_ids||[]).length) + ' অনুপস্থিত' })];
        body.appendChild(h('button', { type:'button', class:'cls', onclick: function () { openReportSheet(s); } },
          h('div', {}, h('b', { text: batchName(s.batch_id) }), h('small', { text: rowMeta })),
          h('div', { class:'cnt' }, rowCounts)));
      });
    }

    async function refresh() {
      var my = ++seq;
      body.textContent = '';
      body.appendChild(loader());
      try {
        /* ৬০ দিনের বেশি পুরনো রিপোর্ট পরিষ্কার (pg_cron না থাকলেও নিশ্চিত) */
        try { await sb.rpc('purge_old_sessions', { p_days: 60 }); } catch (e) {}
        await loadSessions(R.from, R.to);
        if (R.batchId) await loadStudentsForBatch(R.batchId);
      }
      catch (e) {
        if (my !== seq || token !== S.rid) return;
        body.textContent = '';
        body.appendChild(errorBox(e, refresh));
        return;
      }
      if (my !== seq || token !== S.rid) return;
      sync();
      renderBody();
    }

    sync();
    refresh();
  }

  function openReportSheet(sess) {
    var titleEl = h('h3', { text: batchName(sess.batch_id) });
    var bodyEl = h('div', { class:'registration-modal-body' }, loader('স্টুডেন্ট লোড হচ্ছে…'));
    var actionsEl = h('div', { class:'modal-actions' });
    var closeBtn = h('button', { type:'button', class:'btn small', 'aria-label':'বন্ধ করুন' },
      ico('x'), h('span', { class:'btn-label', text:'বন্ধ করুন' }));
    actionsEl.appendChild(closeBtn);
    var card = h('div', { class:'modal-card registration-modal report-modal', role:'dialog', 'aria-modal':'true' },
      h('button', { type:'button', class:'modal-close', 'aria-label':'বন্ধ করুন', text:'×', onclick: function () { modal.close(); } }),
      titleEl,
      h('div', { class:'registration-modal-form' }, bodyEl, actionsEl));
    var modal = openCenteredModal(card, { backdropClass:'registration-backdrop', lockScroll:true });
    closeBtn.onclick = modal.close;
    loadStudentsForBatch(sess.batch_id).then(function () {
      if (!modal.host.classList.contains('open')) return;
      renderReportSheet(sess, { titleEl: titleEl, bodyEl: bodyEl, actionsEl: actionsEl, closeBtn: closeBtn, modal: modal });
    }).catch(function (e) {
      if (!modal.host.classList.contains('open')) return;
      bodyEl.textContent = '';
      bodyEl.appendChild(errorBox(e, function () { modal.close(); openReportSheet(sess); }));
    });
  }

  function renderReportSheet(sess, ui) {
    var present = (sess.present_ids||[]).map(function (id) { return S.stuMap[id]; }).filter(Boolean).sort(byRoll);
    var absent = (sess.absent_ids||[]).map(function (id) { return S.stuMap[id]; }).filter(Boolean).sort(byRoll);
    var bName = batchName(sess.batch_id);
    var marks = sess.marks && typeof sess.marks === 'object' ? sess.marks : {};
    var paraList = (sess.para_marks && typeof sess.para_marks === 'object') ? sess.para_marks : {};
    var canDelete = isAdmin() || sess.created_by === S.user.id;
    /* কপি — রিপোর্টের সব উপস্থিত স্টুডেন্টের তালিকা কপি হয় (শুধু নিজের টিক নয়)।
       অনুমতি: admin যেকোনো রিপোর্ট; যে উস্তাজা রিপোর্টটি জমা দিয়েছেন তিনি নিজের রিপোর্ট;
       ব্যাচ প্রধান (প্রধান উস্তাজা) নিজের তত্ত্বাবধানের ব্যাচের যেকোনো রিপোর্ট। */
    var submittedByMe = sess.created_by === S.user.id
      || Object.keys(marks).some(function (k) { return marks[k] && marks[k].by === S.user.id; });
    var canCopy = isAdmin() || submittedByMe || isPrimaryUstaza(sess.batch_id);

    var node = h('div', {},
      h('p', { class:'sheet-sub', text: bnDigits(fmtDate(sess.session_date)) + ' ' + weekdayOf(sess.session_date) + '   উস্তাজা: ' + (sessionUstazaNames(sess)||'—') }),
      h('div', { class:'counts' },
        h('span', { class:'badge green', text:'উপস্থিত ' + bnDigits(present.length) }),
        h('span', { class:'badge red', text:'অনুপস্থিত ' + bnDigits(absent.length) })));

    node.appendChild(h('div', { class:'group-title', text:'উপস্থিত (কে টিক দিয়েছেন)' }));
    if (present.length) {
      var ol = h('ol', { class:'present' });
      present.forEach(function (s) {
        var m = marks[s.id];
        var pv = cleanText(paraList[s.id]);
        var rightTxt = (m && m.name ? '[' + m.name + ']' : 'রোল ' + bnDigits(s.roll)) + (pv ? ' · পড়া: ' + bnDigits(pv) : '');
        ol.appendChild(h('li', {}, s.name, h('span', { class:'r', text: rightTxt })));
      });
      node.appendChild(ol);
    } else {
      node.appendChild(emptyState('কেউ উপস্থিত ছিল না।', { muted:true }));
    }

    node.appendChild(h('div', { class:'group-title red', text:'অনুপস্থিত' }));
    if (absent.length) {
      var ol2 = h('ol', { class:'present absent' });
      absent.forEach(function (s) { ol2.appendChild(h('li', {}, s.name, h('span', { class:'r', text:'রোল ' + bnDigits(s.roll) }))); });
      node.appendChild(ol2);
    } else {
      node.appendChild(emptyState('কেউ অনুপস্থিত ছিল না।', { muted:true }));
    }

    if (!canCopy) {
      node.appendChild(h('p', { class:'hint', style:'margin-top:10px;text-align:center', text:'কপি করা যায় শুধু নিজের জমা দেওয়া রিপোর্ট বা নিজের তত্ত্বাবধানের ব্যাচের রিপোর্ট।' }));
    }
    if (!canDelete) {
      node.appendChild(h('p', { class:'hint', style:'margin-top:10px;text-align:center', text:'রিপোর্ট মুছতে admin-এর অনুমতি লাগবে।' }));
    }

    ui.bodyEl.textContent = '';
    ui.bodyEl.appendChild(node);

    ui.actionsEl.textContent = '';
    ui.actionsEl.appendChild(h('button', { type:'button', class:'btn small', 'aria-label':'কপি করুন', disabled: !present.length || !canCopy, onclick: function () {
      var names = present.map(function (s) {
        var pv = cleanText(paraList[s.id]);
        return pv ? s.name + ' (পড়া: ' + pv + ')' : s.name;
      });
      var ustaza = displayUstazaName(sessionUstazaNames(sess)) || currentUstazaName();
      copyText(buildCopyText(sess.session_date, ustaza, bName, names));
    } }, ico('copy'), h('span', { class:'btn-label', text:'কপি করুন' })));
    ui.actionsEl.appendChild(h('button', { type:'button', class:'btn small action-edit', 'aria-label':'আমার টিক দিন', onclick: function () {
      S.att.batchId = sess.batch_id;
      S.att.date = sess.session_date;
      ui.modal.close();
      go('attendance');
    } }, ico('edit'), h('span', { class:'btn-label', text:'আমার টিক দিন' })));
    if (canDelete) {
      ui.actionsEl.appendChild(h('button', { type:'button', class:'btn small action-delete', 'aria-label':'পুরো রিপোর্ট মুছুন', onclick: function () {
        ui.modal.close();
        confirmBox('এই রিপোর্টটি সম্পূর্ণ মুছে ফেলবেন? সব উস্তাজার টিক ও লিংক-হাজিরার জমাও মুছে যাবে — স্টুডেন্টরা আবার হাজিরা দিতে পারবে।', 'হ্যাঁ, মুছুন', async function () {
          try {
            var r = await sb.from('sessions').delete().eq('id', sess.id);
            if (r.error) throw r.error;
            S.sessions = S.sessions.filter(function (x) { return x.id !== sess.id; });
            toast('রিপোর্ট মুছে ফেলা হয়েছে');
            go();
          } catch (e) { toastError(e); }
        });
      } }, ico('trash'), h('span', { class:'btn-label', text:'পুরো রিপোর্ট মুছুন' })));
    }
    ui.actionsEl.appendChild(ui.closeBtn);
  }

window.AttendanceFeatureViews.reports = viewReports;
