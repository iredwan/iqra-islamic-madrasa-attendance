/* =========================================================
   ইক্বরা ইসলামিক মাদরাসা (IIM) — Scalable JS Script
   (Backend: Code.gs — Apps Script Web App, JSONP এর মাধ্যমে কল করা হয়)
   ========================================================= */

/* =========================================================
   ০. API CONFIGURATION
   ---------------------------------------------------------
   Code.gs ফাইলটি Google Apps Script Web App হিসেবে ডিপ্লয় করার পর
   যে URL (…/exec দিয়ে শেষ হয়) পাবেন, সেটি নিচে বসিয়ে দিন।
   ডিপ্লয় করার সময় "Execute as: Me" এবং "Who has access: Anyone" নির্বাচন করবেন।

   প্রতিটি ফর্ম এবং হাদিয়ার প্রতিটি ব্যাচের জন্য আলাদা Web App ডিপ্লয় করে
   আলাদা …/exec URL এই কনফিগে বসাতে হবে। হাদিয়া ফর্মে সিলেক্ট করা ব্যাচের
   value (index.html এর entry.777777777 select) অনুযায়ী URL নির্বাচন হয়।
   ========================================================= */
const IIM_API_URL = "https://script.google.com/macros/s/AKfycbzg0BWXmYTbgkh9ZkYIlHsOdraBvLE_UbNGT9mhrlD97HLo0na6zN_WHJu7Jd5ovUUU/exec"; // যেমন: https://script.google.com/macros/s/XXXXXXXXXXXXXXXX/exec

const IIM_API_CONFIG = {
  registration: IIM_API_URL, // রেজিস্ট্রেশন ফর্মের API URL (এখানেই lookupReferral চলে)
  admission: IIM_API_URL,    // এডমিশন ফর্মের API URL
  hadiya: {                  // ব্যাচ অনুযায়ী হাদিয়া ফর্মের API URL
    "ব্যাচ-০২": "https://script.google.com/macros/s/AKfycbyNQnFqJD6LXHlpCiXB5TX9e-mWr_hYr8PGCpA3FTxjDmkalE0XgBM6NsndjxI6M5Pd9Q/exec",          // ২য় ব্যাচের হাদিয়া API URL বসান (…/exec)
    "ব্যাচ-০৩": "https://script.google.com/macros/s/AKfycbzg0BWXmYTbgkh9ZkYIlHsOdraBvLE_UbNGT9mhrlD97HLo0na6zN_WHJu7Jd5ovUUU/exec"          // ৪র্থ ব্যাচের হাদিয়া API URL বসান (…/exec)
  }
};

/* formType এবং হাদিয়ায় সিলেক্ট করা ব্যাচ অনুযায়ী টার্গেট API URL নির্ধারণ করে */
function resolveApiUrl(formType, params = {}) {
  const conf = Object.prototype.hasOwnProperty.call(IIM_API_CONFIG, formType)
    ? IIM_API_CONFIG[formType]
    : IIM_API_URL;
  if (typeof conf === "string") return conf;

  const batch = String(params["entry.777777777"] || "").trim();
  const url = batch ? conf[batch] : "";
  if (!url || !String(url).trim()) {
    throw new Error(batch
      ? `নির্বাচিত ব্যাচ (${batch}) এর হাদিয়া API এখনো কনফিগার করা হয়নি — script.js এর IIM_API_CONFIG দেখুন।`
      : "হাদিয়া জমা দেওয়ার আগে ব্যাচ নির্বাচন করুন।");
  }
  return url;
}

/* ---------------- Bootstrap ---------------- */
document.addEventListener("DOMContentLoaded", () => {
  initYear();
  initTabs();
  initRevealOnScroll();
  initRefererCapture();
  initReferralLookup();
  initInternationalPhoneInputs();
  initFormValidation();
  initFloatingAnnouncement();
  initModularFormSubmit();
  initPaymentMethodToggles();
  initHadiyaOpenButton();
});

/* ---------------- Hadiya form open shortcut ---------------- */
function initHadiyaOpenButton() {
  const openHadiyaFormBtn = document.getElementById("openHadiyaFormBtn");
  const hadiyaFormSection = document.getElementById("hadiyaFormSection");

  if (!openHadiyaFormBtn || !hadiyaFormSection) return;

  openHadiyaFormBtn.addEventListener("click", () => {
    const hadiyaTabButton = document.querySelector('[data-tab="hadiya"]');
    if (hadiyaTabButton) {
      hadiyaTabButton.click();
    }
    requestAnimationFrame(() => {
      hadiyaFormSection.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  });
}

/* ---------------- Floating announcement ---------------- */
function initFloatingAnnouncement() {
  const announcement = document.getElementById("floatingAnnouncement");
  const closeButton = document.querySelector("[data-close-announcement]");

  if (!announcement || !closeButton) return;

  closeButton.addEventListener("click", () => {
    announcement.classList.add("hidden");
  });
}

/* ---------------- Footer year ---------------- */
function initYear() {
  const el = document.getElementById("year");
  if (el) el.textContent = new Date().getFullYear();
}

/* ---------------- Tab navigation with URL Shareable Link Sync ---------------- */
function initTabs() {
  const tabButtons = document.querySelectorAll("[data-tab]");
  const targetButtons = document.querySelectorAll("[data-tab-target]");
  const panels = document.querySelectorAll(".tab-panel");

  function activateTab(tabId, updateHash = true) {
    if (!tabId) return;

    // Toggle active state on panels
    panels.forEach(p => p.classList.toggle("active", p.id === tabId));

    // Toggle active state on buttons
    tabButtons.forEach(b => {
      const isActive = b.dataset.tab === tabId;
      b.classList.toggle("active", isActive);
      b.setAttribute("aria-selected", isActive ? "true" : "false");
    });

    // Update Browser Hash for Link Sharing
    if (updateHash && history.pushState) {
      history.pushState(null, null, `#${tabId}`);
    }

    // Scroll to view
    const mainWrap = document.querySelector("main");
    if (mainWrap) {
      const y = mainWrap.getBoundingClientRect().top + window.scrollY - 80;
      window.scrollTo({ top: y, behavior: "smooth" });
    }
    requestAnimationFrame(checkRevealNow);
  }

  // Click Handlers
  tabButtons.forEach(btn => {
    btn.addEventListener("click", () => activateTab(btn.dataset.tab));
  });

  targetButtons.forEach(btn => {
    btn.addEventListener("click", () => activateTab(btn.dataset.tabTarget));
  });

  const topbarCta = document.getElementById("topbarCta");
  if (topbarCta) topbarCta.addEventListener("click", () => activateTab("registration"));

  // Check URL Hash on Load for Direct Shared Links
  const currentHash = window.location.hash.replace("#", "");
  if (currentHash && document.getElementById(currentHash)) {
    activateTab(currentHash, false);
  }

  // Handle Browser Back/Forward buttons
  window.addEventListener("popstate", () => {
    const hash = window.location.hash.replace("#", "") || "course";
    if (document.getElementById(hash)) {
      activateTab(hash, false);
    }
  });
}

/* ---------------- Reveal on scroll ---------------- */
let revealObserver;
function initRevealOnScroll() {
  const items = document.querySelectorAll(".reveal");
  if (!("IntersectionObserver" in window)) {
    items.forEach(i => i.classList.add("in-view"));
    return;
  }
  revealObserver = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        entry.target.classList.add("in-view");
        revealObserver.unobserve(entry.target);
      }
    });
  }, { threshold: 0.12 });

  items.forEach(i => revealObserver.observe(i));
}

