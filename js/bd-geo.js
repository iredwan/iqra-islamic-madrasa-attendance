/* =========================================================
   বাংলাদেশের জেলা ও উপজেলা ড্রপডাউন (শেয়ার্ড, রিইউজেবল)
   ডাটা: jsDelivr — iredwan/bd-geo-data@v1.0.0
     • districts_bn_complete.json  → { content: [{ identifier, data }] }
     • upazila_thana.json          → { content: [{ identifier, data, districtIdentifier }] }
   ব্যবহার:
     BDGeo.initPair(districtSel, upazilaSel, { district, upazila })
       → জেলা সিলেক্ট ভরে, নির্বাচিত জেলার উপজেলা তালিকা বসায় ও
         জেলা বদলালে উপজেলা আপডেট করে। Promise রিটার্ন করে।
     BDGeo.load() → cached Promise<{ districts, upazilasByDistrict }>
   ========================================================= */
(function (global) {
  'use strict';
  if (global.BDGeo) return;

  var DISTRICTS_URL = 'https://cdn.jsdelivr.net/gh/iredwan/bd-geo-data@v1.0.0/districts_bn_complete.json';
  var UPAZILAS_URL = 'https://cdn.jsdelivr.net/gh/iredwan/bd-geo-data@v1.0.0/upazila_thana.json';
  var DISTRICTS_INTEGRITY = 'sha384-8AmyAsvuCXn+ghW7sQ13bIZgv+yeNbiUTuEwQU544VmaDX//yEAjJQMh3YsCbAF4';
  var UPAZILAS_INTEGRITY = 'sha384-u8riL5f5BMOZ2+rbAbu3pOTYsRXcueoZfZIeIDDj/Hxq19dmH4vsXQLc67oMEATd';
  var PLACEHOLDER_DISTRICT = 'জেলা নির্বাচন করুন';
  var PLACEHOLDER_UPAZILA = 'উপজেলা নির্বাচন করুন';

  var cachePromise = null;

  function fetchJson(url, integrity) {
    return fetch(url, { integrity:integrity }).then(function (res) {
      if (!res.ok) throw new Error('তালিকা আনতে ব্যর্থ (' + res.status + ')');
      return res.json();
    });
  }

  function load() {
    if (cachePromise) return cachePromise;
    cachePromise = Promise.all([
      fetchJson(DISTRICTS_URL, DISTRICTS_INTEGRITY),
      fetchJson(UPAZILAS_URL, UPAZILAS_INTEGRITY)
    ]).then(function (arr) {
      var dContent = arr[0] && Array.isArray(arr[0].content) ? arr[0].content : [];
      var uContent = arr[1] && Array.isArray(arr[1].content) ? arr[1].content : [];
      var districts = dContent
        .filter(function (d) { return d && d.identifier && d.data; })
        .map(function (d) { return { id: String(d.identifier), name: String(d.data).trim() }; })
        .sort(function (a, b) { return a.name.localeCompare(b.name, 'bn'); });
      var upazilasByDistrict = {};
      uContent.forEach(function (u) {
        if (!u || !u.data || !u.districtIdentifier) return;
        var did = String(u.districtIdentifier);
        if (!upazilasByDistrict[did]) upazilasByDistrict[did] = [];
        var name = String(u.data).trim();
        if (upazilasByDistrict[did].indexOf(name) === -1) upazilasByDistrict[did].push(name);
      });
      Object.keys(upazilasByDistrict).forEach(function (did) {
        upazilasByDistrict[did].sort(function (a, b) { return a.localeCompare(b, 'bn'); });
      });
      return { districts: districts, upazilasByDistrict: upazilasByDistrict };
    }).catch(function (err) {
      cachePromise = null;
      throw err;
    });
    return cachePromise;
  }

  function clearSelect(sel) {
    while (sel.firstChild) sel.removeChild(sel.firstChild);
  }
  function addOption(sel, value, text) {
    var opt = document.createElement('option');
    opt.value = value;
    opt.textContent = text;
    sel.appendChild(opt);
    return opt;
  }
  function districtIdByName(data, name) {
    name = String(name || '').trim();
    if (!name) return '';
    for (var i = 0; i < data.districts.length; i++) {
      if (data.districts[i].name === name) return data.districts[i].id;
    }
    return '';
  }

  function fillUpazilas(data, districtSel, upazilaSel, selectedUpazila) {
    clearSelect(upazilaSel);
    addOption(upazilaSel, '', PLACEHOLDER_UPAZILA);
    var name = districtSel.value;
    var did = '';
    if (name) {
      var opt = districtSel.options[districtSel.selectedIndex];
      did = opt ? (opt.getAttribute('data-id') || '') : '';
      if (!did) did = districtIdByName(data, name);
    }
    var list = did && data.upazilasByDistrict[did] ? data.upazilasByDistrict[did].slice() : [];
    var wantUpazila = String(selectedUpazila || '').trim();
    if (wantUpazila && list.indexOf(wantUpazila) === -1) list.push(wantUpazila);
    list.forEach(function (u) { addOption(upazilaSel, u, u); });
    upazilaSel.disabled = !name;
    if (wantUpazila) upazilaSel.value = wantUpazila;
  }

  function initPair(districtSel, upazilaSel, opts) {
    opts = opts || {};
    if (!districtSel || !upazilaSel) return Promise.resolve();
    return load().then(function (data) {
      var selDistrict = String(opts.district || '').trim();
      var selUpazila = String(opts.upazila || '').trim();
      clearSelect(districtSel);
      addOption(districtSel, '', PLACEHOLDER_DISTRICT);
      var known = false;
      data.districts.forEach(function (d) {
        var opt = addOption(districtSel, d.name, d.name);
        opt.setAttribute('data-id', d.id);
        if (d.name === selDistrict) known = true;
      });
      if (selDistrict && !known) {
        // পুরনো/তালিকার বাইরের মান হলেও নষ্ট না করে দেখানো
        var legacy = addOption(districtSel, selDistrict, selDistrict + ' (পুরনো)');
        legacy.setAttribute('data-id', '');
      }
      districtSel.value = selDistrict || '';
      fillUpazilas(data, districtSel, upazilaSel, selUpazila);
      if (!districtSel.dataset.bdGeoBound) {
        districtSel.dataset.bdGeoBound = '1';
        districtSel.addEventListener('change', function () {
          fillUpazilas(data, districtSel, upazilaSel, '');
        });
      }
      return data;
    });
  }

  /* =========================================================
     পুনঃব্যবহারযোগ্য সার্চ-অ্যান্ড-সিলেক্ট কম্বোবক্স
     ---------------------------------------------------------
     BDGeo.searchSelect({ label, placeholder, value, disabled, onChange })
       → { el, input, getValue(), setValue(v), setOptions([...]), setDisabled(bool) }
     BDGeo.searchPair({ district, upazila, onChange })
       → { district, upazila, ready: Promise, getDistrict(), getUpazila() }
     স্টাইল একবার স্বয়ংক্রিয়ভাবে <style> হিসেবে যোগ হয় — যেকোনো পেজে
     (ড্যাশবোর্ড বা পাবলিক ফর্ম) শুধু js/bd-geo.js লোড করলেই চলে।
     ========================================================= */
  var STYLE_ID = 'bdgeo-search-style';
  var styleInjected = false;
  function ensureStyles() {
    if (styleInjected || typeof document === 'undefined' || !document.head) return;
    if (document.getElementById(STYLE_ID)) { styleInjected = true; return; }
    var css = [
      '.bdgeo-select{position:relative}',
      '.bdgeo-control{position:relative}',
      '.bdgeo-input{width:100%;min-height:50px;padding:0 40px 0 14px;border:1.5px solid var(--line);border-radius:12px;background:var(--surface-2);color:var(--ink);font:inherit;font-size:1rem}',
      '.bdgeo-input::placeholder{color:var(--ink-soft);opacity:.8}',
      '.bdgeo-input:focus{outline:none;border-color:var(--brand);box-shadow:0 0 0 3px var(--brand-soft)}',
      '.bdgeo-input:disabled{opacity:.6;cursor:not-allowed}',
      '.bdgeo-caret{position:absolute;right:16px;top:50%;width:8px;height:8px;border-right:2.5px solid var(--ink-soft);border-bottom:2.5px solid var(--ink-soft);transform:translateY(-70%) rotate(45deg);pointer-events:none}',
      '.bdgeo-list{margin-top:4px;max-height:200px;overflow-y:auto;overscroll-behavior:contain;background:var(--surface);border:1px solid var(--line);border-radius:12px;box-shadow:var(--shadow);padding:4px}',
      '.bdgeo-list[hidden]{display:none}',
      '.bdgeo-opt{display:block;width:100%;text-align:left;border:0;background:transparent;color:var(--ink);padding:9px 10px;border-radius:8px;font:inherit;font-size:.92rem;cursor:pointer}',
      '.bdgeo-opt:hover,.bdgeo-opt.active{background:var(--brand-soft);color:var(--brand)}',
      '.bdgeo-opt.on{font-weight:700;color:var(--brand)}',
      '.bdgeo-empty{padding:9px 10px;color:var(--ink-soft);font-size:.88rem}'
    ].join('\n');
    var style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = css;
    document.head.appendChild(style);
    styleInjected = true;
  }

  function searchSelect(opts) {
    opts = opts || {};
    ensureStyles();
    var input = document.createElement('input');
    input.type = 'text';
    input.className = 'bdgeo-input';
    input.autocomplete = 'off';
    input.placeholder = opts.placeholder || '';
    input.setAttribute('aria-label', opts.label || opts.placeholder || '');
    input.setAttribute('role', 'combobox');
    input.setAttribute('aria-autocomplete', 'list');
    input.setAttribute('aria-expanded', 'false');
    var caret = document.createElement('span');
    caret.className = 'bdgeo-caret';
    caret.setAttribute('aria-hidden', 'true');
    var list = document.createElement('div');
    list.className = 'bdgeo-list';
    list.setAttribute('role', 'listbox');
    list.hidden = true;
    var control = document.createElement('div');
    control.className = 'bdgeo-control';
    control.appendChild(input);
    control.appendChild(caret);
    var wrap = document.createElement('div');
    wrap.className = 'bdgeo-select';
    wrap.appendChild(control);
    wrap.appendChild(list);

    var options = [];
    var current = '';
    var disabled = false;
    var isOpen = false;
    var filtered = [];
    var active = -1;
    function norm(v) { return String(v || '').trim().toLowerCase(); }
    function close() {
      isOpen = false; list.hidden = true; active = -1;
      input.setAttribute('aria-expanded', 'false');
    }
    function render(q) {
      var nq = norm(q);
      filtered = options.filter(function (name) { return !nq || norm(name).indexOf(nq) !== -1; });
      list.textContent = '';
      if (!filtered.length) {
        var empty = document.createElement('div');
        empty.className = 'bdgeo-empty';
        empty.textContent = opts.emptyText || 'কোনো ফলাফল নেই';
        list.appendChild(empty);
        return;
      }
      filtered.forEach(function (name, idx) {
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'bdgeo-opt' + (name === current ? ' on' : '') + (idx === active ? ' active' : '');
        btn.setAttribute('role', 'option');
        btn.textContent = name;
        btn.addEventListener('pointerdown', function (e) { e.preventDefault(); choose(name); });
        list.appendChild(btn);
      });
    }
    function openList(q) {
      if (disabled) return;
      isOpen = true; list.hidden = false;
      input.setAttribute('aria-expanded', 'true');
      render(q);
    }
    function choose(name) {
      current = name || '';
      input.value = current;
      close();
      if (opts.onChange) opts.onChange(current);
    }
    input.addEventListener('focus', function () {
      if (disabled) return;
      if (opts.clearOnFocus) input.value = '';
      else input.select();
      openList('');
    });
    input.addEventListener('click', function () {
      if (disabled || isOpen) return;
      if (opts.clearOnFocus) input.value = '';
      openList('');
    });
    input.addEventListener('input', function () {
      var text = input.value;
      current = '';
      openList(text);
      var match = options.filter(function (name) { return norm(name) === norm(text); })[0];
      if (match) current = match;
      if (opts.onChange) opts.onChange(current);
    });
    input.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        if (!isOpen) openList(input.value);
        if (filtered.length) { active = Math.min(active + 1, filtered.length - 1); render(input.value); }
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        if (filtered.length) { active = Math.max(active - 1, 0); render(input.value); }
      } else if (e.key === 'Enter') {
        if (isOpen) {
          e.preventDefault();
          var pick = filtered[active >= 0 ? active : 0];
          if (pick) choose(pick);
        }
      } else if (e.key === 'Escape') {
        close();
      }
    });
    input.addEventListener('blur', function () {
      setTimeout(function () {
        if (!isOpen) return;
        var text = input.value.trim();
        var match = options.filter(function (name) { return norm(name) === norm(text); })[0];
        if (match) {
          if (match !== current) { current = match; if (opts.onChange) opts.onChange(current); }
          input.value = match;
        } else if (current) {
          input.value = current;
        }
        close();
      }, 120);
    });
    if (opts.value) {
      current = String(opts.value);
      input.value = current;
      if (options.indexOf(current) === -1) options.push(current);
    }
    if (opts.disabled) {
      disabled = true;
      input.disabled = true;
    }
    return {
      el: wrap,
      input: input,
      setOptions: function (names) {
        options = (names || []).slice();
        if (current && options.indexOf(current) === -1) options.push(current);
        if (isOpen) render(input.value);
      },
      setValue: function (v) {
        current = String(v || '');
        input.value = current;
        if (current && options.indexOf(current) === -1) options.push(current);
      },
      getValue: function () { return current; },
      setDisabled: function (flag) {
        disabled = !!flag;
        input.disabled = disabled;
        if (disabled) close();
      }
    };
  }

  function searchPair(opts) {
    opts = opts || {};
    var initialDistrict = String(opts.district || '');
    var initialUpazila = String(opts.upazila || '');
    var data = null;
    var readyFlag = false;

    var districtComp = searchSelect({
      label: opts.districtLabel || 'জেলা',
      placeholder: opts.districtPlaceholder || 'জেলা খুঁজে নির্বাচন করুন',
      value: initialDistrict,
      onChange: function (val) {
        applyDistrict(val, '');
        if (opts.onChange) opts.onChange({ district: val, upazila: upazilaComp.getValue() });
      }
    });
    var upazilaComp = searchSelect({
      label: opts.upazilaLabel || 'উপজেলা',
      placeholder: opts.upazilaPlaceholder || 'উপজেলা খুঁজে নির্বাচন করুন',
      value: initialUpazila,
      disabled: !initialDistrict,
      onChange: function (val) {
        if (opts.onChange) opts.onChange({ district: districtComp.getValue(), upazila: val });
      }
    });

    function applyDistrict(districtName, selectedUpazila) {
      var list = [];
      if (data) {
        var did = districtIdByName(data, districtName);
        if (did && data.upazilasByDistrict[did]) list = data.upazilasByDistrict[did].slice();
        if (districtName && districtName === initialDistrict && initialUpazila && list.indexOf(initialUpazila) === -1) {
          list.push(initialUpazila);
        }
      } else if (districtName === initialDistrict && initialUpazila) {
        list.push(initialUpazila);
      }
      upazilaComp.setOptions(list);
      upazilaComp.setDisabled(!districtName);
      upazilaComp.setValue(selectedUpazila || '');
    }

    var ready = load().then(function (d) {
      data = d;
      districtComp.setOptions(d.districts.map(function (x) { return x.name; }));
      districtComp.setValue(opts.district || '');
      applyDistrict(opts.district || '', opts.upazila || '');
      readyFlag = true;
      return pair;
    });
    ready.catch(function () {});
    var pair = {
      district: districtComp,
      upazila: upazilaComp,
      ready: ready,
      isReady: function () { return readyFlag; },
      getDistrict: function () { return districtComp.getValue(); },
      getUpazila: function () { return upazilaComp.getValue(); }
    };
    return pair;
  }

  global.BDGeo = {
    load: load,
    initPair: initPair,
    districtIdByName: districtIdByName,
    searchSelect: searchSelect,
    searchPair: searchPair
  };
})(window);
