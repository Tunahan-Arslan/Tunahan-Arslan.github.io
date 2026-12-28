/*
 * Ganimet: Kasa Aç — dokunma demosu.
 * Oyundaki TapArea ve GameState.tap() ile aynı kurallar:
 *  - her dokunuş 1 coin taban değer
 *  - 700 ms içinde tekrar dokunulursa kombo +0.1 artar (en fazla x5)
 *  - 1000 ms dokunulmazsa kombo sıfırlanır
 *  - kesirli coin kaybolmaz, birikip tam sayı olunca eklenir
 *  - ses: komboya göre tap_1 … tap_5
 */
(function () {
  "use strict";
  var root = document.querySelector('[data-demo="ganimet"]');
  if (!root) return;

  var BASE_PER_TAP = 1;
  var COMBO_MAX = 5;
  var COMBO_WINDOW_MS = 700;
  var COMBO_DECAY_MS = 1000;
  var MAX_STEPS = Math.round((COMBO_MAX - 1) * 10);

  var btn = root.querySelector(".gm-tap");
  var area = root.querySelector(".gm-tap-area");
  var balanceEl = root.querySelector(".gm-balance");
  var comboEl = root.querySelector(".gm-combo");
  var muteBtn = root.querySelector(".gm-mute");

  var balance = 0;
  var comboCount = 0;
  var lastTap = 0;
  var remainder = 0;
  var decayTimer = null;
  var fmt = new Intl.NumberFormat("tr-TR");

  function multiplier() {
    return 1 + Math.min(comboCount, MAX_STEPS) * 0.1;
  }

  function setHot() {
    var m = multiplier();
    var hot = m > 1.01;
    root.classList.toggle("hot", hot);
    comboEl.textContent = "x" + m.toFixed(1).replace(".", ",") + " kombo";
  }

  /* ---- ses: Web Audio, ilk dokunuşta yüklenir ---- */
  var audio = null;
  var buffers = [];
  var muted = false;
  function initAudio() {
    if (audio || muted) return;
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    audio = new AC();
    [1, 2, 3, 4, 5].forEach(function (i) {
      fetch("demos/sfx/tap_" + i + ".wav")
        .then(function (r) { return r.arrayBuffer(); })
        .then(function (b) {
          return new Promise(function (ok, fail) { audio.decodeAudioData(b, ok, fail); });
        })
        .then(function (buf) { buffers[i - 1] = buf; })
        .catch(function () {});
    });
  }
  function playTap() {
    if (muted || !audio) return;
    if (audio.state === "suspended") audio.resume();
    var t = (multiplier() - 1) / (COMBO_MAX - 1);
    var buf = buffers[Math.round(t * 4)];
    if (!buf) return;
    var src = audio.createBufferSource();
    var gain = audio.createGain();
    gain.gain.value = 0.85;
    src.buffer = buf;
    src.connect(gain).connect(audio.destination);
    src.start();
  }
  muteBtn.addEventListener("click", function () {
    muted = !muted;
    root.classList.toggle("muted", muted);
    muteBtn.setAttribute("aria-label", muted ? "Sesi aç" : "Sesi kapat");
    if (!muted) initAudio();
  });

  /* ---- efektler ---- */
  function spawn(cls, x, y, text) {
    var el = document.createElement("span");
    el.className = cls;
    el.style.left = x + "px";
    el.style.top = y + "px";
    if (text) el.textContent = text;
    area.appendChild(el);
    el.addEventListener("animationend", function () { el.remove(); });
  }

  function tap(e) {
    e.preventDefault();
    initAudio();

    var now = performance.now();
    if (now - lastTap <= COMBO_WINDOW_MS) {
      comboCount = Math.min(comboCount + 1, MAX_STEPS);
    } else {
      comboCount = 0;
    }
    lastTap = now;
    playTap();

    remainder += BASE_PER_TAP * multiplier();
    var gain = Math.floor(remainder + 1e-9);
    remainder -= gain;
    balance += gain;
    balanceEl.textContent = fmt.format(balance);
    setHot();

    var r = area.getBoundingClientRect();
    var x = e.clientX - r.left;
    var y = e.clientY - r.top;
    spawn("gm-ripple", x, y);
    if (gain > 0) spawn("gm-gain", x, y, "+" + gain);

    btn.classList.add("down");
    clearTimeout(decayTimer);
    decayTimer = setTimeout(function () {
      comboCount = 0;
      setHot();
    }, COMBO_DECAY_MS);
  }

  btn.addEventListener("pointerdown", tap);
  ["pointerup", "pointercancel", "pointerleave"].forEach(function (ev) {
    btn.addEventListener(ev, function () { btn.classList.remove("down"); });
  });
  btn.addEventListener("keydown", function (e) {
    if (e.key !== "Enter" && e.key !== " ") return;
    var r = btn.getBoundingClientRect();
    tap({
      preventDefault: function () { e.preventDefault(); },
      clientX: r.left + r.width / 2,
      clientY: r.top + r.height / 2
    });
    setTimeout(function () { btn.classList.remove("down"); }, 90);
  });

  setHot();
})();
