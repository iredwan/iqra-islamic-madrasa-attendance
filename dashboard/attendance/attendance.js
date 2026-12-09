window.AttendanceFeatureViews = window.AttendanceFeatureViews || {};
  /* ============================================================
     🔗 লিংক-হাজিরা (Link Attendance)
     ============================================================ */
  var LINK_MINUTE_OPTIONS = [5, 10, 15, 30];
  var LINK_MINUTES_DEFAULT = 10;

  function linkPageUrl(code) {
    var url = new URL('dashboard/attendance/', document.baseURI);
    url.searchParams.set('link', code);
    return url.href;
  }
  function linkShareText(url) {
    return 'আজকের ক্লাসের হাজিরা দিতে এই লিংকে ঢুকে নিজের রোল নম্বর ও গোপন পিন (ফোনের শেষ ৪ ডিজিট) লিখে সাবমিট করুন:\n' + url;
  }
  function waShareHref(url) {
    return 'https://wa.me/?text=' + encodeURIComponent(linkShareText(url));
  }
  function linkShareIntro() {
    return 'আজকের ক্লাসের হাজিরা দিতে এই লিংকে ঢুকে নিজের রোল নম্বর ও গোপন পিন (ফোনের শেষ ৪ ডিজিট) লিখে সাবমিট করুন:';
  }
  /* ফোনে Web Share API: সিস্টেম শেয়ার-শিট থেকে WhatsApp/Messenger-এ সরাসরি অ্যাপে যায়।
     না থাকলে (ডেস্কটপ/পুরনো ব্রাউজার) wa.me নতুন ট্যাবে খোলে — আগের মতোই। */
  async function shareAttendanceLink(url) {
    if (navigator.share) {
      try {
        await navigator.share({ text: linkShareIntro(), url: url });
        return;
      } catch (e) {
        if (e && e.name === 'AbortError') return;
      }
    }
    window.open(waShareHref(url), '_blank', 'noopener,noreferrer');
  }
  function normalizeRoll(v) {
    return enDigits(v).replace(/[^0-9]/g, '');
  }
  function getDeviceId() {
    var d = LS.get('att.device');
    if (!d) {
      d = 'dev-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
      LS.set('att.device', d);
    }
    return d;
  }
  function chipsFor(left) {
    if (left <= 0) return { cls: 'count-chip bad', txt: 'লিংকের সময় শেষ' };
    var m = Math.floor(left / 60), s = left % 60;
    var warn = left <= 60 ? ' warn' : '';
    return {
      cls: 'count-chip' + warn,
      txt: 'সক্রিয় আছে আরও ' + bnDigits(String(m)) + ' মিনিট ' + bnDigits((s < 10 ? '0' : '') + s) + ' সেকেন্ড'
    };
  }

  async function fetchLinkMarks(batchId, date) {
    if (!batchId || !date || !S.madrasa) return [];
    try {
      var r = await sb.from('attendance_links')
        .select('id, code, created_by, ustaza_name, expires_at, submissions')
        .eq('batch_id', batchId).eq('session_date', date)
        .order('created_at', { ascending: false });
      if (r.error) return [];
      return r.data || [];
    } catch (e) { return []; }
  }

  function applyLinkMarks(links) {
    var A = S.att;
    if (!A.linkDismissed) A.linkDismissed = {};
    var uid = S.user ? S.user.id : null;
    var prev = A.linkMarks;
    A.linkMarks = {};
    (links || []).forEach(function (ln) {
      var ustaza = cleanText(ln.ustaza_name) || 'উস্তাজা';
      var mine = ln.created_by === uid;
      var subs = ln.submissions && typeof ln.submissions === 'object' ? ln.submissions : {};
      Object.keys(subs).forEach(function (sid) {
        var st = S.stuMap[sid];
        if (!st || !st.is_active) return;
        if (A.linkDismissed[sid]) { delete A.myMarks[sid]; return; }
        A.linkMarks[sid] = {
          ustaza: ustaza, by: ln.created_by, lnId: ln.id,
          at: (subs[sid] && subs[sid].at) || (prev[sid] && prev[sid].at) || null
        };
        if (mine && !A.othersMarks[sid]) A.myMarks[sid] = true;
      });
    });
  }

  async function removeLinkMark(sid, lm) {
    if (!lm || !lm.lnId) return;
    if (!(isAdmin() || lm.by === (S.user && S.user.id))) {
      toast('শুধু লিংক তৈরিকারী বা admin এই জমা মুছতে পারবে', true);
      return;
    }
    try {
      var r = await sb.rpc('link_remove', { p_link_id: lm.lnId, p_student_id: sid });
      if (r.error) throw r.error;
      toast('লিংক-হাজিরা মুছে ফেলা হয়েছে');
      try { document.dispatchEvent(new CustomEvent('att:linkchanged')); } catch (e2) {}
    } catch (e) { toastError(e); }
  }

  function openLinkAttendanceSheet() {
    var startBatch = batchById(S.att.batchId) ? S.att.batchId : (S.batches[0] ? S.batches[0].id : null);
    if (!startBatch) { toast('আগে একটি ব্যাচ যুক্ত করুন', true); return; }

    var selWrap = batchSelect(startBatch, function () {});
    var sel = selWrap.querySelector('select');
    var durSel = h('select', { class: 'sel', 'aria-label': 'লিংক মেয়াদ' });
    LINK_MINUTE_OPTIONS.forEach(function (m) {
      durSel.appendChild(h('option', { value: String(m), text: bnDigits(String(m)) + ' মিনিট' }));
    });
    durSel.value = String(LINK_MINUTES_DEFAULT);

    var errP = h('p', { class: 'form-error', hidden: '' });
    var createBtn = h('button', { type: 'submit', class: 'btn block' }, ico('link'), 'লিংক তৈরি করুন');

    var activeCount = h('span', { class: 'count', text: '0' });
    var activeBox = h('div');
    var activeRows = [];
    function paintActive() {
      activeBox.textContent = '';
      var now = Date.now();
      var rows = activeRows.filter(function (r) { return new Date(r.expires_at).getTime() > now; });
      activeCount.textContent = bnDigits(String(rows.length));
      if (!rows.length) {
        activeBox.appendChild(h('div', { class: 'link-note', text: 'এখন কোনো লিংক সক্রিয় নেই। নিচ থেকে নতুন লিংক তৈরি করুন।' }));
        return;
      }
      rows.forEach(function (r) {
        var left = Math.max(0, Math.round((new Date(r.expires_at).getTime() - now) / 1000));
        var m = Math.floor(left / 60), s = left % 60;
        var url = linkPageUrl(r.code);
        activeBox.appendChild(h('div', { class: 'sub-row' },
          h('button', {
            type: 'button', class: 'sub-open', title: 'লিংক-প্যানেল খুলুন',
            onclick: function () { openLinkActivePanel(activeInfoOf(r)); }
          },
            h('span', { class: 'sub-name', text: batchName(r.batch_id) }),
            h('span', { class: 'sub-time', text: 'আরও ' + bnDigits(String(m)) + ' মি ' + bnDigits((s < 10 ? '0' : '') + s) + ' সে' })),
          h('button', { type: 'button', class: 'sub-rm copy', title: 'মেসেজসহ কপি', 'aria-label': 'মেসেজসহ কপি', onclick: function () { copyText(linkShareText(url)); } }, ico('copy')),
          h('button', { type: 'button', class: 'sub-rm wa', title: 'শেয়ার করুন', 'aria-label': 'শেয়ার করুন', onclick: function () { shareAttendanceLink(url); } }, ico('share'))));
      });
    }
    function activeInfoOf(r) {
      var left = Math.max(1, Math.round((new Date(r.expires_at).getTime() - Date.now()) / 1000));
      return {
        id: r.id, code: r.code, batch_id: r.batch_id, batch_name: batchName(r.batch_id),
        madrasa_id: S.madrasa.id, created_by: r.created_by, ustaza_name: r.ustaza_name,
        session_date: r.session_date || S.today, duration_min: null, valid_seconds: left, count: null
      };
    }
    async function fetchActive() {
      try {
        var r = await sb.from('attendance_links')
          .select('id, code, batch_id, created_by, ustaza_name, session_date, expires_at')
          .eq('madrasa_id', S.madrasa.id)
          .gt('expires_at', new Date().toISOString())
          .order('created_at', { ascending: false });
        if (r.error || !r.data || !document.body.contains(activeBox)) return;
        activeRows = r.data.filter(function (x) { return !x.session_date || x.session_date === S.today; });
        paintActive();
      } catch (e) {}
    }

    var form = h('form', { autocomplete: 'off' },
      h('p', { class: 'hint', style: 'margin:0 0 10px', text: 'স্টুডেন্টরা লিংকে গিয়ে নিজের রোল নম্বর লিখে সাবমিট করলেই হাজিরা হয়ে যাবে — স্টুডেন্টদের লগইন লাগবে না। লিংক নির্দিষ্ট সময় পর্যন্ত সক্রিয় থাকবে।' }),
      h('div', { class: 'section-head' }, h('h2', {}, 'চালু লিংক ', activeCount)),
      activeBox,
      h('div', { class: 'section-head', style: 'margin-top:14px' }, h('h2', {}, 'নতুন লিংক তৈরি করুন')),
      errP,
      h('div', { class: 'form-field' }, h('label', { class: 'field-label', text: 'ব্যাচ' }), selWrap),
      h('div', { class: 'form-field' }, h('label', { class: 'field-label', text: 'লিংক সক্রিয় থাকবে' }), h('div', { class: 'select-wrap' }, durSel)),
      createBtn);

    form.addEventListener('submit', async function (e) {
      e.preventDefault();
      errP.hidden = true;
      if (!sel.value || !batchById(sel.value)) { errP.textContent = 'ব্যাচ বেছে নিন'; errP.hidden = false; return; }
      createBtn.disabled = true;
      createBtn.textContent = 'লিংক তৈরি হচ্ছে…';
      try {
        var r = await sb.rpc('link_create', {
          p_batch_id: sel.value,
          p_date: S.today,
          p_duration_min: parseInt(durSel.value, 10) || LINK_MINUTES_DEFAULT
        });
        if (r.error) throw r.error;
        openLinkActivePanel(r.data);
      } catch (err) {
        errP.textContent = errText(err);
        errP.hidden = false;
        createBtn.disabled = false;
        createBtn.textContent = 'লিংক তৈরি করুন';
      }
    });

    openSheet('লিংক দিয়ে হাজিরা', form);
    fetchActive();
    var activePaintT = setInterval(function () {
      if (!document.body.contains(activeBox)) { clearInterval(activePaintT); return; }
      paintActive();
    }, 3000);
    var activeFetchT = setInterval(function () {
      if (!document.body.contains(activeBox)) { clearInterval(activeFetchT); return; }
      fetchActive();
    }, 25000);
  }

  function openLinkActivePanel(info) {
    var url = linkPageUrl(info.code);
    var deadline = Date.now() + ((info.valid_seconds || (info.duration_min * 60) || 600) * 1000);
    var lnCreatedBy = info.created_by || null;

    var chip = h('span', { class: 'count-chip' });
    var urlIn = h('input', {
      class: 'text-input', readonly: '', value: url, 'aria-label': 'হাজিরার লিংক',
      onclick: function () { try { urlIn.select(); } catch (e) {} }
    });
    var copyBtn = h('button', { type: 'button', class: 'btn', onclick: function () { copyText(linkShareText(url)); } }, ico('copy'), 'মেসেজসহ কপি');
    var shareBtn = h('button', { type: 'button', class: 'btn ghost', onclick: function () { shareAttendanceLink(url); } }, ico('share'), ' শেয়ার করুন');
    var subCount = h('b', { text: '0' });
    var subBox = h('div');
    var pinListBox = h('div', { hidden: '' });
    var expiredBox = h('div', { class: 'link-note', hidden: '', text: 'লিংকের সময় শেষ। চাইলে আবার নতুন লিংক তৈরি করুন।' });
    var newBtn = h('button', {
      type: 'button', class: 'btn ghost block', hidden: '', style: 'margin-top:10px',
      onclick: function () { openLinkAttendanceSheet(); }
    }, ico('refresh'), 'নতুন লিংক তৈরি করুন');

    var panel = h('div', {},
      h('p', { class: 'hint', style: 'margin:0 0 8px', text: 'ব্যাচ: ' + (info.batch_name || batchName(info.batch_id)) + ' · ' + bnDigits(fmtDate(info.session_date || S.today)) }),
      h('div', { style: 'text-align:center' }, chip),
      h('div', { class: 'link-url' }, urlIn),
      h('div', { class: 'link-actions' }, copyBtn, shareBtn),
      h('div', { class: 'link-sub-count' }, h('span', { text: 'লিংকে জমা হয়েছে:' }), h('span', {}, subCount, ' জন')),
      subBox,
      h('button', { type: 'button', class: 'btn ghost block', style: 'margin-top:12px', onclick: function () { togglePins(); } }, ico('key'), 'স্টুডেন্টদের পিন তালিকা'),
      pinListBox,
      expiredBox,
      newBtn);
    openSheet('লিংক দিয়ে হাজিরা', panel);

    loadStudentsForBatch(info.batch_id).catch(function () {});
    fetchSubs();

    function togglePins() {
      if (!pinListBox.hidden) { pinListBox.hidden = true; return; }
      pinListBox.textContent = '';
      var list = studentsOf(info.batch_id, true);
      if (!list.length) {
        pinListBox.appendChild(h('div', { class: 'link-note', text: 'এই ব্যাচে কোনো স্টুডেন্ট নেই।' }));
      }
      list.forEach(function (st) {
        var pin = effectiveLinkPin(st);
        pinListBox.appendChild(h('div', { class: 'sub-row' },
          h('span', { class: 'sub-roll', text: bnDigits(String(st.roll)) }),
          h('span', { class: 'sub-name', text: st.name }),
          h('span', { class: 'sub-time', text: 'পিন: ' + (pin ? bnDigits(pin) : '—') })));
      });
      pinListBox.hidden = false;
    }

    function alive() { return document.body.contains(panel); }

    var allSubs = {};
    var allLinkOf = {};

    function paintSubs() {
      var canManage = isAdmin() || lnCreatedBy === (S.user && S.user.id);
      var ids = Object.keys(allSubs).filter(function (sid) { return !!S.stuMap[sid]; });
      subCount.textContent = bnDigits(String(ids.length));
      subBox.textContent = '';
      ids.sort(function (a, b) { return byRoll(S.stuMap[a], S.stuMap[b]); }).forEach(function (sid) {
        var st = S.stuMap[sid];
        var w = allSubs[sid] || {};
        subBox.appendChild(h('div', { class: 'sub-row' },
          h('span', { class: 'sub-roll', text: bnDigits(String(st.roll)) }),
          h('span', { class: 'sub-name', text: st.name }),
          w.at ? h('span', { class: 'sub-time', text: fmtTime(w.at) }) : null,
          canManage ? h('button', {
            type: 'button', class: 'sub-rm action-delete', title: 'লিংক-হাজিরা মুছে ফেলুন', 'aria-label': st.name + ' এর লিংক-হাজিরা মুছে ফেলুন',
            onclick: function () { removeSub(sid); }
          }, ico('trash')) : null));
      });
      if (!ids.length) {
        subBox.appendChild(h('div', { class: 'link-note', text: 'এখনো কেউ জমা দেয়নি। লিংক শেয়ার করার পর জমাগুলো এখানে দেখা যাবে।' }));
      }
    }

    function removeSub(sid) {
      var st = S.stuMap[sid];
      var lid = allLinkOf[sid];
      if (!lid) return;
      confirmBox('"' + (st ? st.name : 'এই স্টুডেন্ট') + '" এর লিংক-হাজিরা মুছে ফেলবেন? সে আবার হাজিরা দিতে পারবে।', 'হ্যাঁ, মুছুন', async function () {
        try {
          var r = await sb.rpc('link_remove', { p_link_id: lid, p_student_id: sid });
          if (r.error) throw r.error;
          delete S.att.linkMarks[sid];
          delete S.att.myMarks[sid];
          delete allSubs[sid];
          toast('লিংক-হাজিরা মুছে ফেলা হয়েছে');
          try { document.dispatchEvent(new CustomEvent('att:linkchanged')); } catch (e2) {}
          paintSubs();
        } catch (e) { toastError(e); }
      });
    }

    function tick() {
      if (!alive()) { clearInterval(tickT); return; }
      var left = Math.max(0, Math.round((deadline - Date.now()) / 1000));
      var c = chipsFor(left);
      chip.className = c.cls;
      chip.textContent = c.txt;
      expiredBox.hidden = left > 0;
      newBtn.hidden = left > 0;
      if (left <= 0) clearInterval(tickT);
    }
    var tickT = setInterval(tick, 1000);
    tick();

    async function fetchSubs() {
      try {
        var r = await sb.from('attendance_links')
          .select('id, created_by, expires_at, submissions')
          .eq('batch_id', info.batch_id).eq('session_date', info.session_date || S.today)
          .order('created_at', { ascending: false });
        if (r.error || !r.data || !alive()) return;
        var merged = {}, linkOf = {};
        r.data.forEach(function (row) {
          if (row.created_by && !lnCreatedBy) lnCreatedBy = row.created_by;
          var subs = row.submissions && typeof row.submissions === 'object' ? row.submissions : {};
          Object.keys(subs).forEach(function (sid) {
            if (!(sid in merged)) { merged[sid] = subs[sid] || {}; linkOf[sid] = row.id; }
          });
          if (row.id === info.id && row.expires_at) {
            var secs = Math.max(0, Math.round((new Date(row.expires_at).getTime() - Date.now()) / 1000));
            deadline = Date.now() + secs * 1000;
          }
        });
        allSubs = merged;
        allLinkOf = linkOf;
        paintSubs();
      } catch (e) {}
    }
    async function poll() {
      if (!alive()) { clearInterval(pollT); return; }
      await fetchSubs();
    }
    var pollT = setInterval(poll, 8000);
    fetchSubs();
  }

  function renderLinkStudentPage(code) {
    code = String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    var info = null;
    var deadline = 0;
    var savedRoll = LS.get('att.link.' + code) || '';
    var tickT = null, pollT = null;
    var chip = h('span', { class: 'count-chip', style: 'display:none' });
    var box = h('div', {}, loader('লিংক যাচাই হচ্ছে…'));

    authShell('উপস্থিতি দিন', 'রোল নম্বর দিয়ে হাজিরা নিশ্চিত করুন', box);
    load();

    function alive() { return document.body.contains(box); }
    function stopTimers() {
      if (tickT) clearInterval(tickT);
      if (pollT) clearInterval(pollT);
      tickT = null; pollT = null;
    }
    function tickNow() {
      if (!alive() || !document.body.contains(chip)) { if (tickT) clearInterval(tickT); return; }
      var left = Math.max(0, Math.round((deadline - Date.now()) / 1000));
      var c = chipsFor(left);
      chip.className = c.cls;
      chip.textContent = c.txt;
      if (left <= 0) {
        clearInterval(tickT);
        if (info) info.status = 'expired';
        if (box.querySelector('form')) paintExpired();
      }
    }
    function startTick() {
      if (tickT) clearInterval(tickT);
      tickNow();
      tickT = setInterval(tickNow, 1000);
    }

    async function load() {
      try {
        var res = await sb.rpc('link_info', { p_code: code, p_roll: savedRoll || null, p_device: getDeviceId() });
        if (res.error) throw res.error;
        info = res.data || {};
      } catch (e) {
        box.textContent = '';
        box.appendChild(errorBox(e, load));
        return;
      }
      if (!alive()) return;
      if (info.status === 'not_found') { paintNotFound(); return; }
      deadline = Date.now() + (info.seconds_left || 0) * 1000;
      if (info.submitted) { paintSuccess(info.student_name, info.student_roll || savedRoll, true); return; }
      if (info.device_used) { paintDeviceUsed(info.device_name, info.device_roll); return; }
      if (info.status === 'expired') { paintExpired(); return; }
      paintForm();
    }

    function classLine() {
      return 'ক্লাস: ' + ((info && info.batch_name) || '—')
        + ' · ' + bnDigits(fmtDate((info && info.session_date) || S.today))
        + ((info && info.ustaza_name) ? ' · উস্তাজা: ' + info.ustaza_name : '');
    }

    function paintForm() {
      box.textContent = '';
      var errP = h('p', { class: 'form-error', hidden: '' });
      var rollIn = h('input', {
        class: 'text-input roll-input', type: 'text', inputmode: 'numeric', maxlength: '12',
        placeholder: 'রোল নম্বর', autocomplete: 'off', enterkeyhint: 'next'
      });
      var pinIn = h('input', {
        class: 'text-input roll-input', type: 'password', inputmode: 'numeric', maxlength: '8',
        placeholder: 'গোপন পিন', autocomplete: 'off', enterkeyhint: 'go'
      });
      var pinHint = h('p', { class: 'link-note', style: 'display:none;margin:0 0 10px' });
      var btn = h('button', { type: 'submit', class: 'btn block' }, ico('tick'), 'সাবমিট করুন');

      var form = h('form', { autocomplete: 'off' },
        h('p', { class: 'link-status-line' }, h('b', { text: (info && info.batch_name) || '' }),
          (((info && info.ustaza_name) ? ' · উস্তাজা: ' + info.ustaza_name : ''))),
        chip,
        errP,
        h('div', { class: 'form-field' }, h('label', { class: 'field-label', text: 'আপনার রোল নম্বর' }), rollIn),
        h('div', { class: 'form-field' }, h('label', { class: 'field-label', text: 'আপনার গোপন পিন' }), pinIn),
        pinHint,
        h('p', { class: 'hint', style: 'margin:0 0 10px', text: 'পিন জানা না থাকলে উস্তাজার সাথে যোগাযোগ করুন (সাধারণত আপনার ফোনের শেষ ৪ সংখ্যা)। শুধু নিজের হাজিরা দিন।' }),
        btn,
        h('p', { class: 'hint', style: 'text-align:center;margin:10px 0 0', text: (info && info.madrasa_name ? info.madrasa_name + ' · ' : '') + bnDigits(fmtDate((info && info.session_date) || S.today)) + (info && info.count ? ' · এখন পর্যন্ত জমা ' + bnDigits(String(info.count)) + ' জন' : '') }));

      var probeT = null;
      function probeRoll() {
        clearTimeout(probeT);
        var roll = normalizeRoll(rollIn.value);
        if (!roll) { pinHint.style.display = 'none'; return; }
        probeT = setTimeout(async function () {
          try {
            var res = await sb.rpc('link_info', { p_code: code, p_roll: roll, p_device: getDeviceId() });
            if (res.error || !res.data) return;
            if (!document.body.contains(pinHint) || normalizeRoll(rollIn.value) !== roll) return;
            var d = res.data;
            if (d.pin_from === 'phone' && d.phone_prefix) {
              pinHint.textContent = 'আপনার ফোন: ' + bnDigits(d.phone_prefix) + '•••• — পিন হলো বাকি ৪ সংখ্যা';
              pinHint.style.display = '';
            } else if (d.pin_from === 'custom') {
              pinHint.textContent = 'এই রোলের পিন উস্তাজা নিজে সেট করেছেন';
              pinHint.style.display = '';
            } else {
              pinHint.style.display = 'none';
            }
          } catch (e) {}
        }, 500);
      }
      rollIn.addEventListener('input', probeRoll);

      async function submitRoll() {
        errP.hidden = true;
        var roll = normalizeRoll(rollIn.value);
        var pin = normalizeRoll(pinIn.value);
        if (!roll) { errP.textContent = 'আগে রোল নম্বর লিখুন'; errP.hidden = false; rollIn.focus(); return; }
        if (!pin) { errP.textContent = 'আপনার গোপন পিন লিখুন'; errP.hidden = false; pinIn.focus(); return; }
        btn.disabled = true;
        btn.textContent = 'সাবমিট হচ্ছে…';
        try {
          var res = await sb.rpc('link_submit', { p_code: code, p_roll: roll, p_pin: pin, p_device: getDeviceId() });
          if (res.error) throw res.error;
          var d = res.data || {};
          if (d.status === 'ok' || d.status === 'already') {
            savedRoll = String(d.roll || roll);
            LS.set('att.link.' + code, savedRoll);
            paintSuccess(d.name, savedRoll, d.status === 'already');
            return;
          }
          if (d.status === 'expired') { paintExpired(); return; }
          if (d.status === 'device_used') { paintDeviceUsed(d.name, d.roll); return; }
          if (d.status === 'blocked') {
            errP.textContent = d.message || 'চেষ্টার সীমা শেষ। উস্তাজার সাথে যোগাযোগ করুন।';
            errP.hidden = false;
            return;
          }
          errP.textContent = d.message || 'সমস্যা হয়েছে, আবার চেষ্টা করুন।';
          errP.hidden = false;
        } catch (err) {
          errP.textContent = errText(err);
          errP.hidden = false;
        }
        btn.disabled = false;
        btn.textContent = 'সাবমিট করুন';
      }
      form.addEventListener('submit', function (e) { e.preventDefault(); submitRoll(); });

      chip.style.display = '';
      box.appendChild(form);
      try { rollIn.focus(); } catch (e) {}
      startTick();
    }

    function paintSuccess(name, roll, already) {
      box.textContent = '';
      var okc = h('div', { class: 'ok-circle' });
      okc.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 12.5l5 5 10-11"/></svg>';
      var line = (name ? name + ' · রোল ' + bnDigits(String(roll || '')) : 'রোল ' + bnDigits(String(roll || '')));
      chip.style.display = '';
      box.appendChild(h('div', { class: 'link-ok' },
        okc,
        h('h2', { text: already ? 'উপস্থিতি আগেই হয়ে ছিল ✓' : 'উপস্থিতি হয়ে গেছে ✓' }),
        h('p', { class: 'link-status-line', text: line }),
        h('p', { class: 'hint', text: classLine() }),
        chip,
        h('p', { class: 'link-note', text: 'এক ডিভাইস থেকে এক লিংকে একবারই হাজিরা দেওয়া যায় — শুধু নিজের হাজিরা দিন।' })));
      startTick();
    }

    function paintDeviceUsed(name, roll) {
      box.textContent = '';
      chip.style.display = 'none';
      box.appendChild(h('div', { class: 'link-ok' },
        h('h2', { text: 'হাজিরা ইতিমধ্যে দেওয়া হয়েছে' }),
        h('p', { class: 'link-status-line', text: 'এই ডিভাইস থেকে আগেই '
          + (name ? name + (roll ? ' (রোল ' + bnDigits(String(roll)) + ')' : '') : 'একজন স্টুডেন্ট')
          + ' এর হাজিরা জমা হয়েছে।' }),
        h('p', { class: 'hint', text: 'এক ডিভাইসে এক লিংকে একবারই হাজিরা দেওয়া যায় — শুধু নিজের হাজিরা দিন।' })));
    }

    function paintExpired() {
      box.textContent = '';
      chip.style.display = 'none';
      box.appendChild(h('div', { class: 'link-ok' },
        h('h2', { text: 'লিংকের সময় শেষ' }),
        h('p', { class: 'link-status-line', text: savedRoll
          ? 'রোল ' + bnDigits(savedRoll) + ' এর উপস্থিতি আগেই জমা হয়ে গেছে। ভিন্ন স্টুডেন্ট হলে উস্তাজার কাছ থেকে নতুন লিংক নিয়ে আবার চেষ্টা করুন।'
          : 'হাজিরার লিংকটি আর সক্রিয় নেই। উস্তাজার কাছ থেকে নতুন লিংক নিন।' }),
        h('p', { class: 'hint', text: classLine() })));
    }

    function paintNotFound() {
      stopTimers();
      box.textContent = '';
      box.appendChild(h('div', { class: 'errbox' },
        h('p', { text: 'লিংকটি পাওয়া যায়নি বা মেয়াদ শেষ।' }),
        h('p', { class: 'hint', text: 'উস্তাজার কাছ থেকে নতুন হাজিরার লিংক নিন।' })));
    }

    pollT = setInterval(async function () {
      if (!alive()) { stopTimers(); return; }
      try {
        var res = await sb.rpc('link_info', { p_code: code, p_roll: null, p_device: getDeviceId() });
        if (res.error || !res.data) return;
        var d = res.data;
        if (d.status === 'not_found') { stopTimers(); paintNotFound(); return; }
        deadline = Date.now() + (d.seconds_left || 0) * 1000;
        info = d;
        if (d.status === 'expired') tickNow();
      } catch (e) {}
    }, 30000);
  }

  /* ============================================================
     VIEW — Attendance (Cooperative Marks)
     ============================================================ */
  function draftKey(b, d) { return 'att.draft.' + b + '.' + d; }

  function viewAttendance(main, token) {
    var A = S.att;
    if (!S.batches.length) {
      main.appendChild(band('হাজিরা'));
      main.appendChild(h('div', { class:'content' },
        h('div', { class:'muted-box', text:'কোনো ব্যাচ নেই। "স্টুডেন্ট" ট্যাব থেকে ব্যাচ যুক্ত করুন।' })));
      return;
    }
    if (!batchById(A.batchId)) {
      var last = LS.get('att.batch');
      A.batchId = batchById(last) ? last : S.batches[0].id;
    }
    if (A.date > S.today) A.date = S.today;
    var ctxToken = 0;

    var scroller = h('div', { class:'att-scroll' });
    scroller.appendChild(band('হাজিরা নিন',
      h('label', { class:'field-label', text:'ব্যাচ' }),
      batchSelect(A.batchId, function (v) { A.batchId = v; LS.set('att.batch', v); go(); }),
      h('button', { type:'button', class:'btn ghost small', style:'margin-top:10px', onclick: function () { openLinkAttendanceSheet(); } }, ico('link'), 'লিংক দিয়ে হাজিরা'),
      dateBar({ date: A.date, onChange: function (d) { A.date = d; go(); } })));

    var ustazaList = h('datalist', { id:'ustazaList' });
    var seen = {};
    S.sessions.forEach(function (s) {
      (s.ustaza_name || '').split(',').forEach(function (n) {
        n = cleanText(n);
        if (n && !seen[n]) { seen[n] = true; ustazaList.appendChild(h('option', { value: n })); }
      });
    });

    var canEditUstazaName = isAdmin() || isPrimaryUstaza(A.batchId);
    var nameOptions = [];
    S.members.filter(function (m) { return m.role !== MARKETING_LEADER_ROLE; }).forEach(function (m) {
      var name = cleanText(m.full_name || '');
      if (name && nameOptions.indexOf(name) === -1) nameOptions.push(name);
    });
    var initialUstaza = currentUstazaName();
    var ustazaInput = canEditUstazaName
      ? h('select', { class:'sel', id:'ustazaName', 'aria-label':'উস্তাজার নাম' })
      : h('input', {
        class:'text-input', type:'text', id:'ustazaName', readonly:'',
        value: currentUstazaName()
      });
    if (canEditUstazaName) {
      nameOptions.forEach(function (name) {
        ustazaInput.appendChild(h('option', { value: name, text: name }));
      });
      if (initialUstaza && nameOptions.indexOf(initialUstaza) === -1) {
        ustazaInput.appendChild(h('option', { value: initialUstaza, text: initialUstaza }));
      }
      ustazaInput.value = initialUstaza;
    }
    ustazaInput.addEventListener('input', function () {
      A.ustaza = cleanText(ustazaInput.value);
      LS.set('att.ustaza', A.ustaza);
      markDirty();
      fillResult();
    });
    ustazaInput.addEventListener('change', function () {
      A.ustaza = cleanText(ustazaInput.value);
      LS.set('att.ustaza', A.ustaza);
      markDirty();
      fillResult();
    });

    var statusEl = h('div');
    var summaryEl = h('div');
    var listEl = h('div');
    var attendanceSearchInput = h('input', {
      type:'search', class:'text-input', placeholder:'নাম বা রোল নম্বর দিয়ে খুঁজুন',
      autocomplete:'off',
      'aria-label':'নাম বা রোল নম্বর দিয়ে স্টুডেন্ট খুঁজুন'
    });

    var paraModeIn = h('input', { type: 'checkbox', checked: !!A.paraMode, onchange: function () {
      A.paraMode = !!paraModeIn.checked;
      if (!A.paraMode) {
        A.para = {};
        Object.keys(A.paraBase || {}).forEach(function (k) { A.para[k] = A.paraBase[k]; });
        A.paraDirty = false;
      }
      fillList();
      fillResult();
    } });
    var paraToggle = h('label', { class: 'para-toggle' },
      paraModeIn,
      h('span', { text: 'আপনি কি পড়ার মার্ক যুক্ত করতে চান?' }));
    var totalCountEl = h('span', { class:'count', text:'0' });
    var resultEl = h('div');
    var actionBarRow = h('div', { class:'btn-row end' });
    var actionBar = h('div', { class:'att-actions', hidden:'' }, actionBarRow);

    var card = h('section', { class:'card', style:'margin-top:16px' },
      h('div', { class:'section' },
        h('label', { class:'field-label', for:'ustazaName', text:'আপনার নাম (উস্তাজা)' }),
        canEditUstazaName ? h('div', { class:'select-wrap' }, ustazaInput) : ustazaInput,
        ustazaList,
        h('p', { class:'hint', text: canEditUstazaName
          ? 'আপনি প্রধান উস্তাজা হিসেবে তালিকা থেকে নাম বেছে দিতে পারবেন। অন্য উস্তাজাের টিক লক থাকবে।'
          : 'আপনার নাম পরিবর্তন করা যাবে না। অন্য উস্তাজাের টিক লক থাকবে — আপনি কেবল ফাঁকা ঘরে টিক দিতে পারবেন।' })),
      h('div', { class:'section' },
        h('div', { class:'section-head' },
          h('h2', {}, 'নামের তালিকা', totalCountEl),
          h('div', { class:'link-btns' },
            h('button', { type:'button', class:'link-btn', text:'সব ফাঁকা টিক', onclick: function () { setAll(true); } }),
            h('button', { type:'button', class:'link-btn', text:'আমার টিক বাতিল', onclick: function () { setAll(false); } }))),
        statusEl, summaryEl, paraToggle,
        h('div', { class:'attendance-search' },
          h('label', { class:'field-label', text:'স্টুডেন্ট খুঁজুন' }),
          attendanceSearchInput),
        listEl),
      h('div', { class:'section' },
        h('div', { class:'section-head' }, h('h2', { text:'মিলিত উপস্থিত তালিকা' })),
        resultEl));
    scroller.appendChild(h('div', { class:'content' }, card));
    main.appendChild(scroller);
    main.appendChild(actionBar);
    document.body.classList.add('att-locked');

    function activeStudents() { return studentsOf(A.batchId, true); }
    function myCount() { return activeStudents().filter(function (s) { return A.myMarks[s.id]; }).length; }
    function othersCount() { return activeStudents().filter(function (s) { return A.othersMarks[s.id]; }).length; }
    function totalPresent() { return activeStudents().filter(function (s) { return A.myMarks[s.id] || A.othersMarks[s.id]; }).length; }

    function attendanceSearchQuery() {
      return enDigits(cleanText(attendanceSearchInput.value)).toLowerCase();
    }

    function matchingAttendanceStudents(query) {
      return activeStudents().filter(function (st) {
        return st.name.toLowerCase().indexOf(query) !== -1
          || enDigits(String(st.roll)).toLowerCase().indexOf(query) !== -1;
      });
    }

    attendanceSearchInput.addEventListener('input', fillList);

    function allPresent() {
      return activeStudents().filter(function (s) { return A.myMarks[s.id] || A.othersMarks[s.id]; })
        .map(function (s) {
          var o = A.othersMarks[s.id];
          return { name: s.name, by: A.myMarks[s.id] ? null : (o && o.name) };
        });
    }

    function saveDraft() {
      var ids = Object.keys(A.myMarks).filter(function (k) { return A.myMarks[k]; });
      LS.set(draftKey(A.batchId, A.date), JSON.stringify({ myMarks: ids, ustaza: A.ustaza, para: A.para }));
    }
    function markDirty() { A.dirty = true; saveDraft(); fillStatus(); }
    function updateStudentAttendance(st, checked) {
      if (A.othersMarks[st.id]) return;
      if (checked) {
        A.myMarks[st.id] = true;
        delete A.linkDismissed[st.id];
      } else {
        var hadPara = !!cleanText(A.para[st.id]);
        delete A.myMarks[st.id];
        delete A.para[st.id];
        if (hadPara) A.paraDirty = true;
        if (A.linkMarks[st.id]) {
          A.linkDismissed[st.id] = true;
          removeLinkMark(st.id, A.linkMarks[st.id]);
        }
      }
    }

    function fillStatus() {
      statusEl.textContent = '';
      var cls, text;
        if (A.dirty) { cls='dirty'; text='আপনার টিক / পড়া মার্ক এখনো জমা হয়নি। নিচের "জমা দিন" বোতামে চাপলে সেভ হবে — অন্যের টিক অটুট থাকবে।'; }
      else if (A.existing) { cls='ok'; text='এই তারিখের রিপোর্ট আছে (শেষ আপডেট ' + bnDigits(fmtTime(A.existing.updated_at || A.existing.created_at)) + ')'; }
      else { cls='new'; text='এই তারিখের রিপোর্ট এখনো তৈরি হয়নি।'; }
      statusEl.appendChild(h('div', { class:'status ' + cls }, h('span', { class:'status-text', text: text })));
    }

    function fillSummary() {
      summaryEl.textContent = '';
      var names = {};
      Object.keys(A.othersMarks).forEach(function (sid) {
        var n = A.othersMarks[sid].name;
        if (n) names[n] = true;
      });
      var others = Object.keys(names);
      if (!others.length && !myCount()) return;
      summaryEl.appendChild(h('div', { class:'marks-summary' },
        others.length ? h('div', { text:'অন্য যাঁরা জমা দিয়েছেন: ' + others.join(', ') }) : null,
        h('div', { class:'lock-line' },
          h('span', { html: inlineSvg(ICONS.lock) }),
          'অন্যের মার্ক লক — শুধু দেখা যাবে')));
    }

    function setAll(v) {
      activeStudents().forEach(function (s) {
        if (A.othersMarks[s.id]) return;
        if (v) A.myMarks[s.id] = true; else delete A.myMarks[s.id];
      });
      markDirty();
      fillList();
      fillResult();
    }

    function fillList() {
      var allStudents = activeStudents();
      var query = attendanceSearchQuery();
      var students = query ? matchingAttendanceStudents(query) : allStudents;
      totalCountEl.textContent = bnDigits(String(allStudents.length));
      listEl.textContent = '';
      fillSummary();
      if (!students.length) {
        listEl.appendChild(h('div', { class:'empty', text: query
          ? 'কেউ পাওয়া যায়নি।'
          : 'এই ব্যাচে এখনো কোনো স্টুডেন্ট নেই।' }));
        return;
      }
      var ul = h('ul', { class:'names' });
      students.forEach(function (st) {
        var isMine = !!A.myMarks[st.id];
        var other = A.othersMarks[st.id] || null;
        var isLocked = !!other;
        var checked = isMine || isLocked;
        var row = h('li', { class:'row' + (checked ? ' on' : '') + (isLocked ? ' locked' : '') });
        var input = h('input', { type:'checkbox', checked: checked, disabled: isLocked });
        var paraInput = h('input', { class:'text-input', type:'text', maxlength:'60', autocomplete:'off', placeholder:'পড়া আদায় মার্ক (ঐচ্ছিক)', value: cleanText(A.para[st.id]) });
        paraInput.addEventListener('input', function () {
          var v = cleanText(paraInput.value);
          if (v) A.para[st.id] = v; else delete A.para[st.id];
          A.paraDirty = true;
          rmBtn.hidden = !v;
          markDirty();
          fillResult();
        });
        function clearPara() {
          paraInput.value = '';
          delete A.para[st.id];
          A.paraDirty = true;
          rmBtn.hidden = true;
          markDirty();
          fillResult();
          toast('পড়া মার্ক বাদ দেওয়া হলো — "জমা দিন" চাপলে সেভ হবে');
          try { paraInput.focus(); } catch (e2) {}
        }
        var rmBtn = h('button', {
          type: 'button', class: 'para-rm action-delete', hidden: !cleanText(A.para[st.id]),
          title: 'পড়া মার্ক মুছে ফেলুন', 'aria-label': st.name + ' এর পড়া মার্ক মুছে ফেলুন',
          onclick: clearPara
        }, ico('trash'));
        var paraLine = h('div', { class: 'para-line' },
          h('span', { class: 'para-tag', text:'পড়া:' }),
          paraInput,
          rmBtn);
        paraLine.hidden = !A.paraMode;
        input.addEventListener('change', function () {
          if (isLocked) return;
          updateStudentAttendance(st, input.checked);
          if (!input.checked) {
            paraInput.value = '';
            rmBtn.hidden = true;
          }
          paraLine.hidden = !A.paraMode;
          row.classList.toggle('on', input.checked);
          markDirty();
          fillSummary();
          fillResult();
        });
        var box = h('span', { class:'box' });
        box.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
        var nameNode = h('span', { class:'nm' }, st.name);
        if (isLocked) {
          var b = h('span', { class:'mark-badge' });
          b.innerHTML = inlineSvg(ICONS.lock) + ' ' + (other.name || 'উস্তাজা');
          nameNode.appendChild(b);
        }
        if (A.linkMarks[st.id]) {
          nameNode.appendChild(h('span', { class:'mark-badge link-badge', text:'লিংক' }));
        }
        row.appendChild(h('label', { class:'check' }, input, box, nameNode,
          h('span', { class:'roll-tag', text: 'রোল ' + bnDigits(st.roll) })));
        row.appendChild(paraLine);
        ul.appendChild(row);
      });
      listEl.appendChild(ul);
    }

    var submitBtn, copyBtn;

    function fillResult() {
      var total = activeStudents().length;
      var myN = myCount();
      var othersN = othersCount();
      var presentN = totalPresent();
      var absentN = total - presentN;
      resultEl.textContent = '';
      resultEl.appendChild(h('div', { class:'counts' },
        h('span', { class:'badge green', text:'মোট উপস্থিত ' + bnDigits(presentN) }),
        h('span', { class:'badge lock', text:'অন্যের ' + bnDigits(othersN) }),
        h('span', { class:'badge mine', text:'আমার ' + bnDigits(myN) }),
        h('span', { class:'badge red', text:'অনুপস্থিত ' + bnDigits(absentN) })));
      var all = allPresent();
      if (all.length) {
        var ol = h('ol', { class:'present' });
        all.forEach(function (item) {
          ol.appendChild(h('li', {}, item.name, item.by ? h('span', { class:'r', text:'[' + item.by + ']' }) : null));
        });
        resultEl.appendChild(ol);
      } else {
        resultEl.appendChild(h('div', { class:'empty', text:'এখনো কাউকে উপস্থিত করা হয়নি।' }));
      }
      var paraPending = myN > 0 || A.paraDirty || Object.keys(A.para).length > 0;
      submitBtn = h('button', { type:'button', class:'btn', disabled: !total || !paraPending, onclick: submit }, ico('save'), myN ? 'জমা দিন' : (paraPending ? 'মার্ক জমা দিন' : 'অপরিবর্তিত'));
      copyBtn = h('button', { type:'button', class:'btn ghost', disabled: !myN, onclick: function () {
        var myNames = activeStudents().filter(function (s) { return A.myMarks[s.id]; })
          .map(function (s) {
            var pv = cleanText(A.para[s.id]);
            return pv ? s.name + ' (পড়া: ' + pv + ')' : s.name;
          });
        copyText(buildCopyText(A.date, currentUstazaName(), batchName(A.batchId), myNames));
      } }, ico('copy'), 'কপি করুন');
      actionBar.hidden = false;
      actionBarRow.textContent = '';
      actionBarRow.appendChild(submitBtn);
      actionBarRow.appendChild(copyBtn);
    }

    async function submit() {
      var students = activeStudents();
      var ustaza = currentUstazaName();
      if (!students.length) { toast('এই ব্যাচে কোনো স্টুডেন্ট নেই', true); return; }
      if (!ustaza) { toast('আগে আপনার নাম লিখুন', true); ustazaInput.focus(); return; }
      if (A.date > S.today) { toast('ভবিষ্যতের তারিখে হাজিরা দেওয়া যায় না', true); return; }
      if (!myCount() && !A.paraDirty) { toast('নতুন কোনো টিক বা পড়া মার্ক দেওয়া হয়নি', true); return; }

      var auth = await sb.auth.getUser();
      if (auth.error || !auth.data || !auth.data.user) {
        toast('সেশন শেষ হয়েছে, আবার লগইন করুন।', true);
        return;
      }
      S.user = auth.data.user;

      try {
        var linksNow = await fetchLinkMarks(A.batchId, A.date);
        if (token === S.rid) {
          applyLinkMarks(linksNow);
          var rf = await sb.from('sessions').select('*')
            .eq('madrasa_id', S.madrasa.id).eq('batch_id', A.batchId).eq('session_date', A.date).maybeSingle();
          if (!rf.error && rf.data) {
            A.existing = rf.data;
            A.othersMarks = parseSessionMarks(rf.data).byOthers;
          }
        }
      } catch (e) {}

      var marks = {};
      Object.keys(A.othersMarks).forEach(function (sid) {
        marks[sid] = { by: A.othersMarks[sid].by, name: A.othersMarks[sid].name };
      });
      Object.keys(A.myMarks).forEach(function (sid) {
        if (A.myMarks[sid]) marks[sid] = { by: S.user.id, name: ustaza };
      });

      var presentIds = Object.keys(marks);
      var absentIds = [];
      students.forEach(function (s) { if (!marks[s.id]) absentIds.push(s.id); });

      submitBtn.disabled = true;
      function saveRow(payload) {
        if (A.existing) return sb.from('sessions').update(payload).eq('id', A.existing.id).select().single();
        var p = {};
        Object.keys(payload).forEach(function (k) { p[k] = payload[k]; });
        p.created_by = S.user.id;
        return sb.from('sessions').insert(p).select().single();
      }
      try {
        var activeIds = {};
        students.forEach(function (s) { activeIds[s.id] = true; });
        var paraMarks = {};
        var droppedPara = [];
        Object.keys(A.para).forEach(function (sid) {
          var v = cleanText(A.para[sid]);
          if (!v) return;
          /* তালিকার বাইরের (নিষ্ক্রিয়/সরানো) শিক্ষার্থীর পুরনো এন্ট্রি অটুট থাকুক — নইলে আবার সেভে ইতিহাস মুছে যায় */
          if (!activeIds[sid] || marks[sid]) { paraMarks[sid] = v; return; }
          var st = S.stuMap[sid];
          droppedPara.push(st ? st.name : sid);
        });
        var row = {
          batch_id: A.batchId, madrasa_id: S.madrasa.id,
          session_date: A.date, ustaza_name: ustaza,
          present_ids: presentIds, absent_ids: absentIds,
          marks: marks, para_marks: paraMarks,
          updated_at: new Date().toISOString()
        };
        var r = await saveRow(row);
        var paraSkipped = false;
        if (r.error && /para_marks/i.test(r.error.message || '')) {
          var light = {};
          Object.keys(row).forEach(function (k) { if (k !== 'para_marks') light[k] = row[k]; });
          r = await saveRow(light);
          paraSkipped = true;
          if (r.error) throw r.error;
        }
        if (r.error) throw r.error;
        upsertCachedSession(r.data);
        A.existing = r.data;
        var parsed = parseSessionMarks(r.data);
        A.myMarks = parsed.byMe;
        A.othersMarks = parsed.byOthers;
        A.ustaza = ustaza;
        A.para = {};
        var pmSaved = r.data && r.data.para_marks;
        if (pmSaved && typeof pmSaved === 'object') {
          Object.keys(pmSaved).forEach(function (k) {
            var v = cleanText(pmSaved[k]);
            if (v) A.para[k] = v;
          });
        }
        if (paraSkipped) {
          Object.keys(paraMarks).forEach(function (k) { A.para[k] = paraMarks[k]; });
        }
        A.dirty = false;
        A.paraDirty = false;
        A.paraBase = {};
        Object.keys(A.para).forEach(function (k) { A.paraBase[k] = A.para[k]; });
        LS.set('att.ustaza', ustaza);
        if (!paraSkipped) LS.del(draftKey(A.batchId, A.date));
        if (paraSkipped) toast('টিক জমা হয়েছে, তবে পড়া আদায় মার্ক সেভ হয়নি। Supabase SQL Editor-এ আপডেটেড স্কিমা চালান।', true);
        else if (droppedPara.length) toast('টিক জমা হয়েছে ✓ — তবে উপস্থিতি টিক না থাকায় পড়া মার্ক সেভ হয়নি: ' + droppedPara.join(', ') + '। টিক দিয়ে পড়ার মার্ক আবার লিখে জমা দিন।', true);
        else toast('আপনার টিক যোগ হয়েছে ✓');
      } catch (e) {
        toastError(e);
      }
      if (token !== S.rid) return;
      fillStatus();
      fillSummary();
      fillList();
      fillResult();
    }

    async function loadContext() {
      var my = ++ctxToken;
      var b = A.batchId, d = A.date;
      A.linkDismissed = {};
      A.paraDirty = false;
      A.paraMode = false;
      listEl.textContent = '';
      listEl.appendChild(loader());
      summaryEl.textContent = '';
      resultEl.textContent = '';
      var existing = null;
      try {
        await loadStudentsForBatch(b);
        var r = await sb.from('sessions').select('*')
          .eq('madrasa_id', S.madrasa.id).eq('batch_id', b).eq('session_date', d).maybeSingle();
        if (r.error) throw r.error;
        existing = r.data || null;
      } catch (e) {
        if (my !== ctxToken || token !== S.rid) return;
        listEl.textContent = '';
        listEl.appendChild(errorBox(e, loadContext));
        return;
      }
      if (my !== ctxToken || token !== S.rid) return;

      A.existing = existing;
      var draft = null;
      try { draft = JSON.parse(LS.get(draftKey(b,d)) || 'null'); } catch (e) { draft = null; }
      var parsed = parseSessionMarks(existing);
      A.myMarks = parsed.byMe;
      A.othersMarks = parsed.byOthers;
      var ustaza = currentUstazaName();
      if (draft && Array.isArray(draft.myMarks)) {
        A.myMarks = {};
        draft.myMarks.forEach(function (sid) { if (!A.othersMarks[sid]) A.myMarks[sid] = true; });
        A.dirty = true;
      } else {
        A.dirty = false;
      }
      A.ustaza = ustaza;
      ustazaInput.value = ustaza;
      A.para = {};
      var pmEx = existing && existing.para_marks;
      if (pmEx && typeof pmEx === 'object') {
        Object.keys(pmEx).forEach(function (k) {
          var v = cleanText(pmEx[k]);
          if (v) A.para[k] = v;
        });
      }
      if (draft && draft.para && typeof draft.para === 'object') {
        Object.keys(draft.para).forEach(function (k) {
          var v = cleanText(draft.para[k]);
          if (v) A.para[k] = v; else delete A.para[k];
        });
      }
      A.paraBase = {};
      Object.keys(A.para).forEach(function (k) { A.paraBase[k] = A.para[k]; });
      if (my !== ctxToken || token !== S.rid) return;
      try {
        var links = await fetchLinkMarks(b, d);
        if (my === ctxToken && token === S.rid) applyLinkMarks(links);
      } catch (e) {}
      fillStatus();
      fillList();
      fillResult();
    }

    function ctxSignature() {
      var mine = Object.keys(A.myMarks).filter(function (k) { return A.myMarks[k]; }).sort().join(',');
      var others = Object.keys(A.othersMarks)
        .map(function (k) { return k + ':' + (A.othersMarks[k] && A.othersMarks[k].name); }).sort().join(',');
      var links = Object.keys(A.linkMarks).sort().join(',');
      return mine + '|' + others + '|' + links + '|' + (A.existing ? A.existing.updated_at : '') + '|' + A.dirty;
    }
    async function silentRefresh() {
      if (token !== S.rid) return;
      var before = ctxSignature();
      var b = A.batchId, d = A.date;
      try {
        var r = await sb.from('sessions').select('*')
          .eq('madrasa_id', S.madrasa.id).eq('batch_id', b).eq('session_date', d).maybeSingle();
        if (r.error || token !== S.rid) return;
        var parsed = parseSessionMarks(r.data);
        A.othersMarks = parsed.byOthers;
        if (!A.dirty) A.myMarks = parsed.byMe;
        A.existing = r.data || null;
        var links = await fetchLinkMarks(b, d);
        if (token !== S.rid) return;
        applyLinkMarks(links);
        if (ctxSignature() !== before) {
          fillStatus();
          fillSummary();
          fillList();
          fillResult();
        }
      } catch (e) {}
    }
    var linkPollTimer = setInterval(function () {
      if (token !== S.rid) { clearInterval(linkPollTimer); return; }
      silentRefresh();
    }, 15000);
    if (S._attLinkChanged) document.removeEventListener('att:linkchanged', S._attLinkChanged);
    S._attLinkChanged = function () { if (token === S.rid) silentRefresh(); };
    document.addEventListener('att:linkchanged', S._attLinkChanged);

    loadContext();
  }

window.AttendanceFeatureViews.attendance = viewAttendance;
