window.AttendanceFeatureViews = window.AttendanceFeatureViews || {};
  /* ============================================================
     VIEW — মার্কেটিং (শুধু লগইন করা ব্যবহারকারীর নিজের তথ্য)
     • সব ভূমিকা (admin সহ): শুধু নিজের রেফারেল, কমিশন আয়, পেন্ডিং
       পরিমাণ, ব্যালেন্স ও উত্তোলনের অনুরোধ দেখানো হয়।
     • মোট আয় = payment_status = 'received' ভর্তির কমিশন (marketing_ledger)।
     • পেন্ডিং পরিমাণ = ভর্তি হয়েছে কিন্তু পেমেন্ট এখনো received নয়
       (marketing_pending_ledger)।
     • বিস্তারিত তালিকা (রেজিস্ট্রেশন, ভর্তি, আয়, উত্তোলন, টিম) আলাদা ট্যাবে।
     ============================================================ */
  function viewMarketing(main, token) {
    if (!S.user || !S.madrasa) { go('dashboard'); return; }

    var T = S.mkt || (S.mkt = { batch: '' });
    /* নোটিফিকেশন থেকে এলে ট্যাব (যেমন উত্তোলন) খোলা */
    var rp = takeRouteParams('marketing');
    /* ডিফল্ট: ভর্তি চলমান ব্যাচ (সবচেয়ে নতুনটি); কোনোটি না থাকলে ব্যবহারকারীর
       সর্বশেষ দেখা ব্যাচ */
    var openBatch = null;
    for (var bi = S.batches.length - 1; bi >= 0; bi--) {
      if (S.batches[bi].admission_open) { openBatch = S.batches[bi]; break; }
    }
    if (!T.batchInit) {
      T.batchInit = true;
      var savedBatch = LS.get('mkt.lastBatch');
      if (openBatch) T.batch = openBatch.id;
      else if (savedBatch && S.batches.some(function (b) { return b.id === savedBatch; })) T.batch = savedBatch;
    }
    if (T.batch && !S.batches.some(function (b) { return b.id === T.batch; })) T.batch = '';

    main.appendChild(band('মার্কেটিং',
      h('p', { style:'margin:0;color:var(--band-soft)', text:'আপনার রেফারেল লিংক, ব্যাচভিত্তিক কমিশন আয়, পেন্ডিং পরিমাণ ও উত্তোলনের হিসাব।' })));

    function batchPicker() {
      if (!S.batches.length) {
        return h('div', { class:'mkt-batch-pick' },
          h('div', { class:'muted-box', style:'flex:1', text:'কোনো ব্যাচ নেই' }));
      }
      return h('div', { class:'mkt-batch-pick' },
        h('label', { class:'field-label', style:'margin:0', text:'ব্যাচ' }),
        batchSelect(T.batch, function (v) {
          T.batch = v || '';
          LS.set('mkt.lastBatch', T.batch);
          paint();
        }, true));
    }

    var content = h('div', { class:'content' });
    main.appendChild(content);
    var box = h('div');
    content.appendChild(box);

    var activeTab = (rp.tab === 'withdrawals' || rp.tab === 'earnings' || rp.tab === 'team') ? rp.tab : 'earnings';
    var currentData = null;

    function paint() {
      box.textContent = '';
      if (currentData) renderSelf(currentData);
    }

    function tk(n) {
      var v = Math.round((Number(n) || 0) * 100) / 100;
      var s = v % 1 === 0 ? String(v) : v.toFixed(2);
      return '৳ ' + bnDigits(s);
    }
    function pctText(n) { return bnDigits(String(Number(n) || 0)) + '%'; }
    function marketingUrl(code) {
      // ফরম্যাট: <root>/?ref=<code>#registration — সরাসরি রেজিস্ট্রেশন ট্যাবে খোলে
      try { return new URL('?ref=' + encodeURIComponent(code) + '#registration', document.baseURI).href; }
      catch (e) { return '?ref=' + encodeURIComponent(code) + '#registration'; }
    }
    function whenText(iso) { return iso ? bnDigits(fmtTime(iso)) : '—'; }

    function statCard(label, value, tone) {
      return h('div', { class:'mkt-stat' + (tone ? ' ' + tone : '') },
        h('b', { text: value }), h('span', { text: label }));
    }

    function linkBox(code) {
      var link = marketingUrl(code);
      return h('div', { class:'mkt-link-row' },
        h('input', { class:'text-input mkt-link-input', type:'text', readonly:'', value: link, 'aria-label':'রেফারেল লিংক' }),
        h('button', { type:'button', class:'btn small', title:'রেফারেল লিংক কপি করুন', onclick: function () { copyText(link); } }, ico('copy'), 'কপি'),
        h('a', { class:'btn small ghost', href: link, target:'_blank', rel:'noopener noreferrer', text:'খুলুন' }));
    }

    function contactLine(rf) {
      var el = h('small', { class:'mkt-muted' });
      if (rf.phone) el.appendChild(h('span', {}, 'ফোন: ', contactTelLink(rf.phone)));
      if (rf.whatsapp) el.appendChild(h('span', {}, (rf.phone ? ' · ' : ''), 'WhatsApp: ', contactWhatsAppLink(rf.whatsapp)));
      return (rf.phone || rf.whatsapp) ? el : null;
    }

    async function loadSelf(silent) {
      if (!silent) {
        box.textContent = '';
        box.appendChild(loader('তথ্য লোড হচ্ছে…'));
      }
      try {
        var er = await sb.rpc('ensure_my_marketing_profile', {});
        if (er.error) throw er.error;
        var r = await withRetry(function () { return sb.rpc('my_marketing_dashboard', {}); });
        if (r.error) throw r.error;
        if (token !== S.rid) return;
        var d = r.data || {};
        currentData = d;
        box.textContent = '';
        if (!d.has_profile) {
          box.appendChild(emptyState('আপনার মার্কেটিং প্রোফাইল এখনো তৈরি হয়নি — admin-এর সাথে যোগাযোগ করুন।'));
          return;
        }
        renderSelf(d);
      } catch (e) {
        if (token !== S.rid) return;
        box.textContent = '';
        box.appendChild(errorBox(e, function () { loadSelf(); }));
      }
    }

    function renderSelf(d) {
      var p = d.profile || {};
      var totals = d.totals || {};
      var earningsAll = Array.isArray(d.earnings) ? d.earnings : [];
      var pendingAll = Array.isArray(d.pending_earnings) ? d.pending_earnings : [];
      var withdrawals = Array.isArray(d.withdrawals) ? d.withdrawals : [];
      var requests = Array.isArray(d.withdrawal_requests) ? d.withdrawal_requests : [];
      var members = Array.isArray(d.members) ? d.members : [];
      var isLeader = p.role_kind === 'leader';
      /* উস্তাজা ও Admin — দুই জনেরই মোট আয় ও উত্তোলন প্রোফাইল থেকে হয় */
      var isUstaza = !!(S.madrasa && (S.madrasa.role === 'ustaza' || S.madrasa.role === 'admin'));
      var selBatch = T.batch ? batchById(T.batch) : null;
      function inBatch(row) {
        if (!T.batch) return true;
        if (row && row.batch_id) return row.batch_id === T.batch;
        return !!(selBatch && row && row.batch_name === selBatch.name);
      }
      function sumCommission(rows) {
        return rows.reduce(function (s, r) { return s + (Number(r.commission) || 0); }, 0);
      }
      var earnings = earningsAll.filter(inBatch);
      var pendingEarnings = pendingAll.filter(inBatch);
      var batchEarned = sumCommission(earnings);
      var batchPending = sumCommission(pendingEarnings);
      var balance = Number(totals.balance) || 0;
      var pendingReq = Number(totals.pending_withdrawals) || 0;
      var available = totals.available != null ? Number(totals.available) : (balance - pendingReq);
      if (available < 0) available = 0;

      box.appendChild(h('section', { class:'mkt-card mkt-profile' },
        h('div', { class:'mkt-profile-head' },
          h('div', {},
            h('span', { class:'mkt-role-badge ' + (isLeader ? 'leader' : 'member'), text: isLeader ? 'মার্কেটিং লিডার' : 'মার্কেটিং মেম্বার' }),
            h('h2', { class:'mkt-title', text:'আপনার মার্কেটিং তথ্য' })),
          h('div', { class:'mkt-percent', text:'কমিশন: ' + pctText(p.commission_percent) })),
        (!isLeader && p.leader_name)
          ? h('p', { class:'mkt-muted', style:'margin:6px 0 0', text:'লিডার: ' + p.leader_name })
          : null,
        h('div', { class:'mkt-link-box' },
          h('span', { class:'mkt-link-label', text:'রেফারেল লিংক' }),
          linkBox(p.referral_code)),
        h('p', { class:'mkt-hint', text:'এই লিংক দিয়ে কেউ রেজিস্ট্রেশন করলে তার referral_id হিসেবে "' + (p.referral_code || '') + '" সেভ হয়। ভর্তির হাদিয়া Received হলে আপনার কমিশন মোট আয়ের সাথে যোগ হয়; পেমেন্ট অপেক্ষমাণ থাকলে তা পেন্ডিং পরিমাণে থাকে।' })));

      box.appendChild(batchPicker());
      var batchNote = selBatch ? ('ব্যাচ: ' + selBatch.name) : 'সব ব্যাচ';
      box.appendChild(h('p', { class:'mkt-hint mkt-batch-note', style:'margin:0 0 8px', text:'নির্বাচিত ব্যাচের আয়ের সামারি — ' + batchNote }));
      var statsRow = h('div', { class:'mkt-stats' },
        statCard(isUstaza ? 'মার্কেটিং আয়' : 'মোট আয়', tk(batchEarned), 'good'),
        statCard('পেন্ডিং পরিমাণ', tk(batchPending), 'warn'),
        statCard('উত্তোলন', tk(totals.withdrawn), ''),
        isUstaza ? null : statCard('বর্তমান ব্যালেন্স', tk(balance), 'accent'));
      box.appendChild(statsRow);

      if (isUstaza) {
        /* উস্তাজার হাদিয়া ও মার্কেটিংয়ের মোট আয় এক ব্যালেন্সে প্রোফাইলে দেখা যায় */
        box.appendChild(h('section', { class:'mkt-card mkt-withdraw-card' },
          h('div', { class:'mkt-withdraw-info' },
            h('b', { text:'হাদিয়া ও মার্কেটিং মিলিয়ে মোট আয়, ব্যালেন্স ও উত্তোলন' }),
            h('small', { class:'mkt-muted', text:'আপনার মার্কেটিং কমিশনও মোট আয় ও ব্যালেন্সে যোগ হয়। মোট ব্যালেন্স দেখতে ও টাকা তোলার অনুরোধ করতে প্রোফাইল পেজে যান।' })),
          h('button', {
            type:'button', class:'btn',
            onclick: function () { go('profile', true); }
          }, ico('user'), 'প্রোফাইল দেখুন')));
      } else {
        var requestBtn = h('button', {
          type:'button', class:'btn',
          onclick: function () { openWithdrawRequest(d); }
        }, ico('plus'), 'উত্তোলনের অনুরোধ');
        box.appendChild(h('section', { class:'mkt-card mkt-withdraw-card' },
          h('div', { class:'mkt-withdraw-info' },
            h('b', { text:'উত্তোলনযোগ্য ব্যালেন্স: ' + tk(available) }),
            h('small', { class:'mkt-muted', text:'বর্তমান ব্যালেন্স ' + tk(balance)
              + (pendingReq > 0 ? (' · অপেক্ষমাণ অনুরোধ ' + tk(pendingReq)) : '')
              + ' — এর বেশি পরিমাণ অনুরোধ করা যাবে না।' })),
          requestBtn));
      }

      /* ---------------- ট্যাব: আয় / উত্তোলন / টিম ---------------- */
      var tabs = [
        { id:'earnings', label:'আয়', count: earnings.length + pendingEarnings.length, render: renderEarnings },
        { id:'withdrawals', label:'উত্তোলন', count: requests.length + withdrawals.length, render: renderWithdrawals }
      ];
      if (isLeader) tabs.push({ id:'team', label:'টিম', count: members.length, render: renderTeam });
      if (!tabs.some(function (t) { return t.id === activeTab; })) activeTab = tabs[0].id;

      var tabBar = h('div', { class:'mkt-tabs', role:'tablist' });
      var tabPanel = h('div', { class:'mkt-tab-panel' });

      function paintTabs() {
        tabBar.textContent = '';
        tabs.forEach(function (t) {
          var selected = t.id === activeTab;
          tabBar.appendChild(h('button', {
            type:'button', role:'tab', class:'mkt-tab' + (selected ? ' on' : ''),
            'aria-selected': selected ? 'true' : 'false',
            onclick: function () { activeTab = t.id; paintTabs(); }
          }, h('span', { text:t.label }), h('span', { class:'mkt-tab-count', text: bnDigits(String(t.count)) })));
        });
        tabPanel.textContent = '';
        var current = tabs.filter(function (t) { return t.id === activeTab; })[0] || tabs[0];
        tabPanel.appendChild(current.render());
      }

      function earningRow(e, pending) {
        var info = h('div', { class:'mkt-row-main' },
          h('b', { text: e.student_name || 'স্টুডেন্ট' }),
          h('small', { class:'mkt-muted', text:'Reg: ' + (e.reg_id || '—') + ' · Admission: ' + (e.admission_id || '—')
            + (e.batch_name ? (' · ' + e.batch_name) : '') }),
          h('small', { class:'mkt-muted', text:(e.kind === 'team' ? ('টিম — ' + (e.member_name || 'মেম্বার')) : 'নিজের রেফারেল')
            + ' · হাদিয়া ' + bnDigits(String(Number(e.admission_amount) || 0)) + ' × ' + pctText(e.percent)
            + ' · ' + whenText(e.earned_at) }));
        return h('div', { class:'mkt-row' }, info,
          pending
            ? h('span', { class:'mkt-amount warn', text: tk(e.commission) })
            : h('span', { class:'mkt-amount good', text:'+ ' + tk(e.commission) }));
      }

      function renderEarnings() {
        if (!earnings.length && !pendingEarnings.length) {
          return emptyState(selBatch ? 'এই ব্যাচে এখনো কোনো কমিশন আয় হয়নি।' : 'এখনো কোনো কমিশন আয় হয়নি।');
        }
        var wrap = h('div');
        if (earnings.length) {
          wrap.appendChild(h('h3', { class:'mkt-subtitle', text:'প্রাপ্ত আয় (মোট আয়)' + (selBatch ? ' — ' + selBatch.name : '') }));
          var el = h('div', { class:'mkt-list' });
          earnings.forEach(function (e) { el.appendChild(earningRow(e, false)); });
          wrap.appendChild(el);
        }
        if (pendingEarnings.length) {
          wrap.appendChild(h('h3', { class:'mkt-subtitle', text:'পেন্ডিং কমিশন (পেমেন্ট অপেক্ষমাণ)' }));
          var pl = h('div', { class:'mkt-list' });
          pendingEarnings.forEach(function (e) { pl.appendChild(earningRow(e, true)); });
          wrap.appendChild(pl);
        }
        return wrap;
      }

      function renderWithdrawals() {
        var wrap = h('div');
        var statusMap = {
          pending: { text:'অপেক্ষমাণ', cls:'pending' },
          processing: { text:'গৃহীত — টাকা পাঠানো বাকি', cls:'pending' },
          approved: { text:'সম্পন্ন', cls:'leader' },
          rejected: { text:'প্রত্যাখ্যাত', cls:'muted' },
          cancelled: { text:'বাতিল — ব্যালেন্স ফেরত', cls:'muted' }
        };
        wrap.appendChild(h('h3', { class:'mkt-subtitle', text:'উত্তোলনের অনুরোধ' }));
        if (!requests.length) {
          wrap.appendChild(emptyState('এখনো কোনো উত্তোলনের অনুরোধ জমা দেওয়া হয়নি।'));
        } else {
          var rl = h('div', { class:'mkt-list' });
          requests.forEach(function (q) {
            var st = statusMap[q.status] || { text:q.status || '—', cls:'muted' };
            rl.appendChild(h('div', { class:'mkt-row' },
              h('div', { class:'mkt-row-main' },
                h('b', { text: tk(q.amount) }),
                h('small', { class:'mkt-muted', text: whenText(q.created_at)
                  + (q.note ? (' · ' + q.note) : '')
                  + (q.admin_note ? (' · admin: ' + q.admin_note) : '') }),
                (q.sender_number || q.transaction_id)
                  ? h('small', { class:'mkt-muted', text:'প্রেরকের অ্যাকাউন্ট নম্বর: ' + (q.sender_number || '—')
                    + ' · Trx ID: ' + (q.transaction_id || '—') })
                  : null),
              h('div', { class:'mkt-row-side' },
                h('span', { class:'mkt-role-badge ' + st.cls, text: st.text }))));
          });
          wrap.appendChild(rl);
        }

        wrap.appendChild(h('h3', { class:'mkt-subtitle mkt-subtitle-gap', text:'প্রদত্ত উত্তোলন' }));
        if (!withdrawals.length) {
          wrap.appendChild(emptyState('এখনো কোনো উত্তোলন সম্পন্ন হয়নি।'));
        } else {
          var wl = h('div', { class:'mkt-list' });
          withdrawals.forEach(function (w) {
            var cancelled = !!w.cancelled_at;
            wl.appendChild(h('div', { class:'mkt-row' },
              h('div', { class:'mkt-row-main' },
                h('b', { text: tk(w.amount) }),
                h('small', { class:'mkt-muted', text: whenText(w.withdrawn_at)
                  + (w.note ? (' · ' + w.note) : '')
                  + (cancelled ? ' · বাতিল — ব্যালেন্স ফেরত' : '') })),
              cancelled ? h('span', { class:'mkt-role-badge muted', text:'বাতিল' })
                : h('span', { class:'mkt-amount bad', text:'− ' + tk(w.amount) })));
          });
          wrap.appendChild(wl);
        }
        return wrap;
      }

      function renderTeam() {
        if (!members.length) return emptyState('আপনার অধীনে এখনো কোনো মেম্বার নেই।');
        var list = h('div', { class:'mkt-list' });
        members.forEach(function (m) {
          var mEarn = Number(m.earnings) || 0;
          var mWd = Number(m.withdrawn) || 0;
          list.appendChild(h('div', { class:'mkt-row' },
            h('div', { class:'mkt-row-main' },
              h('b', { text: m.name || 'মেম্বার' }),
              h('small', { class:'mkt-muted', text:'কোড: ' + (m.referral_code || '—') + ' · শতাংশ: ' + pctText(m.commission_percent) }),
              h('small', { class:'mkt-muted', text:'আয়: ' + tk(mEarn) + ' · উত্তোলন: ' + tk(mWd) + ' · ব্যালেন্স: ' + tk(mEarn - mWd) })),
            h('button', {
              type:'button', class:'btn small ghost', title:'মেম্বারের রেফারেল লিংক কপি করুন',
              onclick: function () { copyText(marketingUrl(m.referral_code)); }
            }, ico('copy'), 'লিংক')));
        });
        return list;
      }

      paintTabs();
      box.appendChild(h('section', { class:'mkt-card mkt-tabs-card' }, tabBar, tabPanel));
    }

    function openWithdrawRequest(d) {
      var totals = d.totals || {};
      var balance = Number(totals.balance) || 0;
      var pendingReq = Number(totals.pending_withdrawals) || 0;
      var available = totals.available != null ? Number(totals.available) : (balance - pendingReq);
      if (available < 0) available = 0;

      var feedback = formFeedback();
      var amountIn = h('input', {
        class:'text-input', type:'text', inputmode:'decimal', maxlength:'12',
        placeholder:'সর্বোচ্চ ' + tk(available), autocomplete:'off'
      });
      amountIn.addEventListener('input', function () {
        amountIn.value = enDigits(amountIn.value).replace(/[^0-9.]/g, '').replace(/(\..*)\./g, '$1');
      });
      var noteIn = h('input', {
        class:'text-input', type:'text', maxlength:'120', autocomplete:'off',
        placeholder:'যেমন: বিকাশে পাঠানোর অনুরোধ (ঐচ্ছিক)'
      });
      var submitBtn = h('button', { type:'submit', class:'btn small', text:'অনুরোধ জমা দিন' });
      var submitState = buttonState(submitBtn);
      var closeBtn = h('button', { type:'button', class:'btn small ghost', text:'বন্ধ করুন' });
      var form = h('form', { class:'registration-modal-form', autocomplete:'off', novalidate:'' },
        h('div', { class:'registration-modal-body' },
          feedback.el,
          h('p', { class:'hint', style:'margin:0 0 12px', text:'উত্তোলনযোগ্য ব্যালেন্স: ' + tk(available)
            + ' — এর বেশি পরিমাণ অনুরোধ করা যাবে না।' }),
          formField('পরিমাণ (টাকা)', amountIn),
          formField('নোট', noteIn, { optional:true })),
        h('div', { class:'modal-actions' }, closeBtn, submitBtn));
      form.addEventListener('submit', async function (e) {
        e.preventDefault();
        feedback.clear();
        var amount = Number(enDigits(amountIn.value).trim());
        if (!amount || amount <= 0 || isNaN(amount)) return feedback.show('সঠিক পরিমাণ লিখুন', amountIn);
        if (amount > available) {
          return feedback.show('আপনার উত্তোলনযোগ্য ব্যালেন্সের (' + tk(available) + ') চেয়ে বেশি পরিমাণ অনুরোধ করা যাবে না।', amountIn);
        }
        submitState.busy('জমা হচ্ছে…');
        try {
          var r = await sb.rpc('request_marketing_withdrawal', {
            p_amount: amount,
            p_note: cleanText(noteIn.value)
          });
          if (r.error) throw r.error;
          modal.close();
          toast('উত্তোলনের অনুরোধ জমা হয়েছে ✓');
          loadSelf();
        } catch (err) {
          feedback.show(errText(err, 'অনুরোধ জমা করা যায়নি'));
          submitState.idle();
        }
      });
      var card = h('div', { class:'modal-card registration-modal', role:'dialog', 'aria-modal':'true' },
        h('button', { type:'button', class:'modal-close', 'aria-label':'বন্ধ করুন', text:'✕', onclick: function () { modal.close(); } }),
        h('h3', { text:'উত্তোলনের অনুরোধ' }),
        form);
      var modal = openCenteredModal(card, {
        backdropClass:'registration-backdrop',
        lockScroll:true
      });
      closeBtn.onclick = modal.close;
      var first = modal.host.querySelector('input, select');
      if (first) { try { first.focus(); } catch (e) {} }
    }

    if (token === S.rid) loadSelf();
  }

window.AttendanceFeatureViews.marketing = viewMarketing;
