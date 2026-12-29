(function () {
  'use strict';
  var M = window.MOTION, PL = window.PLAN;
  var KEY = 'hw.v1';
  var app = document.getElementById('app');
  var sheet = document.getElementById('sheet');
  var sheetBody = document.getElementById('sheet-body');
  var restbar = document.getElementById('restbar');
  var CHECK = '<svg class="chk" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12.6l5.3 5.3L20 7.2"/></svg>';

  /* ---------------- dates ---------------- */
  function todayISO() {
    var d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  function parseISO(s) { var p = s.split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function isoOf(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function addDays(s, n) { var d = parseISO(s); d.setDate(d.getDate() + n); return d; }

  /* ---------------- state ---------------- */
  var DEFAULT_CFG = { goal: 'fit', days: 3, level: 1, eq: 'none', min: 30, wdays: ['sat', 'mon', 'wed'] };
  var S = load();
  function hash(s) {
    var h = 5381;
    for (var i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
    return Math.abs(h).toString(36);
  }
  function cfgKey(cfg) {
    return hash(JSON.stringify({ g: cfg.goal, d: cfg.days, l: cfg.level, e: cfg.eq, m: cfg.min, w: cfg.wdays.slice().sort().join('') }));
  }
  function load() {
    try {
      var raw = localStorage.getItem(KEY);
      if (raw) {
        var o = JSON.parse(raw);
        if (o && o.v === 2 && o.cfg) return o;
        if (o && o.start) { // v1 single-plan state → keep its history under the default plan
          var c = JSON.parse(JSON.stringify(DEFAULT_CFG));
          var k = cfgKey(c);
          var plans = {}; plans[k] = { start: o.start, log: o.log || {} };
          return { v: 2, cfg: c, plans: plans, rest: o.rest || 60, lastWelcome: o.lastWelcome || '' };
        }
      }
    } catch (e) {}
    return { v: 2, cfg: null, plans: {}, rest: 60, lastWelcome: '' };
  }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} }

  var PD = null;           // built plan
  function P() {
    var k = cfgKey(S.cfg);
    if (!S.plans[k]) S.plans[k] = { start: todayISO(), log: {} };
    return S.plans[k];
  }
  function rebuild() {
    PD = PL.build(S.cfg);
    S.rest = PD.rest;
  }
  function weekIndex() { return Math.max(0, Math.floor((parseISO(todayISO()) - parseISO(P().start)) / 86400000 / 7)); }
  function dayById(id) { return PD.days.filter(function (d) { return d.id === id; })[0]; }
  function findEx(id) {
    for (var i = 0; i < PD.days.length; i++) {
      var f = PD.days[i].ex.filter(function (e) { return e.id === id; })[0];
      if (f) return f;
    }
    return null;
  }
  function session(date, dayId) { var l = P().log; return (l[date] && l[date][dayId]) || null; }
  function ensure(date, dayId) {
    var l = P().log;
    l[date] = l[date] || {};
    l[date][dayId] = l[date][dayId] || { sets: {} };
    return l[date][dayId];
  }
  function setsDone(date, dayId, exId) { var s = session(date, dayId); return (s && s.sets[exId]) || 0; }
  function setCount(ex) { return Math.max(1, parseInt(ex.sets, 10) || 1); }
  function totalSets(day) { return day.ex.reduce(function (a, e) { return a + setCount(e); }, 0); }
  function isDayDone(date, dayId) {
    var day = dayById(dayId);
    if (!day) return false;
    return day.ex.every(function (ex) { return setsDone(date, dayId, ex.id) >= setCount(ex); });
  }
  function dayProgress(date, dayId) {
    var day = dayById(dayId), tot = 0, done = 0;
    day.ex.forEach(function (ex) { var c = setCount(ex); tot += c; done += Math.min(c, setsDone(date, dayId, ex.id)); });
    return { done: done, total: tot, pct: tot ? Math.round(done / tot * 100) : 0 };
  }
  function doneThisWeek() {
    var out = [], base = addDays(P().start, weekIndex() * 7);
    for (var i = 0; i < 7; i++) {
      var d = isoOf(base);
      PD.days.forEach(function (day) { if (isDayDone(d, day.id) && out.indexOf(day.id) < 0) out.push(day.id); });
      base.setDate(base.getDate() + 1);
    }
    return out;
  }
  function countSessions() {
    var n = 0, curKey = cfgKey(S.cfg), pl = S.plans[curKey];
    if (!pl) return 0;
    Object.keys(pl.log).forEach(function (date) {
      Object.keys(pl.log[date]).forEach(function (dayId) {
        var day = dayById(dayId); if (!day) return;
        var st = (pl.log[date][dayId] || {}).sets || {};
        if (day.ex.every(function (ex) { return (st[ex.id] || 0) >= setCount(ex); })) n++;
      });
    });
    return n;
  }
  function todayDay() {
    var wd = PL.todayWd();
    return PD.days.filter(function (d) { return d.wd === wd; })[0] || null;
  }

  /* ---------------- progression ---------------- */
  function target(ex, w) {
    var p = ex.prog, val = Math.min(p.high + p.step * w, p.cap);
    return { val: val, capped: val >= p.cap, unit: p.unit };
  }
  function targetLine(ex, w) {
    var t = target(ex, w);
    var out = '<span class="target">هدف الأسبوع ده: <bdi dir="ltr">' + t.val + '</bdi> ' + t.unit + '</span>';
    if (t.capped && ex.prog.hard) out += '<span class="hard-line">صعّب الحركة: ' + esc(ex.prog.hard) + '</span>';
    return out;
  }

  /* ---------------- helpers ---------------- */
  var openEx = {}, doneNotified = {}, draft = null;
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]; }); }
  function numIso(s) { return String(s).replace(/(\d+(?:[.,]\d+)?\s*[°%]?)/g, '<bdi dir="ltr">$1</bdi>'); }
  function buzz(ms) { M.buzz(ms); }
  function toast(msg) {
    var t = document.createElement('div');
    t.className = 'toast'; t.textContent = msg;
    document.body.appendChild(t);
    setTimeout(function () { if (t.parentNode) t.parentNode.removeChild(t); }, 1800);
  }
  function doseHTML(ex) {
    var nums = ex.reps, unit = ex.unit || '';
    var pre = (ex.sets && ex.sets !== '-') ? ex.sets + '×' : '';
    return '<b class="num" dir="ltr">' + pre + nums + '</b>' + (unit ? '<small>' + esc(unit) + '</small>' : '');
  }

  /* ---------------- header ---------------- */
  var lastRingPct = -1, route = { view: 'home', day: '' };
  function updateRing() {
    var pct = 0;
    if (route.view === 'day' && PD) pct = dayProgress(todayISO(), route.day).pct / 100;
    else if (PD && S.cfg) pct = doneThisWeek().length / Math.max(1, PD.days.length);
    var c = document.getElementById('ring-fg');
    if (c) M.ring(c, pct);
    if (lastRingPct >= 0 && pct > lastRingPct + 0.001) {
      var h = document.getElementById('hdr-heart');
      if (h) { h.classList.remove('fast'); void h.offsetWidth; h.classList.add('fast'); }
    }
    lastRingPct = pct;
  }
  function updateChip() {
    var n = PD ? PD.days.length : 0;
    var sub = document.getElementById('brand-sub');
    if (sub) sub.textContent = S.cfg
      ? (S.cfg.days + ' أيام في الأسبوع · ' + (S.cfg.eq === 'none' ? 'بدون أدوات' : (S.cfg.eq === 'light' ? 'أوزان بسيطة' : 'جيم')))
      : 'اختار نظامك وابدأ';
    document.getElementById('week-num').textContent = S.cfg ? ('أسبوع ' + (weekIndex() + 1)) : 'لسه مظبطش';
    document.getElementById('week-days').textContent = S.cfg ? (doneThisWeek().length + '/' + n) : '—';
  }

  /* ---------------- settings ---------------- */
  var GOALS = [['cut', 'تنشيف'], ['bulk', 'تضخيم'], ['fit', 'لياقة وصحة']];
  var LEVELS = [[1, 'مبتدئ'], [2, 'متوسط'], [3, 'متقدم']];
  var EQS = [['none', 'بدون أدوات'], ['light', 'أوزان بسيطة'], ['gym', 'جيم']];
  var MINS = [20, 30, 45];

  function chip(field, val, label, on) {
    return '<button class="opt' + (on ? ' is-on' : '') + '" data-set="' + field + ':' + val + '" type="button">' + label + '</button>';
  }
  function viewSetup(first) {
    var c = draft || S.cfg || JSON.parse(JSON.stringify(DEFAULT_CFG));
    draft = c;
    var wd = PL.WK.map(function (w) {
      return '<button class="opt wd' + (c.wdays.indexOf(w[0]) >= 0 ? ' is-on' : '') + '" data-wd="' + w[0] + '" type="button">' + w[1] + '</button>';
    }).join('');
    var preview = PL.build(c);
    var names = preview.days.map(function (d) { return d.name; }).join(' · ');
    app.innerHTML = '<div class="fade setup">' +
      '<h2>' + (first ? 'ظبط نظامك' : 'تغيير النظام') + '</h2>' +
      '<p class="sub">اختار اللي يناسبك، والخطة هتتبني على اختيارك. تقدر تغيّرها في أي وقت.</p>' +
      '<section><h3>الهدف</h3><div class="opts">' + GOALS.map(function (g) { return chip('goal', g[0], g[1], c.goal === g[0]); }).join('') + '</div></section>' +
      '<section><h3>عدد الأيام في الأسبوع</h3><div class="opts">' + [2, 3, 4, 5].map(function (n) { return chip('days', n, n + ' أيام', c.days === n); }).join('') + '</div></section>' +
      '<section><h3>المستوى</h3><div class="opts">' + LEVELS.map(function (l) { return chip('level', l[0], l[1], c.level === l[0]); }).join('') + '</div></section>' +
      '<section><h3>المكان والأدوات</h3><div class="opts">' + EQS.map(function (e) { return chip('eq', e[0], e[1], c.eq === e[0]); }).join('') + '</div></section>' +
      '<section><h3>مدة الجلسة</h3><div class="opts">' + MINS.map(function (m) { return chip('min', m, m + ' دقيقة', c.min === m); }).join('') + '</div></section>' +
      '<section><h3>أيام التمرين <small>(' + c.wdays.length + ' من ' + c.days + ')</small></h3><div class="opts wds">' + wd + '</div></section>' +
      '<div class="preview"><b>الخطة:</b> ' + preview.days.length + ' أيام · ' + esc(names) + '<br><small>' +
      preview.days[0].ex.length + ' تمارين في الجلسة · راحة ' + preview.rest + ' ثانية بين المجموعات</small></div>' +
      '<button class="save-plan" id="save-plan" type="button">' + (first ? 'اعمل الخطة' : 'حفظ التغييرات') + '</button>' +
      (first ? '' : '<button class="cancel-plan" data-cancel="1" type="button">رجوع</button>') +
      '</div>';
  }

  function setField(field, val) {
    var c = draft;
    if (field === 'days') {
      c.days = +val;
      var all = ['sat', 'sun', 'mon', 'tue', 'wed', 'thu', 'fri'];
      while (c.wdays.length > c.days) c.wdays.pop();
      while (c.wdays.length < c.days) {
        var nx = all.filter(function (w) { return c.wdays.indexOf(w) < 0; })[0];
        if (!nx) break;
        c.wdays.push(nx);
      }
      c.wdays.sort(function (a, b) { return all.indexOf(a) - all.indexOf(b); });
    } else if (field === 'level' || field === 'min') c[field] = +val;
    else c[field] = val;
    viewSetup(false);
  }
  function toggleWd(w) {
    var c = draft, i = c.wdays.indexOf(w);
    if (i >= 0) { if (c.wdays.length <= 1) return; c.wdays.splice(i, 1); }
    else { c.wdays.push(w); if (c.wdays.length > c.days) c.wdays.shift(); }
    viewSetup(false);
  }

  /* ---------------- home ---------------- */
  function viewHome() {
    if (!S.cfg) return viewSetup(true);
    var date = todayISO(), done = doneThisWeek();
    var today = todayDay();
    var target0 = (today && !isDayDone(date, today.id)) ? today : PD.days.filter(function (d) { return done.indexOf(d.id) < 0; })[0];
    var banner;
    if (target0) {
      var np = dayProgress(date, target0.id);
      banner = '<div class="today"><div class="t-txt"><b>' +
        (today && today.id === target0.id ? 'النهارده ' : 'الجاي ') + PL.weekName(target0.wd) + ' — ' + esc(target0.name) + '</b>' +
        '<small>' + (np.done ? np.done + ' من ' + np.total + ' مجموعة خلصت' : target0.ex.length + ' تمارين · ' + totalSets(target0) + ' مجموعة') + '</small></div>' +
        '<button class="t-btn" data-go="' + target0.id + '" type="button">يلا بينا</button></div>';
    } else {
      banner = '<div class="today"><div class="t-txt"><b>خلصت كل أيام الأسبوع</b><small>برافو — الأسبوع الجاي زوّد عدتين على كل تمرين</small></div></div>';
    }
    var cards = PD.days.map(function (day, i) {
      var p = dayProgress(date, day.id), isDone = isDayDone(date, day.id);
      return '<button class="daycard' + (isDone ? ' is-done' : '') + '" data-go="' + day.id + '" style="--i:' + (i + 1) + '" type="button">' +
        '<div class="daycard-top"><span class="day-letter">' + (i + 1) + '</span>' +
        '<div><h3>' + esc(day.name) + '</h3><div class="meta">' + PL.weekName(day.wd) + ' · ' + day.ex.length + ' تمارين · ' + totalSets(day) + ' مجموعة</div></div></div>' +
        '<div class="daycard-foot">' +
        (isDone ? '<span class="done-flag">' + CHECK + ' خلصته</span>' : '<div class="bar"><i style="width:' + p.pct + '%"></i></div>') +
        '<span class="go">افتح ›</span></div></button>';
    }).join('');
    app.innerHTML = '<div class="fade">' + banner +
      '<div class="section-head"><h2>خطة الأسبوع</h2><span>' + PD.days.length + ' أيام · ' + esc(PD.goalLabel) + '</span></div>' +
      '<div class="day-list stagger">' + cards + '</div>' +
      '<button class="change-plan" data-settings="1" type="button">تغيير النظام</button></div>';
  }
  /* ---------------- day ---------------- */
  function viewDay(dayId) {
    var day = dayById(dayId);
    if (!day) return viewHome();
    var date = todayISO(), w = weekIndex(), p = dayProgress(date, dayId);
    var exs = day.ex.map(function (ex, idx) {
      var c = setCount(ex), d = setsDone(date, dayId, ex.id), done = d >= c, open = !!openEx[ex.id];
      var chips = '';
      for (var i = 1; i <= c; i++) {
        chips += '<button class="set' + (i <= d ? ' on' : '') + '" data-set="' + ex.id + '" data-i="' + i + '" type="button" aria-label="مجموعة ' + i + '">' +
          (i <= d ? CHECK : i) + '</button>';
      }
      chips += '<button class="set-done' + (done ? ' on' : '') + '" data-alldone="' + ex.id + '" type="button">' + (done ? 'خلصت ' + CHECK : 'خلصت') + '</button>';
      var videoBtn = ex.vid
        ? '<button class="btn-video" data-video="' + ex.id + '" type="button"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z" fill="currentColor"/></svg>شوف الفيديو</button>'
        : '<button class="btn-video ghost" data-video="' + ex.id + '" type="button">الشرح بالتفصيل</button>';
      return '<article class="ex' + (done ? ' is-done' : '') + (open ? ' is-open' : '') + '" data-ex="' + ex.id + '" style="--i:' + (idx + 1) + '">' +
        '<div class="ex-head"><span class="ex-n">' + (idx + 1) + '</span>' +
        '<div class="ex-titles"><h4>' + esc(ex.ar) + '</h4><div class="en">' + esc(ex.en) + '</div></div>' +
        '<div class="dose">' + doseHTML(ex) + '</div></div>' +
        '<div class="ex-sub">' + targetLine(ex, w) + '</div>' +
        '<div class="sets">' + chips + '</div>' +
        '<div class="ex-actions">' + videoBtn +
        '<button class="btn-more" data-more="' + ex.id + '" type="button">' + (open ? 'اقفل الشرح' : 'الشرح') + '</button></div>' +
        '<div class="ex-detail">' +
        '<div class="detail-row"><span class="tag t-ok">اعملها صح</span><span>' + numIso(esc(ex.correct)) + '</span></div>' +
        '<div class="detail-row"><span class="tag t-mis">أشهر غلطة</span><span>' + numIso(esc(ex.mistake)) + '</span></div>' +
        '<div class="detail-row"><span class="tag t-easy">صعب عليك؟</span><span>' + numIso(esc(ex.easier)) + '</span></div>' +
        (ex.vid ? '<div class="watch">الفيديو: ' + esc(ex.ch) + ' · ' + esc(ex.dur) + (ex.lang === 'ar' ? ' · عربي' : ' · إنجليزي') + '</div>'
          : '<div class="watch">الحركة دي مالهاش فيديو — الشرح المكتوب فوق كفاية</div>') +
        '</div></article>';
    }).join('');
    var warm = window.WARM.map(function (t, i) { return '<li><i>' + (i + 1) + '</i><span>' + esc(t) + '</span></li>'; }).join('');
    app.innerHTML = '<div class="fade">' +
      '<button class="back" data-back="1" type="button">‹ كل الأيام</button>' +
      '<div class="day-title"><span class="day-letter">' + (PD.days.indexOf(day) + 1) + '</span><div><h2>' + esc(day.name) + '</h2>' +
      '<div class="day-wd">' + PL.weekName(day.wd) + ' · ' + day.ex.length + ' تمارين · ' + totalSets(day) + ' مجموعة</div></div></div>' +
      '<div class="daybar' + (p.pct >= 100 ? ' full' : '') + '" id="daybar">' +
      '<div class="lbl"><span>تقدم النهارده</span><b dir="ltr"><span class="num">' + p.done + ' / ' + p.total + '</span> · <span class="num" id="daypct">' + p.pct + '%</span></b></div>' +
      '<div class="track"><i style="width:' + p.pct + '%"></i></div></div>' +
      '<section class="warmup" id="warmup"><button class="warmup-head" data-warm="1" type="button">' +
      '<span class="w-ico"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M12 3s5 4.2 5 8.6a5 5 0 0 1-10 0c0-1.6.7-3 1.6-4.2.4 1 1.2 1.9 2.1 2.2C10.9 7.6 11.4 5.2 12 3z" fill="currentColor"/></svg></span>' +
      '<div><b>تسخين 5 دقايق</b><small>قبل أي تمرين — مهم عشان متتعبش</small></div>' +
      '<span class="chev">⌄</span></button>' +
      '<ul class="warmup-list">' + warm + '<li><div class="warmup-timer"><button class="w-btn" data-warm-timer="300" type="button">ابدأ مؤقت التسخين 5:00</button></div></li></ul></section>' +
      '<div class="ex-list stagger">' + exs + '</div></div>';
  }

  /* ---------------- progress ---------------- */
  function viewProgress() {
    if (!S.cfg) return viewSetup(true);
    var w = weekIndex(), done = doneThisWeek(), sessions = countSessions();
    var grid = PD.days.map(function (day) {
      var isDone = done.indexOf(day.id) >= 0;
      return '<div class="wk-day' + (isDone ? ' is-done' : '') + '"><div class="d">' + PL.weekName(day.wd) + '</div><div class="s">' + esc(day.name) + '</div><div class="t">' + (isDone ? 'خلصته ✓' : 'لسه') + '</div></div>';
    }).join('');
    var plan = PD.days.map(function (day, di) {
      var rows = day.ex.map(function (ex) {
        var t = target(ex, w);
        var right = '<span class="tg num"><bdi dir="ltr">' + t.val + '</bdi> ' + t.unit + '</span>';
        var sub = t.capped ? '<div class="plan-row plan-hard"><span class="nm">صعّب الحركة: ' + esc(ex.prog.hard) + '</span></div>' : '';
        return '<div class="plan-row"><span class="nm">' + esc(ex.ar) + '</span>' + right + '</div>' + sub;
      }).join('');
      return '<div class="plan-card" style="--i:' + (di + 3) + '"><div class="section-head" style="margin:0 0 6px"><h2>' + esc(day.name) + ' — ' + PL.weekName(day.wd) + '</h2></div>' + rows + '</div>';
    }).join('');
    var c = S.cfg;
    var sum = [
      ['الهدف', PL.GOALS[c.goal].label],
      ['الأيام', c.days + ' في الأسبوع'],
      ['المستوى', c.level === 1 ? 'مبتدئ' : (c.level === 2 ? 'متوسط' : 'متقدم')],
      ['الأدوات', c.eq === 'none' ? 'بدون أدوات' : (c.eq === 'light' ? 'أوزان بسيطة' : 'جيم')],
      ['الجلسة', c.min + ' دقيقة']
    ].map(function (r) { return '<div class="sum-row"><span>' + r[0] + '</span><b>' + esc(r[1]) + '</b></div>'; }).join('');

    app.innerHTML = '<div class="fade stagger">' +
      '<div class="p-hero" style="--i:0"><h2>أسبوع ' + (w + 1) + '</h2><p>كل أسبوع زوّد عدتين على كل تمرين، ولما توصل <bdi dir="ltr">3×15</bdi> صعّب الحركة.</p>' +
      '<div class="p-stats"><div class="stat"><b class="num">' + sessions + '</b><small>جلسة خلصتها</small></div>' +
      '<div class="stat"><b class="num">' + done.length + '/' + PD.days.length + '</b><small>أيام الأسبوع ده</small></div>' +
      '<div class="stat"><b class="num">' + (w + 1) + '</b><small>الأسبوع</small></div></div></div>' +
      '<div class="section-head" style="--i:1"><h2>نظامك الحالي</h2><span>' + esc(PD.goalLabel) + '</span></div>' +
      '<div class="plan-card sum" style="--i:2">' + sum + '<button class="change-plan" data-settings="1" type="button">تغيير النظام</button></div>' +
      '<div class="section-head" style="--i:2"><h2>أيام الأسبوع ده</h2><span>' + PD.days.length + ' أيام</span></div>' +
      '<div class="week-grid" style="--i:2">' + grid + '</div>' +
      '<div class="section-head" style="--i:3"><h2>هدف كل تمرين الأسبوع ده</h2><span>تدرج تلقائي</span></div>' +
      plan +
      '<p class="note" style="--i:9">لو حسّيت إن التمرين بقى سهل، ابدأ بالتدرج اللي فوق. ولو وجعك حاجة، وقف وارتاح يوم.</p>' +
      '<p class="note" style="--i:10">عشان يفتح من غير نت: افتح التطبيق مرة وانتى متوصل، وبعدها من قائمة المتصفح اختار «إضافة إلى الشاشة الرئيسية».</p>' +
      '<button class="reset" id="reset" type="button">ابدأ من جديد (هيمسح تقدم الخطة دي)</button>' +
      '</div>';
    var rst = document.getElementById('reset'), armed = false;
    rst.addEventListener('click', function () {
      if (!armed) {
        armed = true; rst.textContent = 'متأكد؟ دوس تاني'; rst.style.color = '#FFAE7E';
        setTimeout(function () { armed = false; rst.textContent = 'ابدأ من جديد (هيمسح تقدم الخطة دي)'; rst.style.color = ''; }, 4000);
        return;
      }
      S.plans[cfgKey(S.cfg)] = { start: todayISO(), log: {} };
      save(); toast('بدأنا من جديد'); location.hash = '#/';
    });
  }

  /* ---------------- in-place sync ---------------- */
  function syncDay(dayId, opts) {
    opts = opts || {};
    var date = todayISO(), day = dayById(dayId);
    day.ex.forEach(function (ex) {
      var card = app.querySelector('.ex[data-ex="' + ex.id + '"]');
      if (!card) return;
      var c = setCount(ex), d = setsDone(date, dayId, ex.id), done = d >= c;
      var chips = card.querySelectorAll('.set');
      for (var i = 0; i < chips.length; i++) {
        var on = (i + 1) <= d;
        chips[i].classList.toggle('on', on);
        if (on) chips[i].innerHTML = CHECK; else chips[i].textContent = String(i + 1);
      }
      var allBtn = card.querySelector('[data-alldone]');
      if (allBtn) { allBtn.classList.toggle('on', done); allBtn.innerHTML = done ? 'خلصت ' + CHECK : 'خلصت'; }
      var wasDone = card.classList.contains('is-done');
      card.classList.toggle('is-done', done);
      if (done && !wasDone && opts.justEx === ex.id) {
        card.classList.remove('just-done'); void card.offsetWidth; card.classList.add('just-done');
      }
    });
    if (opts.chip) {
      var chipEl = app.querySelector('.set[data-set="' + opts.chip.id + '"][data-i="' + opts.chip.i + '"]');
      if (chipEl) { chipEl.classList.remove('just'); void chipEl.offsetWidth; chipEl.classList.add('just'); }
    }
    var bar = document.getElementById('daybar');
    if (bar) {
      var p = dayProgress(date, dayId);
      bar.querySelector('.track>i').style.width = p.pct + '%';
      bar.querySelector('.num').textContent = p.done + ' / ' + p.total;
      var pc = document.getElementById('daypct');
      if (pc) pc.textContent = p.pct + '%';
      bar.classList.toggle('full', p.pct >= 100);
    }
    updateRing(); updateChip();
    if (isDayDone(date, dayId) && !doneNotified[date + dayId]) {
      doneNotified[date + dayId] = 1;
      M.celebrate(); M.buzz([40, 60, 120]);
      toast('خلصت ' + day.name + ' كله — برافو');
    }
  }

  /* ---------------- rest timer ---------------- */
  var rt = { left: 0, total: 75, id: null, running: false };
  var CIRC = 2 * Math.PI * 24;
  function fmt(s) { return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); }
  function paintRest() {
    var t = document.getElementById('rest-time');
    t.textContent = fmt(Math.max(0, rt.left));
    var arc = document.getElementById('rest-arc');
    if (arc) {
      arc.style.strokeDasharray = CIRC + ' ' + CIRC;
      arc.style.strokeDashoffset = CIRC * (1 - Math.max(0, Math.min(1, rt.left / rt.total)));
    }
    restbar.classList.toggle('done', rt.left <= 0);
    document.getElementById('rest-toggle').textContent = rt.running ? 'وقف' : (rt.left <= 0 ? 'تمام' : 'كمّل');
    Array.prototype.forEach.call(document.querySelectorAll('#rest-opts button'), function (b) {
      b.classList.toggle('is-on', +b.dataset.sec === rt.total);
    });
  }
  function startRest(sec) {
    rt.total = sec || S.rest || 60; rt.left = rt.total; rt.running = true;
    restbar.hidden = false; document.body.classList.add('rest-on'); paintRest();
    clearInterval(rt.id);
    rt.id = setInterval(function () {
      if (!rt.running) return;
      rt.left--; paintRest();
      var t = document.getElementById('rest-time');
      if (rt.left <= 5 && rt.left > 0) { t.classList.remove('tick'); void t.offsetWidth; t.classList.add('tick'); }
      if (rt.left <= 0) {
        clearInterval(rt.id); rt.running = false;
        beep(); M.buzz([120, 80, 120]);
        M.burst(window.innerWidth / 2, window.innerHeight - 150, 24, 2.4);
      }
    }, 1000);
  }
  function stopRest() {
    clearInterval(rt.id); rt.running = false;
    restbar.hidden = true; restbar.classList.remove('done');
    document.body.classList.remove('rest-on');
  }
  function beep() {
    try {
      var C = window.AudioContext || window.webkitAudioContext; if (!C) return;
      var ac = new C(), o = ac.createOscillator(), g = ac.createGain();
      o.type = 'sine'; o.frequency.value = 880; g.gain.value = 0.12;
      o.connect(g); g.connect(ac.destination); o.start();
      o.frequency.setValueAtTime(1180, ac.currentTime + 0.18);
      o.stop(ac.currentTime + 0.36);
      setTimeout(function () { ac.close(); }, 700);
    } catch (e) {}
  }

  /* ---------------- video / detail sheet ---------------- */
  function openVideo(id) {
    var ex = findEx(id); if (!ex) return;
    var dose = '<bdi dir="ltr">' + (ex.sets && ex.sets !== '-' ? ex.sets + '×' : '') + esc(ex.reps) + ' ' + esc(ex.unit) + '</bdi>';
    var body = '<div class="sheet-head"><h3>' + (ex.local ? dose : esc(ex.ar) + ' — ' + dose) + '</h3>' +
      '<button class="x-btn" data-close="1" type="button">✕</button></div>';
    if (ex.local) {
      body += '<div class="frame-wrap"><video class="exvid" controls playsinline preload="metadata" poster="' + esc(ex.poster) + '" src="' + esc(ex.local) + '"></video>' +
        '<div class="vid-load" aria-hidden="true"><span></span><span></span><span></span></div></div>' +
        '<div class="sheet-detail">' +
        '<div class="detail-row"><span class="tag t-ok">اعملها صح</span><span>' + numIso(esc(ex.correct)) + '</span></div>' +
        '<div class="detail-row"><span class="tag t-mis">أشهر غلطة</span><span>' + numIso(esc(ex.mistake)) + '</span></div>' +
        '<div class="detail-row"><span class="tag t-easy">صعب عليك؟</span><span>' + numIso(esc(ex.easier)) + '</span></div></div>' +
        '<p class="sheet-note">الفيديو صامت — الشرح المكتوب فوق هو الدليل، والأرقام بتاعتك من الخطة. الفيديو بينزل مرة واحدة وبيشتغل بعد كده من غير إنترنت.</p>';
    } else if (ex.vid) {
      body += '<div class="frame-wrap"><iframe src="https://www.youtube-nocookie.com/embed/' + ex.vid + '?rel=0&modestbranding=1&playsinline=1&hl=ar" title="' + esc(ex.ar) + '" allow="accelerometer;autoplay;clipboard-write;encrypted-media;gyroscope;picture-in-picture" allowfullscreen loading="lazy"></iframe></div>' +
        '<div class="sheet-links"><a class="pri" href="https://www.youtube.com/watch?v=' + ex.vid + '" target="_blank" rel="noopener">افتح على يوتيوب</a></div>';
    } else {
      body += '<div class="sheet-detail">' +
        '<div class="detail-row"><span class="tag t-ok">اعملها صح</span><span>' + numIso(esc(ex.correct)) + '</span></div>' +
        '<div class="detail-row"><span class="tag t-mis">أشهر غلطة</span><span>' + numIso(esc(ex.mistake)) + '</span></div>' +
        '<div class="detail-row"><span class="tag t-easy">صعب عليك؟</span><span>' + numIso(esc(ex.easier)) + '</span></div>' +
        '<p class="sheet-note">الحركة دي مالهاش فيديو في المكتبة، فالشرح المكتوب هو الدليل.</p></div>';
    }
    sheetBody.innerHTML = body;
    sheet.hidden = false;
    var vd = sheetBody.querySelector('video.exvid');
    if (vd) {
      var kill = function () { var l = sheetBody.querySelector('.vid-load'); if (l) l.remove(); vd.setAttribute('data-ready', '1'); };
      if (vd.readyState >= 2) kill();
      vd.addEventListener('loadeddata', kill, { once: true });
      vd.addEventListener('canplay', kill, { once: true });
      setTimeout(kill, 4000);
    }
  }
  function closeSheet() {
    var v = sheetBody.querySelector('video'); if (v) { try { v.pause(); } catch (e) {} }
    sheet.hidden = true; sheetBody.innerHTML = '';
  }

  /* ---------------- welcome ---------------- */
  function maybeWelcome() {
    var w = document.getElementById('welcome');
    if (!w || !S.cfg || S.lastWelcome === todayISO()) return;
    var t = todayDay();
    if (!t || isDayDone(todayISO(), t.id)) { S.lastWelcome = todayISO(); save(); return; }
    document.getElementById('w-title').textContent = 'النهارده ' + PL.weekName(t.wd);
    document.getElementById('w-sub').textContent = esc(t.name) + ' · ' + t.ex.length + ' تمارين · ' + t.ex.length + '×';
    document.getElementById('w-sub').textContent = esc(t.name) + ' · ' + t.ex.length + ' تمارين';
    w.hidden = false;
    var hide = function () { w.hidden = true; };
    document.getElementById('w-go').onclick = hide;
    setTimeout(hide, 2800);
    S.lastWelcome = todayISO(); save();
  }

  /* ---------------- events ---------------- */
  document.addEventListener('click', function (ev) {
    var t = ev.target.closest('[data-go],[data-back],[data-more],[data-video],[data-set],[data-alldone],[data-warm],[data-warm-timer],[data-close],[data-tab],[data-settings],[data-cancel],[data-wd]');
    if (!t) return;
    if (t.dataset.set && t.dataset.set.indexOf(':') > 0) { var p = t.dataset.set.split(':'); setField(p[0], p[1]); return; }
    if (t.dataset.wd) { toggleWd(t.dataset.wd); return; }
    if (t.dataset.cancel) { draft = null; location.hash = '#/progress'; return; }
    if (t.dataset.settings) { draft = JSON.parse(JSON.stringify(S.cfg)); location.hash = '#/setup'; return; }
    if (t.dataset.go) { location.hash = '#/day/' + t.dataset.go; return; }
    if (t.dataset.back) { location.hash = '#/'; return; }
    if (t.dataset.tab) { location.hash = t.dataset.tab === 'progress' ? '#/progress' : '#/'; return; }
    if (t.dataset.close) { closeSheet(); return; }
    if (t.dataset.warm) { document.getElementById('warmup').classList.toggle('is-open'); return; }
    if (t.dataset.warmTimer) { startRest(+t.dataset.warmTimer); return; }
    if (t.dataset.video) { openVideo(t.dataset.video); return; }
    if (t.dataset.more) {
      var card = t.closest('.ex'), oid = card.dataset.ex;
      openEx[oid] = !openEx[oid];
      card.classList.toggle('is-open', !!openEx[oid]);
      t.textContent = openEx[oid] ? 'اقفل الشرح' : 'الشرح';
      return;
    }
    if (t.dataset.alldone) {
      var aid = t.dataset.alldone, aex = findEx(aid);
      if (!aex || route.view !== 'day') return;
      var as = ensure(todayISO(), route.day), ac = setCount(aex);
      var wasAll = (as.sets[aid] || 0) >= ac;
      as.sets[aid] = wasAll ? 0 : ac;
      save();
      if (!wasAll) { M.buzz(35); startRest(S.rest); M.pop(t); }
      syncDay(route.day, { justEx: aid });
      return;
    }
    if (t.dataset.set) {
      if (route.view !== 'day') return;
      var exId = t.dataset.set, i = +t.dataset.i, date = todayISO();
      var s = ensure(date, route.day), cur = s.sets[exId] || 0;
      s.sets[exId] = (cur === i) ? i - 1 : i;
      save();
      if (s.sets[exId] >= i) { M.buzz(25); startRest(S.rest); M.pop(t); }
      syncDay(route.day, { chip: { id: exId, i: i }, justEx: exId });
      return;
    }
  });

  document.addEventListener('click', function (ev) {
    if (ev.target.id === 'save-plan') {
      var first = !S.cfg;
      S.cfg = JSON.parse(JSON.stringify(draft));
      S.cfg.wdays = S.cfg.wdays.slice(0, S.cfg.days);
      rebuild(); save(); draft = null;
      toast(first ? 'الخطة جاهزة' : 'اتغيرت الخطة');
      location.hash = '#/';
      if (location.hash === '#/') render();
      return;
    }
  });
  document.getElementById('sheet-backdrop').addEventListener('click', closeSheet);
  document.getElementById('rest-skip').addEventListener('click', stopRest);
  document.getElementById('rest-toggle').addEventListener('click', function () {
    if (rt.left <= 0) { stopRest(); return; }
    rt.running = !rt.running; paintRest();
  });
  document.getElementById('rest-opts').addEventListener('click', function (ev) {
    var b = ev.target.closest('button[data-sec]'); if (!b) return;
    S.rest = +b.dataset.sec; save(); startRest(S.rest);
  });

  /* ---------------- router ---------------- */
  function render() {
    var h = location.hash || '#/';
    var m = h.match(/^#\/day\/(D\d)$/);
    if (!S.cfg) { route = { view: 'setup', day: '' }; viewSetup(true); return; }
    if (m) { route = { view: 'day', day: m[1] }; }
    else if (h === '#/progress') { route = { view: 'progress', day: '' }; }
    else if (h === '#/setup') { route = { view: 'setup', day: '' }; }
    else { route = { view: 'home', day: '' }; }
    Array.prototype.forEach.call(document.querySelectorAll('.tab'), function (b) {
      b.classList.toggle('is-on', (route.view === 'progress' ? 'progress' : 'train') === b.dataset.tab);
    });
    M.swap(function () {
      if (route.view === 'day') viewDay(route.day);
      else if (route.view === 'progress') viewProgress();
      else if (route.view === 'setup') viewSetup(!S.cfg);
      else viewHome();
      window.scrollTo(0, 0);
    });
    updateRing(); updateChip();
  }
  window.addEventListener('hashchange', render);
  if (S.cfg) rebuild();
  render();
  setTimeout(maybeWelcome, 500);

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', function () { navigator.serviceWorker.register('sw.js').catch(function () {}); });
  }
})();