function checkRevealNow() {
  document.querySelectorAll(".tab-panel.active .reveal:not(.in-view)").forEach(el => {
    const rect = el.getBoundingClientRect();
    if (rect.top < window.innerHeight) el.classList.add("in-view");
  });
}

/* =========================================================
   ১. JSONP HELPER (Code.gs এর doGet এর সাথে যোগাযোগের জন্য)
   ---------------------------------------------------------
   Code.gs শুধুমাত্র doGet সাপোর্ট করে এবং JSONP ফরম্যাটে রেসপন্স দেয়
   (ContentService.MimeType.JAVASCRIPT), তাই এখানে <script> ট্যাগ
   ইনজেক্ট করে callback ভিত্তিক রিকোয়েস্ট পাঠানো হয়। এতে CORS সমস্যাও হয় না।
   ========================================================= */
let jsonpRequestCounter = 0;
const activeFormSubmissions = new WeakSet();

function jsonpRequest(baseUrl, params = {}, timeoutMs = 20000) {
  return new Promise((resolve, reject) => {
    if (!baseUrl || baseUrl.indexOf("YOUR_DEPLOYED") !== -1) {
      reject(new Error("সার্ভার এখনো কনফিগার করা হয়নি (IIM_API_URL সেট করা নেই)। দয়া করে ডেভেলপারের সাথে যোগাযোগ করুন।"));
      return;
    }

    let apiUrl;
    try {
      apiUrl = new URL(baseUrl, window.location.href);
      if (apiUrl.protocol !== "https:" || !/\/exec\/?$/.test(apiUrl.pathname)) {
        reject(new Error("সার্ভার URL কনফিগারেশন সঠিক নয়।"));
        return;
      }
    } catch (err) {
      reject(new Error("সার্ভার URL কনফিগারেশন সঠিক নয়।"));
      return;
    }

    const callbackName = `iimJsonpCallback_${Date.now()}_${jsonpRequestCounter++}`;
    const script = document.createElement("script");
    let settled = false;
    let timer = null;

    const cleanup = () => {
      if (timer) clearTimeout(timer);
      try { delete window[callbackName]; } catch (e) { window[callbackName] = undefined; }
      if (script.parentNode) script.parentNode.removeChild(script);
    };

    const fail = (message) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error(message));
    };

    timer = setTimeout(() => {
      fail("সার্ভার থেকে সময়মতো সাড়া পাওয়া যায়নি, দয়া করে ইন্টারনেট সংযোগ পরীক্ষা করে আবার চেষ্টা করুন।");
    }, timeoutMs);

    window[callbackName] = (data) => {
      if (settled) return;
      if (!data || typeof data !== "object") {
        fail("সার্ভার থেকে অবৈধ response পাওয়া গেছে।");
        return;
      }
      settled = true;
      cleanup();
      resolve(data);
    };

    Object.keys(params).forEach(key => {
      if (!/^[A-Za-z0-9_.-]{1,80}$/.test(key)) return;
      const value = params[key];
      apiUrl.searchParams.append(
        key,
        value === undefined || value === null ? "" : String(value)
      );
    });
    apiUrl.searchParams.set("callback", callbackName);

    script.src = apiUrl.toString();
    script.async = true;
    script.referrerPolicy = "no-referrer";

    script.onerror = () => {
      fail("সার্ভারের সাথে সংযোগ করা যায়নি। ইন্টারনেট সংযোগ পরীক্ষা করে আবার চেষ্টা করুন।");
    };

    document.body.appendChild(script);
  });
}
/* ---------------- Referer / Referral capture (hidden field + new lookup field) ---------------- */
function initRefererCapture() {
  const hiddenField = document.getElementById("referer");
  const referralInput = document.getElementById("referralId");
  if (!hiddenField) return;

  const params = new URLSearchParams(window.location.search);
  const refValue = params.get("ref") || params.get("referer") || params.get("referrer") || "";
  hiddenField.value = refValue;

  // URL এ ?ref= থাকলে প্রি-ফিল করে দেয়া হয় এবং ইনপুটটি lock করে দেয়া হয়
  if (referralInput) {
    if (refValue) {
      referralInput.value = refValue;
      referralInput.disabled = true;
      referralInput.setAttribute("readonly", "readonly");
      referralInput.setAttribute("aria-disabled", "true");
      referralInput.dataset.source = "url";
    } else {
      referralInput.disabled = false;
      referralInput.removeAttribute("readonly");
      referralInput.removeAttribute("aria-disabled");
      delete referralInput.dataset.source;
    }
  }
}

