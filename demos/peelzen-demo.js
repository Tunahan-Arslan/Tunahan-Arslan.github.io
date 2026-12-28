/*
 * Peelzen: Tape Puzzle — portfolyo demosu.
 * Oyunun Unity kodundan JavaScript'e aktarıldı:
 *  - Core/Board, Tray, LevelSession: kaplama kuralı (büyük id üstte), yuva kuralı (aynı rengin yanına girer,
 *    3 olunca temizlenir, 5 yuva dolarsa kayıp), kalpler (kapalı banda dokunmak 1 kalp, aynı banda 1 sn içinde tekrar sayılmaz)
 *  - Visual/Palette, WashiPattern, Atlas.FillTorn, StripPainter (düz bant, rulo, gölge, yırtık uçlar), TrayView, FxLayer
 *  - BoardView: sürükleyerek sökme (yarıyı geçince kendiliğinden biter) ve dokunarak sökme (700 ms)
 *  - Audio/GameSounds + reference/soy-anim.html: prosedürel çıtırtı sesleri
 *  - Visual/SceneryArt: 25. bölümün resmi (SeaSunset, varyant 1), aynı tohumla
 */
(function () {
  "use strict";
  var root = document.querySelector('[data-demo="peelzen"]');
  if (!root) return;

  var cv = root.querySelector("canvas");
  var ctx = cv.getContext("2d");
  var overlay = root.querySelector(".pz-overlay");
  var ovTitle = root.querySelector(".pz-overlay-title");
  var ovText = root.querySelector(".pz-overlay-text");
  var ovBtn = root.querySelector(".pz-overlay-btn");
  var restartBtn = root.querySelector(".pz-restart");
  var muteBtn = root.querySelector(".pz-mute");
  var heartEls = root.querySelectorAll(".pz-heart");

  /* ================================================================ palet (Visual/Palette.cs) */
  var PANEL = "#2a2741";
  var TAPES = [
    ["#ff6b6b", "#c93f4c", "#ffd0d0"], // 0 kırmızı
    ["#4dabf7", "#2477c4", "#cfe9ff"], // 1 mavi
    ["#69db7c", "#2f9e44", "#d3f9d8"]  // 2 yeşil
  ];
  function hexRgb(h) { var n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
  function tint(rgb) { var k = 1 / 0.915; return [Math.min(255, rgb[0] * k), Math.min(255, rgb[1] * k), Math.min(255, rgb[2] * k)]; }
  function css(rgb, a) { return "rgba(" + (rgb[0] | 0) + "," + (rgb[1] | 0) + "," + (rgb[2] | 0) + "," + (a == null ? 1 : a) + ")"; }
  var MAIN = TAPES.map(function (t) { return hexRgb(t[0]); });
  var DARK = TAPES.map(function (t) { return hexRgb(t[1]); });
  var LIGHT = TAPES.map(function (t) { return hexRgb(t[2]); });

  /* ================================================================ gürültü (WashiPattern.cs) */
  function H(x, y, seed) {
    var h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(seed | 0, 2246822519 | 0)) >>> 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
    h = (h ^ (h >>> 16)) >>> 0;
    return (h & 0xFFFFFF) / 16777216;
  }
  function wrap(x, p) { return ((x % p) + p) % p; }
  function noise(x, y, period, seed) {
    var x0 = Math.floor(x), y0 = Math.floor(y);
    var fx = x - x0, fy = y - y0;
    fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
    var a = H(wrap(x0, period), y0, seed), b = H(wrap(x0 + 1, period), y0, seed);
    var c = H(wrap(x0, period), y0 + 1, seed), d = H(wrap(x0 + 1, period), y0 + 1, seed);
    var top = a + (b - a) * fx, bot = c + (d - c) * fx;
    return top + (bot - top) * fy;
  }
  function frac(x) { return x - Math.floor(x); }
  function soft(d, w) { return clamp01(d / w + 0.5); }
  function clamp01(x) { return x < 0 ? 0 : x > 1 ? 1 : x; }

  function motif(p, u, v) {
    var best, k, cy, dx, dy;
    if (p === 0) {
      best = 9;
      for (var row = 0; row < 3; row++) {
        cy = (row + 0.5) / 3;
        var off = row % 2 === 0 ? 0 : 1 / 6;
        for (k = -1; k <= 3; k++) { dx = u - (k / 3 + off); dy = v - cy; best = Math.min(best, Math.sqrt(dx * dx + dy * dy)); }
      }
      return soft(0.065 - best, 0.02);
    }
    if (p === 1) {
      var s = frac((u + v * 0.6) * 4);
      return soft(0.14 - Math.abs(s - 0.5) * 2 * 0.5, 0.03);
    }
    best = 9;
    for (k = 0; k < 3; k++) {
      cy = (k + 0.5) / 3 + Math.sin((u * 2 + k * 0.5) * Math.PI * 2) * 0.06;
      best = Math.min(best, Math.abs(v - cy));
    }
    return soft(0.03 - best, 0.018);
  }
  function fibers(u, v) {
    var f = Math.max(0, noise(u * 5, v * 38, 5, 3) - 0.62) * 2.4;
    f += Math.max(0, noise(u * 9, v * 60, 9, 7) - 0.66) * 2;
    return clamp01(f);
  }
  function edgeDark(v) {
    var e = Math.min(v, 1 - v);
    return e < 0.035 ? 0.86 : e < 0.06 ? 0.86 + (1 - 0.86) * (e - 0.035) / 0.025 : 1;
  }
  function lum(pattern, u, v) {
    u -= Math.floor(u);
    var l = 0.9 + motif(pattern, u, v) * 0.085 - fibers(u, v) * 0.055 + (noise(u * 6, v * 6, 6, 11) - 0.5) * 0.05;
    return clamp01(l * edgeDark(v));
  }

  /* ---- dokular: washi karosu (Atlas.FillWashi) ve yırtık uç (Atlas.FillTorn) ---- */
  var WASHI_PX = 96, TORN_PX = 48;
  var washi = [], tornGray = [];
  function makeCanvas(w, h) { var c = document.createElement("canvas"); c.width = w; c.height = h; return c; }

  function bakeWashi(color) {
    var c = makeCanvas(WASHI_PX, WASHI_PX), g = c.getContext("2d");
    var img = g.createImageData(WASHI_PX, WASHI_PX), t = tint(MAIN[color]);
    for (var y = 0; y < WASHI_PX; y++) for (var x = 0; x < WASHI_PX; x++) {
      var l = lum(color, (x + 0.5) / WASHI_PX, (y + 0.5) / WASHI_PX), k = (y * WASHI_PX + x) * 4;
      img.data[k] = t[0] * l; img.data[k + 1] = t[1] * l; img.data[k + 2] = t[2] * l; img.data[k + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    return c;
  }
  function bakeTorn(variant) {
    var seed = 40 + variant * 7, out = new Float32Array(TORN_PX * TORN_PX * 2);
    for (var y = 0; y < TORN_PX; y++) for (var x = 0; x < TORN_PX; x++) {
      var u = (x + 0.5) / TORN_PX, v = (y + 0.5) / TORN_PX;
      var jag = noise(v * 5, 0.5, 1000, seed) * 0.6 + noise(v * 17, 0.5, 1000, seed + 1) * 0.4;
      var edge = 0.1 + 0.5 * jag;
      var a = clamp01((u - edge) / 0.07 + 0.5);
      var strand = noise(u * 3, v * 46, 1000, seed + 2);
      if (u < edge && u > edge - 0.18 && strand > 0.72) a = Math.max(a, (strand - 0.72) * 2.2 * (1 - (edge - u) / 0.18));
      var fiber = Math.max(0, noise(u * 4, v * 38, 1000, seed + 3) - 0.62) * 2.4;
      var l = (0.915 - fiber * 0.05) * edgeDark(v);
      l = Math.min(1, l + clamp01(1 - (u - edge) / 0.12) * 0.05);
      out[(y * TORN_PX + x) * 2] = clamp01(l);
      out[(y * TORN_PX + x) * 2 + 1] = a;
    }
    return out;
  }
  var tornCache = {};
  function torn(variant, rgb, alpha) {
    var key = variant + ":" + rgb.join(",") + ":" + alpha;
    if (tornCache[key]) return tornCache[key];
    var src = tornGray[variant], c = makeCanvas(TORN_PX, TORN_PX), g = c.getContext("2d");
    var img = g.createImageData(TORN_PX, TORN_PX);
    for (var i = 0; i < TORN_PX * TORN_PX; i++) {
      var l = src[i * 2];
      img.data[i * 4] = rgb[0] * l; img.data[i * 4 + 1] = rgb[1] * l; img.data[i * 4 + 2] = rgb[2] * l;
      img.data[i * 4 + 3] = src[i * 2 + 1] * alpha * 255;
    }
    g.putImageData(img, 0, 0);
    return (tornCache[key] = c);
  }

  /* ================================================================ resim (SceneryArt.cs: SeaSunset) */
  function Prng(seed) { this.s = seed >>> 0; }
  Prng.prototype.nextUInt = function () {
    this.s = (this.s + 0x6D2B79F5) >>> 0;
    var t = this.s;
    t = Math.imul(t ^ (t >>> 15), 1 | t) >>> 0;
    t = ((t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t) >>> 0;
    return (t ^ (t >>> 14)) >>> 0;
  };
  Prng.prototype.nd = function () { return this.nextUInt() / 4294967296; };
  Prng.prototype.nextInt = function (m) { return m <= 1 ? 0 : Math.floor(this.nd() * m); };
  Prng.prototype.chance = function (p) { return this.nd() < p; };
  function seedFor(level, gen, attempt) {
    if (typeof BigInt === "undefined") return 0x2F6B1D3A;
    var M = (BigInt(1) << BigInt(64)) - BigInt(1);
    var z = (BigInt(level >>> 0) * BigInt("0x9E3779B97F4A7C15") + BigInt(gen >>> 0) * BigInt("0xBF58476D1CE4E5B9")
      + BigInt(attempt >>> 0) * BigInt("0xD6E8FEB86659FD93") + BigInt("0x94D049BB133111EB")) & M;
    z = ((z ^ (z >> BigInt(30))) * BigInt("0xBF58476D1CE4E5B9")) & M;
    z = ((z ^ (z >> BigInt(27))) * BigInt("0x94D049BB133111EB")) & M;
    z = z ^ (z >> BigInt(31));
    return Number((z ^ (z >> BigInt(32))) & BigInt(0xFFFFFFFF));
  }
  function C(rgb, a) { return { r: ((rgb >> 16) & 255) / 255, g: ((rgb >> 8) & 255) / 255, b: (rgb & 255) / 255, a: a == null ? 1 : a }; }
  function lerpC(x, y, t) { return { r: x.r + (y.r - x.r) * t, g: x.g + (y.g - x.g) * t, b: x.b + (y.b - x.b) * t, a: x.a + (y.a - x.a) * t }; }
  var WHITE = { r: 1, g: 1, b: 1, a: 1 }, BLACK = { r: 0, g: 0, b: 0, a: 1 };
  function hueShift(c, d) {
    var r = c.r, g = c.g, b = c.b, mx = Math.max(r, g, b), mn = Math.min(r, g, b), h = 0, df = mx - mn;
    if (df > 0) {
      if (mx === r) h = ((g - b) / df) % 6; else if (mx === g) h = (b - r) / df + 2; else h = (r - g) / df + 4;
      h /= 6; if (h < 0) h += 1;
    }
    var s = mx === 0 ? 0 : df / mx, v = mx;
    h = (h + d + 1) % 1;
    var i = Math.floor(h * 6), f = h * 6 - i, p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s), o;
    switch (i % 6) { case 0: o = [v, t, p]; break; case 1: o = [q, v, p]; break; case 2: o = [p, v, t]; break; case 3: o = [p, q, v]; break; case 4: o = [t, p, v]; break; default: o = [v, p, q]; }
    return { r: o[0], g: o[1], b: o[2], a: c.a };
  }
  function smooth(t) { t = clamp01(t); return t * t * (3 - 2 * t); }

  function paintScenery(S) {
    var px = new Float32Array(S * S * 3), pix = 1 / S, ridge = new Float32Array(S);
    function blend(i, j, c, a) {
      if (a <= 0 || i < 0 || j < 0 || i >= S || j >= S) return;
      var k = (j * S + i) * 3, t = clamp01(a * c.a);
      px[k] += (c.r - px[k]) * t; px[k + 1] += (c.g - px[k + 1]) * t; px[k + 2] += (c.b - px[k + 2]) * t;
    }
    function shape(x0, y0, x1, y1, c, sdf) {
      var ax = Math.max(0, Math.floor(x0 * S) - 2), ay = Math.max(0, Math.floor(y0 * S) - 2);
      var bx = Math.min(S - 1, Math.ceil(x1 * S) + 2), by = Math.min(S - 1, Math.ceil(y1 * S) + 2);
      for (var j = ay; j <= by; j++) { var y = (j + 0.5) * pix; for (var i = ax; i <= bx; i++) blend(i, j, c, 0.5 - sdf((i + 0.5) * pix, y) * S); }
    }
    function len(x, y) { return Math.sqrt(x * x + y * y); }
    function seg(px_, py, ax, ay, bx, by) {
      var vx = bx - ax, vy = by - ay, wx = px_ - ax, wy = py - ay;
      var t = clamp01((wx * vx + wy * vy) / Math.max(1e-9, vx * vx + vy * vy)), dx = wx - vx * t, dy = wy - vy * t;
      return Math.sqrt(dx * dx + dy * dy);
    }
    function disc(x, y, r, c) { shape(x - r, y - r, x + r, y + r, c, function (a, b) { return len(a - x, b - y) - r; }); }
    function box(x0, y0, x1, y1, c) { shape(x0, y0, x1, y1, c, function (a, b) { return Math.max(Math.max(x0 - a, a - x1), Math.max(y0 - b, b - y1)); }); }
    function poly(c, pts) {
      var x0 = 9, y0 = 9, x1 = -9, y1 = -9, k;
      for (k = 0; k < pts.length; k += 2) { x0 = Math.min(x0, pts[k]); x1 = Math.max(x1, pts[k]); y0 = Math.min(y0, pts[k + 1]); y1 = Math.max(y1, pts[k + 1]); }
      shape(x0, y0, x1, y1, c, function (a, b) {
        var d = 9, inside = false;
        for (var p = 0, q = pts.length - 2; p < pts.length; q = p, p += 2) {
          var ax = pts[p], ay = pts[p + 1], bx = pts[q], by = pts[q + 1];
          d = Math.min(d, seg(a, b, ax, ay, bx, by));
          if ((ay > b) !== (by > b) && a < (bx - ax) * (b - ay) / (by - ay) + ax) inside = !inside;
        }
        return inside ? -d : d;
      });
    }
    function gradient(bot, mid, top, midAt) {
      for (var j = 0; j < S; j++) {
        var y = (j + 0.5) * pix, col = y < midAt ? lerpC(bot, mid, smooth(y / midAt)) : lerpC(mid, top, smooth((y - midAt) / (1 - midAt)));
        for (var i = 0; i < S; i++) { var k = (j * S + i) * 3; px[k] = col.r; px[k + 1] = col.g; px[k + 2] = col.b; }
      }
    }
    function sun(x, y, r, c) {
      for (var k = 4; k >= 1; k--) disc(x, y, r * (1 + k * 0.45), { r: c.r, g: c.g, b: c.b, a: 0.05 });
      disc(x, y, r, c);
    }
    function cloud(x, y, w, c, rng, alpha) {
      var col = { r: c.r, g: c.g, b: c.b, a: alpha }, n = 4 + rng.nextInt(3), cx = [], cy = [], rr = [], k;
      for (k = 0; k < n; k++) {
        var t = (k + 0.5) / n;
        cx[k] = x + (t - 0.5) * w * 2;
        rr[k] = w * (0.28 + 0.3 * Math.sin(t * Math.PI)) * (0.8 + 0.4 * rng.nd());
        cy[k] = y + rr[k] * 0.3;
      }
      var ax = Math.max(0, Math.floor((x - w * 1.5) * S)), bx = Math.min(S - 1, Math.ceil((x + w * 1.5) * S));
      var ay = Math.max(0, Math.floor((y - w * 0.6) * S)), by = Math.min(S - 1, Math.ceil((y + w) * S));
      var sft = Math.max(1.5, w * S * 0.06);
      var dim = { r: col.r * 0.9, g: col.g * 0.92, b: col.b * 0.97, a: col.a };
      for (var j = ay; j <= by; j++) {
        var py = (j + 0.5) * pix, under = smooth((py - (y - w * 0.45)) / (w * 0.5));
        var cc = lerpC(dim, col, smooth((py - y + w * 0.1) / (w * 0.35)));
        for (var i = ax; i <= bx; i++) {
          var pxx = (i + 0.5) * pix, d = 9;
          for (k = 0; k < n; k++) d = Math.min(d, len((pxx - cx[k]) * 0.8, (py - cy[k]) * (py < cy[k] ? 1.6 : 1)) - rr[k]);
          blend(i, j, cc, clamp01(0.5 - d * S / sft) * under);
        }
      }
    }
    function fbm(x, seed, oct) {
      var n = 0, a = 1, f = 1, tot = 0;
      for (var o = 0; o < oct; o++) { n += a * noise(x * f, o * 5.7, 100000, seed + o); tot += a; a *= 0.5; f *= 2; }
      return n / tot;
    }
    function fillUnder(h, top, bottom, depth) {
      for (var i = 0; i < S; i++) {
        var x = (i + 0.5) * pix, hy = h(x), jt = Math.min(S - 1, Math.ceil(hy * S) + 1);
        ridge[i] = hy;
        for (var j = 0; j <= jt; j++) {
          var y = (j + 0.5) * pix, a = clamp01((hy - y) * S + 0.5);
          if (a <= 0) continue;
          blend(i, j, lerpC(top, bottom, clamp01((hy - y) / Math.max(0.001, depth))), a);
        }
      }
    }
    function water(hz, near, far, reflect) {
      var jh = Math.ceil(hz * S);
      for (var j = 0; j < Math.min(S, jh); j++) {
        var y = (j + 0.5) * pix, t = y / hz, base = lerpC(near, far, t * t);
        var sj = Math.max(0, Math.min(S - 1, Math.round((2 * hz - y) * S)));
        for (var i = 0; i < S; i++) {
          var x = (i + 0.5) * pix;
          var wob = Math.sin(y * 260 + Math.sin(x * 9) * 2) * (1 - t) * 4;
          var si = Math.max(0, Math.min(S - 1, i + Math.round(wob))), rk = (sj * S + si) * 3;
          var refl = { r: px[rk] * 0.9 + base.r * 0.1, g: px[rk + 1] * 0.9 + base.g * 0.1, b: px[rk + 2] * 0.9 + base.b * 0.1, a: 1 };
          var col = lerpC(base, refl, reflect * (0.4 + 0.6 * t));
          if (Math.sin(y * 420 + x * 3) > 0.96) col = lerpC(col, WHITE, 0.06);
          var k = (j * S + i) * 3; px[k] = col.r; px[k + 1] = col.g; px[k + 2] = col.b;
        }
      }
    }

    // SeaSunset, 25. bölüm: kompozisyon 0, varyant 1
    var r = new Prng(seedFor(1, 7001, 1));
    var pals = [
      { Top: C(0x7fa4d0), Mid: C(0xf2c38f), Bot: C(0xfadcaa), Sun: C(0xfff0c4), Haze: C(0xf1d2a8), Light: C(0xffeccc), Water: C(0x7c9cc4) }, // Golden
      { Top: C(0x3e3b7c), Mid: C(0xc06d8c), Bot: C(0xf4a96a), Sun: C(0xffd590), Haze: C(0xb77591), Light: C(0xd9a8b8), Water: C(0x5a5288) }, // Dusk
      { Top: C(0x8ea6d6), Mid: C(0xe9c6c8), Bot: C(0xf8dcb8), Sun: C(0xfff2d2), Haze: C(0xe8cfc8), Light: C(0xf2e6e6), Water: C(0x9fb3d6) }  // Dawn
    ];
    var p = pals[r.nextInt(3)];
    var d = r.nd() * 0.08 - 0.04;
    p = { Top: hueShift(p.Top, d), Mid: hueShift(p.Mid, d * 0.5), Bot: p.Bot, Sun: p.Sun, Haze: hueShift(p.Haze, d * 0.5), Light: p.Light, Water: p.Water };
    function F(a, b) { return a + r.nd() * (b - a); }
    function shade(base, depth) {
      var lit = { r: base.r * p.Light.r, g: base.g * p.Light.g, b: base.b * p.Light.b, a: 1 };
      return lerpC(lit, p.Haze, Math.pow(clamp01(depth), 1.15) * 0.85);
    }
    gradient(p.Bot, p.Mid, p.Top, 0.25 + r.nd() * 0.15);
    var hz = F(0.36, 0.44), sx = F(0.35, 0.65);
    var sy = hz + F(0.04, 0.14), srad = F(0.06, 0.09) * 0.7;
    sun(sx, sy, srad, p.Sun);
    var ccol = lerpC(p.Bot, WHITE, 0.55);
    for (var ci = 0; ci < 4; ci++) {
      var cx0 = r.nd(), cy0 = (hz + 0.2) + (Math.min(0.9, 0.84) - (hz + 0.2)) * r.nd(), cw = 0.12 + r.nd() * 0.16;
      cloud(cx0, cy0, cw, ccol, r, 0.8);
    }
    var rseed = r.nextUInt() % 100000, rc = shade(C(0x5d6f8a), 0.75);
    fillUnder(function (x) { return hz + 0.02 * (fbm(x * 3, rseed, 3) - 0.5) * 2; }, rc, lerpC(rc, BLACK, 0.12), 0.25);
    water(hz, p.Water, lerpC(p.Water, p.Bot, 0.4), 0.55);
    for (var gk = 0; gk < 40; gk++) {
      var gy = hz * Math.pow(r.nd(), 0.7), spread = 0.02 + (hz - gy) * 0.35;
      var gx = sx + (r.nd() - 0.5) * spread, gw = 0.006 + (hz - gy) * 0.04 * r.nd();
      box(gx - gw, gy - 0.0015, gx + gw, gy + 0.0015, { r: p.Sun.r, g: p.Sun.g, b: p.Sun.b, a: 0.6 * (0.5 + 0.5 * r.nd()) });
    }
    if (r.chance(0.6)) {
      var bx = F(0.2, 0.8), by = hz - F(0.05, 0.12), bw = F(0.05, 0.08);
      var hull = shade(C(0x3a3044), 0.1), sail = lerpC(p.Sun, WHITE, 0.4);
      poly(hull, [bx - bw, by + bw * 0.18, bx + bw, by + bw * 0.18, bx + bw * 0.7, by - bw * 0.12, bx - bw * 0.7, by - bw * 0.12]);
      box(bx - bw * 0.03, by + bw * 0.18, bx + bw * 0.03, by + bw * 1.3, lerpC(hull, BLACK, 0.3));
      poly(sail, [bx + bw * 0.06, by + bw * 1.25, bx + bw * 0.06, by + bw * 0.3, bx + bw * 0.75, by + bw * 0.3]);
      poly(lerpC(sail, hull, 0.15), [bx - bw * 0.06, by + bw * 1.05, bx - bw * 0.06, by + bw * 0.3, bx - bw * 0.55, by + bw * 0.3]);
    }
    var gs = r.nextUInt() % 100000;
    var c = makeCanvas(S, S), g = c.getContext("2d"), img = g.createImageData(S, S);
    for (var j = 0; j < S; j++) for (var i = 0; i < S; i++) {
      var k = j * S + i, nn = (H(k, gs, 5) - 0.5) * 0.025, o = ((S - 1 - j) * S + i) * 4; // y yukarı -> görüntü satırı
      img.data[o] = clamp01(px[k * 3] + nn) * 255;
      img.data[o + 1] = clamp01(px[k * 3 + 1] + nn) * 255;
      img.data[o + 2] = clamp01(px[k * 3 + 2] + nn) * 255;
      img.data[o + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    return c;
  }

  /* ================================================================ ses (soy-anim.html + GameSounds.cs) */
  var ac = null, noiseBuf, master, wet, bedF, bedG, debt = 0, muted = false;
  var LEVEL_GAIN = 0.8 * 2.8;
  function audio() {
    if (muted) return null;
    try {
      if (!ac) {
        var AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        ac = new AC();
        var sr = ac.sampleRate;
        noiseBuf = ac.createBuffer(1, sr * 2, sr);
        var d = noiseBuf.getChannelData(0);
        for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
        var comp = ac.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4; comp.connect(ac.destination);
        master = ac.createGain(); master.gain.value = LEVEL_GAIN; master.connect(comp);
        var ir = ac.createBuffer(2, Math.floor(sr * 0.22), sr);
        for (var ch = 0; ch < 2; ch++) { var b = ir.getChannelData(ch); for (var n = 0; n < b.length; n++) b[n] = (Math.random() * 2 - 1) * Math.pow(1 - n / b.length, 3); }
        var conv = ac.createConvolver(); conv.buffer = ir;
        wet = ac.createGain(); wet.gain.value = 0.16; wet.connect(conv); conv.connect(master);
        var bed = ac.createBufferSource(); bed.buffer = noiseBuf; bed.loop = true;
        bedF = ac.createBiquadFilter(); bedF.type = "bandpass"; bedF.Q.value = 0.8;
        bedG = ac.createGain(); bedG.gain.value = 0;
        bed.connect(bedF); bedF.connect(bedG); bedG.connect(master); bed.start();
      }
      if (ac.state === "suspended") ac.resume();
      return ac;
    } catch (e) { return null; }
  }
  function out(node, pan) {
    if (ac.createStereoPanner) { var p = ac.createStereoPanner(); p.pan.value = pan; node.connect(p); node = p; }
    node.connect(master); node.connect(wet);
  }
  function grain(type, freq, q, dur, vol, delay) {
    var a = audio(); if (!a) return;
    var t = a.currentTime + (delay || 0), src = a.createBufferSource(), f = a.createBiquadFilter(), v = a.createGain();
    src.buffer = noiseBuf; f.type = type; f.frequency.value = freq; f.Q.value = q;
    v.gain.setValueAtTime(0.0001, t); v.gain.exponentialRampToValueAtTime(vol, t + Math.min(0.0015, dur / 4)); v.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f); f.connect(v); out(v, (Math.random() - 0.5) * 0.7); src.start(t, Math.random() * 1.8, dur + 0.01);
  }
  function tone(freq, delay, dur, vol, to) {
    var a = audio(); if (!a) return;
    var t = a.currentTime + delay, o = a.createOscillator(), v = a.createGain();
    o.frequency.setValueAtTime(freq, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
    v.gain.setValueAtTime(0.0001, t); v.gain.exponentialRampToValueAtTime(vol, t + 0.004); v.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(v); out(v, 0); o.start(t); o.stop(t + dur + 0.02);
  }
  var FINE = { every: 5, type: "bandpass", f: [3200, 7000], q: [3, 8], dur: [0.004, 0.012], vol: 1.1, bedF: 4200, bedV: 0.05 };
  function mix(r, x) { return r[0] + (r[1] - r[0]) * x; }
  function peelNoise(pxDist, p) {
    var a = audio(); if (!a || pxDist <= 0) return;
    var c = FINE, t = a.currentTime, speed = Math.min(1, pxDist / 14);
    bedF.frequency.setTargetAtTime(c.bedF * (0.85 + p * 0.35), t, 0.02);
    bedG.gain.cancelScheduledValues(t);
    bedG.gain.setTargetAtTime(c.bedV * (0.35 + speed), t, 0.012);
    bedG.gain.setTargetAtTime(0, t + 0.05, 0.035);
    debt += pxDist;
    var n = 0;
    while (debt >= c.every && n < 8) {
      debt -= c.every; n++;
      var loud = Math.pow(Math.random(), 2.2), freq = mix(c.f, Math.random()) * (0.9 + p * 0.25), delay = Math.random() * 0.022;
      grain(c.type, freq, mix(c.q, Math.random()), mix(c.dur, Math.random()), c.vol * (0.12 + 0.88 * loud), delay);
      if (loud > 0.85) tone(2400 + Math.random() * 1800, delay, 0.014, 0.05);
    }
    debt = Math.min(debt, c.every);
  }
  function mallet(f, delay, dur, vol, bend) {
    var to = bend ? f * (1 + bend) : 0;
    tone(f, delay, dur, vol, to);
    tone(f * 2, delay, dur * 0.55, vol * 0.3, to ? to * 2 : 0);
    tone(f * 3.98, delay, dur * 0.18, vol * 0.12);
  }
  function bell(f, delay, dur, vol) {
    tone(f, delay, dur, vol); tone(f * 2.76, delay, dur * 0.5, vol * 0.35); tone(f * 5.4, delay, dur * 0.22, vol * 0.16);
  }
  var SFX = {
    peelStart: function () { grain("bandpass", 2600, 5, 0.018, 0.7); },
    peelFinish: function () { tone(420, 0, 0.1, 0.22, 150); grain("bandpass", 2800, 3, 0.022, 0.9); grain("bandpass", 1500, 3, 0.03, 0.45, 0.012); },
    blocked: function () { tone(150, 0, 0.16, 0.3, 90); },
    land: function (color) { tone(430 + color * 70, 0, 0.09, 0.14); grain("bandpass", 1900, 6, 0.012, 0.5); },
    match: function () {
      grain("lowpass", 900, 1.2, 0.05, 0.9); tone(720, 0, 0.09, 0.22, 260);
      [784, 988, 1319].forEach(function (f, i) { mallet(f, 0.03 + i * 0.06, 0.38, 0.085); });
      for (var i = 0; i < 5; i++) grain("bandpass", 6500 + Math.random() * 3500, 7, 0.008, 0.25 + Math.random() * 0.25, 0.04 + Math.random() * 0.14);
    },
    win: function () {
      var f = [523, 659, 784, 1047, 1319];
      f.forEach(function (x, i) { mallet(x, i * 0.075, 0.32, 0.14); });
      var c = f.length * 0.075 + 0.02;
      bell(1047, c, 0.9, 0.07); bell(1319, c + 0.01, 0.85, 0.06); bell(1568, c + 0.02, 0.8, 0.055);
      for (var i = 0; i < 7; i++) grain("bandpass", 7000 + Math.random() * 3000, 8, 0.007, 0.2 + Math.random() * 0.2, c + Math.random() * 0.5);
    },
    lose: function () {
      grain("lowpass", 170, 1, 0.12, 0.7);
      mallet(392, 0.02, 0.28, 0.13); mallet(311, 0.19, 0.3, 0.13); mallet(262, 0.36, 0.7, 0.14, -0.03);
    }
  };
  function sfx(name, arg) { if (!muted) SFX[name](arg); }
  function vibrate(ms) { try { if (navigator.vibrate) navigator.vibrate(ms); } catch (e) {} }

  /* ================================================================ bölüm ve kurallar */
  // id = katman sırası (büyük id üstte). [yatay mı, sütun, satır, uzunluk, renk]
  var LEVEL = [
    [true, 1, 0, 5, 1], [false, 5, 1, 5, 2], [false, 4, 0, 4, 0], [true, 0, 4, 4, 1], [true, 0, 2, 5, 2],
    [true, 2, 5, 4, 2], [false, 1, 1, 5, 0], [true, 3, 3, 3, 1], [false, 2, 3, 3, 0]
  ];
  var COLS = 6, ROWS = 6, SLOTS = 5, MATCH = 3, START_HEARTS = 3;

  var strips, hOwner, vOwner, gone, trayLogic, hearts, state, loseReason, lastPenalty;
  function covers(s) {
    var out = [];
    for (var i = 0; i < s.len; i++) out.push(s.h ? [s.x + i, s.y] : [s.x, s.y + i]);
    return out;
  }
  function isBlocked(id) {
    var s = strips[id], other = s.h ? vOwner : hOwner;
    return s.cells.some(function (c) { var o = other[c[1] * COLS + c[0]]; return o > id && !gone[o]; });
  }
  function blockers(id) {
    var s = strips[id], other = s.h ? vOwner : hOwner, r = [];
    s.cells.forEach(function (c) { var o = other[c[1] * COLS + c[0]]; if (o > id && !gone[o] && r.indexOf(o) < 0) r.push(o); });
    return r;
  }
  function topAt(cx, cy) {
    if (cx < 0 || cy < 0 || cx >= COLS || cy >= ROWS) return -1;
    var k = cy * COLS + cx, h = hOwner[k], v = vOwner[k];
    if (h >= 0 && gone[h]) h = -1;
    if (v >= 0 && gone[v]) v = -1;
    return h > v ? h : v;
  }
  function canPeel(id) { return state === "playing" && !gone[id] && !isBlocked(id); }
  function commit(id) {
    if (!canPeel(id)) return false;
    gone[id] = true;
    var color = strips[id].color, at = trayLogic.lastIndexOf(color), ins = at < 0 ? trayLogic.length : at + 1;
    trayLogic.splice(ins, 0, color);
    if (trayLogic.filter(function (c) { return c === color; }).length >= MATCH) trayLogic = trayLogic.filter(function (c) { return c !== color; });
    if (trayLogic.length >= SLOTS) { state = "lost"; loseReason = "tray"; }
    else if (gone.every(Boolean)) state = "won";
    return true;
  }
  function penalize(id, t) {
    if (state !== "playing") return false;
    if (lastPenalty.id === id && t - lastPenalty.t < 1) return false;
    lastPenalty = { id: id, t: t };
    hearts--;
    if (hearts <= 0) { hearts = 0; state = "lost"; loseReason = "hearts"; }
    return true;
  }

  /* ================================================================ yerleşim (BoardLayout) */
  var CELL = 36, U = CELL / 66, MARGIN = CELL * 0.1;
  var BX = 10, BY = 8, BW = COLS * CELL, BH = ROWS * CELL;
  var SLOT = 36, GAP = 5, TRAY_Y = BY + BH + 16;
  var W = BW + BX * 2, Hh = TRAY_Y + SLOT + 8;
  var TRAY_X = (W - (SLOTS * SLOT + (SLOTS - 1) * GAP)) / 2;
  var T_W = CELL - 2 * MARGIN;
  var TORN_W = 0.16;

  function geo(s) {
    var L = s.len * CELL - 2 * MARGIN;
    var x0 = BX + s.x * CELL + MARGIN, y0 = BY + s.y * CELL + MARGIN;
    return { L: L, T: T_W, x0: x0, y0: y0 };
  }
  // Yerel çerçeve: x bant boyunca (fiziksel baştan), y enine (-T/2..T/2).
  function toLocal(s, ox) {
    var g = geo(s);
    if (s.h) ctx.translate(g.x0 + ox, g.y0 + g.T / 2);
    else { ctx.translate(g.x0 + g.T / 2 + ox, g.y0); ctx.rotate(Math.PI / 2); }
    return g;
  }

  /* ================================================================ görsel durum */
  var vis, trayView, flyers, sparks, picture, pictureAlpha, revealT, dpr = 1, endAt = -1, clearedFired, frameT = 0;

  function reset() {
    strips = LEVEL.map(function (d, i) { var s = { id: i, h: d[0], x: d[1], y: d[2], len: d[3], color: d[4] }; s.cells = covers(s); return s; });
    hOwner = new Int16Array(COLS * ROWS).fill(-1);
    vOwner = new Int16Array(COLS * ROWS).fill(-1);
    strips.forEach(function (s) { s.cells.forEach(function (c) { (s.h ? hOwner : vOwner)[c[1] * COLS + c[0]] = s.id; }); });
    gone = strips.map(function () { return false; });
    trayLogic = [];
    hearts = START_HEARTS;
    state = "playing";
    loseReason = "";
    lastPenalty = { id: -1, t: -9 };
    vis = strips.map(function (s) { return { s: s, state: "idle", p: 0, from: 0, committed: false, t: 0, animFrom: 0, shake: -10, glow: -10 }; });
    trayView = [];
    flyers = [];
    sparks = [];
    pictureAlpha = 0.55;
    revealT = -1;
    endAt = -1;
    clearedFired = false;
    overlay.hidden = true;
    heartEls.forEach(function (h) { h.classList.remove("lost"); });
    kick();
  }

  /* ---- bant çizimi (StripPainter.Flat / Roll) ---- */
  var patCache = [];
  function washiPattern(color) {
    if (!patCache[color]) patCache[color] = ctx.createPattern(washi[color], "repeat");
    return patCache[color];
  }
  function fillWashi(color, x0, y0, w, h, T, shiftU) {
    var pat = washiPattern(color), k = T / WASHI_PX;
    if (pat.setTransform) pat.setTransform(new DOMMatrix().translate(-shiftU * T, -T / 2).scale(k, k));
    ctx.fillStyle = pat;
    ctx.fillRect(x0, y0, w, h);
  }
  // Gölge yalnızca: şekli ekran dışına çizip gölgesini yerine düşürür (kâğıdın altı boyanmaz, yırtık kenar kararmaz).
  function shadowRect(x, y, w, h, r, blur, offX, offY, alpha) {
    var m = ctx.getTransform(), dx = -10000, dy = 0;
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0," + alpha + ")";
    ctx.shadowBlur = blur * dpr;
    ctx.shadowOffsetX = offX * dpr - (m.a * dx + m.c * dy);
    ctx.shadowOffsetY = offY * dpr - (m.b * dx + m.d * dy);
    ctx.fillStyle = "#000";
    if (r > 0) { roundRectPath(x + dx, y + dy, w, h, r); ctx.fill(); } else ctx.fillRect(x + dx, y + dy, w, h);
    ctx.restore();
  }
  function drawCap(variant, rgb, alpha, x, y, w, h, flip) {
    var img = torn(variant, rgb, alpha);
    ctx.save();
    if (flip) { ctx.translate(x + w, y); ctx.scale(-1, 1); ctx.drawImage(img, 0, 0, w, h); }
    else ctx.drawImage(img, x, y, w, h);
    ctx.restore();
  }
  // Düz bant: yerel a..b arası kâğıt; tearA/tearB uçlar yırtık.
  function flat(s, from, to, L, T) {
    if (to - from < 1) return;
    var col = s.color, t = tint(MAIN[col]);
    var tearA = from < 0.5, tearB = to > L - 0.5;
    var cap = Math.min(T * TORN_W, (to - from) * 0.3);
    var a = from + (tearA ? cap : 0), b = to - (tearB ? cap : 0);
    var o = 1.6 * U, edge = DARK[col], vA = (s.id * 2) % 4, vB = (s.id * 2 + 1) % 4;

    shadowRect(from + 1, -T / 2 + 1, to - from - 2, T - 2, 0, 8 * U, 1.5 * U, 6 * U, 0.67);

    ctx.fillStyle = css(edge, 0.95);
    ctx.fillRect(a, -T / 2 - o, b - a, o * 1.5);
    ctx.fillRect(a, T / 2 - o * 0.5, b - a, o * 1.5);
    if (tearA) drawCap(vA, edge, 0.95, from - o, -T / 2 - o, cap + o, T + 2 * o, false);
    if (tearB) drawCap(vB, edge, 0.95, b, -T / 2 - o, cap + o, T + 2 * o, true);

    fillWashi(col, a, -T / 2, b - a, T, T, 0.37);
    if (tearA) drawCap(vA, t, 1, from, -T / 2, cap, T, false);
    if (tearB) drawCap(vB, t, 1, b, -T / 2, cap, T, true);
  }
  function roll(s, f, L, T, p, flip) {
    var R = T * 0.18 + T * 0.3 * Math.sqrt(p), h = T + 8 * U, half = h / 2, col = s.color;
    shadowRect(f - R, -half + 2, 2 * R, h - 4, R * 0.5, (8 * U + R) * 0.8, 0, 4 * U + R * 0.5, 0.59);

    var k = [0, 0.06, 0.35, 0.58, 0.78, 0.94, 1];
    ctx.beginPath();
    for (var i = 0; i < k.length; i++) {
      var x = f - R + 2 * R * k[i], hh = (i === 0 || i === k.length - 1) ? half - R * 0.35 : half;
      if (i === 0) ctx.moveTo(x, -hh); else ctx.lineTo(x, -hh);
    }
    for (var j = k.length - 1; j >= 0; j--) {
      var x2 = f - R + 2 * R * k[j], h2 = (j === 0 || j === k.length - 1) ? half - R * 0.35 : half;
      ctx.lineTo(x2, h2);
    }
    ctx.closePath();
    ctx.save();
    ctx.clip();
    fillWashi(col, f - R - 1, -half, 2 * R + 2, h, T, 0.37 - (flip ? -1 : 1) * f * 1.6 / T);
    var gr = ctx.createLinearGradient(f - R, 0, f + R, 0);
    var st = [[0, DARK[col], 0.55], [0.35, MAIN[col], 0], [0.58, LIGHT[col], 0.55], [0.78, MAIN[col], 0], [1, DARK[col], 0.55]];
    st.forEach(function (q) { gr.addColorStop(flip ? 1 - q[0] : q[0], css(tint(q[1]), q[2])); });
    ctx.globalCompositeOperation = "source-atop";
    ctx.fillStyle = gr;
    ctx.fillRect(f - R - 1, -half, 2 * R + 2, h);
    ctx.restore();

    var ang = ((f / R) % Math.PI + Math.PI) % Math.PI;
    var sx = f - (flip ? -1 : 1) * Math.cos(ang) * R * 0.85;
    ctx.strokeStyle = css(DARK[col], 0.6);
    ctx.lineWidth = 2 * U;
    ctx.beginPath(); ctx.moveTo(sx, -half + 3 * U); ctx.lineTo(sx, half - 3 * U); ctx.stroke();
  }
  function drawStrip(v, now) {
    var s = v.s, ox = 0, sh = (now - v.shake) / 0.38;
    if (sh >= 0 && sh < 1) ox = Math.sin(sh * 30) * 6 * U * (1 - sh);
    ctx.save();
    var g = toLocal(s, ox), L = g.L, T = g.T;
    if (v.p <= 0) {
      flat(s, 0, L, L, T);
      var gt = (now - v.glow) / 0.7;
      if (gt >= 0 && gt < 1) {
        ctx.strokeStyle = "rgba(255,255,255," + (1 - gt) + ")";
        ctx.lineWidth = 2 * U;
        roundRectPath(-2 * U, -T / 2 - 2 * U, L + 4 * U, T + 4 * U, 4 * U);
        ctx.stroke();
      }
    } else {
      var f = L * v.p, flip = v.from === 1;
      ctx.strokeStyle = "rgba(255,255,255," + (0.22 * (1 - v.p * 0.5)) + ")";
      ctx.lineWidth = 2 * U;
      var tw = Math.max(0, f - 2);
      if (tw > 0) ctx.strokeRect(flip ? L - f + 1 : 1, -T / 2 + 1, tw, T - 2);
      if (!flip) { flat(s, f, L, L, T); roll(s, f, L, T, v.p, false); }
      else { flat(s, 0, L - f, L, T); roll(s, L - f, L, T, v.p, true); }
    }
    ctx.restore();
  }
  function roundRectPath(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }
  function ball(x, y, r, spin, color) {
    shadowRect(x - r * 0.8, y - r * 0.8, r * 1.6, r * 1.6, r * 0.8, 8 * U, 0, 6 * U, 0.43);
    ctx.fillStyle = css(MAIN[color]);
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    ctx.save();
    ctx.translate(x, y); ctx.rotate(spin);
    ctx.strokeStyle = css(DARK[color]); ctx.lineWidth = 2.5 * U; ctx.lineJoin = "round";
    ctx.beginPath(); ctx.moveTo(0, 0);
    for (var k = 1; k < 30; k++) { var an = k * 0.42, rad = r * 0.85 * k / 30; ctx.lineTo(Math.cos(an) * rad, Math.sin(an) * rad); }
    ctx.stroke();
    ctx.restore();
  }

  /* ---- yuvalar (TrayView) ---- */
  function slotCenter(i) { i = Math.min(i, SLOTS - 1); return { x: TRAY_X + i * (SLOT + GAP) + SLOT / 2, y: TRAY_Y + SLOT / 2 }; }
  function reserve(color) {
    var at = -1;
    trayView.forEach(function (it, i) { if (it.color === color && !it.out) at = i; });
    var ins = at < 0 ? trayView.length : at + 1, it = { color: color, landed: false, out: false, pop: 0, shown: ins };
    trayView.splice(ins, 0, it);
    return it;
  }
  var pendingPops = [];
  function land(it, now) {
    it.landed = true; it.pop = 1;
    sfx("land", it.color); vibrate(10);
    var same = trayView.filter(function (x) { return x.color === it.color && x.landed && !x.out; });
    if (same.length >= MATCH) { same.forEach(function (x) { x.out = true; }); pendingPops.push({ at: now + 0.18, items: same }); }
  }

  /* ---- etkiler (FxLayer) ---- */
  function spark(x, y, vx, vy, r, rgb, life) { if (sparks.length < 300) sparks.push({ x: x, y: y, vx: vx, vy: vy, r: r, c: rgb, t: 0, life: life }); }

  /* ================================================================ dokunma (BoardView) */
  var pointer = null, drag = null, dragOrigin = 0, dragLocked = false, pending = -1, pendingStart = null, pendingConfirmed = false;
  var LOCK_CELLS = 0.12, COMMIT = 0.5, TAP_MS = 700, SNAP_MS = 180;

  function toBoard(e) {
    var r = cv.getBoundingClientRect();
    return { x: (e.clientX - r.left) * (W / r.width), y: (e.clientY - r.top) * (Hh / r.height) };
  }
  function along(s, p) { return s.h ? p.x : p.y; }
  function onDown(e) {
    if (pointer !== null || state !== "playing" || !overlay.hidden) return;
    audio();
    var p = toBoard(e), cx = Math.floor((p.x - BX) / CELL), cy = Math.floor((p.y - BY) / CELL);
    var top = topAt(cx, cy);
    if (top < 0) return;
    pointer = e.pointerId;
    try { cv.setPointerCapture(e.pointerId); } catch (err) {}
    if (canPeel(top)) {
      var v = vis[top];
      v.state = "drag"; drag = v; dragLocked = false; dragOrigin = along(v.s, p); v.downAt = p;
    } else {
      pending = top; pendingStart = p; pendingConfirmed = false;
    }
    kick();
  }
  function onMove(e) {
    if (e.pointerId !== pointer) return;
    var p = toBoard(e);
    if (drag) dragMove(drag, p);
    else if (pending >= 0 && !pendingConfirmed) {
      var s = strips[pending];
      if (Math.abs(along(s, p) - along(s, pendingStart)) > CELL * 0.25) confirmBlocked(pending);
    }
  }
  function onUp(e) {
    if (e.pointerId !== pointer) return;
    pointer = null;
    if (drag) {
      var v = drag; drag = null;
      if (dragLocked && v.p > COMMIT) { doCommit(v); beginAuto(v); }
      else if (!dragLocked && v.p <= 0) {
        // Kısa dokunuş: oyundaki "dokunarak sök" denetimi gibi, en yakın uçtan kendiliğinden sökülür.
        var g = geo(v.s), a = along(v.s, v.downAt) - (v.s.h ? g.x0 : g.y0);
        v.from = a > g.L * 0.5 ? 1 : 0;
        sfx("peelStart"); vibrate(8);
        doCommit(v); beginAuto(v);
      } else beginSnap(v);
    }
    if (pending >= 0) { if (!pendingConfirmed) confirmBlocked(pending); pending = -1; }
    kick();
  }
  function dragMove(v, p) {
    var d0 = along(v.s, p) - dragOrigin;
    if (!dragLocked) {
      if (Math.abs(d0) < CELL * LOCK_CELLS) return;
      v.from = d0 > 0 ? 0 : 1;
      dragLocked = true;
      sfx("peelStart"); vibrate(8);
    }
    var g = geo(v.s), d = d0 * (v.from === 0 ? 1 : -1);
    if (d <= 0) { dragLocked = false; v.p = 0; return; }
    setP(v, Math.max(0.04, d / g.L));
    if (v.p >= 1) { drag = null; doCommit(v); finish(v, performance.now() / 1000); }
    kick();
  }
  function beginAuto(v) { v.state = "auto"; v.animFrom = v.p; v.t = 0; }
  function beginSnap(v) { v.state = "snap"; v.animFrom = v.p; v.t = 0; }
  function doCommit(v) {
    if (v.committed) return;
    if (!commit(v.s.id)) return;
    v.committed = true;
    v.trayItem = reserve(v.s.color);
  }
  function confirmBlocked(id) {
    pendingConfirmed = true;
    var now = performance.now() / 1000, v = vis[id];
    v.shake = now;
    var heart = penalize(id, now);
    blockers(id).forEach(function (b) { vis[b].glow = now; });
    sfx("blocked"); vibrate([12, 40, 12]);
    if (heart) {
      var el = heartEls[hearts];
      if (el) el.classList.add("lost");
    }
    kick();
  }
  function setP(v, p) {
    p = clamp01(p);
    var g = geo(v.s), dist = (p - v.p) * g.L;
    if (dist > 0) {
      var ref = dist / U;
      peelNoise(ref, p);
      if (Math.random() < ref / 8) {
        var f = g.L * p, w = (Math.random() - 0.5) * g.T * 0.8, x, y;
        var lx = v.from === 0 ? f : g.L - f;
        if (v.s.h) { x = g.x0 + lx; y = g.y0 + g.T / 2 + w; } else { x = g.x0 + g.T / 2 - w; y = g.y0 + lx; }
        spark(x, y, (Math.random() - 0.5) * 90 * U, (-30 - Math.random() * 70) * U, (1.5 + Math.random() * 2.5) * U, LIGHT[v.s.color], 0.45);
      }
    }
    v.p = p;
  }
  function finish(v, now) {
    v.state = "gone";
    var g = geo(v.s), lx = v.from === 0 ? g.L : 0, sx, sy;
    if (v.s.h) { sx = g.x0 + lx; sy = g.y0 + g.T / 2; } else { sx = g.x0 + g.T / 2; sy = g.y0 + lx; }
    sfx("peelFinish"); vibrate(18);
    flyers.push({ x0: sx, y0: sy, t: 0, dur: 0.38, arc: 70 * U, size: CELL * 0.26, color: v.s.color, item: v.trayItem });
  }

  /* ================================================================ döngü */
  var raf = 0, last = 0;
  function kick() { if (!raf) { last = performance.now(); raf = requestAnimationFrame(frame); } }
  function frame(ms) {
    raf = 0;
    var dt = Math.min(0.05, (ms - last) / 1000), now = ms / 1000;
    last = ms;
    var busy = update(dt, now);
    render(now);
    if (busy) raf = requestAnimationFrame(frame);
  }
  function update(dt, now) {
    var busy = !!drag || pointer !== null;
    vis.forEach(function (v) {
      if ((now - v.shake) < 0.38 || (now - v.glow) < 0.7) busy = true;
      if (v.state === "auto") {
        busy = true;
        v.t += dt * 1000;
        var q = Math.min(1, v.t / (TAP_MS * (1 - v.animFrom * 0.8)));
        var e = q < 0.5 ? 2 * q * q : 1 - Math.pow(-2 * q + 2, 2) / 2;
        setP(v, v.animFrom + (1 - v.animFrom) * e);
        if (q >= 1) finish(v, now);
      } else if (v.state === "snap") {
        busy = true;
        v.t += dt * 1000;
        var q2 = Math.min(1, v.t / SNAP_MS);
        v.p = v.animFrom * (1 - q2);
        if (q2 >= 1) { v.p = 0; v.state = "idle"; }
      }
    });
    for (var i = flyers.length - 1; i >= 0; i--) {
      var f = flyers[i];
      busy = true;
      f.t += dt / f.dur;
      if (f.t >= 1) { flyers.splice(i, 1); land(f.item, now); }
    }
    for (var k = sparks.length - 1; k >= 0; k--) {
      var sp = sparks[k];
      sp.t += dt;
      if (sp.t >= sp.life) { sparks.splice(k, 1); continue; }
      sp.vy += 380 * U * dt; sp.x += sp.vx * dt; sp.y += sp.vy * dt;
      busy = true;
    }
    for (var pi = pendingPops.length - 1; pi >= 0; pi--) {
      busy = true;
      var pp = pendingPops[pi];
      if (now < pp.at) continue;
      pendingPops.splice(pi, 1);
      pp.items.forEach(function (it) {
        var c = slotCenter(it.shown);
        for (var n = 0; n < 16; n++) {
          var an = Math.random() * Math.PI * 2, spd = (60 + Math.random() * 130) * 1.6 * U;
          spark(c.x, c.y, Math.cos(an) * spd, Math.sin(an) * spd - 60 * U, (2 + Math.random() * 3) * 1.5 * U, n % 3 === 0 ? LIGHT[it.color] : MAIN[it.color], 0.7);
        }
        trayView.splice(trayView.indexOf(it), 1);
      });
      sfx("match"); vibrate([20, 30, 35]);
    }
    trayView.forEach(function (it, idx) {
      if (it.pop > 0) { it.pop = Math.max(0, it.pop - dt * 5); busy = true; }
      if (Math.abs(it.shown - idx) > 0.001) {
        var stp = dt * 12;
        it.shown = Math.abs(idx - it.shown) <= stp ? idx : it.shown + Math.sign(idx - it.shown) * stp;
        busy = true;
      }
    });
    var animating = vis.some(function (v) { return v.state === "auto" || v.state === "snap" || v.state === "drag"; }) || flyers.length || pendingPops.length;
    if (state === "won" && !animating && !clearedFired) {
      clearedFired = true;
      sfx("win"); vibrate([20, 30, 35]);
      revealT = 0;
      endAt = now + 1.5;
    }
    if (state === "lost" && !animating && endAt < 0) endAt = now + 0.6;
    if (revealT >= 0) {
      revealT += dt;
      var kk = clamp01(revealT / 0.5);
      pictureAlpha = 0.55 + 0.45 * kk * kk * (3 - 2 * kk);
      busy = true;
      if (revealT > 1.3) revealT = -2;
    }
    if (endAt > 0) {
      busy = true;
      if (now >= endAt) { endAt = 0; showResult(); }
    }
    return busy;
  }
  function render(now) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, Hh);
    var pad = 6 * U;
    ctx.fillStyle = PANEL;
    roundRectPath(BX - pad, BY - pad, BW + 2 * pad, BH + 2 * pad, 18 * U);
    ctx.fill();
    if (picture) {
      ctx.globalAlpha = pictureAlpha;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(picture, BX, BY, BW, BH);
      ctx.globalAlpha = 1;
    }
    vis.forEach(function (v) { if (v.state !== "gone") drawStrip(v, now); });

    if (revealT >= 0) {
      ctx.save();
      ctx.beginPath(); ctx.rect(BX, BY, BW, BH); ctx.clip();
      var t = revealT, flash = t < 0.25 ? t / 0.25 : clamp01(1 - (t - 0.25) / 0.65);
      if (flash > 0) { ctx.fillStyle = "rgba(255,255,255," + (0.55 * flash) + ")"; ctx.fillRect(BX, BY, BW, BH); }
      var k = clamp01((t - 0.3) / 0.8);
      if (k > 0 && k < 1) {
        var w = BW * 0.28, slant = BH * 0.35, x = BX + (-w - slant) + (BW + w - (-w - slant)) * k;
        ctx.fillStyle = "rgba(255,248,220,0.47)";
        ctx.beginPath(); ctx.moveTo(x + slant, BY); ctx.lineTo(x + slant + w, BY); ctx.lineTo(x + w, BY + BH); ctx.lineTo(x, BY + BH); ctx.closePath(); ctx.fill();
      }
      ctx.restore();
    }

    for (var i = 0; i < SLOTS; i++) {
      var c = slotCenter(i);
      ctx.fillStyle = PANEL;
      roundRectPath(c.x - SLOT / 2, c.y - SLOT / 2, SLOT, SLOT, SLOT * 0.2);
      ctx.fill();
    }
    trayView.forEach(function (it) {
      if (!it.landed) return;
      var c = slotCenter(it.shown), kk = SLOT * (1 + 0.22 * Math.sin(it.pop * Math.PI));
      if (it.out) kk *= 1.06;
      var h = kk / 2, b = SLOT * 0.04;
      ctx.save();
      ctx.translate(c.x - h, c.y);
      shadowRect(0, -h, kk, kk, 0, 4 * b, 0, b, 0.35);
      fillWashi(it.color, 0, -h, kk, kk, kk, 0);
      ctx.restore();
    });
    flyers.forEach(function (f) {
      var u = Math.min(1, f.t), e = u * u * (3 - 2 * u), to = slotCenter(Math.max(0, trayView.indexOf(f.item)));
      var x = f.x0 + (to.x - f.x0) * e, y = f.y0 + (to.y - f.y0) * e - Math.sin(u * Math.PI) * f.arc;
      ball(x, y, f.size * (1 - u * 0.35), u * 7, f.color);
    });
    sparks.forEach(function (sp) {
      ctx.fillStyle = css(sp.c, 1 - sp.t / sp.life);
      ctx.beginPath(); ctx.arc(sp.x, sp.y, sp.r, 0, Math.PI * 2); ctx.fill();
    });
  }
  function showResult() {
    var won = state === "won";
    ovTitle.textContent = won ? "Tertemiz!" : "Olmadı";
    ovText.textContent = won ? "Manzara koleksiyonuna eklendi." : (loseReason === "tray" ? "Yuvalar doldu." : "Kalplerin bitti.");
    ovBtn.textContent = won ? "Tekrar oyna" : "Tekrar dene";
    overlay.classList.toggle("won", won);
    overlay.hidden = false;
    if (!won) sfx("lose");
  }

  /* ================================================================ kurulum */
  function setupCanvas() {
    dpr = Math.min(window.devicePixelRatio || 1, 3);
    cv.width = Math.round(W * dpr);
    cv.height = Math.round(Hh * dpr);
    cv.style.aspectRatio = W + " / " + Hh;
    patCache = [];
  }
  function init() {
    for (var c = 0; c < 3; c++) washi[c] = bakeWashi(c);
    for (var t = 0; t < 4; t++) tornGray[t] = bakeTorn(t);
    setupCanvas();
    reset();
    var paint = function () { picture = paintScenery(384); kick(); };
    if ("requestIdleCallback" in window) requestIdleCallback(paint, { timeout: 600 }); else setTimeout(paint, 50);
  }

  cv.addEventListener("pointerdown", function (e) { e.preventDefault(); onDown(e); });
  cv.addEventListener("pointermove", onMove);
  cv.addEventListener("pointerup", onUp);
  cv.addEventListener("pointercancel", onUp);
  ovBtn.addEventListener("click", reset);
  restartBtn.addEventListener("click", reset);
  muteBtn.addEventListener("click", function () {
    muted = !muted;
    root.classList.toggle("muted", muted);
    muteBtn.setAttribute("aria-label", muted ? "Sesi aç" : "Sesi kapat");
    if (ac) { if (muted) ac.suspend(); else ac.resume(); }
  });
  var rt = 0;
  window.addEventListener("resize", function () {
    clearTimeout(rt);
    rt = setTimeout(function () {
      if (Math.round(W * Math.min(window.devicePixelRatio || 1, 3)) !== cv.width) { setupCanvas(); kick(); }
    }, 150);
  });

  init();
})();
