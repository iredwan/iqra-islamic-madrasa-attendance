window.AttendanceFeatureViews = window.AttendanceFeatureViews || {};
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
      h('p', { style:'margin:0;color:var(--band-soft)', text:'প্রতিষ্ঠান: ' + S.madrasa.name })));
    var body = h('div', { class:'content' });
    main.appendChild(body);

    async function refresh() {
      var my = ++seq;
      body.textContent = '';
      body.appendChild(loader());
      try {
        await loadMembers();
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
      // প্রতিষ্ঠানের নাম (একক প্রতিষ্ঠান — ইনভাইট কোড নেই)
      body.appendChild(h('section', { class:'card' },
        h('div', { class:'section' },
          h('div', { class:'section-head' }, h('h2', { text:'প্রতিষ্ঠানের নাম' })),
          h('p', { class:'hint', style:'margin:0', text:S.madrasa.name || '—' }),
          h('button', { type:'button', class:'btn action-edit block', style:'margin-top:8px', onclick: renameMadrasa }, ico('edit'), 'নাম পরিবর্তন করুন'))));


      // টেবিল ২ — Admin তালিকা (স্টাফ-সংক্রান্ত সব কিছু আলাদা “স্টাফ” পেজে)
      var adminMembers = S.members.filter(function (m) { return m.role === 'admin'; });
      var adminCard = h('section', { class:'card' },
        h('div', { class:'section' },
          h('div', { class:'section-head' },
            h('h2', {}, 'Admin ', h('span', { class:'count', text: bnDigits(String(adminMembers.length)) })),
            h('button', { type:'button', class:'btn ghost small', title:'নতুন Admin যোগ করুন',
              onclick: function () { openAddAdminForm(); } }, ico('plus'), ' নতুন Admin')),
          h('p', { class:'hint', style:'margin:0', text:'Admin তালিকা। স্টাফদের তথ্য, অনুমোদন ও সম্পাদনা এখন “স্টাফ” পেজে করা যায়।' })));
      var adminList = h('div', { class:'section' });
      if (!adminMembers.length) {
        adminList.appendChild(h('p', { class:'hint', style:'margin:0', text:'কোনো Admin নেই।' }));
      }
      adminMembers.forEach(function (m) {
        var isMe = m.user_id === S.user.id;
        var badge = h('span', { class:'badge admin', text: roleLabel(m.role) });
        var actions = [];
        actions.push(h('button', { type:'button', class:'btn action-edit small', title:'নাম সম্পাদনা',
          onclick: function () { editMemberName(m); } }, ico('edit')));
        if (!isMe) {
          actions.push(h('button', { type:'button', class:'btn action-delete small', title:'সদস্য সরান',
            onclick: function () { removeMember(m.user_id, m.full_name || roleLabel(m.role)); } }, ico('trash')));
        }
        adminList.appendChild(h('div', { class:'member' },
          h('div', { class:'member-main' },
            h('b', { text: (m.full_name || roleLabel(m.role)) + (isMe ? ' (আপনি)' : '') }),
            h('small', { text:'যোগদান: ' + bnDigits(fmtTime(m.joined_at)) })),
          h('div', { style:'display:flex;gap:6px;align-items:center' },
            badge, h('div', { style:'display:flex;gap:4px' }, actions))));
      });
      adminCard.appendChild(adminList);
      body.appendChild(adminCard);
    }

    /* নতুন Admin — বিদ্যমান স্টাফ সদস্যকে Admin বানানো */
    function openAddAdminForm() {
      var candidates = S.members.filter(function (m) { return m.role === 'ustaza' || m.role === 'staff'; });
      var feedback = formFeedback();
      if (!candidates.length) {
        var info = h('div', {},
          feedback.el,
          h('p', { class:'hint', style:'margin:0 0 12px', text:'Admin বানানোর জন্য কোনো স্টাফ সদস্য নেই। আগে কাউকে স্টাফ রেজিস্ট্রেশন ফর্মের মাধ্যমে যুক্ত করুন ও অনুমোদন করুন, তারপর এখানে থেকে Admin বানান।' }),
          h('div', { style:'display:flex;justify-content:flex-end' },
            h('button', { type:'button', class:'btn small', text:'বন্ধ করুন', onclick: closeSheet })));
        openSheet('নতুন Admin যোগ করুন', info, { centered:true });
        return;
      }
      var select = h('select', { class:'sel', 'aria-label':'স্টাফ সদস্য নির্বাচন' });
      select.appendChild(h('option', { value:'', text:'— সদস্য নির্বাচন করুন —' }));
      candidates.forEach(function (m) {
        select.appendChild(h('option', { value:m.user_id, text:(m.full_name || 'স্টাফ') + ' · যোগদান: ' + bnDigits(fmtTime(m.joined_at)) }));
      });
      var saveBtn = h('button', { type:'submit', class:'btn small', text:'Admin বানান' });
      var saveState = buttonState(saveBtn);
      var form = h('form', { autocomplete:'off', novalidate:'' },
        feedback.el,
        h('p', { class:'hint', style:'margin:0 0 12px', text:'নির্বাচিত স্টাফ সদস্যকে Admin ভূমিকায় উন্নীত করা হবে এবং সে Admin প্যানেলের সব ক্ষমতা পাবে।' }),
        formField('স্টাফ সদস্য', select, { select:true }),
        h('div', { style:'display:flex;gap:8px;justify-content:flex-end' },
          h('button', { type:'button', class:'btn small ghost', text:'বন্ধ করুন', onclick: closeSheet }),
          saveBtn));
      form.addEventListener('submit', async function (e) {
        e.preventDefault();
        feedback.clear();
        if (!select.value) return feedback.show('একজন সদস্য নির্বাচন করুন।', select);
        saveState.busy('সংরক্ষণ হচ্ছে…');
        try {
          var r = await sb.from('memberships').update({ role:'admin' })
            .eq('user_id', select.value).select().single();
          if (r.error) throw r.error;
          closeSheet();
          toast('নতুন Admin তৈরি হয়েছে ✓');
          refresh();
        } catch (err) {
          feedback.show(errText(err, 'Admin বানানো যায়নি'));
          saveState.idle();
        }
      });
      openSheet('নতুন Admin যোগ করুন', form, { centered:true });
    }

    function editMemberName(member) {
      var nameIn = h('input', {
        class:'text-input', type:'text', maxlength:'60', autocomplete:'off',
        value: member.full_name || ''
      });
      var feedback = formFeedback();
      var saveBtn = h('button', { type:'submit', class:'btn block', text:'সংরক্ষণ' });
      var saveState = buttonState(saveBtn);
      var form = h('form', { autocomplete:'off' },
        feedback.el,
        formField('সদস্যের নাম', nameIn),
        saveBtn);
      form.addEventListener('submit', async function (e) {
        e.preventDefault();
        var name = cleanText(nameIn.value);
        if (!name) {
          feedback.show('নাম লিখুন', nameIn);
          return;
        }
        saveState.busy();
        try {
          var r = await sb.from('memberships').update({ full_name: name })
            .eq('user_id', member.user_id).select().single();
          if (r.error) throw r.error;
          member.full_name = r.data.full_name;
          closeSheet();
          toast('নাম পরিবর্তন হয়েছে ✓');
          go('admin');
        } catch (e) {
          toastError(e);
          saveState.idle();
        }
      });
      openSheet('নাম সম্পাদনা', form);
    }

    async function renameMadrasa() {
      var nameIn = h('input', { class:'text-input', type:'text', maxlength:'60', value: S.madrasa.name });
      var feedback = formFeedback();
      var saveBtn = h('button', { type:'submit', class:'btn block', text:'সংরক্ষণ' });
      var saveState = buttonState(saveBtn);
      var form = h('form', {},
        feedback.el,
        formField('নতুন নাম', nameIn),
        saveBtn);
      form.addEventListener('submit', async function (e) {
        e.preventDefault();
        var name = cleanText(nameIn.value);
        if (!name) { feedback.show('নাম লিখুন'); return; }
        saveState.busy();
        try {
          var r = await sb.from('institution').update({ name: name }).eq('id', 1).select().single();
          if (r.error) throw r.error;
          S.madrasa.name = r.data.name;
          closeSheet();
          toast('নাম বদলানো হয়েছে');
          go('admin');
        } catch (err) { toastError(err); saveState.idle(); }
      });
      openSheet('প্রতিষ্ঠানের নাম পরিবর্তন', form);
    }

    function removeMember(userId, name) {
      confirmBox('"' + name + '" কে প্রতিষ্ঠান থেকে সরিয়ে ফেলবেন?', 'হ্যাঁ, সরান', async function () {
        try {
          var r = await sb.from('memberships').delete().eq('user_id', userId);
          if (r.error) throw r.error;
          toast('সদস্য সরানো হয়েছে');
          refresh();
        } catch (e) { toastError(e); }
      });
    }

    refresh();
  }

window.AttendanceFeatureViews.admin = viewAdmin;
