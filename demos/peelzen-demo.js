/*
 * Peelzen: Tape Puzzle — küçük oynanabilir bölüm.
 * Kurallar oyundaki gibi:
 *  - Üstünde başka bant olan bant sökülemez (dokununca sallanır).
 *  - Sökülen bant rulo olarak alttaki yuvalara gider.
 *  - Aynı renkten 3 rulo yuvada birleşince temizlenir.
 *  - 5 yuva dolar ve eşleşme olmazsa bölüm kaybedilir.
 */
(function () {
  "use strict";
  var root = document.querySelector('[data-demo="peelzen"]');
  if (!root) return;

  var cv = root.querySelector("canvas");
  var ctx = cv.getContext("2d");
  var overlay = root.querySelector(".pz-overlay");
  var overlayText = root.querySelector(".pz-overlay-text");
  var overlayBtn = root.querySelector(".pz-overlay-btn");
  var restartBtn = root.querySelector(".pz-restart");
  var reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ---- ölçüler (mantıksal piksel) ---- */
  var N = 6, CS = 38, PAD = 4, IN = 2.5;
  var BW = N * CS;
  var SLOTS = 5, SLOT = 38, GAP = 6;
  var TRAY_Y = PAD + BW + 14;
  var W = BW + PAD * 2;
  var H = TRAY_Y + SLOT + 4;
  var TRAY_X = (W - (SLOTS * SLOT + (SLOTS - 1) * GAP)) / 2;

  var COLORS = {
    g: { base: "#55C462", dark: "#3E9C4A", light: "#8BE095" },
    r: { base: "#E65D5D", dark: "#BE4545", light: "#F39A9A" },
    b: { base: "#3E9FE4", dark: "#2B7DBB", light: "#86C6F2" }
  };

  /* renk, yön, satır, sütun, uzunluk, katman (büyük olan üstte) */
  var LEVEL = [
    ["b", "h", 0, 1, 5, 1],
    ["r", "v", 0, 4, 4, 2],
    ["g", "h", 2, 0, 5, 3],
    ["r", "v", 1, 1, 5, 4],
    ["b", "h", 4, 0, 4, 2],
    ["g", "v", 1, 5, 5, 1],
    ["b", "h", 3, 3, 3, 5],
    ["g", "h", 5, 2, 4, 3],
    ["r", "v", 3, 2, 3, 6]
  ];

  var tapes, tray, flying, ended, picture;

  /* ---- retina ---- */
  function setupCanvas() {
    var dpr = Math.min(window.devicePixelRatio || 1, 3);
    cv.width = Math.round(W * dpr);
    cv.height = Math.round(H * dpr);
    cv.style.aspectRatio = W + " / " + H;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    picture = drawPicture(dpr);
  }

  function cells(t) {
    var out = [];
    for (var i = 0; i < t.len; i++) {
      out.push(t.dir === "h" ? [t.row, t.col + i] : [t.row + i, t.col]);
    }
    return out;
  }

  function reset() {
    tapes = LEVEL.map(function (d, i) {
      var t = { id: i, color: d[0], dir: d[1], row: d[2], col: d[3], len: d[4], z: d[5], state: "idle" };
      t.cells = cells(t);
      return t;
    });
    tray = [];
    flying = [];
    ended = false;
    overlay.hidden = true;
    kick();
  }

  function overlaps(a, b) {
    for (var i = 0; i < a.cells.length; i++) {
      for (var j = 0; j < b.cells.length; j++) {
        if (a.cells[i][0] === b.cells[j][0] && a.cells[i][1] === b.cells[j][1]) return true;
      }
    }
    return false;
  }

  function isBlocked(t) {
    return tapes.some(function (o) {
      return o !== t && o.state === "idle" && o.z > t.z && overlaps(o, t);
    });
  }

  function tapeRect(t) {
    var x = PAD + t.col * CS + IN;
    var y = PAD + t.row * CS + IN;
    var L = t.len * CS - IN * 2;
    var T = CS - IN * 2;
    return t.dir === "h" ? { x: x, y: y, w: L, h: T, L: L, T: T } : { x: x, y: y, w: T, h: L, L: L, T: T };
  }

  /* ---- resim: gün batımında yelkenli ---- */
  function drawPicture(dpr) {
    var c = document.createElement("canvas");
    c.width = Math.round(BW * dpr);
    c.height = Math.round(BW * dpr);
    var g = c.getContext("2d");
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    var hz = BW * 0.62;

    var sky = g.createLinearGradient(0, 0, 0, hz);
    sky.addColorStop(0, "#7C83B4");
    sky.addColorStop(0.55, "#B497B6");
    sky.addColorStop(1, "#F1B99E");
    g.fillStyle = sky;
    g.fillRect(0, 0, BW, hz);

    var sx = BW * 0.56, sy = hz - 4;
    var glow = g.createRadialGradient(sx, sy, 6, sx, sy, 90);
    glow.addColorStop(0, "rgba(255,226,180,.95)");
    glow.addColorStop(0.25, "rgba(255,210,170,.55)");
    glow.addColorStop(1, "rgba(255,200,170,0)");
    g.fillStyle = glow;
    g.fillRect(0, 0, BW, hz);
    g.fillStyle = "#FFE7BE";
    g.beginPath(); g.arc(sx, sy, 20, Math.PI, 0); g.fill();

    g.fillStyle = "rgba(255,255,255,.22)";
    [[40, 40, 46, 14], [70, 34, 34, 12], [170, 62, 50, 13], [196, 56, 30, 10], [120, 92, 40, 9]].forEach(function (e) {
      g.beginPath(); g.ellipse(e[0], e[1], e[2], e[3], 0, 0, Math.PI * 2); g.fill();
    });

    g.fillStyle = "#6F628E";
    g.beginPath();
    g.moveTo(0, hz); g.lineTo(0, hz - 16); g.quadraticCurveTo(30, hz - 30, 62, hz - 12); g.lineTo(80, hz);
    g.closePath(); g.fill();
    g.beginPath();
    g.moveTo(BW, hz); g.lineTo(BW, hz - 22); g.quadraticCurveTo(BW - 34, hz - 34, BW - 70, hz - 8); g.lineTo(BW - 84, hz);
    g.closePath(); g.fill();

    var sea = g.createLinearGradient(0, hz, 0, BW);
    sea.addColorStop(0, "#9C8AAE");
    sea.addColorStop(1, "#4F4870");
    g.fillStyle = sea;
    g.fillRect(0, hz, BW, BW - hz);
    g.fillStyle = "rgba(255,222,184,.35)";
    for (var i = 0; i < 7; i++) {
      var w = 34 - i * 4;
      g.fillRect(sx - w / 2, hz + 6 + i * 9, w, 2.5);
    }

    var bx = BW * 0.66, by = hz + 22;
    g.fillStyle = "#3A3350";
    g.beginPath();
    g.moveTo(bx - 26, by); g.lineTo(bx + 26, by); g.lineTo(bx + 18, by + 8); g.lineTo(bx - 18, by + 8);
    g.closePath(); g.fill();
    g.fillRect(bx - 1, by - 44, 2, 44);
    g.fillStyle = "#E4DEEE";
    g.beginPath(); g.moveTo(bx + 2, by - 42); g.lineTo(bx + 2, by - 4); g.lineTo(bx + 24, by - 4); g.closePath(); g.fill();
    g.fillStyle = "#CFC6DE";
    g.beginPath(); g.moveTo(bx - 2, by - 36); g.lineTo(bx - 2, by - 4); g.lineTo(bx - 20, by - 4); g.closePath(); g.fill();
    return c;
  }

  /* ---- bant çizimi (yerel koordinat: x boyunca, y en) ---- */
  function patternPath(color, x0, x1, T) {
    ctx.save();
    if (color === "g") {
      ctx.strokeStyle = "rgba(255,255,255,.5)";
      ctx.lineWidth = 1.6;
      [0.32, 0.68].forEach(function (f) {
        ctx.beginPath();
        for (var x = x0; x <= x1; x += 1.5) {
          var y = T * f + 2.4 * Math.sin((x / 9) * Math.PI * 2);
          if (x === x0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.stroke();
      });
    } else if (color === "r") {
      ctx.fillStyle = "rgba(255,255,255,.38)";
      for (var gx = 4, row = 0; gx < x1 + 6; gx += 7, row++) {
        for (var gy = (row % 2) ? 7.5 : 4, k = 0; gy < T; gy += 7, k++) {
          if (gx < x0 - 2) continue;
          ctx.beginPath(); ctx.arc(gx, gy, 1.5, 0, Math.PI * 2); ctx.fill();
        }
      }
    } else {
      ctx.strokeStyle = "rgba(255,255,255,.28)";
      ctx.lineWidth = 2;
      for (var s = x0 - T; s < x1 + T; s += 6) {
        ctx.beginPath(); ctx.moveTo(s, T); ctx.lineTo(s + T, 0); ctx.stroke();
      }
    }
    ctx.restore();
  }

  function tornPath(x0, x1, T, tornA, tornB) {
    ctx.beginPath();
    ctx.moveTo(x0, 0);
    ctx.lineTo(x1, 0);
    if (tornB) {
      for (var y = 0, k = 0; y <= T; y += 3, k++) ctx.lineTo(x1 - (k % 2 ? 1.8 : 0), y);
    }
    ctx.lineTo(x1, T);
    ctx.lineTo(x0, T);
    if (tornA) {
      for (var y2 = T, k2 = 0; y2 >= 0; y2 -= 3, k2++) ctx.lineTo(x0 + (k2 % 2 ? 1.8 : 0), y2);
    }
    ctx.closePath();
  }

  function withLocal(t, ox, fn) {
    var r = tapeRect(t);
    ctx.save();
    if (t.dir === "h") {
      ctx.translate(r.x + ox, r.y);
    } else {
      ctx.translate(r.x + r.w + ox, r.y);
      ctx.rotate(Math.PI / 2);
    }
    fn(r.L, r.T);
    ctx.restore();
  }

  function drawTape(t, now) {
    var ox = 0;
    if (t.shake) {
      var e = (now - t.shake) / 320;
      if (e >= 1) t.shake = 0; else ox = Math.sin(e * 28) * 3.2 * (1 - e);
    }
    var col = COLORS[t.color];
    var p = 0;
    if (t.state === "peel") p = Math.min(1, (now - t.t0) / t.dur);

    withLocal(t, ox, function (L, T) {
      var x0 = 0, x1 = L;
      var cut = L * easeInOut(p);
      if (t.fromEnd) x1 = L - cut; else x0 = cut;
      if (x1 - x0 > 0.5) {
        ctx.save();
        ctx.shadowColor = "rgba(0,0,0,.32)";
        ctx.shadowBlur = 5;
        ctx.shadowOffsetY = 2;
        tornPath(x0, x1, T, !(p > 0 && !t.fromEnd), !(p > 0 && t.fromEnd));
        ctx.fillStyle = col.base;
        ctx.fill();
        ctx.restore();

        ctx.save();
        tornPath(x0, x1, T, true, true);
        ctx.clip();
        patternPath(t.color, x0, x1, T);
        var sh = ctx.createLinearGradient(0, 0, 0, T);
        sh.addColorStop(0, "rgba(255,255,255,.16)");
        sh.addColorStop(0.5, "rgba(255,255,255,0)");
        sh.addColorStop(1, "rgba(0,0,0,.16)");
        ctx.fillStyle = sh;
        ctx.fillRect(x0, 0, x1 - x0, T);
        ctx.fillStyle = "rgba(0,0,0,.09)";
        for (var s = CS - IN; s < L; s += CS) ctx.fillRect(s - 0.5, 0, 1, T);
        ctx.restore();
      }
      if (t.state === "peel") {
        var rx = t.fromEnd ? x1 : x0;
        drawRoll(rx, T, col, 9 + 7 * p, t.color);
      }
    });
  }

  function drawRoll(cx, T, col, rw, color) {
    var x = cx - rw / 2;
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,.35)";
    ctx.shadowBlur = 6;
    ctx.shadowOffsetY = 2;
    roundRect(x, -2, rw, T + 4, 4);
    var g = ctx.createLinearGradient(x, 0, x + rw, 0);
    g.addColorStop(0, col.dark);
    g.addColorStop(0.35, col.light);
    g.addColorStop(0.5, "#FFFFFF");
    g.addColorStop(0.62, col.light);
    g.addColorStop(1, col.dark);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.restore();
    ctx.save();
    roundRect(x, -2, rw, T + 4, 4);
    ctx.clip();
    ctx.globalAlpha = 0.5;
    patternPath(color, x, x + rw, T + 4);
    ctx.restore();
  }

  function drawRing(cx, cy, r, color, alpha, scale) {
    var col = COLORS[color];
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(cx, cy);
    ctx.scale(scale, scale);
    ctx.shadowColor = "rgba(0,0,0,.35)";
    ctx.shadowBlur = 4;
    ctx.shadowOffsetY = 2;
    ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fillStyle = col.base; ctx.fill();
    ctx.shadowColor = "transparent";
    ctx.save();
    ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.clip();
    ctx.translate(-r, -r);
    patternPath(color, 0, r * 2, r * 2);
    ctx.restore();
    var hl = ctx.createRadialGradient(-r * 0.4, -r * 0.4, 1, 0, 0, r);
    hl.addColorStop(0, "rgba(255,255,255,.45)");
    hl.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = hl;
    ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(0, 0, r * 0.42, 0, Math.PI * 2);
    ctx.fillStyle = "#2A2640"; ctx.fill();
    ctx.strokeStyle = col.dark; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.restore();
  }

  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function easeInOut(t) { return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; }
  function easeOut(t) { return 1 - Math.pow(1 - t, 3); }

  function slotCenter(i) {
    return { x: TRAY_X + i * (SLOT + GAP) + SLOT / 2, y: TRAY_Y + SLOT / 2 };
  }

  /* ---- çizim döngüsü ---- */
  var raf = 0;
  function kick() { if (!raf) raf = requestAnimationFrame(frame); }

  function frame(now) {
    raf = 0;
    var busy = update(now);
    render(now);
    if (busy) kick();
  }

  function update(now) {
    var busy = false;
    tapes.forEach(function (t) {
      if (t.shake) busy = true;
      if (t.state === "peel") {
        busy = true;
        if (now - t.t0 >= t.dur) {
          t.state = "gone";
          var r = tapeRect(t);
          var end = t.fromEnd ? 0 : 1;
          var px = t.dir === "h" ? r.x + r.w * end : r.x + r.w / 2;
          var py = t.dir === "h" ? r.y + r.h / 2 : r.y + r.h * end;
          var slot = tray.length + flying.length;
          flying.push({ color: t.color, x0: px, y0: py, t0: now, slot: slot });
        }
      }
    });
    for (var i = flying.length - 1; i >= 0; i--) {
      var f = flying[i];
      busy = true;
      if (now - f.t0 >= 380) {
        flying.splice(i, 1);
        var pos = slotCenter(tray.length);
        tray.push({ color: f.color, x: pos.x, pop: 0 });
        checkMatch(now);
      }
    }
    tray.forEach(function (it, idx) {
      var target = slotCenter(idx).x;
      if (Math.abs(it.x - target) > 0.3) { it.x += (target - it.x) * 0.25; busy = true; } else it.x = target;
      if (it.pop) busy = true;
    });
    var popped = tray.filter(function (it) { return it.pop && now - it.pop >= 260; });
    if (popped.length) {
      tray = tray.filter(function (it) { return popped.indexOf(it) < 0; });
      busy = true;
    }
    if (!busy && !ended) checkEnd();
    return busy;
  }

  function checkMatch(now) {
    var counts = {};
    tray.forEach(function (it) { if (!it.pop) counts[it.color] = (counts[it.color] || 0) + 1; });
    Object.keys(counts).forEach(function (c) {
      if (counts[c] >= 3) {
        var n = 0;
        tray.forEach(function (it) { if (it.color === c && !it.pop && n < 3) { it.pop = now; n++; } });
      }
    });
  }

  function checkEnd() {
    var left = tapes.filter(function (t) { return t.state !== "gone"; }).length;
    if (left === 0 && tray.length === 0) {
      finish(true);
    } else if (tray.length >= SLOTS) {
      finish(false);
    }
  }

  function finish(won) {
    ended = true;
    overlayText.textContent = won ? "Tebrikler! Resim ortaya çıktı." : "Yuvalar doldu. Sırayı değiştirip tekrar dene.";
    overlayBtn.textContent = won ? "Tekrar oyna" : "Tekrar dene";
    overlay.classList.toggle("won", won);
    overlay.hidden = false;
  }

  function render(now) {
    ctx.clearRect(0, 0, W, H);
    ctx.save();
    roundRect(PAD, PAD, BW, BW, 6);
    ctx.clip();
    ctx.drawImage(picture, PAD, PAD, BW, BW);
    ctx.restore();

    tapes.slice().sort(function (a, b) { return a.z - b.z; }).forEach(function (t) {
      if (t.state === "idle" || t.state === "peel") drawTape(t, now);
    });

    for (var i = 0; i < SLOTS; i++) {
      var c = slotCenter(i);
      roundRect(c.x - SLOT / 2, TRAY_Y, SLOT, SLOT, 9);
      ctx.fillStyle = "#2B2742";
      ctx.fill();
    }
    tray.forEach(function (it) {
      var a = 1, s = 1;
      if (it.pop) {
        var e = Math.min(1, (now - it.pop) / 260);
        s = 1 + e * 0.35; a = 1 - e;
      }
      drawRing(it.x, TRAY_Y + SLOT / 2, 13, it.color, a, s);
    });
    flying.forEach(function (f) {
      var e = easeOut(Math.min(1, (now - f.t0) / 380));
      var to = slotCenter(f.slot);
      var x = f.x0 + (to.x - f.x0) * e;
      var y = f.y0 + (to.y - f.y0) * e - Math.sin(e * Math.PI) * 26;
      drawRing(x, y, 13, f.color, 1, 1.15 - 0.15 * e);
    });
  }

  /* ---- dokunma ---- */
  function hit(e) {
    if (ended) return;
    var r = cv.getBoundingClientRect();
    var x = (e.clientX - r.left) * (W / r.width);
    var y = (e.clientY - r.top) * (H / r.height);
    var col = Math.floor((x - PAD) / CS), row = Math.floor((y - PAD) / CS);
    if (col < 0 || col >= N || row < 0 || row >= N) return;
    var under = tapes.filter(function (t) {
      return t.state === "idle" && t.cells.some(function (c) { return c[0] === row && c[1] === col; });
    }).sort(function (a, b) { return b.z - a.z; });
    var t = under[0];
    if (!t) return;
    var now = performance.now();
    if (isBlocked(t)) {
      t.shake = now;
      if (navigator.vibrate) navigator.vibrate(18);
    } else {
      var rect = tapeRect(t);
      var along = t.dir === "h" ? (x - rect.x) / rect.w : (y - rect.y) / rect.h;
      t.fromEnd = along > 0.5;
      t.state = "peel";
      t.t0 = now;
      t.dur = reduced ? 120 : 160 + t.len * 85;
    }
    kick();
  }

  cv.addEventListener("pointerdown", function (e) { e.preventDefault(); hit(e); });
  overlayBtn.addEventListener("click", reset);
  restartBtn.addEventListener("click", reset);

  var resizeTimer = 0;
  window.addEventListener("resize", function () {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () {
      var dpr = Math.min(window.devicePixelRatio || 1, 3);
      if (Math.round(W * dpr) !== cv.width) { setupCanvas(); kick(); }
    }, 150);
  });

  setupCanvas();
  reset();
})();