/* =========================================================
   ২. রেফারেল আইডি লুকআপ (নতুন ফিচার — Code.gs এর lookupReferral action)
   ========================================================= */
let referralLookupTimer = null;
let referralLookupSequence = 0;

function initReferralLookup() {
  const input = document.getElementById("referralId");
  const status = document.getElementById("referralIdStatus");
  const hiddenReferer = document.getElementById("referer");
  if (!input || !status) return;

  const runLookup = () => {
    const val = input.value.trim();
    if (hiddenReferer) hiddenReferer.value = val;

    if (input.disabled) {
      clearTimeout(referralLookupTimer);
      if (!val) {
        setReferralStatus("", "");
        return;
      }
      setReferralStatus("যাচাই করা হচ্ছে...", "text-muted");
      referralLookupTimer = setTimeout(() => lookupReferral(val), 600);
      return;
    }

    clearTimeout(referralLookupTimer);

    if (!val) {
      setReferralStatus("", "");
      return;
    }

    setReferralStatus("যাচাই করা হচ্ছে...", "text-muted");
    referralLookupTimer = setTimeout(() => lookupReferral(val), 600);
  };

  input.addEventListener("input", runLookup);

  // পেজ লোডের সময় URL থেকে প্রি-ফিল থাকলে সাথে সাথে একবার লুকআপ চালানো
  if (input.value.trim()) {
    runLookup();
  }
}

function setReferralStatus(message, extraClass) {
  const status = document.getElementById("referralIdStatus");
  if (!status) return;
  status.textContent = message;
  status.className = "small mt-1 d-block" + (extraClass ? " " + extraClass : "");
}

async function lookupReferral(referralId) {
  const requestSequence = ++referralLookupSequence;
  try {
    const result = await jsonpRequest(IIM_API_CONFIG.registration, {
      action: "lookupReferral",
      referralId: referralId
    });

    if (requestSequence !== referralLookupSequence) return;

    if (result && result.status === "success" && result.name) {
      setReferralStatus(`✓ রেফারেন্সকারী: ${result.name}`, "text-success fw-semibold");
    } else {
      setReferralStatus((result && result.message) || "এই আইডি দিয়ে কোনো রেফারেল খুঁজে পাওয়া যায়নি।", "text-danger");
    }
  } catch (err) {
    // নেটওয়ার্ক/টাইমআউট সমস্যায় নীরবে থামা হয় — এটি ফর্ম সাবমিশনে বাধা দেয় না,
    // কারণ রেফারেল ফিল্ডটি ঐচ্ছিক এবং শুধুই নিশ্চিতকরণের জন্য।
    setReferralStatus("", "");
  }
}

/* ---------------- Validation helpers ---------------- */
const BD_PHONE_REGEX = /^(?:\+?880|0)1[3-9]\d{8}$/;
const phoneInputInstances = new Map();
const phoneUtilsReady = new Map();
const FACEBOOK_URL_REGEX = /^(https?:\/\/)?(www\.|web\.|m\.|fb\.)?facebook\.com\/(profile\.php\?id=\d+|[a-zA-Z0-9._-]+)(\/.*|\?.*)?$/i;


function normalizeDigits(value) {
  if (!value) return "";
  const bnToEnMap = { 
    '০':'0', '১':'1', '২':'2', '৩':'3', '৪':'4', 
    '৫':'5', '৬':'6', '৭':'7', '৮':'8', '৯':'9' 
  };
  let normalized = String(value).replace(/[০-৯]/g, match => bnToEnMap[match]);
  return normalized.replace(/[^0-9]/g, "");
}

function initInternationalPhoneInputs() {
  if (typeof window.intlTelInput !== "function") return;

  ["phone", "whatsapp"].forEach(id => {
    const input = document.getElementById(id);
    if (!input) return;

    const iti = window.intlTelInput(input, {
      initialCountry: "bd",
      separateDialCode: true,
      loadUtils: () =>
        import("https://cdn.jsdelivr.net/npm/intl-tel-input@29.2.3/dist/js/utils.js")
    });

    phoneInputInstances.set(id, iti);
    phoneUtilsReady.set(id, false);
    updatePhonePlaceholder(id);

    const markReady = () => {
      if (phoneUtilsReady.get(id)) return;
      phoneUtilsReady.set(id, true);
      updatePhonePlaceholder(id);
      if (input.value.trim()) {
        if (id === "phone") validatePhone();
        else validateWhatsapp({ silent: true });
      }
    };

    // v29.2.3-এ iti.promise utils লোড সম্পূর্ণ শেষ হলেই resolve করে
    if (iti.promise && typeof iti.promise.then === "function") {
      iti.promise.then(markReady).catch(markReady);
    } else {
      // অতি বিরল safety net — বেশি দেরি হলে বাধ্য হয়ে ready
      setTimeout(markReady, 3000);
    }

    input.addEventListener("countrychange", () => {
      updatePhonePlaceholder(id);
      if (input.value.trim()) {
        if (id === "phone") validatePhone();
        else validateWhatsapp({ silent: true });
      }
    });
  });
}

function updatePhonePlaceholder(id) {
  const input = document.getElementById(id);
  const iti = getPhoneInstance(id);
  if (!input || !iti) return;
  const placeholder = typeof iti.getPlaceholder === "function" ? iti.getPlaceholder() : "";
  input.placeholder = placeholder || "ফোন নম্বর লিখুন";
}

function getPhoneInstance(id) {
  return phoneInputInstances.get(id);
}

function getInternationalPhoneValue(id) {
  const input = document.getElementById(id);
  const iti = getPhoneInstance(id);
  if (!input || !input.value.trim()) return "";

  if (iti && typeof iti.getNumber === "function") {
    try {
      const full = iti.getNumber();
      if (full) return full;
    } catch (e) { /* ignore */ }
  }

  // fallback: country dial code + national number
  const dialCode = iti?.getSelectedCountry?.()?.dialCode;
  const digits = normalizeDigits(input.value.trim()).replace(/^0+/, "");
  return dialCode ? `+${dialCode}${digits}` : normalizeDigits(input.value.trim());
}

