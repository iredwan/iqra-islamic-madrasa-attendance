window.AttendanceFeatureViews = window.AttendanceFeatureViews || {};
  /* ============================================================
     VIEW — Overview
     ============================================================ */
  function viewOverview(main, token) {
    var date = S.ov.date;
    main.appendChild(band('ওভারভিউ', dateBar({ date: date, onChange: function (d) { S.ov.date = d; go(); } })));
    var body = h('div', { class:'content' }, loader());
    main.appendChild(body);

    // Streak window: light columns. Selected day: full rows (report sheet needs `marks`). All in parallel.
    Promise.all([
      loadSessions(addDays(date, -STREAK_WINDOW_DAYS), addDays(date, -1), { light: true }),
      loadSessions(date, date),
      loadStudentsForBatches(S.batches.map(function (b) { return b.id; }))
    ]).then(function () {
      if (token !== S.rid) return;
      body.textContent = '';
      body.appendChild(overviewBody(date));
    }).catch(function (e) {
      if (token !== S.rid) return;
      body.textContent = '';
      body.appendChild(errorBox(e, function () { go(); }));
    });
  }

  function overviewBody(date) {
    var wrap = h('div');
    var isToday = date === S.today;
    var day = S.sessions.filter(function (s) { return s.session_date === date; });
    var totalActive = S.students.filter(function (s) { return s.is_active; }).length;

    var present = 0, absent = 0;
    day.forEach(function (s) {
      (s.present_ids || []).forEach(function (id) { if (isActive(id)) present++; });
      (s.absent_ids || []).forEach(function (id) { if (isActive(id)) absent++; });
    });
    var recorded = present + absent;
    var rate = recorded ? Math.round((present / recorded) * 100) : 0;
    var notHeld = Math.max(0, totalActive - recorded);

    var bar = h('div', { class:'bar' + (recorded ? '' : ' idle') }, h('i'));
    wrap.appendChild(h('section', { class:'panel' },
      h('div', { class:'nums' },
        h('div', { class:'num' }, h('b', { text: bnDigits(String(totalActive)) }), h('span', { text:'মোট স্টুডেন্ট' })),
        h('div', { class:'num good' }, h('b', { text: bnDigits(String(present)) }), h('span', { text:'উপস্থিত' })),
        h('div', { class:'num bad' }, h('b', { text: bnDigits(String(absent)) }), h('span', { text:'অনুপস্থিত' }))),
      bar,
      h('div', { class:'facts' },
        h('div', { class:'fact' }, h('b', { text: bnDigits(day.length) + '/' + bnDigits(S.batches.length) }), h('span', { text:'ব্যাচে ক্লাস হয়েছে' })),
        h('div', { class:'fact' }, h('b', { text: recorded ? bnDigits(String(rate)) + '%' : '—' }), h('span', { text:'উপস্থিতির হার' }))),
      notHeld && day.length ? h('p', { class:'note', text: 'যেসব ব্যাচে ক্লাস হয়নি, তাদের ' + bnDigits(notHeld) + ' জন হিসাবের বাইরে।' }) : null));
    setTimeout(function () { if (bar.firstChild) bar.firstChild.style.width = (recorded ? rate : 0) + '%'; }, 30);

    wrap.appendChild(h('div', { class:'h2', text: isToday ? 'আজকের ক্লাস' : 'এই দিনের ক্লাস' }));
    if (!day.length) {
      wrap.appendChild(h('div', { class:'muted-box', text:'এই দিনে কোনো ক্লাসের রিপোর্ট জমা হয়নি।' }));
    } else {
      var order = {};
      S.batches.forEach(function (b, i) { order[b.id] = i; });
      day.slice().sort(function (a, b) { return order[a.batch_id] - order[b.batch_id]; }).forEach(function (s) {
        wrap.appendChild(h('button', { type:'button', class:'cls', onclick: function () {
          ensureViewAssets('reports').then(function () { openReportSheet(s); }).catch(function (e) { toastError(e); });
        } },
          h('div', {}, h('b', { text: batchName(s.batch_id) }), h('small', { text: 'উস্তাজা: ' + (sessionUstazaNames(s) || '—') })),
          h('div', { class:'cnt' },
          h('span', { class:'g', text: bnDigits((s.present_ids||[]).length) + ' উপস্থিত' }),
          h('span', { class:'r', text: bnDigits((s.absent_ids||[]).length) + ' অনুপস্থিত' }))));
      });
      var held = {}; day.forEach(function (s) { held[s.batch_id] = true; });
      var miss = S.batches.filter(function (b) { return !held[b.id]; }).map(function (b) { return b.name; });
      if (miss.length) wrap.appendChild(h('div', { class:'muted-box', text:'ক্লাস হয়নি: ' + miss.join(', ') }));
    }

    var streaks = computeStreaks(date);
    var todayItems = [], longItems = [];
    day.forEach(function (s) {
      (s.absent_ids || []).forEach(function (id) {
        var st = S.stuMap[id];
        if (st && st.is_active) todayItems.push({ st: st, streak: streaks[id] || 1 });
      });
    });
    sortAbsent(todayItems);
    S.students.forEach(function (st) {
      if (st.is_active && (streaks[st.id] || 0) >= ALERT_STREAK) longItems.push({ st: st, streak: streaks[st.id] });
    });
    sortAbsent(longItems);
    var hot = todayItems.filter(function (i) { return i.streak >= ALERT_STREAK; }).length;

    wrap.appendChild(h('div', { class:'h2' }, 'অনুপস্থিতির তালিকা'));
    var seg = h('div', { class:'seg', role:'tablist' });
    var listBox = h('div');
    var modes = [
      { id:'today', label: (isToday ? 'আজকের' : 'এই দিনের') + ' অনুপস্থিত (' + todayItems.length + ')' },
      { id:'streak', label: 'টানা ' + ALERT_STREAK + '+ ক্লাস (' + longItems.length + ')' }
    ];
    function renderAbsent() {
      seg.textContent = '';
      modes.forEach(function (m) {
        seg.appendChild(h('button', { type:'button', role:'tab', class: S.ov.mode === m.id ? 'on' : '', text: m.label, onclick: function () { S.ov.mode = m.id; renderAbsent(); } }));
      });
      listBox.textContent = '';
      if (S.ov.mode === 'today') {
        if (!day.length) { listBox.appendChild(h('div', { class:'muted-box', text:'এই দিনে কোনো রিপোর্ট নেই।' })); return; }
        if (!todayItems.length) { listBox.appendChild(h('div', { class:'muted-box', text:'এই দিনে কেউ অনুপস্থিত নেই।' })); return; }
        if (hot) listBox.appendChild(h('div', { class:'group-title red', text:'টানা ' + ALERT_STREAK + '+ ক্লাসে অনুপস্থিত (' + hot + ' জন)' }));
        todayItems.forEach(function (it, idx) {
          if (hot && idx === hot) listBox.appendChild(h('div', { class:'group-title', text:'অন্যান্য (' + (todayItems.length - hot) + ' জন)' }));
          listBox.appendChild(absentRow(it));
        });
      } else {
        if (!longItems.length) { listBox.appendChild(h('div', { class:'muted-box', text:'কেউ টানা ' + ALERT_STREAK + ' ক্লাসে অনুপস্থিত নেই।' })); return; }
        longItems.forEach(function (it) { listBox.appendChild(absentRow(it)); });
      }
    }
    renderAbsent();
    wrap.appendChild(seg);
    wrap.appendChild(listBox);
    return wrap;
  }

  function absentRow(it) {
    var st = it.st;
    var hot = it.streak >= ALERT_STREAK;
    var badge = it.streak >= ALERT_STREAK
      ? h('span', { class:'badge red', text:'টানা ' + bnDigits(it.streak) + ' ক্লাস' })
      : it.streak === 2 ? h('span', { class:'badge amber', text:'টানা ২ ক্লাস' }) : null;
    var meta = [
      h('span', { text: 'রোল ' + bnDigits(st.roll) }),
      h('span', { text: batchName(st.batch_id) }),
      h('span', { text: st.phone })
    ];
    var primaryName = primaryUstazaName(st.batch_id);
    if (primaryName) meta.push(h('span', { text: 'প্রধান: ' + primaryName }));
    return h('div', { class:'ab' + (hot ? ' hot' : '') },
      h('div', { class:'ab-main' },
        h('div', { class:'ab-name', text: st.name }),
        h('div', { class:'ab-meta' }, meta)),
      h('div', { class:'ab-side' }, badge, h('div', { class:'ab-actions' }, contactLinks(st))));
  }

window.AttendanceFeatureViews.overview = viewOverview;
