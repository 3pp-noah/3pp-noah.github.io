// Binding the simulation to any clock on the 3pp-noah hub. A bound clock's reading is the SFO_BB position:
// live = the clock read now; time travel = the clock read at any chosen instant, and back (the instant at which the
// clock reads a given BB). Clock definitions and exact readings come from the hub's own files (web/hub/, copies).
(function (root) {
  "use strict";
  const Yg = (typeof NsukkaYg !== "undefined") ? NsukkaYg : require("./hub/nsukka-yg-clock.js");
  if (typeof NsukkaYg === "undefined" && typeof global !== "undefined") global.NsukkaYg = Yg;
  const H = (typeof HubClocks !== "undefined") ? HubClocks : require("./hub/clocks.js");
  const KEY = new Map(Object.entries(H.CLOCKS).map(([k, c]) => [c, k]));
  const MAXMS = 8.64e15;

  // every clock on display, in page order (left list top down, then right), with its side — except the countdowns:
  // a CDOWN clock (CDOWN_…, EXE_CDOWN, and their .YG twins) cannot by definition carry a gestation
  const isCountdown = c => /(^|_)CDOWN(_|\.)/.test(c.name);
  const LIST = [];
  for (const side of ["left", "right"]) for (const e of H.SIDES[side]) for (const c of [].concat(e)) if (!isCountdown(c)) LIST.push({ key: KEY.get(c), name: c.name, side, c });

  const unitDays = c => Number(c.unit[0]) / Number(c.unit[1]);
  const ztpDays = c => Number(c.ztp[0]) / Number(c.ztp[1]);
  // exact reading (text, floored to the clock's places) and its value
  function reading(key, ms) {
    const c = H.CLOCKS[key], txt = H.read(c, Yg.zOf(ms).num);
    return { text: txt, value: parseFloat(txt) };
  }
  const approx = (c, ms) => (Yg.zOf(ms).z - ztpDays(c)) / unitDays(c);
  // the instant at which the clock reads bb: exact from the hub's inverse where it exists, else by bisection
  // the first millisecond at which the clock (as displayed, floored) has reached bb
  function instantOf(key, bb) {
    let ms = instantRaw(key, bb); if (ms === null) return null;
    for (let i = 0; i < 4000 && reading(key, ms).value < bb - 1e-12; i++) ms++;
    for (let i = 0; i < 2000 && reading(key, ms - 1).value >= bb - 1e-12; i++) ms--;
    return ms;
  }
  function instantRaw(key, bb) {
    const c = H.CLOCKS[key];
    try {
      const [bn, bd] = Yg.frac(bb.toFixed(6));
      const n = c.ztp[0] * c.unit[1] * bd + bn * c.unit[0] * c.ztp[1], d = c.ztp[1] * c.unit[1] * bd;   // Z = Ztp + bb·unit
      const out = Yg.instantsOfFrac(n, d);
      if (out.length) return out[0];
    } catch (e) { /* fall through */ }
    let lo = -MAXMS, hi = MAXMS;
    if (!(approx(c, lo) <= bb && approx(c, hi) >= bb)) return null;
    for (let i = 0; i < 80 && hi - lo > 1; i++) { const m = Math.floor((lo + hi) / 2); if (approx(c, m) < bb) lo = m; else hi = m; }
    return hi;
  }
  function nsukka(ms) {
    if (ms === null || !Number.isFinite(ms) || Math.abs(ms) > MAXMS) return "—";
    try { const s = Yg.nsukka(ms); return s; } catch { return new Date(ms + 3600000).toISOString().replace("T", " ").replace("Z", ""); }
  }
  // the gestation window of a clock: the instants of oogenesis −147.60, birth 82.80 and toddler 212.40
  function windowOf(key) {
    return { start: instantOf(key, -147.60), birth: instantOf(key, 82.80), end: instantOf(key, 212.40) };
  }

  const API = { LIST, isCountdown, reading, instantOf, windowOf, nsukka, H, Yg };
  if (typeof module !== "undefined") module.exports = API; else root.BIND = API;
})(this);