function preparePhoneInput(id) {
  const input = document.getElementById(id);
  if (!input) return;
  const cleaned = normalizeDigits(input.value.trim());
  if (cleaned !== input.value.trim()) {
    input.value = cleaned;
  }
}

function getPhoneErrorMessage(id) {
  const iti = getPhoneInstance(id);
  const countryName = iti?.getSelectedCountry?.()?.name;
  return countryName
    ? `নির্বাচিত দেশ (${countryName}) অনুযায়ী সঠিক ফোন নাম্বার দিন।`
    : "নির্বাচিত দেশের সঠিক ফোন নাম্বার দিন।";
}

function isValidPhoneNumber(id) {
  const input = document.getElementById(id);
  const iti = getPhoneInstance(id);
  if (!input || !iti) return true;

  const raw = input.value.trim();
  if (!raw) return true;

  const digitsOnly = normalizeDigits(raw).replace(/\D/g, "");

  // utils এখনো লোড হয়নি → শুধু length fallback
  if (!phoneUtilsReady.get(id)) {
    return digitsOnly.length >= 6 && digitsOnly.length <= 15;
  }

  try {
    const result = iti.isValidNumber();
    if (result === false) return false;    // ❌ নিশ্চিতভাবে ভুল

    // intl-tel-input এর সাধারণ isValidNumber() বাংলাদেশী মোবাইল নাম্বারের ক্ষেত্রে
    // যথেষ্ট কঠোর নয় (যেমন ভুল প্রিফিক্স বা কম ডিজিটের নাম্বারকেও "সঠিক" ধরে ফেলে),
    // তাই বাংলাদেশ নির্বাচিত থাকলে প্রকৃত বাংলাদেশী মোবাইল ফরম্যাট
    // (01[3-9]XXXXXXXX) দিয়ে অতিরিক্তভাবে যাচাই করা হয়।
    const country = iti.getSelectedCountry();
    if (country && country.iso2 === "bd") {
      return BD_PHONE_REGEX.test(iti.getNumber());
    }

    if (result === true) return true;      // ✅ নিশ্চিতভাবে সঠিক
    // result === null/undefined → utils হঠাৎ হারিয়ে গেছে, length fallback
    return digitsOnly.length >= 6 && digitsOnly.length <= 15;
  } catch (e) {
    return digitsOnly.length >= 6 && digitsOnly.length <= 15;
  }
}
function setError(inputEl, msgEl, message) {
  if (msgEl) msgEl.textContent = message || "";
  if (!inputEl) return;
  inputEl.classList.toggle("is-invalid", !!message);
  inputEl.classList.toggle("is-valid", !message && inputEl.value.trim() !== "");
}

function validateFullName() {
  const input = document.getElementById("fullName");
  const err = document.getElementById("err-fullName");
  if (!input) return true;
  const val = input.value.trim();
  if (val.length < 3) {
    setError(input, err, "অনুগ্রহ করে আপনার পূর্ণ নাম লিখুন (কমপক্ষে ৩ অক্ষর)।");
    return false;
  }
  if (val.length > 100) {
    setError(input, err, "নামটি অনেক বড় — অনুগ্রহ করে সংক্ষিপ্ত করুন।");
    return false;
  }
  setError(input, err, "");
  return true;
}

function validatePhone() {
  const input = document.getElementById("phone");
  const err = document.getElementById("err-phone");
  if (!input) return true;
  preparePhoneInput("phone");
  const val = input.value.trim();
  const iti = getPhoneInstance("phone");
  if (!val) {
    setError(input, err, "ফোন নাম্বার আবশ্যক।");
    return false;
  }
  if (iti && !isValidPhoneNumber("phone")) {
    setError(input, err, getPhoneErrorMessage("phone"));
    return false;
  }
  setError(input, err, "");
  return true;
}

function validateWhatsapp({ silent = false } = {}) {
  const input = document.getElementById("whatsapp");
  const err = document.getElementById("err-whatsapp");
  if (!input) return true;
  preparePhoneInput("whatsapp");
  const val = input.value.trim();
  const iti = getPhoneInstance("whatsapp");
  if (!val) {
    setError(input, err, "");
    return true;
  }
  if (iti && !isValidPhoneNumber("whatsapp")) {
    if (!silent) setError(input, err, getPhoneErrorMessage("whatsapp"));
    return false;
  }
  setError(input, err, "");
  return true;
}

function validateFacebook({ silent = false } = {}) { 
    const input = document.getElementById("facebook"); 
    const err = document.getElementById("err-facebook"); 
    
    if (!input) return true; 
    
    const val = input.value.trim(); 
    if (!val) { 
        setError(input, err, ""); 
        return true; 
    } 
    
    // নতুন রেগুলার এক্সপ্রেশন দিয়ে চেক করা হচ্ছে
    if (!FACEBOOK_URL_REGEX.test(val)) { 
        if (!silent) setError(input, err, "শুধুমাত্র সঠিক Facebook প্রোফাইল/আইডির লিংক দিন (facebook.com/...)।"); 
        return false; 
    } 
    
    setError(input, err, ""); 
    return true; 
}

function validateContactRequirement() {
  const whatsappEl = document.getElementById("whatsapp");
  const facebookEl = document.getElementById("facebook");
  if (!whatsappEl || !facebookEl) return true;

  const whatsapp = whatsappEl.value.trim();
  const facebook = facebookEl.value.trim();
  const hint = document.getElementById("contactHint");
  const ok = whatsapp !== "" || facebook !== "";

  if (hint) {
    hint.classList.toggle("border-danger", !ok);
    hint.classList.toggle("text-danger", !ok);
  }
  return ok;
}

function validateInstitution() {
  const radios = document.querySelectorAll('input[name="entry.1660800759"]');
  const err = document.getElementById("err-institution");
  if (!radios.length) return true;
  const checked = Array.from(radios).some(r => r.checked);
  if (err) err.textContent = checked ? "" : "অনুগ্রহ করে একটি অপশন নির্বাচন করুন।";
  return checked;
}

