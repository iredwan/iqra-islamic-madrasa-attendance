window.AttendanceFeatureViews = window.AttendanceFeatureViews || {};
  /* ============================================================
     VIEW — Students
     ============================================================ */
  function viewStudents(main, token) {
    var T = S.stu;
    if (!batchById(T.batchId)) T.batchId = S.batches.length ? S.batches[0].id : null;

    var batchTools = [
      S.batches.length
        ? batchSelect(T.batchId, function (v) { T.batchId = v; T.q=''; go(); })
        : h('div', { class:'select-wrap', style:'flex:1;align-self:center;color:var(--band-soft)', text:'কোনো ব্যাচ নেই' })
    ];
    main.appendChild(band('স্টুডেন্ট',
      h('label', { class:'field-label', text:'ব্যাচ' }),
      h('div', { class:'tools' }, batchTools)));

    var content = h('div', { class:'content' });
    main.appendChild(content);

    if (!T.batchId) {
      content.appendChild(emptyState('কোনো ব্যাচ নেই। মাদ্রাসার admin ব্যাচ ম্যানেজমেন্ট পেজ থেকে ব্যাচ যোগ করবেন।',
        { muted:true, style:'margin-top:4px' }));
      return;
    }

    var listBox = h('div');
    var countEl = h('span', { class:'count', text:'0' });
    var search = searchInput({
      placeholder:'নাম, রোল বা ফোন দিয়ে খুঁজুন',
      value: T.q,
      onInput: function (v) { T.q = v; renderList(); }
    });

    content.appendChild(countHeading('স্টুডেন্ট তালিকা', countEl,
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
          || String(s.phone).indexOf(q) !== -1
          || String(s.reg_id || '').toLowerCase().indexOf(q) !== -1
          || String(s.admission_id || '').toLowerCase().indexOf(q) !== -1;
      }) : all;
      listBox.textContent = '';
      if (!all.length) {
        listBox.appendChild(emptyState('এই ব্যাচে কোনো স্টুডেন্ট নেই।'));
        return;
      }
      if (!list.length) {
        listBox.appendChild(emptyState('কেউ পাওয়া যায়নি।'));
        return;
      }

      list.forEach(function (st) {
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
        if (stuPin && !isMarketingRole()) {
          acts.appendChild(h('button', {
            type:'button', class:'stu-action', title:'সিক্রেট কোড কপি করুন',
            'aria-label': st.name + ' এর সিক্রেট কোড কপি করুন',
            onclick: function () { copyText(stuPin); }
          }, ico('copy')));
        }
        acts.appendChild(h('button', {
          type:'button', class:'stu-action action-eye', title:'বিস্তারিত দেখুন',
          'aria-label': st.name + '-এর বিস্তারিত দেখুন',
          onclick: function () { openStudentView(st); }
        }, ico('eye')));
        if (canEdit) acts.appendChild(h('button', { type:'button', class:'stu-action action-edit', title:'সম্পাদনা', onclick: function () { openStudentForm(T.batchId, st, renderList); } }, ico('edit')));
        if (isAdmin()) acts.appendChild(h('button', { type:'button', class:'stu-action rm action-delete', title:'সরিয়ে ফেলুন', onclick: function () { removeStudent(st, renderList); } }, ico('trash')));

        listBox.appendChild(h('div', { class:'stu' },
          h('div', { class:'roll', text: bnDigits(String(st.roll)) }),
          h('div', { class:'stu-info' }, h('b', { text: st.name })),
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

  /* স্টুডেন্টের সকল তথ্য একটি মোডালে (তালিকার সারিতে সংক্ষিপ্ত থাকার জন্য) */
  function openStudentView(st) {
    function val(v) { return (v == null || String(v).trim() === '') ? '—' : String(v); }
    function detailRow(label, value) {
      var content = value && value.nodeType ? value : h('b', { text: val(value) });
      return h('div', { class:'record-view-row' }, h('span', { text:label }), h('span', { class:'record-view-val' }, content));
    }
    var primaryName = primaryUstazaName(st.batch_id);
    var stuPin = effectiveLinkPin(st);
    var rows = [
      detailRow('নাম', st.name),
      detailRow('রোল', bnDigits(String(st.roll || '—'))),
      detailRow('ব্যাচ', batchName(st.batch_id)),
      detailRow('ফোন', st.phone ? contactTelLink(st.phone) : ''),
      detailRow('WhatsApp', st.whatsapp ? contactWhatsAppLink(st.whatsapp) : ''),
      detailRow('Facebook আইডি', st.facebook
        ? h('a', { href:st.facebook, target:'_blank', rel:'noopener noreferrer', text:st.facebook })
        : ''),
      detailRow('প্রতিষ্ঠান সংক্রান্ত উত্তর', st.institution),
      detailRow('রেফার করেছেন', withReferrerName(st.referral_id)),
      detailRow('প্রধান উস্তাজা', primaryName),
      detailRow('রেজিস্ট্রেশন আইডি', st.reg_id),
      detailRow('ভর্তি আইডি', st.admission_id)
    ];
    if (stuPin && !isMarketingRole()) rows.push(detailRow('লিংক-হাজিরার গোপন পিন', stuPin));
    var closeBtn = h('button', { type:'button', class:'btn small', text:'বন্ধ করুন' });
    var card = h('div', { class:'modal-card registration-modal', role:'dialog', 'aria-modal':'true' },
      h('button', { type:'button', class:'modal-close', 'aria-label':'বন্ধ করুন', text:'×', onclick: function () { modal.close(); } }),
      h('h3', { text:'স্টুডেন্টের তথ্য' }),
      h('div', { class:'registration-modal-body' }, h('div', { class:'record-view-list' }, rows)),
      h('div', { class:'modal-actions' }, closeBtn));
    var modal = openCenteredModal(card, { backdropClass:'registration-backdrop', lockScroll:true });
    closeBtn.onclick = modal.close;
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

  /* পুরনো সংরক্ষিত ফোন ("+8801712345678 BD" ধাঁচের) থেকে দেশ আলাদা করা */
  function storedPhoneParts(v) {
    var s = cleanText(v || '');
    var m = s.match(/^(.*?)\s+([A-Za-z]{2})$/);
    if (m) return { number: cleanText(m[1]), country: m[2].toLowerCase() };
    return { number: s, country: 'bd' };
  }

  function openStudentForm(batchId, student, onSaved) {
    if (student ? !isAdmin() : !canAddStudents()) return;
    var isEdit = !!student;
    var feedback = formFeedback();
    var nameIn = h('input', { class:'text-input', type:'text', maxlength:'80', placeholder:'স্টুডেন্টের পূর্ণ নাম', value: student ? student.name : '' });
    var rollIn = h('input', { class:'text-input', type:'text', inputmode:'numeric', maxlength:'12', placeholder: isEdit ? 'রোল' : 'খালি রাখলে ধারাবাহিক রোল বসবে', value: student ? student.roll : '' });
    var phoneIn = h('input', { class:'text-input', type:'tel', inputmode:'tel', maxlength:'20', placeholder:'01XXXXXXXXX', value: student ? student.phone : '' });
    var waIn = h('input', { class:'text-input', type:'tel', inputmode:'tel', maxlength:'20', placeholder:'01XXXXXXXXX', value: student && student.whatsapp ? student.whatsapp : '' });
    var fbIn = h('input', { class:'text-input', type:'text', maxlength:'1000', placeholder:'https://www.facebook.com/...', value: student && student.facebook ? student.facebook : '' });
    var refIn = h('input', { class:'text-input', type:'text', maxlength:'100', placeholder:'যেমন: iimr3305 (ঐচ্ছিক)', value: student && student.referral_id ? student.referral_id : '' });
    var instSel = h('select', { class:'sel', 'aria-label':'প্রতিষ্ঠান সংক্রান্ত উত্তর' });
    ['হ্যাঁ, যুক্ত আছি', 'না, যুক্ত নেই'].forEach(function (v) {
      instSel.appendChild(h('option', {
        value:v, text:v,
        selected: student && student.institution ? student.institution === v : v === 'না, যুক্ত নেই'
      }));
    });
    if (student && student.institution && ['হ্যাঁ, যুক্ত আছি', 'না, যুক্ত নেই'].indexOf(student.institution) === -1) {
      instSel.appendChild(h('option', { value:student.institution, text:student.institution, selected:true }));
    }
    var phoneParts = storedPhoneParts(student && student.phone);
    var waParts = storedPhoneParts(student && student.whatsapp);
    phoneIn.value = phoneParts.number;
    waIn.value = waParts.number;

    /* ফোন/WhatsApp যাচাই শেয়ার্ড PhoneInput উইজেটে (js/phone-input.js) —
       রেজিস্ট্রেশন মডালের মতোই দেশ-নির্বাচক ও যাচাই */
    var phoneCtrl = null, waCtrl = null;
    function initIntlInputs() {
      try {
        phoneCtrl = PhoneInput.attach(phoneIn, { fullscreenPopup:true, initialCountry:phoneParts.country });
        waCtrl = PhoneInput.attach(waIn, { fullscreenPopup:true, initialCountry:waParts.country });
      } catch (e) { phoneCtrl = null; waCtrl = null; }
    }
    function isValidPhoneNum(ctrl, input) {
      var raw = input.value.trim();
      if (!raw) return false;
      return PhoneInput.isValidNumber(ctrl && ctrl.iti, ctrl && ctrl.ready, raw);
    }

    var phoneErr = fieldError(phoneIn);
    var waErr = fieldError(waIn);
    function validatePhoneField(show) {
      PhoneInput.prepare(phoneIn);
      var v = phoneIn.value.trim();
      var msg = '';
      if (!v) msg = 'ফোন নম্বর দিন।';
      else if (!isValidPhoneNum(phoneCtrl, phoneIn)) {
        msg = (phoneCtrl && phoneCtrl.ready) ? 'নির্বাচিত দেশ অনুযায়ী সঠিক ফোন নাম্বার দিন।' : 'সঠিক ফোন নাম্বার দিন (দেশের কোড সহ)।';
      }
      if (show || !msg || !phoneErr.el.hidden) phoneErr.set(msg);
      return !msg;
    }
    function validateWaField(show) {
      PhoneInput.prepare(waIn);
      var v = waIn.value.trim();
      var msg = '';
      if (v && !isValidPhoneNum(waCtrl, waIn)) {
        msg = (waCtrl && waCtrl.ready) ? 'নির্বাচিত দেশ অনুযায়ী সঠিক WhatsApp নাম্বার দিন।' : 'সঠিক WhatsApp নাম্বার দিন (দেশের কোড সহ)।';
      }
      if (show || !msg || !waErr.el.hidden) waErr.set(msg);
      return !msg;
    }
    phoneIn.addEventListener('blur', function () { validatePhoneField(true); });
    phoneIn.addEventListener('input', function () { if (!phoneErr.el.hidden) validatePhoneField(true); });
    phoneIn.addEventListener('countrychange', function () { if (!phoneErr.el.hidden) validatePhoneField(true); });
    waIn.addEventListener('blur', function () { validateWaField(true); });
    waIn.addEventListener('input', function () { if (!waErr.el.hidden) validateWaField(true); });
    waIn.addEventListener('countrychange', function () { if (!waErr.el.hidden) validateWaField(true); });

    var pinIn = h('input', { class:'text-input', type:'text', inputmode:'numeric', maxlength:'8', placeholder:'ফোনের শেষ ৪ ডিজিট (ডিফল্ট)', value: student && student.link_pin ? student.link_pin : '' });
    var feeIn = h('input', { class:'text-input', type:'text', inputmode:'decimal', maxlength:'12', placeholder:'যেমন: 500', value: '' });
    var paySel = h('select', { class:'sel', 'aria-label':'ভর্তি হাদিয়ার পেমেন্ট স্ট্যাটাস' });
    paySel.appendChild(h('option', { value:'received', text:'পরিশোধিত (Received)' }));
    paySel.appendChild(h('option', { value:'pending', text:'বাকি (Pending)' }));

    var saveBtn = h('button', { type:'submit', class:'btn small', text: isEdit ? 'সংরক্ষণ করুন' : 'যোগ করুন' });
    var saveState = buttonState(saveBtn);
    var closeBtn = h('button', { type:'button', class:'btn small', text:'বন্ধ করুন' });

    var form = h('form', { class:'registration-modal-form', autocomplete:'off', novalidate:'' },
      h('div', { class:'registration-modal-body' },
        h('p', { class:'sheet-sub', text:'ব্যাচ: ' + batchName(batchId) }),
        feedback.el,
        formField('পূর্ণ নাম', nameIn),
        formField('রোল নম্বর', rollIn, { optional: !isEdit }),
        formField('ফোন নম্বর', phoneIn, { error:phoneErr.el }),
        formField('WhatsApp নম্বর', waIn, { optional:true, error:waErr.el }),
        formField('Facebook আইডি (লিংক)', fbIn, { optional:true }),
        h('p', { class:'hint', style:'margin:-6px 0 14px', text:'উপরের দুইটি ফিল্ডের (WhatsApp / Facebook) যেকোনো একটি পূরণ করা আবশ্যক।' }),
        formField('বর্তমানে কুরআন শিখার জন্য কোনো প্রতিষ্ঠানে যুক্ত আছেন কি?', instSel, { select:true }),
        formField('রেফার করেছেন', refIn, { optional:true }),
        isEdit ? null : formField('ভর্তি হাদিয়া (টাকা)', feeIn),
        isEdit ? null : formField('পেমেন্ট স্ট্যাটাস', paySel, { select:true }),
        formField('লিংক-হাজিরার গোপন পিন', pinIn, { optional:true }),
        isEdit ? h('p', { class:'hint', style:'margin:0', text:'লিংক দিয়ে হাজিরা দিতে স্টুডেন্ট রোলের সাথে এই পিনই দেবে — খালি রাখলে ফোনের শেষ ৪ ডিজিট পিন হবে।' }) : null),
      h('div', { class:'modal-actions' }, closeBtn, saveBtn));

    form.addEventListener('submit', async function (e) {
      e.preventDefault();
      feedback.clear();
      var name = cleanText(nameIn.value);
      var roll = cleanText(enDigits(rollIn.value));
      var phoneRaw = phoneIn.value.trim();
      var waRaw = waIn.value.trim();
      var phone = cleanPhone(phoneRaw);
      var wa = cleanPhone(waRaw);
      var fb = cleanText(fbIn.value);
      var pin = cleanText(enDigits(pinIn.value));

      if (!name) return feedback.show('নাম লিখুন', nameIn);
      if (name.length > 80) return feedback.show('নাম ৮০ অক্ষরের বেশি হতে পারবে না', nameIn);
      if (isEdit && !roll) return feedback.show('রোল লিখুন', rollIn);
      if (roll) {
        var clash = S.students.some(function (s) {
          return s.batch_id === batchId && s.is_active && String(s.roll).toLowerCase() === roll.toLowerCase() && (!student || s.id !== student.id);
        });
        if (clash) return feedback.show('এই রোলে স্টুডেন্ট আগেই আছে', rollIn);
      }
      if (!phoneRaw) { validatePhoneField(true); return feedback.show('ফোন নম্বর দিন', phoneIn); }
      if (!validatePhoneField(true)) { phoneIn.focus(); return; }
      if (waRaw && !validateWaField(true)) { waIn.focus(); return; }
      if (fb && !PhoneInput.FACEBOOK_URL_REGEX.test(fb)) return feedback.show('শুধুমাত্র সঠিক Facebook প্রোফাইল/আইডির লিংক দিন (facebook.com/...)।', fbIn);
      /* WhatsApp নম্বর অথবা Facebook আইডি — যেকোনো একটি আবশ্যক */
      if (!waRaw && !fb) return feedback.show('WhatsApp নম্বর অথবা Facebook আইডি — যেকোনো একটি অবশ্যই দিতে হবে।', waIn);
      if (pin && !/^\d{3,8}$/.test(pin)) return feedback.show('পিন ৩-৮ ডিজিটের সংখ্যা হবে', pinIn);
      var fee = 0;
      if (!isEdit) {
        var feeRaw = cleanText(enDigits(feeIn.value));
        if (!feeRaw) return feedback.show('ভর্তি হাদিয়ার পরিমাণ দিন', feeIn);
        if (!/^\d+(?:\.\d{1,2})?$/.test(feeRaw) || Number(feeRaw) <= 0) {
          return feedback.show('সঠিক ভর্তি হাদিয়ার পরিমাণ দিন (০ এর বেশি)', feeIn);
        }
        fee = Number(feeRaw);
      }

      saveState.busy('সংরক্ষণ হচ্ছে…');

      try {
        /* utils লোড হওয়ার পর ফোন/WhatsApp আবার যাচাই (রেজিস্ট্রেশন মডালের মতোই) */
        await PhoneInput.ensureAssets();
        await PhoneInput.waitForUtils(phoneCtrl && phoneCtrl.iti);
        await PhoneInput.waitForUtils(waCtrl && waCtrl.iti);
        if (!validatePhoneField(true)) { saveState.idle(); return phoneIn.focus(); }
        if (waRaw && !validateWaField(true)) { saveState.idle(); return waIn.focus(); }
        phone = PhoneInput.number(phoneCtrl && phoneCtrl.iti) || PhoneInput.normalizeDigits(phoneRaw);
        wa = waRaw ? (PhoneInput.number(waCtrl && waCtrl.iti) || PhoneInput.normalizeDigits(waRaw)) : '';
        var phoneCc = PhoneInput.countryIso(phoneCtrl && phoneCtrl.iti);
        var waCc = waRaw ? PhoneInput.countryIso(waCtrl && waCtrl.iti) : '';

        if (isEdit) {
          /* ব্যক্তিগত তথ্য ভর্তি রেকর্ডে (student_admissions) লেখা হয়;
             students সারি admission_row_id দিয়ে সেই রেকর্ড থেকেই সিঙ্ক থাকে */
          var r = await sb.rpc('admin_update_student', {
            p_id: student.id,
            p_name: name,
            p_phone: phone,
            p_phone_country: phoneCc || '',
            p_whatsapp: wa || '',
            p_whatsapp_country: waCc || '',
            p_facebook: fb || '',
            p_institution: instSel.value,
            p_referral_id: cleanText(refIn.value) || '',
            p_roll: roll,
            p_link_pin: pin || ''
          });
          if (r.error) throw r.error;
          var updated = r.data && r.data.student;
          if (updated) {
            S.students = S.students.map(function (s) { return s.id === student.id ? updated : s; });
          }
          rebuildIndex();
          syncStudentBatchCache(batchId);
          modal.close();
          toast('সংরক্ষণ হয়েছে ✓');
          if (onSaved) onSaved();
        } else {
          var res = await sb.rpc('admin_add_student', {
            p_batch_id: batchId,
            p_full_name: name,
            p_phone: phone,
            p_phone_country: phoneCc || '',
            p_whatsapp: wa || '',
            p_whatsapp_country: waCc || '',
            p_facebook: fb || '',
            p_institution: instSel.value,
            p_referral_id: cleanText(refIn.value) || '',
            p_roll: roll || '',
            p_link_pin: pin || '',
            p_amount: fee,
            p_payment_status: paySel.value
          });
          if (res.error) throw res.error;
          var d = res.data || {};
          if (d.student) S.students.push(d.student);
          rebuildIndex();
          syncStudentBatchCache(batchId);
          modal.close();
          toast('যোগ হয়েছে ✓ রেজিস্ট্রেশন: ' + (d.regId || '—')
            + ' · ভর্তি আইডি: ' + (d.admissionId || '—')
            + ' · রোল: ' + bnDigits(String(d.roll || '—'))
            + ' · হাদিয়া: ' + bnDigits(String(d.amount == null ? '—' : d.amount))
            + (d.paymentStatus === 'pending' ? ' (বাকি)' : ' (পরিশোধিত)'));
          if (onSaved) onSaved();
        }
      } catch (err) {
        feedback.show(errText(err, 'এই রোল এই ব্যাচে আগেই আছে'));
        saveState.idle();
      }
    });

    var card = h('div', { class:'modal-card registration-modal', role:'dialog', 'aria-modal':'true' },
      h('button', { type:'button', class:'modal-close', 'aria-label':'বন্ধ করুন', text:'×', onclick: function () { modal.close(); } }),
      h('h3', { text: isEdit ? 'স্টুডেন্ট সম্পাদনা' : 'নতুন স্টুডেন্ট' }),
      form);
    var modal = openCenteredModal(card, {
      backdropClass:'registration-backdrop', lockScroll:true,
      onClose: function () {
        if (phoneCtrl) phoneCtrl.destroy();
        if (waCtrl) waCtrl.destroy();
      }
    });
    closeBtn.onclick = modal.close;
    var first = modal.host.querySelector('input, select');
    if (first) { try { first.focus(); } catch (e) {} }
    /* ইনপুট DOM-এ যুক্ত হওয়ার পরেই intl-tel-input চালু — পতাকা ও দেশ-নির্বাচক নিশ্চিত */
    PhoneInput.ensureAssets().then(function (ok) {
      if (ok && modal.host.classList.contains('open')) initIntlInputs();
    });
  }

window.AttendanceFeatureViews.students = viewStudents;
