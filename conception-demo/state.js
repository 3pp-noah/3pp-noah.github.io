// State model of the gestation simulation: everything the renderers need at a given SFO_BB.
// Every change of stage is keyed to a ledger entry (by its number n in ledger.json); between
// entries the continuous parameters are only interpolated. Sizes (mm) are display-scale norms
// used for framing; they are not ledger stages and are never shown as data.
(function (root) {
  "use strict";
  const L = (typeof LEDGER !== "undefined") ? LEDGER : require("./ledger.js");
  const E = L.entries;
  const BBMIN = L.meta.bb_min, BBMAX = L.meta.bb_max;
  const B = n => E[n - 1].bb_lo, Bh = n => E[n - 1].bb_hi;
  const toD = bb => (bb + 18) / 0.36, toBB = d => -18 + 0.36 * d;
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  const lin = (a, b, x) => clamp((x - a) / (b - a), 0, 1);
  const sm = (a, b, x) => { const t = lin(a, b, x); return t * t * (3 - 2 * t); };
  const table = (pts, x) => { // piecewise-linear lookup, pts sorted by x
    if (x <= pts[0][0]) return pts[0][1];
    for (let i = 1; i < pts.length; i++) if (x <= pts[i][0]) { const [x0, y0] = pts[i - 1], [x1, y1] = pts[i]; return y0 + (y1 - y0) * (x - x0) / (x1 - x0); }
    return pts[pts.length - 1][1];
  };
  const logtable = (pts, x) => Math.exp(table(pts.map(([a, b]) => [a, Math.log(b)]), x));

  // Regimes: a ovarian (1–16), b microscopic (17–25), c ultrasound (26–113, to delivery), d postnatal 3D (after delivery).
  const DELIVERY = B(113) + 0.36; // one day after the due date arrives
  function regime(bb) {
    if (bb < B(17)) return "a";
    if (bb < B(26)) return "b";
    if (bb < DELIVERY) return "c";
    return "d";
  }
  const REGIME_NAME = { a: "Ovary · follicles", b: "Microscope · oocytes and conceptuses", c: "Ultrasound · in utero", d: "3D · after birth" };

  // current = the latest entry that has started (bb_lo <= bb); inRange = ranges containing bb.
  function current(bb) { let k = 0; for (let i = 0; i < E.length; i++) if (E[i].bb_lo <= bb + 1e-9) k = i; return E[k]; }
  function inRange(bb) { return E.filter(e => e.range && e.bb_lo <= bb + 1e-9 && bb <= e.bb_hi + 1e-9); }
  function started(n, bb) { return bb + 1e-9 >= B(n); }

  // Somites: entries 31..74 are somites 1..44.
  function somites(bb) { let c = 0; for (let n = 31; n <= 74; n++) if (started(n, bb)) c = n - 30; return c; }

  // ---- regime a: follicle growth index g (0 primordial … 8 dominant), keyed to entries
  const G_KEYS = () => [[B(1), 0], [B(2), 1], [B(3), 2], [B(4), 3], [B(5), 4], [B(6), 5], [B(7), 6], [B(12), 7], [B(16), 8], [B(19), 9]];
  // follicle diameter (mm) for each g; entries 3 and 4 name 0.1 mm and 0.2 mm themselves
  const FOLL_MM = [0.03, 0.05, 0.1, 0.2, 0.4, 1.2, 2.5, 6, 14, 20];

  function params(bb) {
    bb = clamp(bb, BBMIN, BBMAX);
    const d = toD(bb), r = regime(bb), cur = current(bb);
    const P = { bb, d, week: d / 7, regime: r, regimeName: REGIME_NAME[r], entry: cur, inRange: inRange(bb), somites: somites(bb) };

    // regime a
    const g = table(G_KEYS(), bb);
    P.follicle = {
      g, mm: table(FOLL_MM.map((v, i) => [i, v]), g),
      cohortCycle: started(7, bb) ? Math.max(...[7, 8, 9, 10, 11, 12].filter(n => started(n, bb)).map(n => n - 7)) : -1,
      cohortPhase: started(7, bb) && !started(16, bb) ? cyclePhase(bb) : 0,
      dominant: sm(B(16), B(16) + 1.2, bb),
      menses: started(12, bb) ? 1 - lin(B(13), B(15), bb) : 0,   // shedding from "Start of Menses" until "Estrogen Surge Ends Menses 2"
      lining: !started(12, bb) ? 0.8 : started(15, bb) ? 0.25 + 0.6 * lin(B(15), B(26), bb) : 0.2,
    };
    // regime b
    P.cell = {
      sperm: started(17, bb) ? 1 - sm(B(22), B(22) + 0.2, bb) : 0,
      lh: started(18, bb) ? 1 - lin(B(19) + 0.6, B(20), bb) : 0,
      ovulated: sm(B(19), B(19) + 0.25, bb),
      pronuclei: started(20, bb) ? (started(22, bb) ? 3 : started(21, bb) ? 2 : 1) : 0,
      pnT: started(20, bb) ? lin(B(20), B(22) + 0.1, bb) : 0,           // pronuclei approach and meet
      cells: started(23, bb) ? Math.pow(2, 1 + Math.floor(4 * lin(B(23), (B(23) + Bh(23)) / 2, bb) + 1e-9)) : 1,
      cavity: sm((B(23) + Bh(23)) / 2, Bh(23), bb),                       // "Blastocyst Formation of Inner and Outer Cell Mass"
      zona: 1 - sm(B(24), Bh(24), bb),                                     // "Loss of Zona Pellucida, Free Blastocyst"
      attach: sm(B(25), Bh(25), bb),                                       // "Attaching Blastocyst"
    };

    // regime c and d: the bodies
    const dd = Math.max(d, 19.5);
    P.sizeMM = logtable([[19.5, 0.12], [24.5, 0.2], [28, 0.4], [31.8, 1.2], [35, 2.2], [38, 3.2], [42, 4.6], [46, 6.5], [49, 8.5], [53, 11.5], [56, 14], [60, 17],
      [63, 20], [66, 24], [70, 30], [77, 42], [84, 55], [91, 70], [98, 85], [112, 112], [126, 135], [140, 160], [168, 205], [196, 245], [224, 280],
      [252, 312], [280, 340], [360, 400], [560, 470], [640, 495]], dd);
    P.sacMM = d < B2d(26, 1) ? 0 : Math.max(table([[24.5, 0], [28, 1.2], [32, 2.4], [35, 4], [42, 8], [49, 13], [56, 18], [63, 23], [70, 28], [84, 38], [98, 50], [112, 60]], d), 0.52 * P.sizeMM);
    P.implant = sm(B(26), Bh(26), bb);                       // "Implantation"
    P.yolk = started(27, bb) ? sm(B(27), Bh(27), bb) * (1 - sm(B(83), B(88), bb)) : 0; // extraembryonic structures
    P.disc = 1 - sm(B(30), B(31) + 0.3, bb);                 // flat germ disc until neurulation and head fold
    P.headFold = sm(B(31), B(33), bb);
    P.neuralOpen = 1 - sm(B(34), B(59), bb);                  // neural folds close, then the neuropores
    P.heart = started(31, bb);                                // "Cardiac Primordium"
    P.heartBpm = table([[toD(B(31)), 70], [63, 170], [98, 155], [280, 140], [640, 120]], d);
    P.curl = started(31, bb) ? Math.max(0.15, sm(B(31), B(50), bb) * (1 - 0.45 * sm(B(79), Bh(79), bb)) + 0.15 * sm(B(109), B(112), bb)) : 0;
    P.arches = sm(B(60), B(74), bb) * (1 - sm(B(79), B(84), bb));
    P.eye = sm(B(60), Bh(75), bb);                            // lens placode → lens vesicle
    P.lids = started(82, bb) ? (started(103, bb) ? 0 : started(101, bb) ? 0.5 : 1) : 0;  // closed, partly open, open
    P.ear = sm(B(76), Bh(82), bb);                            // auricular hillocks → external ears
    P.limb = sm(B(60), Bh(83), bb);                           // buds (with the leg buds) to formed limbs
    P.handPlate = sm(B(75), Bh(75), bb), P.footPlate = sm(B(76), Bh(76), bb);
    P.digits = sm(B(77), Bh(77), bb);                          // finger rays
    P.elbow = sm(B(80), Bh(80), bb), P.inward = sm(B(81), Bh(81), bb);
    P.fetus = started(83, bb) ? sm(B(83), Bh(83), bb) : 0;   // rounded head, body and limbs
    P.bone = 0.15 * sm(B(78), Bh(78), bb) + 0.55 * sm(B(88), Bh(88), bb) + 0.3 * sm(B(88), B(102), bb);
    P.sex = started(87, bb) ? sm(B(87), Bh(87), bb) : 0;
    P.placenta = 0.35 * P.implant + 0.65 * sm(B(85), Bh(85), bb);
    P.bladder = started(86, bb), P.stomach = started(94, bb);
    P.suck = started(89, bb), P.swallow = started(94, bb), P.breathe = started(105, bb);
    P.move = started(90, bb) ? 0.5 + 0.5 * sm(B(90), B(93), bb) : 0;   // quickening
    P.fat = sm(B(90), B(112), bb) + 0.4 * sm(B(108), B(112), bb);
    P.lanugo = started(95, bb) ? (0.4 + 0.6 * sm(B(95), Bh(97), bb)) * (1 - 0.85 * sm(B(111), B(112), bb)) : 0;
    P.vernix = sm(B(108), B(110), bb);
    P.crowded = sm(B(109), B(112), bb);
    P.grasp = sm(B(111), B(112), bb);
    P.chest = sm(B(112), B(113), bb);
    P.hears = started(91, bb), P.voice = started(98, bb), P.light = started(106, bb);
    // postnatal: lying, then standing at entry 118 (d 560 governs), toddler at 119
    P.stand = sm(B(118) - 1.0, B(118), bb);
    P.toddler = started(119, bb);
    P.twin = [twinFlags(bb, "male"), twinFlags(bb, "female")];
    return P;
  }
  function B2d(n) { return toD(B(n)); }
  function cyclePhase(bb) { // 0..1 within the current recruitment cycle (between successive cohort entries)
    const ks = [7, 8, 9, 10, 11, 12, 16].map(B);
    for (let i = 0; i < ks.length - 1; i++) if (bb < ks[i + 1]) return lin(ks[i], ks[i + 1], bb);
    return 1;
  }
  // per twin: which sex-specific ledger entries apply (boy = twin A, girl = twin B)
  function twinFlags(bb, sex) {
    return { sex, label: sex === "male" ? "boy" : "girl",
      entries: E.filter(e => (e.sex === sex || (sex === "female" && e.n === 92)) && started(e.n, bb)).map(e => e.n) };
  }

  const API = { E, B, Bh, BBMIN, BBMAX, DELIVERY, toD, toBB, regime, current, inRange, somites, params, REGIME_NAME, sm, lin, clamp };
  if (typeof module !== "undefined") module.exports = API; else root.STATE = API;
})(this);
