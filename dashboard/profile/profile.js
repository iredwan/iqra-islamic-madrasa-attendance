window.AttendanceFeatureViews = window.AttendanceFeatureViews || {};
  /* ============================================================
     VIEW — Profile (নিজের সম্পূর্ণ প্রোফাইল ও পাসওয়ার্ড ব্যবস্থাপনা)
     • লগইন করা ব্যবহারকারী নিজের সব প্রোফাইল তথ্য দেখতে ও সম্পাদনা করতে পারেন
       (ইমেইল ছাড়া)। তথ্য get_my_profile / save_my_profile RPC থেকে আসে।
     • পাসওয়ার্ড পরিবর্তনের আগে ইমেইলে পাঠানো OTP কোড যাচাই করতে হয়।
     ============================================================ */
  function viewProfile(main, rid) {
    if (!S.user || !S.madrasa) return;
    /* নোটিফিকেশন থেকে এলে (যেমন উত্তোলন অনুমোদন) আয়ের ট্যাব খোলা */
    var profileRoute = takeRouteParams('profile');
    var routeIncomeTab = (profileRoute.income === 'withdraw' || profileRoute.income === 'admission' || profileRoute.income === 'monthly')
      ? profileRoute.income : '';

    var OP_LABELS = {
      bkash: 'বিকাশ (bKash)',
      nagad: 'নগদ (Nagad)',
      rocket: 'রকেট (Rocket)',
      upay: 'উপায় (Upay)',
      bank: 'ব্যাংক হিসাব (Bank)'
    };

    main.appendChild(band('Profile',
      h('p', { style:'margin:0;color:var(--band-soft)', text:'আপনার সম্পূর্ণ প্রোফাইল তথ্য দেখুন ও সম্পাদনা করুন। ইমেইল পরিবর্তন করা যায় না; পাসওয়ার্ড বদলাতে ইমেইল OTP যাচাই লাগবে।' })));

    var page = h('div', { class:'content profile-page' });
    main.appendChild(page);
    page.appendChild(h('section', { class:'card' }, loader('প্রোফাইল লোড হচ্ছে…')));

    function profileVal(v) {
      return (v == null || String(v).trim() === '') ? '—' : String(v);
    }
    function infoRow(label, value) {
      return h('div', { class:'profile-info-row' },
        h('dt', { text: label }),
        h('dd', {}, value && value.nodeType ? value : h('span', { text: profileVal(value) })));
    }
    function profileAuthMessage(err, fallback) {
      var raw = '';
      try {
        raw = (err && err.message) || (err && err.data && (err.data.msg || err.data.error_description)) || '';
      } catch (e) {}
      var low = String(raw).toLowerCase();
      if (low.indexOf('rate limit') !== -1 || low.indexOf('security purposes') !== -1 || low.indexOf('too many') !== -1) {
        return 'অল্প সময় পর আবার কোড পাঠান (ইমেইল পাঠানোর সীমা শেষ)।';
      }
      if (low.indexOf('expired') !== -1 || low.indexOf('invalid') !== -1 || (err && err.code === 'otp_expired')) {
        return 'কোড সঠিক নয় বা মেয়াদ শেষ — আবার চেষ্টা করুন।';
      }
      return errText(err, fallback);
    }

    (async function () {
      var uid = S.user.id;
      var data, profile, membership, marketing = null;
      try {
        var reqs = [sb.rpc('get_my_profile', {})];
        // নিজের মার্কেটিং প্রোফাইল থাকলে (মার্কেটিং রোল ছাড়াও উস্তাজা/Admin) দেখানো হয়
        reqs.push(sb.from('marketing_profiles').select('*')
          .eq('user_id', uid).maybeSingle());
        var res = await Promise.all(reqs);
        if (rid !== S.rid) return;
        if (res[0].error) throw res[0].error;
        data = res[0].data || {};
        profile = data.profile || {};
        membership = data.membership || {};
        marketing = (res[1] && !res[1].error && res[1].data) || null;
      } catch (err) {
        if (rid !== S.rid) return;
        page.textContent = '';
        page.appendChild(h('section', { class:'card' }, errorBox(err, function () { go('profile', true); })));
        return;
      }

      page.textContent = '';
      var currentName = profile.full_name || membership.full_name || currentUstazaName() || userDisplayName() || '';
      var currentRole = membership.role || S.madrasa.role;
      /* আয়ের হিসাব ও পেআউট/টাকার তথ্য উস্তাজা ও Admin-এর জন্য */
      var isUstaza = currentRole === 'ustaza';
      var isAdminRole = currentRole === 'admin';
      var showIncome = isUstaza || isAdminRole;
      var showPayout = showIncome;
      var email = S.user.email || '';

      /* ---------- পরিচয় ও সব তথ্য ---------- */
      var heroName = h('b', { text: currentName || '—' });
      var infoBox = h('dl', { class:'profile-info profile-info-grid' });
      function renderInfo() {
        infoBox.textContent = '';
        var fb = profile.facebook_link;
        infoBox.appendChild(infoRow('পূর্ণ নাম', currentName));
        infoBox.appendChild(infoRow('ইমেইল', email));
        infoBox.appendChild(infoRow('ভূমিকা', roleLabel(currentRole)));
        infoBox.appendChild(infoRow('মাদ্রাসা', S.madrasa.name || '—'));
        infoBox.appendChild(infoRow('যোগদানের সময়', membership.joined_at ? bnDigits(fmtTime(membership.joined_at)) : '—'));
        infoBox.appendChild(infoRow('শিক্ষাগত যোগ্যতা', profile.education));
        infoBox.appendChild(infoRow('মোবাইল নাম্বার', profile.phone ? contactTelLink(profile.phone) : ''));
        infoBox.appendChild(infoRow('WhatsApp নাম্বার', profile.whatsapp ? contactWhatsAppLink(profile.whatsapp) : ''));
        infoBox.appendChild(infoRow('Facebook লিংক', fb ? contactFacebookLink(fb) : ''));
        infoBox.appendChild(infoRow('সোশ্যাল মিডিয়া প্রোফাইল নাম', profile.social_profile));
        if (showPayout) {
          infoBox.appendChild(infoRow('টাকা গ্রহণের মাধ্যম', OP_LABELS[profile.payout_operator] || profile.payout_operator));
          infoBox.appendChild(infoRow(profile.payout_operator === 'bank' ? 'ব্যাংক হিসাব নাম্বার' : 'পেআউট নাম্বার', profile.payout_number));
          infoBox.appendChild(infoRow('ব্যাংকের নাম ও শাখা', profile.payout_details));
        }
        infoBox.appendChild(infoRow('জেলা', profile.district));
        infoBox.appendChild(infoRow('উপজেলা', profile.upazila));
      }
      renderInfo();

      var hero = h('section', { class:'card' },
        h('div', { class:'profile-hero' },
          h('span', { class:'profile-avatar', 'aria-hidden':'true' }, ico('user')),
          h('div', { class:'profile-hero-main' },
            heroName,
            h('small', { text: email || '—' }),
            h('span', { class:'profile-role-badge', text: roleLabel(currentRole) })),
          h('button', {
            type:'button', class:'btn small profile-edit-btn',
            onclick: function () { openEditProfileModal(); }
          }, ico('edit'), 'সম্পাদনা')),
        infoBox);
      page.appendChild(hero);

      /* ---------- উস্তাজার আয় (শুধু উস্তাজা নিজের পাওনা অংশ দেখেন) ---------- */
      if (showIncome) {
        var incomeBox = h('section', { class:'card profile-income' });
        page.appendChild(incomeBox);
        /* Admin কোনো ব্যাচের প্রধান উস্তাজা হলে তাঁর আয়ের হিসাবও এখানে আসে;
           না হলে সার্ভার শূন্য হিসাব দেয় (সব ৳ ০) */
        loadUstazaIncome(incomeBox);
      }

      function incomeMoney(n) {
        var v = Math.round((Number(n) || 0) * 100) / 100;
        var s = v % 1 === 0 ? String(v) : v.toFixed(2);
        return '৳ ' + bnDigits(s);
      }
      function incomeStatusText(s) {
        return {
          pending:'অপেক্ষমাণ',
          processing:'গৃহীত — টাকা পাঠানো বাকি',
          approved:'সম্পন্ন',
          rejected:'প্রত্যাখ্যাত',
          cancelled:'বাতিল — ব্যালেন্স ফেরত'
        }[s] || '—';
      }
      function loadUstazaIncome(box) {
        box.textContent = '';
        box.appendChild(h('div', { class:'section' }, loader('আয়ের তথ্য লোড হচ্ছে…')));
        (async function () {
          try {
            var r = await sb.rpc('my_ustaza_income', {});
            if (r.error) throw r.error;
            if (rid !== S.rid) return;
            renderUstazaIncome(box, r.data || {});
          } catch (err) {
            if (rid !== S.rid) return;
            box.textContent = '';
            box.appendChild(h('div', { class:'section' }, errorBox(err, function () { loadUstazaIncome(box); })));
          }
        })();
      }
      function renderUstazaIncome(box, d) {
        box.textContent = '';
        if (!d || !d.is_ustaza) { if (box.parentNode) box.parentNode.removeChild(box); return; }
        var totals = d.totals || {};
        var batches = Array.isArray(d.batches) ? d.batches : [];
        var requestsRaw = Array.isArray(d.requests) ? d.requests : [];
        var seenReqKeys = {};
        var requests = requestsRaw.filter(function (q) {
          if (!q) return false;
          var k = String(q.amount) + '|' + String(q.status || 'pending') + '|' + String(q.created_at || '');
          if (seenReqKeys[k]) return false;
          seenReqKeys[k] = true;
          return true;
        });
        var mktEarnings = Array.isArray(d.marketing_earnings) ? d.marketing_earnings : [];
        var mktPending = Array.isArray(d.marketing_pending_earnings) ? d.marketing_pending_earnings : [];
        var hadiyaByMonth = Array.isArray(d.hadiya_by_month) ? d.hadiya_by_month : [];
        var rules = d.rules || {};
        var rulePercent = function (v, def) { var n = Number(v); return bnDigits(String(isNaN(n) ? def : n)) + '%'; };
        var available = Number(totals.available) || 0;
        if (available < 0) available = 0;
        /* ডাটা না থাকলেও "আপনার আয়" অংশটি থাকে এবং সব হিসাব ০ দেখায় */

        var wrap = h('div', { class:'section' },
          h('div', { class:'section-head' },
            h('h2', { text:'আপনার আয়' }),
            h('span', { class:'profile-income-share', text:'শুধু আপনার অংশ' })),
          h('p', { class:'profile-form-help', text:'ভর্তি হাদিয়া: প্রধান উস্তাজা ' + rulePercent(rules.admission_primary_percent, 15) + ', সহ-উস্তাজা ' + rulePercent(rules.admission_assistant_percent, 15) + ' (সমান ভাগ)। মাসিক হাদিয়া: প্রধান উস্তাজা ' + rulePercent(rules.hadiya_primary_percent, 20) + ', সহ-উস্তাজা ' + rulePercent(rules.hadiya_assistant_percent, 40) + ' (সমান ভাগ)। আপনার পাওনা অংশ শুধু এখানে দেখানো হয়। মার্কেটিং রেফারেলের কমিশনও আপনার মোট আয় ও ব্যালেন্সে যোগ হয়।' }));
        box.appendChild(wrap);

        wrap.appendChild(h('div', { class:'profile-income-stats' },
          h('div', { class:'profile-income-stat ok' }, h('b', { text: incomeMoney(totals.earnings) }), h('span', { text:'মোট আয়' })),
          h('div', { class:'profile-income-stat' }, h('b', { text: incomeMoney(totals.withdrawn) }), h('span', { text:'তোলা হয়েছে' })),
          /* মডিফায়ার class `brand` নয় — main.css-এর গ্লোবাল .brand (display:flex,
             align-items:center) এর সাথে মিলে টেক্সট মাঝখানে চলে যেত */
          h('div', { class:'profile-income-stat accent' }, h('b', { text: incomeMoney(available) }), h('span', { text:'তোলার জন্য প্রস্তুত' })),
          h('div', { class:'profile-income-stat' }, h('b', { text: incomeMoney(totals.pending_withdrawals) }), h('span', { text:'প্রক্রিয়াধীন অনুরোধ' }))));

        if (Number(totals.marketing_pending) > 0) {
          wrap.appendChild(h('p', { class:'hint', style:'margin:0 0 12px', text:'মার্কেটিং কমিশন অপেক্ষমাণ: ' + incomeMoney(totals.marketing_pending) + ' — ভর্তির পেমেন্ট Received হলে মোট আয় ও ব্যালেন্সে যোগ হবে।' }));
        }

        wrap.appendChild(h('div', { class:'profile-income-actions' },
          available > 0
            ? h('button', { type:'button', class:'btn small', onclick: function () { openIncomeWithdraw(); } }, ico('gift'), 'টাকা তোলার অনুরোধ')
            : h('span', { class:'hint', text:'তোলার মতো টাকা এখন নেই।' })));

        /* ---- ট্যাব: ভর্তি হাদিয়া / মাসিক হাদিয়া / উত্তোলন অনুরোধ ---- */
        var INCOME_MONTHS = ['জানুয়ারি', 'ফেব্রুয়ারি', 'মার্চ', 'এপ্রিল', 'মে', 'জুন', 'জুলাই', 'আগস্ট', 'সেপ্টেম্বর', 'অক্টোবর', 'নভেম্বর', 'ডিসেম্বর'];
        var incomeTab = routeIncomeTab || 'admission';
        routeIncomeTab = '';
        var presentMonths = {};
        hadiyaByMonth.forEach(function (x) { if (x.month) presentMonths[x.month] = true; });
        var incomeMonth = '';
        for (var im = 0; im < INCOME_MONTHS.length; im++) {
          if (presentMonths[INCOME_MONTHS[im]]) { incomeMonth = INCOME_MONTHS[im]; break; }
        }
        var incomeMonthSel = h('select', { class:'sel', 'aria-label':'মাস নির্বাচন' });
        incomeMonthSel.appendChild(h('option', { value:'', text:'— মাস নির্বাচন করুন —' }));
        INCOME_MONTHS.forEach(function (m) {
          incomeMonthSel.appendChild(h('option', { value:m, text:m }));
        });
        incomeMonthSel.value = incomeMonth;
        incomeMonthSel.addEventListener('change', function () {
          incomeMonth = incomeMonthSel.value || '';
          renderIncomeTab();
        });

        function incomeRoleText(b) {
          return b.is_primary
            ? 'প্রধান উস্তাজা'
            : ('সহ-উস্তাজা' + (b.assistant_count > 1 ? ' (১/' + bnDigits(String(b.assistant_count)) + ' ভাগ)' : ''));
        }

        var incomeTabDefs = [
          { key:'admission', label:'ভর্তি হাদিয়া' },
          { key:'monthly', label:'মাসিক হাদিয়া' },
          { key:'withdraw', label:'উত্তোলন অনুরোধ' }
        ];
        var incomeTabBtns = {};
        var incomeTabbar = h('div', { class:'profile-income-tabbar', role:'tablist', 'aria-label':'আয়ের ট্যাব' });
        incomeTabDefs.forEach(function (t) {
          var btn = h('button', {
            type:'button', class:'profile-income-tab', 'aria-pressed':'false', text:t.label,
            onclick: function () { incomeTab = t.key; paintIncomeTabs(); renderIncomeTab(); }
          });
          incomeTabBtns[t.key] = btn;
          incomeTabbar.appendChild(btn);
        });
        var incomePanel = h('div', { class:'profile-income-panel' });

        function paintIncomeTabs() {
          incomeTabDefs.forEach(function (t) {
            var on = incomeTab === t.key;
            incomeTabBtns[t.key].classList.toggle('on', on);
            incomeTabBtns[t.key].setAttribute('aria-pressed', on ? 'true' : 'false');
          });
        }

        function renderIncomeTab() {
          incomePanel.textContent = '';
          if (incomeTab === 'admission') {
            var admBatches = batches.filter(function (b) { return Number(b.admission_earning) > 0; });
            if (!admBatches.length) {
              incomePanel.appendChild(h('p', { class:'hint', style:'margin:0', text:'ভর্তি হাদিয়া থেকে এখনো কোনো আয় হয়নি।' }));
              return;
            }
            var alb = h('div', { class:'profile-income-list' });
            admBatches.forEach(function (b) {
              var pct = b.is_primary ? rules.admission_primary_percent : rules.admission_assistant_percent;
              alb.appendChild(h('div', { class:'profile-income-row' },
                h('div', { class:'profile-income-info' },
                  h('b', { text: b.batch_name || 'ব্যাচ' }),
                  h('small', { class:'profile-income-break', text: incomeRoleText(b) + ' · ' + rulePercent(pct, b.is_primary ? 15 : 15) })),
                h('b', { class:'good', text: incomeMoney(b.admission_earning) })));
            });
            incomePanel.appendChild(alb);
          } else if (incomeTab === 'monthly') {
            incomePanel.appendChild(h('div', { class:'profile-income-month', style:'margin:0 0 10px' },
              h('label', { class:'field-label', text:'মাস নির্বাচন করুন' }),
              h('div', { class:'select-wrap' }, incomeMonthSel)));
            if (!incomeMonth) {
              incomePanel.appendChild(h('p', { class:'hint', style:'margin:0', text:'মাস নির্বাচন করুন।' }));
              return;
            }
            var rows = hadiyaByMonth.filter(function (x) { return x.month === incomeMonth; });
            if (!rows.length) {
              incomePanel.appendChild(h('p', { class:'hint', style:'margin:0', text:'এই মাসে কোনো মাসিক হাদিয়া আয় হয়নি।' }));
              return;
            }
            var totalMonth = 0;
            rows.forEach(function (x) { totalMonth += Number(x.earning) || 0; });
            var mlb = h('div', { class:'profile-income-list' });
            rows.forEach(function (x) {
              mlb.appendChild(h('div', { class:'profile-income-row' },
                h('div', { class:'profile-income-info' },
                  h('b', { text: x.batch_name || 'ব্যাচ' }),
                  h('small', { class:'profile-income-break', text: 'মাসিক হাদিয়া আয় · ' + incomeMonth })),
                h('b', { class:'good', text: incomeMoney(x.earning) })));
            });
            incomePanel.appendChild(mlb);
            incomePanel.appendChild(h('p', { class:'hint', style:'margin:0 0 10px', text:'এই মাসে মোট: ' + incomeMoney(totalMonth) }));
          } else {
            if (available > 0) {
              incomePanel.appendChild(h('div', { class:'profile-income-actions' },
                h('button', { type:'button', class:'btn small', onclick: function () { openIncomeWithdraw(); } }, ico('gift'), 'নতুন অনুরোধ জমা দিন')));
            } else {
              incomePanel.appendChild(h('p', { class:'hint', style:'margin:0 0 10px', text:'তোলার মতো টাকা এখন নেই।' }));
            }
            if (!requests.length) {
              incomePanel.appendChild(h('p', { class:'hint', style:'margin:0 0 10px', text:'এখনো কোনো অনুরোধ করা হয়নি।' }));
            } else {
              var rl = h('div', { class:'profile-income-list' });
              requests.forEach(function (q) {
                var row = h('button', {
                  type:'button', class:'profile-income-row profile-income-req',
                  title:'বিস্তারিত দেখুন',
                  'aria-label': incomeMoney(q.amount) + ' উত্তোলনের অনুরোধের বিস্তারিত দেখুন',
                  onclick: function () { openIncomeRequestDetails(q); }
                },
                  h('span', { class:'profile-income-req-main' },
                    h('b', { class:'profile-income-req-amt', text: incomeMoney(q.amount) }),
                    h('small', { text: bnDigits(fmtTime(q.created_at)) })),
                  h('span', { class:'profile-income-req-side' },
                    h('span', { class:'profile-income-badge ' + (q.status || 'pending'), text: incomeStatusText(q.status) }),
                    h('span', { class:'profile-income-req-more', text:'বিস্তারিত', 'aria-hidden':'true' })));
                rl.appendChild(row);
              });
              incomePanel.appendChild(rl);
            }
          }
        }

        wrap.appendChild(incomeTabbar);
        wrap.appendChild(incomePanel);
        paintIncomeTabs();
        renderIncomeTab();

        if (mktEarnings.length || mktPending.length) {
          wrap.appendChild(h('h3', { class:'profile-income-sub', text:'মার্কেটিং থেকে আপনার আয়' }));
          var mktTotal = Number(totals.marketing_earnings) || 0;
          wrap.appendChild(h('div', { class:'profile-income-list' },
            h('div', { class:'profile-income-row' },
              h('span', { text:'মোট মার্কেটিং আয়' }),
              h('b', { class:'good', text: incomeMoney(mktTotal) }))));
        }

        function openIncomeWithdraw() {
          var feedback = formFeedback();
          var amountIn = h('input', {
            class:'text-input', type:'text', inputmode:'decimal', maxlength:'12', autocomplete:'off',
            placeholder:'সর্বোচ্চ ' + incomeMoney(available)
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
              h('p', { class:'hint', style:'margin:0 0 12px', text:'তোলার জন্য প্রস্তুত (হাদিয়া ও মার্কেটিং মিলিয়ে): ' + incomeMoney(available) + ' — এর বেশি পরিমাণ অনুরোধ করা যাবে না।' }),
              formField('পরিমাণ (টাকা)', amountIn),
              formField('নোট', noteIn, { optional:true })),
            h('div', { class:'modal-actions' }, closeBtn, submitBtn));
          form.addEventListener('submit', async function (e) {
            e.preventDefault();
            feedback.clear();
            var amount = Number(enDigits(amountIn.value).trim());
            if (!amount || amount <= 0 || isNaN(amount)) return feedback.show('সঠিক পরিমাণ লিখুন', amountIn);
            if (amount > available) return feedback.show('তোলার জন্য প্রস্তুত টাকার (' + incomeMoney(available) + ') চেয়ে বেশি অনুরোধ করা যাবে না।', amountIn);
            submitState.busy('জমা হচ্ছে…');
            try {
              var r = await sb.rpc('request_ustaza_withdrawal', {
                p_amount: amount,
                p_note: cleanText(noteIn.value)
              });
              if (r.error) throw r.error;
              modal.close();
              toast('টাকা তোলার অনুরোধ জমা হয়েছে ✓');
              loadUstazaIncome(box);
            } catch (err) {
              feedback.show(errText(err, 'অনুরোধ জমা করা যায়নি'));
              submitState.idle();
            }
          });
          var card = h('div', { class:'modal-card registration-modal', role:'dialog', 'aria-modal':'true' },
            h('button', { type:'button', class:'modal-close', 'aria-label':'বন্ধ করুন', text:'✕', onclick: function () { modal.close(); } }),
            h('h3', { text:'টাকা তোলার অনুরোধ' }),
            form);
          var modal = openCenteredModal(card, { backdropClass:'registration-backdrop', lockScroll:true });
          closeBtn.onclick = modal.close;
          var first = modal.host.querySelector('input, select');
          if (first) { try { first.focus(); } catch (e) {} }
        }

        /* উত্তোলনের অনুরোধের বিস্তারিত (স্ট্যাটাসসহ) — সারিতে ক্লিক করলে খোলে */
        function openIncomeRequestDetails(q) {
          function val(v) { return (v == null || String(v).trim() === '') ? '—' : String(v); }
          function detailRow(label, value) {
            var content = value && value.nodeType ? value : h('b', { text: val(value) });
            return h('div', { class:'record-view-row' }, h('span', { text: label }), h('span', { class:'record-view-val' }, content));
          }
          var status = q.status || 'pending';
          var statusCls = status === 'approved' ? 'green' : (status === 'rejected' || status === 'cancelled') ? 'red' : 'amber';
          var statusBadge = h('span', { class:'badge ' + statusCls, text: incomeStatusText(status) });
          var noteText = {
            pending: 'আপনার অনুরোধ জমা হয়েছে; Admin গ্রহণ করলে টাকা পাঠানোর প্রস্তুতি হবে।',
            processing: 'Admin অনুরোধ গ্রহণ করেছেন; টাকা পাঠানো এখনো সম্পন্ন হয়নি।',
            approved: 'আপনার উত্তোলনের অনুরোধ অনুমোদিত ও সম্পন্ন হয়েছে।',
            rejected: 'আপনার উত্তোলনের অনুরোধ প্রত্যাখ্যাত হয়েছে।',
            cancelled: 'উত্তোলন বাতিল হয়েছে; টাকা আবার আপনার উত্তোলনযোগ্য ব্যালেন্সে যোগ হয়েছে।'
          }[status] || '';
          var rows = [
            detailRow('পরিমাণ', incomeMoney(q.amount)),
            detailRow('স্ট্যাটাস', statusBadge),
            detailRow('অনুরোধের সময়', bnDigits(fmtTime(q.created_at))),
            q.note ? detailRow('নোট', q.note) : null,
            q.sender_number ? detailRow('প্রেরকের অ্যাকাউন্ট নম্বর', q.sender_number) : null,
            q.transaction_id ? detailRow('Trx ID', q.transaction_id) : null,
            q.processed_at ? detailRow('প্রসেসের সময়', bnDigits(fmtTime(q.processed_at))) : null,
            q.admin_note ? detailRow('Admin নোট', q.admin_note) : null
          ].filter(Boolean);
          var closeBtn = h('button', { type:'button', class:'btn small', text:'বন্ধ করুন' });
          var card = h('div', { class:'modal-card registration-modal', role:'dialog', 'aria-modal':'true' },
            h('button', { type:'button', class:'modal-close', 'aria-label':'বন্ধ করুন', text:'✕', onclick: function () { modal.close(); } }),
            h('h3', { text:'উত্তোলনের অনুরোধের বিস্তারিত' }),
            h('div', { class:'registration-modal-body' },
              h('div', { class:'record-view-list' }, rows),
              noteText ? h('p', { class:'hint', style:'margin:10px 0 0', text: noteText }) : null),
            h('div', { class:'modal-actions' }, closeBtn));
          var modal = openCenteredModal(card, { backdropClass:'registration-backdrop', lockScroll:true });
          closeBtn.onclick = modal.close;
        }
      }

      /* ---------- প্রোফাইল সম্পাদনা মডাল (রেজিস্ট্রেশন মডালের অনুরূপ) ---------- */
      function openEditProfileModal() {
      /* ---------- প্রোফাইল সম্পাদনা (ইমেইল ছাড়া সব ক্ষেত্র) ---------- */
      var formFeedbackEl = formFeedback();
      var emailIn = h('input', {
        class:'text-input', type:'email', value: email, readonly:'', disabled:'',
        'aria-label':'ইমেইল (পরিবর্তন করা যায় না)'
      });
      var nameIn = h('input', {
        class:'text-input', type:'text', maxlength:'120', autocomplete:'name',
        placeholder:'NID/BRC অনুযায়ী পূর্ণ নাম', value: currentName
      });
      var eduIn = h('input', {
        class:'text-input', type:'text', maxlength:'200', autocomplete:'off',
        placeholder:'যেমন: স্নাতক (আলিমা), হাফিজা, তাজবীদ কোর্স', value: profile.education || ''
      });
      var phoneIn = h('input', {
        class:'text-input', type:'tel', inputmode:'numeric', maxlength:'20', autocomplete:'tel',
        placeholder:'01XXXXXXXXX', value: profile.phone || ''
      });
      var waIn = h('input', {
        class:'text-input', type:'tel', inputmode:'numeric', maxlength:'20', autocomplete:'off',
        placeholder:'01XXXXXXXXX', value: profile.whatsapp || ''
      });
      var fbIn = h('input', {
        class:'text-input', type:'text', maxlength:'300', autocomplete:'off', inputmode:'url',
        placeholder:'https://www.facebook.com/username', value: profile.facebook_link || ''
      });
      var opSel = h('select', { class:'sel', 'aria-label':'টাকা গ্রহণের মাধ্যম' });
      [['', 'মাধ্যম নির্বাচন করুন'], ['bkash', 'বিকাশ (bKash)'], ['nagad', 'নগদ (Nagad)'],
       ['rocket', 'রকেট (Rocket)'], ['upay', 'উপায় (Upay)'], ['bank', 'ব্যাংক হিসাব (Bank)']].forEach(function (o) {
        opSel.appendChild(h('option', { value:o[0], text:o[1], selected: (profile.payout_operator || '') === o[0] }));
      });
      var payIn = h('input', {
        class:'text-input', type:'tel', inputmode:'numeric', maxlength:'20', autocomplete:'off',
        placeholder:'01XXXXXXXXX',
        value: (profile.payout_operator && profile.payout_operator !== 'bank' && profile.payout_number) || ''
      });
      var bankAccIn = h('input', {
        class:'text-input', type:'text', maxlength:'40', autocomplete:'off',
        placeholder:'যেমন: 0123456789012',
        value: (profile.payout_operator === 'bank' && profile.payout_number) || ''
      });
      var bankDetailsIn = h('input', {
        class:'text-input', type:'text', maxlength:'200', autocomplete:'off',
        placeholder:'যেমন: ইসলামী ব্যাংক বাংলাদেশ, মিরপুর শাখা',
        value: (profile.payout_operator === 'bank' && profile.payout_details) || ''
      });
      /* জেলা/উপজেলা — শেয়ার্ড BDGeo.searchPair কম্পোনেন্ট (js/bd-geo.js) */
      var geoNote = h('p', { class:'profile-form-help', hidden:'', text:'জেলা/উপজেলার তালিকা লোড করা যায়নি — ইন্টারনেট সংযোগ দেখে পেজ রিফ্রেশ করুন।' });
      var geoReady = false;
      var geoPair = null;
      if (window.BDGeo && typeof window.BDGeo.searchPair === 'function') {
        geoPair = window.BDGeo.searchPair({
          district: profile.district || '',
          upazila: profile.upazila || ''
        });
        geoPair.ready.then(function () { geoReady = true; }).catch(function () { geoNote.hidden = false; });
      } else {
        geoNote.hidden = false;
      }
      var districtField = geoPair ? geoPair.district : {
        el: h('input', { class:'text-input', type:'text', value: profile.district || '', disabled:'' }),
        getValue: function () { return profile.district || ''; }
      };
      var upazilaField = geoPair ? geoPair.upazila : {
        el: h('input', { class:'text-input', type:'text', value: profile.upazila || '', disabled:'' }),
        getValue: function () { return profile.upazila || ''; }
      };

      var payField = formField('মোবাইল নাম্বার (বিকাশ/নগদ/রকেট/উপায়)', payIn);
      var bankAccField = formField('ব্যাংক হিসাব নাম্বার', bankAccIn);
      var bankDetailsField = formField('ব্যাংকের নাম ও শাখা', bankDetailsIn);
      function syncPayout() {
        var bank = opSel.value === 'bank';
        payField.hidden = bank;
        bankAccField.hidden = !bank;
        bankDetailsField.hidden = !bank;
      }
      if (showPayout) {
        opSel.addEventListener('change', syncPayout);
        syncPayout();
      }

      /* PhoneInput — মোবাইল, WhatsApp ও পেআউট নাম্বার */
      var phoneCtrl = null, waCtrl = null, payCtrl = null;
      function initPhoneInputs() {
        if (!window.PhoneInput || typeof window.intlTelInput !== 'function') return;
        try {
          phoneCtrl = PhoneInput.attach(phoneIn, { fullscreenPopup:true, placeholderFallback:'01XXXXXXXXX', initialCountry:'bd' });
          waCtrl = PhoneInput.attach(waIn, { fullscreenPopup:true, placeholderFallback:'01XXXXXXXXX', initialCountry:'bd' });
          if (showPayout) payCtrl = PhoneInput.attach(payIn, { fullscreenPopup:true, placeholderFallback:'01XXXXXXXXX', initialCountry:'bd' });
        } catch (e) { phoneCtrl = waCtrl = payCtrl = null; }
      }
      /* যেকোনো দেশের মোবাইল/WhatsApp নাম্বার গ্রহণযোগ্য (intl-tel-input + E.164) */
      function validPhone(ctrl, input) {
        var raw = String(input.value || '').trim();
        if (!raw) return true;
        if (window.PhoneInput && typeof PhoneInput.prepare === 'function') PhoneInput.prepare(input);
        raw = String(input.value || '').trim();
        if (!raw) return true;
        if (window.PhoneInput && typeof PhoneInput.isValidPhone === 'function') {
          return PhoneInput.isValidPhone(ctrl && ctrl.iti, !!(ctrl && ctrl.ready), raw);
        }
        var d = window.PhoneInput ? PhoneInput.normalizeDigits(raw) : raw.replace(/[^0-9]/g, '');
        return d.length >= 6 && d.length <= 15;
      }
      /* বিকাশ/নগদ/রকেট নাম্বার — বাংলাদেশী মোবাইল নিয়মেই থাকে */
      function validBdPhone(ctrl, input) {
        var raw = String(input.value || '').trim();
        if (!raw) return true;
        if (window.PhoneInput && typeof PhoneInput.prepare === 'function') PhoneInput.prepare(input);
        raw = String(input.value || '').trim();
        if (!raw) return true;
        if (window.PhoneInput && typeof PhoneInput.normalizeBdPhone === 'function' && PhoneInput.normalizeBdPhone(raw)) return true;
        if (window.PhoneInput && ctrl && ctrl.iti && ctrl.ready) {
          try {
            if (!ctrl.iti.isValidNumber()) return false;
            var c = ctrl.iti.getSelectedCountry();
            if (!c || c.iso2 !== 'bd') return false;
            return PhoneInput.BD_PHONE_REGEX.test(ctrl.iti.getNumber());
          } catch (e) { return false; }
        }
        var d = window.PhoneInput ? PhoneInput.normalizeDigits(raw) : raw.replace(/[^0-9]/g, '');
        return /^(?:\+?880|0)1[3-9][0-9]{8}$/.test(d);
      }
      /* স্টোরেজ ফরম্যাট: বাংলাদেশী হলে 01XXXXXXXXX, অন্য দেশ হলে E.164 */
      function phoneOut(ctrl, input) {
        if (!input) return '';
        if (window.PhoneInput && typeof PhoneInput.storagePhone === 'function') {
          return PhoneInput.storagePhone(ctrl && ctrl.iti, input);
        }
        return String(input.value || '').trim();
      }

      var saveBtn = h('button', { type:'submit', class:'btn small', text:'সংরক্ষণ করুন' });
      var saveState = buttonState(saveBtn);
      var closeBtn = h('button', { type:'button', class:'btn small', text:'বন্ধ করুন' });
      var profileForm = h('form', { class:'registration-modal-form', autocomplete:'off', novalidate:'' },
        h('div', { class:'registration-modal-body' },
          formFeedbackEl.el,
          h('p', { class:'profile-form-help', text:'আপনার সব তথ্য এখান থেকে সম্পাদনা করা যায় — শুধু ইমেইল ঠিকানা পরিবর্তন করা যায় না।' }),
          formField('ইমেইল ঠিকানা (পরিবর্তনযোগ্য নয়)', emailIn, { required:false }),
          formField('পূর্ণ নাম', nameIn),
          formField('শিক্ষাগত যোগ্যতা', eduIn, { required:false }),
          formField('মোবাইল নাম্বার', phoneIn),
          formField('WhatsApp নাম্বার', waIn),
          formField('Facebook আইডি লিংক', fbIn, { required:false }),
          showPayout ? formField('টাকা গ্রহণের মাধ্যম', opSel, { select:true, required:false }) : null,
          showPayout ? payField : null,
          showPayout ? bankAccField : null,
          showPayout ? bankDetailsField : null,
          formField('জেলা', districtField.el, { required:false }),
          formField('উপজেলা', upazilaField.el, { required:false }),
          geoNote),
        h('div', { class:'modal-actions' }, closeBtn, saveBtn));

      profileForm.addEventListener('submit', async function (ev) {
        ev.preventDefault();
        formFeedbackEl.clear();
        if (window.PhoneInput && PhoneInput.ensureAssets) {
          try {
            await PhoneInput.ensureAssets();
            await PhoneInput.waitForUtils(phoneCtrl && phoneCtrl.iti);
            await PhoneInput.waitForUtils(waCtrl && waCtrl.iti);
            await PhoneInput.waitForUtils(payCtrl && payCtrl.iti);
          } catch (e) {}
        }
        var name = cleanText(nameIn.value);
        if (name.length < 2) return formFeedbackEl.show('পূর্ণ নাম কমপক্ষে ২ অক্ষরের হতে হবে।', nameIn);
        if (name.length > 120) return formFeedbackEl.show('পূর্ণ নাম সর্বোচ্চ ১২০ অক্ষরের হতে পারে।', nameIn);
        var edu = cleanText(eduIn.value);
        if (edu.length > 200) return formFeedbackEl.show('শিক্ষাগত যোগ্যতা সর্বোচ্চ ২০০ অক্ষরের হতে পারে।', eduIn);
        if (!validPhone(phoneCtrl, phoneIn)) return formFeedbackEl.show('সঠিক মোবাইল নাম্বার দিন (যেমন: 01712345678 বা +971501234567)।', phoneIn);
        if (!validPhone(waCtrl, waIn)) return formFeedbackEl.show('সঠিক WhatsApp নাম্বার দিন (যেমন: 01712345678 বা +971501234567)।', waIn);
        var fb = cleanText(fbIn.value);
        if (fb && !/^(https?:\/\/)?(www\.|web\.|m\.|fb\.)?facebook\.com\/(profile\.php\?id=\d+|[A-Za-z0-9._-]+)(\/.*|\?.*)?$/i.test(fb)) {
          return formFeedbackEl.show('সঠিক Facebook প্রোফাইল লিংক দিন (facebook.com/...)।', fbIn);
        }
        var op = showPayout ? opSel.value : (profile.payout_operator || '');
        var payNo = showPayout
          ? (op === 'bank' ? cleanText(bankAccIn.value) : phoneOut(payCtrl, payIn))
          : (profile.payout_number || '');
        var payDetails = showPayout
          ? (op === 'bank' ? cleanText(bankDetailsIn.value) : '')
          : (profile.payout_details || '');
        if (showPayout) {
          if (op === 'bank') {
            if (!payNo || payNo.length < 4 || payNo.length > 40) return formFeedbackEl.show('সঠিক ব্যাংক হিসাব নাম্বার দিন (৪–৪০ অক্ষর/সংখ্যা)।', bankAccIn);
            if (!payDetails) return formFeedbackEl.show('ব্যাংকের নাম ও শাখা লিখুন।', bankDetailsIn);
          } else if (op) {
            if (!validBdPhone(payCtrl, payIn)) return formFeedbackEl.show('সঠিক বিকাশ/নগদ/রকেট নাম্বার দিন (যেমন: 01712345678)।', payIn);
          }
        }
        saveState.busy('সংরক্ষণ হচ্ছে…');
        try {
          var r = await sb.rpc('save_my_profile', {
            p_full_name: name,
            p_education: edu,
            p_phone: phoneOut(phoneCtrl, phoneIn),
            p_whatsapp: phoneOut(waCtrl, waIn),
            p_facebook_link: fb,
            p_payout_operator: op,
            p_payout_number: payNo,
            p_payout_details: payDetails,
            p_upazila: geoReady ? upazilaField.getValue() : (profile.upazila || ''),
            p_district: geoReady ? districtField.getValue() : (profile.district || '')
          });
          if (r.error) throw r.error;
          var saved = r.data || {};
          profile = saved.profile || profile;
          profile.full_name = saved.full_name || name;
          currentName = profile.full_name;
          membership.full_name = currentName;
          var mm = memberById(uid);
          if (mm) mm.full_name = currentName;
          if (S.user.user_metadata) S.user.user_metadata.full_name = currentName;
          else S.user.user_metadata = { full_name: currentName };
          try {
            var ur = await sb.auth.updateUser({ data: { full_name: currentName } });
            if (!ur || ur.error) { /* metadata sync ব্যর্থ হলেও প্রোফাইল সংরক্ষিত থাকে */ }
          } catch (syncErr) {}
          heroName.textContent = currentName;
          nameIn.value = currentName;
          eduIn.value = profile.education || '';
          phoneIn.value = profile.phone || '';
          waIn.value = profile.whatsapp || '';
          fbIn.value = profile.facebook_link || '';
          bankAccIn.value = profile.payout_operator === 'bank' ? (profile.payout_number || '') : '';
          bankDetailsIn.value = profile.payout_operator === 'bank' ? (profile.payout_details || '') : '';
          renderInfo();
          if (typeof updateBrandSubline === 'function') updateBrandSubline();
          modal.close();
          toast('প্রোফাইল আপডেট হয়েছে ✓');
        } catch (err) {
          formFeedbackEl.show(errText(err, 'প্রোফাইল সংরক্ষণ করা যায়নি'));
        } finally {
          saveState.idle();
        }
      });


      var card = h('div', { class:'modal-card registration-modal', role:'dialog', 'aria-modal':'true' },
        h('button', { type:'button', class:'modal-close', 'aria-label':'বন্ধ করুন', text:'✕', onclick: function () { modal.close(); } }),
        h('h3', { text:'প্রোফাইল তথ্য সম্পাদনা' }),
        profileForm);
      /* ড্যাশবোর্ডের রেজিস্ট্রেশন মডালের মতোই সেন্টারড কার্ড; বন্ধে intl-tel-input ধ্বংস হয় */
      var modal = openCenteredModal(card, {
        backdropClass:'registration-backdrop',
        lockScroll:true,
        onClose: function () {
          if (phoneCtrl) phoneCtrl.destroy();
          if (waCtrl) waCtrl.destroy();
          if (payCtrl) payCtrl.destroy();
        }
      });
      closeBtn.onclick = modal.close;
      var first = modal.host.querySelector('input, select');
      if (first) { try { first.focus(); } catch (e) {} }
      /* ইনপুট DOM-এ যুক্ত হওয়ার পরেই intl-tel-input চালু */
      if (window.PhoneInput && PhoneInput.ensureAssets) {
        PhoneInput.ensureAssets().then(function (ok) {
          if (ok && modal.host.classList.contains('open')) initPhoneInputs();
        });
      } else {
        initPhoneInputs();
      }
    }


      /* ---------- পাসওয়ার্ড পরিবর্তন (ইমেইল OTP যাচাই সহ) ---------- */
      var pwdFeedback = formFeedback();
      var pwd1 = h('input', {
        class:'text-input', type:'password', maxlength:'72', autocomplete:'new-password',
        placeholder:'কমপক্ষে ৮ অক্ষর'
      });
      var pwd2 = h('input', {
        class:'text-input', type:'password', maxlength:'72', autocomplete:'new-password',
        placeholder:'আবার লিখুন'
      });
      var otpInput = h('input', {
        class:'text-input', type:'text', inputmode:'numeric', maxlength:'10', autocomplete:'one-time-code',
        placeholder:'ইমেইলে পাঠানো কোড'
      });
      var otpNote = h('p', { class:'profile-form-help' });
      var otpBox = h('div', { class:'profile-otp-box', hidden:'' },
        otpNote,
        formField('ইমেইলে পাঠানো যাচাইকরণ কোড (OTP)', otpInput),
        formField('নতুন পাসওয়ার্ড', pwd1),
        formField('নতুন পাসওয়ার্ড নিশ্চিত করুন', pwd2));
      var sendLabel = h('span', { text:'ইমেইলে OTP পাঠান' });
      var sendBtn = h('button', { type:'button', class:'btn ghost' }, ico('mail'), sendLabel);
      var pwdLabel = h('span', { text:'যাচাই করে পাসওয়ার্ড পরিবর্তন করুন' });
      var pwdBtn = h('button', { type:'submit', class:'btn' }, ico('lock'), pwdLabel);
      var pwdState = buttonState(pwdBtn, 'যাচাই করে পাসওয়ার্ড পরিবর্তন করুন', function (t) { pwdLabel.textContent = t; });
      var otpSent = false, otpVerified = false, resendTimer = null, resendUntil = 0;
      var sendIdle = 'ইমেইলে OTP পাঠান';
      function paintSend(label, disabled) {
        sendLabel.textContent = label;
        sendBtn.disabled = !!disabled;
      }
      function startResendCooldown(sec) {
        resendUntil = Date.now() + sec * 1000;
        if (resendTimer) clearInterval(resendTimer);
        function tick() {
          var left = Math.ceil((resendUntil - Date.now()) / 1000);
          if (left <= 0) {
            clearInterval(resendTimer);
            resendTimer = null;
            paintSend(otpSent ? 'আবার OTP পাঠান' : sendIdle, false);
            return;
          }
          paintSend((otpSent ? 'আবার OTP পাঠান' : 'ইমেইলে OTP পাঠান') + ' (' + enDigits(String(left)) + 's)', true);
        }
        tick();
        resendTimer = setInterval(tick, 1000);
      }
      async function sendOtp() {
        pwdFeedback.clear();
        if (!email) return pwdFeedback.show('আপনার অ্যাকাউন্টে কোনো ইমেইল ঠিকানা নেই।');
        paintSend('কোড পাঠানো হচ্ছে…', true);
        try {
          var r = await sb.auth.signInWithOtp({ email: email, options: { shouldCreateUser: false } });
          if (r.error) throw r.error;
          otpSent = true;
          otpVerified = false;
          otpBox.hidden = false;
          otpInput.value = '';
          pwd1.value = '';
          pwd2.value = '';
          otpNote.textContent = 'আপনার ইমেইলে (' + email + ') যাচাইকরণ কোড পাঠানো হয়েছে। কোডটি যাচাই হলেই নতুন পাসওয়ার্ড সংরক্ষিত হবে।';
          startResendCooldown(60);
          try { otpInput.focus(); } catch (e) {}
          toast('ইমেইলে OTP কোড পাঠানো হয়েছে');
        } catch (err) {
          pwdFeedback.show(profileAuthMessage(err, 'কোড পাঠানো যায়নি — আবার চেষ্টা করুন।'));
          paintSend(otpSent ? 'আবার OTP পাঠান' : sendIdle, false);
        }
      }
      sendBtn.addEventListener('click', function () {
        if (sendBtn.disabled) return;
        sendOtp();
      });
      var pwdForm = h('form', { autocomplete:'off', novalidate:'' },
        pwdFeedback.el,
        h('p', { class:'profile-form-help', text:'পাসওয়ার্ড পরিবর্তনের আগে আপনার ইমেইলে (' + (email || '—') + ') পাঠানো OTP কোড দিয়ে যাচাই সম্পন্ন করতে হবে।' }),
        h('div', { class:'profile-actions profile-actions-start' }, sendBtn),
        otpBox,
        h('div', { class:'profile-actions profile-pwd-actions' }, pwdBtn),
        h('p', { class:'profile-note', text:'নতুন পাসওয়ার্ড কমপক্ষে ৮ অক্ষরের হতে হবে। পরিবর্তনের পর নতুন পাসওয়ার্ড দিয়েই লগইন করতে হবে।' }));
      pwdForm.addEventListener('submit', async function (ev) {
        ev.preventDefault();
        pwdFeedback.clear();
        if (!otpSent) return pwdFeedback.show('আগে ইমেইলে OTP পাঠিয়ে তা যাচাই করুন।', sendBtn);
        var code = cleanText(otpInput.value).replace(/\s+/g, '');
        if (!otpVerified && !/^[0-9]{6,10}$/.test(code)) {
          return pwdFeedback.show('ইমেইলে পাঠানো ৬–১০ ডিজিটের যাচাইকরণ কোড লিখুন।', otpInput);
        }
        var p1 = pwd1.value, p2 = pwd2.value;
        if (!p1 || p1.length < 8) return pwdFeedback.show('পাসওয়ার্ড কমপক্ষে ৮ অক্ষরের হতে হবে।', pwd1);
        if (p1 !== p2) return pwdFeedback.show('দুটি পাসওয়ার্ড মিলছে না।', pwd2);
        pwdState.busy(otpVerified ? 'পরিবর্তন হচ্ছে…' : 'যাচাই ও পরিবর্তন হচ্ছে…');
        try {
          if (!otpVerified) {
            var vr = await sb.auth.verifyOtp({ email: email, token: code, type: 'email' });
            if (vr.error) throw vr.error;
            if (!vr.data || !vr.data.session) {
              throw new Error('ইমেইল যাচাই সম্পন্ন হয়নি — আবার কোড পাঠান।');
            }
            otpVerified = true;
          }
          var ur = await sb.auth.updateUser({ password: p1 });
          if (ur.error) throw ur.error;
          pwd1.value = '';
          pwd2.value = '';
          otpInput.value = '';
          otpSent = false;
          otpVerified = false;
          otpBox.hidden = true;
          if (resendTimer) { clearInterval(resendTimer); resendTimer = null; }
          paintSend(sendIdle, false);
          toast('পাসওয়ার্ড পরিবর্তন হয়েছে ✓');
        } catch (err) {
          pwdFeedback.show(profileAuthMessage(err, 'পাসওয়ার্ড পরিবর্তন করা যায়নি'));
        } finally {
          pwdState.idle();
        }
      });
      page.appendChild(h('section', { class:'card' },
        h('div', { class:'section' },
          h('div', { class:'section-head' }, h('h2', { text:'পাসওয়ার্ড পরিবর্তন (OTP যাচাই)' }))),
        h('div', { class:'profile-form-section' }, pwdForm)));

      /* ---------- মার্কেটিং তথ্য (থাকলে) ---------- */
      if (isMarketingRole() || marketing) {
        var mktBox = h('div', { class:'profile-info profile-info-grid' });
        if (marketing) {
          var leader = marketing.leader_id ? memberById(marketing.leader_id) : null;
          mktBox.appendChild(infoRow('মার্কেটিং ভূমিকা', marketing.role_kind === 'leader' ? 'মার্কেটিং লিডার' : 'মার্কেটিং মেম্বার'));
          mktBox.appendChild(infoRow('রেফারেল কোড', marketing.referral_code));
          mktBox.appendChild(infoRow('কমিশন শতাংশ', bnDigits(String(Number(marketing.commission_percent) || 0)) + '%'));
          mktBox.appendChild(infoRow('লিডার', leader && leader.full_name ? leader.full_name : '—'));
        } else {
          mktBox.appendChild(h('p', { class:'profile-note', text:'মার্কেটিং প্রোফাইল এখনো সেটআপ হয়নি — Admin প্যানেল থেকে সেট করা হবে।' }));
        }
        page.appendChild(h('section', { class:'card' },
          h('div', { class:'section' },
            h('div', { class:'section-head' }, h('h2', { text:'মার্কেটিং তথ্য' }))),
          h('div', { class:'profile-form-section' },
            mktBox,
            h('p', { class:'profile-note', style:'margin-top:12px', text:'রেফারেল কোড, কমিশন ও টাকা উত্তোলন Admin নিয়ন্ত্রিত — বিস্তারিত “মার্কেটিং” পেজে দেখুন।'
              + (showIncome && marketing ? ' আপনার মার্কেটিং কমিশন “আপনার আয়” ও ব্যালেন্সে যোগ হয়।' : '') }))));
      }
      /* উস্তাজার মার্কেটিং প্রোফাইল না থাকলেও কিছু দেখানোর নেই; মার্কেটিং পেজে গেলে কোড তৈরি হয় */
    })();
  }

window.AttendanceFeatureViews.profile = viewProfile;
