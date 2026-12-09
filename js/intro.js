/* =========================================================
   App-open logo intro engine — css/base/intro.css এর .stage
   সেশনে প্রথম প্রবেশে একবার চলে; html.intro-seen থাকলে স্কিপ।
   স্ট্যাটিক পেজে (#app নেই — ল্যান্ডিং/ফলাফল) এনিমেশন শেষে নিজেই
   সরে যায়; অ্যাপ পেজে js/main.js কনটেন্ট রেডি হলে IIMIntro.dismiss()
   কল করে কনটেন্টের ওপর ফেড-আউট করে।
   ========================================================= */
(function () {
  'use strict';

  var stage = document.getElementById('iimIntro');
  var wrap = document.getElementById('iimWrap');
  var cv = document.getElementById('iimFx');
  var cx = cv ? cv.getContext('2d') : null;

  var raf = 0, timers = [];

  function stop() {
    if (stop.done) return;
    stop.done = true;
    if (stage) {
      stage.classList.add('out');
      timers.push(setTimeout(function () { if (stage.parentNode) stage.parentNode.removeChild(stage); }, 650));
    }
    if (raf) cancelAnimationFrame(raf);
    timers.forEach(clearTimeout);
    timers = [];
    try { window.removeEventListener('resize', size); } catch (e) {}
    try { window.removeEventListener('pointermove', onMove); } catch (e) {}
  }
  window.IIMIntro = { dismiss: stop };

  if (!stage || !cx || !wrap) return;

  var seen = false;
  try {
    seen = document.documentElement.classList.contains('intro-seen') ||
      sessionStorage.getItem('iim.intro') === '1';
  } catch (e) {}
  if (seen) {
    if (stage.parentNode) stage.parentNode.removeChild(stage);
    return;
  }
  /* প্রিমিয়াম ইন্ট্রো এই মুহূর্তেই শুরু হচ্ছে — স্টেজ দেখান ও সাথে সাথে
     চিহ্ন বসান, যেন এরপরের প্রতিটি রিলোডে সাধারণ লোডিং স্প্ল্যাশ দেখায়। */
  stage.classList.add('on');
  try { sessionStorage.setItem('iim.intro', '1'); } catch (e) {}

  var reduce = false;
  try { reduce = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) {}

  var AUTO = !document.getElementById('app');   /* স্ট্যাটিক পেজ: এনিমেশন শেষে নিজেই সরে যায় */
  var ENTRANCE_MS = 3400;

  /* ---------- কণা ইঞ্জিন (ডেমো থেকে) ---------- */
  var W, H, D, P = [], t0 = 0, burst = false, tx = 0, ty = 0, rx = 0, ry = 0, px = null, py = null;
  function size() {
    D = Math.min(window.devicePixelRatio || 1, 1.5);
    W = cv.width = window.innerWidth * D;
    H = cv.height = window.innerHeight * D;
  }
  function onMove(e) { px = e.clientX / window.innerWidth - .5; py = e.clientY / window.innerHeight - .5; }
  window.addEventListener('resize', size);
  window.addEventListener('pointermove', onMove);
  size();

  var spr = document.createElement('canvas');
  spr.width = spr.height = 32;
  var light = false, mq = null;
  try { mq = window.matchMedia('(prefers-color-scheme: light)'); } catch (e) {}
  function theme() {
    light = !!(mq && mq.matches);
    var g = spr.getContext('2d'), gr = g.createRadialGradient(16, 16, 0, 16, 16, 16);
    if (light) {
      gr.addColorStop(0, 'rgba(15,140,205,.95)');
      gr.addColorStop(.35, 'rgba(20,170,225,.4)');
      gr.addColorStop(1, 'rgba(20,170,225,0)');
    } else {
      gr.addColorStop(0, 'rgba(200,250,255,1)');
      gr.addColorStop(.3, 'rgba(60,220,255,.55)');
      gr.addColorStop(1, 'rgba(16,223,255,0)');
    }
    g.clearRect(0, 0, 32, 32);
    g.fillStyle = gr;
    g.fillRect(0, 0, 32, 32);
  }
  theme();
  if (mq && mq.addEventListener) mq.addEventListener('change', theme);

  function mk(b) {
    var z = .3 + Math.random() * .9, a = Math.random() * 6.283, s = b ? (1.5 + Math.random() * 6) * D : 0;
    return {
      x: b ? W / 2 : Math.random() * W,
      y: b ? H / 2 : Math.random() * H,
      vx: Math.cos(a) * s,
      vy: b ? Math.sin(a) * s : -(.15 + z * .4) * D,
      r: (1 + z * 3) * D * (b ? .6 : 1),
      l: 1,
      d: b ? .01 + Math.random() * .012 : 0,
      a: b ? .9 : .15 + z * .35,
      ph: Math.random() * 6
    };
  }
  function reset() {
    P = [];
    for (var i = 0; i < 40; i++) P.push(mk(false));
    burst = false;
  }
  function loop(now) {
    if (stop.done) return;
    var t = (now - t0) / 1000;
    cx.clearRect(0, 0, W, H);
    if (t > .3 && !burst) { burst = true; for (var i = 0; i < 70; i++) P.push(mk(true)); }
    cx.globalCompositeOperation = light ? 'source-over' : 'lighter';
    P = P.filter(function (p) { return p.l > 0; });
    for (var j = 0; j < P.length; j++) {
      var p = P[j];
      p.x += p.vx; p.y += p.vy;
      if (p.d) { p.vx *= .96; p.vy *= .96; }
      p.l -= p.d;
      var tw = p.d ? 1 : .7 + .3 * Math.sin(t * 1.5 + p.ph);
      cx.globalAlpha = p.a * Math.max(p.l, 0) * tw * Math.min(1, t / .3);
      var s = p.r * 6;
      cx.drawImage(spr, p.x - s / 2, p.y - s / 2, s, s);
      if (!p.d && p.y < -20) p.y = H + 20;
    }
    var k = Math.min(1, Math.max(0, (t - .5) / 1.5));
    tx = (px === null ? Math.cos(t * .6) * .35 : px) * 7 * k;
    ty = (py === null ? Math.sin(t * .8) * .35 : py) * -7 * k;
    rx += (ty - rx) * .06;
    ry += (tx - ry) * .06;
    wrap.style.transform = 'rotateX(' + rx.toFixed(2) + 'deg) rotateY(' + ry.toFixed(2) + 'deg)';
    raf = requestAnimationFrame(loop);
  }
  function play() {
    reset();
    t0 = performance.now();
    raf = requestAnimationFrame(loop);
  }

  if (reduce) {
    timers.push(setTimeout(stop, 500));
  } else {
    play();
    if (AUTO) timers.push(setTimeout(stop, ENTRANCE_MS + 400));
    else timers.push(setTimeout(stop, 9000));   /* main.js ব্যর্থ হলেও স্টেজ আটকে থাকবে না */
  }
})();
