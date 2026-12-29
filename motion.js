/* Motion + interaction helpers: ripple, haptics, confetti, view transitions. No libraries. */
window.MOTION = (function () {
  var RM = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  function reduce() { return !!(RM && RM.matches); }
  function buzz(p) { if (reduce()) return; try { if (navigator.vibrate) navigator.vibrate(p); } catch (e) {} }

  /* ---- ripple on every button ---- */
  document.addEventListener('pointerdown', function (e) {
    var b = e.target.closest && e.target.closest('button, .tap');
    if (!b) return;
    if (reduce()) { b.classList.add('press'); return; }
    var r = b.getBoundingClientRect();
    var size = Math.max(r.width, r.height) * 1.7;
    var s = document.createElement('span');
    s.className = 'ripple';
    s.style.width = size + 'px';
    s.style.height = size + 'px';
    s.style.left = (e.clientX - r.left - size / 2) + 'px';
    s.style.top = (e.clientY - r.top - size / 2) + 'px';
    if (getComputedStyle(b).position === 'static') b.style.position = 'relative';
    b.appendChild(s);
    setTimeout(function () { if (s.parentNode) s.parentNode.removeChild(s); }, 520);
  }, { passive: true });

  /* ---- view transition wrapper ---- */
  function swap(fn) {
    if (document.startViewTransition && !reduce() && !document.hidden) {
      try {
        var vt = document.startViewTransition(fn);
        if (vt) {
          if (vt.ready && vt.ready.catch) vt.ready.catch(function () {});
          if (vt.finished && vt.finished.catch) vt.finished.catch(function () {});
        }
        return;
      } catch (e) {}
    }
    fn();
  }

  /* ---- confetti / burst ---- */
  var canvas = null, ctx = null, parts = [], raf = 0, dpr = 1;
  function setup() {
    canvas = document.getElementById('fx');
    if (!canvas) return false;
    ctx = canvas.getContext('2d');
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(window.innerWidth * dpr);
    canvas.height = Math.floor(window.innerHeight * dpr);
    return true;
  }
  function loop() {
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    var alive = 0;
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i];
      if (p.life <= 0) continue;
      alive++;
      p.vy += 0.0075;
      p.x += p.vx * 16;
      p.y += p.vy * 16;
      p.life -= 16;
      p.rot += p.vr;
      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, p.life / 420));
      ctx.translate(p.x * dpr, p.y * dpr);
      ctx.rotate(p.rot);
      ctx.fillStyle = p.c;
      if (p.sq) ctx.fillRect(-p.r, -p.r, p.r * 2, p.r * 1.2);
      else { ctx.beginPath(); ctx.arc(0, 0, p.r, 0, 6.2832); ctx.fill(); }
      ctx.restore();
    }
    if (alive) raf = requestAnimationFrame(loop);
    else { ctx.clearRect(0, 0, canvas.width, canvas.height); raf = 0; }
  }
  function burst(x, y, n, spread) {
    if (reduce()) return;
    if (!canvas && !setup()) return;
    var colors = ['#FF7A2F', '#E6FF6B', '#E4632A', '#FFF3E4', '#8FD46A'];
    for (var i = 0; i < n; i++) {
      var a = (-Math.PI / 2) + (Math.random() - 0.5) * (spread || 2.2);
      var sp = 0.10 + Math.random() * 0.22;
      parts.push({
        x: x, y: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 0.12,
        r: 2.6 + Math.random() * 3.6, c: colors[(Math.random() * colors.length) | 0],
        life: 1200 + Math.random() * 900, rot: Math.random() * 6.28, vr: (Math.random() - 0.5) * 0.4,
        sq: Math.random() > 0.45
      });
    }
    if (!raf) raf = requestAnimationFrame(loop);
  }
  function celebrate() {
    if (reduce()) return;
    var w = window.innerWidth, h = window.innerHeight;
    burst(w / 2, h * 0.46, 130, 2.8);
    setTimeout(function () { burst(w * 0.22, h * 0.55, 55, 2.3); }, 140);
    setTimeout(function () { burst(w * 0.78, h * 0.55, 55, 2.3); }, 260);
  }
  function pop(el) {
    if (!el || reduce()) return;
    var r = el.getBoundingClientRect();
    burst(r.left + r.width / 2, r.top + r.height / 2, 14, 1.6);
  }
  window.addEventListener('resize', function () { if (canvas) { canvas.width = Math.floor(innerWidth * dpr); canvas.height = Math.floor(innerHeight * dpr); } });

  /* ---- ring progress ---- */
  function ring(circle, pct, circ) {
    if (!circle) return;
    var c = circ || 2 * Math.PI * parseFloat(circle.getAttribute('r'));
    circle.style.strokeDasharray = c + ' ' + c;
    circle.style.strokeDashoffset = c * (1 - Math.max(0, Math.min(1, pct)));
  }

  return { reduce: reduce, buzz: buzz, swap: swap, celebrate: celebrate, burst: burst, pop: pop, ring: ring };
})();
