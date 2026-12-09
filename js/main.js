/* =========================================================
   ইক্বরা ইসলামিক মাদরাসা — হাজিরা
   ========================================================= */

  /* ============================================================
     ⚙️  কনফিগারেশন — Supabase URL ও publishable key এখানে বসান
     ============================================================ */
  var CONFIG = {
    url: 'https://virqmsvqbyzkufzqfjts.supabase.co',
    key: 'sb_publishable_zgnj0H7H3CiG6knyyNvqFw_WrdbTwo8'
  };
  var ASSET_VERSION = '20261210f';

  /* ============ App-open intro ============ */
  /* প্রতিটি পেজে প্রথমবার প্রবেশে .stage প্রিমিয়াম লোগো ইন্ট্রো একবার চলে
     (css/base/intro.css + js/intro.js); সেশনে পরের সব লোডে html.intro-seen
     ভ্যারিয়েন্টে সাধারণ লোডিং স্প্ল্যাশ (.splash) দেখায়। */
  var INTRO_T0 = Date.now();
  var INTRO_MIN_MS = 3400;
  var INTRO_SEEN = false;
  var REDUCE_MOTION = false;
  try {
    INTRO_SEEN = document.documentElement.classList.contains('intro-seen');
    REDUCE_MOTION = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  } catch (e) {}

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
  function effectiveLinkPin(st) {
    if (!st) return '';
    var p = cleanText(st.link_pin);
    if (p) return p;
    var ph = cleanPhone(st.phone);
    return ph.length >= 4 ? ph.slice(-4) : '';
  }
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
    return pad(d.getDate()) + '/' + pad(d.getMonth()+1) + '/' + d.getFullYear() + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  }
  function fmtNoteDateTime(iso) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    var h = d.getHours();
    var meridiem = h >= 12 ? 'PM' : 'AM';
    h = h % 12 || 12;
    return pad(d.getDate()) + '/' + pad(d.getMonth()+1) + '/' + d.getFullYear()
      + ', ' + h + ':' + pad(d.getMinutes()) + ' ' + meridiem;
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
    edit:'<g fill="currentColor" stroke="none" transform="translate(3 3) scale(1.125)"><path d="M15.502 1.94a.5.5 0 0 1 0 .706L14.459 3.69l-2-2L13.502.646a.5.5 0 0 1 .707 0l1.293 1.293zm-1.75 2.456-2-2L4.939 9.21a.5.5 0 0 0-.121.196l-.805 2.414a.25.25 0 0 0 .316.316l2.414-.805a.5.5 0 0 0 .196-.12l6.813-6.814z"/><path fill-rule="evenodd" d="M1 13.5A1.5 1.5 0 0 0 2.5 15h11a1.5 1.5 0 0 0 1.5-1.5v-6a.5.5 0 0 0-1 0v6a.5.5 0 0 1-.5.5h-11a.5.5 0 0 1-.5-.5v-11a.5.5 0 0 1 .5-.5H9a.5.5 0 0 0 0-1H2.5A1.5 1.5 0 0 0 1 2.5z"/></g>',
    trash:'<path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3"/>',
    logout:'<path d="M9 4H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h4"/><path d="M16 8l4 4-4 4M20 12H9"/>',
    menu:'<path d="M4 7h16M4 12h16M4 17h16"/>',
    phone:'<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z"/>',
    chat:'<path d="M4 5h16v11H9l-5 4z"/>',
    left:'<path d="M15 5l-7 7 7 7"/>',
    right:'<path d="M9 5l7 7-7 7"/>',
    copy:'<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h9"/>',
    share:'<circle cx="18" cy="5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="19" r="2.5"/><path d="M8.3 10.8l7.4-4.5M8.3 13.2l7.4 4.5"/>',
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
    ,trophy:'<path d="M8 21h8M12 17v4M7 4h10v4a5 5 0 0 1-10 0z"/><path d="M7 6H4v2a4 4 0 0 0 4 4M17 6h3v2a4 4 0 0 1-4 4"/>'
    ,eye:'<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>'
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
  /* Supabase signOut() নেটওয়ার্ক কল ব্যর্থ হলে (অফলাইন/দুর্বল নেট/সার্ভার এরর)
     লোকাল সেশন localStorage-এ থেকে যায় — ফলে লগইন পেজ ও ল্যান্ডিং সেটা দেখে
     আবার ড্যাশবোর্ডে পাঠায় এবং লগআউট কাজ করে না বলে মনে হয়। তাই লগআউটে
     সেশন কীগুলো নিজে থেকেই মুছে ফেলা হয়। */
  function purgeAuthTokens() {
    try {
      var drop = [];
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (k && k.indexOf('sb-') === 0 && k.indexOf('-auth-token') !== -1) drop.push(k);
      }
      drop.forEach(function (k) { localStorage.removeItem(k); });
    } catch (e) {}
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
      h('button', { type:'button', class:'modal-close', 'aria-label':'বন্ধ করুন', text:'✕', onclick: closeConfirm }),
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
     Shell / Navigation
     ============================================================ */
  var TABS = [
    { id:'dashboard', label:'ড্যাশবোর্ড', icon:'home', description:'আপনার রোল অনুযায়ী কাজ বেছে নিন' },
    { id:'overview', label:'ওভারভিউ', icon:'home', description:'আজকের হাজিরা ও শিক্ষার্থীদের সারসংক্ষেপ দেখুন' },
    { id:'attendance', label:'হাজিরা গ্রহণ', icon:'tick', description:'ব্যাচ ও তারিখ অনুযায়ী হাজিরা নিন' },
    { id:'reports', label:'রিপোর্ট', icon:'file', description:'হাজিরার রিপোর্ট ও পরিসংখ্যান দেখুন' },
    { id:'students', label:'স্টুডেন্টস', icon:'users', description:'ব্যাচ অনুযায়ী স্টুডেন্ট লিস্ট দেখুন' },
    { id:'results', label:'ফলাফল', icon:'trophy', description:'পরীক্ষার রেজাল্ট শিট তৈরি ও মার্ক এন্ট্রি করুন' },
    { id:'notes', label:'আমার নোট', icon:'book', description:'ব্যক্তিগত নোট লিখুন ও সংরক্ষণ করুন' },
    { id:'admin', label:'Admin প্যানেল', icon:'shield', description:'সদস্য, ভূমিকা ও মাদ্রাসার সেটিংস পরিচালনা করুন' }
  ];
  function visibleTabs() {
    var allowed = isMarketingLeader()
      ? ['students', 'notes']
      : isAdmin()
      ? ['dashboard', 'overview', 'attendance', 'reports', 'students', 'results', 'notes', 'admin']
      : ['dashboard', 'overview', 'attendance', 'reports', 'students', 'results', 'notes'];
    return TABS.filter(function (tab) { return allowed.indexOf(tab.id) !== -1; });
  }
  function canAccessView(view) {
    if (view === 'add-mark') view = 'results';   /* নম্বর এন্ট্রি পেজ 'ফলাফল' ট্যাবের সাব-পেজ */
    return visibleTabs().some(function (tab) { return tab.id === view; });
  }
  function externalLinksList() {
    var links = [];
    if (!isMarketingLeader()) {
      links.push({
        title:'হরফ স্লাইডার',
        description:'ইন্টারেক্টিভ হরফ শেখার ওয়েবসাইট',
        icon:'book',
        url:'https://iim-haraf-slider.netlify.app/'
      });
    }
    if (isAdmin()) {
      links.push({
        title:'রেকর্ডিং ক্লাস',
        description:'রেকর্ডিং ক্লাসের অ্যাডমিন প্যানেল',
        icon:'link',
        url:'https://iim-recording-class.web.app/admin'
      });
    }
    return links;
  }
  var VIEWS = window.AttendanceFeatureViews = window.AttendanceFeatureViews || {};
  VIEWS.dashboard = viewDashboard;

  /* ============ On-demand view assets ============ */
  var VIEW_ASSETS = {
    overview:{ style:'dashboard/overview/overview.css', script:'dashboard/overview/overview.js' },
    attendance:{ style:'dashboard/attendance/attendance.css', script:'dashboard/attendance/attendance.js' },
    reports:{ style:'dashboard/reports/reports.css', script:'dashboard/reports/reports.js' },
    students:{ style:'dashboard/students/students.css', script:'dashboard/students/students.js' },
    results:{ style:'dashboard/results/results.css', script:'dashboard/results/results.js', deps:['js/result-calc.js'] },
    'add-mark':{ style:'dashboard/results/add-mark/add-mark.css', script:'dashboard/results/add-mark/add-mark.js', deps:['js/result-calc.js'] },
    notes:{ style:'dashboard/notes/notes.css', script:'dashboard/notes/notes.js' },
    admin:{ style:'dashboard/admin/admin.css', script:'dashboard/admin/admin.js' }
  };
  var loadedStyles = {};
  var loadedScripts = {};
  var pendingScripts = {};

  function loadScriptOnce(src) {
    if (loadedScripts[src]) return Promise.resolve();
    if (pendingScripts[src]) return pendingScripts[src];
    pendingScripts[src] = new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = src;
      s.onload = function () { loadedScripts[src] = true; delete pendingScripts[src]; resolve(); };
      s.onerror = function () { delete pendingScripts[src]; s.remove(); reject(new Error('লোড করা যায়নি: ' + src)); };
      document.head.appendChild(s);
    });
    return pendingScripts[src];
  }

  function loadStyleOnce(href) {
    if (loadedStyles[href]) return Promise.resolve();
    loadedStyles[href] = true;
    var link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = href;
    document.head.appendChild(link);
    return new Promise(function (resolve) {
      var done = false;
      var finish = function () { if (!done) { done = true; resolve(); } };
      link.onload = finish;
      link.onerror = finish;
      setTimeout(finish, 2500);
    });
  }

  function ensureViewAssets(view) {
    var assets = VIEW_ASSETS[view];
    if (!assets) return Promise.resolve();
    var chain = loadStyleOnce(assets.style + '?v=' + ASSET_VERSION);
    (assets.deps || []).forEach(function (dep) {
      chain = chain.then(function () { return loadScriptOnce(dep + '?v=' + ASSET_VERSION); });
    });
    return chain.then(function () { return loadScriptOnce(assets.script + '?v=' + ASSET_VERSION); });
  }

  function viewDashboard(main) {
    var admin = isAdmin();
    main.appendChild(band('ড্যাশবোর্ড',
      h('p', { style:'margin:0;color:var(--band-soft)', text:admin
        ? 'অ্যাডমিন হিসেবে মাদ্রাসার সব অপশন ব্যবহার করুন।'
        : 'ওভারভিউ, হাজিরা, রিপোর্ট, স্টুডেন্টস ও নোটের কাজ শুরু করতে নিচের অপশনটি বেছে নিন।' })));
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
    var externalLinks = externalLinksList();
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
    if (trigger) trigger.setAttribute('aria-expanded','false');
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

    var quickLinks = externalLinksList();
    if (quickLinks.length) {
      drawer.appendChild(h('div', { class:'drawer-section-label', text:'কুইক অ্যাকসেস' }));
      quickLinks.forEach(function (item) {
        drawer.appendChild(h('a', {
          class:'drawer-item', href:item.url, target:'_blank', rel:'noopener noreferrer',
          onclick: function () { closeDrawer(); }
        }, ico(item.icon), h('span', { text:item.title })));
      });
    }

    drawer.appendChild(h('button', {
      type:'button', class:'drawer-item danger drawer-logout',
      onclick: function () { closeDrawer(); logout(); }
    }, ico('logout'), h('span', { text: 'লগআউট' })));

    app.appendChild(backdrop);
    app.appendChild(drawer);
    app.appendChild(h('main', { id:'main', class:'wrap' }));
  }

  function updateNav() {
    var items = document.querySelectorAll('.drawer-item');
    for (var i = 0; i < items.length; i++) {
      var on = items[i].getAttribute('data-tab') === (S.view === 'add-mark' ? 'results' : S.view);
      items[i].classList.toggle('on', on);
      if (on) items[i].setAttribute('aria-current','page');
      else items[i].removeAttribute('aria-current');
    }
  }

  function viewPath(view) {
    if (view === 'add-mark') return new URL('dashboard/results/add-mark/', document.baseURI).pathname;
    return new URL('dashboard/' + (view === 'dashboard' ? '' : view + '/'), document.baseURI).pathname;
  }
  function viewFromPath() {
    var parts = location.pathname.toLowerCase().split('/').filter(Boolean);
    var dashboardIndex = parts.lastIndexOf('dashboard');
    if (dashboardIndex < 0) {
      var legacyView = (location.hash || '').replace(/^#/, '').toLowerCase();
      if (legacyView === 'dashboard' || VIEW_ASSETS[legacyView] || VIEWS[legacyView]) return legacyView;
      return '';
    }
    var candidate = parts[dashboardIndex + 1] || 'dashboard';
    if (candidate === 'results' && parts[dashboardIndex + 2] === 'add-mark') return 'add-mark';
    if (candidate === 'dashboard' || VIEW_ASSETS[candidate] || VIEWS[candidate]) return candidate;
    return 'dashboard';
  }
  function go(view, replaceRoute) {
    if (view) S.view = view;
    if (!canAccessView(S.view)) S.view = visibleTabs()[0].id;
    LS.set('att.view', S.view);
    var path = viewPath(S.view) + location.search;
    if (location.pathname !== path || location.search) {
      if (replaceRoute) history.replaceState(history.state, '', path);
      else history.pushState(null, '', path);
    }
    S.rid++;
    closeSheet();
    closeConfirm();
    closeDrawer();
    updateNav();
    document.body.classList.remove('att-locked');
    var main = $('main');
    if (!main) return;
    var rid = S.rid;
    window.scrollTo(0,0);
    var render = VIEWS[S.view];
    if (typeof render !== 'function' && !VIEW_ASSETS[S.view]) {
      main.textContent = '';
      main.appendChild(errorBox(
        new Error('এই পেজের স্ক্রিপ্ট পাওয়া যায়নি।'),
        function () { location.reload(); }));
      return;
    }
    main.textContent = '';
    if (typeof render === 'function') { render(main, S.rid); return; }
    main.appendChild(loader('খুলছি…'));
    ensureViewAssets(S.view).then(function () {
      if (S.rid !== rid) return;
      main.textContent = '';
      var fn = VIEWS[S.view];
      if (typeof fn === 'function') fn(main, S.rid);
      else main.appendChild(errorBox(new Error('এই পেজের স্ক্রিপ্ট লোড হয়নি।'), function () { location.reload(); }));
    }).catch(function (e) {
      if (S.rid !== rid) return;
      main.textContent = '';
      main.appendChild(errorBox(e, function () { go(S.view, true); }));
    });
  }

  /* ============================================================
     Auth screens
     ============================================================ */
  function authShell(title, sub, body) {
    fadeOutIntro();
    var app = $('app');
    app.textContent = '';
    app.appendChild(h('div', { class:'auth' },
      h('div', { class:'auth-card' },
        h('div', { class:'auth-head' },
          brandLogo(),
          h('h1', { text: title }), h('p', { text: sub })),
        h('div', { class:'auth-body' }, body))));
  }

  /* অথ পেজের স্ট্যাটিক ফর্ম শুরুতে hidden থাকে — সেশন যাচাইয়ে লগইন না থাকলে
     ইন্ট্রো শেষে এই হেল্পার ফর্ম দেখায়; লগইন থাকলে boot সরাসরি ড্যাশবোর্ডে পাঠায়। */
  function revealAuthForm() {
    var form = $('app').querySelector('.auth');
    if (form) form.hidden = false;
  }

  function renderSplash() {
    var app = $('app');
    if (app.querySelector('.splash') || document.querySelector('body > .splash')) return;
    app.textContent = '';
    app.appendChild(h('div', { class:'splash' },
      h('div', { class:'splash-inner' },
        brandLogo('splash-logo'),
        h('div', { class:'splash-brand', text:'ইক্বরা ইসলামিক মাদরাসা' }),
        h('div', { class:'splash-spin', 'aria-hidden':'true' }),
        h('p', { class:'splash-sub' }, 'ডেটা লোড হচ্ছে', h('span', { class:'dots', 'aria-hidden':'true' })))));
  }

  /* সেশনে প্রথম প্রবেশে ইন্ট্রো চিহ্নিত করে — পরের লোডগুলোতে সাধারণ
     লোডিং স্প্ল্যাশ দেখানো হয় (css/base/intro.css-এর intro-seen ভ্যারিয়েন্ট)। */
  function markIntroSeen() {
    if (markIntroSeen.done) return;
    markIntroSeen.done = true;
    try { sessionStorage.setItem('iim.intro', '1'); } catch (e) {}
  }

  /* ইন্ট্রো এনিমেশন (js/intro.js স্টেজ) সম্পূর্ণ হওয়া পর্যন্ত অপেক্ষা করে —
     স্টেজ body-লেভেলে থাকে, তাই কনটেন্ট রেন্ডারে কাটে না; এন্ট্রান্স শেষে
     কনটেন্ট রেন্ডার হয় এবং fadeOutIntro স্টেজ ফেড-আউট করে প্রকাশ করে। */
  async function closeIntro() {
    if (INTRO_SEEN || REDUCE_MOTION) {
      var s0 = $('app') && $('app').querySelector('.splash');
      if (authPage() && s0 && s0.parentNode) s0.parentNode.removeChild(s0);
      return;
    }
    var left = INTRO_MIN_MS - (Date.now() - INTRO_T0);
    if (left > 0) await sleep(left);
  }
  function fadeOutIntro() {
    if (window.IIMIntro && window.IIMIntro.dismiss) window.IIMIntro.dismiss();
    else if (!INTRO_SEEN) {
      var st = document.querySelector('body > .stage');
      if (st && st.parentNode) st.parentNode.removeChild(st);
    }
    if (!INTRO_SEEN) {
      var s = $('app') && $('app').querySelector('.splash');
      if (s && s.parentNode) s.parentNode.removeChild(s);
    }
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
    purgeAuthTokens();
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
      /* লগইন/রেজিস্টার পেজ থেকে ড্যাশবোর্ডে রিডাইরেক্ট — এই লোডে ইন্ট্রো
         দেখানো হয়েছে চিহ্নিত করুন, যেন গন্তব্যে আবার না দেখায়। */
      markIntroSeen();
      location.replace('dashboard/');
      return;
    }
    renderSplash();
    markIntroSeen();
    try {
      await loadMemberships();
      if (!S.memberships.length) { await closeIntro(); renderWorkspaceSetup(); fadeOutIntro(); return; }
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
    await closeIntro();
    try {
      renderShell();
      go(viewFromPath() || 'dashboard', true);
      fadeOutIntro();
    } catch (e) {
      reportError('render', e);
      renderFatal('পেজ লোড করতে সমস্যা হয়েছে। নিচের বাটনে চেপে পেজটি রিফ্রেশ করুন।');
    }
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
      markIntroSeen();
      ensureViewAssets('attendance').then(async function () {
        await closeIntro();
        renderLinkStudentPage(mLink[1].toUpperCase());
        fadeOutIntro();
      }).catch(function () {
        renderFatal('লিংক-হাজিরা পেজ লোড করা যায়নি। ইন্টারনেট দেখে আবার চেষ্টা করুন।');
      });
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
      markIntroSeen();
      await closeIntro();
      revealAuthForm();
      fadeOutIntro();
      authViews.initLogin(expired ? 'আবার লগইন করুন' : '');
    } else if (authPage() === 'register') {
      markIntroSeen();
      await closeIntro();
      revealAuthForm();
      fadeOutIntro();
      authViews.initRegister();
    }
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
  boot();