/* The lock (APP-spec section 9). A deployed build holds only encrypted content: content/lock.json says how the key is
   made from the code, every x.json is x.json.enc. The code is typed once per device; what is kept is a non-extractable
   CryptoKey in IndexedDB, never the code. Without lock.json the build is plain (local development).
   Nothing here touches the DOM while the module loads, so Node can import it for tests. */
import { h, put, btn } from "./core.js";
import { idbGet, idbPut, idbDel } from "./idb.js";

const te = new TextEncoder();
export const CHECK_TEXT = "maths-hub", CHECK_PATH = "check";
// NFKC, upper-cased, spaces and hyphens removed: the same in dev/lock_content.mjs
export const normaliseCode = s => String(s ?? "").normalize("NFKC").toUpperCase().replace(/[\s\u00ad\u2010-\u2015\u2212-]/g, "");
export const fromB64 = s => Uint8Array.from(atob(String(s)), c => c.charCodeAt(0));

export async function deriveKey(code, info) {
  const base = await crypto.subtle.importKey("raw", te.encode(normaliseCode(code)), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt: fromB64(info.salt), iterations: info.iter }, base, { name: "AES-GCM", length: 256 }, false, ["decrypt"]);
}
async function gunzip(bytes) { return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"))).text(); }
// 12-byte IV, then ciphertext and tag; the additional data is the path inside content/
export async function decrypt(key, path, data) {
  const b = data instanceof Uint8Array ? data : new Uint8Array(data);
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: b.slice(0, 12), additionalData: te.encode(path), tagLength: 128 }, key, b.slice(12));
  return gunzip(plain);
}
export async function verify(key, info) { try { return (await decrypt(key, CHECK_PATH, fromB64(info.check))) === CHECK_TEXT; } catch { return false; } }
const valid = i => !!i && i.v === 1 && Number.isInteger(i.iter) && i.iter > 0 && typeof i.salt === "string" && typeof i.check === "string";

// state: plain (no lock) · open (key at hand) · locked (ask for the code) · offline (cannot tell, and no key)
export const Lock = { state: "plain", key: null, info: null, base: "content/" };
async function lockFile(base) { // the file, "absent" (a plain build) or null (no network)
  try {
    const r = await fetch(base + "lock.json", { cache: "no-cache" });
    return r.ok ? await r.json() : r.status === 404 ? "absent" : null;
  } catch { return null; }
}
export async function bootLock(base) {
  Lock.base = base;
  const asked = lockFile(base), saved = await idbGet("key").catch(() => null), known = saved?.key && valid(saved.info);
  // a device that knows the key does not wait long for a bad network
  const info = await (known ? Promise.race([asked, new Promise(r => setTimeout(r, 4000, null))]) : asked);
  if (info === "absent") return (Lock.state = "plain");
  if (!valid(info)) {
    if (!known) return (Lock.state = "offline");
    Lock.key = saved.key; Lock.info = saved.info;
    asked.then(i => { if (valid(i) && i.salt !== saved.info.salt) location.reload(); }); // the code was changed meanwhile
    return (Lock.state = "open");
  }
  Lock.info = info;
  if (known && saved.info.salt === info.salt && (await verify(saved.key, info))) { Lock.key = saved.key; return (Lock.state = "open"); }
  return (Lock.state = "locked");
}
export async function unlock(code) {
  if (!normaliseCode(code)) return false;
  const key = await deriveKey(code, Lock.info);
  if (!(await verify(key, Lock.info))) return false;
  Lock.key = key;
  Lock.state = "open";
  // a browser that refuses to store it asks again next time
  await idbPut("key", { key, info: Lock.info, at: Date.now() }).catch(() => {});
  return true;
}
export async function lockDevice() {
  await idbDel("key").catch(() => {});
  location.hash = "#/";
  location.reload();
}

// ---------- the lock screen: one field ----------
export function lockScreen() {
  return new Promise(resolve => {
    const main = document.getElementById("main"), canCrypt = !!globalThis.crypto?.subtle && typeof DecompressionStream !== "undefined";
    document.body.classList.add("locked-out");
    if (Lock.state === "offline") {
      put(main, h("div", { class: "lockbox" }, h("h1", null, "打不开"), h("p", { class: "muted" }, "现在没有网络。连上以后再试。"), h("div", null, btn("重试 Retry", () => location.reload(), "primary"))));
      return;
    }
    const inp = h("input", { type: "text", id: "code", autocomplete: "off", autocapitalize: "characters", autocorrect: "off", spellcheck: "false", enterkeyhint: "go", "aria-describedby": "code-note code-msg" });
    const msg = h("div", { class: "rg-msg", id: "code-msg", role: "status" }), b = btn("进入 Open", null, "primary", { type: "submit" });
    let busy = false;
    const form = h("form", { class: "lockbox", novalidate: true, onsubmit: async e => {
      e.preventDefault();
      if (busy || !normaliseCode(inp.value)) { inp.focus(); return; }
      busy = true; b.disabled = true; form.setAttribute("aria-busy", "true");
      put(msg); b.textContent = "正在打开…";
      let ok = false;
      try { ok = await unlock(inp.value); } catch { ok = false; }
      busy = false; b.disabled = false; b.textContent = "进入 Open"; form.removeAttribute("aria-busy");
      if (!ok) { put(msg, "口令不对。 That code is not right."); inp.select(); inp.focus(); return; }
      inp.value = "";
      document.body.classList.remove("locked-out");
      resolve();
    } }, h("h1", null, "Maths Study Hub"), h("label", { for: "code", class: "strong" }, "口令 Code"), inp, b, msg, h("p", { class: "muted small", id: "code-note" }, "每台设备只需要输入一次。 You type it once per device."));
    put(main, canCrypt ? form : h("div", { class: "lockbox" }, h("h1", null, "Maths Study Hub"), h("p", null, "请用 https 地址、在较新的浏览器里打开。"), h("p", { class: "muted small" }, "Please open this page over https in a recent browser.")));
    inp.focus({ preventScroll: true });
  });
}
