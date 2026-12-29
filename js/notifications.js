/* =========================================================
   ইক্বরা ইসলামিক মাদরাসা — রিইউজেবল নোটিফিকেশন সিস্টেম
   ---------------------------------------------------------
   নোটিফিকেশন ডাটাবেসে (notifications টেবিলে) সংরক্ষিত হয়, ব্রাউজার
   Supabase Realtime-এর মাধ্যমে সরাসরি নতুন নোটিফিকেশন শুনে ব্যবহারকারীর
   ডিভাইসে দেখায় (Web Notifications; সম্ভব হলে Service Worker-এর
   showNotification, না হলে new Notification fallback)। Unread সংখ্যা
   RPC থেকে আসে, পঠিত অবস্থা notification_reads টেবিলে থাকে।

   ব্যবহার:
     IIMNotify.init({ sb, userId, role, urlFor, iconUrl });
     IIMNotify.list(limit) / markRead(ids) / markAllRead() / refreshUnread()
     IIMNotify.state() → { supported, permission, unread }
     IIMNotify.onStateChange(cb)
   ========================================================= */
(function (global) {
  'use strict';
  if (global.IIMNotify) return;

  var state = {
    supported: false,
    permission: 'unsupported',
    unread: 0,
    ctx: null,
    channel: null,
    listeners: [],
    rowListeners: [],
    seen: {},
    seenIds: {}
  };

  function detectSupport() {
    state.supported = typeof global.Notification !== 'undefined';
    try {
      state.permission = state.supported ? (Notification.permission || 'default') : 'unsupported';
    } catch (e) {
      state.supported = false;
      state.permission = 'unsupported';
    }
  }
  detectSupport();

  function snapshot() {
    return { supported: state.supported, permission: state.permission, unread: state.unread || 0 };
  }

  function emit() {
    state.listeners.slice().forEach(function (cb) {
      try { cb(snapshot()); } catch (e) {}
    });
  }

  function onStateChange(cb) {
    if (typeof cb === 'function') state.listeners.push(cb);
  }

  function onNotification(cb) {
    if (typeof cb === 'function') state.rowListeners.push(cb);
  }

  /* ---------- Service Worker (মোবাইল ব্রাউজারসহ নির্ভরযোগ্য ডেলিভারি) ---------- */
  var swPromise = null;
  function ensureSw() {
    if (swPromise) return swPromise;
    if (!('serviceWorker' in navigator) || !global.isSecureContext) {
      swPromise = Promise.resolve(null);
      return swPromise;
    }
    var swUrl;
    try { swUrl = new URL('notifications-sw.js', document.baseURI).href; } catch (e) {
      swPromise = Promise.resolve(null);
      return swPromise;
    }
    swPromise = navigator.serviceWorker.register(swUrl).then(function () {
      return navigator.serviceWorker.ready;
    }).catch(function () { return null; });
    return swPromise;
  }

  /* ---------- ডিভাইসে নোটিফিকেশন দেখানো ---------- */
  function notify(options) {
    options = options || {};
    detectSupport();
    if (!state.supported || state.permission !== 'granted') return false;
    var title = options.title || 'ইক্বরা ইসলামিক মাদরাসা';
    var body = options.body || '';
    var tag = options.tag || '';
    var url = options.url || '';
    var now = Date.now();
    if (tag) {
      if (state.seen[tag] && now - state.seen[tag] < 8000) return false;
      state.seen[tag] = now;
      if (Object.keys(state.seen).length > 200) state.seen = {};
    }
    var icon = (state.ctx && state.ctx.iconUrl) || undefined;
    var notifOptions = {
      body: body,
      tag: tag || undefined,
      icon: icon,
      badge: icon,
      data: { url: url }
    };
    ensureSw().then(function (reg) {
      if (reg && typeof reg.showNotification === 'function') {
        try { return reg.showNotification(title, notifOptions); } catch (e) {}
      }
      try {
        var n = new Notification(title, notifOptions);
        n.onclick = function () {
          try { global.focus(); } catch (e) {}
          if (url) global.location.href = url;
          try { n.close(); } catch (e) {}
        };
      } catch (e) {}
    }).catch(function () {});
    return true;
  }

  /* ---------- অনুমতি (টগল নেই — একবার অনুমতি নিলেই চালু) ---------- */
  function askedKey() { return 'iim.notify.asked'; }
  function hasAsked() {
    try { return global.localStorage.getItem(askedKey()) === '1'; } catch (e) { return true; }
  }
  function markAsked() {
    try { global.localStorage.setItem(askedKey(), '1'); } catch (e) {}
  }

  function requestPermission() {
    detectSupport();
    if (!state.supported) return Promise.resolve({ ok: false, reason: 'unsupported' });
    if (state.permission === 'granted') return Promise.resolve({ ok: true });
    if (state.permission === 'denied') return Promise.resolve({ ok: false, reason: 'denied' });
    markAsked();
    return new Promise(function (resolve) {
      var done = false;
      function finish(p) {
        if (done) return;
        done = true;
        detectSupport();
        emit();
        resolve(p === 'granted' ? { ok: true } : { ok: false, reason: p || 'denied' });
      }
      try {
        var r = Notification.requestPermission(finish);
        if (r && typeof r.then === 'function') r.then(finish).catch(function () { finish('denied'); });
      } catch (e) { finish('denied'); }
    });
  }

  /* প্রথমবার স্বয়ংক্রিয় অনুমতি-অনুরোধ (একবারই; বারবার বিরক্ত করে না) */
  function ensurePermission() {
    detectSupport();
    if (!state.supported || state.permission !== 'default') return Promise.resolve({ ok: state.permission === 'granted' });
    if (hasAsked()) return Promise.resolve({ ok: false, reason: 'default' });
    return requestPermission();
  }

  /* ---------- ডাটাবেস (RPC) ---------- */
  function rpc(name, params) {
    if (!state.ctx || !state.ctx.sb) return Promise.reject(new Error('নোটিফিকেশন সিস্টেম চালু নেই'));
    return state.ctx.sb.rpc(name, params).then(function (res) {
      if (res && res.error) throw res.error;
      return res ? res.data : null;
    });
  }

  function list(limit) {
    return rpc('my_notifications', {
      p_limit: limit || 100
    }).then(function (rows) { return Array.isArray(rows) ? rows : []; });
  }

  function refreshUnread() {
    if (!state.ctx) return Promise.resolve(0);
    return rpc('my_unread_notification_count', {})
      .then(function (n) {
        state.unread = Number(n) || 0;
        emit();
        return state.unread;
      })
      .catch(function () { return state.unread || 0; });
  }

  function markRead(ids) {
    if (!ids || !ids.length) return Promise.resolve(0);
    return rpc('mark_notifications_read', { p_ids: ids }).then(function (n) {
      return refreshUnread().then(function () { return n; });
    });
  }

  function markAllRead() {
    if (!state.ctx) return Promise.resolve(0);
    return rpc('mark_all_notifications_read', {})
      .then(function (n) {
        state.unread = 0;
        emit();
        return n;
      })
      .catch(function () { return 0; });
  }

  /* ---------- নতুন নোটিফিকেশন (Realtime) ---------- */
  function allowedForRole(row) {
    if (!row) return false;
    /* নির্দিষ্ট ব্যবহারকারীকে পাঠানো নোটিফিকেশন (user_ids) */
    var uid = state.ctx && state.ctx.userId;
    var targets = row.user_ids;
    if (typeof targets === 'string') {
      try { targets = JSON.parse(targets); } catch (e) { targets = targets.replace(/[{}]/g, '').split(','); }
    }
    if (Array.isArray(targets) && uid && targets.indexOf(uid) !== -1) return true;
    var aud = row.audience;
    if (!aud) return false;
    if (typeof aud === 'string') {
      try { aud = JSON.parse(aud); } catch (e) { aud = aud.split(','); }
    }
    if (!Array.isArray(aud)) return false;
    return aud.indexOf(state.ctx.role) !== -1;
  }

  function handleNew(row) {
    if (!state.ctx || !row) return;
    if (!allowedForRole(row)) return;
    if (row.id) {
      if (state.seenIds[row.id]) return;
      state.seenIds[row.id] = true;
      if (Object.keys(state.seenIds).length > 300) state.seenIds = {};
    }

    state.unread = (Number(state.unread) || 0) + 1;
    emit();
    state.rowListeners.slice().forEach(function (cb) {
      try { cb(row); } catch (e) {}
    });

    var url = '';
    try {
      url = row.route && state.ctx.urlFor ? state.ctx.urlFor(row.route) : '';
    } catch (e) {}
    notify({
      title: row.title || 'নতুন নোটিফিকেশন',
      body: row.body || '',
      tag: 'notif-' + row.id,
      url: url
    });
  }

  function stop() {
    if (state.channel && state.ctx && state.ctx.sb) {
      try { state.ctx.sb.removeChannel(state.channel); } catch (e) {}
    }
    state.channel = null;
    state.ctx = null;
    state.unread = 0;
  }

  function init(ctx) {
    stop();
    if (!ctx || !ctx.sb || !ctx.userId) return;
    detectSupport();
    state.ctx = {
      sb: ctx.sb,
      userId: ctx.userId || '',
      role: ctx.role || '',
      urlFor: typeof ctx.urlFor === 'function' ? ctx.urlFor : function (v) { return v; },
      iconUrl: ctx.iconUrl || ''
    };

    ensurePermission();
    if (state.permission === 'granted') ensureSw();

    refreshUnread();

    var ch = state.ctx.sb.channel('iim-notify-' + state.ctx.userId);
    ch.on('postgres_changes', {
      event: 'INSERT',
      schema: 'public',
      table: 'notifications'
    }, function (payload) {
      handleNew(payload && payload.new);
    });
    try { ch.subscribe(); } catch (e) {}
    state.channel = ch;
    emit();
  }

  global.IIMNotify = {
    init: init,
    stop: stop,
    notify: notify,
    list: list,
    markRead: markRead,
    markAllRead: markAllRead,
    refreshUnread: refreshUnread,
    requestPermission: requestPermission,
    ensurePermission: ensurePermission,
    onStateChange: onStateChange,
    onNotification: onNotification,
    isSupported: function () { detectSupport(); return state.supported; },
    permission: function () { detectSupport(); return state.permission; },
    isEnabled: function () { detectSupport(); return state.supported && state.permission === 'granted'; },
    state: snapshot
  };

  /* অন্য ট্যাবে অনুমতি বদলালে অবস্থা হালনাগাদ */
  if (global.addEventListener) {
    global.addEventListener('focus', function () {
      if (!state.ctx) return;
      var before = state.permission;
      detectSupport();
      if (before !== state.permission) emit();
    });
  }
})(window);
