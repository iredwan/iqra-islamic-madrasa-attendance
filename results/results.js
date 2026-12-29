(function () {
  'use strict';

  /* কেন্দ্রীয় কনফিগ: ../js/config.js (window.IIM_SUPABASE_CONFIG) */
  var CONFIG = window.IIM_SUPABASE_CONFIG || { url: '', key: '' };
  var calc = window.IqraResultCalc;
  var sb = window.supabase.createClient(CONFIG.url, CONFIG.key);
  var BN = ['০','১','২','৩','৪','৫','৬','৭','৮','৯'];
  function bn(value) { return calc.bnDigits(value); }
  function h(tag, props) {
    var el = document.createElement(tag);
    props = props || {};
    Object.keys(props).forEach(function (key) {
      var value = props[key];
      if (value == null || value === false) return;
      if (key === 'text') el.textContent = value;
      else if (key === 'class') el.className = value;
      else if (key.slice(0, 2) === 'on' && typeof value === 'function') el.addEventListener(key.slice(2), value);
      else el.setAttribute(key, value === true ? '' : value);
    });
    for (var i = 2; i < arguments.length; i++) {
      var child = arguments[i];
      if (Array.isArray(child)) child.forEach(function (item) { if (item) el.appendChild(item); });
      else if (child) el.appendChild(child);
    }
    return el;
  }
  function skeleton() {
    var body = document.getElementById('resultBody');
    body.textContent = '';
    for (var i = 0; i < 5; i++) body.appendChild(h('tr', { class:'skeleton-row' }, h('td', { colspan:'7' }, h('span', { class:'skeleton-line' }))));
  }

  var current = null;
  var selector = document.getElementById('examSelector');
  var searchInput = document.getElementById('searchInput');

  async function loadList() {
    var response = await sb.rpc('list_published_result_sheets');
    if (response.error) throw response.error;
    return response.data || [];
  }

  async function loadExam(slug) {
    skeleton();
    var response = await sb.rpc('get_published_result', { p_slug:slug });
    if (response.error) throw response.error;
    if (!response.data) {
      renderEmpty('এই পরীক্ষার প্রকাশিত ফলাফল পাওয়া যায়নি।');
      return;
    }
    current = response.data;
    render(current);
  }

  function renderEmpty(message) {
    document.getElementById('examTitle').textContent = 'কোনো প্রকাশিত ফলাফল নেই';
    document.getElementById('examMeta').textContent = '';
    document.getElementById('publicStats').textContent = '';
    document.getElementById('podium').textContent = '';
    document.getElementById('resultBody').textContent = '';
    document.getElementById('emptyState').hidden = false;
    document.getElementById('emptyState').textContent = message;
  }

  function formatDate(value) {
    if (!value) return '—';
    var parts = String(value).split('-');
    return parts.length === 3 ? bn(parts[2]) + '/' + bn(parts[1]) + '/' + bn(parts[0]) : bn(value);
  }

  function ordinal(rank) {
    var labels = {1:'১ম',2:'২য়',3:'৩য়'};
    return labels[rank] || bn(rank) + 'তম';
  }

  function rankBadge(rank) {
    var className = rank <= 3 ? ' rank-' + rank : '';
    var badge = h('span', { class:'rank-badge' + className, text:ordinal(rank) });
    return badge;
  }

  function renderStats(rows) {
    var ranked = rows.filter(function (row) { return !row.pending && !row.absent && row.total != null; });
    var totals = ranked.map(function (row) { return Number(row.total); });
    var max = totals.length ? Math.max.apply(Math, totals) : null;
    var avg = totals.length ? totals.reduce(function (sum, value) { return sum + value; }, 0) / totals.length : null;
    var stats = document.getElementById('publicStats');
    stats.textContent = '';
    stats.appendChild(h('div', { class:'stat-card' }, h('b', { text:max == null ? '—' : bn(max) }), h('span', { text:'সর্বোচ্চ' })));
    stats.appendChild(h('div', { class:'stat-card' }, h('b', { text:avg == null ? '—' : bn(avg.toFixed(1).replace(/\.0$/,'')) }), h('span', { text:'গড় নম্বর' })));
    stats.appendChild(h('div', { class:'stat-card' }, h('b', { text:bn(ranked.length) }), h('span', { text:'মোট শিক্ষার্থী' })));
  }

  function renderPodium(rows) {
    var podium = document.getElementById('podium');
    podium.textContent = '';
    var top = rows.filter(function (row) { return row.rank != null && row.rank <= 3; }).sort(function (a, b) { return a.rank - b.rank; });
    top.forEach(function (row) {
      var card = h('article', { class:'podium-card p-' + row.rank },
        h('p', { class:'podium-rank', text:ordinal(row.rank) + ' স্থান' }),
        h('h3', { class:'podium-name', text:row.name }),
        h('p', { class:'podium-score', text:bn(row.total) + ' নম্বর' }),
        h('div', { class:'podium-pedestal', 'aria-hidden':'true', text:bn(row.rank) }));
      podium.appendChild(card);
    });
  }

  function progressBar(label, got, max, className) {
    var percent = max > 0 ? Math.max(0, Math.min(100, (got / max) * 100)) : 0;
    var bar = h('div', { class:'progress-row ' + (className || '') },
      h('div', { class:'progress-label' }, h('span', { text:label }), h('b', { text:bn(got) + '/' + bn(max) })),
      h('div', { class:'progress-track', role:'progressbar', 'aria-label':label, 'aria-valuemin':'0', 'aria-valuemax':String(max), 'aria-valuenow':String(got) }, h('i')));
    bar.querySelector('i').style.width = percent + '%';
    return bar;
  }

  function openDetail(row) {
    document.getElementById('detailTitle').textContent = row.name;
    var body = document.getElementById('detailBody');
    body.textContent = '';
    body.appendChild(progressBar('উপস্থিতি', row.attendance_got, row.attendance_total, 'attendance'));
    body.appendChild(progressBar('পড়া আদায়', row.reading_got, row.reading_total, 'reading'));
    if (row.behavior == null) {
      body.appendChild(h('div', { class:'progress-row' }, h('div', { class:'progress-label' }, h('span', { text:'আচরণ' }), h('b', { text:'—' }))));
    } else {
      body.appendChild(progressBar('আচরণ', row.behavior, row.behavior_max, 'behavior'));
    }
    if (row.absent) {
      body.appendChild(h('div', { class:'progress-row' }, h('div', { class:'progress-label' }, h('span', { text:'মৌখিক' }), h('b', { text:'অনুপস্থিত' }))));
    } else {
      body.appendChild(progressBar('মৌখিক', row.oral, row.oral_max, 'oral'));
    }
    var backdrop = document.getElementById('detailBackdrop');
    backdrop.hidden = false;
    document.getElementById('detailClose').focus();
  }

  function closeDetail() {
    document.getElementById('detailBackdrop').hidden = true;
  }

  function renderTable(rows) {
    var body = document.getElementById('resultBody');
    body.textContent = '';
    rows.forEach(function (row) {
      var tr = h('tr', { 'data-name':row.name });
      tr.appendChild(h('th', { scope:'row', text:row.name }));
      tr.appendChild(h('td', { 'data-label':'উপস্থিতি', text:row.pending ? '—' : bn(row.attendance_got) + '/' + bn(row.attendance_total) }));
      tr.appendChild(h('td', { 'data-label':'পড়া আদায়', text:row.pending ? '—' : bn(row.reading_got) + '/' + bn(row.reading_total) }));
      tr.appendChild(h('td', { 'data-label':'আচরণ', text:row.pending || row.behavior == null ? '—' : bn(row.behavior) }));
      tr.appendChild(h('td', { 'data-label':'মৌখিক', text:row.absent ? 'অনুপস্থিত' : (row.pending ? '—' : bn(row.oral)) }));
      tr.appendChild(h('td', { class:'c-total', 'data-label':'মোট', text:row.pending ? 'অপেক্ষমাণ' : bn(row.total) }));
      tr.appendChild(h('td', { class:'c-rank', 'data-label':'প্রাপ্ত স্থান' },
        row.absent ? h('span', { class:'rank-badge absent', text:'অনুপস্থিত' })
          : row.pending ? h('span', { class:'rank-badge pending', text:'অপেক্ষমাণ' })
          : rankBadge(row.rank)));
      tr.tabIndex = 0;
      tr.addEventListener('click', function () { openDetail(row); });
      tr.addEventListener('keydown', function (event) { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); openDetail(row); } });
      body.appendChild(tr);
    });
  }

  function setupSearch(rows) {
    searchInput.value = '';
    searchInput.oninput = function () {
      var query = searchInput.value.trim().toLowerCase();
      var visible = 0;
      Array.from(document.querySelectorAll('#resultBody tr')).forEach(function (row) {
        var match = !query || row.getAttribute('data-name').toLowerCase().indexOf(query) !== -1;
        row.hidden = !match;
        if (match) visible++;
      });
      document.getElementById('emptyState').hidden = visible !== 0;
    };
  }

  function render(result) {
    document.title = result.name + ' | ফলাফল | ইক্বরা ইসলামিক মাদরাসা';
    document.getElementById('examTitle').textContent = result.name;
    document.getElementById('examMeta').textContent = 'তারিখ: ' + formatDate(result.start_date) + ' — ' + formatDate(result.end_date);
    var rows = (result.rows || []).filter(function (row) { return !row.pending; }).concat((result.rows || []).filter(function (row) { return row.pending; }));
    var ranked = rows.filter(function (row) { return !row.pending; }).sort(function (a, b) { return (a.rank || 999) - (b.rank || 999); });
    var pending = rows.filter(function (row) { return row.pending; });
    var display = ranked.concat(pending);
    renderStats(result.rows || []);
    renderPodium(ranked);
    renderTable(display);
    setupSearch(display);
  }

  document.getElementById('printBtn').addEventListener('click', function () { window.print(); });
  document.getElementById('detailClose').addEventListener('click', closeDetail);
  document.getElementById('detailBackdrop').addEventListener('click', function (event) { if (event.target === event.currentTarget) closeDetail(); });
  document.addEventListener('keydown', function (event) { if (event.key === 'Escape') closeDetail(); });
  selector.addEventListener('change', function () {
    var url = new URL(window.location.href);
    url.searchParams.set('exam', selector.value);
    window.history.replaceState({}, '', url.pathname + '?' + url.searchParams.toString());
    loadExam(selector.value).catch(function (error) { renderEmpty(error.message || 'ফলাফল লোড করা যায়নি।'); });
  });

  loadList().then(function (list) {
    if (!list.length) { renderEmpty('এখনো কোনো প্রকাশিত পরীক্ষা নেই।'); return; }
    selector.textContent = '';
    list.forEach(function (item) {
      var option = h('option', { value:item.slug, text:item.name });
      selector.appendChild(option);
    });
    var query = new URL(window.location.href).searchParams.get('exam');
    var selected = list.some(function (item) { return item.slug === query; }) ? query : list[0].slug;
    selector.value = selected;
    return loadExam(selected);
  }).catch(function (error) { renderEmpty(error.message || 'ফলাফল লো드 করা যায়নি।'); });
})();
