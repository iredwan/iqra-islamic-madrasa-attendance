/* উস্তাজা রেজিস্ট্রেশন — দুই ধাপের পাবলিক ফর্ম
   ধাপ ১: ইমেইল যাচাই (Supabase Auth ইমেইল OTP — marketing-register-এর মতোই)
   ধাপ ২: সম্পূর্ণ ফর্ম পূরণ → RPC: register_ustaza (যাচাই করা সেশনের Bearer টোকেনসহ)
   ফিল্ড ভ্যালিডেশনে প্রজেক্টের রিইউজেবল প্যাটার্ন (Bootstrap is-invalid,
   error-msg, PhoneInput/intl-tel-input) ব্যবহার করা হয়েছে। */
(function () {
  'use strict';

  /* কেন্দ্রীয় কনফিগ: ../js/config.js (window.IIM_SUPABASE_CONFIG) */
  var SUPABASE = window.IIM_SUPABASE_CONFIG || { url: '', key: '' };

  var form = document.getElementById('uzForm');
  var errorBox = document.getElementById('uzFormError');
  var submitBtn = document.getElementById('uzSubmit');
  var successBox = document.getElementById('uzSuccess');
  var successText = document.getElementById('uzSuccessText');
  if (!form) return;

  var step1 = document.getElementById('uzStep1');
  var step2 = document.getElementById('uzStep2');
  var tab1 = document.getElementById('uzStepTab1');
  var tab2 = document.getElementById('uzStepTab2');
  var stepsList = document.getElementById('uzSteps');
  var nextBtn = document.getElementById('uzNextBtn');
  var codeBlock = document.getElementById('uzCodeBlock');
  var codeSentNote = document.getElementById('uzCodeSentNote');
  var codeInput = document.getElementById('uzCode');
  var verifyBtn = document.getElementById('uzVerifyBtn');
  var resendBtn = document.getElementById('uzResendBtn');
  var editEmailBtn = document.getElementById('uzEditEmailBtn');
  var step1Hint = document.getElementById('uzStep1Hint');
  var step1Captcha = document.getElementById('uzStep1Captcha');
  var verifiedEmailEl = document.getElementById('uzVerifiedEmail');


  var FIELDS = ['uzName', 'uzEducation', 'uzPhone', 'uzWhatsapp', 'uzFacebook', 'uzOperator', 'uzPayoutNumber', 'uzDistrict', 'uzUpazila', 'uzPassword', 'uzPasswordConfirm']; 

  var step = 1;
  var verifiedEmail = '';
  var emailToken = '';
  var resendTimer = null;
  var resendUntil = 0;
  /* আগেই রেজিস্ট্রেশন করা ইমেইল — ব্লার করলেও এই এরর মুছে যায় না */
  var blockedEmail = '';
  var blockedEmailMsg = '';

  function el(id) { return document.getElementById(id); }
  function setError(inputEl, errEl, message) {
    if (!inputEl) return;
    if (errEl) errEl.textContent = message || '';
    inputEl.classList.remove('is-invalid', 'is-valid');
    if (message) inputEl.classList.add('is-invalid');
    else if (String(inputEl.value || '').trim()) inputEl.classList.add('is-valid');
  }
  function showFormError(msg) {
    errorBox.textContent = msg || '';
    errorBox.hidden = !msg;
  }
  function setLoading(btn, loading, loadingText, idleText) {
    if (!btn) return;
    btn.disabled = !!loading;
    var label = btn.querySelector('.btn-label');
    var spinner = btn.querySelector('.btn-spinner');
    if (label) label.textContent = loading ? loadingText : idleText;
    if (spinner) spinner.classList.toggle('d-none', !loading);
  }

  /* ---------- Cloudflare Turnstile CAPTCHA (landing.js-এর মতোই) ----------
     দুইটি widget: ধাপ ১-এ কোড পাঠানোর বাটনের পাশে, ধাপ ২-এ জমা দিনের উপরে।
     প্রতিটি ধাপের নিজের wrap/টোকেন আলাদাভাবে ধরা হয় (একই ফর্মে দুইটি widget)। */
  function turnstileWrap(whichStep) {
    var host = (whichStep || step) === 1 ? step1 : step2;
    if (host) return host.querySelector('.cf-turnstile-wrap');
    return form ? form.querySelector('.cf-turnstile-wrap') : null;
  }
  function getTurnstileToken(wrap) {
    var input = wrap ? wrap.querySelector('[name="cf-turnstile-response"]') : null;
    return input && typeof input.value === 'string' ? input.value.trim() : '';
  }
  function setTurnstileError(msg, wrap) {
    wrap = wrap || turnstileWrap();
    if (!wrap) return;
    var err = wrap.querySelector('.cf-turnstile-err');
    wrap.classList.toggle('has-error', !!msg);
    if (err) { err.textContent = msg || ''; err.hidden = !msg; }
    if (msg) {
      var widget = wrap.querySelector('.cf-turnstile');
      if (widget && widget.scrollIntoView) widget.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }
  function resetTurnstile(wrap) {
    wrap = wrap || turnstileWrap();
    setTurnstileError('', wrap);
    try {
      var widget = wrap ? wrap.querySelector('.cf-turnstile') : null;
      if (widget && window.turnstile && typeof window.turnstile.reset === 'function') {
        window.turnstile.reset(widget);
      }
    } catch (e) { /* Turnstile না থাকলে চুপচাপ */ }
  }
  function iimTurnstileOk() {
    document.querySelectorAll('.cf-turnstile-wrap.has-error').forEach(function (wrap) {
      wrap.classList.remove('has-error');
      var err = wrap.querySelector('.cf-turnstile-err');
      if (err) { err.textContent = ''; err.hidden = true; }
    });
  }
  function iimTurnstileReset() { iimTurnstileOk(); }
  window.iimTurnstileOk = iimTurnstileOk;
  window.iimTurnstileReset = iimTurnstileReset;
  /* শেয়ার্ড হেল্পার (js/phone-input.js) — আলাদা কপি রাখা হয় না */
  function normalizeBdPhone(raw) {
    return window.PhoneInput ? window.PhoneInput.normalizeBdPhone(raw) : '';
  }
  function validFacebook(v) {
    return /^(https?:\/\/)?(www\.|web\.|m\.|fb\.)?facebook\.com\/(profile\.php\?id=[0-9]+|[A-Za-z0-9._-]+)(\/.*|\?.*)?$/i.test(v);
  }
  function operatorIsBank() { return el('uzOperator').value === 'bank'; }

  /* ---------- PhoneInput (রিইউজেবল উইজেট) ---------- */
  var phoneCtrls = {};
  function initPhoneInputs() {
    if (!window.PhoneInput || typeof window.intlTelInput !== 'function') return;
    ['uzPhone', 'uzWhatsapp'].forEach(function (id) {
      var input = el(id);
      if (!input) return;
      try {
        phoneCtrls[id] = PhoneInput.attach(input, {
          fullscreenPopup: true,
          placeholderFallback: '01XXXXXXXXX',
          initialCountry: 'bd',
          readyFallbackMs: 4000,
          readyOnReject: true
        });
      } catch (e) { phoneCtrls[id] = null; }
    });
  }
  /* যেকোনো দেশের মোবাইল/WhatsApp নাম্বার গ্রহণযোগ্য (intl-tel-input + E.164) */
  function phoneAccepted(id) {
    var input = el(id);
    if (!input) return false;
    if (window.PhoneInput && typeof PhoneInput.prepare === 'function') PhoneInput.prepare(input);
    var raw = String(input.value || '').trim();
    if (!raw) return false;
    var ctrl = phoneCtrls[id];
    if (window.PhoneInput && typeof PhoneInput.isValidPhone === 'function') {
      return PhoneInput.isValidPhone(ctrl && ctrl.iti, !!(ctrl && ctrl.ready), raw);
    }
    return !!normalizeBdPhone(raw);
  }
  /* স্টোরেজ ফরম্যাট: বাংলাদেশী হলে 01XXXXXXXXX, অন্য দেশ হলে E.164 (+দেশের কোডসহ) */
  function phoneNormalized(id) {
    var input = el(id);
    if (!input) return '';
    var ctrl = phoneCtrls[id];
    if (window.PhoneInput && typeof PhoneInput.storagePhone === 'function') {
      return PhoneInput.storagePhone(ctrl && ctrl.iti, input);
    }
    return normalizeBdPhone(input.value);
  }

  /* ---------- জেলা/উপজেলা — শেয়ার্ড BDGeo.searchPair কম্পোনেন্ট ---------- */
  var geoPair = null;
  function geoValue(which) {
    if (!geoPair) return '';
    return String((which === 'upazila' ? geoPair.getUpazila() : geoPair.getDistrict()) || '').trim();
  }
  function initGeoSelects(district, upazila) {
    var dSlot = el('uzDistrictSlot'), uSlot = el('uzUpazilaSlot');
    if (!dSlot || !uSlot) return Promise.resolve();
    if (!window.BDGeo || typeof window.BDGeo.searchPair !== 'function') {
      var errEl = el('err-uzDistrict');
      if (errEl) errEl.textContent = 'জেলা/উপজেলা তালিকা লোড করা যায়নি — ইন্টারনেট দেখে পেজ রিফ্রেশ করুন।';
      return Promise.resolve();
    }
    if (geoPair) {
      geoPair.district.setValue(district || '');
      geoPair.upazila.setValue(upazila || '');
      geoPair.upazila.setDisabled(!district);
      return geoPair.ready;
    }
    geoPair = window.BDGeo.searchPair({
      district: district || '',
      upazila: upazila || '',
      onChange: function () {
        if (!geoPair) return;
        if (geoPair.district.input.classList.contains('is-invalid')) validateDistrict();
        if (geoPair.upazila.input.classList.contains('is-invalid')) validateUpazila();
      }
    });
    geoPair.district.input.id = 'uzDistrictInput';
    geoPair.upazila.input.id = 'uzUpazilaInput';
    dSlot.appendChild(geoPair.district.el);
    uSlot.appendChild(geoPair.upazila.el);
    return geoPair.ready.catch(function () {
      setError(geoPair.district.input, el('err-uzDistrict'), 'জেলা/উপজেলা তালিকা লোড করা যায়নি — ইন্টারনেট দেখে পেজ রিফ্রেশ করুন।');
    });
  }
  function resetGeo() {
    if (!geoPair) { initGeoSelects('', ''); return; }
    geoPair.district.setValue('');
    geoPair.upazila.setOptions([]);
    geoPair.upazila.setValue('');
    geoPair.upazila.setDisabled(true);
    setError(geoPair.district.input, el('err-uzDistrict'), '');
    setError(geoPair.upazila.input, el('err-uzUpazila'), '');
  }

  /* ---------- ভ্যালিডেটর ---------- */
  function validateName() {
    var input = el('uzName');
    var v = input.value.replace(/\s+/g, ' ').trim();
    var msg = '';
    if (v.length < 2) msg = 'NID/BRC অনুযায়ী পূর্ণ নাম লিখুন (কমপক্ষে ২ অক্ষর)।';
    else if (v.length > 120) msg = 'নাম অনেক বড় — সংক্ষিপ্ত করুন।';
    setError(input, el('err-uzName'), msg);
    return !msg;
  }
  function validateEducation() {
    var input = el('uzEducation');
    var v = input.value.trim();
    var msg = '';
    if (!v) msg = 'শিক্ষাগত যোগ্যতা লিখুন।';
    else if (v.length > 200) msg = 'শিক্ষাগত যোগ্যতা অতিরিক্ত বড়।';
    setError(input, el('err-uzEducation'), msg);
    return !msg;
  }
  function validatePhone() {
    var input = el('uzPhone');
    var msg = '';
    if (!input.value.trim()) msg = 'মোবাইল নাম্বার লিখুন।';
    else if (!phoneAccepted('uzPhone')) msg = 'সঠিক মোবাইল নাম্বার দিন (যেমন: 01712345678 বা +971501234567)।';
    setError(input, el('err-uzPhone'), msg);
    return !msg;
  }
  function validateWhatsapp() {
    var input = el('uzWhatsapp');
    var msg = '';
    if (!input.value.trim()) msg = 'WhatsApp নাম্বার লিখুন।';
    else if (!phoneAccepted('uzWhatsapp')) msg = 'সঠিক WhatsApp নাম্বার দিন (যেমন: 01712345678 বা +971501234567)।';
    setError(input, el('err-uzWhatsapp'), msg);
    return !msg;
  }
  function validateFacebook() {
    var input = el('uzFacebook');
    var v = input.value.trim();
    var msg = '';
    if (!v) msg = 'Facebook আইডি লিংক দিন (প্রধান অ্যাকাউন্ট)।';
    else if (!validFacebook(v) || v.length > 300) msg = 'সঠিক Facebook প্রোফাইল লিংক দিন (facebook.com/...)।';
    setError(input, el('err-uzFacebook'), msg);
    return !msg;
  }
  function validateOperator() {
    var input = el('uzOperator');
    var msg = ['bkash', 'nagad', 'rocket', 'bank'].indexOf(input.value) === -1 ? 'টাকা গ্রহণের মাধ্যম নির্বাচন করুন।' : '';
    setError(input, el('err-uzOperator'), msg);
    return !msg;
  }
  function validatePayoutNumber() {
    var input = el('uzPayoutNumber');
    var v = input.value.trim();
    var msg = '';
    if (!v) msg = 'মোবাইল/হিসাব নাম্বার লিখুন।';
    else if (operatorIsBank()) {
      var cleaned = v.replace(/[^0-9A-Za-z-]/g, '');
      if (cleaned.length < 4 || cleaned.length > 40) msg = 'সঠিক ব্যাংক হিসাব নাম্বার দিন (৪–৪০ অক্ষর/সংখ্যা)।';
    } else if (!normalizeBdPhone(v)) {
      msg = 'সঠিক বিকাশ/নগদ/রকেট নাম্বার দিন (যেমন: 01712345678)।';
    }
    setError(input, el('err-uzPayoutNumber'), msg);
    return !msg;
  }
  function validatePayoutDetails() {
    var input = el('uzPayoutDetails');
    var msg = '';
    if (operatorIsBank()) {
      var v = input.value.trim();
      if (!v) msg = 'ব্যাংকের নাম ও শাখা লিখুন।';
      else if (v.length > 200) msg = 'তথ্য অতিরিক্ত বড়।';
    }
    setError(input, el('err-uzPayoutDetails'), msg);
    return !msg;
  }
  function validateDistrict() {
    var input = geoPair ? geoPair.district.input : null;
    var msg = geoValue('district') ? '' : 'জেলা নির্বাচন করুন।';
    setError(input, el('err-uzDistrict'), msg);
    return !msg;
  }
  function validateUpazila() {
    var input = geoPair ? geoPair.upazila.input : null;
    var msg = geoValue('upazila') ? '' : 'উপজেলা নির্বাচন করুন।';
    setError(input, el('err-uzUpazila'), msg);
    return !msg;
  }

  /* ---------- পাসওয়ার্ড (রেজিস্ট্রেশনের সময়ই সেট হয়) ---------- */
  function validatePassword() {
    var input = el('uzPassword');
    var v = String(input.value || '');
    var msg = '';
    if (!v) msg = 'পাসওয়ার্ড দিন।';
    else if (v.length < 8) msg = 'পাসওয়ার্ড কমপক্ষে ৮ অক্ষরের হতে হবে।';
    else if (v.length > 72) msg = 'পাসওয়ার্ড অতিরিক্ত বড়।';
    setError(input, el('err-uzPassword'), msg);
    return !msg;
  }
  function validatePasswordConfirm() {
    var input = el('uzPasswordConfirm');
    var v = String(input.value || '');
    var msg = '';
    if (!v) msg = 'পাসওয়ার্ড আবার লিখুন।';
    else if (v !== String(el('uzPassword').value || '')) msg = 'দুই পাসওয়ার্ড মিলছে না।';
    setError(input, el('err-uzPasswordConfirm'), msg);
    return !msg;
  }
  /* যাচাই করা সেশনের টোকেন দিয়ে auth user-এর পাসওয়ার্ড সেট (PUT /auth/v1/user) */
  async function setAccountPassword(pw) {
    try {
      var res = await fetch(SUPABASE.url + '/auth/v1/user', {
        method: 'PUT',
        headers: authHeaders(emailToken),
        body: JSON.stringify({ password: pw })
      });
      var data = parseJsonSafe(await res.text());
      if (!res.ok) {
        var msg = String((data && (data.msg || data.message || data.error_description)) || '');
        var low = msg.toLowerCase();
        if (low.indexOf('should be different') !== -1) msg = 'পাসওয়ার্ড আগেরটির থেকে আলাদা হতে হবে।';
        else if (low.indexOf('password') !== -1) msg = 'পাসওয়ার্ড সেট করা যায়নি — কমপক্ষে ৮ অক্ষরের নতুন পাসওয়ার্ড দিন।';
        setError(el('uzPassword'), el('err-uzPassword'), msg || 'পাসওয়ার্ড সেট করা যায়নি — আবার চেষ্টা করুন।');
        return false;
      }
      setError(el('uzPassword'), el('err-uzPassword'), '');
      return true;
    } catch (e) {
      setError(el('uzPassword'), el('err-uzPassword'), 'পাসওয়ার্ড সেট করা যায়নি — ইন্টারনেট দেখে আবার চেষ্টা করুন।');
      return false;
    }
  }

  var VALIDATORS = {
    uzName: validateName, uzEducation: validateEducation, uzPhone: validatePhone,
    uzWhatsapp: validateWhatsapp, uzFacebook: validateFacebook, uzOperator: validateOperator,
    uzPayoutNumber: validatePayoutNumber, uzDistrict: validateDistrict, uzUpazila: validateUpazila,
    uzPassword: validatePassword, uzPasswordConfirm: validatePasswordConfirm
  };

  function syncPayoutFields() {
    var bank = operatorIsBank();
    el('uzPayoutDetailsWrap').hidden = !bank;
    el('uzPayoutNumber').setAttribute('inputmode', bank ? 'text' : 'numeric');
    el('uzPayoutNumber').placeholder = bank ? 'যেমন: 0123456789012' : '01XXXXXXXXX';
    el('uzPayoutNumberLabel').innerHTML = (bank ? 'ব্যাংক হিসাব নাম্বার' : 'মোবাইল নাম্বার') + ' <span class="text-danger">*</span>';
    if (!bank) {
      el('uzPayoutDetails').value = '';
      setError(el('uzPayoutDetails'), el('err-uzPayoutDetails'), '');
    }
    if (el('uzPayoutNumber').classList.contains('is-invalid')) validatePayoutNumber();
  }

  initPhoneInputs();
  initGeoSelects('', '');
  el('uzOperator').addEventListener('change', function () {
    syncPayoutFields();
    if (el('uzOperator').classList.contains('is-invalid')) validateOperator();
  });
  syncPayoutFields();

  FIELDS.forEach(function (id) {
    var node = el(id);
    if (!node) return;
    node.addEventListener('blur', function () { VALIDATORS[id](); });
    node.addEventListener('input', function () {
      if (node.classList.contains('is-invalid')) VALIDATORS[id]();
    });
  });
  el('uzPassword').addEventListener('input', function () {
    if (el('uzPasswordConfirm').classList.contains('is-invalid')) validatePasswordConfirm();
  });
  el('uzPasswordConfirm').addEventListener('input', function () {
    if (el('uzPasswordConfirm').classList.contains('is-invalid')) validatePasswordConfirm();
  });
  el('uzPayoutDetails').addEventListener('blur', validatePayoutDetails);
  el('uzPayoutDetails').addEventListener('input', function () {
    if (el('uzPayoutDetails').classList.contains('is-invalid')) validatePayoutDetails();
  });
  Object.keys(phoneCtrls).forEach(function (id) {
    var node = el(id);
    if (node) node.addEventListener('countrychange', function () { if (node.classList.contains('is-invalid')) VALIDATORS[id](); });
  });

  /* ---------- ধাপ পরিবর্তন ---------- */
  function setStep(n) {
    step = n;
    step1.hidden = n !== 1;
    step2.hidden = n !== 2;
    tab1.classList.toggle('active', n === 1);
    tab1.classList.toggle('done', n === 2);
    tab2.classList.toggle('active', n === 2);
    if (n === 2) verifiedEmailEl.textContent = verifiedEmail;
    try { stepsList.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (e) {}
  }

  /* ---------- Supabase Auth (ইমেইল OTP) + RPC ---------- */
  function authHeaders(accessToken) {
    var headers = { 'Content-Type': 'application/json', 'Accept': 'application/json' };
    headers['api' + 'key'] = SUPABASE.key;
    headers['Authori' + 'zation'] = 'Bearer ' + (accessToken || SUPABASE.key);
    return headers;
  }
  function parseJsonSafe(text) {
    try { return text ? JSON.parse(text) : null; } catch (e) { return null; }
  }
  function authErrText(err, fallback) {
    var d = err && err.data ? err.data : {};
    var code = String(d.error_code || d.code || '');
    var msg = String(d.msg || d.error_description || d.message || (err && err.message) || '');
    var low = msg.toLowerCase();
    if (code === 'over_email_send_rate_limit' || low.indexOf('rate limit') !== -1 || low.indexOf('security purposes') !== -1) {
      /* দুই ধরনের সীমা: (১) একই ইমেইলে ৬০ সেকেন্ডের কোলে-ডাউন
         (২) Supabase-এর বিল্ট-ইন ইমেইল সার্ভিসে ঘণ্টায় মাত্র ২টি ইমেইল */
      if (low.indexOf('security purposes') !== -1 || /\b\d+\s*seconds?\b/.test(low)) {
        return 'নিরাপত্তার কারণে একই ইমেইলে ৬০ সেকেন্ডে একবারই কোড পাঠানো যায় — একটু পরে আবার চেষ্টা করুন।';
      }
      return 'ইমেইল পাঠানোর ঘণ্টার সীমা শেষ (বিল্ট-ইন সার্ভিসে ঘণ্টায় ২টি) — কিছুক্ষণ পর চেষ্টা করুন।';
    }
    if (low.indexOf('expired') !== -1 || code === 'otp_expired' || low.indexOf('invalid') !== -1) {
      return 'কোড সঠিক নয় বা মেয়াদ শেষ — আবার চেষ্টা করুন।';
    }
    return msg || fallback;
  }
  async function authPost(path, payload) {
    var res = await fetch(SUPABASE.url + '/auth/v1/' + path, {
      method: 'POST',
      headers: authHeaders(null),
      body: JSON.stringify(payload)
    });
    var data = parseJsonSafe(await res.text());
    if (!res.ok) {
      var err = new Error(authErrText({ data: data }, 'অনুরোধ ব্যর্থ হয়েছে'));
      err.data = data;
      err.status = res.status;
      throw err;
    }
    return data || {};
  }
  async function callRpc(fn, payload, accessToken) {
    var res = await fetch(SUPABASE.url + '/rest/v1/rpc/' + fn, {
      method: 'POST',
      headers: authHeaders(accessToken),
      body: JSON.stringify(payload)
    });
    var text = await res.text();
    var data = parseJsonSafe(text);
    if (!res.ok) {
      throw new Error((data && data.message) || 'সার্ভারের সাথে সংযোগ করা যায়নি। ইন্টারনেট সংযোগ পরীক্ষা করে আবার চেষ্টা করুন।');
    }
    return data;
  }

  /* সেশন সংরক্ষণ করা হয় না — রেজিস্ট্রেশনের পর ব্যবহারকারী লগইন অবস্থায় থাকেন না;
     সফল পেজের ‘লগইন’ বাটনে চাপ দিয়ে নিজের পাসওয়ার্ড দিয়ে লগইন করতে হয়। */

  /* ---------- ধাপ ১: ইমেইলে যাচাইকরণ কোড পাঠানো ও যাচাই ---------- */
  function validateEmail() {
    var input = el('uzEmail');
    var v = input.value.trim().toLowerCase();
    var msg = '';
    if (!v) msg = 'ইমেইল ঠিকানা লিখুন।';
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) || v.length > 200) msg = 'সঠিক ইমেইল ঠিকানা লিখুন।';
    else if (blockedEmail && v === blockedEmail) msg = blockedEmailMsg;
    setError(input, el('err-uzEmail'), msg);
    return !msg;
  }
  function startResendCooldown(seconds) {
    resendUntil = Date.now() + seconds * 1000;
    if (resendTimer) clearInterval(resendTimer);
    function tick() {
      var left = Math.ceil((resendUntil - Date.now()) / 1000);
      if (left <= 0) {
        clearInterval(resendTimer);
        resendTimer = null;
        resendBtn.disabled = false;
        resendBtn.textContent = 'আবার কোড পাঠান';
        return;
      }
      resendBtn.disabled = true;
      resendBtn.textContent = 'আবার কোড পাঠান (' + left + 's)';
    }
    tick();
    resendTimer = setInterval(tick, 1000);
  }
  function stopResendCooldown() {
    if (resendTimer) clearInterval(resendTimer);
    resendTimer = null;
    resendBtn.disabled = false;
    resendBtn.textContent = 'আবার কোড পাঠান';
  }
  function showCodeBlock(show) {
    codeBlock.hidden = !show;
    nextBtn.hidden = !!show;
    if (step1Captcha) step1Captcha.hidden = !!show;
    if (step1Hint) step1Hint.hidden = !!show;
  }

  async function sendCode(skipCaptcha) {
    showFormError('');
    if (!validateEmail()) { el('uzEmail').focus(); return; }
    var email = el('uzEmail').value.trim().toLowerCase();
    /* CAPTCHA যাচাই — টোকেন না থাকলে কোড পাঠানো হবে না ("আবার কোড পাঠান" বাটনে ছাড়) */
    var captchaWrap = turnstileWrap(1);
    if (!skipCaptcha) {
      if (!getTurnstileToken(captchaWrap)) {
        setTurnstileError('অনুগ্রহ করে CAPTCHA যাচাই সম্পন্ন করুন — এরপর আবার কোড পাঠান।', captchaWrap);
        return;
      }
      setTurnstileError('', captchaWrap);
    }
    setLoading(nextBtn, true, 'কোড পাঠানো হচ্ছে…', 'যাচাইকরণ কোড পাঠান');
    resendBtn.disabled = true;
    try {
      /* OTP পাঠানোর আগে: এই ইমেইলে আগেই রেজিস্ট্রেশন আছে কি না (থাকলে OTP যাবে না) */
      var regCheck = await callRpc('check_ustaza_email', { p_email: email }, null);
      if (!regCheck || regCheck.available !== true) {
        blockedEmail = email;
        blockedEmailMsg = (regCheck && regCheck.message) || 'এই ইমেইল দিয়ে আগেই উস্তাজা রেজিস্ট্রেশন করা হয়েছে।';
        setError(el('uzEmail'), el('err-uzEmail'), blockedEmailMsg);
        el('uzEmail').focus();
        if (codeBlock.hidden) resendBtn.disabled = false;
        else startResendCooldown(60);
        return;
      }
      blockedEmail = ''; blockedEmailMsg = '';
      await authPost('otp', { email: email, create_user: true });
      verifiedEmail = email;
      setError(el('uzEmail'), el('err-uzEmail'), '');
      el('uzEmail').classList.add('is-valid');
      codeSentNote.textContent = 'আপনার ইমেইলে যাচাইকরণ কোড পাঠানো হয়েছে। (' + email + ')';
      codeInput.value = '';
      setError(codeInput, el('err-uzCode'), '');
      showCodeBlock(true);
      startResendCooldown(60);
      try { codeInput.focus(); } catch (e) {}
    } catch (err) {
      setError(el('uzEmail'), el('err-uzEmail'), authErrText(err, 'কোড পাঠানো যায়নি — আবার চেষ্টা করুন।'));
      if (codeBlock.hidden) resendBtn.disabled = false;
      else startResendCooldown(60);
    } finally {
      setLoading(nextBtn, false, 'কোড পাঠানো হচ্ছে…', 'যাচাইকরণ কোড পাঠান');
    }
  }

  async function verifyCode() {
    showFormError('');
    var code = String(codeInput.value || '').replace(/\s+/g, '').trim();
    codeInput.value = code;
    if (!/^[0-9]{6,10}$/.test(code)) {
      setError(codeInput, el('err-uzCode'), 'ইমেইলে পাঠানো যাচাইকরণ কোড লিখুন (৬–১০ ডিজিট)।');
      codeInput.focus();
      return;
    }
    setLoading(verifyBtn, true, 'যাচাই হচ্ছে…', 'কোড যাচাই করুন');
    try {
      var data = await authPost('verify', { type: 'email', email: verifiedEmail, token: code });
      emailToken = data['access' + '_token'] || '';
      if (!emailToken) {
        setError(codeInput, el('err-uzCode'), 'ইমেইল যাচাই সম্পন্ন হয়নি — আবার চেষ্টা করুন।');
        return;
      }
      setError(codeInput, el('err-uzCode'), '');
      stopResendCooldown();
      showCodeBlock(false);
      successBox.hidden = true;
      form.hidden = false;
      stepsList.hidden = false;
      setStep(2);
      try { el('uzName').focus(); } catch (e) {}
    } catch (err) {
      setError(codeInput, el('err-uzCode'), authErrText(err, 'কোড যাচাই করা যায়নি — আবার চেষ্টা করুন।'));
    } finally {
      setLoading(verifyBtn, false, 'যাচাই হচ্ছে…', 'কোড যাচাই করুন');
    }
  }

  /* ---------- ধাপ ২: ফর্ম জমা ---------- */
  async function submitRegistration() {
    showFormError('');
    if (window.PhoneInput) {
      try {
        await PhoneInput.ensureAssets();
        await Promise.all(Object.keys(phoneCtrls).map(function (id) {
          return phoneCtrls[id] ? PhoneInput.waitForUtils(phoneCtrls[id].iti) : null;
        }));
      } catch (err) {}
    }
    var firstBad = null;
    FIELDS.forEach(function (id) {
      var ok = VALIDATORS[id]();
      if (!ok && !firstBad) firstBad = el(id);
    });
    if (operatorIsBank() && !validatePayoutDetails() && !firstBad) firstBad = el('uzPayoutDetails');
    if (firstBad) {
      try { firstBad.focus(); firstBad.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (err) {}
      return;
    }

    /* CAPTCHA যাচাই — টোকেন না থাকলে সাবমিট হবে না */
    var submitCaptcha = turnstileWrap(2);
    var turnstileToken = getTurnstileToken(submitCaptcha)
    if (!turnstileToken) {
      setTurnstileError('অনুগ্রহ করে CAPTCHA যাচাই সম্পন্ন করুন — এরপর আবার সাবমিট করুন।', submitCaptcha);
      return;
    }
    setTurnstileError('', submitCaptcha);

    var bank = operatorIsBank();
    var payoutNumber = bank
      ? el('uzPayoutNumber').value.trim().replace(/[^0-9A-Za-z-]/g, '')
      : normalizeBdPhone(el('uzPayoutNumber').value);
    var payload = {
      p_email: verifiedEmail,
      p_full_name: el('uzName').value.replace(/\s+/g, ' ').trim(),
      p_education: el('uzEducation').value.trim(),
      p_phone: phoneNormalized('uzPhone'),
      p_whatsapp: phoneNormalized('uzWhatsapp'),
      p_facebook_link: el('uzFacebook').value.trim(),
      p_payout_operator: el('uzOperator').value,
      p_payout_number: payoutNumber,
      p_payout_details: bank ? el('uzPayoutDetails').value.trim() : '',
      p_upazila: geoValue('upazila'),
      p_district: geoValue('district'),
      p_turnstile_token: turnstileToken
    };

    setLoading(submitBtn, true, 'জমা হচ্ছে…', 'উস্তাজা রেজিস্ট্রেশন জমা দিন');
    try {
      /* পাসওয়ার্ড সেট (auth user) — ব্যর্থ হলে রেজিস্ট্রেশন হবে না */
      if (!(await setAccountPassword(String(el('uzPassword').value || '')))) {
        try { el('uzPassword').focus(); el('uzPassword').scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (err) {}
        return;
      }
      var result = await callRpc('register_ustaza', payload, emailToken);
      form.hidden = true;
      stepsList.hidden = true;
      successBox.hidden = false;
      if (result && result.message) successText.textContent = result.message;
      var anim = successBox.querySelector('.success-anim');
      if (anim) { anim.classList.remove('play'); void anim.offsetWidth; anim.classList.add('play'); }
      try { successBox.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (err) {}
    } catch (err) {
      var msg = (err && err.message) || 'জমা দেওয়া যায়নি — আবার চেষ্টা করুন।';
      if ((msg.indexOf('ইমেইল') !== -1 && msg.indexOf('আগেই') !== -1) || msg.indexOf('যাচাই') !== -1) {
        /* ইমেইল আগেই রেজিস্টার্ড অথবা যাচাই টোকেনের সময় শেষ — ধাপ ১-এ ফেরত */
        emailToken = '';
        setStep(1);
        showCodeBlock(false);
        stopResendCooldown();
        resetTurnstile(turnstileWrap(1));
        setError(el('uzEmail'), el('err-uzEmail'), msg);
      } else {
        showFormError(msg);
      }
      try { errorBox.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (e2) {}
    } finally {
      setLoading(submitBtn, false, 'জমা হচ্ছে…', 'উস্তাজা রেজিস্ট্রেশন জমা দিন');
      resetTurnstile(submitCaptcha);
    }
  }

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    if (step === 1) sendCode();
    else submitRegistration();
  });

  el('uzEmail').addEventListener('blur', validateEmail);
  el('uzEmail').addEventListener('input', function () {
    if (el('uzEmail').classList.contains('is-invalid')) validateEmail();
  });
  verifyBtn.addEventListener('click', verifyCode);
  codeInput.addEventListener('keydown', function (e) {
    if (e.key === 'Enter') { e.preventDefault(); verifyCode(); }
  });
  codeInput.addEventListener('input', function () {
    codeInput.value = String(codeInput.value || '').replace(/[^0-9]/g, '').slice(0, 10);
    if (codeInput.classList.contains('is-invalid')) setError(codeInput, el('err-uzCode'), '');
  });
  resendBtn.addEventListener('click', function () {
    if (resendBtn.disabled) return;
    sendCode(true);
  });
  editEmailBtn.addEventListener('click', function () {
    stopResendCooldown();
    blockedEmail = ''; blockedEmailMsg = '';
    setError(el('uzEmail'), el('err-uzEmail'), '');
    setError(codeInput, el('err-uzCode'), '');
    codeInput.value = '';
    showCodeBlock(false);
    resetTurnstile(turnstileWrap(1));
    try { el('uzEmail').focus(); } catch (e) {}
  });
  el('uzChangeEmail').addEventListener('click', function () {
    emailToken = '';
    blockedEmail = ''; blockedEmailMsg = '';
    resetTurnstile(turnstileWrap(2));
    setStep(1);
    showCodeBlock(false);
    resetTurnstile(turnstileWrap(1));
    stopResendCooldown();
    try { el('uzEmail').focus(); } catch (e) {}
  });

  var again = document.getElementById('uzAgain');
  if (again) again.addEventListener('click', function () {
    form.reset();
    blockedEmail = ''; blockedEmailMsg = '';
    Object.keys(phoneCtrls).forEach(function (id) {
      var ctrl = phoneCtrls[id];
      try { if (ctrl && ctrl.iti && typeof ctrl.iti.setNumber === 'function') ctrl.iti.setNumber(''); } catch (e) {}
    });
    resetGeo();
    syncPayoutFields();
    FIELDS.concat(['uzPayoutDetails', 'uzEmail', 'uzCode']).forEach(function (id) {
      var node = el(id);
      if (node) node.classList.remove('is-invalid', 'is-valid');
      var err = el('err-' + id);
      if (err) err.textContent = '';
    });
    showFormError('');
    verifiedEmail = '';
    emailToken = '';
    verifiedEmailEl.textContent = '';
    if (codeSentNote) codeSentNote.textContent = '';
    if (codeInput) { codeInput.value = ''; codeInput.classList.remove('is-invalid', 'is-valid'); }
    showCodeBlock(false);
    stopResendCooldown();
    resetTurnstile(turnstileWrap(2));
    successBox.hidden = true;
    stepsList.hidden = false;
    form.hidden = false;
    setStep(1);
    resetTurnstile(turnstileWrap(1));
    try { el('uzEmail').focus(); } catch (e) {}
  });

  var y = document.getElementById('uzYear');
  if (y) y.textContent = new Date().getFullYear();
})();
