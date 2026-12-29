window.AttendanceFeatureViews = window.AttendanceFeatureViews || {};
  /* ============================================================
     VIEW — মার্কেটিং মেম্বার (রেজিস্ট্রেশন তালিকা ও তথ্য সম্পাদনা)
     পাবলিক ফর্ম (marketing-register/) থেকে marketing_members টেবিলে জমা
     হওয়া তথ্য; শুধু admin দেখতে ও সম্পাদনা করতে পারে (RLS + RPC)।
     ============================================================ */
  function viewMarketingMembers(main, token) {
    if (!isAdmin()) { go('dashboard'); return; }
    var T = S.mm || (S.mm = { q: '' });
    /* নোটিফিকেশন থেকে এলে q (ফোন) / section=requests প্রয়োগ */
    var rp = takeRouteParams('marketing-members');
    if (rp.q) T.q = rp.q;
    var focusRequests = rp.section === 'requests';

    main.appendChild(band('মার্কেটিং মেম্বার',
      h('p', { style:'margin:0;color:var(--band-soft)', text:'মার্কেটিং রেজিস্ট্রেশন ফর্মে জমা হওয়া সদস্যদের তালিকা — বিস্তারিত দেখতে চোখের আইকনে চাপুন, Edit থেকে তথ্য সম্পাদনা করুন ও মুছতে Delete ব্যবহার করুন।' })));

    var content = h('div', { class:'content list-page' });
    main.appendChild(content);

    var listBox = h('div');
    var countEl = h('span', { class:'count', text:'…' });
    var search = searchInput({
      placeholder:'নাম, ইমেইল, ফোন, উপজেলা বা জেলা দিয়ে খুঁজুন',
      value: T.q,
      onInput: function (v) { T.q = v; renderList(); }
    });

    var formLink;
    try { formLink = new URL('marketing-register/', document.baseURI).href; } catch (e) { formLink = '../marketing-register/'; }

    var reqBox = h('div');
    var reqCountEl = h('span', { class:'count', text:'…' });
    var reqCard = h('section', { class:'card' },
      h('div', { class:'section' },
        h('h2', {}, 'উত্তোলনের অনুরোধ ', reqCountEl),
        h('p', { class:'hint', style:'margin:0', text:'মার্কেটিং সদস্যদের জমা দেওয়া উত্তোলনের অনুরোধ — অনুমোদন করলে তা প্রদত্ত উত্তোলন হিসেবে যোগ হবে, প্রত্যাখ্যান করলে বাতিল হবে।' })),
      h('div', { class:'section' }, reqBox));
    content.appendChild(reqCard);

    var card = h('section', { class:'card' },
      h('div', { class:'section' },
        h('div', { class:'section-head' },
          h('h2', {}, 'মার্কেটিং মেম্বার তালিকা ', countEl),
          h('a', {
            class:'btn ghost small', href: formLink, target:'_blank', rel:'noopener noreferrer',
            title:'মার্কেটিং রেজিস্ট্রেশন ফর্ম খুলুন'
          }, ico('link'), 'রেজিস্ট্রেশন ফর্ম')),
        h('p', { class:'hint', style:'margin:0', text:'মার্কেটিং রেজিস্ট্রেশন ফর্মে জমা হওয়া সদস্যদের তালিকা — বিস্তারিত দেখতে চোখের আইকনে চাপুন, Edit থেকে তথ্য সম্পাদনা করুন ও মুছতে Delete ব্যবহার করুন।' }),
        h('div', { style:'margin-top:10px' }, search)),
      h('div', { class:'section' }, listBox));
    content.appendChild(card);
    if (focusRequests) {
      setTimeout(function () {
        try { if (reqCard.scrollIntoView) reqCard.scrollIntoView({ behavior:'smooth', block:'start' }); } catch (e) {}
      }, 350);
    }

    var rows = [];
    var profiles = [];
    var withdrawalRequests = [];
    var loaded = false;

    function renderRequests() {
      reqCountEl.textContent = bnDigits(String(withdrawalRequests.length));
      reqBox.textContent = '';
      if (!withdrawalRequests.length) {
        reqBox.appendChild(emptyState('এখনো কোনো উত্তোলনের অনুরোধ জমা হয়নি।'));
        return;
      }
      var statusMap = {
        pending: { text:'অপেক্ষমাণ', cls:'amber' },
        approved: { text:'অনুমোদিত', cls:'green' },
        rejected: { text:'প্রত্যাখ্যাত', cls:'gray' }
      };
      withdrawalRequests.forEach(function (q) {
        var st = statusMap[q.status] || { text:q.status || '—', cls:'gray' };
        var actions = [];
        if (q.status === 'pending') {
          actions.push(h('button', {
            type:'button', class:'btn small', title:'উত্তোলনের অনুরোধ অনুমোদন করুন',
            onclick: function () { processRequest(q, 'approve'); }
          }, ico('tick'), 'অনুমোদন'));
          actions.push(h('button', {
            type:'button', class:'btn action-delete small', title:'উত্তোলনের অনুরোধ প্রত্যাখ্যান করুন',
            onclick: function () { processRequest(q, 'reject'); }
          }, ico('trash'), 'প্রত্যাখ্যান'));
        }
        reqBox.appendChild(h('div', { class:'member record-row' },
          h('div', { class:'member-main' },
            h('b', { text:(q.name || '-') + ' — ' + bnDigits(String(Math.round((Number(q.amount) || 0) * 100) / 100)) + ' টাকা' }),
            h('small', { text:'কোড: ' + (q.referral_code || '—') + ' · ' + bnDigits(fmtTime(q.created_at))
              + (q.note ? (' · ' + q.note) : '')
              + (q.admin_note ? (' · admin: ' + q.admin_note) : '') })),
          h('div', { class:'record-actions' },
            h('div', { class:'record-summary' }, h('span', { class:'badge ' + st.cls, text: st.text })),
            h('div', { style:'display:flex;gap:4px' }, actions))));
      });
    }

    function processRequest(q, action) {
      var label = action === 'approve' ? 'অনুমোদন' : 'প্রত্যাখ্যান';
      confirmBox('"' + (q.name || '') + '"-এর ' + bnDigits(String(Math.round((Number(q.amount) || 0) * 100) / 100))
        + ' টাকার উত্তোলনের অনুরোধ ' + label + ' করবেন?', 'হ্যাঁ, ' + label, async function () {
        try {
          var res = await sb.rpc('admin_process_marketing_withdrawal_request', {
            p_id: q.id, p_action: action, p_admin_note: ''
          });
          if (res.error) throw res.error;
          toast('অনুরোধ ' + label + ' করা হয়েছে ✓');
          loadRows();
        } catch (e) { toastError(e); }
      });
    }

    function profileOfUser(uid) {
      return profiles.filter(function (p) { return p.user_id === uid; })[0] || null;
    }
    function memberName(uid) {
      var m = S.members.filter(function (x) { return x.user_id === uid; })[0];
      return m && m.full_name ? m.full_name : '';
    }
    var MEMBER_ROLE_LABELS = {
      admin: 'Admin', ustaza: 'উস্তাজা', staff: 'স্টাফ',
      'marketing-leader': 'মার্কেটিং লিডার', 'marketing-member': 'মার্কেটিং মেম্বার'
    };
    function membershipLabel(role) { return MEMBER_ROLE_LABELS[role] || 'সদস্য'; }
    function memberRoleOf(uid) {
      var m = S.members.filter(function (x) { return x.user_id === uid; })[0];
      return m ? (m.role || '') : '';
    }
    function marketingRoleLabel(prof) {
      return prof && prof.role_kind === 'leader' ? 'মার্কেটিং লিডার' : 'মার্কেটিং মেম্বার';
    }

    function leaderOptions(profile, excludeUserId, selectedId) {
      var sel = h('select', { class:'sel', 'aria-label':'মার্কেটিং লিডার' });
      sel.appendChild(h('option', { value:'', text:'— লিডার নির্বাচন করুন —' }));
      profiles.filter(function (p) {
        return p.role_kind === 'leader' && p.user_id !== excludeUserId;
      }).forEach(function (p) {
        sel.appendChild(h('option', {
          value:p.user_id,
          text:(memberName(p.user_id) || 'লিডার') + ' — ' + bnDigits(String(Number(p.commission_percent) || 0)) + '%',
          selected: selectedId === p.user_id
        }));
      });
      return sel;
    }

    var OP_LABELS = { bkash:'বিকাশ', nagad:'নগদ', rocket:'রকেট', upay:'উপায়' };

    function opLabel(op) { return OP_LABELS[op] || op || '—'; }

    async function purgeMember(member, closeModal) {
      try {
        var res = await sb.rpc('admin_purge_marketing_member', {
          p_marketing_member_id: member.marketing_member_id || null,
          p_user_id: member.user_id || null,
          p_email: member.email || ''
        });
        if (res.error) throw res.error;
        if (closeModal) closeModal();
        toast('সদস্য সব জায়গা থেকে মুছে ফেলা হয়েছে ✓');
        try { await loadMembers(); } catch (err) {}
        loadRows();
      } catch (err) { toastError(err); }
    }

    function removeMarketingMember(member, closeModal) {
      confirmBox('"' + (member.full_name || roleLabel(member.role)) + '" কে ডাটাবেসের সব জায়গা থেকে স্থায়ীভাবে মুছে ফেলবেন? তার মার্কেটিং প্রোফাইল, সদস্যপদ, উত্তোলনের রেকর্ড ও লগইন অ্যাকাউন্ট মুছে যাবে।', 'হ্যাঁ, মুছুন', async function () {
        await purgeMember(member, closeModal);
      });
    }

    function removeMarketingProfile(member, prof, closeModal) {
      var role = member.membership_role || member.role || '';
      var roleNote = role === 'admin'
        ? ' Admin ভূমিকা অপরিবর্তিত থাকবে।'
        : role === 'ustaza'
          ? ' উস্তাজা ভূমিকা অপরিবর্তিত থাকবে।'
          : ' তার ভূমিকা ustaza হয়ে যাবে।';
      confirmBox('"' + (member.full_name || 'সদস্য') + '" এর মার্কেটিং প্রোফাইল সরিয়ে ফেলবেন?' + roleNote, 'হ্যাঁ, সরান', async function () {
        try {
          var dr = await sb.rpc('admin_delete_marketing_profile', {});
          if (dr.error) throw dr.error;
          if (closeModal) closeModal();
          toast('মার্কেটিং থেকে সরানো হয়েছে');
          try { await loadMembers(); } catch (err) {}
          loadRows();
        } catch (err) { toastError(err); }
      });
    }

    /* রেজিস্ট্রেশন টেবিলে না থাকা মার্কেটিং প্রোফাইল/ভূমিকার সদস্যদেরও তালিকায় দেখানো */
    function combinedRows() {
      var all = rows.slice();
      var seen = {};
      rows.forEach(function (r) { if (r.user_id) seen[r.user_id] = true; });
      function addSynthetic(m, prof) {
        if (!m || !m.user_id || seen[m.user_id]) return;
        seen[m.user_id] = true;
        all.push({
          __synthetic: true,
          id: null,
          user_id: m.user_id,
          full_name: m.full_name || 'মার্কেটিং সদস্য',
          email: '', phone: '', whatsapp: '', social_profile: '', facebook_link: '',
          payout_operator: '', payout_number: '', upazila: '', district: '',
          created_at: m.joined_at, joined_at: m.joined_at,
          membership_role: m.role,
          marketing_profile: prof || null
        });
      }
      /* সব সদস্য — Admin, উস্তাজা ও মার্কেটিং ভূমিকার সবাই এই তালিকায় থাকবে */
      S.members.forEach(function (m) {
        if (m.role) addSynthetic(m, profileOfUser(m.user_id));
      });
      /* প্রোফাইল থাকা কোনো সদস্য উপরের লুপে না পড়লে সেও এখানে দেখা যাবে */
      profiles.forEach(function (prof) {
        if (!prof || !prof.user_id || seen[prof.user_id]) return;
        var m = S.members.filter(function (x) { return x.user_id === prof.user_id; })[0];
        addSynthetic(m, prof);
      });
      return all;
    }

    function renderList() {
      var q = enDigits(T.q).toLowerCase().trim();
      var qDigits = q.replace(/[^0-9]/g, '');
      var all = combinedRows();
      var list = q ? all.filter(function (r) {
        var phoneDigits = enDigits(String(r.phone || '') + ' ' + String(r.whatsapp || '') + ' ' + String(r.payout_number || '')).replace(/[^0-9]/g, '');
        return [r.full_name, r.email, r.social_profile, r.upazila, r.district, r.facebook_link]
          .some(function (v) { return String(v || '').toLowerCase().indexOf(q) !== -1; })
          || (qDigits && phoneDigits.indexOf(qDigits) !== -1);
      }) : all;
      countEl.textContent = bnDigits(String(list.length));
      listBox.textContent = '';

      if (!loaded) { listBox.appendChild(loader('তালিকা লোড হচ্ছে…')); return; }
      if (!all.length) {
        listBox.appendChild(emptyState('এখনো কোনো মার্কেটিং মেম্বার রেজিস্ট্রেশন জমা হয়নি।'));
        return;
      }
      if (!list.length) { listBox.appendChild(emptyState('কেউ পাওয়া যায়নি।')); return; }

      list.forEach(function (r) {
        var mainBox = h('div', { class:'member-main' },
          h('b', { text: r.full_name || '—' }),
          h('small', { text: (r.__synthetic ? 'সদস্য · যোগদান: ' : 'রেজিস্ট্রেশন: ') + bnDigits(fmtTime(r.created_at)) }));

        var prof = profileOfUser(r.user_id);
        var baseRole = r.membership_role || memberRoleOf(r.user_id);
        var pending = !!(r.id && r.approved === false);
        var badges = [];
        if (pending) {
          badges.push(h('span', { class:'badge amber', text:'অপেক্ষমাণ' }));
        }
        if (baseRole === 'admin' || baseRole === 'ustaza') {
          badges.push(h('span', { class:'badge ' + (baseRole === 'admin' ? 'admin' : 'gray'), text: membershipLabel(baseRole) }));
        }
        if (prof) {
          badges.push(h('span', { class:'badge ' + (prof.role_kind === 'leader' ? 'green' : 'gray'), text: marketingRoleLabel(prof) }));
        } else if (baseRole === 'marketing-leader' || baseRole === 'marketing-member') {
          badges.push(h('span', { class:'badge gray', text: membershipLabel(baseRole) }));
        } else {
          badges.push(h('span', { class:'badge amber', text:'মার্কেটিং সেট হয়নি' }));
        }
        /* full purge শুধু মার্কেটিং রেজিস্ট্রেশন/সদস্যের জন্য — Admin/উস্তাজা/
           স্টাফের অ্যাকাউন্ট এই বাটনে মুছে ফেলা যাবে না (SQL-ও একই নিয়ম
           যাচাই করে)। */
        var canDelete = !!(r.id || baseRole === 'marketing-leader' || baseRole === 'marketing-member');
        var actions = [];
        if (pending) {
          actions.push(h('button', {
            type:'button', class:'btn ghost small',
            title:'রেজিস্ট্রেশন অনুমোদন করুন',
            'aria-label': (r.full_name || r.email || '') + '-এর রেজিস্ট্রেশন অনুমোদন করুন',
            onclick: function () { approveMember(r); }
          }, ico('tick'), ' অনুমোদন'));
        }
        actions.push(h('button', {
          type:'button', class:'stu-action action-eye', title:'বিস্তারিত দেখুন',
          'aria-label': (r.full_name || '') + '-এর বিস্তারিত দেখুন',
          onclick: function () { openViewDetails(r); }
        }, ico('eye')));
        actions.push(h('button', {
          type:'button', class:'stu-action action-edit', title:'তথ্য সম্পাদনা',
          'aria-label': (r.full_name || '') + '-এর তথ্য সম্পাদনা করুন',
          onclick: function () { openEditForm(r); }
        }, ico('edit')));
        if (canDelete) {
          actions.push(h('button', {
            type:'button', class:'btn action-delete small', title:'সব জায়গা থেকে মুছে ফেলুন',
            'aria-label': (r.full_name || '') + '-কে সব জায়গা থেকে মুছে ফেলুন',
            onclick: function () { deleteMember(r); }
          }, ico('trash')));
        }

        listBox.appendChild(h('div', { class:'member record-row' },
          mainBox,
          h('div', { class:'record-actions' },
            h('div', { class:'record-summary' }, badges),
            h('div', { style:'display:flex;gap:4px' }, actions))));
      });
    }

    /* View — মার্কেটিং মেম্বারের সব তথ্য (উস্তাজা পেজের মতো registration-modal) */
    function openViewDetails(r) {
      function val(v) { return (v == null || String(v).trim() === '') ? '—' : String(v); }
      function detailRow(label, value) {
        var content = value && value.nodeType ? value : h('b', { text: val(value) });
        return h('div', { class:'record-view-row' }, h('span', { text:label }), h('span', { class:'record-view-val' }, content));
      }
      var prof = profileOfUser(r.user_id);
      var baseRole = r.membership_role || memberRoleOf(r.user_id);
      var detailRows;
      if (r.__synthetic) {
        detailRows = [
          detailRow('পূর্ণ নাম', r.full_name),
          detailRow('সদস্যপদ', membershipLabel(baseRole)),
          detailRow('মার্কেটিং ভূমিকা', prof ? marketingRoleLabel(prof) : 'সেট হয়নি'),
          detailRow('রেফারেল কোড', prof && prof.referral_code),
          detailRow('কমিশন শতাংশ', prof ? (bnDigits(String(Number(prof.commission_percent) || 0)) + '%') : ''),
          detailRow('লিডার', prof && prof.role_kind === 'member' ? (memberName(prof.leader_id) || '—') : '—'),
          detailRow('যোগদানের সময়', bnDigits(fmtTime(r.created_at)))
        ];
      } else {
        detailRows = [
          detailRow('পূর্ণ নাম', r.full_name),
          detailRow('স্ট্যাটাস', r.approved === false ? 'অপেক্ষমাণ (অনুমোদনের অপেক্ষায়)' : (r.approved === true ? 'অনুমোদিত' : '')),
          detailRow('ইমেইল', r.email),
          detailRow('মোবাইল নাম্বার', r.phone ? contactTelLink(r.phone) : ''),
          detailRow('WhatsApp নাম্বার', r.whatsapp ? contactWhatsAppLink(r.whatsapp) : ''),
          detailRow('সোশ্যাল মিডিয়া প্রোফাইল', r.social_profile),
          detailRow('Facebook লিংক', r.facebook_link ? contactFacebookLink(r.facebook_link) : ''),
          detailRow('টাকা গ্রহণের অপারেটর', opLabel(r.payout_operator)),
          detailRow('অপারেটরের নাম্বার', r.payout_number),
          detailRow('জেলা', r.district),
          detailRow('উপজেলা', r.upazila),
          r.membership_role ? detailRow('সদস্যপদ', membershipLabel(r.membership_role)) : null,
          prof ? detailRow('মার্কেটিং ভূমিকা', marketingRoleLabel(prof)) : null,
          prof ? detailRow('রেফারেল কোড', prof.referral_code) : null,
          prof ? detailRow('কমিশন শতাংশ', bnDigits(String(Number(prof.commission_percent) || 0)) + '%') : null,
          prof ? detailRow('লিডার', prof.role_kind === 'member' ? (memberName(prof.leader_id) || '—') : '—') : null,
          detailRow('সময়', bnDigits(fmtTime(r.created_at)))
        ].filter(Boolean);
      }
      var rows = detailRows;
      var closeBtn = h('button', { type:'button', class:'btn small', text:'বন্ধ করুন' });
      var card = h('div', { class:'modal-card registration-modal', role:'dialog', 'aria-modal':'true' },
        h('button', { type:'button', class:'modal-close', 'aria-label':'বন্ধ করুন', text:'✕', onclick: function () { modal.close(); } }),
        h('h3', { text:'মার্কেটিং মেম্বার তথ্য' }),
        h('div', { class:'registration-modal-body' }, h('div', { class:'record-view-list' }, rows)),
        h('div', { class:'modal-actions' }, closeBtn));
      var modal = openCenteredModal(card, { backdropClass:'registration-backdrop', lockScroll:true });
      closeBtn.onclick = modal.close;
    }

    /* Common field set for edit form */
    function openEditForm(r) {
      var feedback = formFeedback();
      var prof = profileOfUser(r.user_id);
      var memberRow = r.user_id ? (S.members.filter(function (x) { return x.user_id === r.user_id; })[0] || null) : null;
      var memberNameIn = h('input', {
        class:'text-input', type:'text', maxlength:'60', autocomplete:'off',
        value: (memberRow && memberRow.full_name) || r.full_name || ''
      });
      var roleSel = h('select', { class:'sel', 'aria-label':'মার্কেটিং ভূমিকা' });
      roleSel.appendChild(h('option', { value:'member', text:'মার্কেটিং মেম্বার', selected:(prof ? prof.role_kind : 'member') === 'member' }));
      roleSel.appendChild(h('option', { value:'leader', text:'মার্কেটিং লিডার', selected:!!(prof && prof.role_kind === 'leader') }));
      var codeIn = h('input', {
        class:'text-input', type:'text', maxlength:'40', autocomplete:'off',
        placeholder:'যেমন: iimr3305 (ফাঁকা রাখলে অটো তৈরি হবে)',
        value: prof ? (prof.referral_code || '') : ''
      });
      var percentIn = h('input', {
        class:'text-input', type:'text', inputmode:'decimal', maxlength:'6', placeholder:'যেমন: 25',
        value: prof ? String(Number(prof.commission_percent) || 0) : ''
      });
      percentIn.addEventListener('input', function () {
        percentIn.value = enDigits(percentIn.value).replace(/[^0-9.]/g, '').replace(/(\..*)\./g, '$1');
      });
      var leaderSel = leaderOptions(prof, r.user_id, prof && prof.leader_id ? prof.leader_id : '');
      var leaderField = formField('কোন লিডারের অধীনে', leaderSel, { select:true, optional:true });
      function syncRole() { leaderField.hidden = roleSel.value !== 'member'; }
      roleSel.addEventListener('change', syncRole);
      syncRole();
      var membershipFields = r.user_id ? [
        formField('সদস্যের প্রদর্শন নাম (টপবার/হাজিরায়)', memberNameIn),
        formField('ভূমিকা', roleSel, { select:true }),
        formField('রেফারেল কোড', codeIn, { optional:true }),
        formField('কমিশন শতাংশ (%)', percentIn),
        leaderField
      ] : [
        h('p', { class:'hint', style:'margin:8px 0 4px', text:'এই রেজিস্ট্রেশনের সাথে অ্যাকাউন্ট লিংক নেই — ভূমিকা/কমিশন নির্ধারণ করা যাবে না।' })
      ];
      var nameIn = h('input', { class:'text-input', type:'text', maxlength:'120', value: r.full_name || '' });
      var emailIn = h('input', { class:'text-input', type:'email', maxlength:'200', value: r.email || '' });
      var phoneIn = h('input', { class:'text-input', type:'tel', inputmode:'numeric', maxlength:'20', value: r.phone || '' });
      var waIn = h('input', { class:'text-input', type:'tel', inputmode:'numeric', maxlength:'20', value: r.whatsapp || '' });
      var socialIn = h('input', { class:'text-input', type:'text', maxlength:'200', value: r.social_profile || '' });
      var fbIn = h('input', { class:'text-input', type:'text', maxlength:'300', value: r.facebook_link || '' });
      var opSel = h('select', { class:'sel', 'aria-label':'অপারেটর' });
      [['bkash','বিকাশ (bKash)'], ['nagad','নগদ (Nagad)'], ['rocket','রকেট (Rocket)'], ['upay','উপায় (Upay)']].forEach(function (o) {
        opSel.appendChild(h('option', { value:o[0], text:o[1], selected: (r.payout_operator || '') === o[0] }));
      });
      var payIn = h('input', { class:'text-input', type:'tel', inputmode:'numeric', maxlength:'20', value: r.payout_number || '' });
      var geoNote = h('p', { class:'hint', hidden:'', style:'margin:0 0 8px;color:var(--warn);font-size:.86rem', text:'জেলা/উপজেলার তালিকা লোড করা যায়নি — ইন্টারনেট সংযোগ দেখে আবার চেষ্টা করুন।' });
      var geoPair = null;
      var geoReady = false;
      if (window.BDGeo && typeof window.BDGeo.searchPair === 'function') {
        geoPair = window.BDGeo.searchPair({ district: r.district || '', upazila: r.upazila || '' });
        geoPair.ready.then(function () { geoReady = true; }).catch(function () { geoNote.hidden = false; });
      } else {
        geoNote.hidden = false;
      }
      var districtField = geoPair ? geoPair.district : {
        el: h('input', { class:'text-input', type:'text', value: r.district || '', disabled:'' }),
        getValue: function () { return r.district || ''; }
      };
      var upazilaField = geoPair ? geoPair.upazila : {
        el: h('input', { class:'text-input', type:'text', value: r.upazila || '', disabled:'' }),
        getValue: function () { return r.upazila || ''; }
      };

      /* ফোন/WhatsApp/অপারেটর নাম্বারে প্রোজেক্টের PhoneInput (intl-tel-input) যাচাই */
      var phoneCtrl = null, waCtrl = null, payCtrl = null;
      function initIntlInputs() {
        if (!window.PhoneInput || typeof window.intlTelInput !== 'function') return;
        try {
          phoneCtrl = PhoneInput.attach(phoneIn, { fullscreenPopup:true, placeholderFallback:'01XXXXXXXXX', initialCountry:'bd' });
          waCtrl = PhoneInput.attach(waIn, { fullscreenPopup:true, placeholderFallback:'01XXXXXXXXX', initialCountry:'bd' });
          payCtrl = PhoneInput.attach(payIn, { fullscreenPopup:true, placeholderFallback:'01XXXXXXXXX', initialCountry:'bd' });
        } catch (e) { phoneCtrl = waCtrl = payCtrl = null; }
      }
      function validPhone(ctrl, input) {
        if (!input) return false;
        var raw = input.value.trim();
        if (!raw) return false;
        if (window.PhoneInput && typeof window.PhoneInput.prepare === 'function') PhoneInput.prepare(input);
        raw = input.value.trim();
        if (!raw) return false;
        if (window.PhoneInput && ctrl && ctrl.iti && ctrl.ready) {
          try {
            if (!ctrl.iti.isValidNumber()) return false;
            var c = ctrl.iti.getSelectedCountry();
            if (!c || c.iso2 !== 'bd') return false;
            return PhoneInput.BD_PHONE_REGEX.test(ctrl.iti.getNumber());
          } catch (e) { return false; }
        }
        var d = (window.PhoneInput ? PhoneInput.normalizeDigits(raw) : raw.replace(/[^0-9]/g, ''));
        return /^(?:\+?880|0)1[3-9][0-9]{8}$/.test(d);
      }
      function phoneOut(ctrl, input) {
        if (!input) return '';
        if (window.PhoneInput && ctrl && ctrl.iti) return PhoneInput.number(ctrl.iti) || input.value.trim();
        return input.value.trim();
      }

      var saveBtn = h('button', { type:'submit', class:'btn small', text:'সংরক্ষণ করুন' });
      var saveState = buttonState(saveBtn);
      var closeBtn = h('button', { type:'button', class:'btn small ghost', text:'বন্ধ করুন' });

      var formBody = [feedback.el];
      if (r.__synthetic) {
        formBody.push(
          h('p', { class:'hint', style:'margin:0 0 10px', text:'এই সদস্যের আলাদা রেজিস্ট্রেশন ফর্মের তথ্য নেই — সদস্যপদ ও মার্কেটিং ভূমিকা এখান থেকে পরিচালনা করুন।' }),
          h('p', { class:'hint', style:'margin:8px 0 4px;font-weight:700', text:'সদস্যপদ ও মার্কেটিং ভূমিকা' })
        );
      } else {
        formBody = formBody.concat([
          formField('পূর্ণ নাম', nameIn),
          formField('ইমেইল ঠিকানা', emailIn),
          formField('মোবাইল নাম্বার', phoneIn),
          formField('WhatsApp নাম্বার', waIn, { optional:true }),
          formField('সোশ্যাল মিডিয়া প্রোফাইল নাম', socialIn, { optional:true }),
          formField('Facebook আইডি লিংক', fbIn, { optional:true }),
          formField('টাকা গ্রহণের অপারেটর', opSel, { select:true }),
          formField('অপারেটরের নাম্বার', payIn),
          formField('জেলা', districtField.el),
          formField('উপজেলা', upazilaField.el),
          geoNote,
          r.user_id ? h('p', { class:'hint', style:'margin:8px 0 4px;font-weight:700', text:'সদস্যপদ ও মার্কেটিং ভূমিকা' }) : null
        ]);
      }
      formBody = formBody.concat(membershipFields);
      var form = h('form', { class:'registration-modal-form', autocomplete:'off', novalidate:'' },
        h('div', { class:'registration-modal-body' }, formBody),
        h('div', { class:'modal-actions' },
          (r.user_id && memberRow && (memberRow.role === 'marketing-leader' || memberRow.role === 'marketing-member')) ? h('button', { type:'button', class:'btn action-delete small', text:'সদস্য সরান',
            onclick: function () { removeMarketingMember({ user_id:r.user_id, email:r.email || '', full_name:(memberRow && memberRow.full_name) || r.full_name, role:(memberRow && memberRow.role) }, function () { modal.close(); }); } }) : null,
          prof ? h('button', { type:'button', class:'btn action-delete small', text:'মার্কেটিং থেকে সরান',
            onclick: function () { removeMarketingProfile(r, prof, function () { modal.close(); }); } }) : null,
          closeBtn, saveBtn));

      form.addEventListener('submit', async function (e) {
        e.preventDefault();
        feedback.clear();
        if (window.PhoneInput) {
          try {
            await PhoneInput.ensureAssets();
            await PhoneInput.waitForUtils(phoneCtrl && phoneCtrl.iti);
            await PhoneInput.waitForUtils(waCtrl && waCtrl.iti);
            await PhoneInput.waitForUtils(payCtrl && payCtrl.iti);
          } catch (err) {}
        }
        var name = r.__synthetic ? '' : cleanText(nameIn.value);
        var email = r.__synthetic ? '' : cleanText(emailIn.value).toLowerCase();
        var social = r.__synthetic ? '' : cleanText(socialIn.value);
        var fb = r.__synthetic ? '' : cleanText(fbIn.value);
        var upazila = '', district = '';
        if (!r.__synthetic) {
          if (geoPair && !geoReady) { try { await geoPair.ready; } catch (e) {} }
          upazila = cleanText(upazilaField.getValue());
          district = cleanText(districtField.getValue());
          if (name.length < 2) return feedback.show('পূর্ণ নাম লিখুন।', nameIn);
          if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return feedback.show('সঠিক ইমেইল ঠিকানা লিখুন।', emailIn);
          if (!validPhone(phoneCtrl, phoneIn)) return feedback.show('সঠিক মোবাইল নাম্বার দিন (যেমন: 01712345678)।', phoneIn);
          if (waIn.value.trim() && !validPhone(waCtrl, waIn)) return feedback.show('সঠিক WhatsApp নাম্বার দিন (যেমন: 01712345678)।', waIn);
          if (fb && !/^(https?:\/\/)?(www\.|web\.|m\.|fb\.)?facebook\.com\/(profile\.php\?id=[0-9]+|[A-Za-z0-9._-]+)(\/.*|\?.*)?$/i.test(fb)) {
            return feedback.show('সঠিক Facebook প্রোফাইল লিংক দিন (facebook.com/...)।', fbIn);
          }
          if (!validPhone(payCtrl, payIn)) return feedback.show('সঠিক অপারেটর নাম্বার দিন (যেমন: 01712345678)।', payIn);
          if (!district) return feedback.show('জেলা নির্বাচন করুন।', districtField.el);
          if (!upazila) return feedback.show('উপজেলা নির্বাচন করুন।', upazilaField.el);
        }
        var phone = r.__synthetic ? '' : phoneOut(phoneCtrl, phoneIn);
        var wa = (!r.__synthetic && waIn.value.trim()) ? phoneOut(waCtrl, waIn) : '';
        var pay = r.__synthetic ? '' : phoneOut(payCtrl, payIn);
        var roleKind = roleSel.value;
        var percent = Number(percentIn.value);
        if (r.user_id) {
          if (cleanText(memberNameIn.value).length < 2) {
            return feedback.show('সদস্যের প্রদর্শন নাম কমপক্ষে ২ অক্ষরের হতে হবে।', memberNameIn);
          }
          if (percentIn.value.trim() === '' || isNaN(percent) || percent < 0 || percent > 100) {
            return feedback.show('কমিশন শতাংশ ০ থেকে ১০০-এর মধ্যে লিখুন।', percentIn);
          }

        }

        saveState.busy('সংরক্ষণ হচ্ছে…');
        try {
          if (!r.__synthetic) {
            var res = await sb.rpc('admin_update_marketing_member', {
              p_id: r.id,
              p_email: email,
              p_full_name: name,
              p_phone: phone,
              p_whatsapp: wa,
              p_social_profile: social,
              p_facebook_link: fb,
              p_payout_operator: opSel.value,
              p_payout_number: pay,
              p_upazila: upazila,
              p_district: district
            });
            if (res.error) throw res.error;
          }
          if (r.user_id) {
            var mres = await sb.from('memberships').update({ full_name: cleanText(memberNameIn.value) })
              .eq('user_id', r.user_id);
            if (mres.error) throw mres.error;
            var pres = await sb.rpc('admin_set_marketing_profile', {
              p_user_id: r.user_id,
              p_role_kind: roleKind,
              p_referral_code: cleanText(codeIn.value).toLowerCase(),
              p_commission_percent: percent,
              p_leader_id: (roleKind === 'member' && leaderSel.value) ? leaderSel.value : null
            });
            if (pres.error) throw pres.error;
          }
          modal.close();
          toast('তথ্য সংরক্ষণ হয়েছে ✓');
          try { await loadMembers(); } catch (err2) {}
          loadRows();
        } catch (err) {
          feedback.show(errText(err, 'সংরক্ষণ করা যায়নি'));
          saveState.idle();
        }
      });

      var card = h('div', { class:'modal-card registration-modal', role:'dialog', 'aria-modal':'true' },
        h('button', { type:'button', class:'modal-close', 'aria-label':'বন্ধ করুন', text:'✕', onclick: function () { modal.close(); } }),
        h('h3', { text:'মার্কেটিং মেম্বার সম্পাদনা' }),
        form);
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
      if (window.PhoneInput && PhoneInput.ensureAssets) {
        PhoneInput.ensureAssets().then(function (ok) {
          if (ok && modal.host.classList.contains('open')) initIntlInputs();
        });
      }
    }

    /* অনুমোদন মোডাল — সদস্যপদ ও মার্কেটিং ভূমিকার সেটিংসসহ (টপবার নাম, ভূমিকা,
       রেফারেল কোড, কমিশন %, লিডার); সংরক্ষণ করলেই অনুমোদন সম্পন্ন হয়। */
    function approveMember(r) {
      var feedback = formFeedback();
      var prof = profileOfUser(r.user_id);
      var memberRow = r.user_id ? (S.members.filter(function (x) { return x.user_id === r.user_id; })[0] || null) : null;

      var memberNameIn = h('input', {
        class:'text-input', type:'text', maxlength:'60', autocomplete:'off',
        value: (memberRow && memberRow.full_name) || r.full_name || ''
      });
      var roleSel = h('select', { class:'sel', 'aria-label':'মার্কেটিং ভূমিকা' });
      roleSel.appendChild(h('option', { value:'member', text:'মার্কেটিং মেম্বার', selected:(prof ? prof.role_kind : 'member') === 'member' }));
      roleSel.appendChild(h('option', { value:'leader', text:'মার্কেটিং লিডার', selected:!!(prof && prof.role_kind === 'leader') }));
      var codeIn = h('input', {
        class:'text-input', type:'text', maxlength:'40', autocomplete:'off',
        placeholder:'যেমন: iimr3305 (ফাঁকা রাখলে অটো তৈরি হবে)',
        value: prof ? (prof.referral_code || '') : ''
      });
      var percentIn = h('input', {
        class:'text-input', type:'text', inputmode:'decimal', maxlength:'6', placeholder:'যেমন: 25',
        value: prof ? String(Number(prof.commission_percent) || 0) : '0'
      });
      percentIn.addEventListener('input', function () {
        percentIn.value = enDigits(percentIn.value).replace(/[^0-9.]/g, '').replace(/(\..*)\./g, '$1');
      });
      var leaderSel = leaderOptions(prof, r.user_id, prof && prof.leader_id ? prof.leader_id : '');
      var leaderField = formField('কোন লিডারের অধীনে', leaderSel, { select:true, optional:true });
      function syncRole() { leaderField.hidden = roleSel.value !== 'member'; }
      roleSel.addEventListener('change', syncRole);
      syncRole();

      var saveBtn = h('button', { type:'submit', class:'btn small', text:'অনুমোদন করুন' });
      var saveState = buttonState(saveBtn);
      var closeBtn = h('button', { type:'button', class:'btn small ghost', text:'বন্ধ করুন' });

      var form = h('form', { class:'registration-modal-form', autocomplete:'off', novalidate:'' },
        h('div', { class:'registration-modal-body' },
          feedback.el,
          h('p', { class:'hint', style:'margin:0 0 10px', text:(r.full_name || r.email || '') + ' — অনুমোদনের সাথে সদস্যপদ ও মার্কেটিং ভূমিকা ঠিক করে দিন।' }),
          formField('সদস্যের প্রদর্শন নাম (টপবার/হাজিরায়)', memberNameIn),
          formField('ভূমিকা', roleSel, { select:true }),
          formField('রেফারেল কোড', codeIn, { optional:true }),
          formField('কমিশন শতাংশ (%)', percentIn),
          leaderField),
        h('div', { class:'modal-actions' }, closeBtn, saveBtn));

      form.addEventListener('submit', async function (e) {
        e.preventDefault();
        feedback.clear();
        var displayName = cleanText(memberNameIn.value);
        var roleKind = roleSel.value;
        var percent = Number(percentIn.value);
        var code = cleanText(codeIn.value).toLowerCase();
        var leaderId = (roleKind === 'member' && leaderSel.value) ? leaderSel.value : null;
        if (displayName.length < 2) return feedback.show('সদস্যের প্রদর্শন নাম কমপক্ষে ২ অক্ষরের হতে হবে।', memberNameIn);
        if (percentIn.value.trim() === '' || isNaN(percent) || percent < 0 || percent > 100) {
          return feedback.show('কমিশন শতাংশ ০ থেকে ১০০-এর মধ্যে লিখুন।', percentIn);
        }
        saveState.busy('অনুমোদন হচ্ছে…');
        try {
          /* ১) অনুমোদন → pending রো approved, membership (role marketing-member) তৈরি হয় */
          var res = await sb.rpc('admin_set_marketing_member_approved', { p_id: r.id, p_approved: true });
          if (res.error) throw res.error;
          var uid = (res.data && res.data.user_id) || r.user_id || null;
          if (!uid) {
            modal.close();
            toast('অনুমোদিত হয়েছে, তবে এই ইমেইলের কোনো অ্যাকাউন্ট নেই — ভূমিকা/কমিশন পরে সেট করা যাবে');
            loadRows();
            return;
          }
          /* ২) টপবার/হাজিরার প্রদর্শন নাম (memberships.full_name) */
          var mres = await sb.from('memberships').update({ full_name: displayName })
            .eq('user_id', uid);
          if (mres.error) throw mres.error;
          /* ৩) মার্কেটিং প্রোফাইল — ভূমিকা, রেফারেল কোড, কমিশন %, লিডার */
          var pres = await sb.rpc('admin_set_marketing_profile', {
            p_user_id: uid,
            p_role_kind: roleKind,
            p_referral_code: code,
            p_commission_percent: percent,
            p_leader_id: leaderId
          });
          if (pres.error) throw pres.error;
          modal.close();
          toast('মার্কেটিং মেম্বার অনুমোদিত হয়েছে — এখন তিনি লগইন করে ড্যাশবোর্ডে ঢুকতে পারবেন');
          try { await loadMembers(); } catch (err2) {}
          loadRows();
        } catch (err) {
          feedback.show(errText(err, 'অনুমোদন করা যায়নি'));
          saveState.idle();
        }
      });

      var card = h('div', { class:'modal-card registration-modal', role:'dialog', 'aria-modal':'true' },
        h('button', { type:'button', class:'modal-close', 'aria-label':'বন্ধ করুন', text:'×', onclick: function () { modal.close(); } }),
        h('h3', { text:'মার্কেটিং মেম্বার অনুমোদন' }),
        form);
      var modal = openCenteredModal(card, { backdropClass:'registration-backdrop', lockScroll:true });
      closeBtn.onclick = modal.close;
      var first = modal.host.querySelector('input, select');
      if (first) { try { first.focus(); } catch (e) {} }
    }

    function deleteMember(r) {
      confirmBox('"' + (r.full_name || r.email || '') + '" কে ডাটাবেসের সব জায়গা থেকে স্থায়ীভাবে মুছে ফেলবেন? তার মার্কেটিং প্রোফাইল, সদস্যপদ, উত্তোলনের রেকর্ড ও লগইন অ্যাকাউন্ট মুছে যাবে।', 'হ্যাঁ, মুছুন', async function () {
        await purgeMember({ marketing_member_id: r.id || null, user_id: r.user_id || null, email: r.email || '' });
      });
    }

    function loadRows() {
      loaded = false;
      renderList();
      (async function () {
        try {
          var res = await Promise.all([
            pagedSelect('marketing_members', '*', function (q) {
              return q
                .order('created_at', { ascending: false }).order('id');
            }),
            sb.from('marketing_profiles').select('*'),
            sb.rpc('admin_sync_marketing_member_accounts', {}),
            sb.rpc('admin_marketing_withdrawal_requests', {})
          ]);
          try { await loadMembers(); } catch (e) {}
          rows = res[0];
          profiles = (!res[1].error && Array.isArray(res[1].data)) ? res[1].data : [];
          withdrawalRequests = (!res[3].error && res[3].data && Array.isArray(res[3].data.requests)) ? res[3].data.requests : [];
          if (token === S.rid) renderRequests();
          /* অ্যাকাউন্ট লিংক ও membership ম্যাপ (user_id কলাম না থাকলেও ইমেইল দিয়ে resolve হয়) */
          var accountMap = {};
          if (!res[2].error && Array.isArray(res[2].data)) {
            res[2].data.forEach(function (x) { if (x && x.id) accountMap[x.id] = x; });
          }
          rows.forEach(function (r) {
            var a = accountMap[r.id];
            if (a && a.user_id) r.user_id = a.user_id;
            if (a && a.membership_role) r.membership_role = a.membership_role;
          });
          loaded = true;
          if (token !== S.rid) return;
          renderList();
        } catch (e) {
          loaded = true;
          if (token !== S.rid) return;
          listBox.textContent = '';
          listBox.appendChild(errorBox(e, function () { go(); }));
        }
      })();
    }

    renderList();
    renderRequests();
    loadRows();
  }

window.AttendanceFeatureViews['marketing-members'] = viewMarketingMembers;
