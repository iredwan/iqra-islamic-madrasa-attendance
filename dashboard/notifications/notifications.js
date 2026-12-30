window.AttendanceFeatureViews = window.AttendanceFeatureViews || {};
  /* ============================================================
     VIEW — নোটিফিকেশন (সকল নোটিফিকেশন দেখার পেজ)
     notifications টেবিল থেকে my_notifications RPC দিয়ে তালিকা আনে;
     অপঠিত রো হাইলাইট করে, পেজ খুললেই সব পঠিত হিসেবে চিহ্নিত হয়
     (বেল আইকনের unread সংখ্যা শূন্য হয়ে যায়)।
     ============================================================ */
  function viewNotifications(main, token) {
    main.appendChild(band('নোটিফিকেশন',
      h('p', { style:'margin:0;color:var(--band-soft)', text:'রেজিস্ট্রেশন, ভর্তি, হাদিয়া, হাজিরা, উত্তোলন ও ফলাফলের সকল আপডেট।' })));

    var content = h('div', { class:'content' });
    main.appendChild(content);

    var countEl = h('span', { class:'count', text:'…' });
    var listBox = h('div');
    content.appendChild(countHeading('সকল নোটিফিকেশন', countEl));
    content.appendChild(listBox);
    listBox.appendChild(loader('নোটিফিকেশন লোড হচ্ছে…'));

    /* নোটিফিকেশনের তারিখ সবসময় dd/mm/yyyy ফরম্যাটে (বাংলা সংখ্যায়) */
    function notifDateBn(iso) {
      if (!iso) return '';
      var d = new Date(iso);
      if (isNaN(d.getTime())) return '';
      return bnDigits(fmtDate(String(iso).slice(0, 10)));
    }

    /* বডির ভিতরে পুরোনো নোটিফিকেশনে YYYY-MM-DD তারিখ থাকতে পারে — সেটাও
       dd/mm/yyyy করে দেখানো হয় (নতুন নোটিফিকেশনে SQL থেকেই dd/mm/yyyy আসে) */
    function notifBodyText(body) {
      return String(body == null ? '' : body)
        .replace(/\b(\d{4})-(\d{2})-(\d{2})\b/g, function (m, y, mo, d) {
          return d + '/' + mo + '/' + y;
        });
    }

    function eventIcon(ev) {
      if (ev === 'registration.created') return 'clipboard';
      if (ev === 'admission.created') return 'admission';
      if (ev === 'hadiya.created') return 'gift';
      if (ev === 'result.published') return 'trophy';
      if (ev === 'attendance.submitted') return 'tick';
      if (ev === 'note.created') return 'book';
      if (ev === 'ustaza.registered') return 'hijab';
      if (ev === 'staff.registered') return 'user';
      if (ev === 'marketing.registered') return 'handshake';
      if (ev === 'withdrawal.requested' || ev === 'withdrawal.approved') return 'wallet';
      return 'bell';
    }

    function render(rows) {
      countEl.textContent = bnDigits(String(rows.length));
      listBox.textContent = '';
      if (!rows.length) {
        listBox.appendChild(emptyState('এখনো কোনো নোটিফিকেশন নেই।'));
        return;
      }
      var list = h('div', { class:'notif-list' });
      rows.forEach(function (n) {
        var unread = !n.is_read;
        var row = h('button', {
          type:'button',
          class:'notif-row' + (unread ? ' unread' : ''),
          onclick: function () { openRow(n); }
        },
          h('span', { class:'notif-icon' }, ico(eventIcon(n.event))),
          h('span', { class:'notif-copy' },
            h('span', { class:'notif-title', text: n.title || 'নোটিফিকেশন' }),
            n.body ? h('span', { class:'notif-body', text: notifBodyText(n.body) }) : null,
            h('span', { class:'notif-time', text: notifDateBn(n.created_at) })),
          unread ? h('span', { class:'notif-dot', 'aria-label':'অপঠিত' }) : null);
        list.appendChild(row);
      });
      listBox.appendChild(list);
    }

    function openRow(n) {
      if (window.IIMNotify && !n.is_read) {
        try { window.IIMNotify.markRead([n.id]); } catch (e) {}
      }
      if (!n.route) return;
      /* route-এ query string থাকতে পারে (যেমন attendance?date=...&batch=...) */
      if (typeof window.IIMOpenRoute === 'function') {
        window.IIMOpenRoute(n.route);
        return;
      }
      var view = String(n.route).split('?')[0];
      if (view && canAccessView(view)) go(view);
    }

    (async function () {
      try {
        if (!window.IIMNotify) throw new Error('নোটিফিকেশন সিস্টেম লোড হয়নি');
        var rows = await window.IIMNotify.list(100);
        if (token !== S.rid) return;
        render(rows);
        /* পেজ খুললেই অপঠিতগুলো পঠিত হিসেবে চিহ্নিত — বেলের সংখ্যা মুছে যায় */
        if (rows.some(function (r) { return !r.is_read; })) {
          try { await window.IIMNotify.markAllRead(); } catch (e) {}
        }
      } catch (e) {
        if (token !== S.rid) return;
        listBox.textContent = '';
        listBox.appendChild(errorBox(e, function () { go(); }));
      }
    })();
  }

window.AttendanceFeatureViews.notifications = viewNotifications;
