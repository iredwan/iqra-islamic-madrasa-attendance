window.AttendanceFeatureViews = window.AttendanceFeatureViews || {};
  /* ============================================================
     VIEW — Students
     ============================================================ */
  function viewStudents(main, token) {
    var T = S.stu;
    if (!batchById(T.batchId)) T.batchId = S.batches.length ? S.batches[0].id : null;

    var formMode = 'add';
    var batchInput = h('input', { type:'text', class:'text-input', maxlength:'40', placeholder:'ব্যাচের নাম' });
    var batchSubmit = h('button', { type:'submit', text:'যুক্ত করুন' });
    var batchForm = h('form', { class:'inline-form', autocomplete:'off' }, batchInput, batchSubmit);

    function openBatchForm(mode) {
      if (!isAdmin()) return;
      if (mode === 'rename' && !T.batchId) return;
      if (batchForm.classList.contains('open') && formMode === mode) {
        batchForm.classList.remove('open');
        return;
      }
      formMode = mode;
      batchInput.value = mode === 'rename' ? batchName(T.batchId) : '';
      batchInput.placeholder = mode === 'rename' ? 'নতুন নাম' : 'ব্যাচের নাম';
      batchSubmit.textContent = mode === 'rename' ? 'সংরক্ষণ' : 'যুক্ত করুন';
      batchForm.classList.add('open');
      batchInput.focus();
      if (mode === 'rename') batchInput.select();
    }

    batchForm.addEventListener('submit', async function (e) {
      e.preventDefault();
      if (!isAdmin()) { toast('ব্যাচ তৈরি বা নাম বদলাতে admin-এর অনুমতি লাগবে', true); return; }
      var name = cleanText(batchInput.value);
      if (!name) { toast('ব্যাচের নাম লিখুন', true); return; }
      var dup = S.batches.some(function (b) {
        return b.name.toLowerCase() === name.toLowerCase() && !(formMode === 'rename' && b.id === T.batchId);
      });
      if (dup) { toast('এই নামে ব্যাচ আছে', true); return; }
      batchSubmit.disabled = true;
      try {
        if (formMode === 'rename') {
          var r1 = await sb.from('batches').update({ name: name }).eq('id', T.batchId).select().single();
          if (r1.error) throw r1.error;
          batchById(T.batchId).name = r1.data.name;
          toast('নাম বদলানো হয়েছে');
        } else {
          var r2 = await sb.from('batches').insert({
            name: name, madrasa_id: S.madrasa.id, created_by: S.user.id
          }).select().single();
          if (r2.error) throw r2.error;
          S.batches.push(r2.data);
          T.batchId = r2.data.id;
          toast('নতুন ব্যাচ যুক্ত হয়েছে');
        }
        if (token === S.rid) go();
      } catch (err) { toastError(err); }
      batchSubmit.disabled = false;
    });

    function deleteBatch() {
      var b = batchById(T.batchId);
      if (!b) return;
      if (!isAdmin()) { toast('ব্যাচ মুছতে admin-এর অনুমতি লাগবে', true); return; }
      confirmBox('"' + b.name + '" ব্যাচ ও এর সব স্টুডেন্ট, রিপোর্ট মুছে যাবে। নিশ্চিত?', 'হ্যাঁ, মুছুন', async function () {
        try {
          var r = await sb.from('batches').delete().eq('id', b.id);
          if (r.error) throw r.error;
          S.batches = S.batches.filter(function (x) { return x.id !== b.id; });
          S.students = S.students.filter(function (x) { return x.batch_id !== b.id; });
          delete S.studentBatches[b.id];
          LS.del(studentCacheKey(b.id));
          S.sessions = S.sessions.filter(function (x) { return x.batch_id !== b.id; });
          rebuildIndex();
          T.batchId = S.batches.length ? S.batches[0].id : null;
          if (S.att.batchId === b.id) S.att.batchId = null;
          toast('ব্যাচ মুছে ফেলা হয়েছে');
          go();
        } catch (e) { toastError(e); }
      });
    }

    var batchTools = [
      S.batches.length
        ? batchSelect(T.batchId, function (v) { T.batchId = v; T.q=''; go(); })
        : h('div', { class:'select-wrap', style:'flex:1;align-self:center;color:var(--band-soft)', text:'কোনো ব্যাচ নেই' })
    ];
    if (isAdmin()) {
      batchTools.push(
        h('button', { type:'button', class:'tool-btn', title:'নতুন ব্যাচ', onclick: function () { openBatchForm('add'); } }, ico('plus')),
        h('button', { type:'button', class:'tool-btn action-edit', title:'নাম বদলান', disabled: !T.batchId, onclick: function () { openBatchForm('rename'); } }, ico('edit')),
        h('button', { type:'button', class:'tool-btn action-delete', title:'ব্যাচ মুছুন', disabled: !T.batchId, onclick: deleteBatch }, ico('trash'))
      );
    }

    main.appendChild(band('স্টুডেন্ট ও ব্যাচ',
      h('label', { class:'field-label', text:'ব্যাচ' }),
      h('div', { class:'tools' }, batchTools),
      isAdmin() ? batchForm : null));

    var content = h('div', { class:'content' });
    main.appendChild(content);

    if (!T.batchId) {
      content.appendChild(h('div', { class:'muted-box', style:'margin-top:4px', text:'শুরু করতে উপরের + থেকে ব্যাচ যুক্ত করুন।' }));
      return;
    }

    var listBox = h('div');
    var countEl = h('span', { class:'count', text:'0' });
    var search = h('input', { type:'search', class:'text-input', placeholder:'নাম, রোল বা ফোন দিয়ে খুঁজুন', value: T.q });
    search.addEventListener('input', function () { T.q = search.value; renderList(); });

    content.appendChild(h('div', { class:'h2' },
      h('span', {}, 'স্টুডেন্ট তালিকা', countEl),
      canAddStudents()
        ? h('button', { type:'button', class:'btn small', onclick: function () { openStudentForm(T.batchId, null, renderList); } }, ico('plus'), 'নতুন')
        : null));
    content.appendChild(h('div', { style:'margin-bottom:12px' }, search));
    content.appendChild(listBox);

    function renderList() {
      var all = studentsOf(T.batchId, true);
        countEl.textContent = bnDigits(String(all.length));
      var q = enDigits(T.q).toLowerCase().trim();
      var list = q ? all.filter(function (s) {
        return s.name.toLowerCase().indexOf(q) !== -1
          || String(s.roll).toLowerCase().indexOf(q) !== -1
          || String(s.phone).indexOf(q) !== -1;
      }) : all;
      listBox.textContent = '';
      if (!all.length) {
        listBox.appendChild(h('div', { class:'empty', text:'এই ব্যাচে কোনো স্টুডেন্ট নেই।' }));
        return;
      }
      if (!list.length) {
        listBox.appendChild(h('div', { class:'empty', text:'কেউ পাওয়া যায়নি।' }));
        return;
      }

      list.forEach(function (st) {
        var meta = h('div', { class:'ab-meta stu-contacts' });
        meta.appendChild(h('span', { text:'ফোন: ' + (st.phone || '—') }));
        meta.appendChild(h('span', { text:'WhatsApp: ' + (st.whatsapp || '—') }));
        var primaryName = primaryUstazaName(st.batch_id);
        if (primaryName) meta.appendChild(h('span', { text:'প্রধান: ' + primaryName }));

        var canEdit = isAdmin();
        var stuPin = effectiveLinkPin(st);
        var acts = h('div', { class:'stu-acts' });
        if (st.phone) {
          acts.appendChild(h('a', {
            class:'stu-action', href:'tel:' + cleanPhone(st.phone), title:'ফোন করুন',
            'aria-label': st.name + ' কে ফোন করুন: ' + st.phone
          }, ico('phone')));
        }
        if (st.whatsapp) {
          acts.appendChild(h('a', {
            class:'stu-action wa', href:'https://wa.me/' + waDigits(st.whatsapp),
            target:'_blank', rel:'noopener', title:'WhatsApp-এ যোগাযোগ',
            'aria-label': st.name + '-এর WhatsApp চ্যাট খুলুন: ' + st.whatsapp
          }, h('img', { src:'assets/icons/whatsapp.png', alt:'', 'aria-hidden':'true' })));
        }
        if (stuPin && !isMarketingLeader()) {
          acts.appendChild(h('button', {
            type:'button', class:'stu-action', title:'সিক্রেট কোড কপি করুন',
            'aria-label': st.name + ' এর সিক্রেট কোড কপি করুন',
            onclick: function () { copyText(stuPin); }
          }, ico('copy')));
        }
        if (canEdit) acts.appendChild(h('button', { type:'button', class:'stu-action action-edit', title:'সম্পাদনা', onclick: function () { openStudentForm(T.batchId, st, renderList); } }, ico('edit')));
        if (isAdmin()) acts.appendChild(h('button', { type:'button', class:'stu-action rm action-delete', title:'সরিয়ে ফেলুন', onclick: function () { removeStudent(st, renderList); } }, ico('trash')));

        listBox.appendChild(h('div', { class:'stu' },
          h('div', { class:'roll', text: bnDigits(String(st.roll)) }),
          h('div', { class:'stu-info' }, h('b', { text: st.name }), meta),
          acts));
      });
    }
    listBox.appendChild(loader('স্টুডেন্ট লোড হচ্ছে…'));
    loadStudentsForBatch(T.batchId).then(function () {
      if (token === S.rid) renderList();
    }).catch(function (e) {
      if (token !== S.rid) return;
      listBox.textContent = '';
      listBox.appendChild(errorBox(e, function () { go(); }));
    });
  }

  function removeStudent(st, after) {
    confirmBox('"' + st.name + '" কে তালিকা থেকে সরিয়ে ফেলবেন? পুরনো রিপোর্টে তার তথ্য থাকবে।', 'হ্যাঁ, সরান', async function () {
      try {
        var r = await sb.from('students').update({ is_active: false }).eq('id', st.id).select().single();
        if (r.error) throw r.error;
        st.is_active = false;
        syncStudentBatchCache(st.batch_id);
        toast('স্টুডেন্ট সরানো হয়েছে');
        if (after) after();
      } catch (e) { toastError(e); }
    });
  }

  function openStudentForm(batchId, student, onSaved) {
    if (student ? !isAdmin() : !canAddStudents()) return;
    var isEdit = !!student;
    var errBox = h('p', { class:'form-error', hidden:'' });
    var nameIn = h('input', { class:'text-input', type:'text', maxlength:'80', placeholder:'স্টুডেন্টের নাম', value: student ? student.name : '' });
    var rollIn = h('input', { class:'text-input', type:'text', inputmode:'numeric', maxlength:'12', placeholder:'রোল', value: student ? student.roll : '' });
    var phoneIn = h('input', { class:'text-input', type:'tel', inputmode:'tel', maxlength:'20', placeholder:'01XXXXXXXXX', value: student ? student.phone : '' });
    var waIn = h('input', { class:'text-input', type:'tel', inputmode:'tel', maxlength:'20', placeholder:'01XXXXXXXXX', value: student && student.whatsapp ? student.whatsapp : '' });
    var pinIn = h('input', { class:'text-input', type:'text', inputmode:'numeric', maxlength:'8', placeholder:'ফোনের শেষ ৪ ডিজিট (ডিফল্ট)', value: student && student.link_pin ? student.link_pin : '' });

    var saveBtn = h('button', { type:'submit', class:'btn block', text: isEdit ? 'সংরক্ষণ করুন' : 'যুক্ত করুন' });
    function fail(msg, el) {
      errBox.textContent = msg;
      errBox.hidden = false;
      if (el) el.focus();
    }

    var form = h('form', { autocomplete:'off', novalidate:'' },
      h('p', { class:'sheet-sub', text:'ব্যাচ: ' + batchName(batchId) }),
      errBox,
      h('div', { class:'form-field' }, h('label', { class:'field-label', text:'নাম' }), nameIn),
      h('div', { class:'form-field' }, h('label', { class:'field-label', text:'রোল নম্বর' }), rollIn),
      h('div', { class:'form-field' }, h('label', { class:'field-label', text:'ফোন নম্বর' }), phoneIn),
      h('div', { class:'form-field' }, h('label', { class:'field-label' }, 'হোয়াটসঅ্যাপ ', h('span', { class:'opt', text:'(ঐচ্ছিক)' })), waIn),
      h('div', { class:'form-field' },
        h('label', { class:'field-label' }, 'লিংক-হাজিরার গোপন পিন ', h('span', { class:'opt', text:'(ঐচ্ছিক)' })), pinIn),
      h('p', { class:'hint', style:'margin:0', text:'লিংক দিয়ে হাজিরা দিতে স্টুডেন্ট রোলের সাথে এই পিনই দেবে — তাই অন্যের রোল দিয়ে হাজিরা দেওয়া যাবে না। খালি রাখলে ফোনের শেষ ৪ ডিজিট পিন হবে।' }),
      saveBtn);

    form.addEventListener('submit', async function (e) {
      e.preventDefault();
      errBox.hidden = true;
      var name = cleanText(nameIn.value);
      var roll = cleanText(enDigits(rollIn.value));
      var phone = cleanPhone(phoneIn.value);
      var wa = cleanPhone(waIn.value);
      var pin = cleanText(enDigits(pinIn.value));

      if (!name) return fail('নাম লিখুন', nameIn);
      if (name.length > 80) return fail('নাম ৮০ অক্ষরের বেশি হতে পারবে না', nameIn);
      if (!roll) return fail('রোল লিখুন', rollIn);
      var clash = S.students.some(function (s) {
        return s.batch_id === batchId && s.is_active && String(s.roll).toLowerCase() === roll.toLowerCase() && (!student || s.id !== student.id);
      });
      if (clash) return fail('এই রোলে স্টুডেন্ট আগেই আছে', rollIn);
      if (!phone) return fail('ফোন নম্বর দিন', phoneIn);
      if (!validPhone(phone)) return fail('ফোন নম্বর সঠিক নয় (১০-১৫ ডিজিট)', phoneIn);
      if (wa && !validPhone(wa)) return fail('হোয়াটসঅ্যাপ নম্বর সঠিক নয়', waIn);
      if (pin && !/^\d{3,8}$/.test(pin)) return fail('পিন ৩-৮ ডিজিটের সংখ্যা হবে', pinIn);

      saveBtn.disabled = true;
      saveBtn.textContent = 'সংরক্ষণ হচ্ছে…';
      var payload = { name: name, roll: roll, phone: phone, whatsapp: wa || null, link_pin: pin || null };

      try {
        var r;
        if (isEdit) {
          r = await sb.from('students').update(payload).eq('id', student.id).select().single();
          if (r.error) throw r.error;
          S.students = S.students.map(function (s) { return s.id === student.id ? r.data : s; });
        } else {
          payload.batch_id = batchId;
          payload.madrasa_id = S.madrasa.id;
          payload.created_by = S.user.id;
          r = await sb.from('students').insert(payload).select().single();
          if (r.error) throw r.error;
          S.students.push(r.data);
        }
        rebuildIndex();
        syncStudentBatchCache(batchId);
        closeSheet();
        toast(isEdit ? 'সংরক্ষণ হয়েছে ✓' : 'যোগ হয়েছে ✓');
        if (onSaved) onSaved();
      } catch (err) {
        fail(errText(err, 'এই রোল এই ব্যাচে আগেই আছে'));
        saveBtn.disabled = false;
        saveBtn.textContent = isEdit ? 'সংরক্ষণ করুন' : 'যুক্ত করুন';
      }
    });

    openSheet(isEdit ? 'স্টুডেন্ট সম্পাদনা' : 'নতুন স্টুডেন্ট', form);
  }

window.AttendanceFeatureViews.students = viewStudents;
