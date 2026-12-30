// DOCUMENTS: the whole project-document index folder, file by file, unlocked in the browser. Markdown is rendered, CSV
// files become searchable tables, the HTML index opens in a new tab, other files download. Shortcuts show their targets
// (paths on the author's computer). The search box searches every table at once.
(function () {
  "use strict";
  const $ = id => document.getElementById(id);
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const norm = s => String(s).normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase();
  let M = null; const cache = {};
  (async () => { if (await LOCK.init("data/")) start(); else { $("gate").hidden = false; $("pass").focus(); } })();
  $("gate").addEventListener("submit", async ev => { ev.preventDefault(); $("gate-msg").textContent = "Opening…";
    if (await LOCK.unlock($("pass").value, $("remember").checked)) { $("pass").value = ""; start(); } else $("gate-msg").textContent = "That passphrase does not open this archive."; });
  $("lockbtn").addEventListener("click", () => { LOCK.forget(); location.reload(); });
  const size = n => n > 1e6 ? (n / 1e6).toFixed(1) + " MB" : n > 1e3 ? Math.round(n / 1e3) + " kB" : n + " B";
  async function start() {
    $("gate").hidden = true; $("app").hidden = false; $("lockbtn").hidden = false; $("status").textContent = "Decrypting…";
    M = await LOCK.json("data/manifest.bin"); driveIndex();
    $("status").textContent = `${M.folder} · ${M.files.length} items · built ${M.built.slice(0, 10)}`;
    $("files").innerHTML = "<ul>" + M.files.map((f, i) => `<li><button type="button" data-i="${i}">${esc(f.path)} <span class="sz">${f.link ? (f.drive ? "on Drive" : "shortcut") : size(f.size)}</span></button></li>`).join("") + "</ul>";
    $("files").onclick = ev => { const b = ev.target.closest("button[data-i]"); if (b) location.hash = "f=" + encodeURIComponent(M.files[+b.dataset.i].path); };
    window.addEventListener("hashchange", route); route();
  }
  // the 37 Key documents are on Drive; a cell names one by its target path, its shortcut path (under any name of the
  // index folder) or its SHA-256 (the same file kept at another path)
  let BYPATH = new Map(), BYSHA = new Map(), BYREL = new Map();
  function driveIndex() {
    for (const f of M.files) if (f.link && f.drive) {
      BYPATH.set(f.link, f); if (f.sha256) BYSHA.set(f.sha256, f);
      BYREL.set(f.path.replace(/^Key documents\//, ""), f);
    }
  }
  const driveOf = c => {
    if (!c) return null; let s = String(c).trim();
    if (/^[0-9a-f]{64}$/.test(s)) return BYSHA.get(s) || null;
    try { s = decodeURI(s.replace(/^file:\/\//, "")); } catch {}
    const m = /\/Key documents\/(.+)$/.exec(s); if (m && BYREL.has(m[1])) return BYREL.get(m[1]);
    return BYPATH.get(s) || null;
  };
  const rowDrive = r => { for (const c of r) { const f = driveOf(c); if (f) return f; } return null; };
  // a table cell: web links clickable; a path to a Key document opens its Drive copy; other local paths are marked
  function cell(c, rowF) {
    const s = String(c);
    if (/^https?:\/\//.test(s)) return `<a href="${esc(s)}" target="_blank" rel="noopener">${esc(s.length > 60 ? s.slice(0, 57) + "…" : s)}</a>`;
    const f = driveOf(s) || (rowF && /^(\/|file:\/\/)/.test(s) ? rowF : null);
    if (f) return `<a href="https://drive.google.com/file/d/${f.drive}/view" target="_blank" rel="noopener">Open on Drive ↗</a> <span class="sz">${esc(s)}</span>`;
    if (/^(\/|file:\/\/)/.test(s)) return `${esc(s)} <span class="sz">(on this computer only)</span>`;
    return esc(s);
  }
  const FTC = {};
  async function ftext(f) { return FTC[f.text] ||= await LOCK.json("data/" + f.text); }
  function snip(t, ts) {   // a stretch of the page around the first word found, the words marked
    const s = t.replace(/\s+/g, " "), n = norm(s), i = Math.max(0, n.indexOf(ts[0]) - 70);
    let h = esc(s.slice(i, i + 220));
    for (const x of ts) h = h.replace(new RegExp(x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi"), m => `<mark>${m}</mark>`);
    return (i ? "…" : "") + h + "…";
  }
  async function bytes(f) { return cache[f.blob] ||= await LOCK.fetch("data/" + f.blob); }
  async function text(f) { return new TextDecoder().decode(await bytes(f)); }
  function route() {
    const h = new URLSearchParams(location.hash.slice(1));
    if (h.get("q")) { $("q").value = h.get("q"); return searchAll(h.get("q")); }
    const f = M.files.find(x => x.path === h.get("f")) || M.files.find(x => /read ?me/i.test(x.path)) || M.files[0];
    show(f);
  }
  function csvRows(t) { const rows = []; let row = [], c = "", q = false;
    for (let i = 0; i < t.length; i++) { const ch = t[i];
      if (q) { if (ch === '"') { if (t[i + 1] === '"') { c += '"'; i++; } else q = false; } else c += ch; }
      else if (ch === '"') q = true; else if (ch === ",") { row.push(c); c = ""; } else if (ch === "\n" || ch === "\r") { if (ch === "\r" && t[i + 1] === "\n") i++; row.push(c); rows.push(row); row = []; c = ""; } else c += ch; }
    if (c || row.length) { row.push(c); rows.push(row); } return rows; }
  function md(t) { // a small Markdown renderer: headings, lists, tables, links, bold, code
    const inl = s => esc(s).replace(/`([^`]+)`/g, "<code>$1</code>").replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>").replace(/\*([^*]+)\*/g, "<i>$1</i>")
      .replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_, a, u) => { const raw = u.replace(/&amp;/g, "&"), f = driveOf(raw);
        return /^https?:/.test(raw) ? `<a href="${u}" target="_blank" rel="noopener">${a}</a>` : f ? `<a href="https://drive.google.com/file/d/${f.drive}/view" target="_blank" rel="noopener">${a}</a> <span class="sz">(Drive)</span>` : `<span title="${u}">${a}</span> <span class="sz">(on this computer only)</span>`; });
    const L = t.split("\n"); let o = "", i = 0;
    while (i < L.length) { const l = L[i];
      if (/^#{1,6} /.test(l)) { const n = l.match(/^#+/)[0].length; o += `<h${Math.min(n + 1, 6)}>${inl(l.slice(n + 1))}</h${Math.min(n + 1, 6)}>`; i++; }
      else if (/^\|/.test(l)) { let rows = []; while (i < L.length && /^\|/.test(L[i])) { if (!/^\|[\s:|-]+\|$/.test(L[i])) rows.push(L[i].slice(1, -1).split("|")); i++; }
        o += "<table>" + rows.map((r, k) => "<tr>" + r.map(c => k ? `<td>${inl(c.trim())}</td>` : `<th>${inl(c.trim())}</th>`).join("") + "</tr>").join("") + "</table>"; }
      else if (/^\s*[-*] /.test(l)) { o += "<ul>"; while (i < L.length && /^\s*[-*] /.test(L[i])) { o += `<li>${inl(L[i].replace(/^\s*[-*] /, ""))}</li>`; i++; } o += "</ul>"; }
      else if (l.trim()) { o += `<p>${inl(l)}</p>`; i++; } else i++; }
    return o; }
  let showing = 0;     // only the latest choice may draw (an earlier one may still be decrypting)
  async function show(f) {
    const my = ++showing, live = () => my === showing;
    for (const b of $("files").querySelectorAll("button")) b.classList.toggle("cur", M.files[+b.dataset.i] === f);
    const v = $("view"); v.innerHTML = `<h2>${esc(f.path)}</h2><p class="note">Opening…</p>`;
    if (f.link && f.drive) {
      v.innerHTML = `<h2>${esc(f.path.split("/").pop())}</h2><p class="note">${esc(f.path)} · on Google Drive (approved Google accounts)</p>
        <p><a href="https://drive.google.com/file/d/${f.drive}/view" target="_blank" rel="noopener">Open it on Google Drive ↗</a>${M.keyFolder ? ` · <a href="https://drive.google.com/drive/folders/${M.keyFolder}" target="_blank" rel="noopener">all Key documents ↗</a>` : ""}</p>
        ${f.text ? `<div class="filter"><input id="inside" type="search" placeholder="Search inside its ${f.pages} pages" aria-label="Search inside"></div><div id="inhits"></div>` : ""}
        <iframe class="dprev" src="https://drive.google.com/file/d/${f.drive}/preview" title="${esc(f.path)}" loading="lazy"></iframe>`;
      if (f.text) $("inside").oninput = async () => { const ts = norm($("inside").value).split(/\s+/).filter(Boolean); if (!ts.length) { $("inhits").innerHTML = ""; return; }
        const T = await ftext(f); if (!live()) return; const hits = []; T.pages.forEach((pg, i) => { if (ts.every(x => norm(pg).includes(x))) hits.push(i); });
        $("inhits").innerHTML = `<p class="note">${hits.length} page${hits.length === 1 ? "" : "s"}</p><ul>${hits.slice(0, 80).map(i => `<li><b>page ${i + 1}</b> — ${snip(T.pages[i], ts)}</li>`).join("")}</ul>`; };
      return; }
    if (f.link) { v.innerHTML = `<h2>${esc(f.path)}</h2><p class="note">A shortcut on the author's computer, pointing to:</p><p><code>${esc(f.link)}</code></p>`; return; }
    const ext = f.path.split(".").pop().toLowerCase();
    if (ext === "md") { const t = await text(f); if (!live()) return; v.innerHTML = `<h2>${esc(f.path)}</h2><div class="md">${md(t)}</div><p class="note">Links to file:/// paths work only on the author's computer.</p>`; return; }
    if (ext === "csv") {
      const t = await text(f); if (!live()) return;
      const rows = csvRows(t), head = rows.shift() || [];
      v.innerHTML = `<h2>${esc(f.path)}</h2><div class="filter"><input id="flt" type="search" placeholder="Filter ${rows.length.toLocaleString()} rows" aria-label="Filter rows"></div><p class="note" id="cnt"></p><div id="tb"></div>`;
      const N = rows.map(r => norm(r.join(" ")));
      const draw = () => { const ts = norm($("flt").value).split(/\s+/).filter(Boolean); const hit = rows.filter((r, k) => ts.every(t => N[k].includes(t)));
        $("cnt").textContent = `${hit.length.toLocaleString()} of ${rows.length.toLocaleString()} rows${hit.length > 500 ? " (showing 500)" : ""}`;
        $("tb").innerHTML = `<table class="tbl"><thead><tr>${head.map(h => `<th>${esc(h)}</th>`).join("")}</tr></thead><tbody>${hit.slice(0, 500).map(r => { const rf = rowDrive(r); return `<tr>${r.map(c => `<td>${cell(c, rf)}</td>`).join("")}</tr>`; }).join("")}</tbody></table>`; };
      $("flt").oninput = draw; draw(); return; }
    const types = { html: "text/html", xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", pdf: "application/pdf" };
    const raw = await bytes(f); if (!live()) return;
    const url = URL.createObjectURL(new Blob([raw], { type: types[ext] || "application/octet-stream" }));
    v.innerHTML = `<h2>${esc(f.path)}</h2><p class="note">${size(f.size)}</p><p>${ext === "html" || ext === "pdf" ? `<a href="${url}" target="_blank" rel="noopener">Open in a new tab</a> · ` : ""}<a href="${url}" download="${esc(f.path.split("/").pop())}">Download</a></p>${ext === "html" ? '<p class="note">The index opens from this browser; its file:/// links work only on the author\'s computer.</p>' : ""}`;
  }
  async function searchAll(q) {
    const ts = norm(q).split(/\s+/).filter(Boolean), v = $("view"); v.innerHTML = `<h2>Search: ${esc(q)}</h2><p class="note">Searching…</p>`;
    let o = `<h2>Search: ${esc(q)}</h2>`, total = 0;
    const kd = M.files.filter(f => f.link && ts.every(x => norm(f.path + " " + f.link).includes(x)));
    if (kd.length) { total += kd.length; o += `<div class="hit"><h3>Key documents · ${kd.length}</h3><ul>${kd.map(f => `<li><a href="#f=${encodeURIComponent(f.path)}">${esc(f.path.replace(/^Key documents\//, ""))}</a>${f.drive ? ` · <a href="https://drive.google.com/file/d/${f.drive}/view" target="_blank" rel="noopener">Open on Drive ↗</a>` : ""}</li>`).join("")}</ul></div>`; }
    for (const f of M.files.filter(f => f.text)) {   // inside the documents whose text is indexed
      const T = await ftext(f), hits = [];
      T.pages.forEach((pg, i) => { const n = norm(pg); if (ts.every(x => n.includes(x))) hits.push(i); });
      if (!hits.length) continue; total += hits.length;
      o += `<div class="hit"><h3>Inside ${esc(f.path.split("/").pop())} · ${hits.length} page${hits.length > 1 ? "s" : ""}</h3><ul>${hits.slice(0, 60).map(i => `<li><b>page ${i + 1}</b> — ${snip(T.pages[i], ts)}${f.drive ? ` · <a href="https://drive.google.com/file/d/${f.drive}/view" target="_blank" rel="noopener">Open on Drive ↗</a>` : ""}</li>`).join("")}</ul>${hits.length > 60 ? `<p class="note">and ${hits.length - 60} more pages</p>` : ""}</div>`;
    }
    for (const f of M.files.filter(f => f.blob && /\.(csv|md)$/i.test(f.path))) {
      const t = await text(f);
      if (/\.md$/i.test(f.path)) { const lines = t.split("\n").filter(l => ts.every(x => norm(l).includes(x))); if (lines.length) { total += lines.length; o += `<div class="hit"><h3>${esc(f.path)} · ${lines.length}</h3><div class="md">${md(lines.slice(0, 30).join("\n\n"))}</div></div>`; } continue; }
      const rows = csvRows(t), head = rows.shift() || [], hit = rows.filter(r => { const n = norm(r.join(" ")); return ts.every(x => n.includes(x)); });
      if (hit.length) { total += hit.length; o += `<div class="hit"><h3>${esc(f.path)} · ${hit.length.toLocaleString()} rows</h3><div style="overflow:auto"><table class="tbl"><thead><tr>${head.map(h => `<th>${esc(h)}</th>`).join("")}</tr></thead><tbody>${hit.slice(0, 50).map(r => { const rf = rowDrive(r); return `<tr>${r.map(c => `<td>${cell(c, rf)}</td>`).join("")}</tr>`; }).join("")}</tbody></table></div></div>`; }
    }
    v.innerHTML = o + (total ? "" : `<p class="note">Nothing found.</p>`);
  }
  $("searchform").addEventListener("submit", ev => { ev.preventDefault(); const q = $("q").value.trim(); if (q) location.hash = "q=" + encodeURIComponent(q); });
  window.DOCS = { ready: () => !!M, files: () => M && M.files };
})();
