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
          h('button', { type:'button', class:'btn action-edit block', onclick: renameMadrasa }, ico('edit'), 'নাম পরিবর্তন করুন'))));

      // Members
      var memCard = h('section', { class:'card' },
        h('div', { class:'section' },
          h('div', { class:'section-head' },
            h('h2', {}, 'সদস্যগণ ', h('span', { class:'count', text: bnDigits(String(S.members.length)) }))),
          h('p', { class:'hint', style:'margin:0', text:'Admin সব কাজ করতে পারে, উস্তাজা সীমিত কাজ করতে পারে, আর মার্কেটিং লিডার শুধু স্টুডেন্ট তালিকা দেখতে পারে।' })));
      var memList = h('div', { class:'section' });
      S.members.forEach(function (m) {
        var isMe = m.user_id === S.user.id;
        var badge = h('span', { class:'badge ' + (m.role === 'admin' ? 'admin' : 'gray'), text: roleLabel(m.role) });
        var actions = [];
        actions.push(h('button', { type:'button', class:'btn action-edit small', title:'নাম সম্পাদনা',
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
          actions.push(h('button', { type:'button', class:'btn action-delete small', title:'সদস্য সরান',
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

window.AttendanceFeatureViews.admin = viewAdmin;
