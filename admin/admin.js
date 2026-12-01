(function(){
  'use strict';
  if (window.top !== window.self) return; /* inside another page's frame: do nothing (see theme.js) */
  /* Where the visit counter (Cloudflare Worker in _analytics/) runs. */
  var PROD_API = 'https://eaindray-stats.medcard-api.workers.dev';
  var LOCAL = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
  var API = LOCAL ? 'http://127.0.0.1:8787' : PROD_API;
  var READY = LOCAL || PROD_API.indexOf('SUBDOMAIN') < 0;

  var HOUR = 3600000, DAY = 24 * HOUR, TZ = 7 * HOUR;
  var KEY = 'ea-admin-key', RANGE = 'ea-admin-range', NOTRACK = 'ea-notrack';
  var RANGES = { today: 'yesterday', '7d': 'the 7 days before', '30d': 'the 30 days before', '90d': 'the 90 days before', '12m': 'the year before' };
  var LANG_NAMES = { en: 'English', th: 'ไทย · Thai', 'zh-Hans': '简体中文 · Chinese', nan: '台語 · Hokkien', de: 'Deutsch · German' };
  var SECTIONS = ['CareMind card', 'Experience', 'Projects', 'Awards', 'Certificates', 'Skills', 'Beyond the code', 'Contact'];
  var EVENTS = {
    cv: 'Opened the CV', email: 'Clicked "Email me"', copy: 'Copied the email address', linkedin: 'Opened LinkedIn',
    github: 'Opened GitHub', video: 'Played a video', cert: 'Opened a certificate', photo: 'Opened a photo',
    lang: 'Switched language', theme: 'Switched light / dark', outbound: 'Other outside links'
  };
  var DEVICES = { desktop: ['Desktop', 'var(--data-1)'], mobile: ['Phone', 'var(--data-2)'], tablet: ['Tablet', 'var(--data-3)'] };
  var ICONS = {
    desktop: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/></svg>',
    mobile: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="7" y="2" width="10" height="20" rx="2"/><path d="M11 18h2"/></svg>',
    tablet: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="2" width="16" height="20" rx="2"/><path d="M11 18h2"/></svg>'
  };

  var $ = function(id){ return document.getElementById(id); };
  var NF = new Intl.NumberFormat('en');
  var regions = null; try { regions = new Intl.DisplayNames(['en'], { type: 'region' }); } catch (e) {}
  var REL = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });
  var CLOCK = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Bangkok', hour: '2-digit', minute: '2-digit' });
  var STAMP = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Bangkok', weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  var DAYFMT = new Intl.DateTimeFormat('en', { timeZone: 'UTC', month: 'short', day: 'numeric' });
  var DAYLONG = new Intl.DateTimeFormat('en', { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric' });
  var MONFMT = new Intl.DateTimeFormat('en', { timeZone: 'UTC', month: 'short', year: 'numeric' });
  var MONSHORT = new Intl.DateTimeFormat('en', { timeZone: 'UTC', month: 'short' });

  function esc(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, function(c){ return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function num(v){ v = Number(v); return isFinite(v) ? v : 0; }
  function pct(a, b){ return b ? Math.round(100 * a / b) : 0; }
  function pad(n){ return (n < 10 ? '0' : '') + n; }
  function bkk(ts){ return new Date(ts + TZ).toISOString().slice(0, 10); }
  function plural(n, one, many){ return n === 1 ? one : many; }
  function get(store, k){ try { return window[store].getItem(k); } catch (e) { return null; } }
  function put(store, k, v){ try { if (v == null) window[store].removeItem(k); else window[store].setItem(k, v); } catch (e) {} }

  function country(cc){
    if (!cc || !/^[A-Z]{2}$/.test(cc) || cc === 'XX') return 'Unknown';
    if (cc === 'T1') return 'Tor network';
    try { return regions ? regions.of(cc) : cc; } catch (e) { return cc; }
  }
  function flag(cc){
    if (!cc || !/^[A-Z]{2}$/.test(cc) || cc === 'XX' || cc === 'T1') return '<span class="flag none" aria-hidden="true"></span>';
    return '<img class="flag" src="https://cdn.jsdelivr.net/npm/flag-icons@7.2.3/flags/4x3/' + cc.toLowerCase() + '.svg" alt="" loading="lazy" width="20" height="15">';
  }
  function dur(s){
    s = Math.round(num(s));
    if (s < 60) return s + ' s';
    if (s < 3600) return Math.floor(s / 60) + ' min' + (s % 60 ? ' ' + (s % 60) + ' s' : '');
    return Math.floor(s / 3600) + ' h ' + Math.floor((s % 3600) / 60) + ' min';
  }
  function ago(ts, now){
    var m = Math.round((ts - now) / 60000);
    if (m > -1) return 'just now';
    if (m > -60) return REL.format(m, 'minute');
    var h = Math.round(m / 60);
    if (h > -24) return REL.format(h, 'hour');
    return REL.format(Math.round(h / 24), 'day');
  }

  /* ───────── state ───────── */
  var key = get('localStorage', KEY) || get('sessionStorage', KEY);
  var range = get('localStorage', RANGE) || '30d';
  if (!RANGES[range]) range = '30d';
  var data = null, busy = false, lastLoad = 0;

  /* ───────── theme (same switch as the main site) ───────── */
  var root = document.documentElement, themeBtn = $('theme');
  var SUN = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>';
  var MOON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>';
  function isDark(){ var t = root.getAttribute('data-theme'); return t ? t === 'dark' : !!(window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches); }
  function paintTheme(){ themeBtn.innerHTML = isDark() ? SUN : MOON; }
  paintTheme();
  themeBtn.addEventListener('click', function(){ var next = isDark() ? 'light' : 'dark'; root.setAttribute('data-theme', next); put('localStorage', 'theme', next); paintTheme(); });

  /* ───────── sign in / out ───────── */
  function showLogin(msg){
    $('dash').hidden = true; $('signout').hidden = true; $('login').hidden = false;
    $('login-err').textContent = msg || (READY ? '' : 'The visitor counter is not connected yet.');
    setTimeout(function(){ $('key').focus(); }, 0);
  }
  function showDash(){ $('login').hidden = true; $('dash').hidden = false; $('signout').hidden = false; }

  function request(k, r){
    return fetch(API + '/stats?range=' + encodeURIComponent(r), { headers: { Authorization: 'Bearer ' + k }, cache: 'no-store' })
      .then(function(res){ return res.json().catch(function(){ return {}; }).then(function(j){ return { status: res.status, body: j }; }); });
  }

  $('login-form').addEventListener('submit', function(e){
    e.preventDefault();
    var k = $('key').value.trim();
    if (!k || !READY) return;
    var btn = $('login-btn'); btn.disabled = true; btn.classList.add('is-loading'); btn.setAttribute('aria-busy', 'true'); btn.textContent = 'Signing in…'; $('login-err').textContent = '';
    request(k, range).then(function(res){
      if (res.status !== 200) { $('login-err').textContent = res.body.error || ('Sign-in failed (error ' + res.status + ').'); return; }
      key = k; $('key').value = '';
      var keep = $('keep').checked;
      put(keep ? 'localStorage' : 'sessionStorage', KEY, k);
      put(keep ? 'sessionStorage' : 'localStorage', KEY, null);
      put('localStorage', NOTRACK, '1');
      $('notrack').checked = true;
      show(res.body);
    }).catch(function(){ $('login-err').textContent = 'Could not reach the visitor counter. Check your connection and try again.'; })
      .then(function(){ btn.disabled = false; btn.classList.remove('is-loading'); btn.removeAttribute('aria-busy'); btn.textContent = 'Sign in'; });
  });

  $('signout').addEventListener('click', function(){
    key = null; data = null; put('localStorage', KEY, null); put('sessionStorage', KEY, null);
    showLogin();
  });

  $('notrack').checked = get('localStorage', NOTRACK) === '1';
  $('notrack').addEventListener('change', function(){ put('localStorage', NOTRACK, this.checked ? '1' : null); });

  /* ───────── loading ───────── */
  function load(quiet){
    if (!key) return showLogin();
    if (busy) return;
    busy = true;
    if (!quiet) $('dash').classList.add('loading');
    request(key, range).then(function(res){
      if (res.status === 401) { key = null; put('localStorage', KEY, null); put('sessionStorage', KEY, null); showLogin('Your saved key no longer works. Sign in again.'); return; }
      if (res.status !== 200) { banner(res.body.error || ('Could not load the stats (error ' + res.status + ').')); return; }
      show(res.body);
    }).catch(function(){ if (data) banner('Could not reach the visitor counter. Showing the last numbers.'); else showLogin('Could not reach the visitor counter. Check your connection and try again.'); })
      .then(function(){ busy = false; $('dash').classList.remove('loading'); $('dash').removeAttribute('aria-busy'); });
  }
  function banner(msg){ var b = $('banner'); b.textContent = msg || ''; b.hidden = !msg; }

  function show(d){
    data = d; lastLoad = Date.now(); banner('');
    showDash();
    [].forEach.call($('range').children, function(b){ b.setAttribute('aria-pressed', b.getAttribute('data-r') === d.range ? 'true' : 'false'); });
    render(d);
  }

  $('range').addEventListener('click', function(e){
    var b = e.target.closest('button'); if (!b) return;
    range = b.getAttribute('data-r'); put('localStorage', RANGE, range);
    [].forEach.call(this.children, function(x){ x.setAttribute('aria-pressed', x === b ? 'true' : 'false'); });
    load();
  });
  $('refresh').addEventListener('click', function(){ load(); });
  setInterval(function(){ if (key && document.visibilityState === 'visible' && !$('dash').hidden) load(true); }, 60000);
  document.addEventListener('visibilitychange', function(){ if (key && document.visibilityState === 'visible' && Date.now() - lastLoad > 60000 && !$('dash').hidden) load(true); });

  /* ───────── rendering ───────── */
  function render(d){
    var t = d.totals || {};
    $('updated').textContent = CLOCK.format(new Date(d.now));
    $('live-n').textContent = NF.format(d.live);
    $('live-label').textContent = plural(d.live, 'person on the site now', 'people on the site now');
    kpis(d);
    chart(d);
    geo(d);
    refs(d);
    events(d);
    depth(d);
    devices(d);
    langs(d);
    heat(d);
    engage(d);
    recent(d);
  }

  function delta(cur, prev){
    cur = num(cur); prev = num(prev);
    if (!prev) return cur ? '<span class="delta up">New</span> vs ' + esc(RANGES[data.range]) : 'No visits before this';
    var p = Math.round(100 * (cur - prev) / prev);
    if (!p) return '<span class="delta">±0%</span> vs ' + esc(RANGES[data.range]);
    return '<span class="delta ' + (p > 0 ? 'up' : 'down') + '">' + (p > 0 ? '+' : '−') + Math.abs(p) + '%</span> vs ' + esc(RANGES[data.range]);
  }
  function eventTotal(d, name){
    var n = 0, u = 0;
    (d.events || []).forEach(function(e){ if (e.name === name) { n += num(e.n); u += num(e.visitors); } });
    return { n: n, u: u };
  }
  function kpis(d){
    var t = d.totals || {}, p = d.previous || {}, cv = eventTotal(d, 'cv');
    var cards = [
      ['Visitors', NF.format(num(t.visitors)), delta(t.visitors, p.visitors)],
      ['Page views', NF.format(num(t.views)), delta(t.views, p.views)],
      ['Avg. time on site', dur(t.avgSecs), num(t.views) ? pct(num(t.engaged), num(t.views)) + '% stayed 10 s or more' : 'No visits yet'],
      ['Countries', NF.format(num(t.countries)), delta(t.countries, p.countries)],
      ['CV opened', NF.format(cv.n), num(t.visitors) ? pct(cv.u, num(t.visitors)) + '% of visitors' : '—']
    ];
    $('kpis').innerHTML = cards.map(function(c){
      return '<div class="kpi"><span class="kpi-label">' + c[0] + '</span><span class="kpi-value">' + c[1] + '</span><span class="kpi-sub">' + c[2] + '</span></div>';
    }).join('');
  }

  /* chart */
  function points(d){
    var map = {}, out = [];
    (d.series || []).forEach(function(r){ map[String(r.k)] = r; });
    function add(k, short, long){ var r = map[k] || {}; out.push({ short: short, long: long, u: num(r.visitors), v: num(r.views) }); }
    if (d.bucket === 'hour') {
      var hNow = new Date(d.now + TZ).getUTCHours();
      for (var h = 0; h <= hNow; h++) add(String(h), pad(h) + ':00', 'Today, ' + pad(h) + ':00–' + pad(h) + ':59');
    } else if (d.bucket === 'day') {
      for (var ts = d.from; ts <= d.now; ts += DAY) { var day = bkk(ts), dt = new Date(day + 'T00:00:00Z'); add(day, DAYFMT.format(dt), DAYLONG.format(dt)); }
    } else {
      var start = bkk(d.from), y = +start.slice(0, 4), m = +start.slice(5, 7), end = bkk(d.now).slice(0, 7);
      for (var i = 0; i < 14; i++) {
        var key2 = y + '-' + pad(m), mt = new Date(key2 + '-01T00:00:00Z');
        add(key2, MONSHORT.format(mt), MONFMT.format(mt));
        if (key2 === end) break;
        m++; if (m > 12) { m = 1; y++; }
      }
    }
    return out;
  }
  /* Whole-number axis steps (1, 2, 5, 10, 20, 50…) with at most five gridlines. */
  function axis(v){
    v = Math.max(1, v);
    var p = Math.pow(10, Math.floor(Math.log10(v)));
    var steps = [p / 10, p / 5, p / 2, p, 2 * p, 5 * p, 10 * p];
    for (var i = 0; i < steps.length; i++) {
      var s = Math.max(1, steps[i]);
      if (Math.ceil(v / s) <= 5) return { step: s, max: Math.ceil(v / s) * s };
    }
    return { step: 10 * p, max: Math.ceil(v / (10 * p)) * 10 * p };
  }
  function chart(d){
    var el = $('chart'), pts = points(d);
    var W = el.clientWidth || 600, H = el.clientHeight || 250, L = 34, R = 10, T = 10, B = 26;
    var ax = axis(Math.max.apply(null, pts.map(function(p){ return Math.max(p.u, p.v); }).concat([1]))), max = ax.max;
    var n = pts.length, iw = W - L - R, ih = H - T - B;
    function x(i){ return L + (n < 2 ? iw / 2 : i * iw / (n - 1)); }
    function y(v){ return T + ih - v / max * ih; }
    var s = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Visitors and page views over time">';
    s += '<g class="grid axis">';
    for (var gv = 0; gv <= max; gv += ax.step) {
      var gy = y(gv);
      s += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + gy + '" y2="' + gy + '"/>';
      s += '<text x="' + (L - 8) + '" y="' + (gy + 4) + '" text-anchor="end">' + NF.format(Math.round(gv)) + '</text>';
    }
    var every = Math.max(1, Math.ceil(n / Math.max(2, Math.floor(iw / 72))));
    for (var i = 0; i < n; i += every) s += '<text x="' + x(i) + '" y="' + (H - 6) + '" text-anchor="middle">' + esc(pts[i].short) + '</text>';
    s += '</g>';
    var line = function(k){ return pts.map(function(p, i){ return (i ? 'L' : 'M') + x(i).toFixed(1) + ',' + y(p[k]).toFixed(1); }).join(''); };
    if (n > 1) s += '<path class="area" d="' + line('u') + 'L' + x(n - 1) + ',' + y(0) + 'L' + x(0) + ',' + y(0) + 'Z"/>';
    s += '<path class="v" d="' + line('v') + '"/><path class="u" d="' + line('u') + '"/>';
    if (n === 1) s += '<circle class="pt" r="4" cx="' + x(0) + '" cy="' + y(pts[0].u) + '" stroke="var(--accent)"/>';
    s += '<line class="cursor" id="c-line" y1="' + T + '" y2="' + (T + ih) + '" visibility="hidden"/>';
    s += '<circle class="pt" id="c-v" r="3.5" stroke="var(--views)" visibility="hidden"/><circle class="pt" id="c-u" r="4" stroke="var(--accent)" visibility="hidden"/>';
    s += '<rect id="c-hit" x="' + L + '" y="' + T + '" width="' + iw + '" height="' + ih + '" fill="transparent"/>';
    s += '</svg><div class="tip" id="c-tip"></div>';
    el.innerHTML = s;

    var hit = $('c-hit'), tip = $('c-tip'), cl = $('c-line'), cu = $('c-u'), cv = $('c-v');
    function move(ev){
      var box = el.getBoundingClientRect(), px = (ev.clientX - box.left) * (W / box.width);
      var i = n < 2 ? 0 : Math.max(0, Math.min(n - 1, Math.round((px - L) / (iw / (n - 1))))), p = pts[i], cx = x(i);
      cl.setAttribute('x1', cx); cl.setAttribute('x2', cx); cl.setAttribute('visibility', 'visible');
      cu.setAttribute('cx', cx); cu.setAttribute('cy', y(p.u)); cu.setAttribute('visibility', 'visible');
      cv.setAttribute('cx', cx); cv.setAttribute('cy', y(p.v)); cv.setAttribute('visibility', 'visible');
      tip.innerHTML = '<b>' + esc(p.long) + '</b><br>' + NF.format(p.u) + ' ' + plural(p.u, 'visitor', 'visitors') + ' · ' + NF.format(p.v) + ' ' + plural(p.v, 'view', 'views');
      var left = cx * box.width / W, tw = tip.offsetWidth;
      tip.style.left = Math.max(0, Math.min(box.width - tw, left - tw / 2)) + 'px';
      tip.style.top = Math.max(0, y(Math.max(p.u, p.v)) * box.height / H - tip.offsetHeight - 12) + 'px';
      tip.classList.add('on');
    }
    function leave(){ tip.classList.remove('on'); [cl, cu, cv].forEach(function(e){ e.setAttribute('visibility', 'hidden'); }); }
    hit.addEventListener('pointermove', move);
    hit.addEventListener('pointerdown', move);
    hit.addEventListener('pointerleave', leave);
  }

  /* bar lists */
  function bars(el, items, opts){
    opts = opts || {};
    var more = el.nextElementSibling && el.nextElementSibling.classList.contains('more') ? el.nextElementSibling : null;
    if (!items.length) { el.innerHTML = '<li class="empty">' + (opts.empty || 'Nothing yet for this period.') + '</li>'; if (more) more.remove(); return; }
    var max = Math.max.apply(null, items.map(function(i){ return i.value; }).concat([1]));
    var limit = opts.limit || 8, shown = el.getAttribute('data-all') === '1' ? items.length : Math.min(limit, items.length);
    el.innerHTML = items.slice(0, shown).map(function(it){
      return '<li' + (it.color ? ' style="--c:' + it.color + '"' : '') + '><span class="name">' + (it.icon || '') + '<span>' + it.name + '</span></span>' +
        '<span class="val"><b>' + NF.format(it.value) + '</b>' + (it.note || '') + '</span>' +
        '<span class="bar"><i style="width:' + Math.max(2, 100 * it.value / max) + '%"></i></span>' +
        (it.sub ? '<span class="sub">' + it.sub + '</span>' : '') + '</li>';
    }).join('');
    if (items.length > limit) {
      if (!more) { more = document.createElement('button'); more.type = 'button'; more.className = 'link-btn more'; el.after(more); more.addEventListener('click', function(){ el.setAttribute('data-all', el.getAttribute('data-all') === '1' ? '0' : '1'); render(data); }); }
      more.textContent = el.getAttribute('data-all') === '1' ? 'Show fewer' : 'Show all ' + items.length;
    } else if (more) more.remove();
  }

  function share(v, total){ return total ? '<span>' + pct(v, total) + '%</span>' : ''; }

  /* map + places */
  var geoLib = null;
  /* Outside files are pinned by hash: the browser refuses them if the CDN ever serves different bytes.
     Each URL must also be listed in the Content-Security-Policy in index.html. */
  var CDN = 'https://cdn.jsdelivr.net/npm/';
  var SRI = {
    'd3-array@3.2.4/dist/d3-array.min.js': 'sha384-VpKMdU+TlpggHFip46tJ/xkFUs8NFBwLqUMo3+3uiu411lU6eUQYsHVU+JFpA5ja',
    'd3-geo@3.1.1/dist/d3-geo.min.js': 'sha384-VNiKRUXp0MmglFfqDwkfuk+Y78C3WTJShdKSaFwOacLR3UmamxHIJLBTD3BadIXD',
    'topojson-client@3.1.0/dist/topojson-client.min.js': 'sha384-Ukv1p/xTma6P4/2bY5KzWBw+ydSpXmhCMtyciIQVDJ1RmOxtCYNMF1uXT9T63H67',
    'world-atlas@2.0.2/countries-110m.json': 'sha384-yOCJ+8ShBm8UDqtAVtAvxTDDf4gXo5edxl/YG0FmVC5OTmqVLl7utuVGBDEeZWHf'
  };
  function loadScript(file){ return new Promise(function(ok, fail){ var s = document.createElement('script'); s.src = CDN + file; s.integrity = SRI[file]; s.crossOrigin = 'anonymous'; s.referrerPolicy = 'no-referrer'; s.onload = ok; s.onerror = fail; document.head.appendChild(s); }); }
  function mapLib(){
    if (!geoLib) {
      var atlas = 'world-atlas@2.0.2/countries-110m.json';
      geoLib = loadScript('d3-array@3.2.4/dist/d3-array.min.js')
        .then(function(){ return Promise.all([loadScript('d3-geo@3.1.1/dist/d3-geo.min.js'), loadScript('topojson-client@3.1.0/dist/topojson-client.min.js')]); })
        .then(function(){ return fetch(CDN + atlas, { integrity: SRI[atlas], mode: 'cors', credentials: 'omit', referrerPolicy: 'no-referrer' }).then(function(r){ return r.json(); }); })
        .then(function(world){
          var all = topojson.feature(world, world.objects.countries);
          all.features = all.features.filter(function(f){ return f.id !== '010'; }); // no Antarctica
          return all;
        });
      geoLib.catch(function(){ geoLib = null; });
    }
    return geoLib;
  }
  function geo(d){
    var total = num((d.totals || {}).visitors);
    bars($('countries'), (d.countries || []).map(function(c){
      return { name: esc(country(c.k)), icon: flag(c.k), value: num(c.visitors), note: share(num(c.visitors), total) };
    }), { limit: 12 });
    var cities = d.cities || [];
    bars($('cities'), cities.map(function(c){
      var where = [c.region, country(c.country)].filter(function(x, i, a){ return x && x !== c.city && a.indexOf(x) === i; }).join(', ');
      return { name: esc(c.city) + (where ? ' <small>' + esc(where) + '</small>' : ''), icon: flag(c.country), value: num(c.visitors) };
    }), { limit: 8 });
    $('geo-note').textContent = cities.length ? NF.format(cities.length) + ' ' + plural(cities.length, 'city', 'cities') + ' in ' + NF.format(num((d.totals || {}).countries)) + ' ' + plural(num((d.totals || {}).countries), 'country', 'countries') : '';

    var el = $('map');
    mapLib().then(function(land){
      if (data !== d) return;
      var W = el.clientWidth || 640;
      var proj = d3.geoNaturalEarth1().fitWidth(W, land);
      var path = d3.geoPath(proj), b = path.bounds(land), H = Math.ceil(b[1][1]) + 2;
      var max = Math.max.apply(null, cities.map(function(c){ return num(c.visitors); }).concat([1]));
      var rMax = Math.max(9, W / 42);
      var s = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="World map of visitor cities"><g>';
      s += land.features.map(function(f){ return '<path class="land" d="' + path(f) + '"/>'; }).join('');
      s += '</g><g>';
      cities.slice().sort(function(a, b2){ return num(b2.visitors) - num(a.visitors); }).forEach(function(c, i){
        if (c.lat == null || c.lon == null) return;
        var p = proj([num(c.lon), num(c.lat)]); if (!p) return;
        var r = Math.max(3.5, Math.sqrt(num(c.visitors) / max) * rMax);
        s += '<circle class="dot" data-i="' + cities.indexOf(c) + '" cx="' + p[0].toFixed(1) + '" cy="' + p[1].toFixed(1) + '" r="' + r.toFixed(1) + '"/>';
      });
      s += '</g></svg><div class="tip" id="m-tip"></div>';
      el.innerHTML = s;
      var tip = $('m-tip');
      el.querySelectorAll('.dot').forEach(function(dot){
        function on(){
          var c = cities[+dot.getAttribute('data-i')], box = el.getBoundingClientRect(), db = dot.getBoundingClientRect();
          tip.innerHTML = '<b>' + esc(c.city) + '</b>, ' + esc(country(c.country)) + '<br>' + NF.format(num(c.visitors)) + ' ' + plural(num(c.visitors), 'visitor', 'visitors');
          tip.style.left = Math.max(0, Math.min(box.width - tip.offsetWidth, db.left - box.left + db.width / 2 - tip.offsetWidth / 2)) + 'px';
          tip.style.top = Math.max(0, db.top - box.top - tip.offsetHeight - 8) + 'px';
          tip.classList.add('on');
        }
        dot.addEventListener('pointerenter', on);
        dot.addEventListener('pointerdown', on);
        dot.addEventListener('pointerleave', function(){ tip.classList.remove('on'); });
      });
    }).catch(function(){ el.innerHTML = '<p class="empty">The map could not load. The lists still show every place.</p>'; });
  }

  function refs(d){
    var total = num((d.totals || {}).visitors);
    bars($('refs'), (d.refs || []).map(function(r){
      return { name: r.k ? esc(r.k) : 'Direct, or app without a link', value: num(r.visitors), note: share(num(r.visitors), total) };
    }), { limit: 8 });
  }

  function events(d){
    var by = {}, total = num((d.totals || {}).visitors);
    (d.events || []).forEach(function(e){
      var g = by[e.name] || (by[e.name] = { n: 0, u: 0, labels: [] });
      g.n += num(e.n); g.u += num(e.visitors);
      if (e.label) g.labels.push([e.name === 'lang' ? (LANG_NAMES[e.label] || e.label) : e.label, num(e.n)]);
    });
    var items = Object.keys(by).filter(function(k){ return EVENTS[k]; }).map(function(k){
      var g = by[k];
      g.labels.sort(function(a, b){ return b[1] - a[1]; });
      var sub = g.labels.length ? g.labels.slice(0, 3).map(function(l){ return esc(l[0]) + ' ' + NF.format(l[1]); }).join(' · ') : '';
      return { name: esc(EVENTS[k]), value: g.n, note: total ? '<span>' + pct(g.u, total) + '% of visitors</span>' : '', sub: sub };
    }).sort(function(a, b){ return b.value - a.value; });
    bars($('events'), items, { limit: 11, empty: 'No clicks yet for this period.' });
  }

  function depth(d){
    var dp = d.depth || {}, n = num(dp.n);
    if (!n) { bars($('depth'), []); return; }
    var items = [{ name: 'Top of the page', value: n }].concat([1, 2, 0, 3, 4, 5, 6, 7].map(function(i){ return { name: SECTIONS[i], value: num(dp['s' + i]) }; }));
    bars($('depth'), items.map(function(it){ return { name: esc(it.name), value: it.value, note: '<span>' + pct(it.value, n) + '%</span>' }; }), { limit: 9 });
  }

  function devices(d){
    var list = d.devices || [], total = list.reduce(function(s, x){ return s + num(x.visitors); }, 0);
    $('device-split').innerHTML = list.map(function(x){ var m = DEVICES[x.k] || [x.k, 'var(--ink-3)']; return '<i style="width:' + (100 * num(x.visitors) / (total || 1)) + '%; background:' + m[1] + '" title="' + esc(m[0]) + '"></i>'; }).join('');
    $('device-legend').innerHTML = list.length ? list.map(function(x){ var m = DEVICES[x.k] || [x.k, 'var(--ink-3)']; return '<span style="--c:' + m[1] + '">' + esc(m[0]) + ' <b>' + pct(num(x.visitors), total) + '%</b></span>'; }).join('') : '<span class="empty">No visits yet for this period.</span>';
    bars($('browsers'), (d.browsers || []).map(function(b){ return { name: esc(b.k || 'Other'), value: num(b.visitors) }; }), { limit: 6 });
    bars($('os'), (d.os || []).map(function(b){ return { name: esc(b.k || 'Other'), value: num(b.visitors) }; }), { limit: 6 });
  }

  function langs(d){
    var total = num((d.totals || {}).views);
    bars($('langs'), (d.langs || []).map(function(l){ return { name: esc(LANG_NAMES[l.k] || l.k), value: num(l.views), note: share(num(l.views), total) }; }), { limit: 6 });
  }

  function heat(d){
    var grid = {}, max = 0;
    (d.heat || []).forEach(function(c){ grid[c.d + '-' + c.h] = num(c.n); max = Math.max(max, num(c.n)); });
    var names = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], order = [1, 2, 3, 4, 5, 6, 0];
    function color(v){ return v ? 'color-mix(in srgb, var(--accent) ' + Math.round(18 + 82 * v / max) + '%, var(--surface-2))' : ''; }
    var s = '<span></span>' + ['00', '06', '12', '18'].map(function(h){ return '<span class="hl">' + h + ':00</span>'; }).join('');
    order.forEach(function(day){
      s += '<span>' + names[day] + '</span>';
      for (var h = 0; h < 24; h++) {
        var v = grid[day + '-' + h] || 0;
        s += '<span class="cell" title="' + names[day] + ' ' + pad(h) + ':00 · ' + v + ' ' + plural(v, 'visit', 'visits') + '"' + (v ? ' style="background:' + color(v) + '"' : '') + '></span>';
      }
    });
    $('heat').innerHTML = s;
    $('heat-key').innerHTML = max ? 'Fewer <i style="background:' + color(1) + '"></i><i style="background:' + color(Math.ceil(max / 2)) + '"></i><i style="background:' + color(max) + '"></i> More (busiest hour: ' + max + ' ' + plural(max, 'visit', 'visits') + ')' : 'No visits yet for this period.';
  }

  function engage(d){
    var t = d.totals || {}, views = num(t.views), engaged = num(t.engaged);
    if (!views) { bars($('engage'), []); return; }
    var dp = d.depth || {}, contact = num(dp.s7);
    bars($('engage'), [
      { name: 'Stayed 10 s or more', value: engaged, note: '<span>' + pct(engaged, views) + '%</span>' },
      { name: 'Left within 10 s', value: views - engaged, note: '<span>' + pct(views - engaged, views) + '%</span>', color: 'var(--line-2)' },
      { name: 'Reached the contact section', value: contact, note: '<span>' + pct(contact, views) + '%</span>' }
    ], { limit: 3 });
  }

  function recent(d){
    var rows = d.recent || [];
    if (!rows.length) { $('recent').innerHTML = '<p class="empty">No visits yet.</p>'; return; }
    var head = '<div class="rv head"><span>When</span><span>Where</span><span>Device</span><span>From</span><span>Language</span><span>Time</span><span>Sections</span></div>';
    $('recent').innerHTML = head + rows.map(function(r){
      var live = num(r.last) > d.now - 5 * 60000;
      var place = r.city ? esc(r.city) + ', ' + esc(country(r.country)) : esc(country(r.country));
      var dots = '';
      for (var i = 0; i < 8; i++) dots += '<i' + ((num(r.depth) >> i) & 1 ? ' class="on"' : '') + ' title="' + esc(SECTIONS[i]) + '"></i>';
      return '<div class="rv">' +
        '<span class="c-when" title="' + esc(STAMP.format(new Date(num(r.ts)))) + '">' + esc(ago(num(r.ts), d.now)) + (live ? '<span class="now-tag">NOW</span>' : '') + '</span>' +
        '<span class="c-where">' + flag(r.country) + '<span>' + place + '</span></span>' +
        '<span class="c-dev">' + (ICONS[r.device] || ICONS.desktop) + '<span>' + esc(r.browser || 'Other') + ' · ' + esc(r.os || 'Other') + '</span></span>' +
        '<span class="c-from">' + (r.ref ? esc(r.ref) : '<span class="muted">Direct</span>') + '</span>' +
        '<span class="c-lang">' + esc((LANG_NAMES[r.lang] || r.lang || '').split(' · ')[0]) + '</span>' +
        '<span class="c-time">' + esc(dur(r.secs)) + '</span>' +
        '<span class="c-depth dots" aria-label="Sections seen">' + dots + '</span>' +
        '</div>';
    }).join('');
  }

  /* redraw the chart and map when the layout width changes */
  if (window.ResizeObserver) {
    var lastW = 0, raf = 0;
    new ResizeObserver(function(entries){
      var w = Math.round(entries[0].contentRect.width);
      if (!data || w === lastW) return;
      lastW = w; cancelAnimationFrame(raf);
      raf = requestAnimationFrame(function(){ chart(data); geo(data); });
    }).observe($('chart'));
  }

  /* start */
  function skeleton(){
    var rows = '<li class="skel-row" aria-hidden="true"><span></span></li>'.repeat(4);
    $('kpis').innerHTML = '<div class="kpi skel" aria-hidden="true"></div>'.repeat(5);
    ['cities', 'countries', 'refs', 'events', 'depth', 'browsers', 'os'].forEach(function(id){ var el = $(id); if (el) el.innerHTML = rows; });
    ['chart', 'map'].forEach(function(id){ var el = $(id); if (el) el.innerHTML = '<div class="skel skel-block" aria-hidden="true"></div>'; });
  }
  if (key && READY) { showDash(); skeleton(); $('dash').setAttribute('aria-busy', 'true'); load(); }
  else showLogin();
})();
