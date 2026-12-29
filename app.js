(function () {
  'use strict';
  var D = window.DATA, M = window.MOTION;
  var KEY = 'hw.v1';
  var app = document.getElementById('app');
  var sheet = document.getElementById('sheet');
  var sheetBody = document.getElementById('sheet-body');
  var restbar = document.getElementById('restbar');
  var CHECK = '<svg class="chk" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12.6l5.3 5.3L20 7.2"/></svg>';

  /* ---------------- state ---------------- */
  function todayISO() {
    var d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  function parseISO(s) { var p = s.split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function isoOf(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function addDays(s, n) { var d = parseISO(s); d.setDate(d.getDate() + n); return d; }

  var S = load();
  function load() {
    try {
      var raw = localStorage.getItem(KEY);
      if (raw) { var o = JSON.parse(raw); if (o && o.start) return o; }
    } catch (e) {}
    return { start: todayISO(), log: {}, rest: 75, lastWelcome: '' };
  }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} }

  function weekIndex() { return Math.max(0, Math.floor((parseISO(todayISO()) - parseISO(S.start)) / 86400000 / 7)); }
  function weekStart(w) { return addDays(S.start, w * 7); }
  function session(date, dayId) { return (S.log[date] && S.log[date][dayId]) || null; }
  function ensure(date, dayId) {
    S.log[date] = S.log[date] || {};
    S.log[date][dayId] = S.log[date][dayId] || { sets: {} };
    return S.log[date][dayId];
  }
  function setsDone(date, dayId, exId) { var s = session(date, dayId); return (s && s.sets[exId]) || 0; }
  function setCount(ex) { return Math.max(1, parseInt(ex.sets, 10) || 1); }
  function totalSets(day) { return day.ex.reduce(function (a, e) { return a + setCount(e); }, 0); }
  function dayById(id) { return D.days.filter(function (d) { return d.id === id; })[0]; }
  function findEx(id) {
    for (var i = 0; i < D.days.length; i++) {
      var f = D.days[i].ex.filter(function (e) { return e.id === id; })[0];
      if (f) return f;
    }
    return null;
  }
  function isDayDone(date, dayId) {
    var day = dayById(dayId);
    if (!day) return false;
    return day.ex.every(function (ex) { return setsDone(date, dayId, ex.id) >= setCount(ex); });
  }
  function dayProgress(date, dayId) {
    var day = dayById(dayId), tot = 0, done = 0;
    day.ex.forEach(function (ex) { var c = setCount(ex); tot += c; done += Math.min(c, setsDone(date, dayId, ex.id)); });
    return { done: done, total: tot, pct: Math.round(done / tot * 100) };
  }
  function completedDaysThisWeek() {
    var out = [], w = weekIndex(), base = weekStart(w);
    for (var i = 0; i < 7; i++) {
      var d = isoOf(base);
      D.days.forEach(function (day) { if (isDayDone(d, day.id) && out.indexOf(day.id) < 0) out.push(day.id); });
      base.setDate(base.getDate() + 1);
    }
    return out;
  }
  function totalSessions() {
    var n = 0;
    Object.keys(S.log).forEach(function (date) {
      D.days.forEach(function (day) { if (isDayDone(date, day.id)) n++; });
    });
    return n;
  }

  /* ---------------- progression ---------------- */
  function target(ex, w) {
    var p = ex.prog, val = Math.min(p.high + p.step * w, p.cap);
    return { val: val, capped: val >= p.cap, unit: p.unit };
  }
  function targetLine(ex, w) {
    var t = target(ex, w);
    var out = '<span class="target">هدف الأسبوع ده: <bdi dir="ltr">' + t.val + '</bdi> ' + t.unit + '</span>';
    if (t.capped) out += '<span class="hard-line">صعّب الحركة: ' + esc(ex.prog.hard) + '</span>';
    return out;
  }

  /* ---------------- helpers ---------------- */
  var openEx = {}, doneNotified = {};
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]; }); }
  function numIso(s) { return String(s).replace(/(\d+(?:[.,]\d+)?\s*[°%]?)/g, '<bdi dir="ltr">$1</bdi>'); }
  function buzz(ms) { M.buzz(ms); }
  function toast(msg) {
    var t = document.createElement('div');
    t.className = 'toast';
    t.textContent = msg;
    document.body.appendChild(t);
    setTimeout(function () { if (t.parentNode) t.parentNode.removeChild(t); }, 1800);
  }

  /* ---------------- header ---------------- */
  var lastRingPct = -1;
  function updateRing() {
    var pct;
    if (route.view === 'day') pct = dayProgress(todayISO(), route.day).pct / 100;
    else pct = completedDaysThisWeek().length / 3;
    var c = document.getElementById('ring-fg');
    if (c) M.ring(c, pct);
    if (lastRingPct >= 0 && pct > lastRingPct + 0.001) {
      var h = document.getElementById('hdr-heart');
      if (h) { h.classList.remove('fast'); void h.offsetWidth; h.classList.add('fast'); }
    }
    lastRingPct = pct;
  }
  function updateChip() {
    var done = completedDaysThisWeek().length;
    document.getElementById('week-num').textContent = 'أسبوع ' + (weekIndex() + 1);
    document.getElementById('week-days').textContent = done + '/3';
  }

  /* ---------------- views ---------------- */
  function viewHome() {
    var date = todayISO(), doneIds = completedDaysThisWeek();
    var next = D.days.filter(function (d) { return doneIds.indexOf(d.id) < 0; })[0];
    var banner;
    if (next) {
      var np = dayProgress(date, next.id);
      banner = '<div class="today">' +
        '<div class="t-txt"><b>' + (doneIds.length ? 'النهارده: يوم ' + next.id : 'ابدأ بيوم ' + next.id) + ' — ' + esc(next.title) + '</b>' +
        '<small>' + (np.done ? np.done + ' من ' + np.total + ' مجموعة خلصت' : next.ex.length + ' تمارين · من غير أدوات') + '</small></div>' +
        '<button class="t-btn" data-go="' + next.id + '" type="button">يلا بينا</button></div>';
    } else {
      banner = '<div class="today"><div class="t-txt"><b>خلصت التلات أيام الأسبوع ده</b><small>برافو عليك — الأسبوع الجاي زوّد عدتين على كل تمرين</small></div></div>';
    }
    var cards = D.days.map(function (day, i) {
      var p = dayProgress(date, day.id), done = isDayDone(date, day.id);
      return '<button class="daycard' + (done ? ' is-done' : '') + '" data-go="' + day.id + '" style="--i:' + (i + 1) + '" type="button">' +
        '<div class="daycard-top"><span class="day-letter">' + day.id + '</span>' +
        '<div><h3>' + esc(day.title) + '</h3><div class="meta">' + day.ex.length + ' تمارين · ' + totalSets(day) + ' مجموعة</div></div></div>' +
        '<div class="daycard-foot">' +
        (done ? '<span class="done-flag">' + CHECK + ' خلصته</span>' : '<div class="bar"><i style="width:' + p.pct + '%"></i></div>') +
        '<span class="go">افتح ›</span></div></button>';
    }).join('');
    app.innerHTML = '<div class="fade">' + banner +
      '<div class="section-head"><h2>أيام التمرين</h2><span>3 أيام في الأسبوع</span></div>' +
      '<div class="day-list stagger">' + cards + '</div></div>';
  }

  function viewDay(dayId) {
    var day = dayById(dayId);
    if (!day) return viewHome();
    var date = todayISO(), w = weekIndex();
    var p = dayProgress(date, dayId);
    var exs = day.ex.map(function (ex, idx) {
      var c = setCount(ex), d = setsDone(date, dayId, ex.id), done = d >= c, open = !!openEx[ex.id];
      var chips = '';
      for (var i = 1; i <= c; i++) {
        chips += '<button class="set' + (i <= d ? ' on' : '') + '" data-set="' + ex.id + '" data-i="' + i + '" type="button" aria-label="مجموعة ' + i + '">' +
          (i <= d ? CHECK : i) + '</button>';
      }
      chips += '<button class="set-done' + (done ? ' on' : '') + '" data-alldone="' + ex.id + '" type="button">' + (done ? 'خلصت ' + CHECK : 'خلصت') + '</button>';
      return '<article class="ex' + (done ? ' is-done' : '') + (open ? ' is-open' : '') + '" data-ex="' + ex.id + '" style="--i:' + (idx + 1) + '">' +
        '<div class="ex-head"><span class="ex-n">' + ex.n + '</span>' +
        '<div class="ex-titles"><h4>' + esc(ex.ar) + '</h4><div class="en">' + esc(ex.en) + '</div></div>' +
        '<div class="dose">' + doseHTML(ex) + '</div></div>' +
        '<div class="ex-sub">' + targetLine(ex, w) + '</div>' +
        '<div class="sets">' + chips + '</div>' +
        '<div class="ex-actions">' +
        '<button class="btn-video" data-video="' + ex.id + '" type="button"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z" fill="currentColor"/></svg>شوف الفيديو</button>' +
        '<button class="btn-more" data-more="' + ex.id + '" type="button">' + (open ? 'اقفل الشرح' : 'الشرح') + '</button></div>' +
        '<div class="ex-detail">' +
        '<div class="detail-row"><span class="tag t-ok">اعملها صح</span><span>' + numIso(esc(ex.correct)) + '</span></div>' +
        '<div class="detail-row"><span class="tag t-mis">أشهر غلطة</span><span>' + numIso(esc(ex.mistake)) + '</span></div>' +
        '<div class="detail-row"><span class="tag t-easy">صعب عليك؟</span><span>' + numIso(esc(ex.easier)) + '</span></div>' +
        '<div class="watch">الفيديو: ' + esc(ex.channel) + ' · ' + esc(ex.dur) + (ex.lang === 'ar' ? ' · عربي' : ' · إنجليزي') + '</div>' +
        '</div></article>';
    }).join('');

    var warm = D.warmup.map(function (t, i) { return '<li><i>' + (i + 1) + '</i><span>' + esc(t) + '</span></li>'; }).join('');
    app.innerHTML = '<div class="fade">' +
      '<button class="back" data-back="1" type="button">‹ كل الأيام</button>' +
      '<div class="day-title"><span class="day-letter">' + day.id + '</span><h2>' + esc(day.title) + '</h2></div>' +
      '<div class="daybar' + (p.pct >= 100 ? ' full' : '') + '" id="daybar">' +
      '<div class="lbl"><span>تقدم النهارده</span><b><span class="num" dir="ltr">' + p.done + ' / ' + p.total + '</span> · <span class="num" dir="ltr">' + p.pct + '%</span></b></div>' +
      '<div class="track"><i style="width:' + p.pct + '%"></i></div></div>' +
      '<section class="warmup" id="warmup"><button class="warmup-head" data-warm="1" type="button">' +
      '<span class="w-ico"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M12 3s5 4.2 5 8.6a5 5 0 0 1-10 0c0-1.6.7-3 1.6-4.2.4 1 1.2 1.9 2.1 2.2C10.9 7.6 11.4 5.2 12 3z" fill="currentColor"/></svg></span>' +
      '<div><b>تسخين 5 دقايق</b><small>قبل أي تمرين — مهم عشان متتعبش</small></div>' +
      '<span class="chev">⌄</span></button>' +
      '<ul class="warmup-list">' + warm + '<li><div class="warmup-timer"><button class="w-btn" data-warm-timer="300" type="button">ابدأ مؤقت التسخين 5:00</button></div></li></ul></section>' +
      '<div class="ex-list stagger">' + exs + '</div></div>';
  }

  function doseHTML(ex) {
    var m = String(ex.reps).match(/^\s*(\d+\s*[-–]\s*\d+|\d+)\s*(.*)$/);
    var nums = m ? m[1] : String(ex.reps), unit = m ? m[2] : '';
    var pre = (ex.sets && ex.sets !== '-') ? ex.sets + '×' : '';
    return '<b class="num" dir="ltr">' + pre + nums + '</b>' + (unit ? '<small>' + esc(unit) + '</small>' : '');
  }

  function viewProgress() {
    var w = weekIndex(), doneIds = completedDaysThisWeek(), sessions = totalSessions();
    var grid = D.days.map(function (day) {
      var done = doneIds.indexOf(day.id) >= 0;
      return '<div class="wk-day' + (done ? ' is-done' : '') + '"><div class="d">يوم ' + day.id + '</div><div class="s">' + (done ? 'خلصته ✓' : 'لسه') + '</div></div>';
    }).join('');
    var plan = D.days.map(function (day, di) {
      var rows = day.ex.map(function (ex) {
        var t = target(ex, w);
        var right = '<span class="tg num"><bdi dir="ltr">' + t.val + '</bdi> ' + t.unit + '</span>';
        var sub = t.capped ? '<div class="plan-row plan-hard"><span class="nm">صعّب الحركة: ' + esc(ex.prog.hard) + '</span></div>' : '';
        return '<div class="plan-row"><span class="nm">' + esc(ex.ar) + '</span>' + right + '</div>' + sub;
      }).join('');
      return '<div class="plan-card" style="--i:' + (di + 3) + '"><div class="section-head" style="margin:0 0 6px"><h2>يوم ' + day.id + ' — ' + esc(day.title) + '</h2></div>' + rows + '</div>';
    }).join('');

    app.innerHTML = '<div class="fade stagger">' +
      '<div class="p-hero" style="--i:0"><h2>أسبوع ' + (w + 1) + '</h2><p>كل أسبوع زوّد عدتين على كل تمرين، ولما توصل <bdi dir="ltr">3×15</bdi> صعّب الحركة.</p>' +
      '<div class="p-stats"><div class="stat"><b class="num">' + sessions + '</b><small>جلسة خلصتها</small></div>' +
      '<div class="stat"><b class="num">' + doneIds.length + '/3</b><small>أيام الأسبوع ده</small></div>' +
      '<div class="stat"><b class="num">' + (w + 1) + '</b><small>الأسبوع</small></div></div></div>' +
      '<div class="section-head" style="--i:1"><h2>أيام الأسبوع ده</h2><span>الهدف 3 أيام</span></div>' +
      '<div class="week-grid" style="--i:2">' + grid + '</div>' +
      '<div class="section-head" style="--i:3"><h2>هدف كل تمرين الأسبوع ده</h2><span>تدرج تلقائي</span></div>' +
      plan +
      '<p class="note" style="--i:9">لو حسّيت إن التمرين بقى سهل، ابدأ بالتدرج اللي فوق. ولو وجعك حاجة، وقف وارتاح يوم.</p>' +
      '<p class="note" style="--i:10">عشان يفتح من غير نت: افتح التطبيق مرة وانتى متوصل، وبعدها من قائمة المتصفح اختار «إضافة إلى الشاشة الرئيسية».</p>' +
      '<button class="reset" id="reset" type="button">ابدأ من جديد (هيمسح التقدم)</button>' +
      '</div>';
    var rst = document.getElementById('reset'), armed = false;
    rst.addEventListener('click', function () {
      if (!armed) {
        armed = true; rst.textContent = 'متأكد؟ دوس تاني'; rst.style.color = '#FFAE7E';
        setTimeout(function () { armed = false; rst.textContent = 'ابدأ من جديد (هيمسح التقدم)'; rst.style.color = ''; }, 4000);
        return;
      }
      S = { start: todayISO(), log: {}, rest: S.rest || 75, lastWelcome: todayISO() };
      save(); toast('بدأنا من جديد'); location.hash = '#/';
    });
  }

  /* ---------------- in-place sync after a tick ---------------- */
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
      if (allBtn) {
        allBtn.classList.toggle('on', done);
        allBtn.innerHTML = done ? 'خلصت ' + CHECK : 'خلصت';
      }
      var wasDone = card.classList.contains('is-done');
      card.classList.toggle('is-done', done);
      if (done && !wasDone && opts.justEx === ex.id) {
        card.classList.remove('just-done'); void card.offsetWidth; card.classList.add('just-done');
      }
    });
    if (opts.chip) {
      var chip = app.querySelector('.set[data-set="' + opts.chip.id + '"][data-i="' + opts.chip.i + '"]');
      if (chip) { chip.classList.remove('just'); void chip.offsetWidth; chip.classList.add('just'); }
      var ab = app.querySelector('[data-alldone="' + opts.chip.id + '"]');
      if (ab && ab.classList.contains('on')) { ab.classList.remove('just'); void ab.offsetWidth; ab.classList.add('just'); }
    }
    var bar = document.getElementById('daybar');
    if (bar) {
      var p = dayProgress(date, dayId);
      bar.querySelector('.track>i').style.width = p.pct + '%';
      bar.querySelector('.num').textContent = p.done + ' / ' + p.total;
      bar.querySelector('.lbl b').lastChild.textContent = ' · ' + p.pct + '%';
      bar.classList.toggle('full', p.pct >= 100);
    }
    updateRing();
    updateChip();
    var finished = isDayDone(date, dayId);
    if (finished && !doneNotified[date + dayId]) {
      doneNotified[date + dayId] = 1;
      M.celebrate();
      M.buzz([40, 60, 120]);
      toast('خلصت يوم ' + dayId + ' كله — برافو');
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
    rt.total = sec || S.rest || 75; rt.left = rt.total; rt.running = true;
    restbar.hidden = false; document.body.classList.add('rest-on'); paintRest();
    clearInterval(rt.id);
    rt.id = setInterval(function () {
      if (!rt.running) return;
      rt.left--;
      paintRest();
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

  /* ---------------- video sheet ---------------- */
  function openVideo(id) {
    var ex = findEx(id); if (!ex) return;
    sheetBody.innerHTML = '<div class="sheet-head"><h3>' + esc(ex.ar) + ' — <bdi dir="ltr">' +
      (ex.sets && ex.sets !== '-' ? ex.sets + '×' : '') + esc(ex.reps) + '</bdi></h3>' +
      '<button class="x-btn" data-close="1" type="button">✕</button></div>' +
      '<div class="frame-wrap"><video id="ex-video" controls playsinline preload="metadata" poster="videos/' + ex.id + '.jpg" src="videos/' + ex.id + '.mp4" title="' + esc(ex.ar) + '"></video></div>' +
      '<div class="sheet-links"><a href="' + ex.video + '" target="_blank" rel="noopener">فيديو أطول على يوتيوب</a>' +
      (ex.alt_video ? '<a href="' + ex.alt_video + '" target="_blank" rel="noopener">فيديو تاني (اختياري)</a>' : '') + '</div>' +
      '<p class="sheet-note">شرح الحركة من صنعنا: الأداء الصح، أشهر غلطة، والبديل الأسهل. الفيديو بينزل مرة واحدة وبيشتغل بعد كده من غير إنترنت.</p>';
    sheet.hidden = false;
    var v = document.getElementById('ex-video');
    if (v) {
      v.addEventListener('error', function () {
        if (!ex.vid || v.dataset.fell) return;
        v.dataset.fell = '1';
        var wrap = v.parentNode;
        wrap.innerHTML = '<iframe src="https://www.youtube-nocookie.com/embed/' + ex.vid + '?rel=0&modestbranding=1&playsinline=1&hl=ar" title="' + esc(ex.ar) + '" allow="accelerometer;autoplay;clipboard-write;encrypted-media;gyroscope;picture-in-picture" allowfullscreen loading="lazy"></iframe>';
      }, { once: true });
    }
  }
  function closeSheet() { sheet.hidden = true; sheetBody.innerHTML = ''; }

  /* ---------------- welcome ---------------- */
  function maybeWelcome() {
    var w = document.getElementById('welcome');
    if (!w || S.lastWelcome === todayISO()) return;
    var doneIds = completedDaysThisWeek();
    var next = D.days.filter(function (d) { return doneIds.indexOf(d.id) < 0; })[0];
    if (!next) { S.lastWelcome = todayISO(); save(); return; }
    document.getElementById('w-title').textContent = 'يلا نبدأ يوم ' + next.id;
    document.getElementById('w-sub').textContent = '5 دقايق تسخين · ' + next.ex.length + ' تمارين · بدون أدوات';
    w.hidden = false;
    var hide = function () { w.hidden = true; };
    document.getElementById('w-go').onclick = hide;
    setTimeout(hide, 2800);
    S.lastWelcome = todayISO(); save();
  }

  /* ---------------- events ---------------- */
  document.addEventListener('click', function (ev) {
    var t = ev.target.closest('[data-go],[data-back],[data-more],[data-video],[data-set],[data-alldone],[data-warm],[data-warm-timer],[data-close],[data-tab]');
    if (!t) return;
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
      if (!wasAll) { M.buzz(35); startRest(S.rest || 75); M.pop(t); }
      syncDay(route.day, { justEx: aid });
      return;
    }
    if (t.dataset.set) {
      if (route.view !== 'day') return;
      var exId = t.dataset.set, i = +t.dataset.i, date = todayISO();
      var s = ensure(date, route.day), cur = s.sets[exId] || 0;
      s.sets[exId] = (cur === i) ? i - 1 : i;
      save();
      if (s.sets[exId] >= i) { M.buzz(25); startRest(S.rest || 75); M.pop(t); }
      syncDay(route.day, { chip: { id: exId, i: i }, justEx: exId });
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
  var route = { view: 'home', day: '' };
  function render() {
    var h = location.hash || '#/';
    var m = h.match(/^#\/day\/([ABC])$/);
    if (m) { route = { view: 'day', day: m[1] }; }
    else if (h === '#/progress') { route = { view: 'progress', day: '' }; }
    else { route = { view: 'home', day: '' }; }
    Array.prototype.forEach.call(document.querySelectorAll('.tab'), function (b) {
      b.classList.toggle('is-on', (route.view === 'progress' ? 'progress' : 'train') === b.dataset.tab);
    });
    M.swap(function () {
      if (route.view === 'day') viewDay(route.day);
      else if (route.view === 'progress') viewProgress();
      else viewHome();
      window.scrollTo(0, 0);
    });
    updateRing();
    updateChip();
  }
  window.addEventListener('hashchange', render);
  render();
  setTimeout(maybeWelcome, 450);

  /* ---------------- pwa ---------------- */
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', function () { navigator.serviceWorker.register('sw.js').catch(function () {}); });
  }
})();
