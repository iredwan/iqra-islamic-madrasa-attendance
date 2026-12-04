window.AttendanceFeatureViews = window.AttendanceFeatureViews || {};
  function viewNotes(main, rid) {
    main.appendChild(band('আমার নোট',
      h('p', { style:'margin:0;color:var(--band-soft)', text:'নিজের জন্য ব্যক্তিগত নোট রাখুন অথবা একই মাদ্রাসার সবাইকে দেখান।' })));

    var heading = h('div', { class:'notes-heading' },
      h('div', {},
        h('h2', { text:'সংরক্ষিত নোট' }),
        h('p', { text:'ভিজিবিলিটি অনুযায়ী নোট দেখুন ও পরিচালনা করুন।' })));
    var addButton = h('button', { type:'button', class:'btn small', onclick:function () { openEditor(null); } },
      ico('plus'), 'নতুন নোট');
    heading.appendChild(addButton);

    var list = h('div', { class:'note-list', 'aria-live':'polite' });
    main.appendChild(h('div', { class:'content notes-page' }, heading, list));

    function isCurrent() { return S.view === 'notes' && S.rid === rid; }

    function openEditor(note) {
      var titleInput = h('input', {
        class:'text-input', type:'text', maxlength:'120', required:true,
        placeholder:'যেমন: ক্লাসের পরিকল্পনা',
        value:note ? note.title : ''
      });
      var detailsInput = h('textarea', {
        class:'text-input note-details-input', maxlength:'20000', required:true,
        rows:'7', placeholder:'আপনার নোটের বিস্তারিত এখানে লিখুন...',
        value:note ? note.details : ''
      });
      var onlyMe = h('input', {
        type:'radio', name:'noteVisibility', value:'only_me',
        checked:!note || note.visibility !== 'everyone'
      });
      var everyone = h('input', {
        type:'radio', name:'noteVisibility', value:'everyone',
        checked:!!(note && note.visibility === 'everyone')
      });
      var saveButton = h('button', { type:'submit', class:'btn' }, ico('save'),
        note ? 'পরিবর্তন সংরক্ষণ' : 'নোট সংরক্ষণ');
      var form = h('form', {
        class:'note-modal-form',
        onsubmit:function (ev) { saveNote(ev, note, titleInput, detailsInput, form, saveButton); }
      },
        h('label', { class:'field-label', for:'noteModalTitle', text:'টাইটেল' }),
        titleInput,
        h('label', { class:'field-label note-details-label', for:'noteModalDetails', text:'বিস্তারিত' }),
        detailsInput,
        h('fieldset', { class:'note-visibility' },
          h('legend', { text:'কারা দেখতে পারবে?' }),
          h('label', { class:'note-visibility-option' },
            onlyMe,
            h('span', {}, h('strong', { text:'শুধু আমি' }), h('small', { text:'অন্য কেউ এই নোট দেখতে পারবে না' }))),
          h('label', { class:'note-visibility-option' },
            everyone,
            h('span', {}, h('strong', { text:'সবার জন্য' }), h('small', { text:'একই মাদ্রাসার সদস্যরা দেখতে পাবেন' })))),
        h('div', { class:'note-form-actions' },
          h('button', { type:'button', class:'btn ghost', onclick:closeSheet }, 'বাতিল'),
          saveButton));
      titleInput.id = 'noteModalTitle';
      detailsInput.id = 'noteModalDetails';
      openSheet(note ? 'নোট সম্পাদনা' : 'নতুন নোট', form);
    }

    function openNoteShare(note) {
      var details = String(note.details || '');
      if (!details) return;

      /* অ্যাপ-স্কিম (whatsapp://, fb-messenger://) দিয়ে সরাসরি অ্যাপে যাওয়া।
         ১.২ সেকেন্ডে অ্যাপ না খুললে (ইনস্টল নেই/ডেস্কটপ) ওয়েব ফলব্যাক চলে। */
      function openAppOrFallback(schemeUrl, fallback) {
        var opened = false;
        function markOpened() { opened = true; }
        document.addEventListener('visibilitychange', markOpened, { once: true });
        window.addEventListener('pagehide', markOpened, { once: true });
        location.href = schemeUrl;
        setTimeout(function () {
          document.removeEventListener('visibilitychange', markOpened);
          window.removeEventListener('pagehide', markOpened);
          if (!opened && !document.hidden) fallback();
        }, 1200);
      }

      var whatsappBtn = h('button', {
        type:'button', class:'note-share-option whatsapp',
        onclick:function () {
          closeSheet();
          openAppOrFallback('whatsapp://send?text=' + encodeURIComponent(details), function () {
            window.open('https://wa.me/?text=' + encodeURIComponent(details), '_blank', 'noopener,noreferrer');
          });
        }
      },
        h('span', { class:'note-share-icon' },
          h('img', { src:'assets/icons/whatsapp.png', alt:'', 'aria-hidden':'true' })),
        h('span', {},
          h('strong', { text:'WhatsApp' }),
          h('small', { text:'সরাসরি WhatsApp অ্যাপ খুলবে' })));

      var messengerBtn = h('button', {
        type:'button', class:'note-share-option messenger',
        onclick:function () {
          closeSheet();
          if (/Android/i.test(navigator.userAgent)) {
            /* Android ACTION_SEND intent: লিংক নয় — নোটের লেখাটাই Messenger-এর
               কম্পোজারে আগে থেকে বসে যায় (সিস্টেম শেয়ার-শিট যা করে)।
               অ্যাপ ইনস্টল না থাকলে Chrome নিজেই fallback (messenger.com) খোলে। */
            location.href = 'intent://send#Intent;action=android.intent.action.SEND;type=text/plain;package=com.facebook.orca;S.android.intent.extra.TEXT=' +
              encodeURIComponent(details) +
              ';S.browser_fallback_url=' + encodeURIComponent('https://www.messenger.com/') + ';end';
            return;
          }
          if (navigator.share) {
            navigator.share({ text: details }).catch(function (e) {
              if (e && e.name === 'AbortError') return;
              copyText(details);
              window.open('https://www.messenger.com/', '_blank', 'noopener,noreferrer');
              toast('Messengerে বিস্তারিত পাঠাতে পেস্ট করুন');
            });
            return;
          }
          copyText(details);
          window.open('https://www.messenger.com/', '_blank', 'noopener,noreferrer');
          toast('Messengerে বিস্তারিত পাঠাতে পেস্ট করুন');
        }
      },
        h('span', { class:'note-share-icon' },
          h('img', { src:'assets/icons/messenger-logo.png', alt:'', 'aria-hidden':'true' })),
        h('span', {},
          h('strong', { text:'Messenger' }),
          h('small', { text:'সরাসরি Messenger অ্যাপ খুলবে' })));

      openSheet('নোট শেয়ার করুন', h('div', { class:'note-share-options' },
        h('p', { class:'note-share-hint', text:'শুধু নোটের বিস্তারিত পাঠানো হবে; টাইটেল যাবে না।' }),
        whatsappBtn,
        messengerBtn));
    }

    function openNoteView(note, authorName) {
      var updatedAt = note.updated_at || note.created_at;
      var visibility = note.visibility === 'everyone' ? 'সবাই দেখবে' : 'শুধু আমি';
      openSheet('নোট দেখুন', h('div', { class:'note-view' },
        h('h3', { class:'note-view-title', text:note.title, title:note.title }),
        h('div', { class:'note-view-meta' },
          h('span', { class:'note-visibility-badge ' + (note.visibility === 'everyone' ? 'everyone' : 'private'), text:visibility }),
          h('span', { text:authorName }),
          h('time', { class:'note-updated', datetime:updatedAt, text:fmtNoteDateTime(updatedAt) })),
        h('div', { class:'note-view-details', text:String(note.details || '') })));
    }

    function renderNotes(notes) {
      list.textContent = '';
      if (!notes.length) {
        list.appendChild(h('div', { class:'empty note-empty' },
          h('span', { class:'note-empty-icon' }, ico('file')),
          h('strong', { text:'এখনো কোনো নোট নেই' }),
          h('span', { text:'আপনার প্রথম নোটটি লিখে কাজ শুরু করুন।' })));
        return;
      }

      notes.forEach(function (note) {
        var updatedAt = note.updated_at || note.created_at;
        var isOwner = note.user_id === S.user.id;
        var author = memberById(note.user_id);
        var authorName = cleanText(author && author.full_name) || (isOwner ? currentUstazaName() : 'মাদ্রাসার সদস্য');
        var visibility = note.visibility === 'everyone' ? 'সবাই দেখবে' : 'শুধু আমি';
        var noteTime = fmtNoteDateTime(updatedAt);
        var actions = h('div', { class:'note-actions' });
        if (!isOwner) {
          actions.appendChild(h('button', {
            type:'button', class:'btn small ghost note-view',
            title:'নোট দেখুন',
            'aria-label':'নোট দেখুন',
            onclick:function () { openNoteView(note, authorName); }
          }, ico('eye'), 'দেখুন'));
        }
        actions.appendChild(h('button', {
          type:'button', class:'btn small ghost note-share',
          title:'নোট শেয়ার করুন',
          'aria-label':'নোট শেয়ার করুন',
          onclick:function () { openNoteShare(note); }
        }, ico('share'), 'শেয়ার'));
        actions.appendChild(h('button', {
          type:'button', class:'btn small ghost note-copy',
          'aria-label':'শুধু নোটের বিস্তারিত কপি করুন',
          onclick:function () { copyText(note.details); }
        }, ico('copy'), 'কপি'));
        if (isOwner) {
          actions.appendChild(h('button', {
            type:'button', class:'btn small action-edit',
            onclick:function () { openEditor(note); }
          }, ico('edit'), 'সম্পাদনা'));
          actions.appendChild(h('button', {
            type:'button', class:'btn small action-delete note-delete',
            onclick:function () {
              confirmBox('"' + note.title + '" নোটটি মুছে ফেলবেন?', 'মুছুন', function () {
                deleteNote(note);
              });
            }
          }, ico('trash'), 'মুছুন'));
        }
        list.appendChild(h('article', { class:'card note-card' },
          h('h3', { class:'note-card-title', text:note.title, title:note.title }),
          h('div', { class:'note-card-meta' },
            h('span', { class:'note-visibility-badge ' + (note.visibility === 'everyone' ? 'everyone' : 'private'),
              text:visibility }),
            h('p', { class:'note-author', text:authorName + (isOwner ? ' · আপনি' : '') }),
            h('time', { class:'note-updated', datetime:updatedAt, text:noteTime })),
          h('div', { class:'note-card-footer' }, actions)));
      });
    }

    async function loadNotes() {
      if (!isCurrent()) return;
      list.textContent = '';
      list.appendChild(h('div', { class:'empty note-empty', text:'নোট লোড হচ্ছে…' }));
      try {
        var result = await sb.from('user_notes')
          .select('id,user_id,madrasa_id,title,details,visibility,created_at,updated_at')
          .eq('madrasa_id', S.madrasa.id)
          .order('updated_at', { ascending:false });
        if (result.error) throw result.error;
        if (isCurrent()) renderNotes(result.data || []);
      } catch (e) {
        if (!isCurrent()) return;
        toastError(e);
        list.textContent = '';
        list.appendChild(h('div', { class:'empty note-empty' },
          h('span', { text:'নোট লোড করা যায়নি।' }),
          h('button', { type:'button', class:'link-btn', onclick:loadNotes }, 'আবার চেষ্টা করুন')));
      }
    }

    async function saveNote(ev, noteBeingEdited, titleInput, detailsInput, form, saveButton) {
      ev.preventDefault();
      var title = titleInput.value.trim();
      var details = detailsInput.value;
      if (!title || !details.trim()) {
        toast('টাইটেল ও বিস্তারিত লিখুন।', true);
        return;
      }

      var selectedVisibility = form.querySelector('input[name="noteVisibility"]:checked');
      var visibility = selectedVisibility ? selectedVisibility.value : 'only_me';
      saveButton.disabled = true;
      saveButton.textContent = 'সংরক্ষণ হচ্ছে…';
      try {
        var query = noteBeingEdited
          ? sb.from('user_notes').update({
            title:title, details:details, visibility:visibility, updated_at:new Date().toISOString()
          }).eq('id', noteBeingEdited.id).eq('user_id', S.user.id)
          : sb.from('user_notes').insert({
            user_id:S.user.id, madrasa_id:S.madrasa.id,
            title:title, details:details, visibility:visibility
          });
        var result = await query;
        if (result.error) throw result.error;
        closeSheet();
        toast(noteBeingEdited ? 'নোট আপডেট হয়েছে' : 'নোট সংরক্ষণ হয়েছে');
        await loadNotes();
      } catch (e) {
        toastError(e);
      } finally {
        saveButton.disabled = false;
        saveButton.textContent = noteBeingEdited ? 'পরিবর্তন সংরক্ষণ' : 'নোট সংরক্ষণ';
      }
    }

    async function deleteNote(note) {
      try {
        var result = await sb.from('user_notes').delete()
          .eq('id', note.id).eq('user_id', S.user.id);
        if (result.error) throw result.error;
        toast('নোট মুছে ফেলা হয়েছে');
        await loadNotes();
      } catch (e) { toastError(e); }
    }

    loadNotes();
  }

window.AttendanceFeatureViews.notes = viewNotes;