function validateAdmissionRegistrationId() {
  const input = document.getElementById("registrationIdAdmission");
  const err = document.getElementById("err-registrationIdAdmission");
  if (!input) return true;
  const val = input.value.trim();
  if (!val) {
    if (err) err.textContent = "Registration ID আবশ্যক।";
    input.classList.add("is-invalid");
    return false;
  }
  if (err) err.textContent = "";
  input.classList.remove("is-invalid");
  input.classList.add("is-valid");
  return true;
}

function validateAdmissionBatch() {
  const input = document.getElementById("batchSelect");
  const err = document.getElementById("err-batchSelect");
  if (!input) return true;
  const val = input.value.trim();
  if (!val) {
    if (err) err.textContent = "ব্যাচ নির্বাচন করুন।";
    input.classList.add("is-invalid");
    return false;
  }
  if (err) err.textContent = "";
  input.classList.remove("is-invalid");
  input.classList.add("is-valid");
  return true;
}

function validateAdmissionPaymentMethod() {
  const radios = document.querySelectorAll('input[name="entry.2125890978"]');
  const err = document.getElementById("err-paymentMethod");
  if (!radios.length) return true;
  const checked = Array.from(radios).some(r => r.checked);
  if (err) err.textContent = checked ? "" : "পেমেন্ট মাধ্যম নির্বাচন করুন।";
  return checked;
}

function validateAdmissionPaymentMethodName() {
  const selected = document.querySelector('input[name="entry.2125890978"]:checked');
  const input = document.getElementById("paymentMethodName");
  const wrapper = document.getElementById("paymentMethodNameWrapper");
  const err = document.getElementById("err-paymentMethodName");

  if (!selected || selected.value !== "অন্য") {
    if (input) {
      input.classList.remove("is-invalid", "is-valid");
      input.value = "";
    }
    if (wrapper) wrapper.style.display = "none";
    if (err) err.textContent = "";
    return true;
  }

  if (wrapper) wrapper.style.display = "block";
  if (!input) return true;

  const val = input.value.trim();
  if (!val) {
    if (err) err.textContent = "পেমেন্ট মাধ্যমের নাম লিখুন।";
    input.classList.add("is-invalid");
    input.classList.remove("is-valid");
    return false;
  }

  if (err) err.textContent = "";
  input.classList.remove("is-invalid");
  input.classList.add("is-valid");
  return true;
}

/* নতুন ফিচার: এডমিশন ফর্মে পেমেন্ট পাঠানো বিকাশ/অ্যাকাউন্ট নাম্বার (Code.gs entry.999999999) */
function validateAdmissionAccountNumber() {
  const input = document.getElementById("admissionAccountNumber");
  const err = document.getElementById("err-admissionAccountNumber");
  if (!input) return true;
  const val = normalizeDigits(input.value.trim());
  if (!val) {
    setError(input, err, "যে নাম্বার থেকে টাকা পাঠিয়েছেন তা লিখুন।");
    return false;
  }
  if (!BD_PHONE_REGEX.test(val)) {
    setError(input, err, "সঠিক বিকাশ/অ্যাকাউন্ট নাম্বার দিন (যেমনঃ 01XXXXXXXXX)।");
    return false;
  }
  setError(input, err, "");
  return true;
}

function validateAdmissionAmount() {
  const input = document.getElementById("admissionAmount");
  const err = document.getElementById("err-admissionAmount");
  if (!input) return true;
  const val = Number(input.value);
  if (!input.value || Number.isNaN(val) || val <= 0) {
    if (err) err.textContent = "ভর্তি হাদিয়ার পরিমান দিন।";
    input.classList.add("is-invalid");
    return false;
  }
  if (err) err.textContent = "";
  input.classList.remove("is-invalid");
  input.classList.add("is-valid");
  return true;
}

function validateAdmissionOpinion() {
  const input = document.getElementById("admissionOpinion");
  const err = document.getElementById("err-admissionOpinion");
  if (!input) return true;
  const val = input.value.trim();
  if (!val) {
    setError(input, err, "আপনার মতামত লিখুন।");
    return false;
  }
  setError(input, err, "");
  return true;
}

function validateHadiyaAdmissionId() {
  const input = document.getElementById("hadiyaAdmissionId");
  const err = document.getElementById("err-hadiyaAdmissionId");
  if (!input) return true;
  const val = input.value.trim();
  if (!val) {
    if (err) err.textContent = "Admission ID আবশ্যক।";
    input.classList.add("is-invalid");
    return false;
  }
  if (err) err.textContent = "";
  input.classList.remove("is-invalid");
  input.classList.add("is-valid");
  return true;
}

function validateHadiyaBatch() {
  const input = document.getElementById("hadiyaBatch");
  const err = document.getElementById("err-hadiyaBatch");
  if (!input) return true;
  const val = input.value.trim();
  if (!val) {
    if (err) err.textContent = "ব্যাচ নির্বাচন করুন।";
    input.classList.add("is-invalid");
    return false;
  }
  if (err) err.textContent = "";
  input.classList.remove("is-invalid");
  input.classList.add("is-valid");
  return true;
}

function validateHadiyaMonth() {
  const input = document.getElementById("hadiyaMonth");
  const err = document.getElementById("err-hadiyaMonth");
  if (!input) return true;
  const val = input.value.trim();
  if (!val) {
    if (err) err.textContent = "মাস নির্বাচন করুন।";
    input.classList.add("is-invalid");
    return false;
  }
  if (err) err.textContent = "";
  input.classList.remove("is-invalid");
  input.classList.add("is-valid");
  return true;
}

function validateHadiyaPaymentMethod() {
  const radios = document.querySelectorAll('input[name="entry.1652620464"]');
  const err = document.getElementById("err-hadiyaPaymentMethod");
  if (!radios.length) return true;
  const checked = Array.from(radios).some(r => r.checked);
  if (err) err.textContent = checked ? "" : "পেমেন্ট মাধ্যম নির্বাচন করুন।";
  return checked;
}

