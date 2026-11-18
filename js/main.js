/* =========================================================
   ইক্বরা ইসলামিক মাদরাসা — হাজিরা
   ========================================================= */
(function () {
  'use strict';

  /* ============================================================
     ⚙️  কনফিগারেশন — Supabase URL ও publishable key এখানে বসান
     ============================================================ */
  var CONFIG = {
    url: 'https://virqmsvqbyzkufzqfjts.supabase.co',
    key: 'sb_publishable_zgnj0H7H3CiG6knyyNvqFw_WrdbTwo8'
  };

  /* ============ Constants ============ */
  var WEEKDAYS = ['রবিবার','সোমবার','মঙ্গলবার','বুধবার','বৃহস্পতিবার','শুক্রবার','শনিবার'];
  var STREAK_WINDOW_DAYS = 120;
  var ALERT_STREAK = 3;
  var PAGE_SIZE = 1000;                      // Supabase/PostgREST default max rows per request
  var MAX_PAGES = 50;                        // safety cap: 50 x 1000 = 50k rows per query
  var STUDENT_CACHE_TTL = 5 * 60 * 1000;
  var SESSION_CACHE_TTL = 30 * 1000;         // re-use an already loaded date range for 30s
  var RETRY_MAX = 2;                         // read-only retries on transient failures
  var RETRY_BASE_MS = 400;
  var STUDENT_CACHE_PREFIX = 'att.students.';
  // Lightweight session columns (no heavy `marks` JSON) - enough for streaks & counts.
  var SESSION_LIGHT_COLS = 'id,madrasa_id,batch_id,session_date,ustaza_name,present_ids,absent_ids,created_by,updated_at';

  /* ============ localStorage helper ============ */
  var LS = {
    get: function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set: function (k, v) { try { localStorage.setItem(k, v); } catch (e) {} },
    del: function (k) { try { localStorage.removeItem(k); } catch (e) {} }
  };

  /* ============ Utility functions ============ */
  function $(id) { return document.getElementById(id); }
  function pad(n) { return n < 10 ? '0' + n : String(n); }
  function ymd(d) { return d.getFullYear() + '-' + pad(d.getMonth()+1) + '-' + pad(d.getDate()); }
  function todayYmd() { return ymd(new Date()); }
  function parseYmd(s) { var p = s.split('-'); return new Date(+p[0], +p[1]-1, +p[2]); }
  function addDays(s, n) { var d = parseYmd(s); d.setDate(d.getDate()+n); return ymd(d); }
  function fmtDate(s) { var p = s.split('-'); return p[2] + '/' + p[1] + '/' + p[0]; }
  function weekdayOf(s) { return WEEKDAYS[parseYmd(s).getDay()]; }
  function monthStart(s) { return s.slice(0,8) + '01'; }
  function enDigits(s) { return String(s == null ? '' : s).replace(/[০-৯]/g, function (d) { return '০১২৩৪৫৬৭৮৯'.indexOf(d); }); }
  function bnDigits(s) { return String(s == null ? '' : s).replace(/\d/g, function (d) { return '০১২৩৪৫৬৭৮৯'.charAt(+d); }); }
  function cleanText(v) { return String(v == null ? '' : v).replace(/\s+/g, ' ').trim(); }
  function cleanPhone(v) { return enDigits(v).replace(/[\s\-().]/g, ''); }
  function validPhone(v) { return /^\+?\d{10,15}$/.test(v); }
  function validEmail(v) { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v); }
  function waDigits(v) {
    var d = cleanPhone(v).replace(/^\+/, '').replace(/^00/, '');
    if (d.indexOf('880') === 0) return d;
    if (d.charAt(0) === '0') return '88' + d;
    if (d.length === 10 && d.charAt(0) === '1') return '880' + d;
    return d;
  }
  function fmtTime(iso) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    return pad(d.getDate()) + '/' + pad(d.getMonth()+1) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  }
  function byRoll(a, b) {
    var c = String(a.roll).localeCompare(String(b.roll), 'en', { numeric: true });
    return c || String(a.name).localeCompare(String(b.name));
  }

  /* ============ DOM helper ============ */
  function append(el, c) {
    if (c == null || c === false) return;
    if (Array.isArray(c)) { c.forEach(function (x) { append(el, x); }); return; }
    if (c.nodeType) { el.appendChild(c); return; }
    el.appendChild(document.createTextNode(String(c)));
  }
  function h(tag, props) {
    var el = document.createElement(tag);
    props = props || {};
    Object.keys(props).forEach(function (k) {
      var v = props[k];
      if (v == null || v === false) return;
      if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = v;
      else if (k === 'value') el.value = v;
      else if (k === 'checked') el.checked = !!v;
      else if (k === 'disabled') el.disabled = !!v;
      else if (k === 'selected') el.selected = !!v;
      else if (k.slice(0,2) === 'on' && typeof v === 'function') el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? '' : v);
    });
    for (var i = 2; i < arguments.length; i++) append(el, arguments[i]);
    return el;
  }

  /* ============ Icons ============ */
  var ICONS = {
    home:'<path d="M3 11l9-8 9 8"/><path d="M5 10v10h14V10"/>',
    tick:'<rect x="3" y="3" width="18" height="18" rx="3"/><path d="M8 12.5l3 3 5-6"/>',
    file:'<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5M9 13h6M9 17h6"/>',
    users:'<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6"/><path d="M16 4.6a3.5 3.5 0 0 1 0 6.8M18 14.3c2.2.7 3.5 2.6 3.5 5.7"/>',
    plus:'<path d="M12 5v14M5 12h14"/>',
    edit:'<path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16v4z"/>',
    trash:'<path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3"/>',
    logout:'<path d="M9 4H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h4"/><path d="M16 8l4 4-4 4M20 12H9"/>',
    menu:'<path d="M4 7h16M4 12h16M4 17h16"/>',
    phone:'<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z"/>',
    chat:'<path d="M4 5h16v11H9l-5 4z"/>',
    left:'<path d="M15 5l-7 7 7 7"/>',
    right:'<path d="M9 5l7 7-7 7"/>',
    copy:'<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h9"/>',
    calendar:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
    book:'<path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3z"/><path d="M5 17a3 3 0 0 1 3-3h11"/>',
    save:'<path d="M5 4h11l3 3v13H5z"/><path d="M8 4v5h7V4M8 20v-6h8v6"/>',
    lock:'<rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
    shield:'<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/>',
    key:'<circle cx="8" cy="15" r="4"/><path d="M11 12l9-9M17 3h4v4"/>',
    refresh:'<path d="M4 12a8 8 0 0 1 14-5.3L20 9M20 12a8 8 0 0 1-14 5.3L4 15"/><path d="M20 4v5h-5M4 20v-5h5"/>',
    warn:'<path d="M12 3l10 17H2z"/><path d="M12 9v5M12 17v.5"/>',
        hijab:'<circle cx="12" cy="11.5" r="3" fill="#FFF"/><path d="M12 4c-3.5 0-5.5 2.2-5.5 5.5 0 2 1.2 3.5 1.5 4.5.3 1 1.5 2.5 4 2.5s3.7-1.5 4-2.5c.3-1 1.5-2.5 1.5-4.5C17.5 6.2 15.5 4 12 4z"/><path d="M5.5 18c0-2.5 2.5-3.5 4-3.5 1.5 0 2 1 2.5 1.5s1-.5 2.5-.5 4 1 4 3.5c0 1.5-1.5 2.5-6.5 2.5S5.5 19.5 5.5 18z"/>',
    search:'<circle cx="11" cy="11" r="7"/><path d="M16.5 16.5L21 21"/>',
    link:'<path d="M10.5 13.5a4.5 4.5 0 0 0 6.4 0l3.2-3.2a4.5 4.5 0 1 0-6.4-6.4l-1.6 1.6"/><path d="M13.5 10.5a4.5 4.5 0 0 0-6.4 0l-3.2 3.2a4.5 4.5 0 1 0 6.4 6.4l1.6-1.6"/>',
    clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>'
};

  function ico(name) {
    var span = document.createElement('span');
    span.className = 'ico';
    span.setAttribute('aria-hidden', 'true');
    span.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">' + (ICONS[name]||'') + '</svg>';
    return span;
  }
  function inlineSvg(path) {
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">' + path + '</svg>';
  }
  function brandLogo(extraClass) {
    return h('span', { class:'logo' + (extraClass ? ' ' + extraClass : '') },
      h('img', { src:'assets/images/logo/Logo.png', alt:'ইক্বরা ইসলামিক মাদরাসা' }));
  }

  /* ============ App State ============ */
  var sb = null;
  var S = {
    user: null,
    memberships: [],
    members: [],
    madrasa: null,
    batches: [],
    students: [],
    studentBatches: {},
    stuMap: {},
    sessions: [],
    view: 'overview',
    rid: 0,
    today: todayYmd(),
    ov: { date: todayYmd(), mode: 'today' },
    att: { batchId: null, date: todayYmd(), ustaza: '', myMarks: {}, othersMarks: {}, existing: null, dirty: false, para: {}, paraDirty: false, paraMode: false, paraBase: {}, linkMarks: {}, linkDismissed: {} },
    rep: { ustazas: [], batchId: '', studentId: '', from: addDays(todayYmd(), -29), to: todayYmd() },
    stu: { batchId: null, q: '' }
  };

  var MARKETING_LEADER_ROLE = 'marketing-leader';
  function isAdmin() { return !!(S.madrasa && S.madrasa.role === 'admin'); }
  function isMarketingLeader() { return !!(S.madrasa && S.madrasa.role === MARKETING_LEADER_ROLE); }
  function canAddStudents() { return isAdmin() || !!(S.madrasa && S.madrasa.role === 'ustaza'); }
  function isPrimaryUstaza(batchId) {
    var b = batchById(batchId);
    return !!(b && S.user && b.primary_ustaza_id === S.user.id);
  }
  function roleLabel(role) {
    var normalized = String(role || '').toLowerCase();
    if (normalized === 'admin') return 'Admin';
    if (normalized === MARKETING_LEADER_ROLE) return 'মার্কেটিং লিডার';
    return 'উস্তাজা';
  }
  function memberById(uid) {
    return S.members.filter(function (m) { return m.user_id === uid; })[0] || null;
  }
  function primaryUstazaName(batchId) {
    var b = batchById(batchId);
    var m = b && b.primary_ustaza_id ? memberById(b.primary_ustaza_id) : null;
    return m && m.full_name ? m.full_name : '';
  }
  function rebuildIndex() {
    S.stuMap = {};
    S.students.forEach(function (s) { S.stuMap[s.id] = s; });
  }
  function studentCacheKey(batchId) {
    return STUDENT_CACHE_PREFIX + (S.madrasa ? S.madrasa.id : 'none') + '.' + batchId;
  }
  // Student rows contain phone numbers / PINs: never leave them on a shared device after logout.
  function clearPrivateCaches() {
    try {
      var drop = [];
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (k && k.indexOf(STUDENT_CACHE_PREFIX) === 0) drop.push(k);
      }
      drop.forEach(function (k) { localStorage.removeItem(k); });
    } catch (e) {}
    studentInflight = {};
  }
  function replaceStudentBatch(batchId, rows) {
    S.students = S.students.filter(function (s) { return s.batch_id !== batchId; }).concat(rows || []);
    S.studentBatches[batchId] = { rows: rows || [], loadedAt: Date.now() };
    rebuildIndex();
  }
  function persistStudentBatch(batchId) {
    var entry = S.studentBatches[batchId];
    if (!entry) return;
    LS.set(studentCacheKey(batchId), JSON.stringify({ fetchedAt: entry.loadedAt, rows: entry.rows }));
  }
  function syncStudentBatchCache(batchId) {
    var entry = S.studentBatches[batchId];
    if (!entry) return;
    entry.rows = S.students.filter(function (s) { return s.batch_id === batchId; });
    entry.loadedAt = Date.now();
    persistStudentBatch(batchId);
  }
  function readStudentBatchCache(batchId) {
    try {
      var cached = JSON.parse(LS.get(studentCacheKey(batchId)) || 'null');
      if (!cached || !Array.isArray(cached.rows) || Date.now() - cached.fetchedAt > STUDENT_CACHE_TTL) return null;
      replaceStudentBatch(batchId, cached.rows);
      return cached.rows;
    } catch (e) { return null; }
  }
  var studentInflight = {};
  async function loadStudentsForBatch(batchId, force) {
    if (!batchId || !S.madrasa) return [];
    var existing = S.studentBatches[batchId];
    if (!force && existing && Date.now() - existing.loadedAt <= STUDENT_CACHE_TTL) return existing.rows;
    if (!force) {
      var cached = readStudentBatchCache(batchId);
      if (cached) return cached;
    }
    var mid = S.madrasa.id;
    var key = mid + '|' + batchId;
    if (studentInflight[key]) return studentInflight[key];   // de-duplicate parallel callers
    var p = (async function () {
      // pagedSelect: a batch with >1000 students would otherwise be silently truncated.
      var rows = await pagedSelect('students', '*', function (q) {
        return q.eq('madrasa_id', mid).eq('batch_id', batchId)
          .order('created_at', { ascending: true }).order('id');
      });
      if (!S.madrasa || S.madrasa.id !== mid) return rows;  // logged out / switched while loading
      replaceStudentBatch(batchId, rows);
      persistStudentBatch(batchId);
      return rows;
    })();
    studentInflight[key] = p;
    try { return await p; }
    finally { delete studentInflight[key]; }
  }
  async function loadStudentsForBatches(batchIds) {
    return Promise.all(batchIds.map(function (batchId) { return loadStudentsForBatch(batchId); }));
  }
  function batchById(id) {
    for (var i = 0; i < S.batches.length; i++) if (S.batches[i].id === id) return S.batches[i];
    return null;
  }
  function batchName(id) { var b = batchById(id); return b ? b.name : '—'; }
  function studentsOf(bid, activeOnly) {
    return S.students.filter(function (s) {
      return s.batch_id === bid && (!activeOnly || s.is_active);
    }).sort(byRoll);
  }
  function isActive(id) { var s = S.stuMap[id]; return !!(s && s.is_active); }
  function userDisplayName() {
    if (!S.user) return '';
    var m = S.user.user_metadata || {};
    var n = cleanText(m.full_name || m.name || '');
    if (n) return n;
    var e = S.user.email || '';
    return e ? e.split('@')[0] : '';
  }
  function currentUstazaName() {
    var member = memberById(S.user && S.user.id);
    if (member && cleanText(member.full_name)) return cleanText(member.full_name);
    var metadata = S.user && S.user.user_metadata ? S.user.user_metadata : {};
    return cleanText(metadata.full_name || metadata.name || '');
  }
  function displayUstazaName(value) {
    var name = cleanText(value);
    return /^(admin|ustaz|উস্তাজা?)$/i.test(name) ? currentUstazaName() : name;
  }
  function uidToName(uid) {
    if (!uid) return '';
    var m = memberById(uid);
    if (m && m.full_name) return m.full_name;
    return 'উস্তাজা';
  }
  function sessionUstazaNames(sess) {
    var names = {};
    var marks = sess && sess.marks;
    if (marks && typeof marks === 'object') {
      Object.keys(marks).forEach(function (sid) {
        var name = cleanText(marks[sid] && marks[sid].name);
        if (name) names[name] = true;
      });
    }
    if (!Object.keys(names).length && sess && sess.ustaza_name) {
      String(sess.ustaza_name).split(',').forEach(function (name) {
        name = cleanText(name);
        if (name) names[name] = true;
      });
    }
    return Object.keys(names).join(', ');
  }
  function sessUstazaNameList(sess) {
    var names = [];
    function add(v) {
      var n = cleanText(v);
      if (n && names.indexOf(n) === -1) names.push(n);
    }
    String((sess && sess.ustaza_name) || '').split(',').forEach(add);
    var marks = sess && sess.marks;
    if (marks && typeof marks === 'object') {
      Object.keys(marks).forEach(function (sid) { add(marks[sid] && marks[sid].name); });
    }
    return names;
  }

  function parseSessionMarks(sess) {
    var byMe = {}, byOthers = {};
    if (!sess) return { byMe: byMe, byOthers: byOthers };
    var me = S.user ? S.user.id : null;
    if (sess.marks && typeof sess.marks === 'object' && Object.keys(sess.marks).length) {
      Object.keys(sess.marks).forEach(function (sid) {
        var m = sess.marks[sid] || {};
        if (m.by === me) byMe[sid] = true;
        else byOthers[sid] = { by: m.by || null, name: m.name || 'উস্তাজা' };
      });
      return { byMe: byMe, byOthers: byOthers };
    }
    var legacyBy = sess.created_by || null;
    var legacyName = sess.ustaza_name || 'উস্তাজা';
    (sess.present_ids || []).forEach(function (sid) {
      if (legacyBy && legacyBy === me) byMe[sid] = true;
      else byOthers[sid] = { by: legacyBy, name: legacyName };
    });
    return { byMe: byMe, byOthers: byOthers };
  }

  /* ============ Feedback ============ */
  var toastTimer = null;
  function toast(msg, isErr) {
    var el = $('toast');
    el.textContent = msg;
    el.className = 'toast show' + (isErr ? ' err' : '');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('show'); }, isErr ? 3800 : 2200);
  }
  function errText(e, dupMsg) {
    var m = (e && e.message) || '';
    var code = e && e.code;
    if (code === '23505') return dupMsg || 'এই তথ্যটি আগে থেকেই আছে (ডুপ্লিকেট)';
    if (code === 'PGRST204' || /Could not find the/i.test(m)) return 'ডাটাবেসে নতুন কলাম যোগ হয়নি। Supabase SQL Editor-এ আপডেটেড supabase-schema.sql চালান।';
    if (code === 'PGRST205' || code === '42P01') return 'টেবিল পাওয়া যায়নি। Supabase-এ SQL স্ক্রিপ্ট চালানো হয়েছে কি না দেখুন।';
    if (code === '42501' || /row-level security|permission denied/i.test(m)) return 'অনুমতি নেই।';
    if (/failed to fetch|network|load failed/i.test(m)) return 'ইন্টারনেট সংযোগ নেই বা সার্ভারে পৌঁছানো যাচ্ছে না।';
    if (/jwt|not authenticated/i.test(m) || (e && e.status === 401)) return 'সেশন শেষ হয়েছে, আবার লগইন করুন।';
    if (/অন্য উস্তাজাের মার্ক/i.test(m)) return m;
    if (/নিজের নাম ছাড়া/i.test(m)) return m;
    if (/স্টুডেন্ট সরানোর অধিকার/i.test(m)) return m;
    if (/শুধু admin/i.test(m)) return m;
    if (/already registered/i.test(m)) return 'এই ইমেইল আগেই ব্যবহৃত। লগইন করুন।';
    if (/email.*not.*confirmed/i.test(m)) return 'ইমেইল যাচাই করুন। ইনবক্সে লিংক পাঠানো হয়েছে।';
    if (/rate limit|too many/i.test(m)) return 'অনেকবার চেষ্টা হয়েছে, কিছুক্ষণ পর আবার।';
    if (/invalid login/i.test(m)) return 'ইমেইল বা পাসওয়ার্ড ভুল।';
    return m || 'কিছু একটা সমস্যা হয়েছে, আবার চেষ্টা করুন।';
  }
  function toastError(e, dupMsg) { toast(errText(e, dupMsg), true); }

  function confirmBox(msg, okLabel, cb) {
    var host = $('confirmHost');
    host.textContent = '';
    var cancel = h('button', { type:'button', class:'btn ghost', text:'না', onclick: closeConfirm });
    var ok = h('button', { type:'button', class:'btn danger', text: okLabel, onclick: function () { closeConfirm(); cb(); } });
    host.appendChild(h('div', { class:'modal-card', role:'alertdialog', 'aria-modal':'true' },
      h('p', { text: msg }), h('div', { class:'modal-actions' }, cancel, ok)));
    host.classList.add('open');
    cancel.focus();
  }
  function closeConfirm() {
    var host = $('confirmHost');
    host.classList.remove('open');
    host.textContent = '';
  }

  function openSheet(title, node) {
    var host = $('sheetHost');
    host.textContent = '';
    host.appendChild(h('div', { class:'sheet-panel', role:'dialog', 'aria-modal':'true' },
      h('div', { class:'sheet-head' },
        h('h3', { text: title }),
        h('button', { type:'button', 'aria-label':'বন্ধ করুন', text:'✕', onclick: closeSheet })),
      node));
    host.classList.add('open');
    document.body.classList.add('noscroll');
    var first = host.querySelector('input, select, textarea');
    if (first) { try { first.focus(); } catch (e) {} }
  }
  function closeSheet() {
    var host = $('sheetHost');
    host.classList.remove('open');
    host.textContent = '';
    document.body.classList.remove('noscroll');
  }

  /* ============ Copy ============ */
  function buildCopyText(date, ustaza, batch, names) {
    var lines = ['তারিখ: ' + bnDigits(fmtDate(date))];
    if (ustaza) lines.push('উস্তাজা: ' + ustaza);
    lines.push('ব্যাচ: ' + batch);
    lines.push('');
    lines.push('উপস্থিত (' + names.length + ' জন):');
    names.forEach(function (n, i) { lines.push((i+1) + '. ' + n); });
    return lines.join('\n');
  }
  function fallbackCopy(text) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;top:0;left:-9999px;font-size:16px';
    document.body.appendChild(ta);
    ta.select();
    ta.setSelectionRange(0, ta.value.length);
    var ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    document.body.removeChild(ta);
    return ok;
  }
  function copyText(text) {
    function done(ok) { toast(ok ? 'কপি হয়েছে ✓' : 'কপি করা যায়নি', !ok); }
    if (navigator.clipboard && navigator.clipboard.writeText && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(
        function () { done(true); },
        function () { done(fallbackCopy(text)); }
      );
    } else {
      done(fallbackCopy(text));
    }
  }

  /* ============ Data Layer ============ */
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

  // Transient = worth retrying (network drop, timeout, 408/429/5xx). Never RLS, auth or validation errors.
  function isTransient(err, res) {
    var status = (res && res.status) || (err && err.status) || 0;
    if (status === 408 || status === 429 || status >= 500) return true;
    if (status) return false;
    var m = String((err && err.message) || '');
    return /failed to fetch|networkerror|network request failed|load failed|timed? ?out/i.test(m);
  }

  // Retries READ queries only (idempotent) with exponential backoff + jitter.
  // `exec` must build a fresh query on every call.
  async function withRetry(exec) {
    for (var attempt = 0; ; attempt++) {
      var res = null, thrown = null;
      try { res = await exec(); } catch (e) { thrown = e; }
      var err = thrown || (res && res.error);
      if (!err) return res;
      if (attempt >= RETRY_MAX || !isTransient(err, res)) {
        if (thrown) throw thrown;
        return res;
      }
      await sleep(RETRY_BASE_MS * Math.pow(2, attempt) * (0.5 + Math.random()));
    }
  }

  // Pages through a table 1000 rows at a time (stable order is the caller's job: always end with .order('id')).
  async function pagedSelect(table, cols, mod) {
    var out = [];
    for (var page = 0; page < MAX_PAGES; page++) {
      var from = page * PAGE_SIZE;
      var r = await withRetry(function () {
        var q = sb.from(table).select(cols || '*');
        if (mod) q = mod(q);
        return q.range(from, from + PAGE_SIZE - 1);
      });
      if (r.error) throw r.error;
      var rows = r.data || [];
      for (var i = 0; i < rows.length; i++) out.push(rows[i]);
      if (rows.length < PAGE_SIZE) return out;
    }
    throw new Error('ডেটা অনেক বেশি, তারিখের সীমা ছোট করুন।');
  }

  async function loadMemberships() {
    // Filter by user_id explicitly: do not rely on RLS to return only "my" rows.
    var r = await withRetry(function () {
      return sb.from('memberships').select('*').eq('user_id', S.user.id).order('joined_at', { ascending: true });
    });
    if (r.error) throw r.error;
    S.memberships = r.data || [];
  }
  async function loadCurrentMadrasa() {
    if (!S.memberships.length) { S.madrasa = null; return; }
    var m = S.memberships[0];
    var r = await withRetry(function () {
      return sb.from('madrasas').select('*').eq('id', m.madrasa_id).single();
    });
    if (r.error) throw r.error;
    S.madrasa = {
      id: r.data.id, name: r.data.name, invite_code: r.data.invite_code,
      created_by: r.data.created_by, role: m.role
    };
  }
  async function loadMembers() {
    if (!S.madrasa) return;
    var mid = S.madrasa.id;
    var r = await withRetry(function () {
      return sb.from('memberships').select('*').eq('madrasa_id', mid);
    });
    if (r.error) throw r.error;
    S.members = r.data || [];
    var currentMember = memberById(S.user && S.user.id);
    if (currentMember) S.madrasa.role = currentMember.role;
  }
  async function loadCore() {
    if (!S.madrasa) return;
    var mid = S.madrasa.id;
    S.batches = await pagedSelect('batches', '*', function (q) {
      return q.eq('madrasa_id', mid).order('created_at', { ascending: true }).order('id');
    });
    S.students = [];
    S.studentBatches = {};
    S.sessions = [];
    resetSessionCache();
    rebuildIndex();
  }

  /* ---- Sessions: range cache + in-flight de-dupe ---- */
  var sessionRanges = [];      // [{ from, to, full, at }] ranges already in S.sessions
  var sessionInflight = {};
  function resetSessionCache() { sessionRanges = []; sessionInflight = {}; }
  function sessionsIn(from, to) {
    return S.sessions.filter(function (s) { return s.session_date >= from && s.session_date <= to; });
  }
  function sessionRangeFresh(from, to, full) {
    var now = Date.now();
    return sessionRanges.some(function (r) {
      return r.from <= from && r.to >= to && (r.full || !full) && now - r.at <= SESSION_CACHE_TTL;
    });
  }
  // opts.light  -> skip heavy `marks`/`para_marks` columns (streaks, counts)
  // opts.force  -> bypass the short-lived range cache
  async function loadSessions(from, to, opts) {
    if (!S.madrasa) return [];
    opts = opts || {};
    var full = !opts.light;
    var mid = S.madrasa.id;
    if (!opts.force && sessionRangeFresh(from, to, full)) return sessionsIn(from, to);

    var key = mid + '|' + from + '|' + to + '|' + (full ? 'f' : 'l');
    if (sessionInflight[key]) return sessionInflight[key];

    var p = (async function () {
      var rows = await pagedSelect('sessions', full ? '*' : SESSION_LIGHT_COLS, function (q) {
        return q.eq('madrasa_id', mid).gte('session_date', from).lte('session_date', to)
          .order('session_date', { ascending: false }).order('id');
      });
      if (!S.madrasa || S.madrasa.id !== mid) return rows;   // logged out / switched while loading
      S.sessions = S.sessions.filter(function (s) { return s.session_date < from || s.session_date > to; }).concat(rows);
      var now = Date.now();
      sessionRanges = sessionRanges.filter(function (r) {
        if (now - r.at > SESSION_CACHE_TTL) return false;
        // A light load replaces rows in the overlap with light rows -> overlapping "full" claims are no longer true.
        if (!full && r.full && r.from <= to && r.to >= from) return false;
        return true;
      });
      sessionRanges.push({ from: from, to: to, full: full, at: now });
      return rows;
    })();
    sessionInflight[key] = p;
    try { return await p; }
    finally { delete sessionInflight[key]; }
  }
  function upsertCachedSession(row) {
    S.sessions = S.sessions.filter(function (s) {
      return s.id !== row.id && !(s.batch_id === row.batch_id && s.session_date === row.session_date);
    });
    S.sessions.push(row);
  }

  /* ============ Streak ============ */
  function computeStreaks(asOf) {
    var res = {};
    S.batches.forEach(function (b) {
      var sess = S.sessions.filter(function (s) { return s.batch_id === b.id && s.session_date <= asOf; })
        .sort(function (a, c) { return a.session_date < c.session_date ? 1 : -1; });
      studentsOf(b.id, true).forEach(function (st) {
        var n = 0;
        for (var i = 0; i < sess.length; i++) {
          if ((sess[i].absent_ids || []).indexOf(st.id) !== -1) n++;
          else break;
        }
        res[st.id] = n;
      });
    });
    return res;
  }
  function sortAbsent(items) {
    var order = {};
    S.batches.forEach(function (b, i) { order[b.id] = i; });
    return items.sort(function (a, b) {
      if (b.streak !== a.streak) return b.streak - a.streak;
      var oa = order[a.st.batch_id], ob = order[b.st.batch_id];
      if (oa !== ob) return oa - ob;
      return byRoll(a.st, b.st);
    });
  }

  /* ============ Shared UI ============ */
  function loader(text) { return h('div', { class:'loader' }, h('span', { class:'spin' }), text || 'লোড হচ্ছে…'); }
  function errorBox(e, retry) {
    return h('div', { class:'errbox' },
      h('p', { text: errText(e) }),
      retry ? h('button', { type:'button', class:'btn ghost small', text:'আবার চেষ্টা করুন', onclick: retry }) : null);
  }
  function band(title) {
    var el = h('section', { class:'band' });
    if (title) el.appendChild(h('h1', { text: title }));
    for (var i = 1; i < arguments.length; i++) append(el, arguments[i]);
    return el;
  }
  function dateBar(o) {
    var d = o.date;
    var isToday = d === S.today;
    var picker = h('input', { type:'date', class:'date-input', 'aria-label':'তারিখ', value: d, max: S.today });
    var pickWrap = h('div', { class:'pick' }, picker);
    picker.addEventListener('change', function () {
      var v = picker.value;
      if (!v) return;
      if (v > S.today) v = S.today;
      o.onChange(v);
    });
    return h('div', { class:'datebar' },
      h('div', { class:'db-row' },
        h('button', { type:'button', class:'db-step', 'aria-label':'আগের দিন', onclick: function () { o.onChange(addDays(d,-1)); } }, ico('left')),
        h('div', { class:'db-main' },
          h('span', { class:'db-week', text: weekdayOf(d) + (isToday ? ' (আজ)' : '') }),
          h('span', { class:'db-date', text: bnDigits(fmtDate(d)) })),
        h('button', { type:'button', class:'db-step', 'aria-label':'পরের দিন', disabled: d >= S.today, onclick: function () { o.onChange(addDays(d,1)); } }, ico('right'))),
      h('button', { type:'button', class:'db-pick', onclick: function () { pickWrap.classList.toggle('open'); } }, ico('calendar'), 'তারিখ বেছে নিন'),
      pickWrap);
  }
  function batchSelect(value, onChange, withAll) {
    var sel = h('select', { class:'sel', 'aria-label':'ব্যাচ' });
    if (withAll) sel.appendChild(h('option', { value:'', text:'সব ব্যাচ' }));
    S.batches.forEach(function (b) { sel.appendChild(h('option', { value: b.id, text: b.name })); });
    sel.value = value || '';
    sel.addEventListener('change', function () { onChange(sel.value); });
    return h('div', { class:'select-wrap' }, sel);
  }
  function contactLinks(st) {
    var out = [];
    if (st.phone) out.push(h('a', { class:'mini', href:'tel:' + cleanPhone(st.phone), title:'কল করুন', 'aria-label': st.name + ' কে কল করুন' }, ico('phone')));
    if (st.whatsapp) out.push(h('a', { class:'mini wa', href:'https://wa.me/' + waDigits(st.whatsapp), target:'_blank', rel:'noopener', title:'WhatsApp' }, ico('chat')));
    return out;
  }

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
  function effectiveLinkPin(st) {
    if (!st) return '';
    var p = cleanText(st.link_pin);
    if (p) return p;
    var ph = cleanPhone(st.phone);
    return ph.length >= 4 ? ph.slice(-4) : '';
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
          h('a', { class: 'sub-rm wa', href: waShareHref(url), target: '_blank', rel: 'noopener', title: 'WhatsApp এ শেয়ার', 'aria-label': 'WhatsApp এ শেয়ার' }, ico('chat'))));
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
    var waBtn = h('a', { class: 'btn ghost', href: waShareHref(url), target: '_blank', rel: 'noopener' }, ico('chat'), 'WhatsApp');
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
      h('div', { class: 'link-actions' }, copyBtn, waBtn),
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
          h('span', { class: 'sub-roll', text: String(st.roll) }),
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
          h('span', { class: 'sub-roll', text: String(st.roll) }),
          h('span', { class: 'sub-name', text: st.name }),
          w.at ? h('span', { class: 'sub-time', text: fmtTime(w.at) }) : null,
          canManage ? h('button', {
            type: 'button', class: 'sub-rm', title: 'লিংক-হাজিরা মুছে ফেলুন', 'aria-label': st.name + ' এর লিংক-হাজিরা মুছে ফেলুন',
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
        h('div', { class:'num' }, h('b', { text: String(totalActive) }), h('span', { text:'মোট স্টুডেন্ট' })),
        h('div', { class:'num good' }, h('b', { text: String(present) }), h('span', { text:'উপস্থিত' })),
        h('div', { class:'num bad' }, h('b', { text: String(absent) }), h('span', { text:'অনুপস্থিত' }))),
      bar,
      h('div', { class:'facts' },
        h('div', { class:'fact' }, h('b', { text: day.length + '/' + S.batches.length }), h('span', { text:'ব্যাচে ক্লাস হয়েছে' })),
        h('div', { class:'fact' }, h('b', { text: recorded ? rate + '%' : '—' }), h('span', { text:'উপস্থিতির হার' }))),
      notHeld && day.length ? h('p', { class:'note', text: 'যেসব ব্যাচে ক্লাস হয়নি, তাদের ' + notHeld + ' জন হিসাবের বাইরে।' }) : null));
    setTimeout(function () { if (bar.firstChild) bar.firstChild.style.width = (recorded ? rate : 0) + '%'; }, 30);

    wrap.appendChild(h('div', { class:'h2', text: isToday ? 'আজকের ক্লাস' : 'এই দিনের ক্লাস' }));
    if (!day.length) {
      wrap.appendChild(h('div', { class:'muted-box', text:'এই দিনে কোনো ক্লাসের রিপোর্ট জমা হয়নি।' }));
    } else {
      var order = {};
      S.batches.forEach(function (b, i) { order[b.id] = i; });
      day.slice().sort(function (a, b) { return order[a.batch_id] - order[b.batch_id]; }).forEach(function (s) {
        wrap.appendChild(h('button', { type:'button', class:'cls', onclick: function () { openReportSheet(s); } },
          h('div', {}, h('b', { text: batchName(s.batch_id) }), h('small', { text: 'উস্তাজা: ' + (sessionUstazaNames(s) || '—') })),
          h('div', { class:'cnt' },
            h('span', { class:'g', text: (s.present_ids||[]).length + ' উপস্থিত' }),
            h('span', { class:'r', text: (s.absent_ids||[]).length + ' অনুপস্থিত' }))));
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
      ? h('span', { class:'badge red', text:'টানা ' + it.streak + ' ক্লাস' })
      : it.streak === 2 ? h('span', { class:'badge amber', text:'টানা 2 ক্লাস' }) : null;
    var meta = [
      h('span', { text: 'রোল ' + st.roll }),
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

    main.appendChild(band('হাজিরা নিন',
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
        listEl,
        h('button', { type:'button', class:'btn ghost block', style:'margin-top:6px', onclick: function () {
          openStudentForm(A.batchId, null, function () { fillList(); fillResult(); });
        } }, ico('plus'), 'নতুন স্টুডেন্ট যুক্ত করুন')),
      h('div', { class:'section' },
        h('div', { class:'section-head' }, h('h2', { text:'মিলিত উপস্থিত তালিকা' })),
        resultEl));
    main.appendChild(h('div', { class:'content' }, card));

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
      statusEl.appendChild(h('div', { class:'status ' + cls, text: text }));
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
      totalCountEl.textContent = String(allStudents.length);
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
          type: 'button', class: 'para-rm', hidden: !cleanText(A.para[st.id]),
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
          h('span', { class:'roll-tag', text: 'রোল ' + st.roll })));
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
        h('span', { class:'badge green', text:'মোট উপস্থিত ' + presentN }),
        h('span', { class:'badge lock', text:'অন্যের ' + othersN }),
        h('span', { class:'badge mine', text:'আমার ' + myN }),
        h('span', { class:'badge red', text:'অনুপস্থিত ' + absentN })));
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
      submitBtn = h('button', { type:'button', class:'btn', disabled: !total || !paraPending, onclick: submit }, ico('save'), myN ? 'আমার টিক জমা দিন' : (paraPending ? 'পড়া মার্ক জমা দিন' : 'জমা দেওয়ার কিছু নেই'));
      copyBtn = h('button', { type:'button', class:'btn ghost', disabled: !myN, onclick: function () {
        var myNames = activeStudents().filter(function (s) { return A.myMarks[s.id]; })
          .map(function (s) {
            var pv = cleanText(A.para[s.id]);
            return pv ? s.name + ' (পড়া: ' + pv + ')' : s.name;
          });
        copyText(buildCopyText(A.date, currentUstazaName(), batchName(A.batchId), myNames));
      } }, ico('copy'), 'কপি করুন');
      resultEl.appendChild(h('div', { class:'btn-row' }, submitBtn, copyBtn));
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
        var paraMarks = {};
        students.forEach(function (s) {
          var v = cleanText(A.para[s.id]);
          if (v && marks[s.id]) paraMarks[s.id] = v;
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
    var studentIn = h('input', { type:'search', class:'text-input', placeholder:'আগে ব্যাচ বেছে নিন', autocomplete:'off', enterkeyhint:'search' });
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
    function parseRangeTxt(txt) {
      var t = enDigits(String(txt || '')).split(/\D+/).filter(Boolean);
      if (t.length === 1 && t[0].length === 8) t = [t[0].slice(0,2), t[0].slice(2,4), t[0].slice(4)];
      else if (t.length === 1 && t[0].length === 6) t = [t[0].slice(0,2), t[0].slice(2,4), '20' + t[0].slice(4)];
      if (t.length !== 3) return null;
      var dd = +t[0], mm = +t[1], yy = +t[2];
      if (yy < 100) yy += 2000;
      if (mm < 1 || mm > 12 || dd < 1 || dd > 31 || yy < 2000 || yy > 2100) return null;
      var s = yy + '-' + pad(mm) + '-' + pad(dd);
      var d = parseYmd(s);
      if (d.getDate() !== dd || d.getMonth() !== (mm - 1)) return null;
      if (s > S.today) return null;
      return s;
    }

    function rangeField(getYmd, onApply) {
      var inp = h('input', { type:'text', class:'text-input date-input range-in', inputmode:'numeric', autocomplete:'off', enterkeyhint:'go', placeholder:'DD/MM/YYYY' });
      var pick = h('input', { type:'date', class:'sr-date', max: S.today, 'aria-label':'তারিখ বাছুন' });
      function paint() {
        inp.value = fmtDate(getYmd());
        pick.value = getYmd();
      }
      inp.addEventListener('focus', function () { inp.value = fmtDate(getYmd()); });
      inp.addEventListener('blur', function () {
        var v = parseRangeTxt(inp.value);
        if (v && v !== getYmd()) onApply(v);
        paint();
      });
      inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); inp.blur(); } });
      pick.addEventListener('change', function () {
        if (pick.value && pick.value !== getYmd()) onApply(pick.value);
        paint();
      });
      paint();
      return { el: h('div', { class:'range-wrap' }, inp, pick, h('span', { class:'range-cal-icon', 'aria-hidden':'true' }, ico('calendar'))), paint: paint };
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
      { label:'এই মাস', from: function () { return monthStart(S.today); } }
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
      batchSel.querySelector('select').value = '';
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
      S.members.forEach(function (m) { var n = cleanText(m.full_name || ''); if (n) names[n] = true; });
      R.ustazas.forEach(function (n) { names[n] = true; });
      var list = Object.keys(names).sort();

      var searchIn = h('input', { type:'search', class:'text-input picker-search', placeholder:'উস্তাজার নাম দিয়ে খুঁজুন', autocomplete:'off' });
      var clearBtn = h('button', { type:'button', class:'pick-row clear', onclick: function () {
        R.ustazas = [];
        sync();
        renderBody();
        renderRows();
      } }, h('span', { class:'pick-row-name', text:'সব উস্তাজা (ফিল্টার সরান)' }));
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
        });
        paint();
        return row;
      }
      function renderRows() {
        var q = searchIn.value.toLowerCase().trim();
        var shown = q ? list.filter(function (n) { return n.toLowerCase().indexOf(q) !== -1; }) : list;
        listBox.textContent = '';
        if (!shown.length) { listBox.appendChild(h('div', { class:'muted-box', text:'কেউ পাওয়া যায়নি।' })); return; }
        shown.forEach(function (n) { listBox.appendChild(makeRow(n)); });
      }
      searchIn.addEventListener('input', renderRows);
      openSheet('উস্তাজা নির্বাচন', h('div', {}, searchIn, clearBtn, listBox));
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
        studentDrop.appendChild(h('div', { class:'muted-box dd-pad', text:'এই ব্যাচে কোনো স্টুডেন্ট নেই।' }));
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
        studentDrop.appendChild(h('div', { class:'muted-box dd-pad', text:'কেউ পাওয়া যায়নি।' }));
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
          h('span', { class:'pick-meta', text:'রোল ' + st.roll })));
      });
      if (shown.length > STUDENT_DD_MAX) {
        studentDrop.appendChild(h('div', { class:'pick-more', text:'আরও ' + (shown.length - STUDENT_DD_MAX) + ' জন আছে — সার্চ লিখুন' }));
      }
      studentDrop.classList.add('open');
    }

    studentIn.addEventListener('input', function () { studentTyping = true; renderStudentDrop(); });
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
        body.appendChild(h('div', { class:'muted-box', text:'এই ফিল্টারে কিছু পাওয়া যায়নি।' }));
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
          h('div', { class:'num' }, h('b', { text: String(list.length) }), h('span', { text:'ক্লাস' })),
          h('div', { class:'num good' }, h('b', { text: String(p) }), h('span', { text:'উপস্থিতি' })),
          h('div', { class:'num bad' }, h('b', { text: String(a) }), h('span', { text:'অনুপস্থিতি' }))),
        h('p', { class:'note', text:'গড় হার: ' + rate + '%' }),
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
          : [h('span', { class:'g', text: (s.present_ids||[]).length + ' উপস্থিত' }), h('span', { class:'r', text: (s.absent_ids||[]).length + ' অনুপস্থিত' })];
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
    openSheet(batchName(sess.batch_id), loader('স্টুডেন্ট লোড হচ্ছে…'));
    loadStudentsForBatch(sess.batch_id).then(function () {
      renderReportSheet(sess);
    }).catch(function (e) {
      openSheet(batchName(sess.batch_id), errorBox(e, function () { openReportSheet(sess); }));
    });
  }

  function renderReportSheet(sess) {
    var present = (sess.present_ids||[]).map(function (id) { return S.stuMap[id]; }).filter(Boolean).sort(byRoll);
    var absent = (sess.absent_ids||[]).map(function (id) { return S.stuMap[id]; }).filter(Boolean).sort(byRoll);
    var bName = batchName(sess.batch_id);
    var marks = sess.marks && typeof sess.marks === 'object' ? sess.marks : {};
    var paraList = (sess.para_marks && typeof sess.para_marks === 'object') ? sess.para_marks : {};
    var hasDetailedMarks = Object.keys(marks).length > 0;
    var myPresent = present.filter(function (s) {
      return hasDetailedMarks ? marks[s.id] && marks[s.id].by === S.user.id : sess.created_by === S.user.id;
    });
    var canDelete = isAdmin() || sess.created_by === S.user.id;

    var node = h('div', {},
      h('p', { class:'sheet-sub', text: bnDigits(fmtDate(sess.session_date)) + ' ' + weekdayOf(sess.session_date) + '   উস্তাজা: ' + (sessionUstazaNames(sess)||'—') }),
      h('div', { class:'counts' },
        h('span', { class:'badge green', text:'উপস্থিত ' + present.length }),
        h('span', { class:'badge red', text:'অনুপস্থিত ' + absent.length })));

    node.appendChild(h('div', { class:'group-title', text:'উপস্থিত (কে টিক দিয়েছেন)' }));
    if (present.length) {
      var ol = h('ol', { class:'present' });
      present.forEach(function (s) {
        var m = marks[s.id];
        var pv = cleanText(paraList[s.id]);
        var rightTxt = (m && m.name ? '[' + m.name + ']' : 'রোল ' + s.roll) + (pv ? ' · পড়া: ' + pv : '');
        ol.appendChild(h('li', {}, s.name, h('span', { class:'r', text: rightTxt })));
      });
      node.appendChild(ol);
    } else {
      node.appendChild(h('div', { class:'muted-box', text:'কেউ উপস্থিত ছিল না।' }));
    }

    node.appendChild(h('div', { class:'group-title red', text:'অনুপস্থিত' }));
    if (absent.length) {
      var ol2 = h('ol', { class:'present absent' });
      absent.forEach(function (s) { ol2.appendChild(h('li', {}, s.name, h('span', { class:'r', text:'রোল ' + s.roll }))); });
      node.appendChild(ol2);
    } else {
      node.appendChild(h('div', { class:'muted-box', text:'কেউ অনুপস্থিত ছিল না।' }));
    }

    node.appendChild(h('div', { class:'btn-row' },
      h('button', { type:'button', class:'btn', disabled: !myPresent.length, onclick: function () {
        var names = myPresent.map(function (s) {
          var pv = cleanText(paraList[s.id]);
          return pv ? s.name + ' (পড়া: ' + pv + ')' : s.name;
        });
        var markNames = myPresent.map(function (s) { return marks[s.id] && marks[s.id].name; });
        var ustaza = names.length ? displayUstazaName(markNames.filter(Boolean)[0]) || currentUstazaName() : '';
        copyText(buildCopyText(sess.session_date, ustaza, bName, names));
      } }, ico('copy'), 'কপি করুন'),
      h('button', { type:'button', class:'btn ghost', onclick: function () {
        S.att.batchId = sess.batch_id;
        S.att.date = sess.session_date;
        closeSheet();
        go('attendance');
      } }, ico('edit'), 'আমার টিক দিন')));

    if (canDelete) {
      node.appendChild(h('button', { type:'button', class:'btn ghost block', style:'margin-top:10px;color:var(--bad)', onclick: function () {
        confirmBox('এই রিপোর্টটি সম্পূর্ণ মুছে ফেলবেন? সব উস্তাজার টিক ও লিংক-হাজিরার জমাও মুছে যাবে — স্টুডেন্টরা আবার হাজিরা দিতে পারবে।', 'হ্যাঁ, মুছুন', async function () {
          try {
            var r = await sb.from('sessions').delete().eq('id', sess.id);
            if (r.error) throw r.error;
            S.sessions = S.sessions.filter(function (x) { return x.id !== sess.id; });
            closeSheet();
            toast('রিপোর্ট মুছে ফেলা হয়েছে');
            go();
          } catch (e) { toastError(e); }
        });
      } }, ico('trash'), 'পুরো রিপোর্ট মুছুন'));
    } else {
      node.appendChild(h('p', { class:'hint', style:'margin-top:10px;text-align:center', text:'রিপোর্ট মুছতে admin-এর অনুমতি লাগবে।' }));
    }

    openSheet(bName, node);
  }

  /* ============================================================
     VIEW — Students
     ============================================================ */
  function viewStudents(main, token) {
    var T = S.stu;
    if (!batchById(T.batchId)) T.batchId = S.batches.length ? S.batches[0].id : null;

    var formMode = 'add';
    var batchInput = h('input', { type:'text', class:'text-input', maxlength:'40', placeholder:'ব্যাচের নাম' });
    var batchSubmit = h('button', { type:'submit', text:'যুক্ত করুন' });
    var batchForm = h('form', { class:'inline-form', autocomplete:'off' }, batchInput, batchSubmit);

    function openBatchForm(mode) {
      if (!isAdmin()) return;
      if (mode === 'rename' && !T.batchId) return;
      if (batchForm.classList.contains('open') && formMode === mode) {
        batchForm.classList.remove('open');
        return;
      }
      formMode = mode;
      batchInput.value = mode === 'rename' ? batchName(T.batchId) : '';
      batchInput.placeholder = mode === 'rename' ? 'নতুন নাম' : 'ব্যাচের নাম';
      batchSubmit.textContent = mode === 'rename' ? 'সংরক্ষণ' : 'যুক্ত করুন';
      batchForm.classList.add('open');
      batchInput.focus();
      if (mode === 'rename') batchInput.select();
    }

    batchForm.addEventListener('submit', async function (e) {
      e.preventDefault();
      if (!isAdmin()) { toast('ব্যাচ তৈরি বা নাম বদলাতে admin-এর অনুমতি লাগবে', true); return; }
      var name = cleanText(batchInput.value);
      if (!name) { toast('ব্যাচের নাম লিখুন', true); return; }
      var dup = S.batches.some(function (b) {
        return b.name.toLowerCase() === name.toLowerCase() && !(formMode === 'rename' && b.id === T.batchId);
      });
      if (dup) { toast('এই নামে ব্যাচ আছে', true); return; }
      batchSubmit.disabled = true;
      try {
        if (formMode === 'rename') {
          var r1 = await sb.from('batches').update({ name: name }).eq('id', T.batchId).select().single();
          if (r1.error) throw r1.error;
          batchById(T.batchId).name = r1.data.name;
          toast('নাম বদলানো হয়েছে');
        } else {
          var r2 = await sb.from('batches').insert({
            name: name, madrasa_id: S.madrasa.id, created_by: S.user.id
          }).select().single();
          if (r2.error) throw r2.error;
          S.batches.push(r2.data);
          T.batchId = r2.data.id;
          toast('নতুন ব্যাচ যুক্ত হয়েছে');
        }
        if (token === S.rid) go();
      } catch (err) { toastError(err); }
      batchSubmit.disabled = false;
    });

    function deleteBatch() {
      var b = batchById(T.batchId);
      if (!b) return;
      if (!isAdmin()) { toast('ব্যাচ মুছতে admin-এর অনুমতি লাগবে', true); return; }
      confirmBox('"' + b.name + '" ব্যাচ ও এর সব স্টুডেন্ট, রিপোর্ট মুছে যাবে। নিশ্চিত?', 'হ্যাঁ, মুছুন', async function () {
        try {
          var r = await sb.from('batches').delete().eq('id', b.id);
          if (r.error) throw r.error;
          S.batches = S.batches.filter(function (x) { return x.id !== b.id; });
          S.students = S.students.filter(function (x) { return x.batch_id !== b.id; });
          delete S.studentBatches[b.id];
          LS.del(studentCacheKey(b.id));
          S.sessions = S.sessions.filter(function (x) { return x.batch_id !== b.id; });
          rebuildIndex();
          T.batchId = S.batches.length ? S.batches[0].id : null;
          if (S.att.batchId === b.id) S.att.batchId = null;
          toast('ব্যাচ মুছে ফেলা হয়েছে');
          go();
        } catch (e) { toastError(e); }
      });
    }

    var batchTools = [
      S.batches.length
        ? batchSelect(T.batchId, function (v) { T.batchId = v; T.q=''; go(); })
        : h('div', { class:'select-wrap', style:'flex:1;align-self:center;color:var(--band-soft)', text:'কোনো ব্যাচ নেই' })
    ];
    if (isAdmin()) {
      batchTools.push(
        h('button', { type:'button', class:'tool-btn', title:'নতুন ব্যাচ', onclick: function () { openBatchForm('add'); } }, ico('plus')),
        h('button', { type:'button', class:'tool-btn', title:'নাম বদলান', disabled: !T.batchId, onclick: function () { openBatchForm('rename'); } }, ico('edit')),
        h('button', { type:'button', class:'tool-btn', title:'ব্যাচ মুছুন', disabled: !T.batchId, onclick: deleteBatch }, ico('trash'))
      );
    }

    main.appendChild(band('স্টুডেন্ট ও ব্যাচ',
      h('label', { class:'field-label', text:'ব্যাচ' }),
      h('div', { class:'tools' }, batchTools),
      isAdmin() ? batchForm : null));

    var content = h('div', { class:'content' });
    main.appendChild(content);

    if (!T.batchId) {
      content.appendChild(h('div', { class:'muted-box', style:'margin-top:4px', text:'শুরু করতে উপরের + থেকে ব্যাচ যুক্ত করুন।' }));
      return;
    }

    var listBox = h('div');
    var countEl = h('span', { class:'count', text:'0' });
    var search = h('input', { type:'search', class:'text-input', placeholder:'নাম, রোল বা ফোন দিয়ে খুঁজুন', value: T.q });
    search.addEventListener('input', function () { T.q = search.value; renderList(); });

    content.appendChild(h('div', { class:'h2' },
      h('span', {}, 'স্টুডেন্ট তালিকা', countEl),
      canAddStudents()
        ? h('button', { type:'button', class:'btn small', onclick: function () { openStudentForm(T.batchId, null, renderList); } }, ico('plus'), 'নতুন')
        : null));
    content.appendChild(h('div', { style:'margin-bottom:12px' }, search));
    content.appendChild(listBox);

    function renderList() {
      var all = studentsOf(T.batchId, true);
      countEl.textContent = String(all.length);
      var q = enDigits(T.q).toLowerCase().trim();
      var list = q ? all.filter(function (s) {
        return s.name.toLowerCase().indexOf(q) !== -1
          || String(s.roll).toLowerCase().indexOf(q) !== -1
          || String(s.phone).indexOf(q) !== -1;
      }) : all;
      listBox.textContent = '';
      if (!all.length) {
        listBox.appendChild(h('div', { class:'empty', text:'এই ব্যাচে কোনো স্টুডেন্ট নেই।' }));
        return;
      }
      if (!list.length) {
        listBox.appendChild(h('div', { class:'empty', text:'কেউ পাওয়া যায়নি।' }));
        return;
      }

      list.forEach(function (st) {
        var meta = h('div', { class:'ab-meta stu-contacts' });
        meta.appendChild(h('span', { text:'ফোন: ' + (st.phone || '—') }));
        meta.appendChild(h('span', { text:'WhatsApp: ' + (st.whatsapp || '—') }));
        var primaryName = primaryUstazaName(st.batch_id);
        if (primaryName) meta.appendChild(h('span', { text:'প্রধান: ' + primaryName }));

        var canEdit = isAdmin();
        var stuPin = effectiveLinkPin(st);
        var acts = h('div', { class:'stu-acts' });
        if (st.phone) {
          acts.appendChild(h('a', {
            class:'stu-action', href:'tel:' + cleanPhone(st.phone), title:'ফোন করুন',
            'aria-label': st.name + ' কে ফোন করুন: ' + st.phone
          }, ico('phone')));
        }
        if (st.whatsapp) {
          acts.appendChild(h('a', {
            class:'stu-action wa', href:'https://wa.me/' + waDigits(st.whatsapp),
            target:'_blank', rel:'noopener', title:'WhatsApp-এ যোগাযোগ',
            'aria-label': st.name + '-এর WhatsApp চ্যাট খুলুন: ' + st.whatsapp
          }, h('img', { src:'assets/icons/whatsapp.png', alt:'', 'aria-hidden':'true' })));
        }
        if (stuPin && !isMarketingLeader()) {
          acts.appendChild(h('button', {
            type:'button', class:'stu-action', title:'সিক্রেট কোড কপি করুন',
            'aria-label': st.name + ' এর সিক্রেট কোড কপি করুন',
            onclick: function () { copyText(stuPin); }
          }, ico('copy')));
        }
        if (canEdit) acts.appendChild(h('button', { type:'button', class:'stu-action', title:'সম্পাদনা', onclick: function () { openStudentForm(T.batchId, st, renderList); } }, ico('edit')));
        if (isAdmin()) acts.appendChild(h('button', { type:'button', class:'stu-action rm', title:'সরিয়ে ফেলুন', onclick: function () { removeStudent(st, renderList); } }, ico('trash')));

        listBox.appendChild(h('div', { class:'stu' },
          h('div', { class:'roll', text: String(st.roll) }),
          h('div', { class:'stu-info' }, h('b', { text: st.name }), meta),
          acts));
      });
    }
    listBox.appendChild(loader('স্টুডেন্ট লোড হচ্ছে…'));
    loadStudentsForBatch(T.batchId).then(function () {
      if (token === S.rid) renderList();
    }).catch(function (e) {
      if (token !== S.rid) return;
      listBox.textContent = '';
      listBox.appendChild(errorBox(e, function () { go(); }));
    });
  }

  function removeStudent(st, after) {
    confirmBox('"' + st.name + '" কে তালিকা থেকে সরিয়ে ফেলবেন? পুরনো রিপোর্টে তার তথ্য থাকবে।', 'হ্যাঁ, সরান', async function () {
      try {
        var r = await sb.from('students').update({ is_active: false }).eq('id', st.id).select().single();
        if (r.error) throw r.error;
        st.is_active = false;
        syncStudentBatchCache(st.batch_id);
        toast('স্টুডেন্ট সরানো হয়েছে');
        if (after) after();
      } catch (e) { toastError(e); }
    });
  }

  function openStudentForm(batchId, student, onSaved) {
    if (student ? !isAdmin() : !canAddStudents()) return;
    var isEdit = !!student;
    var errBox = h('p', { class:'form-error', hidden:'' });
    var nameIn = h('input', { class:'text-input', type:'text', maxlength:'80', placeholder:'স্টুডেন্টের নাম', value: student ? student.name : '' });
    var rollIn = h('input', { class:'text-input', type:'text', inputmode:'numeric', maxlength:'12', placeholder:'রোল', value: student ? student.roll : '' });
    var phoneIn = h('input', { class:'text-input', type:'tel', inputmode:'tel', maxlength:'20', placeholder:'01XXXXXXXXX', value: student ? student.phone : '' });
    var waIn = h('input', { class:'text-input', type:'tel', inputmode:'tel', maxlength:'20', placeholder:'01XXXXXXXXX', value: student && student.whatsapp ? student.whatsapp : '' });
    var pinIn = h('input', { class:'text-input', type:'text', inputmode:'numeric', maxlength:'8', placeholder:'ফোনের শেষ ৪ ডিজিট (ডিফল্ট)', value: student && student.link_pin ? student.link_pin : '' });

    var saveBtn = h('button', { type:'submit', class:'btn block', text: isEdit ? 'সংরক্ষণ করুন' : 'যুক্ত করুন' });
    function fail(msg, el) {
      errBox.textContent = msg;
      errBox.hidden = false;
      if (el) el.focus();
    }

    var form = h('form', { autocomplete:'off', novalidate:'' },
      h('p', { class:'sheet-sub', text:'ব্যাচ: ' + batchName(batchId) }),
      errBox,
      h('div', { class:'form-field' }, h('label', { class:'field-label', text:'নাম' }), nameIn),
      h('div', { class:'form-field' }, h('label', { class:'field-label', text:'রোল নম্বর' }), rollIn),
      h('div', { class:'form-field' }, h('label', { class:'field-label', text:'ফোন নম্বর' }), phoneIn),
      h('div', { class:'form-field' }, h('label', { class:'field-label' }, 'হোয়াটসঅ্যাপ ', h('span', { class:'opt', text:'(ঐচ্ছিক)' })), waIn),
      h('div', { class:'form-field' },
        h('label', { class:'field-label' }, 'লিংক-হাজিরার গোপন পিন ', h('span', { class:'opt', text:'(ঐচ্ছিক)' })), pinIn),
      h('p', { class:'hint', style:'margin:0', text:'লিংক দিয়ে হাজিরা দিতে স্টুডেন্ট রোলের সাথে এই পিনই দেবে — তাই অন্যের রোল দিয়ে হাজিরা দেওয়া যাবে না। খালি রাখলে ফোনের শেষ ৪ ডিজিট পিন হবে।' }),
      saveBtn);

    form.addEventListener('submit', async function (e) {
      e.preventDefault();
      errBox.hidden = true;
      var name = cleanText(nameIn.value);
      var roll = cleanText(enDigits(rollIn.value));
      var phone = cleanPhone(phoneIn.value);
      var wa = cleanPhone(waIn.value);
      var pin = cleanText(enDigits(pinIn.value));

      if (!name) return fail('নাম লিখুন', nameIn);
      if (name.length > 80) return fail('নাম ৮০ অক্ষরের বেশি হতে পারবে না', nameIn);
      if (!roll) return fail('রোল লিখুন', rollIn);
      var clash = S.students.some(function (s) {
        return s.batch_id === batchId && s.is_active && String(s.roll).toLowerCase() === roll.toLowerCase() && (!student || s.id !== student.id);
      });
      if (clash) return fail('এই রোলে স্টুডেন্ট আগেই আছে', rollIn);
      if (!phone) return fail('ফোন নম্বর দিন', phoneIn);
      if (!validPhone(phone)) return fail('ফোন নম্বর সঠিক নয় (১০-১৫ ডিজিট)', phoneIn);
      if (wa && !validPhone(wa)) return fail('হোয়াটসঅ্যাপ নম্বর সঠিক নয়', waIn);
      if (pin && !/^\d{3,8}$/.test(pin)) return fail('পিন ৩-৮ ডিজিটের সংখ্যা হবে', pinIn);

      saveBtn.disabled = true;
      saveBtn.textContent = 'সংরক্ষণ হচ্ছে…';
      var payload = { name: name, roll: roll, phone: phone, whatsapp: wa || null, link_pin: pin || null };

      try {
        var r;
        if (isEdit) {
          r = await sb.from('students').update(payload).eq('id', student.id).select().single();
          if (r.error) throw r.error;
          S.students = S.students.map(function (s) { return s.id === student.id ? r.data : s; });
        } else {
          payload.batch_id = batchId;
          payload.madrasa_id = S.madrasa.id;
          payload.created_by = S.user.id;
          r = await sb.from('students').insert(payload).select().single();
          if (r.error) throw r.error;
          S.students.push(r.data);
        }
        rebuildIndex();
        syncStudentBatchCache(batchId);
        closeSheet();
        toast(isEdit ? 'সংরক্ষণ হয়েছে ✓' : 'যোগ হয়েছে ✓');
        if (onSaved) onSaved();
      } catch (err) {
        fail(errText(err, 'এই রোল এই ব্যাচে আগেই আছে'));
        saveBtn.disabled = false;
        saveBtn.textContent = isEdit ? 'সংরক্ষণ করুন' : 'যুক্ত করুন';
      }
    });

    openSheet(isEdit ? 'স্টুডেন্ট সম্পাদনা' : 'নতুন স্টুডেন্ট', form);
  }

  /* ============================================================
     VIEW — Admin Panel
     ============================================================ */
  function viewAdmin(main, token) {
    if (!isAdmin()) {
      go('dashboard');
      return;
    }
    var seq = 0;
    main.appendChild(band('Admin প্যানেল',
      h('p', { style:'margin:0;color:var(--band-soft)', text:'মাদ্রাসা: ' + S.madrasa.name })));
    var body = h('div', { class:'content' });
    main.appendChild(body);

    async function refresh() {
      var my = ++seq;
      body.textContent = '';
      body.appendChild(loader());
      try { await loadMembers(); }
      catch (e) {
        if (my !== seq) return;
        body.textContent = '';
        body.appendChild(errorBox(e, refresh));
        return;
      }
      if (my !== seq) return;
      body.textContent = '';
      render();
    }

    function render() {
      // Invite code
      body.appendChild(h('section', { class:'card' },
        h('div', { class:'section' },
          h('div', { class:'section-head' }, h('h2', { text:'ইনভাইট কোড' })),
          h('div', { class:'invite-code' },
            h('b', { text: S.madrasa.invite_code || '—' }),
            h('button', { type:'button', onclick: function () { copyText(S.madrasa.invite_code || ''); } }, 'কপি')),
          h('p', { class:'hint', text:'এই কোড নতুন উস্তাজাকে দিন।' }),
          h('button', { type:'button', class:'btn ghost small', style:'margin-top:8px', onclick: rotateCode },
            ico('refresh'), 'নতুন কোড তৈরি করুন')),
        h('div', { class:'section' },
          h('div', { class:'section-head' }, h('h2', { text:'মাদ্রাসার নাম' })),
          h('button', { type:'button', class:'btn ghost block', onclick: renameMadrasa }, ico('edit'), 'নাম পরিবর্তন করুন'))));

      // Members
      var memCard = h('section', { class:'card' },
        h('div', { class:'section' },
          h('div', { class:'section-head' },
            h('h2', {}, 'সদস্যগণ ', h('span', { class:'count', text: String(S.members.length) }))),
          h('p', { class:'hint', style:'margin:0', text:'Admin সব কাজ করতে পারে, উস্তাজা সীমিত কাজ করতে পারে, আর মার্কেটিং লিডার শুধু স্টুডেন্ট তালিকা দেখতে পারে।' })));
      var memList = h('div', { class:'section' });
      S.members.forEach(function (m) {
        var isMe = m.user_id === S.user.id;
        var badge = h('span', { class:'badge ' + (m.role === 'admin' ? 'admin' : 'gray'), text: roleLabel(m.role) });
        var actions = [];
        actions.push(h('button', { type:'button', class:'btn ghost small', title:'নাম সম্পাদনা',
          onclick: function () { editMemberName(m); } }, ico('edit')));
        if (!isMe) {
          if (m.role === 'admin') {
            actions.push(h('button', { type:'button', class:'btn ghost small', title:'উস্তাজা বানান',
              onclick: function () { changeRole(m.user_id, 'ustaza'); } }, ico('key')));
          } else {
            actions.push(h('button', { type:'button', class:'btn ghost small', title:'Admin বানান',
              onclick: function () { changeRole(m.user_id, 'admin'); } }, ico('shield')));
            actions.push(h('button', { type:'button', class:'btn ghost small',
              title: m.role === MARKETING_LEADER_ROLE ? 'উস্তাজা বানান' : 'মার্কেটিং লিডার বানান',
              onclick: function () {
                changeRole(m.user_id, m.role === MARKETING_LEADER_ROLE ? 'ustaza' : MARKETING_LEADER_ROLE);
              } }, ico(m.role === MARKETING_LEADER_ROLE ? 'key' : 'users')));
          }
          actions.push(h('button', { type:'button', class:'btn ghost small', style:'color:var(--bad)', title:'সদস্য সরান',
            onclick: function () { removeMember(m.user_id, m.full_name || roleLabel(m.role)); } }, ico('trash')));
        }
        memList.appendChild(h('div', { class:'member' },
          h('div', { class:'member-main' },
            h('b', { text: (m.full_name || roleLabel(m.role)) + (isMe ? ' (আপনি)' : '') }),
            h('small', { text:'যোগদান: ' + bnDigits(fmtTime(m.joined_at)) })),
          h('div', { style:'display:flex;gap:6px;align-items:center' },
            badge, h('div', { style:'display:flex;gap:4px' }, actions))));
      });
      memCard.appendChild(memList);
      body.appendChild(memCard);

      // Batch primary ustaza
      var batchCard = h('section', { class:'card' },
        h('div', { class:'section' },
          h('div', { class:'section-head' }, h('h2', { text:'ব্যাচের প্রধান উস্তাজা' })),
          h('p', { class:'hint', style:'margin:0', text:'প্রতিটি ব্যাচে একজন দায়িত্বপ্রাপ্ত উস্তাজা নির্ধারণ করুন।' })));
      var batchList = h('div', { class:'section' });
      if (!S.batches.length) batchList.appendChild(h('div', { class:'muted-box', text:'কোনো ব্যাচ নেই।' }));
      S.batches.forEach(function (b) {
        var sel = h('select', { class:'sel' });
        sel.appendChild(h('option', { value:'', text:'— কেউ নেই —' }));
        S.members.filter(function (m) { return m.role !== MARKETING_LEADER_ROLE; }).forEach(function (m) {
          sel.appendChild(h('option', {
            value: m.user_id,
            text: (m.full_name || roleLabel(m.role)) + ' (' + roleLabel(m.role) + ')'
          }));
        });
        sel.value = b.primary_ustaza_id || '';
        sel.addEventListener('change', async function () {
          try {
            var r = await sb.from('batches').update({ primary_ustaza_id: sel.value || null }).eq('id', b.id).select().single();
            if (r.error) throw r.error;
            batchById(b.id).primary_ustaza_id = r.data.primary_ustaza_id;
            toast('সংরক্ষণ হয়েছে ✓');
          } catch (e) { toastError(e); }
        });
        batchList.appendChild(h('div', { style:'margin-bottom:12px' },
          h('label', { class:'field-label', text: b.name }),
          h('div', { class:'select-wrap' }, sel)));
      });
      batchCard.appendChild(batchList);
      body.appendChild(batchCard);
    }

    async function rotateCode() {
      confirmBox('নতুন ইনভাইট কোড তৈরি করলে পুরনো কোড আর কাজ করবে না। নিশ্চিত?', 'হ্যাঁ, নতুন কোড', async function () {
        try {
          var r = await sb.rpc('rotate_invite_code', { p_madrasa_id: S.madrasa.id });
          if (r.error) throw r.error;
          S.madrasa.invite_code = r.data;
          toast('নতুন কোড তৈরি হয়েছে ✓');
          go('admin');
        } catch (e) { toastError(e); }
      });
    }

    function editMemberName(member) {
      var nameIn = h('input', {
        class:'text-input', type:'text', maxlength:'60', autocomplete:'off',
        value: member.full_name || ''
      });
      var errBox = h('p', { class:'form-error', hidden:'' });
      var saveBtn = h('button', { type:'submit', class:'btn block', text:'সংরক্ষণ' });
      var form = h('form', { autocomplete:'off' },
        errBox,
        h('div', { class:'form-field' },
          h('label', { class:'field-label', text:'উস্তাজার নাম' }), nameIn),
        saveBtn);
      form.addEventListener('submit', async function (e) {
        e.preventDefault();
        var name = cleanText(nameIn.value);
        if (!name) {
          errBox.textContent = 'নাম লিখুন';
          errBox.hidden = false;
          nameIn.focus();
          return;
        }
        saveBtn.disabled = true;
        try {
          var r = await sb.from('memberships').update({ full_name: name })
            .eq('user_id', member.user_id).eq('madrasa_id', S.madrasa.id).select().single();
          if (r.error) throw r.error;
          member.full_name = r.data.full_name;
          closeSheet();
          toast('উস্তাজার নাম পরিবর্তন হয়েছে ✓');
          go('admin');
        } catch (e) {
          toastError(e);
          saveBtn.disabled = false;
        }
      });
      openSheet('উস্তাজার নাম সম্পাদনা', form);
    }

    async function renameMadrasa() {
      var nameIn = h('input', { class:'text-input', type:'text', maxlength:'60', value: S.madrasa.name });
      var errBox = h('p', { class:'form-error', hidden:'' });
      var saveBtn = h('button', { type:'submit', class:'btn block', text:'সংরক্ষণ' });
      var form = h('form', {},
        errBox,
        h('div', { class:'form-field' }, h('label', { class:'field-label', text:'নতুন নাম' }), nameIn),
        saveBtn);
      form.addEventListener('submit', async function (e) {
        e.preventDefault();
        var name = cleanText(nameIn.value);
        if (!name) { errBox.textContent = 'নাম লিখুন'; errBox.hidden = false; return; }
        saveBtn.disabled = true;
        try {
          var r = await sb.from('madrasas').update({ name: name }).eq('id', S.madrasa.id).select().single();
          if (r.error) throw r.error;
          S.madrasa.name = r.data.name;
          closeSheet();
          toast('নাম বদলানো হয়েছে');
          go('admin');
        } catch (err) { toastError(err); saveBtn.disabled = false; }
      });
      openSheet('মাদ্রাসার নাম পরিবর্তন', form);
    }

    async function changeRole(userId, role) {
      try {
        var r = await sb.from('memberships').update({ role: role })
          .eq('user_id', userId).eq('madrasa_id', S.madrasa.id).select().single();
        if (r.error) throw r.error;
        var m = S.members.filter(function (x) { return x.user_id === userId; })[0];
        if (m) m.role = role;
        toast('রোল পরিবর্তন হয়েছে ✓');
        refresh();
      } catch (e) { toastError(e); }
    }

    function removeMember(userId, name) {
      confirmBox('"' + name + '" কে মাদ্রাসা থেকে সরিয়ে ফেলবেন?', 'হ্যাঁ, সরান', async function () {
        try {
          var r = await sb.from('memberships').delete().eq('user_id', userId).eq('madrasa_id', S.madrasa.id);
          if (r.error) throw r.error;
          toast('সদস্য সরানো হয়েছে');
          refresh();
        } catch (e) { toastError(e); }
      });
    }

    refresh();
  }

  /* ============================================================
     Shell / Navigation
     ============================================================ */
  var TABS = [
    { id:'dashboard', label:'ড্যাশবোর্ড', icon:'home', description:'আপনার রোল অনুযায়ী কাজ বেছে নিন' },
    { id:'overview', label:'ওভারভিউ', icon:'home', description:'আজকের হাজিরা ও শিক্ষার্থীদের সারসংক্ষেপ দেখুন' },
    { id:'attendance', label:'হাজিরা গ্রহণ', icon:'tick', description:'ব্যাচ ও তারিখ অনুযায়ী হাজিরা নিন' },
    { id:'reports', label:'রিপোর্ট', icon:'file', description:'হাজিরার রিপোর্ট ও পরিসংখ্যান দেখুন' },
    { id:'students', label:'স্টুডেন্টস', icon:'users', description:'ব্যাচ অনুযায়ী স্টুডেন্ট লিস্ট দেখুন' },
    { id:'admin', label:'Admin প্যানেল', icon:'shield', description:'সদস্য, ভূমিকা ও মাদ্রাসার সেটিংস পরিচালনা করুন' }
  ];
  function visibleTabs() {
    var allowed = isMarketingLeader()
      ? ['students']
      : isAdmin()
      ? ['dashboard', 'overview', 'attendance', 'reports', 'students', 'admin']
      : ['dashboard', 'overview', 'attendance', 'reports', 'students'];
    return TABS.filter(function (tab) { return allowed.indexOf(tab.id) !== -1; });
  }
  function canAccessView(view) {
    return visibleTabs().some(function (tab) { return tab.id === view; });
  }
  var VIEWS = {
    dashboard: viewDashboard,
    overview: viewOverview,
    attendance: viewAttendance,
    reports: viewReports,
    students: viewStudents,
    admin: viewAdmin
  };

  function viewDashboard(main) {
    var admin = isAdmin();
    main.appendChild(band('ড্যাশবোর্ড',
      h('p', { style:'margin:0;color:var(--band-soft)', text:admin
        ? 'অ্যাডমিন হিসেবে মাদ্রাসার সব অপশন ব্যবহার করুন।'
        : 'ওভারভিউ, হাজিরা, রিপোর্ট ও স্টুডেন্টস-সংক্রান্ত কাজ শুরু করতে নিচের অপশনটি বেছে নিন।' })));
    var grid = h('div', { class:'dashboard-grid' });
    visibleTabs().forEach(function (tab) {
      if (tab.id === 'dashboard') return;
      var description = tab.description;
      if (tab.id === 'students') {
        description = admin
          ? 'স্টুডেন্টের তথ্য দেখুন ও সম্পাদনা করুন'
          : 'ব্যাচ অনুযায়ী তালিকা দেখুন ও নতুন স্টুডেন্ট যোগ করুন';
      }
      grid.appendChild(h('a', {
        class:'dashboard-option', href:viewPath(tab.id),
        onclick: function (ev) { ev.preventDefault(); go(tab.id); }
      },
        h('span', { class:'dashboard-option-icon' }, ico(tab.icon)),
        h('span', { class:'dashboard-option-copy' },
          h('strong', { text:tab.label }),
          h('small', { text:description }))));
    });
    var externalLinks = [];
    if (!isMarketingLeader()) {
      externalLinks.push({
        title:'হরফ স্লাইডার',
        description:'ইন্টারেক্টিভ হরফ শেখার ওয়েবসাইট',
        icon:'book',
        url:'https://iim-haraf-slider.netlify.app/'
      });
    }
    if (admin) {
      externalLinks.push({
        title:'রেকর্ডিং ক্লাস',
        description:'রেকর্ডিং ক্লাসের অ্যাডমিন প্যানেল',
        icon:'link',
        url:'https://iim-recording-class.web.app/admin'
      });
    }
    externalLinks.forEach(function (item) {
      grid.appendChild(h('div', { class:'dashboard-option dashboard-link-card' },
        h('a', {
          class:'dashboard-link-main', href:item.url, target:'_blank', rel:'noopener noreferrer'
        },
          h('span', { class:'dashboard-option-icon' }, ico(item.icon)),
          h('span', { class:'dashboard-option-copy' },
            h('strong', { text:item.title }),
            h('small', { text:item.description }))),
        h('button', {
          type:'button', class:'dashboard-link-copy',
          title:item.title + ' লিংক কপি করুন',
          'aria-label':item.title + ' লিংক কপি করুন',
          onclick:function () { copyText(item.url); }
        }, ico('link'))));
    });
    main.appendChild(h('div', { class:'content' }, grid));
  }

  function closeDrawer() {
    var backdrop = document.getElementById('siteDrawerBackdrop');
    var panel = document.getElementById('siteDrawer');
    var trigger = document.querySelector('.menu-trigger');
    if (backdrop) backdrop.classList.remove('open');
    if (panel) panel.classList.remove('open');
    if (trigger) trigger.setAttribute('aria-expanded', 'false');
    document.body.classList.remove('noscroll');
  }

  function toggleDrawer() {
    var backdrop = document.getElementById('siteDrawerBackdrop');
    var panel = document.getElementById('siteDrawer');
    var trigger = document.querySelector('.menu-trigger');
    if (!backdrop || !panel || !trigger) return;
    var isOpen = panel.classList.contains('open');
    panel.classList.toggle('open', !isOpen);
    backdrop.classList.toggle('open', !isOpen);
    trigger.setAttribute('aria-expanded', String(!isOpen));
    document.body.classList.toggle('noscroll', !isOpen);
  }

  function renderShell() {
    var app = $('app');
    app.textContent = '';
    var uname = currentUstazaName();
    var subline = S.madrasa.name + ' · ' + (uname || S.user.email) + ' · ' + roleLabel(S.madrasa.role);
    var topActions = [];
    topActions.push(h('button', {
      type:'button', class:'menu-trigger', title:'মেনু',
      'aria-label':'মেনু', 'aria-expanded':'false', onclick: toggleDrawer
    }, ico('menu')));

    app.appendChild(h('header', { class:'topbar' },
      h('div', { class:'brand' },
        brandLogo(),
        h('div', { class:'brand-text' },
          h('span', { text:'ইক্বরা ইসলামিক মাদরাসা' }),
          h('small', { class:'brand-sub', text: subline }))),
      h('div', { class:'top-actions' }, topActions)));

    var backdrop = h('div', { id:'siteDrawerBackdrop', class:'drawer-backdrop', onclick: closeDrawer });
    var drawer = h('aside', { id:'siteDrawer', class:'site-drawer', role:'navigation', 'aria-label':'সাইট মেনু' },
      h('div', { class:'drawer-header' },
        h('strong', { text:'মেনু' }),
        h('button', { type:'button', class:'drawer-close', text:'✕', 'aria-label':'মেনু বন্ধ', onclick: closeDrawer })));

    visibleTabs().forEach(function (t) {
      drawer.appendChild(h('a', {
        class:'drawer-item', 'data-tab': t.id, href:viewPath(t.id),
        onclick: function (ev) { ev.preventDefault(); go(t.id); }
      }, ico(t.icon), h('span', { text: t.label })));
    });

    drawer.appendChild(h('button', {
      type:'button', class:'drawer-item danger',
      onclick: function () { closeDrawer(); logout(); }
    }, ico('logout'), h('span', { text: 'লগআউট' })));

    app.appendChild(backdrop);
    app.appendChild(drawer);
    app.appendChild(h('main', { id:'main', class:'wrap' }));
  }

  function updateNav() {
    var items = document.querySelectorAll('.drawer-item');
    for (var i = 0; i < items.length; i++) {
      var on = items[i].getAttribute('data-tab') === S.view;
      items[i].classList.toggle('on', on);
      if (on) items[i].setAttribute('aria-current','page');
      else items[i].removeAttribute('aria-current');
    }
  }

  function viewPath(view) {
    return new URL('dashboard/' + (view === 'dashboard' ? '' : view + '/'), document.baseURI).pathname;
  }
  function viewFromPath() {
    var parts = location.pathname.toLowerCase().split('/').filter(Boolean);
    var dashboardIndex = parts.lastIndexOf('dashboard');
    if (dashboardIndex < 0) {
      var legacyView = (location.hash || '').replace(/^#/, '').toLowerCase();
      return VIEWS[legacyView] ? legacyView : '';
    }
    var candidate = parts[dashboardIndex + 1] || 'dashboard';
    return VIEWS[candidate] ? candidate : 'dashboard';
  }
  function go(view, replaceRoute) {
    if (view) S.view = view;
    if (!canAccessView(S.view)) S.view = visibleTabs()[0].id;
    LS.set('att.view', S.view);
    var path = viewPath(S.view);
    if (location.pathname !== path || location.search || location.hash) {
      if (replaceRoute) history.replaceState(null, '', path);
      else history.pushState(null, '', path);
    }
    S.rid++;
    closeSheet();
    closeConfirm();
    closeDrawer();
    updateNav();
    var main = $('main');
    if (!main) return;
    main.textContent = '';
    window.scrollTo(0,0);
    VIEWS[S.view](main, S.rid);
  }

  /* ============================================================
     Auth screens
     ============================================================ */
  function authShell(title, sub, body) {
    var app = $('app');
    app.textContent = '';
    app.appendChild(h('div', { class:'auth' },
      h('div', { class:'auth-card' },
        h('div', { class:'auth-head' },
          brandLogo(),
          h('h1', { text: title }), h('p', { text: sub })),
        h('div', { class:'auth-body' }, body))));
  }

  function renderSplash() {
    var app = $('app');
    app.textContent = '';
    app.appendChild(h('div', { class:'splash' },
      h('div', { class:'splash-inner' },
        brandLogo('splash-logo'),
        h('div', { class:'splash-brand', text:'ইক্বরা ইসলামিক মাদরাসা' }),
        h('div', { class:'splash-spin', 'aria-hidden':'true' }),
        h('p', { class:'splash-sub' }, 'ডেটা লোড হচ্ছে', h('span', { class:'dots', 'aria-hidden':'true' })))));
  }

  function renderFatal(msg) {
    authShell('ইক্বরা ইসলামিক মাদরাসা','সমস্যা হয়েছে',
      h('div', { class:'errbox' },
        h('p', { text: msg }),
        h('button', { type:'button', class:'btn ghost small', text:'পেজ রিফ্রেশ করুন',
          onclick: function () { location.reload(); } })));
  }

  function renderSetup(msg) {
    var errBox = h('p', { class:'form-error', hidden: !msg ? '' : null, text: msg || '' });
    if (msg) errBox.hidden = false;
    var urlIn = h('input', { class:'text-input', type:'url', placeholder:'https://xxxxxxxx.supabase.co' });
    var keyIn = h('input', { class:'text-input', type:'text', placeholder:'anon / publishable key' });
    var form = h('form', {},
      h('ol', {},
        h('li', { text:'Supabase → SQL Editor → supabase-schema.sql চালান।' }),
        h('li', { text:'Authentication → Providers → Email চালু করুন।' }),
        h('li', { text:'Project Settings → API → URL ও anon key কপি করুন।' })),
      errBox,
      h('div', { class:'form-field' }, h('label', { class:'field-label', text:'Project URL' }), urlIn),
      h('div', { class:'form-field' }, h('label', { class:'field-label', text:'anon key' }), keyIn),
      h('button', { type:'submit', class:'btn', text:'সংরক্ষণ করে শুরু করুন' }));
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var url = cleanText(urlIn.value).replace(/\/+$/,'');
      var key = cleanText(keyIn.value);
      if (!/^https?:\/\/.+/i.test(url)) { errBox.textContent = 'সঠিক URL দিন'; errBox.hidden = false; return; }
      if (key.length < 20) { errBox.textContent = 'সঠিক key দিন'; errBox.hidden = false; return; }
      LS.set('att.cfg', JSON.stringify({ url: url, key: key }));
      location.reload();
    });
    authShell('সেটআপ','Supabase সংযোগ দিন', form);
  }

  var authViews = window.AttendanceAuth.create({
    h: h,
    cleanText: cleanText,
    validEmail: validEmail,
    errText: errText,
    getClient: function () { return sb; },
    setUser: function (user) { S.user = user; },
    saveUstazaName: function (name) { LS.set('att.ustaza', name); },
    startApp: startApp,
    hasEditableConfig: function () { return !CONFIG.url && !!LS.get('att.cfg'); },
    clearConfig: function () { LS.del('att.cfg'); location.reload(); }
  });

  /* ============================================================
     Workspace Setup
     ============================================================ */
  function renderWorkspaceSetup() {
    var app = $('app');
    app.textContent = '';
    var mode = 'choice';
    var createErrBox = h('p', { class:'form-error', hidden:'' });
    var joinErrBox = h('p', { class:'form-error', hidden:'' });

    var nameIn = h('input', { class:'text-input', type:'text', maxlength:'60', autocomplete:'off', placeholder:'মাদ্রাসার নাম' });
    var codeIn = h('input', { class:'text-input', type:'text', maxlength:'12', autocomplete:'off', placeholder:'ইনভাইট কোড',
      style:'text-transform:uppercase;letter-spacing:.12em;font-family:ui-monospace,monospace' });

    var createBtn = h('button', { type:'submit', class:'btn', text:'মাদ্রাসা খুলুন' });
    var joinBtn = h('button', { type:'submit', class:'btn', text:'কোড দিয়ে যোগ দিন' });

    var createForm = h('form', { autocomplete:'off' },
      createErrBox,
      h('div', { class:'form-field' }, h('label', { class:'field-label', text:'মাদ্রাসার নাম' }), nameIn),
      h('p', { class:'hint', text:'আপনি স্বয়ংক্রিয়ভাবে এই মাদ্রাসার admin হবেন।' }),
      createBtn);

    var joinForm = h('form', { autocomplete:'off' },
      joinErrBox,
      h('div', { class:'form-field' }, h('label', { class:'field-label', text:'ইনভাইট কোড' }), codeIn),
      h('p', { class:'hint', text:'আপনার মাদ্রাসার admin থেকে কোডটি নিন।' }),
      joinBtn);

    var switchBox = h('div', { class:'tabs-switch' });
    var choiceBox = h('div', { class:'setup-choice' });
    var choiceTitle = h('h2', { text:'আপনি কী করতে চান?' });
    var choiceSub = h('p', { class:'hint', text:'আপনি কোনো মাদ্রাসায় যুক্ত নন। শুরু করার জন্য একটি অপশন বেছে নিন।' });
    var createChoice = h('button', { type:'button', class:'setup-choice-btn', onclick: function () {
      mode = 'create';
      choiceBox.hidden = true;
      switchBox.hidden = false;
      createForm.hidden = false;
      joinForm.hidden = true;
      createErrBox.hidden = true;
      joinErrBox.hidden = true;
      nameIn.focus();
    } }, ico('plus'), h('span', {}, h('b', { text:'নতুন মাদ্রাসা তৈরি করব' }), h('small', { text:'আপনি স্বয়ংক্রিয়ভাবে মেইন এডমিন হবেন' })));
    var joinChoice = h('button', { type:'button', class:'setup-choice-btn', onclick: function () {
      mode = 'join';
      choiceBox.hidden = true;
      switchBox.hidden = false;
      createForm.hidden = true;
      joinForm.hidden = false;
      createErrBox.hidden = true;
      joinErrBox.hidden = true;
      codeIn.focus();
    } }, ico('hijab'), h('span', {}, h('b', { text:'উস্তাজা হিসেবে যুক্ত হব' }), h('small', { text:'মাদ্রাসার ইনভাইট কোড দিয়ে যুক্ত হন' })));
    choiceBox.appendChild(choiceTitle);
    choiceBox.appendChild(choiceSub);
    choiceBox.appendChild(createChoice);
    choiceBox.appendChild(joinChoice);
    function renderTabs() {
      switchBox.textContent = '';
      switchBox.appendChild(h('button', {
        type:'button', class: mode === 'create' ? 'on' : '', text:'নতুন মাদ্রাসা',
        onclick: function () {
          mode = 'create'; renderTabs(); createErrBox.hidden = true; joinErrBox.hidden = true;
          choiceBox.hidden = true; switchBox.hidden = false;
          createForm.hidden = false; joinForm.hidden = true;
        }
      }));
      switchBox.appendChild(h('button', {
        type:'button', class: mode === 'join' ? 'on' : '', text:'কোড দিয়ে যোগ',
        onclick: function () {
          mode = 'join'; renderTabs(); createErrBox.hidden = true; joinErrBox.hidden = true;
          choiceBox.hidden = true; switchBox.hidden = false;
          createForm.hidden = true; joinForm.hidden = false;
        }
      }));
    }
    renderTabs();
    switchBox.hidden = true;
    joinForm.hidden = true;
    createForm.hidden = true;

    createForm.addEventListener('submit', async function (e) {
      e.preventDefault();
      createErrBox.hidden = true;
      var name = cleanText(nameIn.value);
      if (!name) { createErrBox.textContent = 'মাদ্রাসার নাম লিখুন'; createErrBox.hidden = false; nameIn.focus(); return; }
      createBtn.disabled = true;
      createBtn.textContent = 'তৈরি হচ্ছে…';
      try {
        var r = await sb.rpc('create_madrasa', { p_name: name });
        if (r.error) throw r.error;
        if (!r.data) throw new Error('মাদ্রাসা তৈরি হয়নি');
        toast('মাদ্রাসা তৈরি হয়েছে ✓');
        await startApp();
      } catch (err) {
        createErrBox.textContent = errText(err);
        createErrBox.hidden = false;
        createBtn.disabled = false;
        createBtn.textContent = 'মাদ্রাসা খুলুন';
      }
    });

    joinForm.addEventListener('submit', async function (e) {
      e.preventDefault();
      joinErrBox.hidden = true;
      var code = cleanText(codeIn.value).toUpperCase();
      if (!code) { joinErrBox.textContent = 'ইনভাইট কোড দিন'; joinErrBox.hidden = false; codeIn.focus(); return; }
      joinBtn.disabled = true;
      joinBtn.textContent = 'যোগ দেওয়া হচ্ছে…';
      try {
        var r = await sb.rpc('join_madrasa_by_code', { p_code: code });
        if (r.error) throw r.error;
        if (!r.data) throw new Error('যোগ দেওয়া যায়নি');
        toast('মাদ্রাসায় যোগ দিয়েছেন ✓');
        await startApp();
      } catch (err) {
        joinErrBox.textContent = errText(err);
        joinErrBox.hidden = false;
        joinBtn.disabled = false;
        joinBtn.textContent = 'কোড দিয়ে যোগ দিন';
      }
    });

    app.appendChild(h('div', { class:'auth' },
      h('div', { class:'auth-card' },
        h('div', { class:'auth-head' },
          brandLogo(),
          h('h1', { text:'সেটআপ অপশন বেছে নিন' }),
          h('p', { text:'শুরু করতে একটি মাদ্রাসা খুলুন বা কোড দিয়ে যোগ দিন' })),
        h('div', { class:'auth-body' },
          h('p', { class:'hint', style:'margin:0 0 14px', text:'স্বাগতম, ' + (userDisplayName() || S.user.email) + '!' }),
          choiceBox,
          switchBox,
          createForm,
          joinForm,
          h('a', { class:'text-link muted', href:'#', text:'লগআউট',
            onclick: function (ev) { ev.preventDefault(); logout(); } })))));
  }

  /* ============================================================
     App lifecycle
     ============================================================ */
  function authPage() {
    var parts = location.pathname.toLowerCase().split('/').filter(Boolean);
    var page = parts.pop() || '';
    if (page === 'index.html') page = parts.pop() || '';
    if (page === 'login' || page === 'login.html') return 'login';
    if (page === 'register' || page === 'register.html') return 'register';
    return '';
  }

  function goToLogin(expired) {
    location.replace('login/' + (expired ? '?expired=1' : ''));
  }

  async function logout() {
    S.user = null;
    try { await sb.auth.signOut(); } catch (e) {}
    S.memberships = [];
    S.members = [];
    S.madrasa = null;
    S.sessions = [];
    S.students = [];
    S.studentBatches = {};
    S.batches = [];
    S.stuMap = {};
    resetSessionCache();
    clearPrivateCaches();
    LS.del('att.view');
    try { history.replaceState(null, '', location.pathname + location.search); } catch (e) {}
    goToLogin(false);
  }

  async function startApp() {
    if (authPage()) {
      location.replace('dashboard/');
      return;
    }
    renderSplash();
    try {
      await loadMemberships();
      if (!S.memberships.length) { renderWorkspaceSetup(); return; }
      await loadCurrentMadrasa();
      await Promise.all([loadMembers(), loadCore()]);
    } catch (e) {
      authShell('ইক্বরা ইসলামিক মাদরাসা','ডেটা আনা যায়নি',[
        errorBox(e, startApp),
        h('a', { class:'text-link', href:'#', text:'লগআউট',
          onclick: function (ev) { ev.preventDefault(); logout(); } })
      ]);
      return;
    }
    renderShell();
    go(viewFromPath() || 'dashboard', true);
  }

  function getConfig() {
    if (CONFIG.url && CONFIG.key) return { url: CONFIG.url, key: CONFIG.key };
    var raw = LS.get('att.cfg');
    if (raw) {
      try {
        var c = JSON.parse(raw);
        if (c && c.url && c.key) return c;
      } catch (e) {}
    }
    return null;
  }

  async function boot() {
    var cfg = getConfig();
    if (!cfg) { renderSetup(); return; }
    if (!window.supabase || typeof window.supabase.createClient !== 'function') {
      renderFatal('Supabase লাইব্রেরি লোড হয়নি। ইন্টারনেট দেখে রিফ্রেশ করুন।');
      return;
    }
    try {
      sb = window.supabase.createClient(cfg.url, cfg.key);
    } catch (e) {
      LS.del('att.cfg');
      renderSetup('URL বা key সঠিক নয়।');
      return;
    }

    sb.auth.onAuthStateChange(function (event) {
      if (event === 'SIGNED_OUT' && S.user) {
        S.user = null;
        S.madrasa = null;
        S.sessions = [];
        resetSessionCache();
        clearPrivateCaches();
        goToLogin(true);
      }
    });

    var queryLink = new URLSearchParams(location.search).get('link');
    var mLink = queryLink && queryLink.match(/^([A-Za-z0-9]+)$/)
      || (location.hash || '').match(/^#link=([A-Za-z0-9]+)/i);
    if (mLink) {
      renderLinkStudentPage(mLink[1].toUpperCase());
      return;
    }

    try {
      var r = await sb.auth.getSession();
      S.user = r && r.data && r.data.session ? r.data.session.user : null;
    } catch (e) {
      S.user = null;
    }

    if (S.user) await startApp();
    else if (authPage() === 'login') {
      var expired = new URLSearchParams(location.search).get('expired') === '1';
      authViews.initLogin(expired ? 'আবার লগইন করুন' : '');
    } else if (authPage() === 'register') authViews.initRegister();
    else goToLogin(false);
  }

  /* ============ Day rollover ============ */
  function checkDayRollover() {
    var now = todayYmd();
    if (now === S.today) return;
    var old = S.today;
    S.today = now;
    if (S.ov.date === old) S.ov.date = now;
    if (S.att.date === old) S.att.date = now;
    if (S.rep.to === old) S.rep.to = now;
    if (S.user && $('main')) go();
  }
  document.addEventListener('visibilitychange', function () { if (!document.hidden) checkDayRollover(); });
  window.addEventListener('focus', checkDayRollover);
  window.addEventListener('popstate', function () {
    if (!S.user || !$('main')) return;
    var view = viewFromPath() || 'dashboard';
    if (view !== S.view) go(view, true);
  });
  setInterval(checkDayRollover, 60000);

  /* ============ Global listeners ============ */
  function reportError(kind, err) {
    try { console.error('[' + kind + ']', err); } catch (e) {}
    try { if (typeof window.__reportError === 'function') window.__reportError(kind, err); } catch (e) {}
  }
  window.addEventListener('unhandledrejection', function (e) { reportError('unhandledrejection', e.reason); });
  window.addEventListener('error', function (e) { reportError('error', e.error || e.message); });
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape') return;
    if ($('confirmHost').classList.contains('open')) closeConfirm();
    else closeSheet();
  });
  $('sheetHost').addEventListener('click', function (e) { if (e.target === $('sheetHost')) closeSheet(); });
  $('confirmHost').addEventListener('click', function (e) { if (e.target === $('confirmHost')) closeConfirm(); });

  boot();
})();