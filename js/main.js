/* =========================================================
   ইক্বরা ইসলামিক মাদরাসা — হাজিরা
   ========================================================= */

  /* ============================================================
     ⚙️  কনফিগারেশন — Supabase URL ও publishable key এখানে বসান
     ============================================================ */
  /* কেন্দ্রীয় কনফিগ: js/config.js (window.IIM_SUPABASE_CONFIG) */
  var CONFIG = window.IIM_SUPABASE_CONFIG || { url: '', key: '' };
  var ASSET_VERSION = '20261231a';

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
  /* ডেটপিকারের ইংরেজি লেবেল (ডিজাইন অনুযায়ী সোমবার-প্রথম সপ্তাহ) */
  var DATEPICKER_WEEKDAYS = ['Mo','Tu','We','Th','Fr','Sa','Su'];
  var DATEPICKER_MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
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
  var SESSION_LIGHT_COLS = 'id,batch_id,session_date,ustaza_name,present_ids,absent_ids,created_by,updated_at';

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
  function daysInMonth(y, m) { return new Date(y, m, 0).getDate(); }
  /* টাইপ করা টেক্সট থেকে তারিখ — 'DD/MM/YYYY', 'DDMMYYYY', 'DDMMYY' বা বাংলা সংখ্যায় */
  function parseDateText(txt) {
    var t = enDigits(String(txt == null ? '' : txt)).split(/\D+/).filter(Boolean);
    if (t.length === 1 && t[0].length === 8) t = [t[0].slice(0,2), t[0].slice(2,4), t[0].slice(4)];
    else if (t.length === 1 && t[0].length === 6) t = [t[0].slice(0,2), t[0].slice(2,4), '20' + t[0].slice(4)];
    if (t.length !== 3) return null;
    var dd = +t[0], mm = +t[1], yy = +t[2];
    if (yy < 100) yy += 2000;
    if (mm < 1 || mm > 12 || dd < 1 || dd > 31 || yy < 2000 || yy > 2100) return null;
    var s = yy + '-' + pad(mm) + '-' + pad(dd);
    var d = parseYmd(s);
    if (d.getDate() !== dd || d.getMonth() !== (mm - 1)) return null;
    return s;
  }
  function dateInRange(s, min, max) { return (!min || s >= min) && (!max || s <= max); }
  /* দিন ৩১ বা মাস ১২-এর বেশি (বা সম্পূর্ণ তারিখ অবৈধ) হলে ফরম্যাট এরর */
  function dateTextFormatError(txt) {
    var t = enDigits(String(txt == null ? '' : txt)).split(/\D+/).filter(Boolean);
    var dd, mm, hasYear;
    if (t.length === 1 && (t[0].length === 8 || t[0].length === 6)) {
      dd = +t[0].slice(0,2); mm = +t[0].slice(2,4); hasYear = true;
    } else if (t.length >= 2) {
      dd = +t[0]; mm = +t[1]; hasYear = t.length >= 3;
    } else return false;
    if (mm < 1 || mm > 12 || dd < 1 || dd > 31) return true;
    return hasYear && !parseDateText(txt);
  }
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
    var raw = enDigits(String(v == null ? '' : v)).replace(/\s+[A-Za-z]{2}\s*$/, '');
    var d = cleanPhone(raw).replace(/^\+/, '').replace(/^00/, '');
    if (d.indexOf('880') === 0) return d;
    if (d.charAt(0) === '0') return '88' + d;
    if (d.length === 10 && d.charAt(0) === '1') return '880' + d;
    return d;
  }
  /* যোগাযোগের শেয়ার্ড লিংক হেল্পার — ফোন (ডায়ালার), WhatsApp (লোগো) ও Facebook */
  function telDigits(v) {
    var s = enDigits(String(v == null ? '' : v)).replace(/\s+[A-Za-z]{2}\s*$/, '').replace(/[^0-9+]/g, '');
    if (!s) return '';
    if (s.charAt(0) !== '+') {
      s = s.replace(/^00/, '');
      if (s.indexOf('880') === 0) s = '+' + s;
      else if (s.charAt(0) === '0') s = '+88' + s;
      else if (s.length === 10 && s.charAt(0) === '1') s = '+880' + s;
    }
    return s;
  }
  function contactTelLink(value) {
    var d = telDigits(value);
    return h('a', {
      class:'contact-link', href:'tel:' + d,
      title:'ফোন করুন', 'aria-label':'ফোন করুন: ' + value
    }, ico('phone'), h('span', { text:value }));
  }
  function contactWhatsAppLink(value) {
    return h('a', {
      class:'contact-link', href:'https://wa.me/' + waDigits(value),
      target:'_blank', rel:'noopener noreferrer',
      title:'WhatsApp-এ মেসেজ করুন', 'aria-label':'WhatsApp খুলুন: ' + value
    }, h('img', { class:'contact-wa-logo', src:'assets/icons/whatsapp.png', alt:'', 'aria-hidden':'true' }),
      h('span', { text:value }));
  }
  function contactFacebookLink(value) {
    var raw = String(value == null ? '' : value).trim();
    if (!raw) return '';
    var href = /^https?:\/\//i.test(raw) ? raw : ('https://' + raw);
    var url;
    try {
      url = new URL(href);
    } catch (e) {
      return h('span', { text:raw });
    }
    if (!/^(facebook\.com|www\.facebook\.com|web\.facebook\.com|m\.facebook\.com|fb\.facebook\.com)$/i.test(url.hostname)
        || (url.protocol !== 'http:' && url.protocol !== 'https:')
        || url.username || url.password || url.port) {
      return h('span', { text:raw });
    }
    return h('a', {
      class:'contact-link', href:url.href,
      target:'_blank', rel:'noopener noreferrer',
      title:'Facebook প্রোফাইল খুলুন'
    }, h('span', { text:raw }));
  }
  function fmtTime(iso) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    var h = d.getHours();
    var meridiem = h >= 12 ? 'PM' : 'AM';
    h = h % 12 || 12;
    return pad(d.getDate()) + '/' + pad(d.getMonth()+1) + '/' + d.getFullYear()
      + ' ' + h + ':' + pad(d.getMinutes()) + ' ' + meridiem;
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
    ,info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5h.01"/>'
    ,clipboard:'<path d="M9 4h6v3H9z"/><path d="M15 5h3a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h3"/><path d="M9 12h6M9 16h6"/>'
    ,admission:'<circle cx="9" cy="7" r="4"/><path d="M2 21v-2a4 4 0 0 1 4-4h6a4 4 0 0 1 4 4v2"/><path d="M19 8v6M22 11h-6"/>'
    ,bell:'<path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.7 21a2 2 0 0 1-3.4 0"/>'
    ,x:'<path d="M6 6l12 12M18 6L6 18"/>'
    ,filterOff:'<path d="M3 5h18l-7 8v5l-4 2v-7z"/><path d="M15.5 17.5l4 4M19.5 17.5l-4 4"/>'
    ,megaphone:'<path d="M3 11v2a1 1 0 0 0 1 1h2l5 4V6L6 10H4a1 1 0 0 0-1 1z"/><path d="M14 8a5 5 0 0 1 0 8M17 5a9 9 0 0 1 0 14"/>'
    ,layers:'<path d="M12 3l9 5-9 5-9-5 9-5z"/><path d="M3 13.5l9 5 9-5"/>'
    ,user:'<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.4 3.6-8 8-8s8 3.6 8 8"/>'
    ,mail:'<rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/>'
    ,gear:'<path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/>'
    ,gift:'<rect x="3" y="8" width="18" height="4" rx="1"/><path d="M12 8v13M19 12v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7"/><path d="M7.5 8a2.5 2.5 0 0 1 0-5C10.5 3 12 7.5 12 8s1.5-5 4.5-5a2.5 2.5 0 0 1 0 5"/>'
    ,wallet:'<path d="M3 7a2 2 0 0 1 2-2h13a1 1 0 0 1 1 1v3"/><rect x="3" y="7" width="18" height="12" rx="2"/><path d="M16 13h2"/>'
    ,handshake:'<path d="m11 17 2 2a1 1 0 1 0 3-3"/><path d="m14 14 2.5 2.5a1 1 0 1 0 3-3l-3.88-3.88a3 3 0 0 0-4.24 0l-.88.88a1 1 0 1 1-3-3l2.81-2.81a5.79 5.79 0 0 1 7.06-.87l.47.28a2 2 0 0 0 1.42.25L21 4"/><path d="m21 3 1 11h-2"/><path d="M3 3 2 14l6.5 6.5a1 1 0 1 0 3-3"/><path d="M3 4h8"/>'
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
    stu: { batchId: null, q: '' },
    bat: { q: '' },
    reg: { q: '' }
  };

  var MARKETING_LEADER_ROLE = 'marketing-leader';
  var MARKETING_MEMBER_ROLE = 'marketing-member';
  function isAdmin() { return !!(S.madrasa && S.madrasa.role === 'admin'); }
  function isMarketingLeader() { return !!(S.madrasa && S.madrasa.role === MARKETING_LEADER_ROLE); }
  function isMarketingMember() { return !!(S.madrasa && S.madrasa.role === MARKETING_MEMBER_ROLE); }
  function isMarketingRole() { return isMarketingLeader() || isMarketingMember(); }
  function canAddStudents() { return isAdmin() || !!(S.madrasa && S.madrasa.role === 'ustaza'); }
  function isPrimaryUstaza(batchId) {
    var b = batchById(batchId);
    return !!(b && S.user && b.primary_ustaza_id === S.user.id);
  }
  function roleLabel(role) {
    var normalized = String(role || '').toLowerCase();
    if (normalized === 'admin') return 'Admin';
    if (normalized === MARKETING_LEADER_ROLE) return 'মার্কেটিং লিডার';
    if (normalized === MARKETING_MEMBER_ROLE) return 'মার্কেটিং মেম্বার';
    if (normalized === 'staff') return 'স্টাফ';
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
    return STUDENT_CACHE_PREFIX + batchId;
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
  /* স্টুডেন্ট ডাটা শুধু Supabase-ই (single source of truth) — এখানে শুধু
     মেমোরি ক্যাশ S.studentBatches রাখা হয়; localStorage-এ পুরো সারি কপি
     আর সংরক্ষণ করা হয় না (ফোন/পিনও ডিস্কে থাকে না)। পুরনো ভার্সনের রেখে
     যাওয়া কপি clearPrivateCaches() মুছে দেয়। */
  function syncStudentBatchCache(batchId) {
    var entry = S.studentBatches[batchId];
    if (!entry) return;
    entry.rows = S.students.filter(function (s) { return s.batch_id === batchId; });
    entry.loadedAt = Date.now();
  }
  var studentInflight = {};
  async function loadStudentsForBatch(batchId, force) {
    if (!batchId || !S.madrasa) return [];
    var existing = S.studentBatches[batchId];
    if (!force && existing && Date.now() - existing.loadedAt <= STUDENT_CACHE_TTL) return existing.rows;
    var key = batchId;
    if (studentInflight[key]) return studentInflight[key];   // de-duplicate parallel callers
    var p = (async function () {
      // pagedSelect: a batch with >1000 students would otherwise be silently truncated.
      var rows = await pagedSelect('students', '*', function (q) {
        return q.eq('batch_id', batchId)
          .order('created_at', { ascending: true }).order('id');
      });
      if (!S.madrasa) return rows;  // logged out while loading
      replaceStudentBatch(batchId, rows);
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
    if (normalized === 'staff') return 'স্টাফ';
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

  var activeConfirmModal = null;
  function confirmBox(msg, okLabel, cb) {
    if (activeConfirmModal) activeConfirmModal.close();
    var cancel = h('button', { type:'button', class:'btn ghost', text:'না', onclick: closeConfirm });
    var ok = h('button', { type:'button', class:'btn danger', text: okLabel, onclick: function () { closeConfirm(); cb(); } });
    var card = h('div', { class:'modal-card', role:'alertdialog', 'aria-modal':'true' },
      h('button', { type:'button', class:'modal-close', 'aria-label':'বন্ধ করুন', text:'×', onclick: closeConfirm }),
      h('p', { text: msg }), h('div', { class:'modal-actions' }, cancel, ok));
    activeConfirmModal = openCenteredModal(card, {
      onClose: function () { activeConfirmModal = null; }
    });
    cancel.focus();
  }
  function closeConfirm() {
    if (activeConfirmModal) activeConfirmModal.close();
  }

  function openSheet(title, node, opts) {
    var host = $('sheetHost');
    host.textContent = '';
    host.classList.toggle('center', !!(opts && opts.centered));
    host.appendChild(h('div', { class:'sheet-panel', role:'dialog', 'aria-modal':'true' },
      h('div', { class:'sheet-head' },
        h('h3', { text: title }),
        h('button', { type:'button', 'aria-label':'বন্ধ করুন', text:'×', onclick: closeSheet })),
      node));
    host.classList.add('open');
    document.body.classList.add('noscroll');
    var first = host.querySelector('input, select, textarea');
    if (first) { try { first.focus(); } catch (e) {} }
  }
  function closeSheet() {
    var host = $('sheetHost');
    host.classList.remove('open');
    host.classList.remove('center');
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
    function done(ok) { toast(ok ? 'কপি হয়েছে' : 'কপি করা যায়নি', !ok); }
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
  /* সদস্যপদ না থাকলে: এই অ্যাকাউন্টের কোনো অপেক্ষমাণ (approved=false) ustaza বা
     marketing মেম্বার রেজিস্ট্রেশন আছে কি না */
  async function loadPendingApprovalProfile() {
    try {
      var r = await sb.from('ustaza_profiles')
        .select('id, full_name, approved, created_at')
        .eq('user_id', S.user.id)
        .order('created_at', { ascending: false });
      if (r && !r.error) {
        var rows = r.data || [];
        for (var i = 0; i < rows.length; i++) {
          if (rows[i].approved !== true) return rows[i];
        }
      }
      try {
        var sp = await sb.from('staff_profiles')
          .select('id, full_name, approved, created_at')
          .eq('user_id', S.user.id)
          .order('created_at', { ascending: false });
        if (sp && !sp.error) {
          var srows = sp.data || [];
          for (var k = 0; k < srows.length; k++) {
            if (srows[k].approved !== true) return srows[k];
          }
        }
      } catch (e2) {}

      var m = await sb.from('marketing_members')
        .select('id, full_name, approved, created_at')
        .eq('user_id', S.user.id)
        .order('created_at', { ascending: false });
      if (m && !m.error) {
        var mrows = m.data || [];
        for (var j = 0; j < mrows.length; j++) {
          if (mrows[j].approved !== true) return mrows[j];
        }
      }
      return null;
    } catch (e) { return null; }
  }

  /* অ্যাডমিনের অনুমোদনের অপেক্ষা — ওয়ার্কস্পেস সেটআপ না দেখিয়ে এই স্ক্রিন */
  function renderApprovalWait(profile) {
    authShell('অনুমোদনের অপেক্ষায়', 'আপনার রেজিস্ট্রেশন এখনো অ্যাডমিনের অনুমোদনের অপেক্ষায় আছে', [
      h('p', { class:'hint', style:'margin:0 0 14px',
        text: (profile && profile.full_name ? profile.full_name + ' — ' : '') + 'অ্যাডমিন আপনার আবেদন অনুমোদন করলে নিচের বাটনে চাপ দিলেই সরাসরি ড্যাশবোর্ডে যেতে পারবেন।' }),
      h('button', { type:'button', class:'btn', text:'আবার চেক করুন', onclick: function () { startApp(); } }),
      h('a', { class:'text-link', href:'#', text:'লগআউট',
        onclick: function (ev) { ev.preventDefault(); logout(); } })
    ]);
  }

  async function loadCurrentMadrasa() {
    if (!S.memberships.length) { S.madrasa = null; return; }
    var m = S.memberships[0];
    var r = await withRetry(function () {
      return sb.from('institution').select('name').eq('id', 1).maybeSingle();
    });
    if (r.error) throw r.error;
    S.madrasa = {
      name: (r.data && r.data.name) || 'ইক্বরা ইসলামিক মাদরাসা',
      role: m.role
    };
  }
  async function loadMembers() {
    if (!S.madrasa) return;
    var r = await withRetry(function () {
      return sb.from('memberships').select('*');
    });
    if (r.error) throw r.error;
    S.members = r.data || [];
    var currentMember = memberById(S.user && S.user.id);
    if (currentMember) S.madrasa.role = currentMember.role;
  }
  async function loadCore() {
    if (!S.madrasa) return;
    S.batches = await pagedSelect('batches', '*', function (q) {
      return q.order('created_at', { ascending: true }).order('id');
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
    if (!opts.force && sessionRangeFresh(from, to, full)) return sessionsIn(from, to);

    var key = from + '|' + to + '|' + (full ? 'f' : 'l');
    if (sessionInflight[key]) return sessionInflight[key];

    var p = (async function () {
      var rows = await pagedSelect('sessions', full ? '*' : SESSION_LIGHT_COLS, function (q) {
        return q.gte('session_date', from).lte('session_date', to)
          .order('session_date', { ascending: false }).order('id');
      });
      if (!S.madrasa) return rows;   // logged out while loading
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

  /* ============ রিইউজেবল ফর্ম ও UI উইজেট ============ */
  /* ফর্ম ফিল্ড — লেবেল, কন্ট্রোল (প্রয়োজনে select-wrap), ঐচ্ছিক মার্কার ও
     ইনলাইন এরর একই কাঠামোয় তৈরি করে। */
  function formField(label, control, opts) {
    opts = opts || {};
    var labelEl;
    if (label && label.nodeType) labelEl = label;
    else {
      labelEl = h('label', { class:'field-label', for: opts.for || null });
      append(labelEl, label);
      if (opts.optional) append(labelEl, [' ', h('span', { class:'opt', text:'(ঐচ্ছিক)' })]);
      else if (opts.required !== false) append(labelEl, [' ', h('span', { class:'req-mark', text:'*', 'aria-hidden':'true' })]);
    }
    var body = opts.select ? h('div', { class:'select-wrap' }, control) : control;
    var children = [labelEl, body];
    if (opts.error) children.push(opts.error);
    return h('div', { class:'form-field' + (opts.className ? ' ' + opts.className : '') }, children);
  }

  /* ফর্মের সার্বিক এরর বার্তা — clear()/show(msg, focusEl) একসাথে সামলায় */
  function formFeedback() {
    var el = h('p', { class:'form-error', hidden:'' });
    return {
      el: el,
      clear: function () { el.hidden = true; el.textContent = ''; },
      show: function (msg, focusEl) {
        el.textContent = msg || '';
        el.hidden = !msg;
        if (msg && focusEl) { try { focusEl.focus(); } catch (e) {} }
      }
    };
  }

  /* ফিল্ডের নিচের ইনলাইন এরর (field-error) + ইনপুটের input-invalid ক্লাস */
  function fieldError(input) {
    var el = h('p', { class:'field-error', 'aria-live':'polite', hidden:'' });
    return {
      el: el,
      set: function (msg) {
        el.textContent = msg || '';
        el.hidden = !msg;
        if (input) input.classList.toggle('input-invalid', !!msg);
      }
    };
  }

  /* সাবমিট বাটনের busy/idle অবস্থা — disabled ও লেবেল একসাথে বদলায়;
     renderLabel দিলে আইকন-সহ কাস্টম লেবেলও আঁকা যায় */
  function buttonState(btn, idleText, renderLabel) {
    var idleLabel = idleText != null ? idleText : btn.textContent;
    function paint(text) {
      if (renderLabel) renderLabel(text);
      else btn.textContent = text;
    }
    return {
      busy: function (text) {
        btn.disabled = true;
        if (text != null) paint(text);
      },
      idle: function (text) {
        btn.disabled = false;
        paint(text != null ? text : idleLabel);
      }
    };
  }

  /* সার্চ ইনপুট — টেক্সট ইনপুট ক্লাস, প্লেসহোল্ডার ও input লিসেনার একসাথে */
  function searchInput(opts) {
    opts = opts || {};
    var props = {
      type:'search',
      class:'text-input' + (opts.className ? ' ' + opts.className : ''),
      placeholder: opts.placeholder || ''
    };
    if (opts.value != null) props.value = opts.value;
    if (opts.autocomplete) props.autocomplete = opts.autocomplete;
    if (opts.enterKeyHint) props.enterkeyhint = opts.enterKeyHint;
    if (opts.ariaLabel) props['aria-label'] = opts.ariaLabel;
    if (opts.id) props.id = opts.id;
    if (opts.disabled) props.disabled = true;
    var input = h('input', props);
    if (opts.onInput) input.addEventListener('input', function () { opts.onInput(input.value, input); });
    return input;
  }

  /* খালি অবস্থার বার্তা — ডিফল্ট .empty, muted:true হলে .muted-box */
  function emptyState(children, opts) {
    opts = opts || {};
    var cls = opts.muted ? 'muted-box' : 'empty';
    if (opts.className) cls += ' ' + opts.className;
    var props = { class: cls };
    if (opts.style) props.style = opts.style;
    return h('div', props, children);
  }

  /* কাউন্ট-সহ সেকশন শিরোনাম (.h2) */
  function countHeading(title, countEl, extra) {
    var el = h('div', { class:'h2' }, h('span', {}, title, countEl));
    if (extra) append(el, extra);
    return el;
  }

  /* সেন্টারড মডাল (confirmHost) — ব্যাকড্রপ, Escape ও স্ক্রল-লক লাইফসাইকল */
  function openCenteredModal(card, opts) {
    opts = opts || {};
    var host = $('confirmHost');
    host.textContent = '';
    host.appendChild(card);
    host.classList.add('open');
    if (opts.backdropClass) host.classList.add(opts.backdropClass);
    if (opts.lockScroll) document.body.classList.add('noscroll');
    var closed = false;
    function close() {
      if (closed) return;
      closed = true;
      document.removeEventListener('keydown', onEsc);
      host.classList.remove('open');
      if (opts.backdropClass) host.classList.remove(opts.backdropClass);
      host.textContent = '';
      if (opts.lockScroll) document.body.classList.remove('noscroll');
      if (opts.onClose) opts.onClose();
    }
    function onEsc(e) { if (e.key === 'Escape') close(); }
    document.addEventListener('keydown', onEsc);
    return { host: host, card: card, close: close };
  }

  /* ============ রিইউজেবল ডেটপিকার (dateField) ============ */
  /* NgbDatePicker-জাতীয় ক্যালেন্ডার পপআপসহ তারিখ ফিল্ড — যেসব জায়গায় তারিখ নেওয়া
     হয় সবখানে এটিই ব্যবহার করুন (native <input type="date"> নয়)।
     dateField({ value, min, max, allowClear, ariaLabel, onChange }) রিটার্ন করে
     { el, get, set, open, close, toggle } — value সবসময় 'YYYY-MM-DD' বা ''। */
  var dpPopup = null, dpOwner = null;
  function closeDatePicker() {
    if (dpOwner) dpOwner.el.classList.remove('dp-open');
    if (dpPopup) dpPopup.remove();
    dpPopup = null; dpOwner = null;
    document.removeEventListener('mousedown', dpOutside, true);
    document.removeEventListener('keydown', dpKeyClose, true);
  }
  function dpOutside(e) {
    if (!dpOwner || dpOwner.el.contains(e.target)) return;
    closeDatePicker();
  }
  function dpKeyClose(e) { if (e.key === 'Escape') closeDatePicker(); }

  function dateField(opts) {
    opts = opts || {};
    var value = opts.value || '';
    var min = opts.min || '';
    var max = opts.max || '';
    var allowClear = opts.allowClear !== false;
    var onChange = opts.onChange || function () {};

    var inp = h('input', {
      type:'text', class:'text-input datefield-input', inputmode:'numeric',
      autocomplete:'off', enterkeyhint:'go', placeholder:'DD/MM/YYYY',
      'aria-label': opts.ariaLabel || 'তারিখ'
    });
    var iconBtn = h('button', { type:'button', class:'datefield-toggle', title:'ক্যালেন্ডার', 'aria-label':'ক্যালেন্ডার খুলুন' }, ico('calendar'));
    var err = fieldError(inp);
    var wrap = h('div', { class:'datefield' }, inp, iconBtn, err.el);
    var view = null;
    var DATE_FORMAT_ERROR = 'সঠিক ফরম্যাটের ডেট দিন';
    function showFormatError(raw) {
      var bad = dateTextFormatError(raw);
      err.set(bad ? DATE_FORMAT_ERROR : '');
      return bad;
    }

    function paint() { inp.value = value ? fmtDate(value) : ''; }
    var reported = opts.value || '';   // শেষ যে মান onChange-এ জানানো হয়েছে
    function fireChange() {
      if (reported === value) return;
      reported = value;
      onChange(value);
    }
    function setValue(v, fire) {
      value = v || '';
      reported = value;
      err.set('');
      paint();
      if (fire) onChange(value);
    }
    function committed(v) {
      value = v;
      err.set('');
      paint();
      fireChange();
    }
    /* টাইপ করা টেক্সট থেকে সম্পূর্ণ বৈধ তারিখ পার্স হলেই পপআপ-ক্যালেন্ডার
       সেই মাসে গিয়ে দিনটি হাইলাইট করে। ইনপুটের লেখা কখনো বদলানো হয় না —
       ব্যবহারকারী যা লিখেছে সেটিই থাকে (ক্যানোনিকাল ফরম্যাট হয় blur-এ)।
       onChange এখানে ফায়ার করে না — সেটি blur/সিলেকশনে একবারই হয়। */
    function syncFromText() {
      var raw = inp.value;
      showFormatError(raw);
      if (!raw.trim()) return;
      var v = parseDateText(raw);
      if (!v || !dateInRange(v, min, max)) return;
      value = v;
      if (dpOwner === api && dpPopup) {
        var p = v.split('-');
        view = clampView(+p[0], +p[1]);
        renderPopup();
      }
    }
    function clampView(y, m) {
      var minP = min ? min.split('-').map(Number) : null;
      var maxP = max ? max.split('-').map(Number) : null;
      if (minP && (y < minP[0] || (y === minP[0] && m < minP[1]))) { y = minP[0]; m = minP[1]; }
      if (maxP && (y > maxP[0] || (y === maxP[0] && m > maxP[1]))) { y = maxP[0]; m = maxP[1]; }
      return { y:y, m:m };
    }

    /* ইনপুটে ফোকাস করলে ক্যালেন্ডার খোলে; বের হলে বন্ধ হয় — তবে পপআপের
       ভেতরে (মাস/বছর সিলেক্ট) ফোকাস গেলে খোলা থাকে। blur-এর পর টাইপ করা
       বৈধ তারিখ কমিট হয় — পপআপ বাইরের ক্লিকে আগে বন্ধ হয়ে গেলেও। */
    var blurSession = 0;
    inp.addEventListener('focus', function () { open(); });
    inp.addEventListener('blur', function () {
      var session = ++blurSession;
      setTimeout(function () {
        if (session !== blurSession) return;                     // মাঝে আবার ফোকাস হলে পুরনো টাইমার বাতিল
        var active = document.activeElement;
        if (active && dpPopup && dpPopup.contains(active)) return;  // পপআপের ভেতরে ফোকাস — খোলা থাকুক
        if (active === inp) return;                              // ফোকাস ফিরে এসেছে — focus-হ্যান্ডলার দেখবে
        closeDatePicker();
        var v = parseDateText(inp.value);
        if (v && dateInRange(v, min, max)) committed(v);
        else if (inp.value.trim() && showFormatError(inp.value)) fireChange();
        else { err.set(''); paint(); fireChange(); }               // টেক্সট partial/invalid হলেও soft-কমিট হওয়া মান জানান হয়
      }, 0);
    });
    /* ইতিমধ্যে ফোকাসড ইনপুটে আবার ক্লিক করলে focus ইভেন্ট হয় না — mousedown-এ পপআপ নিশ্চিত করুন */
    inp.addEventListener('mousedown', function () {
      if (dpOwner !== api) open();
    });
    /* টাইপ করা তারিখ বদলালে খোলা ক্যালেন্ডারও সাথে সাথে রিফ্লেক্ট করে */
    inp.addEventListener('input', function () { syncFromText(); });
    inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); inp.blur(); } });
    /* আইকন বাটনে ক্লিক করলে ফোকাস না সরে টগল হয় */
    iconBtn.addEventListener('mousedown', function (e) { e.preventDefault(); });
    iconBtn.addEventListener('click', function () {
      if (dpOwner === api) closeDatePicker();
      else {
        if (document.activeElement !== inp) inp.focus();
        open();
      }
    });

    function renderPopup() {
      dpPopup.textContent = '';
      var y = view.y, m = view.m;
      var todayP = S.today.split('-');
      var minP = min ? min.split('-').map(Number) : null;
      var maxP = max ? max.split('-').map(Number) : null;
      var canPrev = !minP || (y > minP[0] || (y === minP[0] && m > minP[1]));
      var canNext = !maxP || (y < maxP[0] || (y === maxP[0] && m < maxP[1]));

      var head = h('div', { class:'dp-head' });
      head.appendChild(h('button', {
        type:'button', class:'dp-nav', title:'আগের মাস', 'aria-label':'আগের মাস',
        disabled: !canPrev,
        onclick: function () { view = clampView(m === 1 ? y - 1 : y, m === 1 ? 12 : m - 1); renderPopup(); }
      }, ico('left')));
      var monthSel = h('select', { class:'dp-select', 'aria-label':'মাস' });
      DATEPICKER_MONTHS.forEach(function (name, i) { monthSel.appendChild(h('option', { value:String(i + 1), text:name })); });
      monthSel.value = String(m);
      monthSel.addEventListener('change', function () { view = clampView(y, +monthSel.value); renderPopup(); });
      head.appendChild(monthSel);
      var todayY = +todayP[0];
      var yFrom = minP ? minP[0] : todayY - 20;
      var yTo = maxP ? maxP[0] : todayY + 5;
      if (value) { yFrom = Math.min(yFrom, +value.split('-')[0]); yTo = Math.max(yTo, +value.split('-')[0]); }
      yFrom = Math.min(yFrom, y); yTo = Math.max(yTo, y);
      var yearSel = h('select', { class:'dp-select', 'aria-label':'বছর' });
      for (var yy = yTo; yy >= yFrom; yy--) yearSel.appendChild(h('option', { value:String(yy), text:String(yy) }));
      yearSel.value = String(y);
      yearSel.addEventListener('change', function () { view = clampView(+yearSel.value, m); renderPopup(); });
      head.appendChild(yearSel);
      head.appendChild(h('button', {
        type:'button', class:'dp-nav', title:'পরের মাস', 'aria-label':'পরের মাস',
        disabled: !canNext,
        onclick: function () { view = clampView(m === 12 ? y + 1 : y, m === 12 ? 1 : m + 1); renderPopup(); }
      }, ico('right')));
      dpPopup.appendChild(head);

      var grid = h('div', { class:'dp-grid' });
      DATEPICKER_WEEKDAYS.forEach(function (w) { grid.appendChild(h('div', { class:'dp-weekday', text:w })); });
      var firstDow = (new Date(y, m - 1, 1).getDay() + 6) % 7;
      var total = daysInMonth(y, m);
      var prevTotal = m === 1 ? daysInMonth(y - 1, 12) : daysInMonth(y, m - 1);
      var i, d;
      for (i = 0; i < firstDow; i++) {
        grid.appendChild(h('button', { type:'button', class:'dp-day outside', text:String(prevTotal - firstDow + 1 + i), disabled:true, tabindex:'-1' }));
      }
      for (d = 1; d <= total; d++) {
        (function (d) {
          var ymd = y + '-' + pad(m) + '-' + pad(d);
          var cls = 'dp-day' + (ymd === value ? ' selected' : '') + (ymd === S.today ? ' today' : '');
          grid.appendChild(h('button', {
            type:'button', class:cls, text:String(d),
            disabled: !dateInRange(ymd, min, max),
            onclick: function () { closeDatePicker(); committed(ymd); }
          }));
        })(d);
      }
      var trailing = (7 - ((firstDow + total) % 7)) % 7;
      for (i = 1; i <= trailing; i++) {
        grid.appendChild(h('button', { type:'button', class:'dp-day outside', text:String(i), disabled:true, tabindex:'-1' }));
      }
      dpPopup.appendChild(grid);

      if (allowClear) {
        dpPopup.appendChild(h('div', { class:'dp-foot' },
          h('button', { type:'button', class:'dp-clear', text:'মুছুন', onclick: function () { closeDatePicker(); setValue('', true); } })));
      }
    }

    function open() {
      closeDatePicker();
      dpOwner = api;
      var base = value ? value.split('-') : S.today.split('-');
      view = clampView(+base[0], +base[1]);
      dpPopup = h('div', { class:'datefield-popup', role:'dialog', 'aria-label':'ক্যালেন্ডার' });
      /* পপআপের বাটনে ক্লিকে ইনপুটের ফোকাস যেন না সরে (blur হলে পপআপ বন্ধ হয়ে যাবে);
         মাস/বছর <select> বাদ — সেগুলোতে ফোকাস গেলে blur-হ্যান্ডলার নিজেই আটকে রাখে */
      dpPopup.addEventListener('mousedown', function (e) {
        var btn = e.target && e.target.closest ? e.target.closest('button') : null;
        if (btn) e.preventDefault();
      });
      renderPopup();
      wrap.appendChild(dpPopup);
      wrap.classList.add('dp-open');
      requestAnimationFrame(function () {
        if (!dpPopup) return;
        var rect = wrap.getBoundingClientRect();
        dpPopup.classList.toggle('up', window.innerHeight - rect.bottom < (dpPopup.offsetHeight || 340) + 8);
        dpPopup.classList.toggle('align-right', rect.left + (dpPopup.offsetWidth || 288) > window.innerWidth - 8);
      });
      document.addEventListener('mousedown', dpOutside, true);
      document.addEventListener('keydown', dpKeyClose, true);
    }

    var api = {
      el: wrap,
      /* এডিটিং-এর মাঝে সাবমিট হলেও (blur না হলে) টাইপ করা বৈধ তারিখ পড়া হয় */
      get: function () {
        if (document.activeElement === inp) {
          var v = parseDateText(inp.value);
          if (v && dateInRange(v, min, max)) return v;
        }
        return value;
      },
      set: function (v) { setValue(v, false); },
      open: open,
      close: closeDatePicker,
      focusInput: function () { inp.focus(); },
      isOpen: function () { return dpOwner === api; },
      toggle: function () { if (dpOwner === api) closeDatePicker(); else open(); }
    };
    paint();
    return api;
  }

  /* তারিখ বাছাইয়ের পর go() রি-রেন্ডারেও ফিল্ডটি খোলা থাকে — নতুন মান চোখে দেখা যায় */
  var pickBarOpen = false;
  function dateBar(o) {
    var d = o.date;
    var isToday = d === S.today;
    var picker = dateField({
      value: d, max: S.today, allowClear:false, ariaLabel:'তারিখ',
      onChange: function (v) { if (v) o.onChange(v); }
    });
    var pickWrap = h('div', { class:'pick' + (pickBarOpen ? ' open' : '') }, picker.el);
    return h('div', { class:'datebar' },
      h('div', { class:'db-row' },
        h('button', { type:'button', class:'db-step', 'aria-label':'আগের দিন', onclick: function () { o.onChange(addDays(d,-1)); } }, ico('left')),
        h('div', { class:'db-main' },
          h('span', { class:'db-week', text: weekdayOf(d) + (isToday ? ' (আজ)' : '') }),
          h('span', { class:'db-date', text: bnDigits(fmtDate(d)) })),
        h('button', { type:'button', class:'db-step', 'aria-label':'পরের দিন', disabled: d >= S.today, onclick: function () { o.onChange(addDays(d,1)); } }, ico('right'))),
      h('button', { type:'button', class:'db-pick', onclick: function () {
          pickBarOpen = !pickWrap.classList.contains('open');
          pickWrap.classList.toggle('open', pickBarOpen);
          if (pickBarOpen) picker.focusInput(); else picker.close();
        } }, ico('calendar'), 'তারিখ বেছে নিন'),
      pickWrap);
  }
  /* সার্চ-সহ সিলেক্ট (কম্বোবক্স) — লিখে খুঁজে একটি আইটেম বেছে নেওয়া যায়।
     searchSelect({ options:[{value,label}], value, label, placeholder, emptyText,
                    disabled, onChange }) → { el, input, getValue(), setValue(v),
     setOptions([...]), setDisabled(bool) } */
  function searchSelect(opts) {
    opts = opts || {};
    var options = (opts.options || []).slice();
    var currentValue = '';
    var currentLabel = '';
    var disabled = !!opts.disabled;
    var isOpen = false;
    var filtered = [];
    var active = -1;

    var input = document.createElement('input');
    input.type = 'text';
    input.className = 'search-input';
    input.autocomplete = 'off';
    input.placeholder = opts.placeholder || '';
    if (opts.label) input.setAttribute('aria-label', opts.label);
    input.setAttribute('role', 'combobox');
    input.setAttribute('aria-autocomplete', 'list');
    input.setAttribute('aria-expanded', 'false');

    var caret = document.createElement('span');
    caret.className = 'search-caret';
    caret.setAttribute('aria-hidden', 'true');

    var list = document.createElement('div');
    list.className = 'search-list';
    list.setAttribute('role', 'listbox');
    list.hidden = true;

    var control = document.createElement('div');
    control.className = 'search-select-control';
    control.appendChild(input);
    control.appendChild(caret);

    var wrap = document.createElement('div');
    wrap.className = 'search-select';
    wrap.appendChild(control);
    wrap.appendChild(list);

    function norm(s) { return String(s == null ? '' : s).trim().toLowerCase(); }
    function labelOf(v) {
      for (var i = 0; i < options.length; i++) {
        if (String(options[i].value) === String(v)) return options[i].label;
      }
      return '';
    }
    function syncInput() { input.value = currentLabel; }
    function setCurrent(v) {
      currentValue = v == null ? '' : String(v);
      currentLabel = labelOf(currentValue);
      syncInput();
    }
    function close() {
      isOpen = false; list.hidden = true; active = -1;
      input.setAttribute('aria-expanded', 'false');
    }
    function render(q) {
      var nq = norm(q);
      filtered = options.filter(function (o) { return !nq || norm(o.label).indexOf(nq) !== -1; });
      list.textContent = '';
      if (!filtered.length) {
        var empty = document.createElement('div');
        empty.className = 'search-empty';
        empty.textContent = opts.emptyText || 'কোনো ফলাফল নেই';
        list.appendChild(empty);
        return;
      }
      filtered.forEach(function (o, idx) {
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'search-opt' + (String(o.value) === currentValue ? ' on' : '') + (idx === active ? ' active' : '');
        btn.setAttribute('role', 'option');
        btn.textContent = o.label;
        btn.addEventListener('pointerdown', function (e) { e.preventDefault(); choose(o); });
        btn.addEventListener('click', function (e) { e.preventDefault(); choose(o); });
        list.appendChild(btn);
      });
    }
    function openList(q) {
      if (disabled) return;
      isOpen = true; list.hidden = false;
      input.setAttribute('aria-expanded', 'true');
      render(q);
    }
    function choose(o) {
      var changed = String(o.value) !== currentValue;
      setCurrent(o.value);
      close();
      if (changed && opts.onChange) opts.onChange(currentValue);
    }
    /* ক্লিক/ফোকাসে ইনপুট খালি হয়ে সব অপশন নিচে দেখায়; টাইপ করলে সেই লেখা
       দিয়ে ফিল্টার হয়, আর কিছু না বেছলে ব্লারে আগের নির্বাচিত নাম ফিরে আসে */
    input.addEventListener('focus', function () {
      if (disabled) return;
      input.value = '';
      openList('');
    });
    input.addEventListener('click', function () {
      if (disabled || isOpen) return;
      input.value = '';
      openList('');
    });
    input.addEventListener('input', function () {
      if (disabled) return;
      openList(input.value);
    });
    input.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        if (!isOpen) openList(input.value);
        if (filtered.length) { active = Math.min(active + 1, filtered.length - 1); render(input.value); }
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        if (!isOpen) openList(input.value);
        if (filtered.length) { active = Math.max(active - 1, 0); render(input.value); }
      } else if (e.key === 'Enter') {
        if (isOpen) {
          e.preventDefault();
          var pick = filtered[active >= 0 ? active : 0];
          if (pick) choose(pick);
        }
      } else if (e.key === 'Escape') {
        if (isOpen) { e.preventDefault(); e.stopPropagation(); close(); }
      }
    });
    /* বাইরে ক্লিক/ফোকাস সরে গেলে তালিকা বন্ধ; হুবহু নাম লেখা থাকলে সেটিই নির্বাচিত,
       নাহলে আগের নির্বাচিত আইটেমের নামে ফিরে যায় */
    input.addEventListener('blur', function () {
      setTimeout(function () {
        var text = norm(input.value);
        if (isOpen) close();
        if (text) {
          for (var i = 0; i < options.length; i++) {
            if (norm(options[i].label) === text) { choose(options[i]); return; }
          }
        }
        syncInput();
      }, 120);
    });

    if (disabled) input.disabled = true;
    setCurrent(opts.value != null ? opts.value : (options[0] ? options[0].value : ''));

    return {
      el: wrap,
      input: input,
      getValue: function () { return currentValue; },
      setValue: function (v) { setCurrent(v); close(); },
      setOptions: function (list) {
        options = (list || []).slice();
        if (labelOf(currentValue) === '') setCurrent(options[0] ? options[0].value : '');
        else syncInput();
        if (isOpen) render(input.value);
      },
      setDisabled: function (b) {
        disabled = !!b;
        input.disabled = disabled;
        if (disabled) close();
      }
    };
  }

  /* রেফারেল কোডের নিচে রেফারেন্সকারীর নাম দেখায় — lookup_marketing_referrer RPC */
  var referrerNameCache = {};
  function withReferrerName(code) {
    var wrap = h('div', { class:'ref-code-wrap' });
    var val = code == null ? '' : String(code).trim();
    wrap.appendChild(h('b', { text: val || '—' }));
    if (!val) return wrap;
    var nameEl = h('small', { class:'ref-name' });
    wrap.appendChild(nameEl);
    function paint(name) {
      if (!name) { if (nameEl.parentNode) nameEl.remove(); return; }
      nameEl.textContent = name;
    }
    var key = val.toLowerCase();
    if (Object.prototype.hasOwnProperty.call(referrerNameCache, key)) {
      paint(referrerNameCache[key]);
      return wrap;
    }
    nameEl.textContent = '…';
    try {
      sb.rpc('lookup_marketing_referrer', { p_code: val }).then(function (r) {
        var name = (!r.error && r.data && r.data.found) ? (r.data.name || '') : '';
        referrerNameCache[key] = name;
        paint(name);
      }).catch(function () { paint(''); });
    } catch (e) { paint(''); }
    return wrap;
  }

  function batchSelect(value, onChange, withAll) {
    var options = [];
    if (withAll) options.push({ value:'', label:'সব ব্যাচ' });
    S.batches.forEach(function (b) { options.push({ value: b.id, label: b.name }); });
    var initial = value || '';
    var found = options.some(function (o) { return String(o.value) === String(initial); });
    if (!found) initial = withAll ? '' : (options[0] ? options[0].value : '');
    var comp = searchSelect({
      options: options,
      value: initial,
      label: 'ব্যাচ',
      placeholder: 'ব্যাচের নাম লিখে খুঁজুন',
      emptyText: 'এই নামে কোনো ব্যাচ নেই',
      onChange: function (v) { if (onChange) onChange(v); }
    });
    comp.el.searchSelect = comp;
    return comp.el;
  }
  function contactLinks(st) {
    var out = [];
    if (st.phone) out.push(h('a', { class:'mini', href:'tel:' + telDigits(st.phone), title:'কল করুন', 'aria-label': st.name + ' কে কল করুন' }, ico('phone')));
    if (st.whatsapp) out.push(h('a', { class:'mini wa', href:'https://wa.me/' + waDigits(st.whatsapp), target:'_blank', rel:'noopener noreferrer', title:'WhatsApp', 'aria-label': st.name + '-এর WhatsApp খুলুন' }, h('img', { class:'mini-wa-logo', src:'assets/icons/whatsapp.png', alt:'', 'aria-hidden':'true' })));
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
    { id:'batches', label:'ব্যাচ ম্যানেজমেন্ট', icon:'layers', description:'ব্যাচ তৈরি, নাম বদল, মুছে ফেলা ও রেজিস্ট্রেশন চালু/বন্ধ করুন' },
    { id:'registrations', label:'রেজিস্ট্রেশন', icon:'clipboard', description:'ওয়েবসাইটের ফর্মে জমা হওয়া স্টুডেন্ট রেজিস্ট্রেশন দেখুন ও সম্পাদনা করুন' },
    { id:'admissions', label:'ভর্তি', icon:'admission', description:'রেজিস্ট্রেশন থেকে ভর্তি প্রসেস করুন ও Admission ID তৈরি করুন' },
    { id:'hadiya', label:'হাদিয়া', icon:'gift', description:'ওয়েবসাইট থেকে জমা হওয়া মাসিক হাদিয়া যাচাই ও নিয়ন্ত্রণ করুন' },
    { id:'expenses', label:'হিসাব ও খরচ', icon:'wallet', description:'ভর্তি ও মাসিক হাদিয়ার আয়ের বণ্টন, শতাংশ ও অন্যান্য খাতের খরচ দেখুন' },
    { id:'marketing', label:'মার্কেটিং', icon:'handshake', description:'মার্কেটিং আয়, উইথড্র ও রেফারেল লিংক দেখুন' },
    { id:'marketing-members', label:'মার্কেটিং মেম্বার', icon:'user', description:'রেজিস্ট্রার্ড মার্কেটিং মেম্বারদের তালিকা দেখুন ও তথ্য সম্পাদনা করুন' },
    { id:'notifications', label:'নোটিফিকেশন', icon:'bell', hidden:true, description:'সকল নোটিফিকেশন দেখুন' },
    { id:'results', label:'ফলাফল', icon:'trophy', description:'পরীক্ষার রেজাল্ট শিট তৈরি ও মার্ক এন্ট্রি করুন' },
    { id:'notes', label:'আমার নোট', icon:'book', description:'ব্যক্তিগত নোট লিখুন ও সংরক্ষণ করুন' },
    { id:'ustaza', label:'উস্তাজা', icon:'hijab', description:'উস্তাজাদের তথ্য অনুমোদন, সম্পাদনা ও মুছে ফেলুন' },
    { id:'staff', label:'স্টাফ', icon:'user', description:'স্টাফদের তথ্য অনুমোদন, সম্পাদনা ও মুছে ফেলুন' },
    { id:'admin', label:'Admin প্যানেল', icon:'shield', description:'সদস্য, ভূমিকা ও প্রতিষ্ঠানের সেটিংস পরিচালনা করুন' },
    { id:'profile', label:'Profile', icon:'user', description:'নিজের নাম ও পাসওয়ার্ড পরিচালনা করুন' }
  ];
  function visibleTabs() {
    var allowed = isMarketingRole()
      ? ['students', 'registrations', 'marketing', 'notes', 'notifications', 'profile']
      : isAdmin()
      ? ['dashboard', 'overview', 'attendance', 'reports', 'students', 'batches', 'registrations', 'admissions', 'hadiya', 'expenses', 'ustaza', 'staff', 'marketing', 'marketing-members', 'results', 'notes', 'notifications', 'admin', 'profile']
      : ['dashboard', 'overview', 'attendance', 'reports', 'students', 'registrations', 'results', 'marketing', 'notes', 'notifications', 'profile'];
    return TABS.filter(function (tab) { return allowed.indexOf(tab.id) !== -1; });
  }
  function canAccessView(view) {
    if (view === 'add-mark') view = 'results';   /* নম্বর এন্ট্রি পেজ 'ফলাফল' ট্যাবের সাব-পেজ */
    return visibleTabs().some(function (tab) { return tab.id === view; });
  }
  function externalLinksList() {
    var links = [];
    if (!isMarketingRole()) {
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
    students:{ style:'dashboard/students/students.css', script:'dashboard/students/students.js', deps:['js/phone-input.js'] },
    batches:{ style:'dashboard/batches/batches.css', script:'dashboard/batches/batches.js' },
    registrations:{ style:'dashboard/registrations/registrations.css', script:'dashboard/registrations/registrations.js', deps:['js/phone-input.js', 'js/bd-geo.js'] },
    admissions:{ style:'dashboard/admissions/admissions.css', script:'dashboard/admissions/admissions.js', deps:['js/phone-input.js'] },
    hadiya:{ style:'dashboard/hadiya/hadiya.css', script:'dashboard/hadiya/hadiya.js', deps:['js/bd-geo.js'] },
    expenses:{ style:'dashboard/expenses/expenses.css', script:'dashboard/expenses/expenses.js' },
    marketing:{ style:'dashboard/marketing/marketing.css', script:'dashboard/marketing/marketing.js' },
    'marketing-members':{ style:'dashboard/marketing-members/marketing-members.css', script:'dashboard/marketing-members/marketing-members.js', deps:['js/phone-input.js', 'js/bd-geo.js'] },
    notifications:{ style:'dashboard/notifications/notifications.css', script:'dashboard/notifications/notifications.js' },
    results:{ style:'dashboard/results/results.css', script:'dashboard/results/results.js', deps:['js/result-calc.js'] },
    'add-mark':{ style:'dashboard/results/add-mark/add-mark.css', script:'dashboard/results/add-mark/add-mark.js', deps:['js/result-calc.js'] },
    notes:{ style:'dashboard/notes/notes.css', script:'dashboard/notes/notes.js' },
    staff:{ style:'dashboard/staff/staff.css', script:'dashboard/staff/staff.js', deps:['js/phone-input.js', 'js/bd-geo.js'] },
    ustaza:{ style:'dashboard/ustaza/ustaza.css', script:'dashboard/ustaza/ustaza.js', deps:['js/phone-input.js', 'js/bd-geo.js'] },
    admin:{ style:'dashboard/admin/admin.css', script:'dashboard/admin/admin.js', deps:['js/phone-input.js', 'js/bd-geo.js'] },
    profile:{ style:'dashboard/profile/profile.css', script:'dashboard/profile/profile.js', deps:['js/phone-input.js', 'js/bd-geo.js'] }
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
        ? 'অ্যাডমিন হিসেবে প্রতিষ্ঠানের সব অপশন ব্যবহার করুন।'
        : 'ওভারভিউ, হাজিরা, রিপোর্ট, স্টুডেন্টস ও নোটের কাজ শুরু করতে নিচের অপশনটি বেছে নিন।' })));
    var grid = h('div', { class:'dashboard-grid' });
    visibleTabs().forEach(function (tab) {
      if (tab.id === 'dashboard' || tab.id === 'profile' || tab.hidden) return;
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

  /* ============ নোটিফিকেশন (বেল আইকন → নোটিফিকেশন পেজ + unread ব্যাজ) ============ */
  var notifyBtnEl = null;
  var notifyBadgeEl = null;
  function updateNotifyButton() {
    if (!notifyBtnEl) return;
    var N = window.IIMNotify;
    var st = N && typeof N.state === 'function'
      ? N.state()
      : { unread: 0 };
    var count = Number(st.unread) || 0;
    if (notifyBadgeEl) {
      notifyBadgeEl.hidden = count <= 0;
      notifyBadgeEl.textContent = count > 99 ? bnDigits('99') + '+' : bnDigits(String(count));
    }
    var label = count > 0
      ? 'নোটিফিকেশন — ' + bnDigits(String(count)) + 'টি অপঠিত'
      : 'সকল নোটিফিকেশন দেখুন';
    notifyBtnEl.title = label;
    notifyBtnEl.setAttribute('aria-label', label);
  }
  function openNotificationsPage() {
    if (window.IIMNotify && window.IIMNotify.ensurePermission) {
      try { window.IIMNotify.ensurePermission(); } catch (e) {}
    }
    go('notifications');
  }
  function makeNotifyButton() {
    notifyBadgeEl = h('span', { class:'notify-badge', hidden:'' });
    notifyBtnEl = h('button', {
      type:'button', class:'icon-btn light notify-btn',
      title:'সকল নোটিফিকেশন দেখুন', 'aria-label':'সকল নোটিফিকেশন দেখুন',
      onclick: openNotificationsPage
    }, ico('bell'), notifyBadgeEl);
    updateNotifyButton();
    return notifyBtnEl;
  }
  function stopNotifications() {
    if (window.IIMNotify) { try { window.IIMNotify.stop(); } catch (e) {} }
  }
  function setupNotifications() {
    if (!window.IIMNotify || !S.user || !S.madrasa) return;
    window.IIMNotify.init({
      sb: sb,
      userId: S.user.id,
      role: S.madrasa.role,
      urlFor: notificationUrl,
      iconUrl: new URL('assets/images/logo/Logo.png', document.baseURI).href
    });
    if (window.IIMNotify.onStateChange) window.IIMNotify.onStateChange(updateNotifyButton);
    if (window.IIMNotify.onNotification) window.IIMNotify.onNotification(updateNotifyButton);
    updateNotifyButton();
  }

  function updateBrandSubline() {
    var sub = document.querySelector('.brand-sub');
    if (!sub || !S.user || !S.madrasa) return;
    var uname = currentUstazaName();
    sub.textContent = S.madrasa.name + ' · ' + (uname || S.user.email) + ' · ' + roleLabel(S.madrasa.role);
  }

  function renderShell() {
    var app = $('app');
    app.textContent = '';
    var uname = currentUstazaName();
    var subline = S.madrasa.name + ' · ' + (uname || S.user.email) + ' · ' + roleLabel(S.madrasa.role);
    var topActions = [];
    topActions.push(makeNotifyButton());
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
    var drawerScroll = h('div', { class:'drawer-scroll' });
    var drawer = h('aside', { id:'siteDrawer', class:'site-drawer', role:'navigation', 'aria-label':'সাইট মেনু' },
      h('div', { class:'drawer-header' },
        h('strong', { text:'মেনু' }),
        h('button', { type:'button', class:'drawer-close', text:'×', 'aria-label':'মেনু বন্ধ', onclick: closeDrawer })),
      drawerScroll);

    visibleTabs().forEach(function (t) {
      /* Profile সবসময় নিচে ফিক্সড থাকে, তাই স্ক্রল লিস্টে দেখানো হয় না */
      if (t.hidden || t.id === 'profile') return;
      drawerScroll.appendChild(h('a', {
        class:'drawer-item', 'data-tab': t.id, href:viewPath(t.id),
        onclick: function (ev) { ev.preventDefault(); go(t.id); }
      }, ico(t.icon), h('span', { text: t.label })));
    });

    var quickLinks = externalLinksList();
    if (quickLinks.length) {
      drawerScroll.appendChild(h('div', { class:'drawer-section-label', text:'কুইক অ্যাকসেস' }));
      quickLinks.forEach(function (item) {
        drawerScroll.appendChild(h('a', {
          class:'drawer-item', href:item.url, target:'_blank', rel:'noopener noreferrer',
          onclick: function () { closeDrawer(); }
        }, ico(item.icon), h('span', { text:item.title })));
      });
    }

    /* নিচে ফিক্সড — বাকি আইটেমগুলো উপরে স্ক্রল করে। গিয়ার আইকনটি Profile
       লেখার ঠিক পাশে থাকে; ডান পাশের জায়গায় থাকে লগআউট বাটন। */
    var profileGear = ico('gear');
    profileGear.classList.add('profile-gear');
    drawer.appendChild(h('div', { class:'drawer-bottom' },
      h('a', {
        class:'drawer-item drawer-profile', 'data-tab':'profile', href:viewPath('profile'),
        onclick: function (ev) { ev.preventDefault(); go('profile'); }
      }, ico('user'), h('span', { text:'Profile' }), profileGear),
      h('button', {
        type:'button', class:'drawer-item danger drawer-logout drawer-logout-btn',
        onclick: function () { closeDrawer(); logout(); }
      }, ico('logout'), h('span', { text:'লগআউট' }))));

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

  /* ============ নোটিফিকেশন রুট (query string সহ) ============
     নোটিফিকেশনের route-এ যেমন 'attendance?date=2026-12-28&batch=<id>'
     থাকে; ক্লিক করলে query param-সহ সেই ভিউ খোলে আর ভিউটি প্রথম
     রেন্ডারে takeRouteParams('attendance') দিয়ে মানগুলো নিয়ে প্রয়োগ করে। */
  var pendingRouteParams = null;
  function splitRoute(route) {
    var s = String(route == null ? '' : route).trim();
    if (!s) return { view:'', query:'' };
    var qi = s.indexOf('?');
    var view = (qi >= 0 ? s.slice(0, qi) : s).toLowerCase();
    var query = qi >= 0 ? s.slice(qi + 1) : '';
    if (!/^[a-z0-9-]+$/.test(view)) view = '';
    var parts = [];
    try {
      new URLSearchParams(query).forEach(function (v, k) {
        if (/^[a-z0-9_-]+$/i.test(k) && v !== '') {
          parts.push(encodeURIComponent(k) + '=' + encodeURIComponent(v));
        }
      });
    } catch (e) {}
    return { view:view, query:parts.join('&') };
  }
  function routeParamsObject(query) {
    var out = {};
    if (!query) return out;
    try {
      new URLSearchParams(query).forEach(function (v, k) { out[k] = v; });
    } catch (e) {}
    return out;
  }
  function takeRouteParams(view) {
    if (!pendingRouteParams || pendingRouteParams.view !== view) return {};
    var p = pendingRouteParams.params || {};
    pendingRouteParams = null;
    return p;
  }
  function notificationUrl(route) {
    var r = splitRoute(route);
    if (!r.view) return '';
    var path = viewPath(r.view) + (r.query ? '?' + r.query : '');
    try { return new URL(path, location.origin).href; } catch (e) { return path; }
  }
  function openNotificationRoute(route) {
    var r = splitRoute(route);
    if (!r.view) return false;
    if (!VIEW_ASSETS[r.view] && !VIEWS[r.view]) return false;
    if (!canAccessView(r.view)) {
      if (r.view === 'admissions') {
        /* ustaza ও মার্কেটিং রেফারেল মেম্বারের জন্য রেজিস্ট্রেশন পেজ */
        r.view = 'registrations';
        if (!canAccessView(r.view)) return false;
      } else return false;
    }
    go(r.view, false, r.query);
    return true;
  }
  window.IIMOpenRoute = openNotificationRoute;
  window.IIMTakeRouteParams = takeRouteParams;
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
  function go(view, replaceRoute, search) {
    if (view) S.view = view;
    if (!canAccessView(S.view)) S.view = isMarketingRole() ? 'marketing' : visibleTabs()[0].id;
    LS.set('att.view', S.view);
    var qs = '';
    if (typeof search === 'string' && search) {
      var sr = splitRoute('route?' + search.replace(/^\?/, ''));
      qs = sr.query ? '?' + sr.query : '';
    }
    pendingRouteParams = qs ? { view:S.view, params:routeParamsObject(qs.slice(1)) } : null;
    var base = viewPath(S.view);
    var path = base + qs;
    if (location.pathname !== base || (location.search || '') !== qs) {
      if (replaceRoute) history.replaceState(history.state, '', path);
      else history.pushState(null, '', path);
    }
    S.rid++;
    closeSheet();
    closeConfirm();
    closeDatePicker();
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
    var feedback = formFeedback();
    feedback.show(msg || '');
    var urlIn = h('input', { class:'text-input', type:'url', placeholder:'https://xxxxxxxx.supabase.co' });
    var keyIn = h('input', { class:'text-input', type:'text', placeholder:'anon / publishable key' });
    var form = h('form', {},
      h('ol', {},
        h('li', { text:'Supabase → SQL Editor → supabase-schema.sql চালান।' }),
        h('li', { text:'Authentication → Providers → Email চালু করুন।' }),
        h('li', { text:'Project Settings → API → URL ও anon key কপি করুন।' })),
      feedback.el,
      formField('Project URL', urlIn),
      formField('anon key', keyIn),
      h('button', { type:'submit', class:'btn', text:'সংরক্ষণ করে শুরু করুন' }));
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var url = cleanText(urlIn.value).replace(/\/+$/,'');
      var key = cleanText(keyIn.value);
      if (!/^https?:\/\/.+/i.test(url)) { feedback.show('সঠিক URL দিন'); return; }
      if (key.length < 20) { feedback.show('সঠিক key দিন'); return; }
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
  async function renderWorkspaceSetup() {
    var app = $('app');
    app.textContent = '';

    /* একক প্রতিষ্ঠান: সেটআপ না থাকলে একবার নাম ঠিক করে প্রতিষ্ঠান চালু করা হয়;
       তারপর নতুন সদস্যদের স্টাফ রেজিস্ট্রেশন ও অ্যাডমিন অনুমোদনের নির্দেশ দেখানো হয়। */
    var status = { configured: true, name: '' };
    try {
      var st = await sb.rpc('institution_status');
      if (st && !st.error && st.data) status = st.data;
    } catch (e) { /* RPC না থাকলে পুরনো প্রতিষ্ঠান ধরে নেওয়া হয় */ }

    if (!status.configured) {
      var feedback = formFeedback();
      var nameIn = h('input', { class:'text-input', type:'text', maxlength:'60', autocomplete:'off', value:'ইক্বরা ইসলামিক মাদরাসা' });
      var setupBtn = h('button', { type:'submit', class:'btn', text:'প্রতিষ্ঠান সেটআপ করুন' });
      var setupState = buttonState(setupBtn);
      var form = h('form', { autocomplete:'off' },
        feedback.el,
        formField('প্রতিষ্ঠানের নাম', nameIn),
        h('p', { class:'hint', text:'একবারই প্রতিষ্ঠানের নাম ঠিক করুন — এরপর এই প্রতিষ্ঠানেই সব সদস্য যুক্ত হবেন।' }),
        setupBtn);
      form.addEventListener('submit', async function (e) {
        e.preventDefault();
        feedback.clear();
        var name = cleanText(nameIn.value);
        if (!name) { feedback.show('প্রতিষ্ঠানের নাম লিখুন', nameIn); return; }
        setupState.busy('সেটআপ হচ্ছে…');
        try {
          var r = await sb.rpc('setup_institution', { p_name: name });
          if (r.error) throw r.error;
          toast('প্রতিষ্ঠান সেটআপ সম্পন্ন হয়েছে');
          await startApp();
        } catch (err) {
          feedback.show(errText(err));
          setupState.idle();
        }
      });
      app.appendChild(h('div', { class:'auth' },
        h('div', { class:'auth-card' },
          h('div', { class:'auth-head' },
            brandLogo(),
            h('h1', { text:'প্রতিষ্ঠান সেটআপ' }),
            h('p', { text:'একক প্রতিষ্ঠানের প্রাথমিক সেটআপ' })),
          h('div', { class:'auth-body' },
            h('p', { class:'hint', style:'margin:0 0 14px', text:'স্বাগতম, ' + (userDisplayName() || S.user.email) + '! প্রথম ব্যবহারকারী হিসেবে আপনি প্রতিষ্ঠানের Admin হবেন।' }),
            form,
            h('a', { class:'text-link muted', href:'#', text:'লগআউট',
              onclick: function (ev) { ev.preventDefault(); logout(); } })))));
      return;
    }

    var regLink;
    try { regLink = new URL('staff-register/', document.baseURI).href; } catch (e) { regLink = '../staff-register/'; }
    var uzLink;
    try { uzLink = new URL('ustaza-register/', document.baseURI).href; } catch (e) { uzLink = '../ustaza-register/'; }
    app.appendChild(h('div', { class:'auth' },
      h('div', { class:'auth-card' },
        h('div', { class:'auth-head' },
          brandLogo(),
          h('h1', { text:'স্টাফ অ্যাক্সেসের অপেক্ষায়' }),
          h('p', { text: status.name || 'ইক্বরা ইসলামিক মাদরাসা' })),
        h('div', { class:'auth-body' },
          h('p', { class:'hint', style:'margin:0 0 14px', text:'স্বাগতম, ' + (userDisplayName() || S.user.email) + '! আপনি এখনো এই প্রতিষ্ঠানের স্টাফ হিসেবে অনুমোদিত নন। নতুন স্টাফ রেজিস্ট্রেশন জমা দিলে অ্যাডমিন যাচাই করে অনুমোদন করবেন।' }),
          h('a', { class:'btn block', href:uzLink, text:'উস্তাজা রেজিস্ট্রেশন ফর্ম' }),
          h('a', { class:'btn block', href:regLink, text:'স্টাফ রেজিস্ট্রেশন ফর্ম', style:'margin-top:8px' }),
          h('button', { type:'button', class:'btn ghost block', style:'margin-top:8px', text:'আবার চেক করুন',
            onclick: function () { startApp(); } }),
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
    stopNotifications();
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
      if (!S.memberships.length) {
        var pendingProfile = await loadPendingApprovalProfile();
        await closeIntro();
        if (pendingProfile) { renderApprovalWait(pendingProfile); fadeOutIntro(); return; }
        await renderWorkspaceSetup(); fadeOutIntro(); return;
      }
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
      setupNotifications();
      go(viewFromPath() || 'dashboard', true, location.search);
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
    clearPrivateCaches();   /* পুরনো ভার্সনের localStorage স্টুডেন্ট কপি পরিষ্কার */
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
        stopNotifications();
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
    go(view, true, location.search);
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