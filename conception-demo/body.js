// Procedural bodies for regimes c and d: the state (state.js) → a list of primitives (capsules with
// linearly varying radius) per twin. Units are mm. Body frame: x ventral, y cranial (up), z lateral.
// Materials: 0 tissue (surface), 1 heart bulge (surface), 2 somite (surface), 3 groove (subtracted from
// the surface), 10 bone (inside), 11 fluid organ (inside), 12 heart chamber (inside), 13 eye (inside, colour),
// 14 skull (surface, bright when ossified).
(function (root) {
  "use strict";
  const S_ = (typeof STATE !== "undefined") ? STATE : require("./state.js");
  const { sm, lin, clamp } = S_;
  const DEG = Math.PI / 180;
  const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
  const rot2 = (v, t) => [v[0] * Math.cos(t) - v[1] * Math.sin(t), v[0] * Math.sin(t) + v[1] * Math.cos(t), v[2]]; // about z, CCW
  const norm3 = v => { const l = Math.hypot(v[0], v[1], v[2]); return [v[0] / l, v[1] / l, v[2] / l]; };
  const yaw = (v, t) => [v[0] * Math.cos(t) + v[2] * Math.sin(t), v[1], -v[0] * Math.sin(t) + v[2] * Math.cos(t)];

  // One body in its own frame. side = +1 for the near (z+) side.
  function body(P, t, tw) {
    const prims = [], cap = (a, b, ra, rb, mat) => prims.push({ a, b, ra, rb: rb === undefined ? ra : rb, mat });
    const S = P.sizeMM, post = P.regime === "d", ph = tw.phase;
    const fet = P.fetus, disc = P.disc;
    const mv = P.move * (post ? 1 : 0.6), osc = (f, k) => Math.sin(t * f + ph * 7.1 + k);
    const startle = tw.startle || 0;

    // proportions
    const late = sm(98, 280, P.d);
    let hf = (0.06 + 0.2 * P.headFold) * (1 - 0.22 * late);
    if (post) hf = 0.195 - 0.02 * lin(280, 640, P.d);
    const headR = S * hf * (1 - 0.7 * disc);
    const Ls = S * (post ? 0.62 : 0.72 - 0.15 * P.headFold * (1 - fet) + 0.06 * fet);
    const theta = (post ? 0.08 * (1 - P.stand) : P.curl * 265 * DEG) * (1 - disc);
    const thick = (post ? 0.16 + 0.015 * P.fat : 0.07 + 0.05 * P.headFold + 0.04 * fet + 0.025 * P.fat) * (1 - 0.55 * disc) * (1 + 0.03 * (P.breathe ? osc(2.2, 0) : 0));

    // spine arc
    const N = 10, pts = [], T = [], Nv = [];
    let p = [0, 0, 0];
    for (let i = 0; i <= N; i++) {
      const a = -theta / 2 + theta * (i / N);
      T.push([Math.sin(a), -Math.cos(a), 0]); Nv.push([Math.cos(a), Math.sin(a), 0]);
      pts.push(p); if (i < N) p = add(p, mul([Math.sin(a + theta / N / 2), -Math.cos(a + theta / N / 2), 0], Ls / N));
    }
    const at = s => { const f = clamp(s, 0, 1) * N, i = Math.min(N - 1, Math.floor(f)), u = f - i;
      return { p: add(mul(pts[i], 1 - u), mul(pts[i + 1], u)), T: T[Math.round(f)], N: Nv[Math.round(f)] }; };
    const radius = s => { // trunk radius along the spine
      const emb = 0.85 + 0.3 * Math.sin(Math.PI * clamp(s * 1.1, 0, 1)) - 0.8 * sm(0.75, 1, s) * (1 - fet);   // embryo: tapering tail
      const fe = 0.92 + 0.12 * Math.sin(Math.PI * s) + 0.12 * P.chest * (1 - s);
      return S * thick * (emb * (1 - fet) + fe * fet);
    };
    for (let i = 0; i < N; i++) {
      const s0 = i / N, s1 = (i + 1) / N;
      cap(pts[i], pts[i + 1], Math.max(radius(s0), 0.02 * S), Math.max(radius(s1), 0.015 * S), 0);
    }
    // the flat germ disc (entries 27–30): an oval plate, seen face-on from the side
    if (disc > 0.02) for (let i = 0; i <= N; i++) {
      const s = i / N, wx = S * 0.22 * disc * Math.sqrt(Math.max(0, Math.sin(Math.PI * (0.04 + 0.92 * s))));
      cap(add(pts[i], [-wx, 0, 0]), add(pts[i], [wx, 0, 0]), S * 0.025, S * 0.025, 0);
    }
    // neural groove (open neural folds) along the dorsal line
    if (P.neuralOpen > 0.02 && !disc) for (let i = 0; i < N; i++) {
      const a = at(i / N), b = at((i + 1) / N);
      cap(add(a.p, mul(a.N, -radius(i / N) * 1.05)), add(b.p, mul(b.N, -radius((i + 1) / N) * 1.05)), radius(i / N) * 0.35 * P.neuralOpen, radius((i + 1) / N) * 0.35 * P.neuralOpen, 3);
    }
    // head
    const a0 = at(0), up = mul(a0.T, -1);
    const flexH = (post ? 0 : 0.35 * (1 - fet) + 0.15);
    const hdir = rot2(up, flexH * (1 - disc));
    const hc = add(a0.p, mul(hdir, headR * (post ? 1.2 : 0.85)));
    cap(hc, hc, headR, headR, 14);
    if (post) cap(a0.p, add(a0.p, mul(hdir, headR * 0.5)), headR * 0.42, headR * 0.45, 0);   // neck
    const vent = rot2(hdir, -90 * DEG); // head's forward (ventral) direction
    if (fet > 0 || post) {
      const jaw = add(add(hc, mul(vent, headR * 0.55)), mul(hdir, -headR * 0.35 - (P.suck ? 0.04 * headR * (1 + osc(5, 1)) : 0)));
      cap(add(hc, mul(vent, headR * 0.3)), jaw, headR * 0.55 * fet, headR * 0.42 * Math.max(fet, post ? 1 : 0), 0);
    }
    // eye (near side), ear
    if (post) {   // face: eyes, nose, ears on both sides
      for (const z of [1, -1]) { const e = add(add(hc, mul(vent, headR * 0.8)), add(mul(hdir, headR * 0.12), [0, 0, z * headR * 0.36])); cap(e, e, headR * 0.13, undefined, 13);
        const ea = add(add(hc, mul(vent, -headR * 0.05)), [0, 0, z * headR * 0.98]); cap(ea, ea, headR * 0.2, undefined, 0); }
      const ns = add(hc, add(mul(vent, headR * 0.95), mul(hdir, -headR * 0.12))); cap(ns, ns, headR * 0.12, undefined, 0);
    } else {
      if (P.eye > 0) cap(add(add(hc, mul(vent, headR * 0.5)), [0, 0, headR * 0.6]), add(add(hc, mul(vent, headR * 0.5)), [0, 0, headR * 0.6]), headR * (0.12 + 0.06 * P.eye) * P.eye, undefined, 13);
      if (P.ear > 0) { const e = add(add(hc, mul(vent, -headR * 0.15)), add(mul(hdir, -headR * 0.15), [0, 0, headR * 0.9])); cap(e, e, headR * 0.2 * P.ear, undefined, 0); }
    }
    // pharyngeal arches
    if (P.arches > 0.02) for (let k = 0; k < 4; k++) {
      const q = add(a0.p, add(mul(a0.N, radius(0) * (0.7 + 0.1 * k)), mul(a0.T, S * 0.03 * k)));
      cap(q, q, S * 0.03 * P.arches, undefined, 0);
    }
    // heart: the cardiac bulge of the embryo, then the chamber inside the chest
    if (P.heart) {
      const hb = at(0.26), beat = 0.5 + 0.5 * Math.sin(t * 2 * Math.PI * P.heartBpm / 60);
      const bulge = (1 - fet) * (1 - disc);
      if (bulge > 0.02) { const q = add(hb.p, mul(hb.N, radius(0.26) * 0.85)); cap(q, q, S * 0.11 * bulge * (0.95 + 0.05 * beat), undefined, 1); }
      const q = add(hb.p, mul(hb.N, radius(0.26) * 0.3)); cap(q, q, radius(0.26) * 0.38 * (0.9 + 0.1 * beat), undefined, 12);
    }
    // somites along the dorsal side, cranial first
    const somFade = 1 - sm(S_.B(78), S_.B(83), P.bb);
    for (let i = 0; i < P.somites && somFade > 0.02; i++) {
      const s = 0.1 + 0.82 * (i + 0.5) / 44, a = at(s), q = add(a.p, mul(a.N, -radius(s) * 0.78));
      cap(q, q, Math.max(radius(s) * 0.36, S * 0.012) * somFade, undefined, 2);
    }
    // bones: spine and skull (skull is the head primitive, mat 14)
    if (P.bone > 0) for (let i = 0; i < N; i++) {
      const a = at(i / N), b = at((i + 1) / N);
      cap(add(a.p, mul(a.N, -radius(i / N) * 0.55)), add(b.p, mul(b.N, -radius((i + 1) / N) * 0.55)), radius(i / N) * 0.16, undefined, 10);
    }
    // fluid organs
    if (P.bladder) { const a = at(0.86), q = add(a.p, mul(a.N, radius(0.86) * 0.3)); cap(q, q, radius(0.86) * 0.28, undefined, 11); }
    if (P.stomach) { const a = at(0.55), q = add(a.p, mul(a.N, radius(0.55) * 0.15)); cap(q, q, radius(0.55) * 0.26 * (P.swallow ? 0.9 + 0.1 * osc(0.7, 2) : 1), undefined, 11); }

    // limbs
    if (P.limb > 0.01) {
      const fl = post ? 0 : fet;
      const legFrac = post ? 0.44 + 0.1 * lin(280, 640, P.d) : 0.08 + 0.39 * P.limb * (0.35 + 0.65 * fet);
      const armFrac = post ? 0.42 : 0.07 + 0.35 * P.limb * (0.4 + 0.6 * fet);
      const lr = S * (0.035 + 0.02 * fet + 0.012 * P.fat) * (post ? 1.15 : 1);
      // walking / standing / lying poses after birth; flexed in utero
      const walk = post && P.toddler ? 1 : 0, gait = t * 3.4 + ph;
      for (const side of [1, -1]) {
        const g = side * Math.sin(gait) * walk;
        // arm
        const sh = at(0.2), shoulder = add(sh.p, [0, 0, side * radius(0.2) * 0.85]);
        const armFlex = post ? (1 - P.stand) * (60 + 30 * mv * osc(1.3, side)) * DEG + P.stand * (-g * 25 * DEG + 8 * DEG) : (40 + 50 * P.elbow * fl + 15 * mv * osc(1.1, side) + 25 * startle) * DEG;
        const elbowB = post ? (1 - P.stand) * 60 * DEG + P.stand * 20 * DEG : (15 + 75 * P.elbow) * DEG;
        let ua = rot2(sh.T, armFlex), fa = rot2(ua, elbowB);
        if (post) { const ab = (0.35 + 0.25 * (1 - P.stand)) * side; ua = norm3([ua[0], ua[1], ab]); fa = norm3([fa[0], fa[1], ab * 0.6]); }
        const e = add(shoulder, mul(ua, S * armFrac * 0.48)), w = add(e, mul(fa, S * armFrac * 0.4));
        const inw = [0, 0, -side * S * 0.04 * P.inward * (post ? 0 : 1)];
        const wr = add(w, inw);
        cap(shoulder, e, lr, lr * 0.9, 0); cap(e, wr, lr * 0.9, lr * 0.75, 0);
        if (P.limb > 0.4 && P.fat >= 0) {
          cap(add(shoulder, mul(ua, S * armFrac * 0.08)), add(e, mul(ua, -S * armFrac * 0.06)), lr * 0.3, undefined, 10);
          cap(add(e, mul(fa, S * armFrac * 0.05)), add(w, mul(fa, -S * armFrac * 0.05)), lr * 0.28, undefined, 10);
        }
        if (P.handPlate > 0) {
          const hcn = add(wr, mul(fa, lr * 1.1 * P.handPlate));
          cap(wr, hcn, lr * 0.8, lr * (0.55 + 0.45 * P.handPlate) * (1 - 0.35 * P.digits), 0);
          if (P.digits > 0.05) for (let k = 0; k < 5; k++) {
            const sp = (k - 2) * 0.32 * (1 - 0.7 * P.grasp), dir = [fa[0], fa[1], side * sp];
            const len = S * 0.055 * P.digits * (0.7 + 0.3 * fet) * (1 - 0.55 * P.grasp) * (k === 0 ? 0.7 : 1);
            const dn = Math.hypot(...dir), dv = mul(dir, 1 / dn);
            const bend = rot2(dv, 55 * P.grasp * DEG);
            cap(hcn, add(hcn, mul(bend, len)), lr * 0.28, lr * 0.2, 0);
          }
        }
        // leg
        const hp = at(post ? 0.98 : 0.92 + 0.05 * fet), hip = add(hp.p, [0, 0, side * radius(0.95) * 0.7]);
        const hipFlex = post ? (1 - P.stand) * (55 + 30 * mv * osc(1.7, 2 + side)) * DEG + P.stand * g * 28 * DEG : (35 + 60 * fl + 20 * mv * osc(0.9, 3 + side) + 20 * startle) * DEG;
        const knee = post ? (1 - P.stand) * -(70 + 25 * mv * osc(1.7, 4 + side)) * DEG + P.stand * -Math.max(0, g) * 35 * DEG : -(20 + 95 * fl) * DEG;
        const th = rot2(hp.T, hipFlex), sn = rot2(th, knee);
        const k = add(hip, mul(th, S * legFrac * 0.5)), an = add(k, mul(sn, S * legFrac * 0.46));
        cap(hip, k, lr * 1.25, lr, 0); cap(k, an, lr, lr * 0.75, 0);
        if (P.limb > 0.4) { cap(add(hip, mul(th, S * legFrac * 0.08)), add(k, mul(th, -S * legFrac * 0.05)), lr * 0.33, undefined, 10); cap(add(k, mul(sn, S * legFrac * 0.05)), add(an, mul(sn, -S * legFrac * 0.05)), lr * 0.3, undefined, 10); }
        if (P.footPlate > 0) { const fd = rot2(sn, 90 * DEG); cap(an, add(an, mul(fd, S * 0.09 * P.footPlate * (0.6 + 0.4 * fet))), lr * 0.7, lr * 0.55, 0); }
      }
    }
    return { prims, headC: hc, headR, S };
  }

  // Transform a body: roll about z (in the sagittal plane), yaw about y, then translate.
  function place(b, roll, yw, at) {
    const tf = v => add(yaw(rot2(v, roll), yw), at);
    for (const q of b.prims) { q.a = tf(q.a); q.b = tf(q.b); }
    b.headC = tf(b.headC);
    return b;
  }
  function bbox(prims) {
    const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
    for (const q of prims) for (const [p, r] of [[q.a, q.ra], [q.b, q.rb]]) for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], p[i] - r); hi[i] = Math.max(hi[i], p[i] + r); }
    return { lo, hi, c: [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2] };
  }

  // The scene for regime c (in utero) or d (after birth). Twin 0 = boy (A), twin 1 = girl (B).
  function scene(P, t, stim) {
    const out = { twins: [], sacs: [], P };
    const sac = P.sacMM;
    for (let i = 0; i < 2; i++) {
      const tw = { phase: i * 1.7, startle: stim ? stim[i] : 0 };
      const b = body(P, t, tw);
      const bx = bbox(b.prims);
      if (P.regime === "c") {
        const gap = sac * (0.08 - 0.05 * P.crowded);
        const cx = (i === 0 ? -1 : 1) * (sac + gap);
        const roll = i === 0 ? 25 * DEG : 200 * DEG;
        // centre the body in its sac (the body sits low in the sac early on, beside the yolk sac)
        const c = rot2([-bx.c[0], -bx.c[1], 0], roll);
        place(b, roll, 0, add([cx, (i === 0 ? 0.05 : -0.05) * sac, 0], c));
        out.sacs.push({ c: [cx, 0, 0], r: sac, placDir: i === 0 ? [-0.6, 0.8] : [0.6, 0.8], yolk: P.yolk });
      } else {
        const roll = (1 - P.stand) * 90 * DEG, yw = -55 * DEG;
        place(b, roll, yw, [0, 0, 0]);
        const bb = bbox(b.prims);
        let x = (i === 0 ? -1 : 1) * P.sizeMM * 0.55, z = 0;
        if (P.toddler) { const a = t * 0.25 + i * Math.PI; x += Math.cos(a) * P.sizeMM * 0.25; z += Math.sin(a) * P.sizeMM * 0.25; }
        const bob = P.toddler ? Math.abs(Math.sin(t * 3.4 + i * 1.7)) * P.sizeMM * 0.012 : 0;
        place(b, 0, 0, [x - bb.c[0], -bb.lo[1] + bob, z - bb.c[2]]);
      }
      b.bbox = bbox(b.prims);
      out.twins.push(b);
    }
    return out;
  }

  const API = { body, scene, bbox };
  if (typeof module !== "undefined") module.exports = API; else root.BODY = API;
})(this);
