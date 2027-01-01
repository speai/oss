/* 2026-12-31 R58 · 开源库首页交互式 GitHub 雷达
   数据来自构建时写入的 window.__OSS_RADAR（trending.json，2026-12-30 快照）。
   支持：指标切换（本轮新增 / 增速 / 总星数 / 日均新增）、场景筛选、排行 / 气泡两种视图。
   只呈现数据里已有的字段：负增量（改名 / 迁移异常）与无基线的新面孔不进入增量类指标，只在总星数里出现。 */
(function () {
  var D = window.__OSS_RADAR;
  var root = document.querySelector('[data-oss-radar]');
  if (!D || !root) return;

  var state = { metric: 'delta', scene: 'all', view: 'bars' };
  var SHORT = { 'AUTOMATIC1111/stable-diffusion-webui': 'SD-webui', 'deepseek-ai/deepseek-harness': 'deepseek-harness' };
  var scenes = {};
  D.scenes.forEach(function (s) { scenes[s.id] = s; });

  var TXT = {
    m_delta: ['新增星数', 'New stars'],
    m_growth: ['增速', 'Growth'],
    m_total: ['总星数', 'Total stars'],
    m_velocity: ['日均新增', 'Stars / day'],
    all: ['全部场景', 'all scenes'],
    empty: ['这个场景在当前口径下暂无样本。', 'No samples for this scene under the current metric.'],
    top10: ['显示前 10 / 共 {n} 个 · 按当前指标降序', 'Top 10 of {n} · sorted by the current metric'],
    hint_bars: ['', ''],
    hint_bubble: ['悬停或聚焦圆点看单个仓库；点开去 GitHub。', 'Hover or focus a dot for one repo; click to open GitHub.'],
    note_delta: ['只统计有基线增量的 {d} 个仓库；{nf} 个新面孔暂无基线，{ng} 个负增量异常不进排行。', 'Only the {d} repos with a baseline delta; {nf} new faces have no baseline and {ng} negative-delta anomalies are left out.'],
    note_total: ['总星数覆盖全部 {n} 个样本（含 {nf} 个新面孔与 {ng} 个负增量异常）。', 'Total stars cover all {n} samples, including {nf} new faces and {ng} negative-delta anomalies.'],
    note_base: ['快照 {snap} · 基线 2026-11-19~20（约 {days} 天）· 来源：GitHub REST / Search API · 星数只说明关注度，不代表质量或适合你。', 'Snapshot {snap} · baseline 2026-11-19~20 (~{days} days) · source: GitHub REST / Search API · stars measure attention, not quality or fit.'],
    x_axis: ['总 stars（对数轴）→', 'Total stars (log scale) →'],
    bubble_aria: ['气泡图：横轴为总 stars（对数），纵轴为当前指标；颜色按场景区分，点击圆点打开 GitHub 仓库。', 'Bubble chart: log total stars on x, current metric on y, colour by scene; open a dot for its GitHub repo.'],
    sr_delta: ['本轮新增', 'new stars'],
    sr_growth: ['增速', 'growth'],
    sr_total: ['总星数', 'total stars'],
    sr_velocity: ['日均新增', 'stars per day'],
    dir: ['天', 'day']
  };
  function en() {
    var force = root.getAttribute('data-oss-force-lang');
    if (force) return /^en/i.test(force);
    var l = document.documentElement.getAttribute('data-lang') || document.documentElement.lang || 'zh';
    return /^en/i.test(l);
  }
  function T(zh, enText, vars) {
    var s = en() ? enText : zh;
    if (vars) s = s.replace(/\{(\w+)\}/g, function (_, k) { return vars[k] != null ? vars[k] : ''; });
    return s;
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function sceneLabel(id) {
    var s = scenes[id];
    if (!s) return id;
    return en() ? (s.en || s.zh || id) : (s.zh || id);
  }
  function sceneColor(id) { return (scenes[id] && scenes[id].color) || '#2453f0'; }
  function shortName(r) { return SHORT[r.id] || r.name || r.id; }

  function fmtK(n) {
    n = Number(n) || 0;
    var sign = n < 0 ? '-' : '';
    n = Math.abs(n);
    if (n >= 1e6) return sign + (n / 1e6).toFixed(1) + 'M';
    if (n >= 1e4) return sign + (n / 1e3).toFixed(1) + 'k';
    if (n >= 1000) return sign + (n / 1e3).toFixed(1) + 'k';
    return sign + Math.round(n).toLocaleString('en-US');
  }
  function fmtVal(metric, v) {
    if (v == null || isNaN(v)) return '—';
    if (metric === 'total') return fmtK(v);
    if (metric === 'delta') return (v >= 0 ? '+' : '') + fmtK(v);
    if (metric === 'growth') return (v >= 0 ? '+' : '') + (Math.abs(v) < 1 ? v.toFixed(2) : v.toFixed(1)) + '%';
    if (metric === 'velocity') return (v >= 0 ? '+' : '') + Math.round(v).toLocaleString('en-US') + T('/天', '/d');
    return String(v);
  }
  function axisVal(metric, v) {
    if (metric === 'growth') return (Math.round(v * 10) / 10) + '%';
    if (metric === 'velocity') return fmtK(v) + T('/天', '/d');
    return fmtK(v);
  }
  function metricLabel(metric) {
    var m = { delta: 'm_delta', growth: 'm_growth', total: 'm_total', velocity: 'm_velocity' }[metric];
    return T(TXT[m][0], TXT[m][1]);
  }
  function valOf(r, metric) {
    if (metric === 'delta') return r.delta;
    if (metric === 'total') return r.stars;
    if (metric === 'growth') return r.growth;
    if (metric === 'velocity') return r.perDay;
    return null;
  }
  function included(r, metric) {
    if (metric === 'total') return true;
    return r.delta != null && r.delta >= 0;
  }
  function getRows() {
    var m = state.metric;
    return D.repos.filter(function (r) {
      return (state.scene === 'all' || r.scene === state.scene) && included(r, m);
    }).map(function (r) {
      return { r: r, val: valOf(r, m) };
    }).filter(function (x) { return x.val != null; })
      .sort(function (a, b) { return b.val - a.val || b.r.stars - a.r.stars; });
  }
  function summary(rows) {
    var sc = state.scene === 'all' ? T(TXT.all[0], TXT.all[1]) : sceneLabel(state.scene);
    var m = en() ? { delta: 'New stars', growth: 'Growth', total: 'Total stars', velocity: 'Daily avg' }[state.metric] : { delta: '新增', growth: '增速', total: '总星数', velocity: '日均新增' }[state.metric];
    if (!m) m = metricLabel(state.metric);
    if (!rows.length) return T('「' + sc + '」在' + m + '口径下暂无样本。', 'No samples for ' + sc + ' under ' + m + '.');
    var top = rows[0];
    var tv = fmtVal(state.metric, top.val);
    if (en()) return m + ' ranking · ' + sc + ' · ' + rows.length + ' repo' + (rows.length === 1 ? '' : 's') + ' · top: ' + shortName(top.r) + ' ' + tv;
    return '按' + m + '排行：' + sc + ' ' + rows.length + ' 个仓库，' + shortName(top.r) + ' 以 ' + tv + ' 居首。';
  }
  function noteText() {
    var c = D.counts;
    var base = T(TXT.note_base[0], TXT.note_base[1], { snap: D.snapshot, days: D.days });
    var lead = state.metric === 'total'
      ? T(TXT.note_total[0], TXT.note_total[1], { n: c.total, nf: c.newFaces, ng: c.negatives })
      : T(TXT.note_delta[0], TXT.note_delta[1], { d: c.withDelta, nf: c.newFaces, ng: c.negatives });
    return lead + ' ' + base;
  }
  function pickText(r) {
    var parts = [
      esc(r.id),
      esc(sceneLabel(r.scene)),
      T('总星数', 'Total stars') + ' ' + fmtK(r.stars),
      T('新增星数', 'New stars') + ' ' + fmtVal('delta', r.delta),
      T('增速', 'Growth') + ' ' + fmtVal('growth', r.growth),
      T('日均新增', 'Stars/day') + ' ' + fmtVal('velocity', r.perDay)
    ];
    return parts.join(' · ');
  }
  function emptyHtml() {
    return '<div class="ogr-empty">' + esc(T(TXT.empty[0], TXT.empty[1])) + '</div>';
  }
  function renderBars(rows) {
    if (!rows.length) return emptyHtml();
    var top = rows.slice(0, 10);
    var max = top[0].val || 1;
    var out = '<div class="ogr-bars">';
    top.forEach(function (x, i) {
      var r = x.r;
      var pct = Math.max(3, Math.min(100, Math.round((x.val / max) * 1000) / 10));
      var valStr = fmtVal(state.metric, x.val);
      out += '<a class="ogr-bar" href="' + esc(r.url) + '" target="_blank" rel="noopener" title="' + esc(r.id) + '">' +
        '<span class="ogr-rank">' + String(i + 1).padStart(2, '0') + '</span>' +
        '<span class="ogr-who"><b>' + esc(shortName(r)) + '</b><small>' + esc(r.owner) + '</small></span>' +
        '<span class="ogr-track"><i style="width:' + pct + '%;background:' + sceneColor(r.scene) + '"></i></span>' +
        '<span class="ogr-val">' + esc(valStr) + '</span></a>';
    });
    out += '</div>';
    if (rows.length > 10) out += '<p class="ogr-subnote">' + esc(T(TXT.top10[0], TXT.top10[1], { n: rows.length })) + '</p>';
    return out;
  }
  function niceMax(max, ticks) {
    if (!(max > 0)) return 1;
    var raw = max / ticks;
    var mag = Math.pow(10, Math.floor(Math.log10(raw)));
    var norm = raw / mag;
    var s = norm <= 1.2 ? 1.2 : norm <= 1.5 ? 1.5 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 3 ? 3 : norm <= 4 ? 4 : norm <= 5 ? 5 : norm <= 6 ? 6 : norm <= 8 ? 8 : 10;
    return s * mag * ticks;
  }
  function renderBubble(rows) {
    if (!rows.length) return emptyHtml();
    if (state.metric === 'total') return renderBars(rows);
    var W = 760, H = 372, M = { l: 58, r: 18, t: 28, b: 44 };
    var pw = W - M.l - M.r, ph = H - M.t - M.b;
    var xmin = Math.log10(20000), xmax = Math.log10(500000);
    var ymax = niceMax(rows[0].val, 5) || 1;
    var metric = state.metric;
    var svg = '<svg class="ogr-svg" viewBox="0 0 ' + W + ' ' + H + '" role="group" aria-label="' + esc(T(TXT.bubble_aria[0], TXT.bubble_aria[1])) + '">';
    // horizontal grid + y tick labels
    for (var i = 0; i <= 5; i++) {
      var yv = (ymax * i) / 5;
      var y = M.t + ph - (yv / ymax) * ph;
      svg += '<line class="ogr-gridline" x1="' + M.l + '" x2="' + (W - M.r) + '" y1="' + y.toFixed(1) + '" y2="' + y.toFixed(1) + '"></line>';
      svg += '<text class="ogr-axt" x="' + (M.l - 8) + '" y="' + (y + 3.5).toFixed(1) + '" text-anchor="end">' + esc(axisVal(metric, yv)) + '</text>';
    }
    // vertical grid + x tick labels
    [20000, 50000, 100000, 200000, 400000].forEach(function (xv) {
      var x = M.l + ((Math.log10(xv) - xmin) / (xmax - xmin)) * pw;
      svg += '<line class="ogr-gridline" x1="' + x.toFixed(1) + '" x2="' + x.toFixed(1) + '" y1="' + M.t + '" y2="' + (H - M.b) + '"></line>';
      svg += '<text class="ogr-axt" x="' + x.toFixed(1) + '" y="' + (H - M.b + 17) + '" text-anchor="middle">' + fmtK(xv) + '</text>';
    });
    svg += '<text class="ogr-axt ogr-axname" x="' + M.l + '" y="15">↑ ' + esc(metricLabel(metric)) + '</text>';
    svg += '<text class="ogr-axt ogr-axname" x="' + (W - M.r) + '" y="' + (H - 6) + '" text-anchor="end">' + esc(T(TXT.x_axis[0], TXT.x_axis[1])) + '</text>';
    // points (ascending value so leaders draw on top)
    var pts = [];
    rows.forEach(function (x) {
      var r = x.r;
      var cx = M.l + ((Math.log10(Math.max(20000, r.stars)) - xmin) / (xmax - xmin)) * pw;
      var cy = M.t + ph - Math.min(1, x.val / ymax) * ph;
      pts.push({ r: r, cx: cx, cy: cy, val: x.val });
    });
    pts.slice().sort(function (a, b) { return a.val - b.val; }).forEach(function (p) {
      var r = p.r;
      var c = sceneColor(r.scene);
      var aria = shortName(r) + ' · ' + sceneLabel(r.scene) + ' · ' + T('总星数', 'Total stars') + ' ' + fmtK(r.stars) + ' · ' + metricLabel(metric) + ' ' + fmtVal(metric, p.val);
      svg += '<a class="ogr-pt" href="' + esc(r.url) + '" target="_blank" rel="noopener" data-ogr-pick="' + esc(r.id) + '" tabindex="0" aria-label="' + esc(aria) + '">' +
        '<circle cx="' + p.cx.toFixed(1) + '" cy="' + p.cy.toFixed(1) + '" r="7.5" fill="' + c + '"></circle><title>' + esc(aria) + '</title></a>';
    });
    // labels for the top 5 rows
    var topIds = {};
    rows.slice(0, 5).forEach(function (x) { topIds[x.r.id] = true; });
    pts.forEach(function (p) {
      if (!topIds[p.r.id]) return;
      var anchor = p.cx > W - M.r - 80 ? 'end' : p.cx < M.l + 60 ? 'start' : 'middle';
      var tx = anchor === 'end' ? p.cx + 8 : anchor === 'start' ? p.cx - 8 : p.cx;
      var ty = Math.max(M.t + 11, p.cy - 12);
      svg += '<text class="ogr-plabel" x="' + tx.toFixed(1) + '" y="' + ty.toFixed(1) + '" text-anchor="' + anchor + '">' + esc(shortName(p.r)) + '</text>';
    });
    svg += '</svg><p class="ogr-pick" id="ogrPick">' + esc(T(TXT.hint_bubble[0], TXT.hint_bubble[1])) + '</p>';
    return svg;
  }
  function syncControls() {
    [].slice.call(root.querySelectorAll('[data-ogr-metric]')).forEach(function (b) {
      b.setAttribute('aria-pressed', b.getAttribute('data-ogr-metric') === state.metric ? 'true' : 'false');
    });
    [].slice.call(root.querySelectorAll('[data-ogr-view]')).forEach(function (b) {
      b.setAttribute('aria-pressed', b.getAttribute('data-ogr-view') === state.view ? 'true' : 'false');
    });
    [].slice.call(root.querySelectorAll('[data-ogr-scene]')).forEach(function (b) {
      b.setAttribute('aria-pressed', b.getAttribute('data-ogr-scene') === state.scene ? 'true' : 'false');
    });
    var bubbleBtn = root.querySelector('[data-ogr-view="bubble"]');
    if (bubbleBtn) {
      var dis = state.metric === 'total';
      bubbleBtn.disabled = dis;
      bubbleBtn.setAttribute('aria-disabled', dis ? 'true' : 'false');
      bubbleBtn.title = dis ? T('总星数只看排行；切到新增、增速或日均可看气泡图', 'Total-stars view is ranking only; switch to new stars, growth or stars/day for bubbles') : '';
    }
  }
  var stage = root.querySelector('[data-ogr-stage]');
  var summaryEl = root.querySelector('[data-ogr-summary]');
  var noteEl = root.querySelector('[data-ogr-note]');
  function render() {
    if (state.metric === 'total') state.view = 'bars';
    var rows = getRows();
    syncControls();
    if (summaryEl) { summaryEl.textContent = summary(rows); summaryEl.setAttribute('lang', en() ? 'en' : 'zh-CN'); }
    if (noteEl) noteEl.textContent = noteText();
    if (stage) {
      stage.innerHTML = state.view === 'bubble' ? renderBubble(rows) : renderBars(rows);
      stage.setAttribute('data-ogr-view-now', state.view);
    }
  }
  root.addEventListener('click', function (e) {
    var b = e.target.closest ? e.target.closest('button') : null;
    if (!b || !root.contains(b) || b.disabled) return;
    if (b.hasAttribute('data-ogr-metric')) { state.metric = b.getAttribute('data-ogr-metric'); render(); }
    else if (b.hasAttribute('data-ogr-view')) { state.view = b.getAttribute('data-ogr-view'); render(); }
    else if (b.hasAttribute('data-ogr-scene')) { state.scene = b.getAttribute('data-ogr-scene'); render(); }
  });
  function showPick(e) {
    var a = e.target && e.target.closest ? e.target.closest('[data-ogr-pick]') : null;
    if (!a || !stage || !stage.contains(a)) return;
    var id = a.getAttribute('data-ogr-pick');
    var r = D.repos.filter(function (x) { return x.id === id; })[0];
    var p = stage.querySelector('#ogrPick');
    if (r && p) p.innerHTML = pickText(r);
  }
  root.addEventListener('pointerover', showPick);
  root.addEventListener('focusin', showPick);
  root.addEventListener('pointerleave', function () {
    var p = stage && stage.querySelector('#ogrPick');
    if (p) p.textContent = T(TXT.hint_bubble[0], TXT.hint_bubble[1]);
  });
  document.addEventListener('click', function (e) {
    var t = e.target && e.target.closest ? e.target.closest('#langBtn') : null;
    if (t) setTimeout(render, 80);
  });
  render();
})();
