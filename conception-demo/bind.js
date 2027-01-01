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
  // exact values typed by a person: a decimal (exponent allowed), a ratio "613380/23" or a mixed number "26668 16/23"
  function fracOf(text) {
    const s = String(text).trim().replace(/[−–]/g, "-").replace(/,/g, "");
    let m;
    if ((m = /^(-?)(\d+)\s+(\d+)\s*\/\s*(\d+)$/.exec(s))) { const w = BigInt(m[2]), a = BigInt(m[3]), d = BigInt(m[4]); if (d === 0n) throw new Error("division by zero"); const n = w * d + a; return [m[1] ? -n : n, d]; }
    if ((m = /^(.+?)\s*\/\s*(.+)$/.exec(s))) { const [a, b] = Yg.frac(m[1]), [c, d] = Yg.frac(m[2]); if (c === 0n) throw new Error("division by zero"); let n = a * d, q = b * c; if (q < 0n) { n = -n; q = -q; } return [n, q]; }
    return Yg.frac(s);
  }
  const fnum = f => Number(f[0]) / Number(f[1]);
  // the instant at which the clock reads exactly the typed SFO_BB (then the first millisecond it shows it)
  function instantOfText(key, text) {
    const c = H.CLOCKS[key], [bn, bd] = fracOf(text), bb = fnum([bn, bd]);
    let ms = null;
    const out = Yg.instantsOfFrac(c.ztp[0] * c.unit[1] * bd + bn * c.unit[0] * c.ztp[1], c.ztp[1] * c.unit[1] * bd);
    ms = out.length ? out[0] : instantRaw(key, bb);
    if (ms === null) return null;
    for (let i = 0; i < 4000 && reading(key, ms).value < bb - 1e-12; i++) ms++;
    for (let i = 0; i < 2000 && reading(key, ms - 1).value >= bb - 1e-12; i++) ms--;
    return ms;
  }
  // the instant of an exact TNLDY on the canonical clock
  function instantOfTnldy(text) {   // the first millisecond at which TNLDY has reached the value (compared exactly)
    const [n, d] = fracOf(text), out = Yg.instantsOfFrac(n, d); if (!out.length) return null;
    const DEN = BigInt(Yg.YG_DEN * Yg.DAY_MS), reached = ms => BigInt(Yg.zOf(ms).num) * d >= n * DEN;
    let ms = out[0];
    for (let i = 0; i < 10 && !reached(ms); i++) ms++;
    for (let i = 0; i < 10 && reached(ms - 1); i++) ms--;
    return ms;
  }
  // a Nsukka date and time: 2042-11-13 · 2042-11-13 19:49[:33[.914]] · 13 Nov 2042 [19:49[:33]]
  function instantOfDate(text) {
    const s = String(text).trim().replace("T", " "), MON = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
    let y, mo, d, rest, m;
    if ((m = /^(-?\d{1,6})-(\d{1,2})-(\d{1,2})\s*(.*)$/.exec(s))) { y = +m[1]; mo = +m[2]; d = +m[3]; rest = m[4]; }
    else if ((m = /^(\d{1,2})\s+([A-Za-z]{3,})\.?,?\s+(-?\d{1,6})\s*(.*)$/.exec(s))) { y = +m[3]; mo = MON.indexOf(m[2].slice(0, 3).toLowerCase()) + 1; d = +m[1]; rest = m[4]; }
    else if ((m = /^([A-Za-z]{3,})\.?\s+(\d{1,2}),?\s+(-?\d{1,6})\s*(.*)$/.exec(s))) { y = +m[3]; mo = MON.indexOf(m[1].slice(0, 3).toLowerCase()) + 1; d = +m[2]; rest = m[4]; }
    else return null;
    if (!(mo >= 1 && mo <= 12 && d >= 1 && d <= 31)) return null;
    let h = 0, mi = 0, sec = 0, msec = 0;
    if (rest) { const t = /^(\d{1,2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?$/.exec(rest.trim()); if (!t) return null; h = +t[1]; mi = +t[2]; sec = +(t[3] || 0); msec = +((t[4] || "0").padEnd(3, "0")); }
    const dt = new Date(0); dt.setUTCFullYear(y, mo - 1, d); dt.setUTCHours(h, mi, sec, msec);
    return dt.getTime() - 3600000;   // Nsukka is UTC+1
  }
  function nsukka(ms) {
    if (ms === null || !Number.isFinite(ms) || Math.abs(ms) > MAXMS) return "—";
    try { const s = Yg.nsukka(ms); return s; } catch { return new Date(ms + 3600000).toISOString().replace("T", " ").replace("Z", ""); }
  }
  // the gestation window of a clock: the instants of oogenesis −147.60, birth 82.80 and toddler 212.40
  function windowOf(key) {
    return { start: instantOf(key, -147.60), birth: instantOf(key, 82.80), end: instantOf(key, 212.40) };
  }

  const API = { LIST, isCountdown, reading, instantOf, instantOfText, instantOfTnldy, instantOfDate, fracOf, windowOf, nsukka, H, Yg };
  if (typeof module !== "undefined") module.exports = API; else root.BIND = API;
})(this);
