/* =========================================================
   ইক্বরা ইসলামিক মাদরাসা (IIM) — Scalable JS Script
   সব ফর্ম সরাসরি Supabase backend RPC-তে যায় (কোনো Google Form/Apps Script নেই):
   • রেজিস্ট্রেশন → register_student (sql/student-registrations.sql)
   • এডমিশন → register_admission (sql/admissions.sql)
   • হাদিয়া → register_hadiya (sql/hadiya.sql)
   ========================================================= */

/* =========================================================
   ০. SUPABASE BACKEND
   ---------------------------------------------------------
   কেন্দ্রীয় কনফিগ: js/config.js (window.IIM_SUPABASE_CONFIG)।
   সব পাবলিক ফর্ম সরাসরি Supabase RPC-তে fetch করে — publishable key পাবলিক,
   নিরাপত্তা RLS/RPC-তে থাকে।
   ========================================================= */
/* কেন্দ্রীয় কনফিগ: js/config.js (window.IIM_SUPABASE_CONFIG) */
const IIM_SUPABASE = window.IIM_SUPABASE_CONFIG || { url: "", key: "" };

/* Supabase PostgREST RPC কল (ল্যান্ডিং পেজে Supabase JS লাইব্রেরি লোড হয় না,
   তাই সরাসরি fetch দিয়ে করা হয় — publishable key পাবলিক, নিরাপত্তা RLS/RPC-তে) */