function validateHadiyaPaymentMethodName() {
  const selected = document.querySelector('input[name="entry.1652620464"]:checked');
  const input = document.getElementById("hadiyaPaymentMethodName");
  const wrapper = document.getElementById("hadiyaPaymentMethodNameWrapper");
  const err = document.getElementById("err-hadiyaPaymentMethodName");

  if (!selected || selected.value !== "অন্য") {
    if (input) {
      input.classList.remove("is-invalid", "is-valid");
      input.value = "";
    }
    if (wrapper) wrapper.style.display = "none";
    if (err) err.textContent = "";
    return true;
  }

  if (wrapper) wrapper.style.display = "block";
  if (!input) return true;

  const val = input.value.trim();
  if (!val) {
    if (err) err.textContent = "পেমেন্ট মাধ্যমের নাম লিখুন।";
    input.classList.add("is-invalid");
    input.classList.remove("is-valid");
    return false;
  }

  if (err) err.textContent = "";
  input.classList.remove("is-invalid");
  input.classList.add("is-valid");
  return true;
}

/* নতুন ফিচার: হাদিয়া ফর্মে পেমেন্ট পাঠানো বিকাশ/অ্যাকাউন্ট নাম্বার (Code.gs entry.888888888) */
function validateHadiyaAccountNumber() {
  const input = document.getElementById("hadiyaAccountNumber");
  const err = document.getElementById("err-hadiyaAccountNumber");
  if (!input) return true;
  const val = normalizeDigits(input.value.trim());
  if (!val) {
    setError(input, err, "যে নাম্বার থেকে টাকা পাঠিয়েছেন তা লিখুন।");
    return false;
  }
  if (!BD_PHONE_REGEX.test(val)) {
    setError(input, err, "সঠিক বিকাশ/অ্যাকাউন্ট নাম্বার দিন (যেমনঃ 01XXXXXXXXX)।");
    return false;
  }
  setError(input, err, "");
  return true;
}

function validateHadiyaAmount() {
  const input = document.getElementById("hadiyaAmount");
  const err = document.getElementById("err-hadiyaAmount");
  if (!input) return true;
  const val = Number(input.value);
  if (!input.value || Number.isNaN(val) || val <= 0) {
    if (err) err.textContent = "হাদিয়ার পরিমান দিন।";
    input.classList.add("is-invalid");
    return false;
  }
  if (err) err.textContent = "";
  input.classList.remove("is-invalid");
  input.classList.add("is-valid");
  return true;
}

function validateHadiyaOpinion() {
  const input = document.getElementById("hadiyaOpinion");
  const err = document.getElementById("err-hadiyaOpinion");
  if (!input) return true;
  const val = input.value.trim();
  if (!val) {
    setError(input, err, "আপনার মতামত লিখুন।");
    return false;
  }
  setError(input, err, "");
  return true;
}

/* ---------------- Form Wiring ---------------- */
function initFormValidation() {
  const fullName = document.getElementById("fullName");
  const phone = document.getElementById("phone");
  const whatsapp = document.getElementById("whatsapp");
  const facebook = document.getElementById("facebook");
  const radios = document.querySelectorAll('input[name="entry.1660800759"]');

  const admissionRegId = document.getElementById("registrationIdAdmission");
  const batchSelect = document.getElementById("batchSelect");
  const admissionAccountNumber = document.getElementById("admissionAccountNumber");
  const admissionAmount = document.getElementById("admissionAmount");
  const admissionOpinion = document.getElementById("admissionOpinion");
  const paymentRadios = document.querySelectorAll('input[name="entry.2125890978"]');
  const paymentInput = document.getElementById("paymentMethodName");

  const hadiyaAdmissionId = document.getElementById("hadiyaAdmissionId");
  const hadiyaBatch = document.getElementById("hadiyaBatch");
  const hadiyaMonth = document.getElementById("hadiyaMonth");
  const hadiyaPaymentRadios = document.querySelectorAll('input[name="entry.1652620464"]');
  const hadiyaPaymentInput = document.getElementById("hadiyaPaymentMethodName");
  const hadiyaAccountNumber = document.getElementById("hadiyaAccountNumber");
  const hadiyaAmount = document.getElementById("hadiyaAmount");
  const hadiyaOpinion = document.getElementById("hadiyaOpinion");

  if (fullName) fullName.addEventListener("blur", validateFullName);
  if (phone) phone.addEventListener("blur", validatePhone);
  if (whatsapp) {
    whatsapp.addEventListener("input", () => { validateWhatsapp({ silent: true }); validateContactRequirement(); });
    whatsapp.addEventListener("blur", () => { validateWhatsapp(); validateContactRequirement(); });
  }
  if (facebook) {
    facebook.addEventListener("input", () => { validateFacebook({ silent: true }); validateContactRequirement(); });
    facebook.addEventListener("blur", () => { validateFacebook(); validateContactRequirement(); });
  }
  radios.forEach(r => r.addEventListener("change", validateInstitution));

  if (admissionRegId) admissionRegId.addEventListener("blur", validateAdmissionRegistrationId);
  if (batchSelect) batchSelect.addEventListener("change", validateAdmissionBatch);
  if (admissionAccountNumber) admissionAccountNumber.addEventListener("blur", validateAdmissionAccountNumber);
  if (admissionAmount) admissionAmount.addEventListener("blur", validateAdmissionAmount);
  if (admissionOpinion) admissionOpinion.addEventListener("blur", validateAdmissionOpinion);
  paymentRadios.forEach(r => {
    r.addEventListener("change", () => {
      validateAdmissionPaymentMethod();
      validateAdmissionPaymentMethodName();
    });
  });
  if (paymentInput) {
    paymentInput.addEventListener("blur", validateAdmissionPaymentMethodName);
  }

  if (hadiyaAdmissionId) hadiyaAdmissionId.addEventListener("blur", validateHadiyaAdmissionId);
  if (hadiyaBatch) hadiyaBatch.addEventListener("change", validateHadiyaBatch);
  if (hadiyaMonth) hadiyaMonth.addEventListener("change", validateHadiyaMonth);
  hadiyaPaymentRadios.forEach(r => {
    r.addEventListener("change", () => {
      validateHadiyaPaymentMethod();
      validateHadiyaPaymentMethodName();
    });
  });
  if (hadiyaPaymentInput) {
    hadiyaPaymentInput.addEventListener("blur", validateHadiyaPaymentMethodName);
  }
  if (hadiyaAccountNumber) hadiyaAccountNumber.addEventListener("blur", validateHadiyaAccountNumber);
  if (hadiyaAmount) hadiyaAmount.addEventListener("blur", validateHadiyaAmount);
  if (hadiyaOpinion) hadiyaOpinion.addEventListener("blur", validateHadiyaOpinion);
}

