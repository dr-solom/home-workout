/* Builds a weekly plan from the user's choices. Deterministic: same choices, same plan. */
window.PLAN = (function () {
  var WK = [['sat', 'السبت'], ['sun', 'الأحد'], ['mon', 'الاتنين'], ['tue', 'التلات'], ['wed', 'الأربع'], ['thu', 'الخميس'], ['fri', 'الجمعة']];
  var GOALS = {
    cut: { rep: [12, 15], rest: 45, cardio: true, label: 'تنشيف' },
    bulk: { rep: [8, 12], rest: 90, cardio: false, label: 'تضخيم' },
    fit: { rep: [10, 15], rest: 60, cardio: false, label: 'لياقة وصحة' }
  };
  var SPLITS = {
    2: [['full', 'جسم كله A'], ['full', 'جسم كله B']],
    3: [['upper', 'الجزء العلوي'], ['lower', 'الرجلين'], ['fullcardio', 'جسم كله + كارديو']],
    4: [['upper', 'علوي A'], ['lower', 'سفلي A'], ['upper', 'علوي B'], ['lower', 'سفلي B']],
    5: [['push', 'دفع'], ['pull', 'سحب'], ['legs', 'رجل'], ['uppercore', 'علوي + بطن'], ['fullcardio', 'جسم كله + كارديو']]
  };
  var QUOTA = {
    upper: { push: 0.5, pull: 0.3, core: 0.2 },
    uppercore: { push: 0.3, pull: 0.35, core: 0.35 },
    lower: { legs: 0.8, core: 0.2 },
    legs: { legs: 0.8, core: 0.2 },
    push: { push: 0.8, core: 0.2 },
    pull: { pull: 0.8, core: 0.2 },
    full: { push: 0.3, pull: 0.3, legs: 0.4 },
    fullcardio: { push: 0.3, pull: 0.25, legs: 0.25, cardio: 0.2 }
  };
  var COUNT = { 20: 4, 30: 5, 45: 7 };

  function eqOk(eq, cfgEq) {
    if (eq === 'none') return true;
    if (eq === 'light') return cfgEq === 'light' || cfgEq === 'gym';
    return cfgEq === 'gym';
  }
  function levelCap(l) { return l === 1 ? 1 : (l === 2 ? 2 : 3); }
  function lib() { return (window.LIB || []).filter(function (e) { return eqOk(e.eq, currentEq); }); }
  var currentEq = 'none';

  function pickPool(cat, used) {
    var all = window.LIB || [];
    var pool = all.filter(function (e) {
      return e.cat === cat && eqOk(e.eq, currentEq) && !used[e.id];
    });
    return pool;
  }
  function sortFor(pool, level) {
    return pool.slice().sort(function (a, b) {
      var la = Math.abs(a.lvl - level), lb = Math.abs(b.lvl - level);
      if (la !== lb) return la - lb;
      if (a.lvl !== b.lvl) return level >= 3 ? b.lvl - a.lvl : a.lvl - b.lvl;
      return a.id < b.id ? -1 : 1;
    });
  }

  function repsFor(e, cfg) {
    var g = GOALS[cfg.goal] || GOALS.fit;
    if (e.unit === 'ثانية') return [e.low, e.high];
    if (e.unit === 'دقيقة') {
      if (cfg.min === 20) return [12, 15];
      if (cfg.min === 45) return [25, 30];
      return [15, 20];
    }
    var lo = g.rep[0], hi = g.rep[1];
    if (cfg.level === 1) { lo = Math.max(6, lo - 2); hi = Math.max(lo + 2, hi - 2); }
    if (e.cat === 'core') { lo = Math.max(lo, 12); hi = Math.max(hi, 15); }
    return [lo, hi];
  }

  function makeEx(e, cfg, idx) {
    var r = repsFor(e, cfg);
    var sets = e.unit === 'دقيقة' ? 1 : Math.max(3, Math.min(5, e.sets + (cfg.level - 2)));
    var step = e.unit === 'ثانية' ? 5 : (e.unit === 'دقيقة' ? 5 : 2);
    var cap = e.unit === 'ثانية' ? 60 : (e.unit === 'دقيقة' ? 40 : 15);
    return {
      id: e.id, n: idx, ar: e.ar, en: e.en, cat: e.cat,
      sets: sets, low: r[0], high: r[1], unit: e.unit,
      reps: r[0] === r[1] ? String(r[0]) : r[0] + '-' + r[1],
      correct: e.correct, mistake: e.mistake, easier: e.easier, harder: e.harder || '',
      vid: e.vid || '', ch: e.ch || '', dur: e.dur || '', lang: e.lang || '', alt_vid: e.alt_vid || '',
      local: e.local || '', poster: e.poster || '',
      prog: { low: r[0], high: r[1], unit: e.unit, step: step, cap: cap, hard: e.harder || '' }
    };
  }

  function pickCounts(type, n) {
    var q = QUOTA[type] || QUOTA.full, out = {}, left = n, keys = Object.keys(q);
    keys.forEach(function (k, i) {
      var c = i === keys.length - 1 ? left : Math.max(1, Math.round(q[k] * n));
      c = Math.min(c, left);
      out[k] = c; left -= c;
    });
    while (left > 0) { out[keys[0]]++; left--; }
    return out;
  }

  function build(cfg) {
    currentEq = cfg.eq;
    var n = COUNT[cfg.min] || 5;
    var split = SPLITS[cfg.days] || SPLITS[3];
    var used = {}, days = [];
    split.forEach(function (sp, di) {
      var type = sp[0], name = sp[1];
      var counts = pickCounts(type, n), ex = [];
      Object.keys(counts).forEach(function (cat) {
        var want = counts[cat], pool = sortFor(pickPool(cat, used), cfg.level);
        // rotate per day so days don't repeat the same movements
        if (pool.length > want) {
          var off = (di * want) % pool.length;
          pool = pool.slice(off).concat(pool.slice(0, off));
        }
        for (var i = 0; i < pool.length && want > 0; i++) {
          var e = pool[i];
          if (used[e.id]) continue;
          used[e.id] = 1; ex.push(makeEx(e, cfg, ex.length + 1)); want--;
        }
      });
      // top up if a category ran dry
      if (ex.length < n) {
        var spare = sortFor((window.LIB || []).filter(function (e) {
          return eqOk(e.eq, currentEq) && !used[e.id] && e.unit !== 'دقيقة';
        }), cfg.level);
        for (var s = 0; s < spare.length && ex.length < n; s++) {
          used[spare[s].id] = 1; ex.push(makeEx(spare[s], cfg, ex.length + 1));
        }
      }
      // a real cardio block on cardio days, and a finisher for fat-loss plans
      var needCardio = type === 'fullcardio' || GOALS[cfg.goal].cardio;
      if (needCardio && !ex.some(function (e) { return e.unit === 'دقيقة'; })) {
        var c15 = (window.LIB || []).filter(function (e) { return e.id === 'c15'; })[0];
        if (c15) ex.push(makeEx(c15, cfg, ex.length + 1));
      }
      days.push({
        id: 'D' + (di + 1), name: name, type: type,
        wd: (cfg.wdays && cfg.wdays[di]) || WK[di][0],
        ex: ex
      });
    });
    return { days: days, rest: GOALS[cfg.goal].rest, goalLabel: GOALS[cfg.goal].label };
  }

  function weekName(wd) {
    for (var i = 0; i < WK.length; i++) if (WK[i][0] === wd) return WK[i][1];
    return '';
  }
  function todayWd() { return WK[(new Date().getDay() + 1) % 7][0]; } // JS 0=Sun → our list starts Sat

  return { build: build, weekName: weekName, todayWd: todayWd, WK: WK, GOALS: GOALS, SPLITS: SPLITS, COUNT: COUNT };
})();

window.WARM = [
 'مشي في مكانك دقيقة كاملة، وابدأ بشويش',
 'لفّ كتفك 10 لفات لكل اتجاه',
 'لفّ دراعاتك 10 لفات لكل اتجاه (دوائر كبيرة)',
 '10 سكوات ببطء من غير وزن',
 '30 ثانية جمب جاك خفيف (أو مشي سريع في مكانك)'
];
