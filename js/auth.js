/* Authentication form handlers for the separate login and registration pages. */
(function (global) {
  'use strict';

  function createAuthForms(deps) {
    function element(id) {
      var el = document.getElementById(id);
      if (!el) throw new Error('Authentication page is missing #' + id);
      return el;
    }

    function setError(el, message) {
      el.textContent = message || '';
      el.hidden = !message;
    }

    function initLogin(msg) {
      var form = element('loginForm');
      var error = element('loginError');
      var email = element('loginEmail');
      var password = element('loginPassword');
      var button = element('loginSubmit');
      setError(error, msg);

      var configLink = document.getElementById('configLink');
      if (configLink) {
        configLink.hidden = !deps.hasEditableConfig();
        configLink.addEventListener('click', function (e) {
          e.preventDefault();
          deps.clearConfig();
        });
      }

      form.addEventListener('submit', async function (e) {
        e.preventDefault();
        setError(error, '');
        var em = deps.cleanText(email.value).toLowerCase();
        if (!em || !password.value) { setError(error, 'ইমেইল ও পাসওয়ার্ড দিন'); return; }
        button.disabled = true;
        button.textContent = 'লগইন হচ্ছে…';
        try {
          var r = await deps.getClient().auth.signInWithPassword({ email: em, password: password.value });
          if (r.error) throw r.error;
          deps.setUser(r.data.user || (r.data.session && r.data.session.user));
          await deps.startApp();
          return;
        } catch (err) {
          setError(error, deps.errText(err));
        }
        button.disabled = false;
        button.textContent = 'লগইন';
      });
      button.disabled = false;
    }

    function initRegister() {
      var form = element('registerForm');
      var error = element('registerError');
      var name = element('registerName');
      var email = element('registerEmail');
      var password = element('registerPassword');
      var passwordConfirm = element('registerPasswordConfirm');
      var button = element('registerSubmit');
      var body = element('authBody');

      form.addEventListener('submit', async function (e) {
        e.preventDefault();
        setError(error, '');
        var nm = deps.cleanText(name.value);
        var em = deps.cleanText(email.value).toLowerCase();
        var pw = password.value || '';
        if (!nm) { setError(error, 'নাম লিখুন'); name.focus(); return; }
        if (nm.length > 60) { setError(error, 'নাম ৬০ অক্ষরের বেশি নয়'); name.focus(); return; }
        if (!em || !deps.validEmail(em)) { setError(error, 'সঠিক ইমেইল দিন'); email.focus(); return; }
        if (pw.length < 6) { setError(error, 'পাসওয়ার্ড কমপক্ষে ৬ অক্ষর'); password.focus(); return; }
        if (pw !== passwordConfirm.value) { setError(error, 'দুই পাসওয়ার্ড মিলছে না'); passwordConfirm.focus(); return; }
        button.disabled = true;
        button.textContent = 'রেজিস্ট্রেশন হচ্ছে…';
        try {
          var r = await deps.getClient().auth.signUp({ email: em, password: pw, options: { data: { full_name: nm } } });
          if (r.error) throw r.error;
          var u = r.data && r.data.user;
          if (u && Array.isArray(u.identities) && u.identities.length === 0 && !(r.data && r.data.session)) {
            setError(error, 'এই ইমেইল আগেই ব্যবহৃত। লগইন করুন।');
            button.disabled = false;
            button.textContent = 'রেজিস্ট্রেশন করুন';
            return;
          }
          if (r.data && r.data.session) {
            deps.setUser(r.data.session.user || u);
            deps.saveUstazaName(nm);
            await deps.startApp();
            return;
          }
          document.getElementById('authTitle').textContent = 'রেজিস্ট্রেশন সফল';
          document.getElementById('authSubtitle').textContent = 'ইমেইল যাচাই করুন';
          body.textContent = '';
          body.appendChild(deps.h('p', { class:'hint', text: em + ' ঠিকানায় একটি যাচাইকরণ লিংক পাঠানো হয়েছে। ইনবক্স (বা স্প্যাম) চেক করে লিংকে ক্লিক করুন।' }));
          body.appendChild(deps.h('a', { class:'btn block', href:'login/', text:'লগইন স্ক্রিনে যান' }));
        } catch (err) {
          setError(error, deps.errText(err));
          button.disabled = false;
          button.textContent = 'রেজিস্ট্রেশন করুন';
        }
      });
    }

    return { initLogin: initLogin, initRegister: initRegister };
  }

  global.AttendanceAuth = { create: createAuthForms };
})(window);