/* ---------------- "অন্য" পেমেন্ট মাধ্যম নির্বাচনে নাম ফিল্ড টগল ---------------- */
function initPaymentMethodToggles() {
  const paymentRadios = document.querySelectorAll('input[name="entry.2125890978"]');
  const paymentNameWrapper = document.getElementById('paymentMethodNameWrapper');
  const paymentNameInput = document.getElementById('paymentMethodName');
  const hadiyaPaymentRadios = document.querySelectorAll('input[name="entry.1652620464"]');
  const hadiyaPaymentNameWrapper = document.getElementById('hadiyaPaymentMethodNameWrapper');
  const hadiyaPaymentNameInput = document.getElementById('hadiyaPaymentMethodName');

  function togglePaymentNameField() {
    const selected = document.querySelector('input[name="entry.2125890978"]:checked');
    if (selected && selected.value === 'অন্য') {
      if (paymentNameWrapper) paymentNameWrapper.style.display = 'block';
      if (paymentNameInput) {
        paymentNameInput.setAttribute('placeholder', 'যেমন: বিকাশ নম্বরে/ব্রাঞ্চ/অন্যান্য');
      }
    } else {
      if (paymentNameWrapper) paymentNameWrapper.style.display = 'none';
      if (paymentNameInput) {
        paymentNameInput.value = '';
        paymentNameInput.classList.remove('is-invalid', 'is-valid');
      }
    }
  }

  function toggleHadiyaPaymentNameField() {
    const selected = document.querySelector('input[name="entry.1652620464"]:checked');
    if (selected && selected.value === 'অন্য') {
      if (hadiyaPaymentNameWrapper) hadiyaPaymentNameWrapper.style.display = 'block';
      if (hadiyaPaymentNameInput) {
        hadiyaPaymentNameInput.setAttribute('placeholder', 'যেমন: বিকাশ নম্বর/ব্রাঞ্চ/অন্যান্য');
      }
    } else {
      if (hadiyaPaymentNameWrapper) hadiyaPaymentNameWrapper.style.display = 'none';
      if (hadiyaPaymentNameInput) {
        hadiyaPaymentNameInput.value = '';
        hadiyaPaymentNameInput.classList.remove('is-invalid', 'is-valid');
      }
    }
  }

  paymentRadios.forEach(radio => {
    radio.addEventListener('change', togglePaymentNameField);
  });
  hadiyaPaymentRadios.forEach(radio => {
    radio.addEventListener('change', toggleHadiyaPaymentNameField);
  });

  togglePaymentNameField();
  toggleHadiyaPaymentNameField();
}

/* =========================================================
   ৩. মডুলার সাবমিট হ্যান্ডলার — এখন সরাসরি Code.gs (Apps Script Web App)-এ যায়
   ========================================================= */
function initModularFormSubmit() {
  const forms = document.querySelectorAll(".custom-gform");
  forms.forEach(form => {
    form.addEventListener("submit", (e) => handleModularSubmit(e, form));
  });
}

/* ফর্মের ভেতরের সব name="entry.*" ফিল্ড (radio/checkbox সহ) সংগ্রহ করা */
function collectFormParams(form) {
  const params = {};
  const elements = form.querySelectorAll("[name]");
  elements.forEach(el => {
    const name = el.name;
    if (!name) return;
    if (el.disabled) return;
    if (el.type === "radio" || el.type === "checkbox") {
      if (el.checked) params[name] = el.value;
    } else {
      params[name] = el.value;
    }
  });
  return params;
}

function showFormError(form, message) {
  const errorBox = form.querySelector(".form-server-error");
  if (errorBox) {
    errorBox.textContent = message;
    errorBox.classList.remove("d-none");
    errorBox.scrollIntoView({ behavior: "smooth", block: "center" });
  } else {
    window.alert(message);
  }
}

function clearFormError(form) {
  const errorBox = form.querySelector(".form-server-error");
  if (errorBox) {
    errorBox.textContent = "";
    errorBox.classList.add("d-none");
  }
}

