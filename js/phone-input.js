/* =========================================================
   Shared international phone-input and phone/Facebook
   validation widget (intl-tel-input + utils).
   Loaded as a classic script by the public landing page and as a
   registrations view dependency in js/main.js.
   ========================================================= */
(function (global) {
  'use strict';
  if (global.PhoneInput) return;

  var INTL_VERSION = '29.5.13';
  var INTL_CSS_URL = 'https://cdn.jsdelivr.net/npm/intl-tel-input@' + INTL_VERSION + '/dist/css/intlTelInput.min.css';
  var INTL_JS_URL = 'https://cdn.jsdelivr.net/npm/intl-tel-input@' + INTL_VERSION + '/dist/js/intlTelInput.min.js';
  var INTL_UTILS_URL = 'https://cdn.jsdelivr.net/npm/intl-tel-input@' + INTL_VERSION + '/dist/js/utils.js';
  var INTL_CSS_INTEGRITY = 'sha384-khdvUrzJNN6Jw9yHboN6430RRijNf+nAlKcZv0a5IrkTjwZpwgJ9fzD3kjbqhOyZ';
  var INTL_JS_INTEGRITY = 'sha384-J1zkrE/45l4G/mnM5Mflo32Pv8VAZwV8+r5bRjUnjsRTq7VYg6si8F33O8+zLVNY';
  var INTL_UTILS_INTEGRITY = 'sha384-QRj+BnXtXb+g33PqJiNTM0ZjvKs/Gd2FHmfVvx3bDuBCMoaaL9ia2KTqakHvBySW';
  var BD_PHONE_REGEX = /^(?:\+?880|0)1[3-9]\d{8}$/;
  /* আন্তর্জাতিক (E.164): '+' + দেশের কোডসহ, মোট ৭–১৫ ডিজিট */
  var INTERNATIONAL_PHONE_REGEX = /^\+[1-9]\d{6,14}$/;
  /* Facebook — শুধুমাত্র facebook.com প্রোফাইল/আইডি লিংক */
  var FACEBOOK_URL_REGEX = /^(https?:\/\/)?(www\.|web\.|m\.|fb\.)?facebook\.com\/(profile\.php\?id=\d+|[a-zA-Z0-9._-]+)(\/.*|\?.*)?$/i;

  var intlAssetsPromise = null;
  var intlUtilsPromise = null;

  /* বাংলা/ইংরেজি সংখ্যা থেকে শুধু ইংরেজি ডিজিট */
  function normalizeDigits(value) {
    if (!value) return '';
    var bnToEn = { '০':'0', '১':'1', '২':'2', '৩':'3', '৪':'4', '৫':'5', '৬':'6', '৭':'7', '৮':'8', '৯':'9' };
    return String(value).replace(/[০-৯]/g, function (d) { return bnToEn[d]; }).replace(/[^0-9]/g, '');
  }

  /* বাংলাদেশী মোবাইল নাম্বার 01XXXXXXXXX আকারে (অবৈধ হলে '') */
  function normalizeBdPhone(raw) {
    var d = normalizeDigits(raw);
    if (d.slice(0, 4) === '0088') d = d.slice(2);
    if (d.slice(0, 3) === '880') d = '0' + d.slice(3);
    return /^01[3-9][0-9]{8}$/.test(d) ? d : '';
  }

  /* ফোন স্ট্রিং থেকে শুধু ডিজিট ও শুরুতে একটি '+' রাখা (বাংলা সংখ্যা সহ) */
  function cleanPhoneString(value) {
    var s = String(value == null ? '' : value);
    s = s.replace(/[০-৯]/g, function (d) { return '০১২৩৪৫৬৭৮৯'.indexOf(d); });
    s = s.replace(/[^0-9+]/g, '');
    var plus = s.charAt(0) === '+';
    s = s.replace(/\+/g, '');
    return plus ? '+' + s : s;
  }

  /* যেকোনো দেশের মোবাইল নাম্বার যাচাই —
     বাংলাদেশী হলে BD নিয়ম, অন্য দেশ হলে intl-tel-input/E.164 নিয়ম */
  function isValidPhone(iti, ready, value) {
    var raw = String(value == null ? '' : value).trim();
    if (!raw) return false;
    if (normalizeBdPhone(raw)) return true;
    /* শুরুতে '+' থাকলে E.164 নিয়মই চূড়ান্ত (দেশের কোডসহ ৭–১৫ ডিজিট) */
    var cleaned = cleanPhoneString(raw);
    if (cleaned.charAt(0) === '+') return INTERNATIONAL_PHONE_REGEX.test(cleaned);
    return isValidNumber(iti, ready, raw);
  }

  /* স্টোরেজ/সাবমিটের মান: বাংলাদেশী নাম্বার আগের মতো 01XXXXXXXXX,
     অন্য দেশের নাম্বার E.164 (+দেশের কোডসহ); অবৈধ বা খালি হলে '' */
  function storagePhone(iti, input) {
    var raw = input && input.value != null ? String(input.value) : '';
    if (!raw.trim()) return '';
    var full = '';
    try { if (iti && typeof iti.getNumber === 'function') full = iti.getNumber() || ''; } catch (e) {}
    var bd = normalizeBdPhone(full || raw);
    if (bd) return bd;
    var candidates = [full, raw];
    for (var i = 0; i < candidates.length; i++) {
      var cleaned = cleanPhoneString(candidates[i]);
      if (INTERNATIONAL_PHONE_REGEX.test(cleaned)) return cleaned;
    }
    /* intl-tel-input এখনো প্রস্তুত নয় — নির্বাচিত দেশের ডায়াল কোডসহ E.164 */
    var dial = '';
    try {
      var c = iti && typeof iti.getSelectedCountry === 'function' ? iti.getSelectedCountry() : null;
      dial = c && c.dialCode ? String(c.dialCode) : '';
    } catch (e) {}
    var digits = normalizeDigits(raw);
    if (dial && digits.length >= 5 && digits.length <= 14 && digits.indexOf(dial) !== 0) {
      return '+' + dial + digits;
    }
    return '';
  }

  /* intl-tel-input এর CSS/JS নিশ্চিত করা — শেল থেকে লোড থাকলে সাথে সাথেই,
     না থাকলে (ক্যাশড/পুরনো শেল) এখান থেকেই CDN থেকে লোড হয় */
  function ensureAssets() {
    if (intlAssetsPromise) return intlAssetsPromise;
    intlAssetsPromise = new Promise(function (resolve) {
      var done = false;
      function finish(ok) { if (!done) { done = true; resolve(ok); } }
      if (typeof global.intlTelInput === 'function') return finish(true);
      if (!document.querySelector('link[href*="intlTelInput.min.css"]')) {
        var link = document.createElement('link');
        link.rel = 'stylesheet';
        link.href = INTL_CSS_URL;
        link.integrity = INTL_CSS_INTEGRITY;
        link.crossOrigin = 'anonymous';
        document.head.appendChild(link);
      }
      var existing = document.querySelector('script[src*="intlTelInput.min.js"]');
      if (existing) {
        existing.addEventListener('load', function () { finish(true); });
        existing.addEventListener('error', function () { finish(false); });
      } else {
        var s = document.createElement('script');
        s.src = INTL_JS_URL;
        s.integrity = INTL_JS_INTEGRITY;
        s.crossOrigin = 'anonymous';
        s.onload = function () { finish(true); };
        s.onerror = function () { finish(false); };
        document.head.appendChild(s);
      }
      setTimeout(function () { finish(typeof global.intlTelInput === 'function'); }, 6000);
    });
    return intlAssetsPromise;
  }

  function loadIntlUtils() {
    if (intlUtilsPromise) return intlUtilsPromise;
    intlUtilsPromise = new Promise(function (resolve, reject) {
      var moduleLink = document.createElement('link');
      moduleLink.rel = 'modulepreload';
      moduleLink.href = INTL_UTILS_URL;
      moduleLink.integrity = INTL_UTILS_INTEGRITY;
      moduleLink.crossOrigin = 'anonymous';
      moduleLink.onload = function () {
        import(INTL_UTILS_URL).then(resolve, function (err) {
          intlUtilsPromise = null;
          reject(err);
        });
      };
      moduleLink.onerror = function () {
        intlUtilsPromise = null;
        reject(new Error('intl-tel-input utility যাচাই বা লোড করা যায়নি'));
      };
      document.head.appendChild(moduleLink);
    });
    return intlUtilsPromise;
  }

  function applyPlaceholder(iti, input, fallback) {
    if (!iti || !input || typeof iti.getPlaceholder !== 'function') return;
    var placeholder = '';
    try { placeholder = iti.getPlaceholder() || ''; } catch (e) {}
    input.placeholder = placeholder || fallback || '';
  }

  /* intl-tel-input ইনস্ট্যান্স তৈরি + ready/countrychange পরিচালনার কন্ট্রোলার।
     opts: {
       initialCountry: string,   // ডিফল্ট 'bd'; সংরক্ষিত নাম্বারের দেশ দেখাতে ISO2
       fullscreenPopup: boolean,
       placeholderFallback: string,
       readyFallbackMs: number,   // iti.promise না থাকলে কত পরে ready ধরবে
       readyOnReject: boolean,    // promise reject হলেও ready ধরবে কি না
       onReady: function (ctrl),
       onCountryChange: function (ctrl, input)
     } */
  function attach(input, opts) {
    opts = opts || {};
    if (!input || typeof global.intlTelInput !== 'function') return null;
    var itiOpts = {
      initialCountry: (opts.initialCountry && /^[A-Za-z]{2}$/.test(opts.initialCountry))
        ? String(opts.initialCountry).toLowerCase() : 'bd',
      separateDialCode: true,
      loadUtils: loadIntlUtils
    };
    if (opts.fullscreenPopup) itiOpts.useFullscreenPopup = true;
    var iti = global.intlTelInput(input, itiOpts);
    var fallback = opts.placeholderFallback || '';
    var ctrl = {
      input: input,
      iti: iti,
      ready: false,
      refreshPlaceholder: function () { applyPlaceholder(iti, input, fallback); },
      destroy: function () {
        try { if (iti && typeof iti.destroy === 'function') iti.destroy(); } catch (e) {}
      }
    };
    ctrl.refreshPlaceholder();

    function markReady() {
      if (ctrl.ready) return;
      ctrl.ready = true;
      ctrl.refreshPlaceholder();
      if (opts.onReady) opts.onReady(ctrl);
    }
    // v29.2.3-এ iti.promise utils লোড সম্পূর্ণ শেষ হলেই resolve করে
    if (iti.promise && typeof iti.promise.then === 'function') {
      if (opts.readyOnReject) iti.promise.then(markReady).catch(markReady);
      else iti.promise.then(markReady).catch(function () {});
    } else if (opts.readyFallbackMs) {
      setTimeout(markReady, opts.readyFallbackMs);
    }

    input.addEventListener('countrychange', function () {
      ctrl.refreshPlaceholder();
      if (opts.onCountryChange) opts.onCountryChange(ctrl, input);
    });
    return ctrl;
  }

  /* ইনপুটের মান থেকে বাংলা সংখ্যা/অপ্রয়োজনীয় অক্ষর সরিয়ে শুধু ইংরেজি ডিজিট */
  function prepare(input) {
    if (!input) return;
    var raw = String(input.value == null ? '' : input.value);
    var cleaned = normalizeDigits(raw);
    if (cleaned !== raw) input.value = cleaned;
  }

  /* intl-tel-input + বাংলাদেশী মোবাইল নিয়মে নাম্বার যাচাই (empty callers সামলান) */
  function isValidNumber(iti, ready, value) {
    var digits = normalizeDigits(value == null ? '' : String(value).trim());
    if (!iti || !ready) return digits.length >= 6 && digits.length <= 15;
    try {
      var result = iti.isValidNumber();
      if (result === false) return false;
      var country = iti.getSelectedCountry();
      if (country && country.iso2 === 'bd') return BD_PHONE_REGEX.test(iti.getNumber());
      if (result === true) return true;
      return digits.length >= 6 && digits.length <= 15;
    } catch (e) {
      return digits.length >= 6 && digits.length <= 15;
    }
  }

  /* utils লোড শেষ হওয়া পর্যন্ত অপেক্ষা (সর্বোচ্চ timeoutMs) */
  function waitForUtils(iti, timeoutMs) {
    var p = (iti && iti.promise && typeof iti.promise.then === 'function') ? iti.promise : null;
    if (!p) return Promise.resolve();
    return Promise.race([
      p.catch(function () {}),
      new Promise(function (resolve) { setTimeout(resolve, timeoutMs == null ? 4000 : timeoutMs); })
    ]);
  }

  function number(iti) {
    try { return (iti && typeof iti.getNumber === 'function') ? (iti.getNumber() || '') : ''; }
    catch (e) { return ''; }
  }

  function countryIso(iti) {
    try {
      var c = (iti && typeof iti.getSelectedCountry === 'function') ? iti.getSelectedCountry() : null;
      return c && c.iso2 ? String(c.iso2).toUpperCase() : '';
    } catch (e) { return ''; }
  }

  /* E.164 মান; getNumber না মিললে ডায়াল কোড + জাতীয় নম্বরের fallback */
  function internationalValue(iti, input) {
    if (!input || !String(input.value || '').trim()) return '';
    try {
      if (iti && typeof iti.getNumber === 'function') {
        var full = iti.getNumber();
        if (full) return full;
      }
    } catch (e) {}
    var dialCode = '';
    try {
      var country = iti && typeof iti.getSelectedCountry === 'function' ? iti.getSelectedCountry() : null;
      dialCode = country && country.dialCode ? country.dialCode : '';
    } catch (e) {}
    var trimmed = String(input.value).trim();
    var digits = normalizeDigits(trimmed).replace(/^0+/, '');
    return dialCode ? '+' + dialCode + digits : normalizeDigits(trimmed);
  }

  global.PhoneInput = {
    BD_PHONE_REGEX: BD_PHONE_REGEX,
    INTERNATIONAL_PHONE_REGEX: INTERNATIONAL_PHONE_REGEX,
    FACEBOOK_URL_REGEX: FACEBOOK_URL_REGEX,
    normalizeDigits: normalizeDigits,
    normalizeBdPhone: normalizeBdPhone,
    cleanPhoneString: cleanPhoneString,
    isValidPhone: isValidPhone,
    storagePhone: storagePhone,
    ensureAssets: ensureAssets,
    attach: attach,
    prepare: prepare,
    isValidNumber: isValidNumber,
    waitForUtils: waitForUtils,
    number: number,
    countryIso: countryIso,
    internationalValue: internationalValue,
    applyPlaceholder: applyPlaceholder
  };
})(window);