async function supabaseRpc(functionName, payload = {}, timeoutMs = 20000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${IIM_SUPABASE.url}/rest/v1/rpc/${functionName}`, {
      method: "POST",
      headers: {
        "apikey": IIM_SUPABASE.key,
        "Authorization": `Bearer ${IIM_SUPABASE.key}`,
        "Content-Type": "application/json",
        "Accept": "application/json"
      },
      body: JSON.stringify(payload),
      signal: controller.signal
    });
    const text = await res.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch (e) { data = null; }
    if (!res.ok) {
      throw new Error((data && data.message) || "সার্ভারের সাথে সংযোগ করা যায়নি। ইন্টারনেট সংযোগ পরীক্ষা করে আবার চেষ্টা করুন।");
    }
    return data;
  } catch (err) {
    if (err && err.name === "AbortError") {
      throw new Error("সার্ভার থেকে সময়মতো সাড়া পাওয়া যায়নি, দয়া করে ইন্টারনেট সংযোগ পরীক্ষা করে আবার চেষ্টা করুন।");
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

/* বাংলা সংখ্যা ও তারিখ — ফ্রি-ক্লাস শুরুর তারিখ পিলে ব্যবহৃত */
const BN_DIGITS = "০১২৩৪৫৬৭৮৯";
const BN_MONTHS = ["জানুয়ারি", "ফেব্রুয়ারি", "মার্চ", "এপ্রিল", "মে", "জুন", "জুলাই", "আগস্ট", "সেপ্টেম্বর", "অক্টোবর", "নভেম্বর", "ডিসেম্বর"];

function toBnDigits(value) {
  return String(value == null ? "" : value).replace(/\d/g, d => BN_DIGITS[+d]);
}

/* 'YYYY-MM-DD' → '১৬ নভেম্বর ২০২৬' ধাঁচের বাংলা তারিখ */
function formatBnDate(ymd) {
  const p = String(ymd || "").split("-");
  if (p.length !== 3) return String(ymd || "");
  const month = BN_MONTHS[Number(p[1]) - 1] || "";
  return `${toBnDigits(Number(p[2]))} ${month} ${toBnDigits(Number(p[0]))}`.trim();
}

/* ঢাকার সময় অনুযায়ী আজকের তারিখ (YYYY-MM-DD) — ডিভাইসের টাইমজোন নির্বিশেষে */
function dhakaTodayYmd() {
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Dhaka",
      year: "numeric",
      month: "2-digit",
      day: "2-digit"
    }).formatToParts(new Date());
    const map = {};
    parts.forEach(p => { map[p.type] = p.value; });
    if (map.year && map.month && map.day) return `${map.year}-${map.month}-${map.day}`;
  } catch (e) { /* fallback below */ }
  const d = new Date(Date.now() + 6 * 60 * 60 * 1000);
  const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(d.getUTCDate()).padStart(2, "0");
  return `${d.getUTCFullYear()}-${mm}-${dd}`;
}

/* চলমান ব্যাচের নামের তালিকা — RPC registration_open_batch() থেকে (running_batches) */
function runningBatchNames(data) {
  if (!data) return [];
  let raw = data.running_batches != null ? data.running_batches : data.running_batch_names;
  if (typeof raw === "string") raw = raw.split(",");
  if (!Array.isArray(raw)) return [];
  return raw
    .map(item => (item && typeof item === "object" ? item.name : item))
    .map(name => String(name == null ? "" : name).trim())
    .filter(Boolean);
}

/* ভবিষ্যতে ক্লাস শুরুর তারিখ আছে এমন ব্যাচগুলোর মধ্যে সবচেয়ে কাছেরটি
   (RPC registration_open_batch() → upcoming_batches) */
function nearestUpcomingBatch(data) {
  if (!data || !Array.isArray(data.upcoming_batches)) return null;
  const today = dhakaTodayYmd();
  let best = null;
  data.upcoming_batches.forEach(item => {
    if (!item) return;
    const name = String(item.batch_name != null ? item.batch_name : item.name || "").trim();
    const date = String(item.class_start_date || "").slice(0, 10);
    if (!name || !/^\d{4}-\d{2}-\d{2}$/.test(date) || date <= today) return;
    if (!best || date < best.date) best = { name, date };
  });
  return best;
}

/* ফ্রি-ক্লাস শুরুর তারিখ পিল (#classStartPill) ও এন্ট্রি ঘোষণা (#floatingAnnouncement):
   • ভবিষ্যতে কোনো ব্যাচের ক্লাস শুরুর তারিখ থাকলে → "<ব্যাচ> এর ক্লাস শুরু <তারিখ>"
   • ভবিষ্যতের তারিখ না থাকলে (তারিখ পার/শূন্য/রেজিস্ট্রেশন বন্ধ) → চলমান ব্যাচগুলোর নাম কমা দিয়ে
     (৩টার বেশি হলে প্রথম ২টা + "see more"; ক্লিক করলে পপআপে সম্পূর্ণ তালিকা)
   • কোনো তথ্যই না থাকলে → পিল ও ঘোষণা লুকানো */
const BATCH_PREVIEW_LIMIT = 3;
const BATCH_PREVIEW_COUNT = 2;

function classStartState(data) {
  const upcoming = nearestUpcomingBatch(data);
  if (upcoming) {
    return { text: `${upcoming.name} এর ক্লাস শুরু ${formatBnDate(upcoming.date)}` };
  }
  const openWithDate = data && data.status === "open" && data.batch_name && data.class_start_date;
  if (openWithDate) {
    const start = String(data.class_start_date).slice(0, 10);
    if (start > dhakaTodayYmd()) {
      return { text: `${data.batch_name} এর ক্লাস শুরু ${formatBnDate(start)}` };
    }
  }
  const names = runningBatchNames(data);
  if (names.length) return { prefix: "চলমান ব্যাচ: ", names };
  if (openWithDate) return { text: "এই ব্যাচে ক্লাস চলছে" };
  return null;
}

function appendBatchNames(el, prefix, names) {
  el.textContent = "";
  const truncated = names.length > BATCH_PREVIEW_LIMIT;

  const namesSpan = document.createElement("span");
  namesSpan.className = "batch-names";
  namesSpan.textContent = truncated
    ? `${prefix}${names.slice(0, BATCH_PREVIEW_COUNT).join(", ")}, `
    : `${prefix}${names.join(", ")}`;
  el.appendChild(namesSpan);

  if (!truncated) return;

  const moreBtn = document.createElement("button");
  moreBtn.type = "button";
  moreBtn.className = "batch-see-more";
  moreBtn.textContent = "see more";
  moreBtn.setAttribute("aria-label", "সব চলমান ব্যাচ দেখুন");
  moreBtn.addEventListener("click", () => openBatchListModal(names.slice()));
  el.appendChild(moreBtn);
}

function renderClassStartText(el, state) {
  if (!el) return;
  if (!state) {
    el.textContent = "";
    return;
  }
  if (state.names) appendBatchNames(el, state.prefix, state.names);
  else el.textContent = state.text;
}

function applyClassStartDate(data) {
  const state = classStartState(data);

  const pill = document.getElementById("classStartPill");
  const textEl = document.getElementById("classStartText");
  if (pill && textEl) {
    if (state) {
      renderClassStartText(textEl, state);
      pill.hidden = false;
    } else {
      textEl.textContent = "";
      pill.hidden = true;
    }
  }

  applyFloatingAnnouncement(state);
}

async function refreshRegistrationBatchBanner() {
  const banner = document.getElementById("regBatchBanner");
  const textEl = document.getElementById("regBatchBannerText");
  if (!banner || !textEl) return;

  try {
    const data = await supabaseRpc("registration_open_batch");
    applyClassStartDate(data);
    if (data && data.status === "open" && data.batch_name) {
      banner.className = "alert alert-success rounded-3 small mb-4 d-flex align-items-start gap-2 max-w-600 mx-auto";
      textEl.textContent = `এই মুহূর্তে রেজিস্ট্রেশন চলছে — ${data.batch_name}।`;
      banner.hidden = false;
    } else {
      banner.className = "alert alert-warning rounded-3 small mb-4 d-flex align-items-start gap-2 max-w-600 mx-auto";
      textEl.textContent = "এই মুহূর্তে রেজিস্ট্রেশন বন্ধ আছে। নতুন ব্যাচে রেজিস্ট্রেশন চালু হলে এখান থেকে করা যাবে।";
      banner.hidden = false;
    }
  } catch (err) {
    /* অবস্থা জানা না গেলে ব্যানার ও তারিখ পিল লুকিয়ে রাখা হয় — সাবমিটের সময় সার্ভার আবার যাচাই করে */
    applyClassStartDate(null);
    banner.hidden = true;
  }
}

function initRegistrationBatchBanner() {
  refreshRegistrationBatchBanner();
  document.querySelectorAll('[data-tab="registration"], [data-tab-target="registration"]').forEach(btn => {
    btn.addEventListener("click", () => refreshRegistrationBatchBanner());
  });
}

/* =========================================================
   পাবলিক পরিসংখ্যান (পেজের নিচে): চলমান ব্যাচ, সম্পন্ন ব্যাচ, মোট শিক্ষার্থী
   RPC get_public_stats() থেকে সংখ্যা এনে স্ক্রলে দেখালে কাউন্ট-আপ হয়
   ========================================================= */
const STAT_FIELDS = [
  { id: "statRunning", key: "running_batches" },
  { id: "statCompleted", key: "completed_batches" },
  { id: "statStudents", key: "total_students" }
];

function statsReducedMotion() {
  try { return !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches); } catch (e) { return false; }
}

function animateStatValue(el, to) {
  const target = Math.max(0, Number(to) || 0);
  el.dataset.target = String(target);
  const from = Number(el.dataset.current || 0);
  if (statsReducedMotion() || from === target) {
    el.dataset.current = String(target);
    el.textContent = toBnDigits(String(target));
    return;
  }
  const start = performance.now();
  const dur = 1100;
  el.classList.remove("pulse");
  void el.offsetWidth;
  el.classList.add("pulse");
  function frame(now) {
    const p = Math.min(1, (now - start) / dur);
    const eased = 1 - Math.pow(1 - p, 3);
    const val = Math.round(from + (target - from) * eased);
    el.textContent = toBnDigits(String(val));
    el.dataset.current = String(val);
    if (p < 1) requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

function applyPublicStats(data) {
  STAT_FIELDS.forEach(function (f) {
    const el = document.getElementById(f.id);
    if (!el) return;
    const val = Number(data && data[f.key]) || 0;
    el.dataset.target = String(val);
    if (el.dataset.revealed === "1") animateStatValue(el, val);
  });
}

async function refreshPublicStats() {
  try {
    const data = await supabaseRpc("get_public_stats");
    applyPublicStats(data);
  } catch (err) {
    /* পরিসংখ্যান না এলে ০ দেখানো থাকবে — পেজ ব্যাহত হয় না */
  }
}

function initPublicStats() {
  const band = document.getElementById("iimStats");
  if (!band) return;
  const els = STAT_FIELDS.map(function (f) { return document.getElementById(f.id); }).filter(Boolean);

  function reveal() {
    els.forEach(function (el) {
      if (el.dataset.revealed === "1") return;
      el.dataset.revealed = "1";
      animateStatValue(el, Number(el.dataset.target || 0));
    });
  }

  if ("IntersectionObserver" in window && !statsReducedMotion()) {
    const io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) { reveal(); io.disconnect(); }
      });
    }, { threshold: 0.25 });
    io.observe(band);
  } else {
    reveal();
  }

  refreshPublicStats();
}

/* এডমিশন ব্যাচ ব্যানার — পাবলিক ফর্মে ব্যাচ সিলেক্ট নেই; যেখানে ভর্তি চালু
   আছে (admission_open_batch RPC) সেই ব্যাচ স্বয়ংক্রিয়ভাবে দেখানো ও ব্যবহৃত হয় */
async function refreshAdmissionBatchBanner() {
  const banner = document.getElementById("admissionBatchBanner");
  const textEl = document.getElementById("admissionBatchBannerText");
  if (!banner || !textEl) return;

  try {
    const data = await supabaseRpc("admission_open_batch");
    if (data && data.status === "open" && data.batch_name) {
      banner.className = "alert alert-success rounded-3 small mb-4 d-flex align-items-start gap-2";
      textEl.textContent = `এই মুহূর্তে ভর্তি চলছে — ব্যাচ: ${data.batch_name}। `;
      banner.hidden = false;
    } else {
      banner.className = "alert alert-warning rounded-3 small mb-4 d-flex align-items-start gap-2";
      textEl.textContent = "এই মুহূর্তে কোনো ব্যাচে ভর্তি চালু নেই। ভর্তি চালু হলে এখান থেকে সম্পন্ন করা যাবে।";
      banner.hidden = false;
    }
  } catch (err) {
    banner.hidden = true;
  }
}

function initAdmissionBatchBanner() {
  refreshAdmissionBatchBanner();
  document.querySelectorAll('[data-tab="admission"], [data-tab-target="admission"]').forEach(btn => {
    btn.addEventListener("click", () => refreshAdmissionBatchBanner());
  });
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
  initAdmissionRegIdAssist();
  initHadiyaAdmissionIdAssist();
  initFloatingAnnouncement();
  initBatchListModal();
  initModularFormSubmit();
  initPaymentMethodToggles();
  initHadiyaOpenButton();
  initRegistrationBatchBanner();
  initAdmissionBatchBanner();
  initPublicStats();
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
function applyFloatingAnnouncement(state) {
  const announcement = document.getElementById("floatingAnnouncement");
  const textEl = document.getElementById("floatingAnnouncementText");
  if (!announcement || !textEl) return;

  if (!state || announcement.dataset.closed === "1") {
    if (!state) announcement.classList.add("hidden");
    return;
  }
  renderClassStartText(textEl, state);
  announcement.classList.remove("hidden");
}

function initFloatingAnnouncement() {
  const announcement = document.getElementById("floatingAnnouncement");
  const closeButton = document.querySelector("[data-close-announcement]");

  if (!announcement || !closeButton) return;
  if (announcement.dataset.closed === "1") announcement.classList.add("hidden");

  closeButton.addEventListener("click", () => {
    announcement.dataset.closed = "1";
    announcement.classList.add("hidden");
  });
}

/* ---------------- Running-batch list modal (shared registration-modal design) ---------------- */
let lastBatchModalFocus = null;

function closeBatchListModal() {
  const host = document.getElementById("confirmHost");
  if (!host) return;
  host.classList.remove("open");
  host.textContent = "";
  document.body.classList.remove("modal-open");
  if (lastBatchModalFocus && typeof lastBatchModalFocus.focus === "function") {
    try { lastBatchModalFocus.focus(); } catch (e) {}
  }
  lastBatchModalFocus = null;
}

function openBatchListModal(names) {
  const host = document.getElementById("confirmHost");
  if (!host || !names || !names.length) return;
  lastBatchModalFocus = document.activeElement;

  host.textContent = "";
  host.classList.add("registration-backdrop");

  const card = document.createElement("div");
  card.className = "modal-card registration-modal";
  card.setAttribute("role", "dialog");
  card.setAttribute("aria-modal", "true");
  card.setAttribute("aria-labelledby", "batchListModalTitle");

  const closeX = document.createElement("button");
  closeX.type = "button";
  closeX.className = "modal-close";
  closeX.setAttribute("aria-label", "বন্ধ করুন");
  closeX.setAttribute("data-batch-modal-close", "");
  const closeIcon = document.createElement("i");
  closeIcon.className = "bi bi-x-lg";
  closeIcon.setAttribute("aria-hidden", "true");
  closeX.appendChild(closeIcon);

  const title = document.createElement("h3");
  title.id = "batchListModalTitle";
  title.textContent = "চলমান ব্যাচসমূহ";

  const form = document.createElement("div");
  form.className = "registration-modal-form";

  const body = document.createElement("div");
  body.className = "registration-modal-body";

  const list = document.createElement("ul");
  list.className = "batch-full-list";
  names.forEach(name => {
    const item = document.createElement("li");
    item.textContent = name;
    list.appendChild(item);
  });
  body.appendChild(list);

  const actions = document.createElement("div");
  actions.className = "modal-actions";
  const okBtn = document.createElement("button");
  okBtn.type = "button";
  okBtn.className = "btn btn-gradient-primary rounded-pill px-4 fw-bold text-white";
  okBtn.setAttribute("data-batch-modal-close", "");
  okBtn.textContent = "ঠিক আছে";
  actions.appendChild(okBtn);

  form.appendChild(body);
  form.appendChild(actions);
  card.appendChild(closeX);
  card.appendChild(title);
  card.appendChild(form);
  host.appendChild(card);

  host.classList.add("open");
  document.body.classList.add("modal-open");
  closeX.focus();
}

function initBatchListModal() {
  const host = document.getElementById("confirmHost");
  if (!host) return;
  host.addEventListener("click", e => {
    if (e.target === host) {
      closeBatchListModal();
      return;
    }
    if (e.target.closest && e.target.closest("[data-batch-modal-close]")) {
      closeBatchListModal();
    }
  });
  document.addEventListener("keydown", e => {
    if (e.key === "Escape" && host.classList.contains("open")) {
      e.preventDefault();
      closeBatchListModal();
    }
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

const activeFormSubmissions = new WeakSet();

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
   ২. রেফারেল আইডি লুকআপ — Supabase marketing_profiles থেকে
   ========================================================= */
let referralLookupTimer = null;
let referralLookupSequence = 0;
let lastReferrerName = "";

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
        lastReferrerName = "";
        setReferralStatus("", "");
        return;
      }
      setReferralStatus("যাচাই করা হচ্ছে...", "text-muted");
      referralLookupTimer = setTimeout(() => lookupReferral(val), 600);
      return;
    }

    clearTimeout(referralLookupTimer);

    if (!val) {
      lastReferrerName = "";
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
    const mkt = await supabaseRpc("lookup_marketing_referrer", { p_code: referralId }, 8000);
    if (requestSequence !== referralLookupSequence) return;
    if (mkt && mkt.found) {
      lastReferrerName = mkt.name || "";
      setReferralStatus(`✓ রেফারেন্সকারী: ${mkt.name}`, "text-success fw-semibold");
    } else {
      lastReferrerName = "";
      setReferralStatus("এই আইডি দিয়ে কোনো রেফারেল খুঁজে পাওয়া যায়নি।", "text-danger");
    }
  } catch (err) {
    // নেটওয়ার্ক/টাইমআউট সমস্যায় নীরবে থামা হয় — রেফারেল ফিল্ড ঐচ্ছিক
    lastReferrerName = "";
    setReferralStatus("", "");
  }
}

/* ---------------- Validation helpers ---------------- */
const phoneInputControllers = new Map();


function initInternationalPhoneInputs() {
  if (typeof window.intlTelInput !== "function") return;

  ["phone", "whatsapp"].forEach(id => {
    const input = document.getElementById(id);
    if (!input) return;

    const ctrl = PhoneInput.attach(input, {
      placeholderFallback: "ফোন নম্বর লিখুন",
      readyFallbackMs: 3000,
      readyOnReject: true,
      onReady: function () {
        if (!input.value.trim()) return;
        if (id === "phone") validatePhone();
        else validateWhatsapp({ silent: true });
      },
      onCountryChange: function () {
        if (!input.value.trim()) return;
        if (id === "phone") validatePhone();
        else validateWhatsapp({ silent: true });
      }
    });
    if (ctrl) phoneInputControllers.set(id, ctrl);
  });
}

function getInternationalPhoneValue(id) {
  const input = document.getElementById(id);
  const ctrl = phoneInputControllers.get(id);
  return PhoneInput.internationalValue(ctrl && ctrl.iti, input);
}

/* intl-tel-input এর নির্বাচিত দেশের ISO2 কোড (যেমন "bd" → "BD") —
   Supabase RPC-তে সংরক্ষণের জন্য "+8801712345678 BD"
   ক্যানোনিকাল ফরম্যাট তৈরিতে ব্যবহৃত হয় (RPC-তে সংরক্ষিত হয়)। */
function getPhoneCountryIso(id) {
  const ctrl = phoneInputControllers.get(id);
  return PhoneInput.countryIso(ctrl && ctrl.iti);
}

/* রেজিস্ট্রেশন ফর্মের ডাটা Supabase RPC (register_student) এর প্যারামিটার আকারে সাজায় */
function buildRegistrationPayload() {
  const fullNameInput = document.getElementById("fullName");
  const facebookInput = document.getElementById("facebook");
  const whatsappInput = document.getElementById("whatsapp");
  const institutionRadio = document.querySelector('input[name="institution"]:checked');
  const referralInput = document.getElementById("referralId");
  const refererInput = document.getElementById("referer");
  const whatsappValue = whatsappInput && whatsappInput.value.trim() ? getInternationalPhoneValue("whatsapp") : "";

  return {
    p_full_name: fullNameInput ? fullNameInput.value.trim() : "",
    p_phone: getInternationalPhoneValue("phone"),
    p_phone_country: getPhoneCountryIso("phone"),
    p_whatsapp: whatsappValue,
    p_whatsapp_country: whatsappValue ? getPhoneCountryIso("whatsapp") : "",
    p_facebook: facebookInput ? facebookInput.value.trim() : "",
    p_institution: institutionRadio ? institutionRadio.value : "",
    p_referral_id: (refererInput && refererInput.value.trim()) || (referralInput ? referralInput.value.trim() : "")
  };
}

function getPhoneErrorMessage(id) {
  const ctrl = phoneInputControllers.get(id);
  const iti = ctrl && ctrl.iti;
  const country = iti && typeof iti.getSelectedCountry === "function" ? iti.getSelectedCountry() : null;
  const countryName = country && country.name;
  return countryName
    ? `নির্বাচিত দেশ (${countryName}) অনুযায়ী সঠিক ফোন নাম্বার দিন।`
    : "নির্বাচিত দেশের সঠিক ফোন নাম্বার দিন।";
}
function setError(inputEl, msgEl, message) {
  if (msgEl) msgEl.textContent = message || "";
  if (!inputEl) return;
  inputEl.classList.toggle("is-invalid", !!message);
  inputEl.classList.toggle("is-valid", !message && inputEl.value.trim() !== "");
}

/* নাম শুধু বাংলা অক্ষরে — বাংলা ব্লক (U+0980–09E5, U+09F0–09FF), স্পেস ও . - ছাড়া
   অন্য কিছু (ইংরেজি অক্ষর/সংখ্যা, বাংলা সংখ্যা) থাকলে ভুল দেখানো হয় */
const BENGALI_NAME_REGEX = /^[\u0980-\u09E5\u09F0-\u09FF\s.\-]+$/;
const BENGALI_LETTER_REGEX = /[\u0980-\u09E5\u09F0-\u09FF]/;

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
  if (!BENGALI_LETTER_REGEX.test(val) || !BENGALI_NAME_REGEX.test(val)) {
    setError(input, err, "নাম শুধু বাংলা অক্ষরে লিখুন (ইংরেজি অক্ষর বা সংখ্যা নয়)।");
    return false;
  }
  setError(input, err, "");
  return true;
}

function validatePhone() {
  const input = document.getElementById("phone");
  const err = document.getElementById("err-phone");
  if (!input) return true;
  PhoneInput.prepare(input);
  const val = input.value.trim();
  const ctrl = phoneInputControllers.get("phone");
  const iti = ctrl && ctrl.iti;
  if (!val) {
    setError(input, err, "ফোন নাম্বার আবশ্যক।");
    return false;
  }
  if (iti && !PhoneInput.isValidNumber(iti, ctrl.ready, val)) {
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
  PhoneInput.prepare(input);
  const val = input.value.trim();
  const ctrl = phoneInputControllers.get("whatsapp");
  const iti = ctrl && ctrl.iti;
  if (!val) {
    setError(input, err, "");
    return true;
  }
  if (iti && !PhoneInput.isValidNumber(iti, ctrl.ready, val)) {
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
    if (!PhoneInput.FACEBOOK_URL_REGEX.test(val)) {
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
  const radios = document.querySelectorAll('input[name="institution"]');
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

function validateAdmissionPaymentMethod() {
  const radios = document.querySelectorAll('input[name="paymentMethod"]');
  const err = document.getElementById("err-paymentMethod");
  if (!radios.length) return true;
  const checked = Array.from(radios).some(r => r.checked);
  if (err) err.textContent = checked ? "" : "পেমেন্ট মাধ্যম নির্বাচন করুন।";
  return checked;
}

function validateAdmissionPaymentMethodName() {
  const selected = document.querySelector('input[name="paymentMethod"]:checked');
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

/* এডমিশন ফর্মে পেমেন্ট পাঠানো বিকাশ/অ্যাকাউন্ট নাম্বার যাচাই */
function validateAdmissionAccountNumber() {
  const input = document.getElementById("admissionAccountNumber");
  const err = document.getElementById("err-admissionAccountNumber");
  if (!input) return true;
  const val = PhoneInput.normalizeDigits(input.value.trim());
  if (!val) {
    setError(input, err, "যে নাম্বার থেকে টাকা পাঠিয়েছেন তা লিখুন।");
    return false;
  }
  if (!PhoneInput.BD_PHONE_REGEX.test(val)) {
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
  const val = Number(PhoneInput.normalizeDigits(input.value.trim()));
  if (!input.value.trim() || Number.isNaN(val) || val <= 0) {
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

/* মাসের তালিকায় “অন্য” বেছে নিলে Admission ID লাগে না — অন্য মাস হলে আবশ্যক */
function isHadiyaOtherMonth() {
  const sel = document.getElementById("hadiyaMonth");
  return !!sel && sel.value.trim() === "অন্য";
}

/* মাস “অন্য” হলে Admission ID-এর পুরো ফিল্ডটাই (label, input, hint, error) লুকিয়ে যায়,
   অন্য কোনো মাস হলে ফিল্ডটি আগের মতোই দেখায় ও আবশ্যক থাকে */
function updateHadiyaAdmissionRequired() {
  const field = document.getElementById("hadiyaAdmissionIdField");
  const req = document.getElementById("hadiyaAdmissionIdReq");
  const input = document.getElementById("hadiyaAdmissionId");
  const err = document.getElementById("err-hadiyaAdmissionId");
  const hint = document.getElementById("hadiyaAdmissionIdName");
  const other = isHadiyaOtherMonth();
  if (field) field.hidden = other;
  if (req) req.hidden = other;
  if (input) input.placeholder = "যেমন: IIM-ADM-0000001";
  if (other) {
    if (input) {
      input.value = "";
      input.classList.remove("is-valid", "is-invalid");
    }
    if (err) err.textContent = "";
    if (hint) {
      hint.textContent = "";
      hint.hidden = true;
    }
    hideHadiyaIdSuggestions();
  }
}

function validateHadiyaAdmissionId() {
  const input = document.getElementById("hadiyaAdmissionId");
  const err = document.getElementById("err-hadiyaAdmissionId");
  if (!input) return true;
  if (isHadiyaOtherMonth()) {
    if (err) err.textContent = "";
    input.classList.remove("is-invalid");
    if (!input.value.trim()) {
      input.classList.remove("is-valid");
      return true;
    }
  }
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
  const radios = document.querySelectorAll('input[name="hadiyaPaymentMethod"]');
  const err = document.getElementById("err-hadiyaPaymentMethod");
  if (!radios.length) return true;
  const checked = Array.from(radios).some(r => r.checked);
  if (err) err.textContent = checked ? "" : "পেমেন্ট মাধ্যম নির্বাচন করুন।";
  return checked;
}

function validateHadiyaPaymentMethodName() {
  const selected = document.querySelector('input[name="hadiyaPaymentMethod"]:checked');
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

/* হাদিয়া ফর্মে পেমেন্ট পাঠানো বিকাশ/অ্যাকাউন্ট নাম্বার যাচাই */
function validateHadiyaAccountNumber() {
  const input = document.getElementById("hadiyaAccountNumber");
  const err = document.getElementById("err-hadiyaAccountNumber");
  if (!input) return true;
  const val = PhoneInput.normalizeDigits(input.value.trim());
  if (!val) {
    setError(input, err, "যে নাম্বার থেকে টাকা পাঠিয়েছেন তা লিখুন।");
    return false;
  }
  if (!PhoneInput.BD_PHONE_REGEX.test(val)) {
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
  const val = Number(PhoneInput.normalizeDigits(input.value.trim()));
  if (!input.value.trim() || Number.isNaN(val) || val <= 0) {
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
  const radios = document.querySelectorAll('input[name="institution"]');

  const admissionRegId = document.getElementById("registrationIdAdmission");
  const admissionAccountNumber = document.getElementById("admissionAccountNumber");
  const admissionAmount = document.getElementById("admissionAmount");
  const admissionOpinion = document.getElementById("admissionOpinion");
  const paymentRadios = document.querySelectorAll('input[name="paymentMethod"]');
  const paymentInput = document.getElementById("paymentMethodName");

  const hadiyaAdmissionId = document.getElementById("hadiyaAdmissionId");
  const hadiyaMonth = document.getElementById("hadiyaMonth");
  const hadiyaPaymentRadios = document.querySelectorAll('input[name="hadiyaPaymentMethod"]');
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
  if (admissionAccountNumber) admissionAccountNumber.addEventListener("blur", validateAdmissionAccountNumber);
  if (admissionAmount) {
    admissionAmount.addEventListener("input", () => { admissionAmount.value = PhoneInput.normalizeDigits(admissionAmount.value); });
    admissionAmount.addEventListener("blur", validateAdmissionAmount);
  }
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
  if (hadiyaMonth) {
    hadiyaMonth.addEventListener("change", () => {
      validateHadiyaMonth();
      updateHadiyaAdmissionRequired();
      validateHadiyaAdmissionId();
    });
    updateHadiyaAdmissionRequired();
  }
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
  if (hadiyaAmount) {
    hadiyaAmount.addEventListener("input", () => { hadiyaAmount.value = PhoneInput.normalizeDigits(hadiyaAmount.value); });
    hadiyaAmount.addEventListener("blur", validateHadiyaAmount);
  }
  if (hadiyaOpinion) hadiyaOpinion.addEventListener("blur", validateHadiyaOpinion);
}

/* ---------------- "অন্য" পেমেন্ট মাধ্যম নির্বাচনে নাম ফিল্ড টগল ---------------- */
function initPaymentMethodToggles() {
  const paymentRadios = document.querySelectorAll('input[name="paymentMethod"]');
  const paymentNameWrapper = document.getElementById('paymentMethodNameWrapper');
  const paymentNameInput = document.getElementById('paymentMethodName');
  const hadiyaPaymentRadios = document.querySelectorAll('input[name="hadiyaPaymentMethod"]');
  const hadiyaPaymentNameWrapper = document.getElementById('hadiyaPaymentMethodNameWrapper');
  const hadiyaPaymentNameInput = document.getElementById('hadiyaPaymentMethodName');

  function togglePaymentNameField() {
    const selected = document.querySelector('input[name="paymentMethod"]:checked');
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
    const selected = document.querySelector('input[name="hadiyaPaymentMethod"]:checked');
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
   ২.১ রেজিস্ট্রেশন আইডি ব্রাউজারে সংরক্ষণ + এডমিশন ফর্মে সাজেশন
   ---------------------------------------------------------
   ল্যান্ডিং ফর্মে রেজিস্ট্রেশন সফল হলে তৈরি হওয়া Registration ID ও
   নাম localStorage-এ সংরক্ষিত থাকে। এডমিশন ফর্মের Registration ID ইনপুটে:
   • এই ব্রাউজার থেকে একটি মাত্র রেজিস্ট্রেশন থাকলে আইডিটি সরাসরি বসে যায়
   • এক বা একাধিক থাকলে ইনপুট ফোকাস করলে নিচে ছোট তালিকায় সব আইডি ও
     নাম সাজেস্ট হয় — সিলেক্ট করলে ইনপুটে শুধু আইডিটি বসে
   ========================================================= */
const IIM_REG_STORAGE_KEY = "iim_registrations";

function getSavedRegistrations() {
  try {
    const parsed = JSON.parse(localStorage.getItem(IIM_REG_STORAGE_KEY) || "[]");
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(r => r && r.regId);
  } catch (err) {
    return [];
  }
}

function saveRegistrationToBrowser(regId, fullName) {
  if (!regId) return;
  try {
    const list = getSavedRegistrations().filter(r => r.regId !== regId);
    list.unshift({ regId: regId, name: fullName || "", savedAt: new Date().toISOString() });
    localStorage.setItem(IIM_REG_STORAGE_KEY, JSON.stringify(list.slice(0, 20)));
  } catch (err) {
    /* localStorage না থাকলে (প্রাইভেট মোড ইত্যাদি) নীরবে বাদ — ফর্ম ব্যাহত হয় না */
  }
}

/* এডমিশন ফর্মে একটি মাত্র সংরক্ষিত রেজিস্ট্রেশন থাকলে সরাসরি আইডি বসায় */
function applyAdmissionRegIdPrefill() {
  const input = document.getElementById("registrationIdAdmission");
  if (!input) return;
  const saved = getSavedRegistrations();
  if (!input.value.trim() && saved.length === 1) input.value = saved[0].regId;
  updateAdmissionRegIdName();
}

/* ইনপুটের আইডি সংরক্ষিত তালিকায় থাকলে ইনপুটের নিচে নাম দেখায় */
function updateAdmissionRegIdName() {
  const input = document.getElementById("registrationIdAdmission");
  const hint = document.getElementById("registrationIdAdmissionName");
  if (!input || !hint) return;
  const value = input.value.trim().toUpperCase();
  const match = value
    ? getSavedRegistrations().find(r => String(r.regId).toUpperCase() === value)
    : null;
  const name = match && match.name ? match.name : "";
  hint.textContent = name ? "নাম: " + name : "";
  hint.hidden = !name;
}

let regIdSuggestBox = null;

function hideRegIdSuggestions() {
  if (regIdSuggestBox) regIdSuggestBox.hidden = true;
}

function showRegIdSuggestions() {
  if (!regIdSuggestBox) return;
  const saved = getSavedRegistrations();
  if (saved.length < 1) {
    regIdSuggestBox.hidden = true;
    return;
  }
  regIdSuggestBox.textContent = "";
  saved.forEach(item => {
    const option = document.createElement("button");
    option.type = "button";
    option.className = "reg-id-suggest-item";
    option.setAttribute("role", "option");
    const idEl = document.createElement("b");
    idEl.textContent = item.regId;
    option.appendChild(idEl);
    if (item.name) {
      const nameEl = document.createElement("span");
      nameEl.className = "reg-id-suggest-name";
      nameEl.textContent = item.name;
      option.appendChild(nameEl);
    }
    const fill = () => {
      const regInput = document.getElementById("registrationIdAdmission");
      if (!regInput) return;
      regInput.value = item.regId;
      hideRegIdSuggestions();
      updateAdmissionRegIdName();
      validateAdmissionRegistrationId();
    };
    /* pointerdown-এ সিলেক্ট — input-এর blur আটকে যায়, তালিকা মুছে যাওয়ার আগেই ক্লিক কাজ করে */
    option.addEventListener("pointerdown", (e) => { e.preventDefault(); fill(); });
    option.addEventListener("click", fill);
    regIdSuggestBox.appendChild(option);
  });
  regIdSuggestBox.hidden = false;
}

function initAdmissionRegIdAssist() {
  const input = document.getElementById("registrationIdAdmission");
  if (!input) return;
  applyAdmissionRegIdPrefill();
  if (!input.dataset.regNameBound) {
    input.dataset.regNameBound = "1";
    input.addEventListener("input", updateAdmissionRegIdName);
    input.addEventListener("change", updateAdmissionRegIdName);
  }
  if (regIdSuggestBox) return;
  if (getSavedRegistrations().length < 1) return;

  const wrap = input.parentElement;
  if (!wrap) return;
  wrap.classList.add("position-relative");

  regIdSuggestBox = document.createElement("div");
  regIdSuggestBox.className = "reg-id-suggest shadow-sm";
  regIdSuggestBox.hidden = true;
  regIdSuggestBox.setAttribute("role", "listbox");
  regIdSuggestBox.setAttribute("aria-label", "সংরক্ষিত রেজিস্ট্রেশন আইডি");
  wrap.appendChild(regIdSuggestBox);

  input.addEventListener("focus", showRegIdSuggestions);
  input.addEventListener("blur", () => { setTimeout(hideRegIdSuggestions, 150); });
  input.addEventListener("keydown", (e) => { if (e.key === "Escape") hideRegIdSuggestions(); });
  document.addEventListener("click", (e) => {
    if (regIdSuggestBox && !regIdSuggestBox.hidden && !wrap.contains(e.target)) hideRegIdSuggestions();
  });
}

/* =========================================================
   ২.২ এডমিশন আইডি ব্রাউজারে সংরক্ষণ + হাদিয়া ফর্মে সাজেশন
   ---------------------------------------------------------
   এডমিশন সফল হলে তৈরি হওয়া Admission ID ও নাম localStorage-এ সংরক্ষিত থাকে।
   হাদিয়া ফর্মের Admission ID ইনপুটে:
   • এই ব্রাউজার থেকে একটি মাত্র এডমিশন থাকলে আইডিটি সরাসরি বসে যায়
   • এক বা একাধিক থাকলে ইনপুট ফোকাস করলে নিচে ছোট তালিকায় সব Admission ID ও
     নাম সাজেস্ট হয় — সিলেক্ট করলে ইনপুটে শুধু আইডিটি বসে
   ========================================================= */
const IIM_ADM_STORAGE_KEY = "iim_admissions";

function getSavedAdmissions() {
  try {
    const parsed = JSON.parse(localStorage.getItem(IIM_ADM_STORAGE_KEY) || "[]");
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(a => a && a.admissionId);
  } catch (err) {
    return [];
  }
}

function saveAdmissionToBrowser(admissionId, fullName) {
  if (!admissionId) return;
  try {
    const list = getSavedAdmissions().filter(a => a.admissionId !== admissionId);
    list.unshift({ admissionId: admissionId, name: fullName || "", savedAt: new Date().toISOString() });
    localStorage.setItem(IIM_ADM_STORAGE_KEY, JSON.stringify(list.slice(0, 20)));
  } catch (err) {
    /* localStorage না থাকলে (প্রাইভেট মোড ইত্যাদি) নীরবে বাদ — ফর্ম ব্যাহত হয় না */
  }
}

/* হাদিয়া ফর্মে একটি মাত্র সংরক্ষিত এডমিশন থাকলে সরাসরি আইডি বসায় */
function applyHadiyaAdmissionIdPrefill() {
  const input = document.getElementById("hadiyaAdmissionId");
  if (!input) return;
  const saved = getSavedAdmissions();
  if (!input.value.trim() && saved.length === 1) input.value = saved[0].admissionId;
  updateHadiyaAdmissionIdName();
}

/* ইনপুটের Admission ID সংরক্ষিত তালিকায় থাকলে ইনপুটের নিচে নাম দেখায় */
function updateHadiyaAdmissionIdName() {
  const input = document.getElementById("hadiyaAdmissionId");
  const hint = document.getElementById("hadiyaAdmissionIdName");
  if (!input || !hint) return;
  const value = input.value.trim().toUpperCase();
  const match = value
    ? getSavedAdmissions().find(a => String(a.admissionId).toUpperCase() === value)
    : null;
  const name = match && match.name ? match.name : "";
  hint.textContent = name ? "নাম: " + name : "";
  hint.hidden = !name;
}

let hadiyaIdSuggestBox = null;

function hideHadiyaIdSuggestions() {
  if (hadiyaIdSuggestBox) hadiyaIdSuggestBox.hidden = true;
}

function showHadiyaIdSuggestions() {
  if (!hadiyaIdSuggestBox) return;
  const saved = getSavedAdmissions();
  if (saved.length < 1) {
    hadiyaIdSuggestBox.hidden = true;
    return;
  }
  hadiyaIdSuggestBox.textContent = "";
  saved.forEach(item => {
    const option = document.createElement("button");
    option.type = "button";
    option.className = "reg-id-suggest-item";
    option.setAttribute("role", "option");
    const idEl = document.createElement("b");
    idEl.textContent = item.admissionId;
    option.appendChild(idEl);
    if (item.name) {
      const nameEl = document.createElement("span");
      nameEl.className = "reg-id-suggest-name";
      nameEl.textContent = item.name;
      option.appendChild(nameEl);
    }
    const fill = () => {
      const idInput = document.getElementById("hadiyaAdmissionId");
      if (!idInput) return;
      idInput.value = item.admissionId;
      hideHadiyaIdSuggestions();
      updateHadiyaAdmissionIdName();
      validateHadiyaAdmissionId();
    };
    option.addEventListener("pointerdown", (e) => { e.preventDefault(); fill(); });
    option.addEventListener("click", fill);
    hadiyaIdSuggestBox.appendChild(option);
  });
  hadiyaIdSuggestBox.hidden = false;
}

function initHadiyaAdmissionIdAssist() {
  const input = document.getElementById("hadiyaAdmissionId");
  if (!input) return;
  applyHadiyaAdmissionIdPrefill();
  if (!input.dataset.regNameBound) {
    input.dataset.regNameBound = "1";
    input.addEventListener("input", updateHadiyaAdmissionIdName);
    input.addEventListener("change", updateHadiyaAdmissionIdName);
  }
  if (hadiyaIdSuggestBox) return;
  if (getSavedAdmissions().length < 1) return;

  const wrap = input.parentElement;
  if (!wrap) return;
  wrap.classList.add("position-relative");

  hadiyaIdSuggestBox = document.createElement("div");
  hadiyaIdSuggestBox.className = "reg-id-suggest shadow-sm";
  hadiyaIdSuggestBox.hidden = true;
  hadiyaIdSuggestBox.setAttribute("role", "listbox");
  hadiyaIdSuggestBox.setAttribute("aria-label", "সংরক্ষিত Admission আইডি");
  wrap.appendChild(hadiyaIdSuggestBox);

  input.addEventListener("focus", showHadiyaIdSuggestions);
  input.addEventListener("blur", () => { setTimeout(hideHadiyaIdSuggestions, 150); });
  input.addEventListener("keydown", (e) => { if (e.key === "Escape") hideHadiyaIdSuggestions(); });
  document.addEventListener("click", (e) => {
    if (hadiyaIdSuggestBox && !hadiyaIdSuggestBox.hidden && !wrap.contains(e.target)) hideHadiyaIdSuggestions();
  });

  document.querySelectorAll('[data-tab="hadiya"], [data-tab-target="hadiya"]').forEach(btn => {
    btn.addEventListener("click", () => applyHadiyaAdmissionIdPrefill());
  });
}

/* =========================================================
   ৩. মডুলার সাবমিট হ্যান্ডলার — সব ফর্ম Supabase RPC-তে যায়
   রেজিস্ট্রেশন → register_student; এডমিশন → register_admission;
   হাদিয়া → register_hadiya
   ========================================================= */
function initModularFormSubmit() {
  const forms = document.querySelectorAll(".iim-form");
  forms.forEach(form => {
    form.addEventListener("submit", (e) => handleModularSubmit(e, form));
  });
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

/* ---------------- আগে রেজিস্ট্রেশন থাকলে ব্যাচ মাইগ্রেশন ----------------
   register_student ডুপ্লিকেট পেলে status:'exists' ফেরত দেয়। ভিন্ন ব্যাচে
   আগের রেজিস্ট্রেশন/ভর্তি আবেদন থাকলে এখানে মাইগ্রেশনের বাটন দেখানো হয়;
   সঠিক Registration ID + ফোন মিললে migrate_my_registration সেটি বর্তমান
   রেজিস্ট্রেশন-চালু ব্যাচে নিয়ে যায়। */
let pendingRegMigration = null;
let regMigrateBound = false;

function hideRegMigrateBox() {
  const box = document.getElementById("regMigrateBox");
  const text = document.getElementById("regMigrateText");
  const btn = document.getElementById("regMigrateBtn");
  if (text) text.textContent = "";
  if (btn) { btn.hidden = true; btn.disabled = false; }
  if (box) box.hidden = true;
  pendingRegMigration = null;
}

function showRegExists(form, data) {
  const box = document.getElementById("regMigrateBox");
  const text = document.getElementById("regMigrateText");
  const btn = document.getElementById("regMigrateBtn");
  const message = (data && data.message) || "আপনি আগেই রেজিস্ট্রেশন করেছেন।";
  pendingRegMigration = (data && data.can_migrate && data.regId) ? data : null;
  if (!box || !text || !btn) {
    showFormError(form, message);
    return;
  }
  text.textContent = message;
  btn.hidden = !pendingRegMigration;
  btn.disabled = false;
  btn.textContent = "ব্যাচ মাইগ্রেশন করুন";
  if (!regMigrateBound) {
    btn.addEventListener("click", function () { runRegMigration(); });
    regMigrateBound = true;
  }
  box.hidden = false;
  box.scrollIntoView({ behavior: "smooth", block: "center" });
}

async function runRegMigration() {
  const data = pendingRegMigration;
  const form = document.getElementById("regForm");
  const btn = document.getElementById("regMigrateBtn");
  if (!data || !data.regId) return;
  const payload = buildRegistrationPayload();
  if (btn) { btn.disabled = true; btn.textContent = "মাইগ্রেশন হচ্ছে…"; }
  try {
    const res = await supabaseRpc("migrate_my_registration", {
      p_reg_id: data.regId,
      p_phone: payload.p_phone,
      p_phone_country: payload.p_phone_country
    });
    if (!res || res.status !== "success") {
      throw new Error((res && res.message) || "ব্যাচ মাইগ্রেশন করা যায়নি।");
    }
    hideRegMigrateBox();
    if (form) clearFormError(form);
    const newRegId = res.regId || data.regId;
    showSuccess(newRegId, "successOverlay", "regIdDisplay", "");
    renderRegistrationGroupLinks(res);
    const desc = document.getElementById("successDesc");
    const linksBox = document.getElementById("regGroupLinks");
    if (desc) {
      const hasLinks = linksBox && linksBox.children.length > 0;
      desc.textContent = (res.message || "ব্যাচ মাইগ্রেশন সফল হয়েছে।")
        + (hasLinks ? " ক্লাসের সময়সূচি ও লিংক পেতে নিচের গ্রুপে যুক্ত হন।" : "");
    }
    const fullNameInput = document.getElementById("fullName");
    saveRegistrationToBrowser(newRegId, fullNameInput ? fullNameInput.value.trim() : "");
    initAdmissionRegIdAssist();
    if (form) {
      form.reset();
      form.querySelectorAll(".is-valid, .is-invalid").forEach(el => el.classList.remove("is-valid", "is-invalid"));
      phoneInputControllers.forEach(ctrl => {
        try { if (ctrl.iti && typeof ctrl.iti.setNumber === "function") ctrl.iti.setNumber(""); } catch (e) { /* ignore */ }
      });
      setReferralStatus("", "");
    }
  } catch (err) {
    if (form) showFormError(form, (err && err.message) || "ব্যাচ মাইগ্রেশন করা যায়নি।");
    if (btn) { btn.disabled = false; btn.textContent = "ব্যাচ মাইগ্রেশন করুন"; }
  }
}

/* ---------------- Cloudflare Turnstile CAPTCHA ---------------- */
function getTurnstileToken(form) {
  const input = form ? form.querySelector('[name="cf-turnstile-response"]') : null;
  return input && typeof input.value === "string" ? input.value.trim() : "";
}

function setTurnstileError(form, msg) {
  if (!form) return;
  const wrap = form.querySelector(".cf-turnstile-wrap");
  if (!wrap) return;
  const err = wrap.querySelector(".cf-turnstile-err");
  wrap.classList.toggle("has-error", !!msg);
  if (err) {
    err.textContent = msg || "";
    err.hidden = !msg;
  }
  if (msg) {
    const widget = wrap.querySelector(".cf-turnstile");
    if (widget && widget.scrollIntoView) widget.scrollIntoView({ behavior: "smooth", block: "center" });
  }
}

function resetTurnstile(form) {
  if (!form) return;
  setTurnstileError(form, "");
  try {
    const widget = form.querySelector(".cf-turnstile");
    if (widget && window.turnstile && typeof window.turnstile.reset === "function") {
      window.turnstile.reset(widget);
    }
  } catch (e) { /* Turnstile না থাকলে চুপচাপ */ }
}

/* Turnstile টোকেন পাওয়া গেলে আগের CAPTCHA এরর সাফ */
function iimTurnstileOk() {
  document.querySelectorAll(".cf-turnstile-wrap.has-error").forEach(function (wrap) {
    wrap.classList.remove("has-error");
    const err = wrap.querySelector(".cf-turnstile-err");
    if (err) { err.textContent = ""; err.hidden = true; }
  });
}
function iimTurnstileReset() {
  iimTurnstileOk();
}
window.iimTurnstileOk = iimTurnstileOk;
window.iimTurnstileReset = iimTurnstileReset;

async function handleModularSubmit(e, form) {
  e.preventDefault();
  if (!form || activeFormSubmissions.has(form)) return;
  activeFormSubmissions.add(form);
  clearFormError(form);
  if (form.id === "regForm") hideRegMigrateBox();

  const formType = form.dataset.formType
    || (form.id === "regForm" ? "registration" : form.id === "admissionForm" ? "admission" : form.id === "hadiyaForm" ? "hadiya" : "");

  if (form.id === "regForm") {
    await Promise.allSettled([...phoneInputControllers.values()]
      .map(ctrl => ctrl.iti && ctrl.iti.promise)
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
      activeFormSubmissions.delete(form);
      return;
    }

  }

  if (form.id === "admissionForm") {
    const isRegistrationIdValid = validateAdmissionRegistrationId();
    const isPaymentMethodValid = validateAdmissionPaymentMethod();
    const isPaymentMethodNameValid = validateAdmissionPaymentMethodName();
    const isAccountNumberValid = validateAdmissionAccountNumber();
    const isAmountValid = validateAdmissionAmount();
    const isOpinionValid = validateAdmissionOpinion();
    const allValid = isRegistrationIdValid && isPaymentMethodValid
      && isPaymentMethodNameValid && isAccountNumberValid && isAmountValid && isOpinionValid;

    if (!allValid) {
      const firstInvalid = form.querySelector(".is-invalid, .error-msg:not(:empty)");
      if (firstInvalid) firstInvalid.scrollIntoView({ behavior: "smooth", block: "center" });
      activeFormSubmissions.delete(form);
      return;
    }

    const accountInput = document.getElementById("admissionAccountNumber");
    if (accountInput) accountInput.value = PhoneInput.normalizeDigits(accountInput.value.trim());
  }

  if (form.id === "hadiyaForm") {
    const isAdmissionIdValid = validateHadiyaAdmissionId();
    const isMonthValid = validateHadiyaMonth();
    const isPaymentMethodValid = validateHadiyaPaymentMethod();
    const isPaymentMethodNameValid = validateHadiyaPaymentMethodName();
    const isAccountNumberValid = validateHadiyaAccountNumber();
    const isAmountValid = validateHadiyaAmount();
    const isOpinionValid = validateHadiyaOpinion();
    const allValid = isAdmissionIdValid && isMonthValid && isPaymentMethodValid
      && isPaymentMethodNameValid && isAccountNumberValid && isAmountValid && isOpinionValid;

    if (!allValid) {
      const firstInvalid = form.querySelector(".is-invalid, .error-msg:not(:empty)");
      if (firstInvalid) firstInvalid.scrollIntoView({ behavior: "smooth", block: "center" });
      activeFormSubmissions.delete(form);
      return;
    }

    const accountInput = document.getElementById("hadiyaAccountNumber");
    if (accountInput) accountInput.value = PhoneInput.normalizeDigits(accountInput.value.trim());
  }

  /* CAPTCHA যাচাই — টোকেন না থাকলে সাবমিট হবে না (আগের ফিল্ড ভ্যালিডেশন অপরিবর্তিত) */
  const turnstileToken = getTurnstileToken(form);
  if (!turnstileToken) {
    setTurnstileError(form, "অনুগ্রহ করে CAPTCHA যাচাই সম্পন্ন করুন — এরপর আবার সাবমিট করুন।");
    activeFormSubmissions.delete(form);
    return;
  }
  setTurnstileError(form, "");

  const submitBtn = form.querySelector('button[type="submit"]');
  const spinner = submitBtn ? submitBtn.querySelector(".btn-spinner") : null;

  if (submitBtn) submitBtn.disabled = true;
  if (spinner) spinner.classList.remove("d-none");

  const successOverlayId = form.dataset.successId || "successOverlay";
  const displayId = form.dataset.displayId || "regIdDisplay";

  try {
    let result;
    if (formType === "registration" || form.id === "regForm") {
      const regPayload = buildRegistrationPayload();
      regPayload.p_turnstile_token = turnstileToken;
      result = await supabaseRpc("register_student", regPayload);
    } else if (formType === "admission" || form.id === "admissionForm") {
      const admPayload = buildAdmissionPayload();
      admPayload.p_turnstile_token = turnstileToken;
      result = await supabaseRpc("register_admission", admPayload);
    } else if (formType === "hadiya" || form.id === "hadiyaForm") {
      const hadiyaPayload = buildHadiyaPayload();
      hadiyaPayload.p_turnstile_token = turnstileToken;
      result = await supabaseRpc("register_hadiya", hadiyaPayload);
    } else {
      throw new Error("অজানা ফর্মের ধরন।");
    }

    if (result && result.status === "success") {
      const idValue = result.regId || result.admissionId || result.hadiyaId || "";
      const referrerName = formType === "registration"
        ? lastReferrerName
        : (result.referrerName || "");
      showSuccess(idValue, successOverlayId, displayId, referrerName);
      /* রেজিস্ট্রেশন আইডি ও নাম ব্রাউজারে সংরক্ষণ — এডমিশন ফর্মে সাজেস্ট করতে */
      if (formType === "registration" && result.regId) {
        renderRegistrationGroupLinks(result);
        const fullNameInput = document.getElementById("fullName");
        saveRegistrationToBrowser(result.regId, fullNameInput ? fullNameInput.value.trim() : "");
        initAdmissionRegIdAssist();
      }
      /* এডমিশন আইডি ব্রাউজারে সংরক্ষণ — হাদিয়া ফর্মে সাজেস্ট/প্রিফিল করতে */
      if (formType === "admission" && result.admissionId) {
        renderAdmissionGroupLinks(result);
        const regInput = document.getElementById("registrationIdAdmission");
        const regId = String(result.regId || (regInput ? regInput.value.trim() : "")).toUpperCase();
        const savedReg = getSavedRegistrations().find(r => String(r.regId).toUpperCase() === regId);
        saveAdmissionToBrowser(result.admissionId, savedReg ? savedReg.name : "");
        initHadiyaAdmissionIdAssist();
        applyHadiyaAdmissionIdPrefill();
      }
      if (formType === "hadiya" && result.hadiyaId) {
        renderHadiyaGroupLinks(result);
      }
      lastReferrerName = "";
      form.reset();

      phoneInputControllers.forEach(ctrl => {
        try { if (ctrl.iti && typeof ctrl.iti.setNumber === "function") ctrl.iti.setNumber(""); } catch (e) { /* ignore */ }
      });

      form.querySelectorAll(".is-valid, .is-invalid").forEach(el => el.classList.remove("is-valid", "is-invalid"));
      // পেমেন্ট মাধ্যম "অন্য" ফিল্ডগুলো রিসেট এর পর আবার লুকিয়ে দেয়া
      initPaymentMethodToggles();
      setReferralStatus("", "");
    } else if (result && result.status === "exists") {
      showRegExists(form, result);
    } else {
      showFormError(form, (result && result.message) || "একটি সমস্যা হয়েছে, দয়া করে আবার চেষ্টা করুন।");
    }
  } catch (err) {
    showFormError(form, (err && err.message) || "সার্ভারের সাথে সংযোগ করা যায়নি। ইন্টারনেট সংযোগ পরীক্ষা করে আবার চেষ্টা করুন।");
  } finally {
    if (submitBtn) submitBtn.disabled = false;
    if (spinner) spinner.classList.add("d-none");
    resetTurnstile(form);
    activeFormSubmissions.delete(form);
  }
}

/* এডমিশন ফর্মের ডাটা → register_admission RPC পেলোড */
function buildAdmissionPayload() {
  const selectedPay = document.querySelector('input[name="paymentMethod"]:checked');
  const paymentNameEl = document.getElementById("paymentMethodName");
  const accountEl = document.getElementById("admissionAccountNumber");
  const trxEl = document.getElementById("trxId");
  const amountEl = document.getElementById("admissionAmount");
  const opinionEl = document.getElementById("admissionOpinion");
  const regIdEl = document.getElementById("registrationIdAdmission");
  return {
    p_reg_id: regIdEl ? regIdEl.value.trim() : "",
    p_payment_method: selectedPay ? selectedPay.value : "",
    p_payment_method_name: paymentNameEl ? paymentNameEl.value.trim() : "",
    p_account_number: accountEl ? PhoneInput.normalizeDigits(accountEl.value.trim()) : "",
    p_trx_id: trxEl ? trxEl.value.trim() : "",
    p_amount: amountEl ? (Number(PhoneInput.normalizeDigits(amountEl.value)) || 0) : 0,
    p_opinion: opinionEl ? opinionEl.value.trim() : ""
  };
}

/* হাদিয়া ফর্মের ডাটা → register_hadiya RPC পেলোড (ব্যাচ backend-এ Admission ID থেকে নির্ধারিত হয়) */
function buildHadiyaPayload() {
  const selectedPay = document.querySelector('input[name="hadiyaPaymentMethod"]:checked');
  const paymentNameEl = document.getElementById("hadiyaPaymentMethodName");
  const accountEl = document.getElementById("hadiyaAccountNumber");
  const trxEl = document.getElementById("hadiyaTrxId");
  const amountEl = document.getElementById("hadiyaAmount");
  const opinionEl = document.getElementById("hadiyaOpinion");
  const admissionEl = document.getElementById("hadiyaAdmissionId");
  const monthEl = document.getElementById("hadiyaMonth");
  return {
    p_admission_id: admissionEl ? admissionEl.value.trim() : "",
    p_month: monthEl ? monthEl.value.trim() : "",
    p_payment_method: selectedPay ? selectedPay.value : "",
    p_payment_method_name: paymentNameEl ? paymentNameEl.value.trim() : "",
    p_account_number: accountEl ? PhoneInput.normalizeDigits(accountEl.value.trim()) : "",
    p_trx_id: trxEl ? trxEl.value.trim() : "",
    p_amount: amountEl ? (Number(PhoneInput.normalizeDigits(amountEl.value)) || 0) : 0,
    p_opinion: opinionEl ? opinionEl.value.trim() : ""
  };
}

/* সাকসেস ওভারলে (রেজিস্ট্রেশন/ভর্তি) — ব্যাচের WhatsApp / Messenger গ্রুপ লিংক
   থাকলে বাটন দেখানো হয়; কোনো লিংক না থাকলে কোনো বাটন দেখানো হয় না */
function isHttpUrl(u) {
  return typeof u === "string" && /^https?:\/\/[^\s]+$/i.test(u.trim());
}

function renderSuccessGroupLinks(boxId, descId, result, baseDesc) {
  const box = document.getElementById(boxId);
  const desc = document.getElementById(descId);
  if (!box) return;
  box.textContent = "";

  const wa = result && isHttpUrl(result.whatsapp_group_link) ? result.whatsapp_group_link.trim() : "";
  const ms = result && isHttpUrl(result.messenger_group_link) ? result.messenger_group_link.trim() : "";

  function addBtn(href, cls, iconCls, label) {
    const a = document.createElement("a");
    a.href = href;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    a.className = "btn " + cls + " rounded-pill py-2 fw-bold flex-fill d-flex flex-column align-items-center justify-content-center gap-1 text-wrap";
    a.setAttribute("aria-label", label);
    a.title = label;
    const i = document.createElement("i");
    i.className = iconCls + " fs-4";
    i.setAttribute("aria-hidden", "true");
    a.appendChild(i);
    const t = document.createElement("span");
    t.className = "small lh-1";
    t.textContent = label;
    a.appendChild(t);
    box.appendChild(a);
  }

  if (ms) addBtn(ms, "success-group-link messenger", "bi bi-messenger", "Messenger");
  if (wa) addBtn(wa, "success-group-link whatsapp", "bi bi-whatsapp", "WhatsApp");

  const hasLinks = box.children.length > 0;
  box.hidden = !hasLinks;
  if (desc) {
    desc.textContent = baseDesc;
  }
}

function renderRegistrationGroupLinks(result) {
  renderSuccessGroupLinks(
    "regGroupLinks", "successDesc", result,
    "আপনার রেজিস্ট্রেশন সফলভাবে সম্পন্ন হয়েছে।"
  );
}

function renderAdmissionGroupLinks(result) {
  renderSuccessGroupLinks(
    "admissionGroupLinks", "admissionSuccessDesc", result,
    "আপনার Admission ID সফলভাবে তৈরি হয়েছে। নিচের আইডিটি সংরক্ষণ করুন।"
  );
}

function renderHadiyaGroupLinks(result) {
  renderSuccessGroupLinks(
    "hadiyaGroupLinks", "hadiyaSuccessDesc", result,
    "আপনার হাদিয়ার তথ্য রেকর্ড হয়েছে। আপনার দেয়া সকল তথ্য যাচাই কররে হাদিয়া রিসিভ করা হবে, আপনি চাইলে নিচের আইডি গ্রুপে দিয়ে আইটির মাধ্যমে যাচাই করে নিতে পারেন।"
  );
  const wrap = document.getElementById("hadiyaGroupLinksWrap");
  const box = document.getElementById("hadiyaGroupLinks");
  if (wrap && box) wrap.hidden = box.hidden;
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

  /* অ্যানিমেটেড সাকসেস আইকন — প্রতিবার ওভারলে খুললেই অ্যানিমেশন নতুন করে চলে */
  const anim = overlay ? overlay.querySelector(".success-anim") : null;
  if (anim) {
    anim.classList.remove("play");
    void anim.offsetWidth;
    anim.classList.add("play");
  }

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
    const copyBtn = overlay.querySelector(".success-copy-id");
    if (copyBtn) {
      copyBtn.onclick = () => {
        const val = idValue || "";
        if (!val) return;
        const done = () => {
          const original = copyBtn.innerHTML;
          copyBtn.textContent = "কপি হয়েছে ✓";
          setTimeout(() => { copyBtn.innerHTML = original; }, 1800);
        };
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(val).then(done).catch(() => fallbackCopy(val, done));
        } else {
          fallbackCopy(val, done);
        }
      };
    }
    if (closeBtn) {
      setTimeout(() => closeBtn.focus({ preventScroll: true }), 0);
    }
  }
}

function fallbackCopy(text, done) {
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    document.execCommand("copy");
    document.body.removeChild(ta);
    if (done) done();
  } catch (e) {}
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