async function handleModularSubmit(e, form) {
  e.preventDefault();
  if (!form || activeFormSubmissions.has(form)) return;
  activeFormSubmissions.add(form);
  clearFormError(form);

  const formType = form.dataset.formType
    || (form.id === "regForm" ? "registration" : form.id === "admissionForm" ? "admission" : form.id === "hadiyaForm" ? "hadiya" : "");

  if (form.id === "regForm") {
    await Promise.allSettled([...phoneInputInstances.values()]
    .map(iti => iti.promise)
    .filter(Boolean));

    const isNameValid = validateFullName();
    const isPhoneValid = validatePhone();
    const isWhatsappValid = validateWhatsapp();
    const isFacebookValid = validateFacebook();
    const hasContact = validateContactRequirement();
    const isInstitutionValid = validateInstitution();

    if (!hasContact) {
      const err = document.getElementById("err-whatsapp");
      if (err) err.textContent = "WhatsApp নম্বর অথবা Facebook আইডি — যেকোনো একটি অবশ্যই দিতে হবে।";
    }

    const allValid = isNameValid && isPhoneValid && isWhatsappValid && isFacebookValid && hasContact && isInstitutionValid;

    if (!allValid) {
      const firstInvalid = form.querySelector(".is-invalid, .error-msg:not(:empty)");
      if (firstInvalid) firstInvalid.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }

  }

  if (form.id === "admissionForm") {
    const isRegistrationIdValid = validateAdmissionRegistrationId();
    const isBatchValid = validateAdmissionBatch();
    const isPaymentMethodValid = validateAdmissionPaymentMethod();
    const isPaymentMethodNameValid = validateAdmissionPaymentMethodName();
    const isAccountNumberValid = validateAdmissionAccountNumber();
    const isAmountValid = validateAdmissionAmount();
    const isOpinionValid = validateAdmissionOpinion();
    const allValid = isRegistrationIdValid && isBatchValid && isPaymentMethodValid
      && isPaymentMethodNameValid && isAccountNumberValid && isAmountValid && isOpinionValid;

    if (!allValid) {
      const firstInvalid = form.querySelector(".is-invalid, .error-msg:not(:empty)");
      if (firstInvalid) firstInvalid.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }

    const accountInput = document.getElementById("admissionAccountNumber");
    if (accountInput) accountInput.value = normalizeDigits(accountInput.value.trim());
  }

  if (form.id === "hadiyaForm") {
    const isAdmissionIdValid = validateHadiyaAdmissionId();
    const isBatchValid = validateHadiyaBatch();
    const isMonthValid = validateHadiyaMonth();
    const isPaymentMethodValid = validateHadiyaPaymentMethod();
    const isPaymentMethodNameValid = validateHadiyaPaymentMethodName();
    const isAccountNumberValid = validateHadiyaAccountNumber();
    const isAmountValid = validateHadiyaAmount();
    const isOpinionValid = validateHadiyaOpinion();
    const allValid = isAdmissionIdValid && isBatchValid && isMonthValid && isPaymentMethodValid
      && isPaymentMethodNameValid && isAccountNumberValid && isAmountValid && isOpinionValid;

    if (!allValid) {
      const firstInvalid = form.querySelector(".is-invalid, .error-msg:not(:empty)");
      if (firstInvalid) firstInvalid.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }

    const accountInput = document.getElementById("hadiyaAccountNumber");
    if (accountInput) accountInput.value = normalizeDigits(accountInput.value.trim());
  }

  const submitBtn = form.querySelector('button[type="submit"]');
  const spinner = submitBtn ? submitBtn.querySelector(".btn-spinner") : null;

  if (submitBtn) submitBtn.disabled = true;
  if (spinner) spinner.classList.remove("d-none");

  const successOverlayId = form.dataset.successId || "successOverlay";
  const displayId = form.dataset.displayId || "regIdDisplay";
  const params = collectFormParams(form);
  params.formType = formType;

  if (form.id === "regForm") {
    const phoneInput = document.getElementById("phone");
    const whatsappInput = document.getElementById("whatsapp");
    if (phoneInput) params[phoneInput.name] = getInternationalPhoneValue("phone");
    if (whatsappInput && whatsappInput.value.trim()) {
      params[whatsappInput.name] = getInternationalPhoneValue("whatsapp");
    }
  }

  try {
    const apiUrl = resolveApiUrl(formType, params);
    const result = await jsonpRequest(apiUrl, params);

    if (result && result.status === "success") {
      const idValue = result.regId || result.admissionId || result.hadiYaId || "";
      showSuccess(idValue, successOverlayId, displayId, result.referrerName);
      form.reset();

       phoneInputInstances.forEach(iti => {
    try { iti.setNumber(""); } catch (e) { /* ignore */ }
  });

      form.querySelectorAll(".is-valid, .is-invalid").forEach(el => el.classList.remove("is-valid", "is-invalid"));
      // পেমেন্ট মাধ্যম "অন্য" ফিল্ডগুলো রিসেট এর পর আবার লুকিয়ে দেয়া
      initPaymentMethodToggles();
      setReferralStatus("", "");
    } else {
      showFormError(form, (result && result.message) || "একটি সমস্যা হয়েছে, দয়া করে আবার চেষ্টা করুন।");
    }
  } catch (err) {
    showFormError(form, (err && err.message) || "সার্ভারের সাথে সংযোগ করা যায়নি। ইন্টারনেট সংযোগ পরীক্ষা করে আবার চেষ্টা করুন।");
  } finally {
    if (submitBtn) submitBtn.disabled = false;
    if (spinner) spinner.classList.add("d-none");
    activeFormSubmissions.delete(form);
  }
}

/* ---------------- Success overlay ---------------- */
function showSuccess(idValue, targetId = "successOverlay", displayId = "regIdDisplay", referrerName = "") {
  const overlay = document.getElementById(targetId);
  const idDisplay = document.getElementById(displayId);
  const referrerDisplay = document.getElementById("referrerNameDisplay");
  if (idDisplay) idDisplay.textContent = idValue || "";
  if (referrerDisplay) {
    referrerDisplay.textContent = referrerName ? `রেফার করেছেন: ${referrerName}` : "";
  }
  if (overlay) overlay.classList.add("show");

  const closeBtn = document.getElementById(
    targetId === "admissionSuccessOverlay"
      ? "closeAdmissionSuccess"
      : targetId === "hadiyaSuccessOverlay"
        ? "closeHadiyaSuccess"
        : "closeSuccess"
  );
  const closeHandler = () => {
    if (overlay) overlay.classList.remove("show");
    if (closeBtn) closeBtn.removeEventListener("click", closeHandler);
  };
  if (closeBtn) closeBtn.addEventListener("click", closeHandler, { once: true });

  if (overlay) {
    overlay.setAttribute("aria-live", "polite");
    if (closeBtn) {
      setTimeout(() => closeBtn.focus({ preventScroll: true }), 0);
    }
  }
}


/* =========================================================other utility functions can be added below as needed ========================================================= */


function copyBkashNumber() {
    const bkashNum = document.getElementById("bkashNumber").innerText;

    navigator.clipboard.writeText(bkashNum).then(() => {
      const tooltip = document.getElementById("copyTooltip");
      tooltip.classList.remove("d-none");

      // ২ সেকেন্ড পর কপি মেসেজটি আবার হাইড হয়ে যাবে
      setTimeout(() => {
        tooltip.classList.add("d-none");
      }, 2000);
    }).catch(err => {
      console.error("Copy failed: ", err);
    });
  }