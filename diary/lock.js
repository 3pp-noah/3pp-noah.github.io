// Passphrase lock for DIARY and DOCUMENTS. The data files are "3PNx" + iv(12) + AES-GCM(gzip(content)); the key comes
// from the passphrase by PBKDF2-SHA-256 (data/lock.json gives the salt and the iterations). Nothing is sent anywhere:
// decryption happens in this browser. "Remember on this device" keeps the derived key (not the passphrase) in
// localStorage; "Lock" forgets it.
(function (root) {
  "use strict";
  const b64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  const toB64 = u => btoa(String.fromCharCode(...new Uint8Array(u)));
  let key = null, meta = null;
  const store = () => "archive-key:" + meta.salt;
  async function loadMeta(base) { meta = await (await fetch(base + "lock.json", { cache: "no-cache" })).json(); return meta; }
  async function derive(pass) {
    const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(pass), "PBKDF2", false, ["deriveKey"]);
    return crypto.subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt: b64(meta.salt), iterations: meta.iter }, k, { name: "AES-GCM", length: 256 }, true, ["decrypt", "encrypt"]);
  }
  async function raw(buf) {
    const u = new Uint8Array(buf);
    if (String.fromCharCode(...u.slice(0, 4)) !== "3PNx") throw new Error("not an archive file");
    const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: u.slice(4, 16) }, key, u.slice(16));
    const ds = new Blob([plain]).stream().pipeThrough(new DecompressionStream("gzip"));
    return new Response(ds).arrayBuffer();
  }
  async function verify() { try { const t = new TextDecoder().decode(await raw(b64(meta.check).buffer)); return t === "3PP-NOAH archive"; } catch { return false; } }
  const LOCK = {
    async init(base) { await loadMeta(base);
      try { const s = localStorage.getItem(store()); if (s) { key = await crypto.subtle.importKey("raw", b64(s), "AES-GCM", true, ["decrypt", "encrypt"]); if (await verify()) return true; key = null; } } catch {}
      return false; },
    async unlock(pass, remember) {
      pass = String(pass).trim();   // a pasted passphrase may carry a stray space or line break
      key = await derive(pass);
      if (!(await verify())) { key = null; return false; }
      if (remember) { try { localStorage.setItem(store(), toB64(await crypto.subtle.exportKey("raw", key))); } catch {} }
      return true;
    },
    forget() { try { localStorage.removeItem(store()); } catch {} key = null; },
    async fetch(url) { const r = await fetch(url, { cache: "no-cache" }); if (!r.ok) throw new Error(url + ": " + r.status); return raw(await r.arrayBuffer()); },
    async seal(bytes) { // "3PNx" + iv + AES-GCM(gzip(bytes)) with the open key (needs a key derived or remembered as extractable)
      const gz = await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream("gzip"))).arrayBuffer();
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, gz));
      const out = new Uint8Array(16 + ct.length); out.set(new TextEncoder().encode("3PNx")); out.set(iv, 4); out.set(ct, 16); return out;
    },
    async open(buf) { return raw(buf); },
    async json(url) { return JSON.parse(new TextDecoder().decode(await LOCK.fetch(url))); },
  };
  root.LOCK = LOCK;
})(this);
