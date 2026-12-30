// DIARY: every entry of every diary on one calendar. Search a word (all words must occur; "quoted phrases" allowed) or a
// date (2015-11-23, 23 Nov 2015, November 23, 2015, Nov 2015, 2015-11, 2015); the first match opens at once, the rest are
// listed. Each entry shows its facsimile from Google Drive (your own Google sign-in decides access) and its text.
// Links: #q=<search>, #e=<entry id>, #day=YYYY-MM-DD.
(function () {
  "use strict";
  const $ = id => document.getElementById(id);
  let READY = false, dayZ = null, DATA = null, BOOK = {}, ORDER = [], BYID = {}, NORM = [], byDay = {}, years = [], curList = [], curEntry = null, terms = [];
  const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const MONL = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const norm = s => s.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const esc = s => s.replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const pad = n => String(n).padStart(2, "0");
  const fmtDate = e => e.y === null ? "Undated" : e.d ? `${e.d} ${MON[e.m - 1]} ${e.y}` : e.m ? `${MONL[e.m - 1]} ${e.y}` : e.y < 0 ? `${-e.y} BC` : `${e.y}`;

  // ---------------------------------------------------------------- unlock
  (async () => {
    if (await LOCK.init("data/")) start(); else { $("gate").hidden = false; $("pass").focus(); }
  })();
  $("gate").addEventListener("submit", async ev => {
    ev.preventDefault(); $("gate-msg").textContent = "Opening…";
    if (await LOCK.unlock($("pass").value, $("remember").checked)) { $("pass").value = ""; start(); }
    else $("gate-msg").textContent = "That passphrase does not open this archive.";
  });
  $("lockbtn").addEventListener("click", () => { LOCK.forget(); location.reload(); });

  async function start() {
    $("gate").hidden = true; $("gate-msg").textContent = "";
    $("status").textContent = "Decrypting…"; $("app").hidden = false; $("lockbtn").hidden = false; $("newbtn").hidden = false;
    DATA = await LOCK.json("data/diary.bin");
    await loadLive();
    for (const b of DATA.books) BOOK[b.key] = b;
    ORDER = DATA.entries.map((e, i) => (e.i = i, e)).sort((a, b) => key(a) - key(b) || a.i - b.i);
    ORDER.forEach((e, k) => { e.k = k; BYID[e.id] = e; });
    NORM = ORDER.map(e => norm([e.tx, e.nt, e.dt, e.sc, BOOK[e.b].title, e.leaf].join(" \u0001 ")));
    for (const e of ORDER) for (const d of daysOf(e)) (byDay[d] ||= []).push(e);
    years = [...new Set([...ORDER.filter(e => e.y !== null && e.y > 1800).map(e => e.y), ...Object.keys(byDay).map(d => +d.slice(0, 4))])].sort((a, b) => a - b);
    $("status").textContent = `${ORDER.length.toLocaleString()} entries in ${DATA.books.length} diaries, ${years[0]}–${years[years.length - 1]} · built ${DATA.built.slice(0, 10)}`;
    drawYears(); await stampInit(); route(); window.addEventListener("hashchange", route); READY = true;
  }
  const tnDay = iso => { const t = Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) - 3600000; return [NsukkaYg.zOf(t).z, NsukkaYg.zOf(t + 86400000).z]; };
  const tnText = iso => { const [a, b] = tnDay(iso); return `TNLDY ${a.toFixed(4)} – ${b.toFixed(4)}`; };
  const daysOf = e => [...new Set([e.iso, ...(e.ds || [])].filter(Boolean))];
  const key = e => e.y === null ? 1e9 : e.y * 10000 + (e.m || 0) * 100 + (e.d || 0);

  // ---------------------------------------------------------------- dates in queries
  function parseQueryDate(q) {
    const s = q.trim(); let m;
    if ((m = /^tnldy\s*[=:]?\s*(-?\d+(?:\.\d+)?)$/i.exec(s))) {   // an instant on the TNLDY clock → its Nsukka day
      const v = +m[1], t = NsukkaYg.instantsOfFrac(...NsukkaYg.frac(m[1]))[0]; if (t === undefined) return null;
      const n = NsukkaYg.nsukka(t); return { y: +n.slice(0, 4), m: +n.slice(5, 7), d: +n.slice(8, 10), tnldy: v };
    }
    if ((m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s))) return { y: +m[1], m: +m[2], d: +m[3] };
    if ((m = /^(\d{4})-(\d{2})$/.exec(s))) return { y: +m[1], m: +m[2], d: null };
    if ((m = /^(\d{4})$/.exec(s)) && +m[1] > 1800 && +m[1] < 2100) return { y: +m[1], m: null, d: null };
    const MN = "(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\.?";
    const mo = t => ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"].indexOf(t.slice(0, 3).toLowerCase()) + 1;
    if ((m = new RegExp(`^(\\d{1,2})(?:st|nd|rd|th)?\\s+${MN},?\\s+(\\d{4})$`, "i").exec(s))) return { y: +m[3], m: mo(m[2]), d: +m[1] };
    if ((m = new RegExp(`^${MN}\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s+(\\d{4})$`, "i").exec(s))) return { y: +m[3], m: mo(m[1]), d: +m[2] };
    if ((m = new RegExp(`^${MN},?\\s+(\\d{4})$`, "i").exec(s))) return { y: +m[2], m: mo(m[1]), d: null };
    if ((m = /^(\d{1,2})[./](\d{1,2})[./](\d{4})$/.exec(s))) return { y: +m[3], m: +m[2], d: +m[1] };
    return null;
  }

  // ---------------------------------------------------------------- search
  let DQ = null;
  const dqMatch = (iso) => DQ && +iso.slice(0, 4) === DQ.y && (!DQ.m || +iso.slice(5, 7) === DQ.m) && (!DQ.d || +iso.slice(8, 10) === DQ.d);
  const against = e => e.dl ? Object.entries(e.dl).filter(([iso]) => dqMatch(iso)) : [];   // [iso, {as, lines}] for the date asked
  function search(q) {
    const dq = parseQueryDate(q); DQ = dq;
    if (dq) {
      terms = [];
      const want = (y, m, d) => y === dq.y && (!dq.m || m === dq.m) && (!dq.d || d === dq.d);
      const hits = ORDER.filter(e => daysOf(e).some(s => want(+s.slice(0, 4), +s.slice(5, 7), +s.slice(8, 10))) || (!e.iso && e.y !== null && want(e.y, e.m, e.d)));
      const lab = dq.d ? `${dq.d} ${MON[dq.m - 1]} ${dq.y}` : dq.m ? `${MONL[dq.m - 1]} ${dq.y}` : `${dq.y}`;
      return { hits, label: dq.tnldy !== undefined ? `TNLDY ${dq.tnldy} (${lab}, Nsukka)` : dq.d ? `${lab} · ${tnText(`${dq.y}-${pad(dq.m)}-${pad(dq.d)}`)}` : lab, date: dq };
    }
    const qq = q.replace(/[“”„‟″]/g, '"').replace(/[‘’‚‛′]/g, "'");          // curly quotes count as quotes
    const toks = []; qq.replace(/"([^"]+)"|'([^']+)'|(\S+)/g, (_, a, b, c) => toks.push(norm(a || b || c)));
    terms = toks.filter(Boolean);
    if (!terms.length) return { hits: [], label: "" };
    const all = ORDER.filter((e, k) => terms.every(t => NORM[k].includes(t)));
    // several words: entries holding them as the exact phrase come first (spacing and line breaks ignored)
    const phrase = norm(qq.replace(/["']/g, " ")).replace(/\s+/g, " ").trim(), squash = s => s.replace(/\s+/g, " ");
    if (phrase.includes(" ")) {
      const exact = all.filter(e => squash(NORM[e.k]).includes(phrase)), rest = all.filter(e => !exact.includes(e));
      const shown = q.replace(/^\s*["“”'‘’]+|["“”'‘’]+\s*$/g, "");
      return { hits: [...exact, ...rest], label: `“${shown}”${exact.length && rest.length ? ` — ${exact.length} with the exact phrase, listed first` : ""}` };
    }
    return { hits: all, label: `“${q.replace(/^\s*["“”'‘’]+|["“”'‘’]+\s*$/g, "")}”` };
  }
  function runSearch(q, openFirst = true) {
    STAMPED = null; DQ = null;
    const r = search(q);
    curList = r.hits; drawResults(r);
    if (r.date) showYear(r.date.y, r.date.m ? null : null);
    if (r.hits.length && openFirst) showEntry(r.hits[0], true);
    else if (!r.hits.length) $("entry").innerHTML = `<p class="empty">No entry matches ${esc(r.label || "the search")}.</p>`;
  }
  $("searchform").addEventListener("submit", ev => { ev.preventDefault(); const q = $("q").value.trim(); if (q) location.hash = "q=" + encodeURIComponent(q); });

  // ---------------------------------------------------------------- routing
  function route() {
    const h = new URLSearchParams(location.hash.slice(1));
    if (h.get("e") && BYID[h.get("e")]) { const e = BYID[h.get("e")]; if (!curList.includes(e)) { curList = byDay[e.iso] || [e]; drawResults({ hits: curList, label: fmtDate(e) }); } showEntry(e); return; }
    if (h.get("stamp")) { try { const S = JSON.parse(h.get("stamp")); setStampState(S); runStamp(S); } catch (err) { $("s-note").textContent = String(err.message || err); } return; }
    if (h.get("day")) { $("q").value = h.get("day"); runSearch(h.get("day")); return; }
    if (h.get("q")) { $("q").value = h.get("q"); runSearch(h.get("q")); return; }
    showYear(years[years.length - 1]);
    $("results").innerHTML = `<p class="empty">Search a word or a date, or choose a day on the calendar.</p>`;
  }

  // ---------------------------------------------------------------- calendar
  let shownYear = null;
  function drawYears() {
    const counts = {}; for (const e of ORDER) if (e.y > 1800) counts[e.y] = (counts[e.y] || 0) + 1;
    $("years").innerHTML = years.map(y => `<button type="button" data-y="${y}" title="${counts[y]} entries">${y}</button>`).join("");
    $("years").onclick = ev => { const b = ev.target.closest("button[data-y]"); if (b) showYear(+b.dataset.y); };
  }
  function showYear(y) {
    if (!y) return; shownYear = y;
    for (const b of $("years").children) b.setAttribute("aria-pressed", +b.dataset.y === y);
    let h = "";
    for (let m = 1; m <= 12; m++) {
      const first = new Date(Date.UTC(y, m - 1, 1)).getUTCDay(), days = new Date(Date.UTC(y, m, 0)).getUTCDate();
      let cells = "<tr>" + "<td></td>".repeat((first + 6) % 7);
      for (let d = 1; d <= days; d++) {
        const iso = `${y}-${pad(m)}-${pad(d)}`, es = byDay[iso];
        const sel = curEntry && curEntry.iso === iso ? " sel" : "";
        cells += es ? `<td><button type="button" data-day="${iso}" class="${es.every(e => e.ap) ? "ap" : ""}${sel}" title="${es.length} entr${es.length > 1 ? "ies" : "y"}">${d}</button></td>` : `<td>${d}</td>`;
        if ((first + 6 + d) % 7 === 0) cells += "</tr><tr>";
      }
      h += `<div class="month"><h3>${MONL[m - 1]}</h3><table><tbody>${cells}</tr></tbody></table></div>`;
    }
    $("months").innerHTML = h;
    $("months").onclick = ev => { const b = ev.target.closest("button[data-day]"); if (b) location.hash = "day=" + b.dataset.day; };
  }

  // ---------------------------------------------------------------- results and entries
  function snippet(e) {
    const ag = against(e);
    if (ag.length) { terms = ag.flatMap(([, v]) => v.as.map(norm)); const h = ag.flatMap(([, v]) => v.lines).slice(0, 3).map(l => hl(l)).join("<br>"); terms = []; return h; }
    const t = e.tx.replace(/\s+/g, " ");
    if (!terms.length) return esc(t.slice(0, 140)) + (t.length > 140 ? "…" : "");
    const n = norm(t), i = Math.max(0, n.indexOf(terms[0]) - 50);
    return (i ? "…" : "") + hl(t.slice(i, i + 160)) + "…";
  }
  function hl(s) {
    let h = esc(s); if (!terms.length) return h;
    const n = norm(s), marks = [];
    for (const t of terms) { let j = 0; while ((j = n.indexOf(t, j)) >= 0) { marks.push([j, j + t.length]); j += t.length; } }
    if (!marks.length) return h;
    marks.sort((a, b) => a[0] - b[0]); let o = "", p = 0;
    for (const [a, b] of marks) { if (a < p) continue; o += esc(s.slice(p, a)) + "<mark>" + esc(s.slice(a, b)) + "</mark>"; p = b; }
    return o + esc(s.slice(p));
  }
  function drawResults(r) {
    const n = r.hits.length;
    $("results").innerHTML = `<p class="status">${n.toLocaleString()} entr${n === 1 ? "y" : "ies"}${r.label ? " for " + esc(r.label) : ""}</p><ol>` +
      r.hits.slice(0, 600).map(e => `<li><button type="button" data-id="${esc(e.id)}"><div class="r-date">${esc(fmtDate(e))}${e.ap ? ' <span class="ap-flag">filed by nearest date</span>' : ""}</div><div class="r-book">${esc(BOOK[e.b].title)} · leaf ${esc(e.leaf)}</div>${STAMPED && STAMPED.has(e) ? `<div class="r-pair">${STAMPED.get(e).map(t => esc(t.label)).join(" · ")}</div>` : ""}<div class="r-snip">${snippet(e)}</div></button></li>`).join("") + "</ol>" +
      (n > 600 ? `<p class="empty">Showing the first 600; narrow the search to see the rest.</p>` : "");
    $("results").onclick = ev => { const b = ev.target.closest("button[data-id]"); if (b) location.hash = "e=" + encodeURIComponent(b.dataset.id); };
  }
  function showEntry(e, fromSearch) {
    curEntry = e;
    if (e.y && e.y !== shownYear) showYear(e.y); else if (e.y) showYear(e.y);
    for (const b of $("results").querySelectorAll("button[data-id]")) b.classList.toggle("cur", b.dataset.id === e.id);
    const B = BOOK[e.b], prev = ORDER[e.k - 1], next = ORDER[e.k + 1];
    const ag = against(e);
    if (ag.length) terms = ag.flatMap(([, v]) => v.as.map(norm));   // mark the date(s) in the page text
    const agBox = ag.length ? `<div class="against">${ag.map(([iso, v]) => `<div><b>${esc(fmtDate({ y: +iso.slice(0, 4), m: +iso.slice(5, 7), d: +iso.slice(8, 10) }))}</b> <span class="e-meta">${tnText(iso)}</span>${(v.fixed || []).map(f => `<div class="ag-fix">written “${esc(f.written)}” beside TNLDY ${f.tnldy}: that TNLDY falls on ${esc(fmtDate({ y: +iso.slice(0, 4), m: +iso.slice(5, 7), d: +iso.slice(8, 10) }))} on the canonical clock</div>`).join("")}${v.lines.map(l => `<div class="ag-line">${hl(l)}</div>`).join("")}</div>`).join("")}</div>` : "";
    const fx = e.fx.length ? e.fx.map(f => f.id
        ? `<div class="fx-item"><iframe loading="lazy" src="https://drive.google.com/file/d/${f.id}/preview" title="Facsimile ${esc(f.p)}" allow="autoplay"></iframe><div class="fx-bar"><span>${esc(f.p)}</span><a href="https://drive.google.com/file/d/${f.id}/view" target="_blank" rel="noopener">Open the facsimile in Google Drive ↗</a></div></div>`
        : `<div class="fx-item"><div class="fx-bar"><span>Facsimile ${esc(f.p)} — not on Google Drive yet</span></div></div>`).join("")
      : `<p class="empty">No facsimile image for this entry${B.pdfs.some(p => p.id) ? " — see the edition PDF" : ""}.</p>`;
    const ill = (B.eds || []).find(x => x.label === "illustrated edition" && x.id) || (B.eds || []).find(x => x.label === "reconstruction" && x.id);
    const edLinks = (B.eds || []).filter(x => x.id).map(x => `<a href="https://drive.google.com/file/d/${x.id}/view" target="_blank" rel="noopener">${esc(x.label)} ↗</a>`).join(" · ");
    const pdfs = edLinks;
    const fxEd = ill ? `<div class="fx-item"><div class="fx-bar"><span>Facsimile: page <b>${e.pg || "—"}</b> of the ${ill && ill.label === "reconstruction" ? "reconstruction (the scan's writing in place)" : "illustrated edition (scan beside transcription)"}</span><a href="https://drive.google.com/file/d/${ill.id}/view" target="_blank" rel="noopener">Open it on Google Drive ↗</a></div></div>` : "";
    $("entry").innerHTML = `<div class="e-head"><span class="e-date">${esc(fmtDate(e))}</span>${e.iso ? `<span class="e-meta">${tnText(e.iso)}</span>` : ""}${e.ap ? '<span class="ap-flag">filed by nearest date</span>' : ""}
      <span class="e-meta">${esc(B.title)} · leaf ${esc(e.leaf)}${e.sc ? " · " + esc(e.sc) : ""}</span>
      <span class="e-nav"><button type="button" id="prev" ${prev ? "" : "disabled"}>◀ Earlier</button><button type="button" id="next" ${next ? "" : "disabled"}>Later ▶</button></span></div>
      ${e.dt ? `<div class="e-meta">As written: ${hl(e.dt)}</div>` : ""}${agBox}${e.nt ? `<div class="e-note">${hl(e.nt)}</div>` : ""}
      <div class="fx">${e.att ? `<div class="att">${e.att.map(a => `<div class="fx-item"><div class="fx-bar"><span>${esc(a.kind)} · opening…</span></div></div>`).join("")}</div>` : (e.fx.some(f => f.id) ? fx : fxEd || fx)}</div>
      <div class="e-text">${hl(e.tx || "")}</div>
      <p class="e-meta">${pdfs ? "On Google Drive: " + pdfs : "This diary's editions are not on Google Drive yet."}${B.edfolder ? ` · <a href="https://drive.google.com/drive/folders/${B.edfolder}" target="_blank" rel="noopener">all editions ↗</a>` : ""}</p>`;
    if (e.att && e.att.length) showAttachments(e);
    $("prev").onclick = () => prev && (location.hash = "e=" + encodeURIComponent(prev.id));
    $("next").onclick = () => next && (location.hash = "e=" + encodeURIComponent(next.id));
    if (!fromSearch && window.innerWidth < 1100) $("entry").scrollIntoView({ block: "start" });
  }
  // ---------------------------------------------------------------- STAMP by SFO (as REVOTT STAMPS, at day precision)
  // A REVOTT pair (Y, X) reads Z = Ztp + Uy·Y + Ux·X (REVOTT's own Ztp 14160.0, Uy = Ux = 100 days); a clock reads
  // Z = Ztp + unit·reading. An entry is stamped when its Nsukka day [00:00, 24:00), as TNLDY on the Yg clock, meets the
  // variac's window [Z − w, Z + w).
  let KEYS = [];
  const Yg = window.NsukkaYg, HC = window.HubClocks;
  const numOf = v => { const s = String(v).trim(), p = s.split("/"); const n = p.length > 1 ? parseFloat(p[0]) / parseFloat(p[1]) : parseFloat(s); if (!isFinite(n)) throw new Error("not a number: " + s); return n; };
  const frac = f => Number(f[0]) / Number(f[1]);
  function dayZs() { // TNLDY of the start and end of each dated entry's Nsukka day
    if (dayZ) return dayZ; dayZ = new Map();
    for (const iso of Object.keys(byDay)) { if (dayZ.has(iso)) continue; const t = Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) - 3600000; dayZ.set(iso, [Yg.zOf(t).z, Yg.zOf(t + 86400000).z]); }
    return dayZ;
  }
  const LAY = { seals: "S", trumpets: "T", vials: "V", horns: "H" };
  function stampTargets(S) {
    const vals = (mode, v, f, t, s) => { if (mode === "value") return [numOf(v)]; if (mode === "keys") return KEYS.map(k => k[0]);
      const lo = numOf(f), hi = numOf(t), st = numOf(s); if (!(st > 0)) throw new Error("the step must be positive"); const n = Math.floor((hi - lo) / st + 1e-9), o = []; for (let k = 0; k <= n && k < 100000; k++) o.push(+(lo + k * st).toFixed(10)); return o; };
    if (S.src === "clock") {
      const c = HC.CLOCKS[S.c]; if (!c) throw new Error("choose a clock");
      const z0 = frac(c.ztp), u = frac(c.unit);
      return vals(S.cm, S.cv, S.cf, S.ct, S.cs).map(v => ({ z: z0 + u * v, label: `${c.name} = ${v}` }));
    }
    const ztp = numOf(S.ztp), uy = numOf(S.uy), ux = numOf(S.ux);
    const ys = vals(S.ym, S.yv, S.yf, S.yt, S.ys);
    let xs;
    if (S.xm === "key") xs = [numOf(S.xk)];
    else if (S.xm === "range") { const lo = numOf(S.xf), hi = numOf(S.xt); xs = KEYS.map(k => k[0]).filter(x => x >= lo && x <= hi); }
    else if (S.xm === "layer") { const want = LAY[S.xl]; xs = KEYS.filter(([, , ls]) => ls.some(a => { const hid = a.endsWith("hidden"), core = hid ? a.slice(0, -6) : a; return core.at(-1) === want && /^\d+$/.test(core.slice(0, -1)) && (S.xh === "both" || (S.xh === "yes") === hid); })).map(k => k[0]); }
    else xs = KEYS.map(k => k[0]);
    if (ys.length * xs.length > 400000) throw new Error(`${(ys.length * xs.length).toLocaleString()} pairs: narrow Y or X`);
    const out = []; for (const y of ys) for (const x of xs) out.push({ z: ztp + uy * y + ux * x, label: `(Y ${y}, X ${x})` });
    return out;
  }
  function runStamp(S) {
    const w = numOf(S.w), T = stampTargets(S).sort((a, b) => a.z - b.z), D = dayZs();
    const days = [...D.entries()].sort((a, b) => a[1][0] - b[1][0]), hits = new Map();
    let j = 0;
    for (const t of T) { // both lists sorted: a moving window
      while (j < days.length && days[j][1][1] <= t.z - w) j++;   // day [s, e) meets window [Z − w, Z + w)
      for (let k = j; k < days.length && days[k][1][0] < t.z + w; k++) for (const e of byDay[days[k][0]]) { if (!hits.has(e)) hits.set(e, []); if (hits.get(e).length < 5) hits.get(e).push(t); }
    }
    const list = [...hits.keys()].sort((a, b) => a.k - b.k);
    terms = []; curList = list; STAMPED = hits;
    const first = T[0];
    drawResults({ hits: list, label: `${T.length.toLocaleString()} instant${T.length === 1 ? "" : "s"} (${first ? first.label + (T.length > 1 ? " …" : "") : ""}) ± ${w} d` });
    $("s-note").textContent = T.length === 1 ? `Z = ${first.z.toFixed(6)} TNLDY = ${when(first.z)} Nsukka` : `${T.length.toLocaleString()} instants, from ${when(T[0].z)} to ${when(T[T.length - 1].z)} Nsukka`;
    if (list.length) showEntry(list[0], true); else $("entry").innerHTML = `<p class="empty">No diary entry falls within the window.</p>`;
  }
  let STAMPED = null;
  function when(z) { try { const [n, d] = Yg.frac(z.toFixed(6)); const t = Yg.instantsOfFrac(n, d); return t.length ? Yg.nsukka(t[0]).slice(0, 19) : "—"; } catch { return "—"; } }
  function stampState() {
    const g = id => $(id).value;
    return { src: g("s-src"), ztp: g("s-ztp"), uy: g("s-uy"), ux: g("s-ux"), ym: g("s-ym"), yv: g("s-yv"), yf: g("s-yf"), yt: g("s-yt"), ys: g("s-ys"),
      xm: g("s-xm"), xk: g("s-xk"), xf: g("s-xf"), xt: g("s-xt"), xl: g("s-xl"), xh: g("s-xh"), c: g("s-c"), cm: g("s-cm"), cv: g("s-cv"), cf: g("s-cf"), ct: g("s-ct"), cs: g("s-cs"), w: g("s-w") };
  }
  function setStampState(S) { for (const [k, v] of Object.entries(S)) { const el = $("s-" + k); if (el) el.value = v; } stampVis(); $("stamp").open = true; }
  function stampVis() {
    const src = $("s-src").value, ym = $("s-ym").value, xm = $("s-xm").value, cm = $("s-cm").value;
    $("s-pair").hidden = src !== "pair"; $("s-clock").hidden = src !== "clock";
    $("s-yv").hidden = ym !== "value"; for (const i of ["s-yf", "s-yt", "s-ys"]) $(i).hidden = ym !== "range";
    $("s-xk").hidden = xm !== "key"; $("s-xf").hidden = $("s-xt").hidden = xm !== "range"; $("s-xl").hidden = $("s-xh").hidden = xm !== "layer";
    $("s-cv").hidden = cm !== "value"; for (const i of ["s-cf", "s-ct", "s-cs"]) $(i).hidden = cm !== "range";
  }
  async function stampInit() {
    try { KEYS = await (await fetch("keys.json")).json(); } catch { KEYS = []; }
    $("s-keys").innerHTML = KEYS.map(k => `<option value="${k[0]}">${esc(k[1].slice(0, 90))}</option>`).join("");
    const isCd = c => /(^|_)CDOWN(_|\.)/.test(c.name), list = [];
    if (HC) for (const side of ["left", "right"]) for (const e of HC.SIDES[side]) for (const c of [].concat(e)) if (!isCd(c)) list.push([Object.keys(HC.CLOCKS).find(k => HC.CLOCKS[k] === c), c.name]);
    $("s-c").innerHTML = list.map(([k, n]) => `<option value="${k}">${esc(n)}</option>`).join("");
    for (const id of ["s-src", "s-ym", "s-xm", "s-cm"]) $(id).addEventListener("change", stampVis);
    stampVis();
    $("s-go").addEventListener("click", () => { location.hash = "stamp=" + encodeURIComponent(JSON.stringify(stampState())); });
  }
  // ---------------------------------------------------------------- live entries, written now
  // Kept in data/live.bin (the same lock); attachments (photos and scans, sketches, voice, files) each in their own
  // data/live/<name>.bin. All are encrypted in this browser and committed through the GitHub API with the author's token.
  // Each entry carries its Nsukka time and TNLDY on the Yg clock. ~/diary-archive/update.sh copies everything to
  // ~/Documents/live_diary/ and Drive.
  const REPO = "3pp-noah/3pp-noah.github.io";
  // tests on this computer may point the API at a local stand-in; the published page always uses GitHub
  const API = p => ((/^(127\.0\.0\.1|localhost)$/.test(location.hostname) && window.DIARY_GH_API) || `https://api.github.com/repos/${REPO}/contents`) + "/" + p;
  let LIVE = [];
  const ATT = new Map();          // attachment path → object URL (decrypted), so the writer sees them before Pages updates
  function liveBook() { if (!BOOK.live) { const b = { key: "live", title: "Live entries", family: "live", count: 0, drive: null, pdfs: [] }; BOOK.live = b; DATA.books.push(b); } }
  function liveToEntry(x) {
    const d = new Date(x.ms + 3600000);   // Nsukka wall time (WAT, UTC+1)
    const kinds = (x.att || []).map(a => a.kind);
    return { id: "live#" + x.id, b: "live", leaf: x.id, dt: `${x.nsukka} Nsukka · TNLDY ${x.tnldy}`, y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate(),
      iso: x.nsukka.slice(0, 10), ap: 0, sc: kinds.length ? kinds.join(", ") : "", nt: "written live", tx: x.text || "", fx: [], ms: x.ms, att: x.att || [] };
  }
  async function loadLive() {
    try { const r = await fetch("data/live.bin", { cache: "no-cache" }); if (r.ok) LIVE = JSON.parse(new TextDecoder().decode(await LOCK.open(await r.arrayBuffer()))).entries || []; } catch { LIVE = []; }
    if (LIVE.length) { liveBook(); for (const x of LIVE) DATA.entries.push(liveToEntry(x)); }
  }
  function addToIndex(e) { // put one new entry into the sorted structures
    e.i = DATA.entries.length; DATA.entries.push(e);
    ORDER.push(e); ORDER.sort((a, b) => key(a) - key(b) || (a.ms || 0) - (b.ms || 0) || a.i - b.i);
    ORDER.forEach((x, k) => { x.k = k; }); BYID[e.id] = e;
    NORM = ORDER.map(x => norm([x.tx, x.nt, x.dt, x.sc, BOOK[x.b].title, x.leaf].join(" \u0001 ")));
    for (const d of daysOf(e)) (byDay[d] ||= []).push(e); if (!years.includes(e.y)) { years.push(e.y); years.sort((a, b) => a - b); drawYears(); }
    dayZ = null;
  }
  const b64 = u => { let s = ""; const a = new Uint8Array(u); for (let i = 0; i < a.length; i += 0x8000) s += String.fromCharCode(...a.subarray(i, i + 0x8000)); return btoa(s); };
  const unb64 = s => Uint8Array.from(atob(s.replace(/\n/g, "")), c => c.charCodeAt(0));
  async function token() { try { const s = localStorage.getItem("diary-token"); if (s) return new TextDecoder().decode(await LOCK.open(unb64(s).buffer)); } catch {} return null; }
  async function saveToken(t) { try { localStorage.setItem("diary-token", b64(await LOCK.seal(new TextEncoder().encode(t)))); } catch {} }
  async function gh(method, path, tok, body) {
    const r = await fetch(API(path) + (method === "GET" ? "?ref=main&t=" + Date.now() : ""), { method, headers: { Authorization: "Bearer " + tok, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28" }, body: body && JSON.stringify(body) });
    if (method === "GET" && r.status === 404) return null;
    if (!r.ok) throw new Error(`GitHub ${r.status}: ${(await r.text()).slice(0, 160)}`);
    return r.json();
  }
  async function commitLive(x, tok) {
    for (let attempt = 0; attempt < 3; attempt++) {
      const cur = await gh("GET", "diary/data/live.bin", tok);
      let list = [];
      if (cur) { const raw = cur.content ? unb64(cur.content) : new Uint8Array(await (await fetch(cur.download_url + "?t=" + Date.now())).arrayBuffer()); list = JSON.parse(new TextDecoder().decode(await LOCK.open(raw.buffer))).entries || []; }
      if (!list.some(y => y.id === x.id)) list.push(x);
      const body = { message: `DIARY: a live entry (${x.nsukka.slice(0, 16)} Nsukka)`, content: b64(await LOCK.seal(new TextEncoder().encode(JSON.stringify({ entries: list })))), branch: "main" };
      if (cur) body.sha = cur.sha;
      try { await gh("PUT", "diary/data/live.bin", tok, body); return list.length; } catch (err) { if (!/409|422/.test(err.message) || attempt === 2) throw err; }
    }
  }
  // ---- attachments in the dialog
  let PEND = [];   // { kind, name, type, bytes (Uint8Array), url }
  function drawPend() {
    $("att-list").innerHTML = PEND.map((a, i) => `<li><span>${esc(a.kind)} · ${esc(a.name)} · ${(a.bytes.length / 1024).toFixed(0)} kB</span>${a.type.startsWith("image/") ? `<img src="${a.url}" alt="">` : a.type.startsWith("audio/") ? `<audio controls src="${a.url}"></audio>` : ""}<button type="button" data-rm="${i}">Remove</button></li>`).join("");
  }
  $("att-list").addEventListener("click", ev => { const b = ev.target.closest("button[data-rm]"); if (b) { PEND.splice(+b.dataset.rm, 1); drawPend(); } });
  async function shrinkImage(file) { // photos and scans: at most 2400 px on the long side, JPEG
    if (!/^image\/(jpeg|png|webp|heic|heif)/.test(file.type)) return { bytes: new Uint8Array(await file.arrayBuffer()), type: file.type || "application/octet-stream" };
    try {
      const bmp = await createImageBitmap(file), k = Math.min(1, 2400 / Math.max(bmp.width, bmp.height));
      const c = document.createElement("canvas"); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
      c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
      const blob = await new Promise(r => c.toBlob(r, "image/jpeg", 0.86));
      return { bytes: new Uint8Array(await blob.arrayBuffer()), type: "image/jpeg" };
    } catch { return { bytes: new Uint8Array(await file.arrayBuffer()), type: file.type }; }
  }
  async function addFiles(files, kind) {
    for (const f of files) {
      const { bytes, type } = kind === "file" ? { bytes: new Uint8Array(await f.arrayBuffer()), type: f.type || "application/octet-stream" } : await shrinkImage(f);
      PEND.push({ kind, name: f.name || kind, type, bytes, url: URL.createObjectURL(new Blob([bytes], { type })) });
    }
    drawPend();
  }
  $("att-photo").addEventListener("change", ev => { addFiles([...ev.target.files], "photo or scan"); ev.target.value = ""; });
  $("att-file").addEventListener("change", ev => { addFiles([...ev.target.files], "file"); ev.target.value = ""; });
  // sketch skpad
  const skpad = $("sketch"), pctx = skpad.getContext("2d"); let drawing = false, inked = false;
  function padReset() { pctx.fillStyle = "#fff"; pctx.fillRect(0, 0, skskpad.width, skskpad.height); pctx.strokeStyle = "#111"; pctx.lineWidth = 3; pctx.lineCap = pctx.lineJoin = "round"; inked = false; }
  const pos = ev => { const r = skpad.getBoundingClientRect(); return [(ev.clientX - r.left) * skskpad.width / r.width, (ev.clientY - r.top) * skskpad.height / r.height]; };
  skpad.addEventListener("pointerdown", ev => { drawing = true; inked = true; try { skpad.setPointerCapture(ev.pointerId); } catch {} const [x, y] = pos(ev); pctx.beginPath(); pctx.moveTo(x, y); pctx.lineTo(x + 0.01, y); pctx.stroke(); });
  skpad.addEventListener("pointermove", ev => { if (!drawing) return; const [x, y] = pos(ev); pctx.lineTo(x, y); pctx.stroke(); });
  skpad.addEventListener("pointerup", () => { drawing = false; });
  $("att-sketch").addEventListener("click", () => { $("sketchbox").hidden = false; padReset(); });
  $("sk-clear").addEventListener("click", padReset);
  $("sk-pen").addEventListener("change", ev => { pctx.strokeStyle = ev.target.value; });
  $("sk-add").addEventListener("click", async () => { if (!inked) return; const blob = await new Promise(r => skpad.toBlob(r, "image/png")); const bytes = new Uint8Array(await blob.arrayBuffer());
    PEND.push({ kind: "sketch", name: "sketch.png", type: "image/png", bytes, url: URL.createObjectURL(blob) }); drawPend(); $("sketchbox").hidden = true; });
  $("sk-cancel").addEventListener("click", () => { $("sketchbox").hidden = true; });
  // voice
  let rec = null, chunks = [], recT0 = 0, recTimer = null;
  $("att-voice").addEventListener("click", async () => {
    if (rec) { rec.stop(); return; }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const type = ["audio/webm;codecs=opus", "audio/ogg;codecs=opus", "audio/mp4"].find(t => window.MediaRecorder && MediaRecorder.isTypeSupported(t)) || "";
      rec = new MediaRecorder(stream, type ? { mimeType: type } : undefined); chunks = [];
      rec.ondataavailable = e => e.data.size && chunks.push(e.data);
      rec.onstop = async () => { stream.getTracks().forEach(t => t.stop()); clearInterval(recTimer);
        const blob = new Blob(chunks, { type: rec.mimeType || "audio/webm" }), bytes = new Uint8Array(await blob.arrayBuffer());
        const ext = /ogg/.test(blob.type) ? "ogg" : /mp4/.test(blob.type) ? "m4a" : "webm";
        PEND.push({ kind: "voice", name: `voice.${ext}`, type: blob.type.split(";")[0], bytes, url: URL.createObjectURL(blob) }); drawPend();
        rec = null; $("att-voice").textContent = "Voice"; $("att-voice").classList.remove("rec"); };
      rec.start(1000); recT0 = Date.now(); $("att-voice").classList.add("rec");
      recTimer = setInterval(() => { const s = Math.round((Date.now() - recT0) / 1000); $("att-voice").textContent = `■ Stop ${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; }, 250);
    } catch (err) { $("new-msg").textContent = "The microphone is not available: " + (err.message || err); }
  });
  // ---- the dialog
  let whenTimer = null;
  function nowStamp() { const ms = Date.now(); const z = NsukkaYg.zOf(ms); return { ms, nsukka: NsukkaYg.nsukka(ms), tnldy: z.z.toFixed(6) }; }
  $("newbtn").addEventListener("click", async () => {
    $("new-msg").textContent = ""; $("new-tokrow").hidden = !!(await token()); $("sketchbox").hidden = true;
    const tick = () => { const s = nowStamp(); $("new-when").textContent = `${s.nsukka} Nsukka · TNLDY ${s.tnldy}`; };
    tick(); clearInterval(whenTimer); whenTimer = setInterval(tick, 250);
    try { $("new-text").value = localStorage.getItem("diary-draft") || ""; } catch {}
    drawPend(); $("newdlg").showModal(); $("new-text").focus();
  });
  $("new-text").addEventListener("input", () => { try { localStorage.setItem("diary-draft", $("new-text").value); } catch {} });
  $("new-cancel").addEventListener("click", () => { clearInterval(whenTimer); if (rec) rec.stop(); $("newdlg").close(); });
  $("newform").addEventListener("submit", async ev => {
    ev.preventDefault();
    if (rec) { $("new-msg").textContent = "Stop the recording first."; return; }
    const text = $("new-text").value.trim(); if (!text && !PEND.length) { $("new-msg").textContent = "Write something, or attach a photo, a sketch, a recording or a file."; return; }
    let tok = await token();
    if (!tok) { tok = $("new-token").value.trim(); if (!tok) { $("new-tokrow").hidden = false; $("new-msg").textContent = "A GitHub token is needed to save (once per device)."; return; } }
    const s = nowStamp(), id = new Date(s.ms).toISOString().replace(/[-:.TZ]/g, "").slice(0, 17) + "-" + Math.random().toString(36).slice(2, 6);
    const x = { id, ms: s.ms, nsukka: s.nsukka, tnldy: s.tnldy, text, att: [] };
    $("new-save").disabled = true;
    try {
      for (let i = 0; i < PEND.length; i++) {
        const a = PEND[i], path = `diary/data/live/${id}-${i + 1}.bin`;
        $("new-msg").textContent = `Encrypting and saving ${a.kind} ${i + 1} of ${PEND.length}…`;
        await gh("PUT", path, tok, { message: `DIARY: a live ${a.kind} (${s.nsukka.slice(0, 16)} Nsukka)`, content: b64(await LOCK.seal(a.bytes)), branch: "main" });
        x.att.push({ kind: a.kind, name: a.name, type: a.type, size: a.bytes.length, path: path.replace(/^diary\//, "") });
        ATT.set(path.replace(/^diary\//, ""), a.url);
      }
      $("new-msg").textContent = "Encrypting and saving the entry…";
      await commitLive(x, tok);
      if ($("new-token").value) await saveToken(tok);
      $("new-token").value = ""; try { localStorage.removeItem("diary-draft"); } catch {}
      PEND = []; liveBook(); const e = liveToEntry(x); addToIndex(e);
      clearInterval(whenTimer); $("newdlg").close(); $("new-text").value = ""; $("new-msg").textContent = "";
      location.hash = "e=" + encodeURIComponent(e.id);
    } catch (err) { $("new-msg").textContent = "Not saved: " + (err.message || err) + " (the text is kept as a draft on this device; the attachments stay in this window)."; }
    finally { $("new-save").disabled = false; }
  });
  async function attURL(a) {
    if (ATT.has(a.path)) return ATT.get(a.path);
    const bytes = await LOCK.fetch(a.path); const u = URL.createObjectURL(new Blob([bytes], { type: a.type })); ATT.set(a.path, u); return u;
  }
  async function showAttachments(e) {
    const box = $("entry").querySelector(".att"); if (!box) return;
    for (const [i, a] of e.att.entries()) {
      const el = box.children[i];
      try { const u = await attURL(a);
        el.innerHTML = a.type.startsWith("image/") ? `<img src="${u}" alt="${esc(a.kind)}"><div class="fx-bar"><span>${esc(a.kind)}</span><a href="${u}" download="${esc(a.name)}">Download</a></div>`
          : a.type.startsWith("audio/") ? `<audio controls src="${u}"></audio><div class="fx-bar"><span>${esc(a.kind)}</span><a href="${u}" download="${esc(a.name)}">Download</a></div>`
          : `<div class="fx-bar"><span>${esc(a.kind)} · ${esc(a.name)}</span><a href="${u}" download="${esc(a.name)}">Download</a></div>`;
      } catch { el.innerHTML = `<div class="fx-bar"><span>${esc(a.kind)} · ${esc(a.name)} — published within a minute or two</span></div>`; }
    }
  }

  window.DIARY = { stamp: S => runStamp(S), stampTargets: S => stampTargets(S), search: q => search(q), entries: () => ORDER, current: () => curEntry, ready: () => READY };
})();
