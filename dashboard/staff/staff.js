window.AttendanceFeatureViews = window.AttendanceFeatureViews || {};
  /* ============================================================
     VIEW — স্টাফ (শুধু Admin)
     স্টাফদের প্রোফাইল/রেজিস্ট্রেশন তালিকা: অনুমোদন, তথ্য সম্পাদনা ও মুছে ফেলা।
     প্রোফাইল ডাটা staff_profiles; লিংকড সদস্য memberships (role = staff)।
     উস্তাজা রেজিস্ট্রেশন/প্রোফাইল সম্পূর্ণ আলাদা (ustaza_profiles)।
     ============================================================ */
  function viewStaff(main, token) {
    if (!isAdmin()) { go('dashboard'); return; }

    var seq = 0;
    var profiles = [];
    main.appendChild(band('স্টাফ',
      h('p', { style:'margin:0;color:var(--band-soft)', text:'স্টাফদের রেজিস্ট্রেশন অনুমোদন করুন, তথ্য সম্পাদনা করুন ও প্রয়োজন হলে মুছে ফেলুন (শুধু Admin)।' })));
    var body = h('div', { class:'content list-page' });
    main.appendChild(body);

    /* তালিকার সারিতে বিস্তারিত দেখানো হয় না — শুধু 👁 (View) মোডালে দেখা যায়। */
    function staffComplete(p) {
      return !!(p && p.full_name && p.designation && p.education && p.phone && p.whatsapp
        && p.upazila && p.district);
    }
    function profileOf(userId) {
      return profiles.filter(function (p) { return p.user_id && p.user_id === userId; })[0] || null;
    }

    async function refresh() {
      var my = ++seq;
      body.textContent = '';
      body.appendChild(loader());
      try {
        await loadMembers();
        var uz = await sb.from('staff_profiles').select('*')
          
          .order('created_at', { ascending: false });
        if (uz.error) throw uz.error;
        profiles = Array.isArray(uz.data) ? uz.data : [];
      } catch (e) {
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
      var memberUserIds = {};
      S.members.forEach(function (m) { memberUserIds[m.user_id] = true; });
      var staffMembers = S.members.filter(function (m) { return m.role === 'staff'; });
      var standalone = profiles.filter(function (p) { return !p.user_id || !memberUserIds[p.user_id]; });
      var rows = staffMembers.map(function (m) {
        return { member: m, profile: profileOf(m.user_id) };
      }).concat(standalone.map(function (p) {
        return { member: null, profile: p };
      }));
      rows.sort(function (a, b) {
        var at = (a.profile && a.profile.created_at) || (a.member && a.member.joined_at) || '';
        var bt = (b.profile && b.profile.created_at) || (b.member && b.member.joined_at) || '';
        return bt < at ? -1 : bt > at ? 1 : 0;
      });
      var pendingCount = rows.filter(function (r) { return r.profile && !r.profile.approved; }).length;

      var regLink;
      try { regLink = new URL('staff-register/', document.baseURI).href; } catch (e) { regLink = '../staff-register/'; }

      var card = h('section', { class:'card' },
        h('div', { class:'section' },
          h('div', { class:'section-head' },
            h('h2', {}, 'স্টাফ তালিকা ', h('span', { class:'count', text: bnDigits(String(rows.length)) })),
            h('a', {
              class:'btn ghost small', href:regLink, target:'_blank', rel:'noopener noreferrer',
              title:'স্টাফ রেজিস্ট্রেশন ফর্ম নতুন ট্যাবে খুলুন'
            }, ico('link'), 'স্টাফ রেজিস্ট্রেশন ফর্ম')),
          h('p', { class:'hint', style:'margin:0', text: pendingCount
            ? ('অনুমোদনের অপেক্ষায় ' + bnDigits(String(pendingCount)) + 'টি প্রোফাইল আছে। অনুমোদন করলে সবুজ ব্যাজ দেখানো হবে।')
            : 'সব স্টাফ প্রোফাইল অনুমোদিত। তথ্য সম্পাদনা করতে Edit এবং মুছতে Delete ব্যবহার করুন।' })));

      var list = h('div', { class:'section' });
      if (!rows.length) {
        list.appendChild(h('p', { class:'hint', style:'margin:0', text:'এখনো কোনো স্টাফ নেই।' }));
      }

      rows.forEach(function (row) {
        var m = row.member;
        var p = row.profile;
        var isLinked = !!m;
        var name = (p && p.full_name) || (m && m.full_name) || 'স্টাফ';
        var mainBox = h('div', { class:'member-main' },
          h('b', { text: name }),
          h('small', { text: (isLinked ? 'সদস্য · যোগদান: ' : 'রেজিস্ট্রেশন: ')
            + bnDigits(fmtTime(isLinked ? m.joined_at : p.created_at)) }));
        if (p && p.designation) {
          mainBox.appendChild(h('small', { text: p.designation }));
        }
        if (p) {
          if (!staffComplete(p)) {
            mainBox.appendChild(h('small', { class:'record-empty-note', style:'margin-top:2px', text:'প্রোফাইল অসম্পূর্ণ — Edit থেকে তথ্য পূরণ করুন।' }));
          }
        } else {
          mainBox.appendChild(h('small', { class:'record-empty-note', style:'margin-top:2px', text:'স্টাফ প্রোফাইল নেই — Edit থেকে তথ্য যোগ করুন।' }));
        }

        var badges = [];
        if (p) {
          badges.push(h('span', { class:'badge ' + (p.approved ? 'green' : 'amber'), text: p.approved ? 'অনুমোদিত' : 'অপেক্ষমাণ' }));
        } else {
          badges.push(h('span', { class:'badge gray', text:'প্রোফাইল নেই' }));
        }
        if (!isLinked) badges.push(h('span', { class:'badge gray', text:'অ্যাকাউন্ট নেই' }));

        var actions = [];
        if (p && !p.approved) {
          actions.push(h('button', {
            type:'button', class:'btn ghost small',
            title:'প্রোফাইল অনুমোদন করুন', 'aria-label': name + '-এর প্রোফাইল অনুমোদন করুন',
            onclick: function () { approveProfile(p, name); }
          }, ico('tick'), ' অনুমোদন'));
        }
        actions.push(h('button', {
          type:'button', class:'stu-action action-eye', title:'স্টাফের তথ্য দেখুন',
          'aria-label': name + '-এর তথ্য দেখুন',
          onclick: function () { openStaffView(row, name); }
        }, ico('eye')));
        actions.push(h('button', {
          type:'button', class:'stu-action action-edit', title:'তথ্য সম্পাদনা',
          'aria-label': name + '-এর তথ্য সম্পাদনা করুন',
          onclick: function () { openStaffForm(m, p); }
        }, ico('edit')));
        actions.push(h('button', {
          type:'button', class:'btn action-delete small', title:'মুছে ফেলুন',
          'aria-label': name + ' মুছে ফেলুন',
          onclick: function () { deleteStaff(row, name); }
        }, ico('trash')));

        list.appendChild(h('div', { class:'member record-row' },
          mainBox,
          h('div', { class:'record-actions' },
            h('div', { class:'record-summary' }, badges),
            h('div', { style:'display:flex;gap:4px' }, actions))));
      });
      card.appendChild(list);
      body.appendChild(card);
    }

    function approveProfile(p, name) {
      confirmBox('"' + name + '"-এর প্রোফাইল অনুমোদন করবেন?', 'হ্যাঁ, অনুমোদন করুন', async function () {
        try {
          var r = await sb.rpc('admin_set_staff_approved', { p_id: p.id, p_approved: true });
          if (r.error) throw r.error;
          toast('স্টাফের প্রোফাইল অনুমোদিত হয়েছে — এখন তিনি লগইন করে ড্যাশবোর্ডে ঢুকতে পারবেন');
          refresh();
        } catch (e) { toastError(e); }
      });
    }

    function deleteStaff(row, name) {
      var msg = row.member
        ? '"' + name + '" কে প্রতিষ্ঠান থেকে সরিয়ে ফেলবেন? তার স্টাফ প্রোফাইল (থাকলে) ও সদস্যপদ স্থায়ীভাবে মুছে যাবে।'
        : '"' + name + '"-এর স্টাফ রেজিস্ট্রেশন স্থায়ীভাবে মুছে ফেলবেন? এটি আর ফিরে আসবে না।';
      confirmBox(msg, 'হ্যাঁ, মুছুন', async function () {
        try {
          if (row.profile) {
            var r = await sb.rpc('admin_delete_staff', { p_id: row.profile.id });
            if (r.error) throw r.error;
          }
          if (row.member) {
            var d = await sb.from('memberships').delete()
              .eq('user_id', row.member.user_id);
            if (d.error) throw d.error;
          }
          toast(row.member ? 'স্টাফ ও সদস্যপদ মুছে ফেলা হয়েছে' : 'স্টাফ রেজিস্ট্রেশন মুছে ফেলা হয়েছে');
          refresh();
        } catch (e) { toastError(e); }
      });
    }

    /* View — স্টাফের সব তথ্য read-only রেজিস্ট্রেশন-স্টাইল মোডালে */
    function openStaffView(row, name) {
      var m = row.member;
      var p = row.profile;
      function val(v) { return (v == null || String(v).trim() === '') ? '—' : String(v); }
      function detailRow(label, value) {
        var content = value && value.nodeType ? value : h('b', { text: val(value) });
        return h('div', { class:'record-view-row' }, h('span', { text:label }), h('span', { class:'record-view-val' }, content));
      }
      function copyableNumber(value) {
        var v = String(value == null ? '' : value).trim();
        if (!v) return '';
        return h('button', {
          type:'button', class:'record-copy-btn', title:'কপি করতে ক্লিক করুন',
          'aria-label': v + ' কপি করুন',
          onclick: function () { copyText(v); }
        }, h('b', { text: v }), ico('copy'));
      }
      var statusNode = p
        ? h('span', { class:'badge ' + (p.approved ? 'green' : 'amber'), text: p.approved ? 'অনুমোদিত' : 'অপেক্ষমাণ' })
        : h('span', { class:'badge gray', text:'প্রোফাইল নেই' });
      var rows = [
        detailRow('পূর্ণ নাম', (p && p.full_name) || (m && m.full_name) || name),
        detailRow('পদবি / ভূমিকা', p && p.designation),
        detailRow('ইমেইল', p && p.email),
        detailRow('স্ট্যাটাস', statusNode),
        detailRow(m ? 'যোগদানের সময়' : 'রেজিস্ট্রেশনের সময়',
          bnDigits(fmtTime(m ? m.joined_at : (p && p.created_at)))),
        detailRow('শিক্ষাগত যোগ্যতা', p && p.education),
        detailRow('মোবাইল নাম্বার', p && p.phone ? contactTelLink(p.phone) : ''),
        detailRow('WhatsApp নাম্বার', p && p.whatsapp ? contactWhatsAppLink(p.whatsapp) : ''),
        detailRow('জেলা', p && p.district),
        detailRow('উপজেলা', p && p.upazila)
      ];
      var closeBtn = h('button', { type:'button', class:'btn small', text:'বন্ধ করুন' });
      var card = h('div', { class:'modal-card registration-modal', role:'dialog', 'aria-modal':'true' },
        h('button', { type:'button', class:'modal-close', 'aria-label':'বন্ধ করুন', text:'×', onclick: function () { modal.close(); } }),
        h('h3', { text:'স্টাফের তথ্য' }),
        h('div', { class:'registration-modal-body' }, h('div', { class:'record-view-list' }, rows)),
        h('div', { class:'modal-actions' }, closeBtn));
      var modal = openCenteredModal(card, { backdropClass:'registration-backdrop', lockScroll:true });
      closeBtn.onclick = modal.close;
    }

    /* স্টাফের প্রোফাইল সম্পাদনা (+ Admin designation) */
    function openStaffForm(member, profile) {
      var linkedUser = member ? member.user_id : (profile ? profile.user_id : null);
      var feedback = formFeedback();
      var nameIn = h('input', { class:'text-input', type:'text', maxlength:'120', autocomplete:'off', placeholder:'NID/BRC অনুযায়ী পূর্ণ নাম', value: (profile && profile.full_name) || (member && member.full_name) || '' });
      var desigIn = h('input', { class:'text-input', type:'text', maxlength:'100', autocomplete:'off', placeholder:'যেমন: উস্তাজা (শিক্ষক), অফিস স্টাফ', value: (profile && profile.designation) || '' });
      var eduIn = h('input', { class:'text-input', type:'text', maxlength:'200', autocomplete:'off', placeholder:'যেমন: স্নাতক (আলিমা), হাফিজা, তাজবীদ কোর্স', value: (profile && profile.education) || '' });
      var phoneIn = h('input', { class:'text-input', type:'tel', inputmode:'numeric', maxlength:'20', autocomplete:'off', placeholder:'01XXXXXXXXX', value: (profile && profile.phone) || '' });
      var waIn = h('input', { class:'text-input', type:'tel', inputmode:'numeric', maxlength:'20', autocomplete:'off', placeholder:'01XXXXXXXXX', value: (profile && profile.whatsapp) || '' });

      /* জেলা/উপজেলা — শেয়ার্ড BDGeo.searchPair কম্পোনেন্ট */
      var geoNote = h('p', { class:'profile-form-help', hidden:'', style:'margin:0 0 8px;color:var(--warn);font-size:.86rem', text:'জেলা/উপজেলার তালিকা লোড করা যায়নি — ইন্টারনেট সংযোগ দেখে আবার চেষ্টা করুন।' });
      var geoPair = null;
      var geoReady = false;
      if (window.BDGeo && typeof window.BDGeo.searchPair === 'function') {
        geoPair = window.BDGeo.searchPair({
          district: (profile && profile.district) || '',
          upazila: (profile && profile.upazila) || ''
        });
        geoPair.ready.then(function () { geoReady = true; }).catch(function () { geoNote.hidden = false; });
      } else {
        geoNote.hidden = false;
      }
      var districtField = geoPair ? geoPair.district : {
        el: h('input', { class:'text-input', type:'text', value: (profile && profile.district) || '', disabled:'' }),
        getValue: function () { return (profile && profile.district) || ''; }
      };
      var upazilaField = geoPair ? geoPair.upazila : {
        el: h('input', { class:'text-input', type:'text', value: (profile && profile.upazila) || '', disabled:'' }),
        getValue: function () { return (profile && profile.upazila) || ''; }
      };

      var adminChk = null;
      var adminRow = null;
      if (member && (member.role === 'ustaza' || member.role === 'staff')) {
        adminChk = h('input', { type:'checkbox', id:'stMakeAdmin' });
        adminRow = h('label', { for:'stMakeAdmin', style:'display:flex;gap:8px;align-items:flex-start;margin:4px 0 12px;font-size:.9rem;font-weight:700' },
          adminChk,
          h('span', {}, 'এই স্টাফকে Admin হিসেবে designate করুন',
            h('small', { class:'hint', style:'display:block;font-weight: 300;margin-top:2px', text:'টিক দিলে সদস্যের রোল admin হয়ে যাবে এবং সে Admin প্যানেলের সব ক্ষমতা পাবে।' })));
      } else if (!linkedUser) {
        adminRow = h('p', { class:'hint', style:'margin:4px 0 12px', text:'অ্যাকাউন্ট নেই — Admin হিসেবে designate করতে আগে অ্যাকাউন্ট তৈরি হতে হবে।' });
      }

      var phoneCtrl = null, waCtrl = null;
      function initIntlInputs() {
        if (!window.PhoneInput || typeof window.intlTelInput !== 'function') return;
        try {
          phoneCtrl = PhoneInput.attach(phoneIn, { fullscreenPopup:true, placeholderFallback:'01XXXXXXXXX', initialCountry:'bd' });
          waCtrl = PhoneInput.attach(waIn, { fullscreenPopup:true, placeholderFallback:'01XXXXXXXXX', initialCountry:'bd' });
        } catch (e) { phoneCtrl = waCtrl = null; }
      }
      function validPhone(ctrl, input) {
        if (!input) return false;
        var raw = input.value.trim();
        if (!raw) return false;
        if (window.PhoneInput && typeof PhoneInput.prepare === 'function') PhoneInput.prepare(input);
        raw = input.value.trim();
        if (!raw) return false;
        if (window.PhoneInput && typeof PhoneInput.isValidPhone === 'function') {
          return PhoneInput.isValidPhone(ctrl && ctrl.iti, !!(ctrl && ctrl.ready), raw);
        }
        var d = (window.PhoneInput ? PhoneInput.normalizeDigits(raw) : raw.replace(/[^0-9]/g, ''));
        return d.length >= 6 && d.length <= 15;
      }
      function phoneOut(ctrl, input) {
        if (!input) return '';
        if (window.PhoneInput && typeof PhoneInput.storagePhone === 'function') {
          return PhoneInput.storagePhone(ctrl && ctrl.iti, input);
        }
        if (window.PhoneInput && ctrl && ctrl.iti) return PhoneInput.number(ctrl.iti) || input.value.trim();
        return input.value.trim();
      }

      var saveBtn = h('button', { type:'submit', class:'btn small', text:'সংরক্ষণ করুন' });
      var saveState = buttonState(saveBtn);
      var closeBtn = h('button', { type:'button', class:'btn small ghost', text:'বন্ধ করুন' });

      var form = h('form', { class:'registration-modal-form', autocomplete:'off', novalidate:'' },
        h('div', { class:'registration-modal-body' },
          feedback.el,
          formField('পূর্ণ নাম (NID/BRC অনুযায়ী)', nameIn),
          formField('পদবি / ভূমিকা', desigIn),
          formField('শিক্ষাগত যোগ্যতা', eduIn),
          formField('মোবাইল নাম্বার', phoneIn),
          formField('WhatsApp নাম্বার', waIn),
          formField('জেলা', districtField.el),
          formField('উপজেলা', upazilaField.el),
          geoNote,
          adminRow),
        h('div', { class:'modal-actions' }, closeBtn, saveBtn));

      form.addEventListener('submit', async function (e) {
        e.preventDefault();
        feedback.clear();
        if (window.PhoneInput && PhoneInput.ensureAssets) {
          try {
            await PhoneInput.ensureAssets();
            await PhoneInput.waitForUtils(phoneCtrl && phoneCtrl.iti);
            await PhoneInput.waitForUtils(waCtrl && waCtrl.iti);
          } catch (err) {}
        }
        if (geoPair && !geoReady) {
          try { await geoPair.ready; } catch (err) {}
        }
        var name = cleanText(nameIn.value);
        var desig = cleanText(desigIn.value);
        var edu = cleanText(eduIn.value);
        var upazila = cleanText(upazilaField.getValue());
        var district = cleanText(districtField.getValue());

        if (name.length < 2) return feedback.show('পূর্ণ নাম লিখুন (কমপক্ষে ২ অক্ষর)।', nameIn);
        if (!desig) return feedback.show('পদবি / ভূমিকা লিখুন।', desigIn);
        if (!edu) return feedback.show('শিক্ষাগত যোগ্যতা লিখুন।', eduIn);
        if (!validPhone(phoneCtrl, phoneIn)) return feedback.show('সঠিক মোবাইল নাম্বার দিন (যেমন: 01712345678 বা +971501234567)।', phoneIn);
        if (!validPhone(waCtrl, waIn)) return feedback.show('সঠিক WhatsApp নাম্বার দিন (যেমন: 01712345678 বা +971501234567)।', waIn);
        if (!district) return feedback.show('জেলা নির্বাচন করুন।', districtField.el);
        if (!upazila) return feedback.show('উপজেলা নির্বাচন করুন।', upazilaField.el);

        saveState.busy('সংরক্ষণ হচ্ছে…');
        try {
          var res = await sb.rpc('admin_save_staff', {
            p_id: profile ? profile.id : null,
            p_user_id: linkedUser,
            p_full_name: name,
            p_designation: desig,
            p_education: edu,
            p_phone: phoneOut(phoneCtrl, phoneIn),
            p_whatsapp: phoneOut(waCtrl, waIn),
            p_upazila: upazila,
            p_district: district,
            p_make_admin: !!(adminChk && adminChk.checked)
          });
          if (res.error) throw res.error;
          modal.close();
          toast('স্টাফের তথ্য সংরক্ষণ হয়েছে');
          refresh();
        } catch (err) {
          feedback.show(errText(err, 'সংরক্ষণ করা যায়নি'));
          saveState.idle();
        }
      });

      var card = h('div', { class:'modal-card registration-modal', role:'dialog', 'aria-modal':'true' },
        h('button', { type:'button', class:'modal-close', 'aria-label':'বন্ধ করুন', text:'×', onclick: function () { modal.close(); } }),
        h('h3', { text:'স্টাফ সম্পাদনা' }),
        form);
      var modal = openCenteredModal(card, {
        backdropClass:'registration-backdrop',
        lockScroll:true,
        onClose: function () {
          if (phoneCtrl) phoneCtrl.destroy();
          if (waCtrl) waCtrl.destroy();
        }
      });
      closeBtn.onclick = modal.close;
      var first = modal.host.querySelector('input, select');
      if (first) { try { first.focus(); } catch (e) {} }
      if (window.PhoneInput && PhoneInput.ensureAssets) {
        PhoneInput.ensureAssets().then(function (ok) {
          if (ok && modal.host.classList.contains('open')) initIntlInputs();
        });
      }
    }

    refresh();
  }

window.AttendanceFeatureViews.staff = viewStaff;
