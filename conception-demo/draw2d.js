// Canvas 2D renderers for regime a (ovary: follicles growing to the two dominant follicles) and regime b
// (microscope: the two oocytes from insemination to the attaching blastocysts). Fraternal twins come from
// two oocytes, so two follicles become dominant and two conceptuses develop: A (the boy), B (the girl).
(function (root) {
  "use strict";
  const TAU = Math.PI * 2;
  let seedArr = null;
  function rnd(i) { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }
  function background() {
    if (seedArr) return seedArr;
    seedArr = [];
    for (let i = 0; i < 700; i++) { // primordial follicles scattered in the cortex (mm, ovary centred at 0)
      const a = rnd(i) * TAU, rr = 0.78 + 0.2 * rnd(i + 999);
      seedArr.push({ x: Math.cos(a) * 17 * rr, y: Math.sin(a) * 10 * rr, r: 0.015 + 0.012 * rnd(i + 77) });
    }
    return seedArr;
  }
  const TWIN = [{ x: -2.2, y: 8.0, name: "A" }, { x: 2.6, y: 7.7, name: "B" }];
  const COHORT = [[-6, 6.6], [5.6, 6.2], [-0.3, 5.4], [-3.8, 4.8], [8.2, 4.7], [0.9, 9.3], [-7.9, 3.8]];

  function follicle(ctx, x, y, R, g, k, label, alpha) {
    // stage by g: 0 primordial (flat cells), 1 primary (cuboidal), 2 proliferating, 3 secondary (layers + theca), 4-5 antral
    ctx.save(); ctx.globalAlpha = alpha;
    const oo = R * (g < 3 ? 0.55 - 0.08 * g : Math.max(0.08, 0.3 / (1 + (g - 3) * 1.4)));
    // theca
    if (g >= 3) { ctx.fillStyle = "rgba(196,120,150,0.55)"; ctx.beginPath(); ctx.arc(x, y, R * 1.12, 0, TAU); ctx.fill(); }
    // granulosa
    ctx.fillStyle = g < 1 ? "#d9a7c4" : "#c792b8"; ctx.beginPath(); ctx.arc(x, y, R, 0, TAU); ctx.fill();
    // granulosa cell texture
    const nCells = Math.min(400, Math.floor(10 + 40 * g * g));
    ctx.fillStyle = "rgba(110,50,110,0.55)";
    for (let i = 0; i < nCells; i++) {
      const a = rnd(k * 1000 + i) * TAU, rr = oo + (R - oo) * Math.sqrt(rnd(k * 1000 + i + 500));
      ctx.beginPath(); ctx.arc(x + Math.cos(a) * rr, y + Math.sin(a) * rr, Math.max(0.6, R * (g < 1 ? 0.06 : 0.04)), 0, TAU); ctx.fill();
    }
    // antrum: crescents (phase 1), then one cavity (phase 2 and after)
    if (g > 4) {
      const ant = Math.min(1, (g - 4)) ;
      ctx.fillStyle = "rgba(250,236,200,0.95)";
      if (g < 5) for (let i = 0; i < 4; i++) { const a = i * 1.7 + k; ctx.beginPath(); ctx.arc(x + Math.cos(a) * R * 0.55, y + Math.sin(a) * R * 0.55, R * 0.16 * ant, 0, TAU); ctx.fill(); }
      else { ctx.beginPath(); ctx.arc(x + R * 0.12, y + R * 0.05, R * Math.min(0.82, 0.5 + 0.1 * (g - 5)), 0, TAU); ctx.fill(); }
    }
    // oocyte with zona and nucleus (cumulus mound once antral)
    const ox = g > 5 ? x - R * 0.55 : x, oy = g > 5 ? y : y;
    ctx.fillStyle = "rgba(245,220,240,1)"; ctx.beginPath(); ctx.arc(ox, oy, oo * 1.18, 0, TAU); ctx.fill();
    ctx.fillStyle = "#f0d6e6"; ctx.beginPath(); ctx.arc(ox, oy, oo, 0, TAU); ctx.fill();
    ctx.fillStyle = "#7b4f86"; ctx.beginPath(); ctx.arc(ox + oo * 0.15, oy - oo * 0.1, oo * 0.32, 0, TAU); ctx.fill();
    if (label) { ctx.globalAlpha = 1; ctx.fillStyle = "#fff"; ctx.font = "600 13px system-ui, sans-serif"; ctx.textAlign = "center"; ctx.fillText(label, x, y - R * 1.25 - 6); }
    ctx.restore();
  }

  function scaleBar(ctx, W, H, pxPerMM) {
    const target = W * 0.18 / pxPerMM, pow = Math.pow(10, Math.floor(Math.log10(target)));
    const v = [1, 2, 5, 10].map(m => m * pow).filter(m => m <= target).pop() || pow;
    const len = v * pxPerMM;
    ctx.save(); ctx.strokeStyle = "#fff"; ctx.fillStyle = "#fff"; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(W - 16 - len, H - 18); ctx.lineTo(W - 16, H - 18); ctx.stroke();
    ctx.font = "12px system-ui, sans-serif"; ctx.textAlign = "right";
    ctx.fillText(v >= 1 ? `${v} mm` : `${+(v * 1000).toFixed(0)} µm`, W - 16, H - 24);
    ctx.restore();
  }

  function ovary(ctx, W, H, P, t) {
    const F = P.follicle, R = F.mm / 2;
    // the view follows the twins' follicles as they grow
    const field = Math.min(40, Math.max(0.12, R * 9 + (F.g > 7 ? 6 * (F.g - 7) : 0)));
    const ppm = Math.min(W, H) / field;
    const cx = W / 2, cy = H / 2;
    // focus in the cortex; zooming out (large dominant follicles) brings the whole ovary into view
    const zoomOut = Math.max(0, Math.min(1, (field - 8) / 30));
    const fx = 0, fy = 7.8 * (1 - zoomOut);
    const X = x => cx + (x - fx) * ppm, Y = y => cy - (y - fy) * ppm;
    // the twins' follicles sit side by side at any zoom
    const sep = Math.max(R * 1.25, field * 0.2) * Math.min(1.3, W / H);
    const TW = [{ x: fx - sep, y: fy + R * 0.1, name: "A" }, { x: fx + sep, y: fy - R * 0.1, name: "B" }];
    // stroma
    const grd = ctx.createRadialGradient(X(0), Y(0), 0, X(0), Y(0), 18 * ppm);
    grd.addColorStop(0, "#c58aa7"); grd.addColorStop(0.75, "#d9a2bd"); grd.addColorStop(1, "#e7bdd0");
    ctx.fillStyle = "#2a1420"; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = grd; ctx.beginPath(); ctx.ellipse(X(0), Y(0), 18 * ppm, 11 * ppm, 0, 0, TAU); ctx.fill();
    // stroma texture (screen-scale)
    ctx.fillStyle = "rgba(120,60,100,0.10)";
    for (let i = 0; i < 900; i++) { const x = rnd(i * 3) * W, y = rnd(i * 3 + 1) * H; ctx.fillRect(x, y, 2 + 5 * rnd(i * 3 + 2), 1); }
    // primordial follicles
    for (const f of background()) { const r = f.r * ppm; if (r < 0.6) continue; const x = X(f.x), y = Y(f.y);
      if (x < -20 || y < -20 || x > W + 20 || y > H + 20) continue; follicle(ctx, x, y, r, 0, Math.round(f.x * 100), null, 0.9); }
    // recruited cohort: each menstrual cycle a cohort of 5 to 7 grows, and all but the dominant ones regress
    if (F.cohortCycle >= 0) {
      const grow = Math.sin(Math.PI * Math.min(1, F.cohortPhase * 1.1));
      const n = 5 + (F.cohortCycle % 3);
      COHORT.slice(0, n).forEach(([x, y], i) => {
        // around the twins' follicles, scaled with the view; they grow through each cycle, then regress
        const k = field / 16, rr = R * (0.45 + 0.4 * grow) * (1 - 0.9 * F.dominant) * (0.8 + 0.4 * rnd(i + F.cohortCycle * 10));
        const wx = fx + x * k * 1.1, wy = fy + (y - 6.2) * k * 1.6;
        if ((wx / 17) ** 2 + (wy / 10) ** 2 > 0.92) return;   // only inside the ovary
        if (rr * ppm > 1) follicle(ctx, X(wx), Y(wy), rr * ppm, 5 + grow, i + 50 + F.cohortCycle, null, 0.85 * (1 - F.dominant));
      });
    }
    // the twins' follicles (A, B)
    TW.forEach((tw, i) => follicle(ctx, X(tw.x), Y(tw.y), Math.max(1.5, R * ppm), F.g, 7 + i, tw.name, 1));
    scaleBar(ctx, W, H, ppm);
    // uterine lining inset (menses and the estrogen surge)
    const iw = Math.min(150, W * 0.28), ih = iw * 0.62, ix = 12, iy = H - ih - 12;
    ctx.fillStyle = "rgba(0,0,0,0.55)"; ctx.fillRect(ix, iy, iw, ih);
    ctx.fillStyle = "#e3c3a8"; ctx.fillRect(ix + 8, iy + ih * 0.62, iw - 16, ih * 0.26);         // myometrium
    const th = (ih * 0.42) * F.lining;
    ctx.fillStyle = F.menses > 0.05 ? `rgba(170,30,40,${0.5 + 0.5 * F.menses})` : "#d98fa0";
    ctx.fillRect(ix + 8, iy + ih * 0.62 - th, iw - 16, th);
    ctx.fillStyle = "#fff"; ctx.font = "11px system-ui, sans-serif"; ctx.textAlign = "left";
    ctx.fillText("uterine lining", ix + 8, iy + 14);
  }

  function cells(ctx, W, H, P, t) {
    const C = P.cell;
    // backdrop: follicular fluid before ovulation, then the tube, then the uterine lining
    const g = ctx.createLinearGradient(0, 0, 0, H);
    if (C.ovulated < 1) { g.addColorStop(0, "#3b2a12"); g.addColorStop(1, "#5c4320"); } else { g.addColorStop(0, "#3a1d22"); g.addColorStop(1, "#56303a"); }
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    const R = Math.min(W, H) * 0.17; // oocyte ~0.12 mm across: the view is about half a millimetre high
    // endometrium appears as the blastocysts attach
    if (C.attach > 0 || C.zona < 1) {
      const ey = H - H * 0.22 * Math.max(C.attach, (1 - C.zona) * 0.4);
      ctx.fillStyle = "#b9707f"; ctx.beginPath(); ctx.moveTo(0, H);
      for (let x = 0; x <= W; x += 8) ctx.lineTo(x, ey + 6 * Math.sin(x * 0.05));
      ctx.lineTo(W, H); ctx.fill();
    }
    [0, 1].forEach(i => {
      const cx = W * (i === 0 ? 0.3 : 0.7), drop = C.attach * (H * 0.62 - R * 1.1) + (1 - C.zona) * H * 0.05;
      const cy = H * 0.42 + drop * 0.6 + (C.attach > 0 ? 0 : 4 * Math.sin(t * 0.6 + i));
      // corona / cumulus cells (dispersing after ovulation and fertilization)
      const cum = (1 - C.ovulated * 0.5) * (C.pronuclei ? 0.3 : 1) * (C.cells > 1 ? 0 : 1);
      ctx.fillStyle = "rgba(230,200,150,0.55)";
      for (let k = 0; k < 90 * cum; k++) { const a = rnd(k + i * 300) * TAU, rr = R * (1.25 + 0.6 * rnd(k + 7 + i * 300)); ctx.beginPath(); ctx.arc(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr, R * 0.07, 0, TAU); ctx.fill(); }
      // zona pellucida
      if (C.zona > 0.02) { ctx.strokeStyle = `rgba(235,225,240,${0.75 * C.zona})`; ctx.lineWidth = R * 0.13 * C.zona;
        ctx.beginPath(); ctx.arc(cx, cy, R * 1.08, 0.4 * (1 - C.zona), TAU - 0.4 * (1 - C.zona)); ctx.stroke(); }
      if (C.cells <= 1) {
        // the oocyte / zygote
        ctx.fillStyle = "#e8d6c8"; ctx.beginPath(); ctx.arc(cx, cy, R, 0, TAU); ctx.fill();
        ctx.fillStyle = "rgba(150,120,110,0.25)"; for (let k = 0; k < 160; k++) { const a = rnd(k * 5 + i) * TAU, rr = R * Math.sqrt(rnd(k * 5 + 2 + i)); ctx.fillRect(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr, 1.5, 1.5); }
        if (C.pronuclei) { // two pronuclei approach and meet
          const sep = R * 0.55 * (1 - C.pnT);
          for (const s of [-1, 1]) { ctx.fillStyle = "rgba(120,90,110,0.75)"; ctx.beginPath(); ctx.arc(cx + s * (sep + R * 0.16), cy, R * 0.2, 0, TAU); ctx.fill();
            ctx.fillStyle = "rgba(60,40,60,0.8)"; ctx.beginPath(); ctx.arc(cx + s * (sep + R * 0.16), cy, R * 0.05, 0, TAU); ctx.fill(); }
          // polar bodies
          ctx.fillStyle = "#d9c3b3"; ctx.beginPath(); ctx.arc(cx + R * 0.78, cy - R * 0.72, R * 0.12, 0, TAU); ctx.fill(); ctx.beginPath(); ctx.arc(cx + R * 0.93, cy - R * 0.52, R * 0.1, 0, TAU); ctx.fill();
        } else { ctx.fillStyle = "rgba(120,90,110,0.6)"; ctx.beginPath(); ctx.arc(cx + R * 0.3, cy - R * 0.2, R * 0.12, 0, TAU); ctx.fill(); }
      } else {
        // cleavage: 2, 4, 8, 16 blastomeres; then the cavity (blastocoel) with the inner cell mass
        const n = C.cells, cav = C.cavity;
        if (cav > 0.02) {
          ctx.fillStyle = "#e3cdbd"; ctx.beginPath(); ctx.arc(cx, cy, R * (1 + 0.15 * cav), 0, TAU); ctx.fill();
          ctx.fillStyle = `rgba(80,50,55,${0.85 * cav})`; ctx.beginPath(); ctx.arc(cx, cy, R * (0.82 + 0.15 * cav), 0, TAU); ctx.fill();
          ctx.fillStyle = "#e3cdbd"; ctx.beginPath(); ctx.arc(cx, cy + R * 0.45 * (i ? -1 : 1), R * 0.42, 0, TAU); ctx.fill();   // inner cell mass
          ctx.strokeStyle = "rgba(140,100,95,0.6)"; ctx.lineWidth = 1;
          for (let k = 0; k < 28; k++) { const a = k / 28 * TAU; ctx.beginPath(); ctx.moveTo(cx + Math.cos(a) * R * 0.85, cy + Math.sin(a) * R * 0.85); ctx.lineTo(cx + Math.cos(a) * R * 1.12, cy + Math.sin(a) * R * 1.12); ctx.stroke(); }
        }
        if (cav < 0.98) {
          ctx.globalAlpha = 1 - cav;
          const rr = R * Math.pow(1 / n, 1 / 3) * 0.95;
          for (let k = 0; k < n; k++) {
            const ga = k * 2.39996, rad = n === 2 ? R * 0.45 : R * 0.62 * Math.sqrt((k + 0.5) / n);
            ctx.fillStyle = "#e6d3c4"; ctx.strokeStyle = "rgba(130,95,90,0.8)"; ctx.lineWidth = 1.2;
            ctx.beginPath(); ctx.arc(cx + Math.cos(ga) * rad, cy + Math.sin(ga) * rad, rr, 0, TAU); ctx.fill(); ctx.stroke();
          }
          ctx.globalAlpha = 1;
        }
      }
      ctx.fillStyle = "#fff"; ctx.font = "600 13px system-ui, sans-serif"; ctx.textAlign = "center";
      ctx.fillText(i === 0 ? "A" : "B", cx, cy - R * 1.45);
    });
    // sperm (from insemination until the pronuclei meet)
    if (C.sperm > 0.02) {
      ctx.strokeStyle = `rgba(240,240,255,${0.8 * C.sperm})`; ctx.lineWidth = 1.2;
      for (let k = 0; k < 40; k++) {
        const a = rnd(k) * TAU + t * 0.2, d0 = 1.6 + 1.4 * rnd(k + 3) - 0.25 * Math.sin(t * 1.5 + k);
        const tx = W * (k % 2 ? 0.7 : 0.3), x = tx + Math.cos(a) * R * d0, y = H * 0.42 + Math.sin(a) * R * d0;
        ctx.beginPath(); ctx.ellipse(x, y, 3, 2, a, 0, TAU); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(x, y);
        for (let s = 1; s <= 8; s++) ctx.lineTo(x + Math.cos(a) * s * 3, y + Math.sin(a) * s * 3 + 2 * Math.sin(t * 12 + s + k));
        ctx.stroke();
      }
    }
    if (C.lh > 0.02) { ctx.fillStyle = `rgba(255,200,80,${0.12 * C.lh})`; ctx.fillRect(0, 0, W, H); }
    scaleBar(ctx, W, H, (R * 2) / 0.12);
  }

  root.D2 = { ovary, cells };
})(this);
