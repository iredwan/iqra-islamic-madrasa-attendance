window.AttendanceFeatureViews = window.AttendanceFeatureViews || {};
  /* ============================================================
     VIEW — ব্যাচ ম্যানেজমেন্ট (শুধু admin)
     ============================================================ */
  function viewBatches(main, token) {
    var T = S.bat;
    var listBox = h('div');
    var content = h('div', { class:'content' });
    var countEl = h('span', { class:'count', text:'0' });
    var currentCounts = null;

    var search = searchInput({
      placeholder:'ব্যাচ বা উস্তাজার নাম দিয়ে খুঁজুন',
      value: T.q,
      onInput: function (v) { T.q = v; renderList(currentCounts); }
    });

    main.appendChild(h('section', { class:'band' },
      h('div', { class:'band-head' },
        h('h1', { text:'ব্যাচ ম্যানেজমেন্ট' }),
        h('button', {
          type:'button', class:'btn small', title:'নতুন ব্যাচ',
          onclick: function () { openBatchForm(null); }
        }, ico('plus'), 'নতুন ব্যাচ')),
      h('p', { class:'hint', style:'color:var(--band-soft);margin:0 0 12px', text:'ব্যাচ তৈরি, সম্পাদনা, মুছে ফেলা, প্রধান উস্তাজা ও রেজিস্ট্রেশন নিয়ন্ত্রণ করুন।' }),
      h('div', { class:'tools' },
        h('div', { style:'flex:1;min-width:0' }, search))));
    main.appendChild(content);
    content.appendChild(countHeading('ব্যাচ তালিকা', countEl));
    content.appendChild(listBox);

    function deleteBatch(b) {
      if (!isAdmin()) { toast('ব্যাচ মুছতে admin-এর অনুমতি লাগবে', true); return; }
      confirmBox('"' + b.name + '" ব্যাচ ও এর সব স্টুডেন্ট, রিপোর্ট মুছে যাবে। নিশ্চিত?', 'হ্যাঁ, মুছুন', async function () {
        try {
          /* ব্যাচের সব স্টুডেন্ট আগে সরিয়ে ফেলা হয় — DB-তে ON DELETE CASCADE না থাকলেও
             ওই ব্যাচের কোনো স্টুডেন্ট ডাটা থেকে যায় না */
          var rs = await sb.from('students').delete().eq('batch_id', b.id);
          if (rs.error) throw rs.error;
          var r = await sb.from('batches').delete().eq('id', b.id);
          if (r.error) throw r.error;
          S.batches = S.batches.filter(function (x) { return x.id !== b.id; });
          S.students = S.students.filter(function (x) { return x.batch_id !== b.id; });
          delete S.studentBatches[b.id];
          LS.del(studentCacheKey(b.id));
          S.sessions = S.sessions.filter(function (x) { return x.batch_id !== b.id; });
          rebuildIndex();
          if (S.stu.batchId === b.id) S.stu.batchId = null;
          if (S.att.batchId === b.id) S.att.batchId = null;
          toast('ব্যাচ মুছে ফেলা হয়েছে');
          go();
        } catch (e) { toastError(e); }
      });
    }

    /* ব্যাচ তৈরি ও সম্পাদনার শিট — নাম, প্রধান উস্তাজা ও রেজিস্ট্রেশন একসাথে। */
    function openBatchForm(batch) {
      if (!isAdmin()) return;
      var isEdit = !!batch;
      var feedback = formFeedback();
      var nameIn = h('input', { class:'text-input', type:'text', maxlength:'40', placeholder:'ব্যাচের নাম', value: batch ? batch.name : '' });
      var ustazaSel = h('select', { class:'sel', 'aria-label':'প্রধান (লিড) উস্তাজা' });
      ustazaSel.appendChild(h('option', { value:'', text:'— প্রধান (লিড) উস্তাজা নেই —' }));
      /* প্রধান উস্তাজা: উস্তাজা অথবা Admin-ও দায়িত্ব পেতে পারেন */
      S.members.filter(function (m) { return m.role === 'ustaza' || m.role === 'admin'; }).forEach(function (m) {
        ustazaSel.appendChild(h('option', {
          value: m.user_id,
          text: (m.full_name || roleLabel(m.role)) + ' (' + roleLabel(m.role) + ')'
        }));
      });
      ustazaSel.value = batch ? (batch.primary_ustaza_id || '') : '';

      /* সহকারী উস্তাজা — একাধিক সিলেক্ট করা যায় (প্রধান/লিড উস্তাজা আলাদা)।
         Admin-কেও সহকারী হিসেবে বেছে নেওয়া যায় — তিনিও আয়ের অংশ পান */
      var assistantIdsInit = (batch && Array.isArray(batch.assistant_ustaza_ids)) ? batch.assistant_ustaza_ids : [];
      var assistantBox = h('div', { class:'assistant-list', role:'group', 'aria-label':'সহকারী উস্তাজা' });
      var assistantChecks = [];
      S.members.filter(function (m) { return m.role === 'ustaza' || m.role === 'admin'; }).forEach(function (m) {
        var cb = h('input', { type:'checkbox', checked: assistantIdsInit.indexOf(m.user_id) !== -1 });
        assistantChecks.push({ id: m.user_id, cb: cb });
        assistantBox.appendChild(h('label', { class:'check-row assistant-row' },
          cb, h('span', { text: (m.full_name || roleLabel(m.role)) + ' (' + roleLabel(m.role) + ')' })));
      });
      if (!assistantChecks.length) {
        assistantBox.appendChild(h('p', { class:'hint', style:'margin:6px 0', text:'কোনো উস্তাজা নেই।' }));
      }
      /* যিনি প্রধান (লিড) উস্তাজা হয়েছেন তিনি সহকারী হিসেবে চেক করা যাবে না */
      function syncAssistantAvailability() {
        assistantChecks.forEach(function (it) {
          var isLead = !!ustazaSel.value && it.id === ustazaSel.value;
          it.cb.disabled = isLead;
          if (isLead) it.cb.checked = false;
        });
      }
      ustazaSel.addEventListener('change', syncAssistantAvailability);
      syncAssistantAvailability();
      var dateF = dateField({ value: batch ? (batch.class_start_date || '') : '', ariaLabel:'ক্লাস শুরুর তারিখ' });
      var statusSel = h('select', { class:'sel', 'aria-label':'ব্যাচের অবস্থা' });
      statusSel.appendChild(h('option', { value:'running', text:'চলমান', selected: !batch || (batch.status || 'running') !== 'completed' }));
      statusSel.appendChild(h('option', { value:'completed', text:'সম্পন্ন', selected: !!(batch && batch.status === 'completed') }));
      var waLinkIn = h('input', { class:'text-input', type:'url', inputmode:'url', maxlength:'500', placeholder:'https://chat.whatsapp.com/...', value: batch ? (batch.whatsapp_group_link || '') : '' });
      var msLinkIn = h('input', { class:'text-input', type:'url', inputmode:'url', maxlength:'500', placeholder:'https://m.me/...', value: batch ? (batch.messenger_group_link || '') : '' });
      var admCheck = h('input', { type:'checkbox', checked: !!(batch && batch.admission_open) });
      var regCheck = h('input', { type:'checkbox', checked: !!(batch && batch.registration_open) });
      var saveBtn = h('button', { type:'submit', class:'btn small', text: isEdit ? 'সংরক্ষণ করুন' : 'যুক্ত করুন' });
      var saveState = buttonState(saveBtn);
      var closeBtn = h('button', { type:'button', class:'btn small', text:'বন্ধ করুন' });

      var form = h('form', { class:'registration-modal-form', autocomplete:'off', novalidate:'' },
        h('div', { class:'registration-modal-body' },
        feedback.el,
        formField('ব্যাচের নাম', nameIn),
        formField('প্রধান (লিড) উস্তাজা', ustazaSel, { select:true, required:false }),
        formField('সহকারী উস্তাজা (একাধিক বেছে নেওয়া যাবে)', assistantBox, { required:false }),
        h('p', { class:'hint', style:'margin:-8px 0 14px', text:'একটি ব্যাচে একজন প্রধান (লিড) উস্তাজা ও একাধিক সহকারী উস্তাজা থাকতে পারেন। প্রধান ও সহকারী উস্তাজা হিসেবে উস্তাজা বা Admin-কে বেছে নেওয়া যায় (তাঁরা ওই ব্যাচের আয়ের অংশ পাবেন)।' }),
        formField('ব্যাচের অবস্থা', statusSel, { select:true, required:false }),
        formField('ক্লাস শুরুর তারিখ', dateF.el, { optional:true }),
        h('p', { class:'hint', style:'margin:-8px 0 14px', text:'ওয়েবসাইটের ফ্রি-ক্লাস সেকশনে চালু ব্যাচের এই তারিখ দেখানো হয়; তারিখ পার হলে "এই ব্যাচে ক্লাস চলছে" দেখায়। ফাঁকা রাখলে কিছু দেখানো হয় না।' }),
        formField('WhatsApp গ্রুপ লিংক', waLinkIn, { optional:true }),
        formField('Messenger গ্রুপ লিংক', msLinkIn, { optional:true }),
        h('p', { class:'hint', style:'margin:-8px 0 14px', text:'ঐচ্ছিক — ব্যাচের স্টুডেন্টদের জন্য গ্রুপের ইনভাইট লিংক। ব্যাচ কার্ডে WhatsApp ও Messenger বাটন হিসেবে দেখানো হবে।' }),
        h('div', { class:'form-field' },
          h('label', { class:'check-row' }, admCheck, h('span', { text:'এই ব্যাচে ভর্তি চালু রাখুন' }))),
        h('p', { class:'hint', style:'margin:0 0 14px', text:'ভর্তি চালু থাকলে এখানে সরাসরি রেজিস্ট্রেশন হবে না — ভর্তি সম্পন্ন হলে স্টুডেন্ট সরাসরি এই ব্যাচে যুক্ত হবে। একাধিক ব্যাচে ভর্তি চালু থাকলে সর্বশেষ তৈরি ব্যাচে যুক্ত হবে।' }),
        h('div', { class:'form-field' },
          h('label', { class:'check-row' }, regCheck, h('span', { text:'এই ব্যাচে রেজিস্ট্রেশন চালু রাখুন' }))),
        h('p', { class:'hint', style:'margin:0', text:'এক ব্যাচে রেজিস্ট্রেশন চালু করলে অন্য চালু ব্যাচ স্বয়ংক্রিয়ভাবে বন্ধ হয়ে যায় — ওয়েবসাইটের ফর্মে জমা নতুন স্টুডেন্টরা চালু ব্যাচে যুক্ত হবে।' })),
        h('div', { class:'modal-actions' }, closeBtn, saveBtn));

      form.addEventListener('submit', async function (e) {
        e.preventDefault();
        var name = cleanText(nameIn.value);
        if (!name) return feedback.show('ব্যাচের নাম লিখুন', nameIn);
        var dup = S.batches.some(function (x) {
          return x.name.toLowerCase() === name.toLowerCase() && (!isEdit || x.id !== batch.id);
        });
        if (dup) return feedback.show('এই নামে ব্যাচ আছে', nameIn);
        var batchStatus = statusSel.value === 'completed' ? 'completed' : 'running';
        var waLink = cleanText(waLinkIn.value) || null;
        var msLink = cleanText(msLinkIn.value) || null;
        if (waLink && !/^https?:\/\/(chat\.whatsapp\.com|wa\.me)\/[^\s]+$/i.test(waLink)) {
          return feedback.show('সঠিক WhatsApp গ্রুপ লিংক দিন (যেমন: https://chat.whatsapp.com/...)', waLinkIn);
        }
        if (msLink && !/^https?:\/\/(m\.me|(www\.)?messenger\.com|(www\.|web\.)?facebook\.com)\/[^\s]+$/i.test(msLink)) {
          return feedback.show('সঠিক Messenger গ্রুপ লিংক দিন (যেমন: https://m.me/...)', msLinkIn);
        }
        var wantOpen = regCheck.checked;
        var wasOpen = !!(batch && batch.registration_open);
        var wantAdmission = admCheck.checked;
        var wasAdmission = !!(batch && batch.admission_open);
        var ustazaId = ustazaSel.value || null;
        var ustazaChanged = isEdit && (batch.primary_ustaza_id || null) !== ustazaId;
        var assistantIds = assistantChecks.filter(function (it) {
          return it.cb.checked && !it.cb.disabled && it.id !== ustazaId;
        }).map(function (it) { return it.id; });
        var regChanged = wantOpen !== wasOpen;
        var admissionChanged = wantAdmission !== wasAdmission;

        saveState.busy('সংরক্ষণ হচ্ছে…');
        try {
          if (isEdit) {
            var payload = {};
            if (name !== batch.name) payload.name = name;
            if (ustazaChanged) payload.primary_ustaza_id = ustazaId;
            if (!sameIdSet(assistantIds, batch.assistant_ustaza_ids || [])) payload.assistant_ustaza_ids = assistantIds;
            if ((dateF.get() || null) !== (batch.class_start_date || null)) payload.class_start_date = dateF.get() || null;
            if (batchStatus !== (batch.status || 'running')) payload.status = batchStatus;
            if (waLink !== (batch.whatsapp_group_link || null)) payload.whatsapp_group_link = waLink;
            if (msLink !== (batch.messenger_group_link || null)) payload.messenger_group_link = msLink;
            if (admissionChanged) payload.admission_open = wantAdmission;
            if (Object.keys(payload).length) {
              var r = await sb.from('batches').update(payload).eq('id', batch.id).select().single();
              if (r.error) throw r.error;
              var cur = batchById(batch.id);
              cur.name = r.data.name;
              cur.primary_ustaza_id = r.data.primary_ustaza_id;
              cur.assistant_ustaza_ids = Array.isArray(r.data.assistant_ustaza_ids) ? r.data.assistant_ustaza_ids.slice() : [];
              cur.class_start_date = r.data.class_start_date;
              cur.status = r.data.status || 'running';
              cur.admission_open = !!r.data.admission_open;
              cur.whatsapp_group_link = r.data.whatsapp_group_link || null;
              cur.messenger_group_link = r.data.messenger_group_link || null;
            }
            if (regChanged) {
              var rr = await sb.rpc('set_batch_registration', { p_batch_id: batch.id, p_open: wantOpen });
              if (rr.error) throw rr.error;
              S.batches.forEach(function (b) {
                b.registration_open = b.id === batch.id ? wantOpen : false;
              });
            }
            modal.close();
            toast('সংরক্ষণ হয়েছে ✓');
          } else {
            var r2 = await sb.from('batches').insert({
              name: name, created_by: S.user.id,
              primary_ustaza_id: ustazaId,
              assistant_ustaza_ids: assistantIds,
              class_start_date: dateF.get() || null,
              status: batchStatus,
              admission_open: wantAdmission,
              whatsapp_group_link: waLink,
              messenger_group_link: msLink
            }).select().single();
            if (r2.error) throw r2.error;
            S.batches.push(r2.data);
            if (wantOpen) {
              var rr2 = await sb.rpc('set_batch_registration', { p_batch_id: r2.data.id, p_open: true });
              if (rr2.error) {
                r2.data.registration_open = false;
                modal.close();
                T.q = '';
                toast('ব্যাচ তৈরি হয়েছে, কিন্তু রেজিস্ট্রেশন চালু করা যায়নি — আবার চেষ্টা করুন', true);
                if (token === S.rid) go();
                return;
              }
              S.batches.forEach(function (b) { b.registration_open = b.id === r2.data.id; });
            }
            modal.close();
            T.q = '';
            toast('নতুন ব্যাচ যুক্ত হয়েছে');
          }
          if (token === S.rid) go();
        } catch (err) {
          feedback.show(errText(err, 'এই নামে ব্যাচ আগেই আছে'));
          saveState.idle();
        }
      });

      /* রেজিস্ট্রেশন পেজের মতোই শেয়ার্ড সেন্টারড registration-modal কার্ড */
      var card = h('div', { class:'modal-card registration-modal', role:'dialog', 'aria-modal':'true' },
        h('button', { type:'button', class:'modal-close', 'aria-label':'বন্ধ করুন', text:'✕', onclick: function () { modal.close(); } }),
        h('h3', { text: isEdit ? 'ব্যাচ সম্পাদনা' : 'নতুন ব্যাচ' }),
        form);
      var modal = openCenteredModal(card, { backdropClass:'registration-backdrop', lockScroll:true });
      closeBtn.onclick = modal.close;
    }

    function openStudents(b) {
      S.stu.batchId = b.id;
      S.stu.q = '';
      go('students');
    }

    /* ব্যাচের সব তথ্য — তালিকার সারিতে না দেখিয়ে শুধু eye বাটনের মোডালে দেখানো হয়। */
    function openBatchDetails(b) {
      function val(v) { return (v == null || String(v).trim() === '') ? '—' : String(v); }
      function detailRow(label, value) {
        var content = value && value.nodeType ? value : h('b', { text: val(value) });
        return h('div', { class:'record-view-row' },
          h('span', { text:label }),
          h('span', { class:'record-view-val' }, content));
      }
      function linkRow(label, href) {
        return detailRow(label, href
          ? h('a', { href:href, target:'_blank', rel:'noopener noreferrer', text:href })
          : '');
      }
      var count = currentCounts && typeof currentCounts[b.id] === 'number' ? currentCounts[b.id] : null;
      var rows = [
        detailRow('ব্যাচের নাম', b.name),
        detailRow('স্টুডেন্ট সংখ্যা', count == null ? 'লোড হচ্ছে…' : bnDigits(String(count)) + ' জন'),
        detailRow('প্রধান (লিড) উস্তাজা', primaryUstazaName(b.id)),
        detailRow('সহকারী উস্তাজা', assistantUstazaNames(b)),
        detailRow('ক্লাস শুরুর তারিখ', b.class_start_date ? bnDigits(fmtDate(b.class_start_date)) : ''),
        detailRow('ব্যাচের অবস্থা', b.status === 'completed' ? 'সম্পন্ন' : 'চলমান'),
        detailRow('ভর্তি চালু', b.admission_open ? 'হ্যাঁ' : 'না'),
        detailRow('রেজিস্ট্রেশন চালু', b.registration_open ? 'হ্যাঁ' : 'না'),
        linkRow('WhatsApp গ্রুপ লিংক', b.whatsapp_group_link || ''),
        linkRow('Messenger গ্রুপ লিংক', b.messenger_group_link || '')
      ];
      if (b.created_at) rows.push(detailRow('তৈরি হয়েছে', bnDigits(fmtTime(b.created_at))));
      var closeBtn = h('button', { type:'button', class:'btn small', text:'বন্ধ করুন' });
      var card = h('div', { class:'modal-card registration-modal', role:'dialog', 'aria-modal':'true' },
        h('button', { type:'button', class:'modal-close', 'aria-label':'বন্ধ করুন', text:'✕', onclick: function () { modal.close(); } }),
        h('h3', { text: b.name || 'ব্যাচের তথ্য' }),
        h('div', { class:'registration-modal-body' }, h('div', { class:'record-view-list' }, rows)),
        h('div', { class:'modal-actions' }, closeBtn));
      var modal = openCenteredModal(card, { backdropClass:'registration-backdrop', lockScroll:true });
      closeBtn.onclick = modal.close;
    }

    /* সার্চ নরমালাইজ — বাংলা/ইংরেজি সংখ্যা ও বড়-ছোট হরফ এক করে মেলানো হয় */
    function normText(s) { return enDigits(s).toLowerCase(); }

    function assistantUstazaNames(b) {
      if (!b || !Array.isArray(b.assistant_ustaza_ids)) return '';
      return b.assistant_ustaza_ids.map(function (id) {
        var m = memberById(id);
        return m ? (m.full_name || roleLabel(m.role)) : '';
      }).filter(Boolean).join(', ');
    }

    function sameIdSet(a, b) {
      a = Array.isArray(a) ? a : [];
      b = Array.isArray(b) ? b : [];
      if (a.length !== b.length) return false;
      for (var i = 0; i < a.length; i++) if (b.indexOf(a[i]) === -1) return false;
      return true;
    }

    function renderList(counts) {
      currentCounts = counts || null;
      var q = normText(T.q).trim();
      var list = q ? S.batches.filter(function (b) {
        return normText(b.name).indexOf(q) !== -1
          || normText(primaryUstazaName(b.id)).indexOf(q) !== -1
          || normText(assistantUstazaNames(b)).indexOf(q) !== -1;
      }) : S.batches;
      countEl.textContent = bnDigits(
        q && list.length !== S.batches.length
          ? list.length + '/' + S.batches.length
          : String(S.batches.length));
      listBox.textContent = '';
      if (!S.batches.length) {
        listBox.appendChild(emptyState('কোনো ব্যাচ নেই। উপরের "নতুন ব্যাচ" বাটন থেকে প্রথম ব্যাচটি যোগ করুন।'));
        return;
      }
      if (!list.length) {
        listBox.appendChild(emptyState('এই খোঁজে কোনো ব্যাচ পাওয়া যায়নি।'));
        return;
      }
      list.forEach(function (b) {
        /* ব্যাচের নামের নিচে শুধু চালু থাকা স্ট্যাটাসগুলো (ভর্তি চালু / রেজিস্ট্রেশন
           চালু) এক লাইনে দেখা যায়; কোনোটাই চালু না থাকলে কিছু দেখানো হয় না।
           বাকি বিস্তারিত eye আইকনের মোডালে দেখা যায়। */
        var acts = h('div', { class:'batch-acts' });
        acts.appendChild(h('button', {
          type:'button', class:'batch-action action-view', title:'স্টুডেন্ট দেখুন',
          'aria-label': b.name + ' ব্যাচের স্টুডেন্ট তালিকা দেখুন',
          onclick: function () { openStudents(b); }
        }, ico('users')));
        acts.appendChild(h('button', {
          type:'button', class:'batch-action action-eye', title:'ব্যাচের তথ্য দেখুন',
          'aria-label': b.name + ' ব্যাচের তথ্য দেখুন',
          onclick: function () { openBatchDetails(b); }
        }, ico('eye')));
        acts.appendChild(h('button', {
          type:'button', class:'batch-action action-edit', title:'সম্পাদনা',
          'aria-label': b.name + ' ব্যাচ সম্পাদনা করুন',
          onclick: function () { openBatchForm(b); }
        }, ico('edit')));
        acts.appendChild(h('button', {
          type:'button', class:'batch-action action-delete', title:'ব্যাচ মুছুন',
          'aria-label': b.name + ' ব্যাচ মুছে ফেলুন',
          onclick: function () { deleteBatch(b); }
        }, ico('trash')));

        var infoEl = h('div', { class:'batch-info' }, h('b', { text: b.name }));
        if (b.admission_open || b.registration_open) {
          var flagsEl = h('div', { class:'batch-meta batch-flags' });
          if (b.registration_open) {
            flagsEl.appendChild(h('span', { class:'batch-stat open', text:'রেজিস্ট্রেশন চালু' }));
          }
          if (b.admission_open) {
            flagsEl.appendChild(h('span', { class:'batch-stat open', text:'ভর্তি চালু' }));
          }
          infoEl.appendChild(flagsEl);
        }
        listBox.appendChild(h('div', { class:'batch-card' }, infoEl, acts));
      });
    }

    if (!S.batches.length) { renderList({}); return; }
    listBox.appendChild(loader('ব্যাচের স্টুডেন্ট সংখ্যা লোড হচ্ছে…'));
    loadStudentsForBatches(S.batches.map(function (b) { return b.id; })).then(function () {
      if (token !== S.rid) return;
      var counts = {};
      S.batches.forEach(function (b) { counts[b.id] = studentsOf(b.id, true).length; });
      renderList(counts);
    }).catch(function (e) {
      if (token !== S.rid) return;
      listBox.textContent = '';
      listBox.appendChild(errorBox(e, function () { go(); }));
    });
  }

window.AttendanceFeatureViews.batches = viewBatches;
