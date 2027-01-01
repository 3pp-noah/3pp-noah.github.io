// The page: one BB value drives everything. Play sweeps −147.60 … 212.40 in the chosen time (10 min by default).
(function () {
  "use strict";
  const S = STATE, E = S.E, $ = id => document.getElementById(id);
  const view = $("view"), c2d = $("c2d"), cgl = $("cgl"), over = $("over");
  const ctx = c2d.getContext("2d"), octx = over.getContext("2d");
  let glr = null, glErr = null;
  try { glr = GLR.GL(cgl); } catch (e) { glErr = String(e.message || e); console.error(e); }

  const st = { bb: S.BBMIN, bbRaw: S.BBMIN, clock: null, live: true, tms: Date.now(), win: null, playing: false, minutes: 10, mode3d: false, res: 1, stim: [[0, 0], [0, 0]], lastEntry: 0 };
  const t0 = performance.now();
  const now = () => (performance.now() - t0) / 1000;

  // ---- entry list
  const ol = $("entries");
  for (const e of E) {
    const li = document.createElement("li");
    li.dataset.n = e.n;
    li.innerHTML = `<span class="n">${e.n}</span><span class="b">${fmtBB(e)}</span><span class="l"></span>`;
    li.querySelector(".l").textContent = e.label + (e.sex ? (e.sex === "male" ? " · boy" : " · girl") : "");
    li.addEventListener("click", () => { setBB(e.bb_lo); pause(); });
    ol.appendChild(li);
  }
  function fmtBB(e) { const f = x => x.toFixed(Math.max(2, (String(x).split(".")[1] || "").length > 2 ? 3 : 2)); return e.range ? `${f(e.bb_lo)} – ${f(e.bb_hi)}` : f(e.bb_lo); }
  function fmtWeek(d) {
    if (d < 0) return `${(-d / 7).toFixed(1)} w before`;
    const w = Math.floor(d / 7), dd = Math.floor(d - w * 7);
    return `${w} w ${dd} d`;
  }

  // ---- controls
  const slider = $("slider");
  slider.addEventListener("input", () => { setBB(+slider.value); if (st.playing) anchor(); });
  $("play").addEventListener("click", () => st.playing ? pause() : play());
  $("prev").addEventListener("click", () => { pause(); const c = S.current(st.bb); const tgt = c.bb_lo < st.bb - 1e-6 ? c : E[Math.max(0, c.n - 2)]; setBB(tgt.bb_lo); });
  $("next").addEventListener("click", () => { pause(); const c = S.current(st.bb); if (c.n < E.length) setBB(E[c.n].bb_lo); });
  $("dur").addEventListener("change", () => {
    const v = $("dur").value; $("durc").hidden = v !== "custom";
    setMinutes(v === "custom" ? Math.max(0.1, +$("durc").value || 10) : +v);
  });
  $("durc").addEventListener("input", () => setMinutes(Math.max(0.1, +$("durc").value || 10)));
  function setMinutes(m) { st.minutes = m; anchor(); }
  // playback is tied to the wall clock, so a sweep takes exactly the chosen time whatever the frame rate
  function anchor() { st.wall0 = performance.now(); st.bb0 = st.bb; }
  $("m-b").addEventListener("click", () => setMode(false));
  $("m-3").addEventListener("click", () => setMode(true));
  $("voice").addEventListener("click", () => { const P = S.params(st.bb); const k = P.voice ? 1 : 0.35; st.stim = [[now(), k], [now(), k]]; });
  $("light").addEventListener("click", () => { st.stim = [[now(), 1], [now(), 1]]; });
  document.addEventListener("keydown", e => {
    if (e.target.tagName === "INPUT" || e.target.tagName === "SELECT") return;
    if (e.key === " ") { e.preventDefault(); st.playing ? pause() : play(); }
    if (e.key === "ArrowRight") $("next").click();
    if (e.key === "ArrowLeft") $("prev").click();
  });
  function setMode(m) { st.mode3d = m; st.res = m ? 0.55 : 1; $("m-b").setAttribute("aria-pressed", !m); $("m-3").setAttribute("aria-pressed", m); }
  function play() { if (st.clock && st.live) setLive(false); if (st.bb >= S.BBMAX - 1e-9) setBB(S.BBMIN); st.playing = true; anchor(); $("play").textContent = "❚❚ Pause"; }
  function pause() { st.playing = false; $("play").textContent = "▶ Play"; }
  function setBB(bb, fromClock) {
    st.bbRaw = bb; st.bb = Math.min(S.BBMAX, Math.max(S.BBMIN, bb)); slider.value = st.bb;
    if (st.clock && !fromClock) {            // time travel through the BB: the instant at which the clock reads it
      if (st.live) setLive(false);
      const ms = BIND.instantOf(st.clock, st.bb); if (ms !== null) st.tms = ms;
    }
  }
  // ---- binding to a hub clock
  const csel = $("clock");
  for (const side of ["left", "right"]) {
    const g = document.createElement("optgroup"); g.label = side === "left" ? "Hub, left list" : "Hub, right list";
    for (const k of BIND.LIST.filter(x => x.side === side)) { const o = document.createElement("option"); o.value = k.key; o.textContent = k.name; g.appendChild(o); }
    csel.appendChild(g);
  }
  csel.addEventListener("change", () => bindClock(csel.value || null));
  $("t-live").addEventListener("click", () => setLive(true));
  $("t-travel").addEventListener("click", () => setLive(false));
  $("t-now").addEventListener("click", () => setLive(true));
  const tsl = $("tslider"), tin = $("tinput");
  tsl.addEventListener("input", () => { pause(); setLive(false); st.tms = tFromSlider(+tsl.value); followClock(); });
  tin.addEventListener("change", () => { const ms = Date.parse(tin.value + (tin.value.length <= 16 ? ":00" : "") + "+01:00"); if (Number.isFinite(ms)) { pause(); setLive(false); st.tms = ms; followClock(); } });
  // ---- go to a precise point: SFO_BB, TNLDY or a Nsukka date
  const HINT = { bb: "82.80 · 613380/23 · −12.96", tnldy: "26668.695652 · 613380/23 · 26668 16/23", date: "2042-11-13 19:49:33.914 · 13 Nov 2042" };
  const gkind = $("gkind"), gval = $("gval");
  const gsay = (t, err) => { $("gmsg").textContent = t; $("gmsg").classList.toggle("err", !!err); };
  gkind.addEventListener("change", () => { gval.placeholder = HINT[gkind.value]; gsay(""); });
  gval.addEventListener("input", () => { if (/^\s*-?\d{1,6}-\d{1,2}-\d{1,2}|^\s*\d{1,2}\s+[A-Za-z]{3}|^\s*[A-Za-z]{3,}\.?\s+\d/.test(gval.value) && gkind.value !== "date") { gkind.value = "date"; gval.placeholder = HINT.date; } });
  $("goto").addEventListener("submit", ev => { ev.preventDefault(); goTo(gkind.value, gval.value); });
  function goTo(kind, text) {
    text = String(text || "").trim(); if (!text) { gsay("Type a value first.", true); return false; }
    try {
      if (kind === "bb" && !st.clock) {          // no clock: the simulation's own SFO_BB
        const v = Number(BIND.fracOf(text)[0]) / Number(BIND.fracOf(text)[1]);
        pause(); setBB(v); gsay(`SFO_BB ${text}${v < S.BBMIN || v > S.BBMAX ? " is outside −147.60 … 212.40; shown at the nearest end" : ""}`); return true;
      }
      if (!st.clock) { gsay("Choose a clock first: a TNLDY or a date becomes an SFO_BB through a clock.", true); return false; }
      const ms = kind === "bb" ? BIND.instantOfText(st.clock, text) : kind === "tnldy" ? BIND.instantOfTnldy(text) : BIND.instantOfDate(text);
      if (ms === null || !Number.isFinite(ms)) { gsay(kind === "date" ? "Not a date I can read: try 2042-11-13 19:49:33 or 13 Nov 2042." : kind === "tnldy" ? "That TNLDY falls in a recalibration gap of the Yg clock (no instant reads it)." : "This clock never reads that value.", true); return false; }
      pause(); setLive(false); st.tms = ms; followClock();
      const k = BIND.LIST.find(x => x.key === st.clock), z = BIND.Yg.zOf(ms).z;
      gsay(`${BIND.nsukka(ms)} Nsukka · TNLDY ${z.toFixed(6)} · ${k.name} = ${st.reading.text}`);
      return true;
    } catch (err) { gsay("Not a number I can read: " + (err.message || err), true); return false; }
  }
  function tRange() { const w = st.win; if (!w || w.start === null || w.end === null) return null; const pad = (w.end - w.start) * 0.05; return [w.start - pad, w.end + pad]; }
  const tFromSlider = f => { const r = tRange(); return r ? r[0] + f * (r[1] - r[0]) : st.tms; };
  function bindClock(key) {
    st.clock = key; pause();
    $("timeseg").hidden = !key; $("binfo").hidden = !key; $("travel").hidden = !key || st.live;
    st.win = key ? BIND.windowOf(key) : null;
    if (key) setLive(st.live); else setBB(st.bb);
    try { localStorage.setItem("gs-clock", key || ""); } catch {}
    st.lastEntry = 0;
  }
  function setLive(v) {
    st.live = v; if (v) pause();
    $("t-live").setAttribute("aria-pressed", v); $("t-travel").setAttribute("aria-pressed", !v);
    $("travel").hidden = !st.clock || v;
    if (st.clock) followClock();
  }
  function followClock() {                     // BB from the clock at the current instant (live) or the chosen one
    if (!st.clock) return;
    if (st.live) st.tms = Date.now();
    const r = BIND.reading(st.clock, st.tms); st.reading = r;
    setBB(r.value, true);
  }
  function clockInfo() {
    if (!st.clock) return;
    const k = BIND.LIST.find(x => x.key === st.clock), w = st.win, r = st.reading || BIND.reading(st.clock, st.tms);
    const out = st.bbRaw < S.BBMIN ? `<div class="out">Before the gestation window: the clock is ${(S.BBMIN - st.bbRaw).toFixed(2)} units short of oogenesis −147.60.</div>`
      : st.bbRaw > S.BBMAX ? `<div class="out">After the gestation window: the clock is ${(st.bbRaw - S.BBMAX).toFixed(2)} units past the toddler stage 212.40.</div>` : "";
    $("binfo").innerHTML = `<div><span class="rd"></span></div><div>${st.live ? "Live" : "Time travel"} · Nsukka <span class="ts"></span></div>${out}`
      + `<div class="win">On this clock: oogenesis −147.60 at ${BIND.nsukka(w.start)} · birth 82.80 at ${BIND.nsukka(w.birth)} · toddler 212.40 at ${BIND.nsukka(w.end)}</div>`;
    $("binfo").querySelector(".rd").textContent = `${k.name} = ${r.text}`;
    $("binfo").querySelector(".ts").textContent = BIND.nsukka(st.tms);
    const rg = tRange(); if (rg && document.activeElement !== tsl) tsl.value = Math.min(1, Math.max(0, (st.tms - rg[0]) / (rg[1] - rg[0])));
    if (document.activeElement !== tin) { const s = BIND.nsukka(st.tms); if (/^\d{4}-/.test(s)) tin.value = s.slice(0, 19).replace(" ", "T"); }
  }

  // ---- sizing
  function size() {
    const r = view.getBoundingClientRect(), dpr = Math.min(2, window.devicePixelRatio || 1);
    const W = Math.round(r.width * dpr), H = Math.round(r.height * dpr);
    for (const c of [c2d, over]) if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
    const gw = Math.max(64, Math.round(W * st.res)), gh = Math.max(48, Math.round(H * st.res));
    if (cgl.width !== gw || cgl.height !== gh) { cgl.width = gw; cgl.height = gh; }
    return { W, H, dpr };
  }

  // ---- framing for regimes c and d
  function frame(P, sc, asp) {
    if (P.regime === "c") {
      const sac = P.sacMM, ext = 2 * (2 * sac * 1.06), extH = 2 * sac * 1.1;
      const view = Math.max(extH * 1.55, ext * 1.2 / asp, 0.8);
      const center = [0, view * 0.04];
      const uterus = Math.max(2.25 * sac, 35);
      // 3D: frame the two bodies themselves
      const lo = [0, 1].map(k => Math.min(sc.twins[0].bbox.lo[k], sc.twins[1].bbox.lo[k])), hi = [0, 1].map(k => Math.max(sc.twins[0].bbox.hi[k], sc.twins[1].bbox.hi[k]));
      const v3 = Math.max((hi[1] - lo[1]) * 1.5, (hi[0] - lo[0]) * 1.35 / asp, 1e-3), tg = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, 0];
      return { view, center, uterus, cam3: [tg[0], tg[1] + v3 * 0.1, v3 * 1.6], target3: tg, view3: v3, cam: [tg[0], tg[1] + v3 * 0.1, v3 * 1.6], target: tg };
    }
    const lo = [Math.min(sc.twins[0].bbox.lo[0], sc.twins[1].bbox.lo[0]), 0, Math.min(sc.twins[0].bbox.lo[2], sc.twins[1].bbox.lo[2])];
    const hi = [Math.max(sc.twins[0].bbox.hi[0], sc.twins[1].bbox.hi[0]), Math.max(sc.twins[0].bbox.hi[1], sc.twins[1].bbox.hi[1]), Math.max(sc.twins[0].bbox.hi[2], sc.twins[1].bbox.hi[2])];
    const ext = Math.max(hi[0] - lo[0], hi[1] * 1.2, (hi[2] - lo[2]) * 0.8, P.sizeMM * 1.6);
    const target = [(lo[0] + hi[0]) / 2, hi[1] * 0.45, (lo[2] + hi[2]) / 2];
    const dist = ext * 1.9;
    return { view: ext, center: [0, 0], uterus: 1, cam: [target[0] + dist * 0.15, target[1] + dist * 0.42, target[2] + dist], target };
  }
  function project(p, fr, asp, P) {
    if (P.regime === "c" && !st.mode3d) return [0.5 + (p[0] - fr.center[0]) / (fr.view * asp), 0.5 - (p[1] - fr.center[1]) / fr.view];
    const ww = norm(sub(fr.target, fr.cam)), uu = norm(cross(ww, [0, 1, 0])), vv = cross(uu, ww), d = sub(p, fr.cam);
    const z = dot(d, ww); if (z <= 0) return null;
    return [0.5 + dot(d, uu) / z * 1.6 / asp, 0.5 - dot(d, vv) / z * 1.6];
  }
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], norm = a => { const l = Math.hypot(...a); return [a[0] / l, a[1] / l, a[2] / l]; };

  // ---- one frame
  let lastFrame = performance.now(), slow = 0;
  function render(t) {
    const { W, H, dpr } = size(), asp = W / H;
    const P = S.params(st.bb);
    const twoD = P.regime === "a" || P.regime === "b";
    c2d.hidden = !twoD; cgl.hidden = twoD;
    $("modeseg").hidden = P.regime !== "c";
    octx.clearRect(0, 0, W, H);
    const labels = [];
    if (P.regime === "a") D2.ovary(ctx, W, H, P, t);
    else if (P.regime === "b") D2.cells(ctx, W, H, P, t);
    else if (glr) {
      const stim = st.stim.map(([ts, k]) => Math.max(0, k * Math.exp(-(t - ts) * 2.5)) * (P.hears || P.light ? 1 : 0));
      const sc = BODY.scene(P, t, stim);
      const fr = frame(P, sc, asp);
      const slice = P.regime === "c" ? (0.5 + 0.5 * Math.sin(t * 0.35)) * P.sizeMM * 0.14 : 0;  // the probe sweeps from the midline to the near limbs
      glr.draw(sc, { mode3d: st.mode3d, time: t, view: P.regime === "c" && st.mode3d ? fr.view3 : fr.view, center: fr.center, uterus: fr.uterus, slice, cam: fr.cam, target: fr.target });
      sc.twins.forEach((tw, i) => {
        const q = project(add(tw.headC, [0, tw.headR * 1.6 + fr.view * 0.02, 0]), fr, asp, P);
        if (q) labels.push({ x: q[0] * W, y: q[1] * H, i });
      });
      if (P.regime === "c" && !st.mode3d) depthTicks(W, H, fr, dpr);
    } else {
      octx.fillStyle = "#fff"; octx.font = `${14 * dpr}px system-ui`; octx.fillText("WebGL2 is not available: " + glErr, 16 * dpr, 40 * dpr);
    }
    // twin labels
    octx.font = `600 ${12 * dpr}px system-ui, sans-serif`; octx.textAlign = "center";
    for (const L of labels) {
      const tw = P.twin[L.i], name = P.regime === "d" ? tw.label : P.sex > 0.5 ? `${"AB"[L.i]} · ${tw.label}` : "AB"[L.i];
      const sx = Math.min(W - 40 * dpr, Math.max(40 * dpr, L.x)), sy = Math.min(H - 10 * dpr, Math.max(34 * dpr, L.y));
      octx.fillStyle = "rgba(0,0,0,.55)"; const w = octx.measureText(name).width + 12 * dpr;
      octx.fillRect(sx - w / 2, sy - 15 * dpr, w, 19 * dpr); octx.fillStyle = "#fff"; octx.fillText(name, sx, sy);
    }
    // readouts
    $("regime").textContent = P.regimeName + (P.regime === "c" ? (st.mode3d ? " · 3D" : " · B-mode") : "");
    $("r-bb").textContent = st.bb.toFixed(2);
    $("r-d").textContent = P.d.toFixed(1);
    $("r-w").textContent = fmtWeek(P.d);
    $("r-s").textContent = P.somites;
    const e = P.entry;
    if (e.n !== st.lastEntry) {
      st.lastEntry = e.n;
      $("e-n").textContent = `entry ${e.n} of ${E.length}`;
      $("e-bb").textContent = `SFO_BB ${fmtBB(e)} · d ${e.range ? e.d_lo.toFixed(1) + "–" + e.d_hi.toFixed(1) : e.d_lo.toFixed(2).replace(/\.?0+$/, "")}`;
      $("e-line").textContent = `ledger line ${e.line}`;
      $("e-label").textContent = e.label;
      $("e-twin").textContent = e.sex ? (e.sex === "male" ? "applies to twin A, the boy" : "applies to twin B, the girl") : "";
      for (const li of ol.children) { const n = +li.dataset.n; li.classList.toggle("cur", n === e.n); li.classList.toggle("done", n < e.n); }
      const li = ol.children[e.n - 1]; const top = li.offsetTop - ol.clientHeight / 2 + li.clientHeight / 2; ol.scrollTop = Math.max(0, top);
    }
    $("voice").disabled = !P.hears || P.regime !== "c"; $("light").disabled = !P.light || P.regime !== "c";
    view.dataset.regime = P.regime;
  }
  const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  function depthTicks(W, H, fr, dpr) {
    const mm = fr.view, step = [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100].find(s => mm / s <= 12) || 100;
    octx.strokeStyle = "rgba(255,255,255,.7)"; octx.fillStyle = "rgba(255,255,255,.8)"; octx.lineWidth = dpr; octx.font = `${10 * dpr}px system-ui`; octx.textAlign = "right";
    const x = W - 8 * dpr;
    for (let k = 0, v = 0; v <= mm; k++, v += step) {
      const y = H * (v / mm); octx.beginPath(); octx.moveTo(x, y); octx.lineTo(x - (k % 5 ? 4 : 8) * dpr, y); octx.stroke();
      if (k % 5 === 0 && k) octx.fillText(`${+(v).toFixed(1)} mm`, x - 10 * dpr, y + 3 * dpr);
    }
  }

  function loop() {
    const nowp = performance.now(), dt = Math.min(0.25, (nowp - lastFrame) / 1000); lastFrame = nowp;
    if (st.playing) {
      setBB(st.bb0 + (nowp - st.wall0) / 1000 / (st.minutes * 60) * (S.BBMAX - S.BBMIN));
      if (st.bb >= S.BBMAX - 1e-9) pause();
    }
    if (st.clock && st.live) followClock();
    const f0 = performance.now();
    render(now());
    clockInfo();
    // adapt the WebGL resolution to keep the animation smooth
    const ft = performance.now() - f0;
    if (!cgl.hidden) { if (ft > 40) { slow++; if (slow > 3) { st.res = Math.max(0.3, st.res * 0.85); slow = 0; } } else if (ft < 12 && st.res < (st.mode3d ? 0.75 : 1)) st.res = Math.min(1, st.res * 1.05); }
    if (!window.__SIM_MANUAL) requestAnimationFrame(loop);
  }
  setMode(false);
  { let k = new URLSearchParams(location.search).get("clock"); if (k === null) { try { k = localStorage.getItem("gs-clock"); } catch {} }
    if (k && BIND.LIST.some(x => x.key === k)) { csel.value = k; bindClock(k); }
    const U = new URLSearchParams(location.search);
    for (const kind of ["bb", "tnldy", "date"]) if (U.get(kind)) { gkind.value = kind; gval.value = U.get(kind); goTo(kind, U.get(kind)); break; } }
  requestAnimationFrame(loop);

  // test hooks
  window.SIM = {
    setBB: bb => { pause(); setBB(bb); }, play, pause, setMode, setMinutes,
    state: () => { const P = S.params(st.bb); return { bb: st.bb, regime: P.regime, entry: P.entry.n, somites: P.somites, sex: P.sex, playing: st.playing, minutes: st.minutes,
      twins: P.twin.map(t => ({ label: t.label, entries: t.entries })) }; },
    renderNow: () => { if (st.clock && st.live) followClock(); render(now()); clockInfo(); }, glError: () => glErr,
    startLoop: () => { window.__SIM_MANUAL = false; lastFrame = performance.now(); requestAnimationFrame(loop); },
    bind: k => { if (k && !BIND.LIST.some(x => x.key === k)) k = null; csel.value = k || ""; bindClock(k); }, setLive, travelTo: ms => { pause(); setLive(false); st.tms = ms; followClock(); }, goTo,
    clock: () => ({ key: st.clock, live: st.live, tms: st.tms, bbRaw: st.bbRaw, reading: st.reading && st.reading.text }),
  };
})();
