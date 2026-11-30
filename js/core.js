/* DOM helpers, safe Markdown + LaTeX, MathJax queue, popovers, dialogs, icons.
   Nothing here touches the DOM while the module loads, so Node can import it. */
import { safeUrl } from "./util.js";

export const $ = (s, r = document) => r.querySelector(s);
export function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === "class") el.className = v;
    else if (k === "html") el.innerHTML = v; // only ever md() output or a constant of this code
    else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k === "style" && typeof v === "object") { for (const [p, x] of Object.entries(v)) if (p.startsWith("--")) el.style.setProperty(p, x); else el.style[p] = x; }
    else el.setAttribute(k, v === true ? "" : v);
  }
  add(el, kids);
  return el;
}
export function add(el, ...kids) {
  for (const kid of kids.flat(Infinity)) {
    if (kid === null || kid === undefined || kid === false || kid === "") continue;
    el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  }
  return el;
}
export const put = (el, ...kids) => { el.replaceChildren(); return add(el, ...kids); };
export const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

// ---------- Markdown + LaTeX ----------
// Raw HTML in content is shown as text, never parsed; formulas are kept away from Markdown.
let ready = false;
function engine() {
  const m = globalThis.marked;
  if (m && !ready) {
    ready = true;
    m.use({
      gfm: true, breaks: false,
      tokenizer: { html() { return undefined; }, tag() { return undefined; } },
      renderer: {
        html: t => esc(typeof t === "string" ? t : t?.text),
        link(href, title, text) {
          const u = safeUrl(href);
          return u ? `<a href="${esc(u)}"${/^https?:/i.test(u) ? ' target="_blank" rel="noopener noreferrer"' : ""}>${text}</a>` : text;
        },
        image: (href, title, text) => esc(text || ""),
      },
    });
  }
  return m;
}
const MATH = /(```[\s\S]*?(?:```|$)|`[^`\n]+`)|(\\\$)|\$\$([\s\S]+?)\$\$|\$((?:\\[\s\S]|[^$\\\n]|\n(?!\s*\n))+?)\$/g;
// a list or a mapping where text was expected is written out, never shown as [object Object]
const textOf = v => (v === null || v === undefined ? "" : Array.isArray(v) ? v.map(textOf).join(", ") : typeof v === "object" ? Object.entries(v).map(([k, x]) => `${k.replace(/_/g, " ")}: ${textOf(x)}`).join("; ") : String(v));
// lines: a line break in the source is a line break on the page (working is written line by line)
export function md(src, { inline = false, lines = false } = {}) {
  if (src === null || src === undefined || src === "") return "";
  let s = textOf(src).replace(/[\uE000-\uE01F]/g, "");
  const keep = [];
  const hold = html => { keep.push(html); return `\uE000${keep.length - 1}\uE001`; };
  s = s.replace(MATH, (m, code, dollar, block, line) => {
    if (code) return m;
    if (dollar) return hold('<span class="tex-off">$</span>');
    return block !== undefined ? hold(`<span class="dm">$$${esc(block)}$$</span>`) : hold(`<span class="mi">$${esc(line)}$</span>`);
  });
  s = s.replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, (_, en, zh) => hold(termHtml(en.trim(), zh.trim())));
  // outside code: bold next to Chinese punctuation, which the CommonMark rules do not see, is paired here; a part of a
  // question, (a) or (ii), starts a paragraph of its own
  const part = t => (inline ? t : t.replace(/\n(?=[ \t]*(?:\*\*|__)?\((?:[a-h]|i{1,3}|iv|vi{0,3})\)(?:\*\*|__)?\s)/g, "\n\n"));
  s = s.split(/(```[\s\S]*?(?:```|$)|`[^`\n]+`)/).map((p, i) => (i % 2 ? p : part(p).replace(/\*\*(?!\s)((?:(?!\n\s*\n|\*\*)[\s\S])+?)(?<!\s)\*\*/g, "\uE002$1\uE003"))).join("");
  const m = engine();
  let html;
  if (!m) html = inline ? esc(s) : s.split(/\n\s*\n/).map(p => `<p>${esc(p)}</p>`).join("");
  else html = inline ? m.parseInline(s) : m.parse(s, { breaks: lines });
  const back = t => t.replace(/\uE000(\d+)\uE001/g, (_, i) => back(keep[+i] ?? ""));
  html = back(html.replace(/\uE002/g, "<strong>").replace(/\uE003/g, "</strong>"));
  if (lines) html = html.replace(/\s*<br>\s*(?=<span class="dm">)/g, " ").replace(/(<span class="dm">[^<]*<\/span>)\s*<br>\s*/g, "$1 ");
  // a full stop, and the rest of "$x$-axis" or "$n$th", never start a line of their own after the formula
  html = html.replace(/(<span class="mi">[^<]*<\/span>)([-\u2011]?[A-Za-z]{1,14}(?![A-Za-z]))?([.,;:!?)\]，。；：！？、）】”’]+)?/g,
    (m, f, rest = "", end = "") => (rest || end ? `<span class="nb">${f}${rest}${end ? `<span class="pu">${end}</span>` : ""}</span>` : m));
  return html.replace(/<p>\s*(<span class="dm">[^<]*<\/span>)\s*<\/p>/g, '<div class="dmx">$1</div>');
}
export const mdi = src => md(src, { inline: true });
const bare = s => s.replace(/\uE000\d+\uE001/g, "").trim(); // no formula inside an attribute
const termHtml = (en, zh) => `<span class="term" tabindex="0" role="button" data-t="${esc(bare(en))}" data-zh="${esc(bare(zh))}">${esc(zh)} <span lang="en">${esc(en)}</span></span>`;
export const prose = (src, cls = "") => h("div", { class: "prose" + (cls ? " " + cls : ""), html: md(src) });
// working, as it is written in an exam: line by line
export const work = (src, cls = "") => h("div", { class: "prose" + (cls ? " " + cls : ""), html: md(src, { lines: true }) });
export const line = (src, tag = "span", cls = null) => h(tag, { class: cls, html: mdi(src) });

// ---------- MathJax: one queue, one block at a time ----------
let chain = Promise.resolve(), lastPause = 0;
const pause = () => new Promise(r => setTimeout(r));
const attached = (node, tries = 0) => (node.isConnected ? Promise.resolve(true) : tries > 40 ? Promise.resolve(false) : new Promise(r => setTimeout(() => r(attached(node, tries + 1)), 25)));
export function typeset(node) {
  if (!node) return Promise.resolve();
  const job = async () => {
    await window.mjReady;
    if (!(await attached(node))) return;
    if (!/\$/.test(node.textContent)) return;
    if (performance.now() - lastPause > 40) { await pause(); lastPause = performance.now(); if (!node.isConnected) return; }
    await window.MathJax.typesetPromise([node]);
    widen(node);
  };
  return (chain = chain.then(job).catch(() => {}));
}
// MathJax 3 cannot break a long inline formula: one wider than its line gets a line of its own that scrolls
export function widen(node) {
  for (const m of node.querySelectorAll('mjx-container:not([display="true"]):not(.wide)')) {
    const box = m.closest("p,li,td,th,div,summary,figcaption,h2,h3,button,label") || m.parentElement;
    if (box && box.clientWidth && m.getBoundingClientRect().width > box.clientWidth + 1) m.classList.add("wide");
  }
}
export const forgetMath = () => { try { window.MathJax?.typesetClear?.(); } catch { /* not loaded yet */ } };
// show a block and typeset it
export const shown = el => { typeset(el); return el; };

// ---------- drawings from content ----------
// Compiled figures are SVG text: parsed as XML, stripped of anything active, then imported.
const BAD_TAGS = new Set(["script", "foreignobject", "iframe", "object", "embed", "handler", "set", "animate", "animatetransform", "animatemotion", "image", "video", "audio"]);
export function safeSvg(text, label) {
  let doc;
  try { doc = new DOMParser().parseFromString(String(text || ""), "image/svg+xml"); } catch { return null; }
  const root = doc.documentElement;
  if (!root || root.nodeName.toLowerCase() !== "svg" || doc.querySelector("parsererror")) return null;
  for (const el of [root, ...root.querySelectorAll("*")]) {
    if (BAD_TAGS.has(el.localName.toLowerCase())) { el.remove(); continue; }
    for (const a of [...el.attributes]) {
      const n = a.name.toLowerCase(), v = a.value;
      if (n.startsWith("on") || ((n === "href" || n.endsWith(":href")) && !v.startsWith("#")) || (n === "style" && /url\(\s*['"]?(?!#)|expression|@import/i.test(v)) || /javascript:/i.test(v)) el.removeAttribute(a.name);
    }
    if (el.localName.toLowerCase() === "style" && /@import|url\(\s*['"]?(?!#)/i.test(el.textContent)) el.remove();
  }
  const svg = document.importNode(root, true);
  svg.setAttribute("role", "img");
  if (label) svg.setAttribute("aria-label", label);
  return svg;
}
const NS = "http://www.w3.org/2000/svg";
export function S(tag, attrs, text) {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs || {})) if (v !== null && v !== undefined) e.setAttribute(k, v);
  if (text !== null && text !== undefined) e.textContent = text;
  return e;
}

// ---------- icons (constants, drawn with currentColor) ----------
const P = {
  target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.2" fill="currentColor"/>',
  predict: '<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-4 10.5c.8.8 1 1.5 1 2.5h6c0-1 .2-1.7 1-2.5A6 6 0 0 0 12 3z"/>',
  why: '<path d="M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6V14"/><circle cx="12" cy="17.4" r=".7" fill="currentColor"/><circle cx="12" cy="12" r="10"/>',
  "spot-error": '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l5 5M9 9l4 4M13 9l-4 4"/>',
  compute: '<rect x="5" y="3" width="14" height="18" rx="3"/><path d="M8 7h8M8 12h2M14 12h2M8 16h2M14 16h2"/>',
  transfer: '<path d="M4 8h13l-4-4M20 16H7l4 4"/>',
  exam: '<path d="M7 3h7l4 4v14H7z"/><path d="M14 3v4h4M10 12h5M10 16h5"/>',
  read: '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H11v16H6.5A2.5 2.5 0 0 0 4 21.5zM20 5.5A2.5 2.5 0 0 0 17.5 3H13v16h4.5a2.5 2.5 0 0 1 2.5 2.5z"/>',
  stop: '<rect x="8" y="5" width="2.6" height="14" rx="1"/><rect x="13.4" y="5" width="2.6" height="14" rx="1"/>',
  today: '<path d="M4 11.5L12 5l8 6.5V20h-5v-5H9v5H4z"/>',
  book: '<path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3z"/><path d="M5 17a3 3 0 0 1 3-3h11"/>',
  test: '<path d="M9 4h6v3H9zM7 5H5v15h14V5h-2"/><path d="M8.5 13l2.3 2.3L15.5 10.5"/>',
  paper: '<path d="M7 3h7l4 4v14H7z"/><path d="M14 3v4h4M10 12h5M10 16h5"/>',
  eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>',
  marks: '<path d="M4 6h10M4 12h7M4 18h6"/><path d="M14 16l2.5 2.5L21 13"/>',
  formula: '<path d="M18 5H9.5l-3 14M4 12h8M14 12l6 7M20 12l-6 7"/>',
  note: '<path d="M5 4h14v11l-5 5H5z"/><path d="M14 20v-5h5M8.5 9h7M8.5 12.5h4"/>',
  data: '<path d="M12 3v11M8 10l4 4 4-4M5 17v3h14v-3"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  arrow: '<path d="M5 12h13M13 6l6 6-6 6"/>',
  copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a1 1 0 0 1 1-1h9"/>',
  star: '<path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9L12 16.9l-5.2 2.8 1-5.9L3.5 9.7l5.9-.8z"/>',
  lock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  open: '<path d="M14 4h6v6M20 4l-9 9M18 14v6H4V6h6"/>',
  compass: '<circle cx="12" cy="12" r="9"/><path d="M15.5 8.5l-2 5-5 2 2-5z"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5.5l3.5 2"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
};
export const icon = (name, size = 18) => h("span", { class: "ic", "aria-hidden": "true", html: `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round">${P[name] || P.compute}</svg>` });

// ---------- small pieces ----------
let toastTimer;
export function toast(msg) {
  document.querySelectorAll(".toast").forEach(t => t.remove());
  const t = h("div", { class: "toast", role: "status" }, msg);
  document.body.append(t);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.remove(), 2800);
}
export const pill = (text, cls = "", title) => h("span", { class: "pill" + (cls ? " " + cls : ""), title }, text);
export const btn = (text, onclick, cls = "", attrs = {}) => h("button", { type: "button", class: "btn" + (cls ? " " + cls : ""), onclick, ...attrs }, text);
export const bar = (x, label) => h("div", { class: "bar", role: "img", "aria-label": label || `${Math.round(100 * x)}%` }, h("i", { style: { width: `${Math.round(100 * Math.min(1, Math.max(0, x)))}%` } }));
export const empty = text => h("div", { class: "panel empty" }, text);
export const being = (what = "这部分") => empty(`${what}还在编写 Being written`);
// two clicks for anything that cannot be undone
export function armed(label, again, run, cls = "small") {
  let on = false, timer;
  const b = btn(label, () => {
    if (!on) { on = true; b.textContent = again; b.classList.add("armed"); timer = setTimeout(() => { on = false; b.textContent = label; b.classList.remove("armed"); }, 3500); return; }
    clearTimeout(timer);
    run();
  }, cls);
  return b;
}
export async function copyText(text, done = "已复制") {
  let ok = false;
  try { await navigator.clipboard.writeText(text); ok = true; } catch {
    const ta = h("textarea", { class: "sr", "aria-hidden": "true" });
    ta.value = text;
    document.body.append(ta);
    ta.select();
    try { ok = document.execCommand("copy"); } catch { ok = false; }
    ta.remove();
  }
  toast(ok ? done : "浏览器不让复制，请手动选中文字复制。");
  return ok;
}
export const calm = () => !!(window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches);
export const scrollTo = (el, block = "start") => el?.scrollIntoView({ block, behavior: calm() ? "auto" : "smooth" });

// ---------- popover: one at a time, hover or tap ----------
export const Pop = { el: null, pinned: false, timer: null, anchor: null };
export function hidePop() { clearTimeout(Pop.timer); Pop.el?.remove(); Pop.el = null; Pop.pinned = false; Pop.anchor = null; }
export function place(el, rect) {
  const pw = el.offsetWidth, ph = el.offsetHeight;
  el.style.left = Math.min(Math.max(12, rect.left + rect.width / 2 - pw / 2), Math.max(12, window.innerWidth - pw - 12)) + "px";
  let y = rect.bottom + 8;
  if (y + ph > window.innerHeight - 12) y = Math.max(12, rect.top - ph - 8);
  el.style.top = Math.max(12, Math.min(y, window.innerHeight - ph - 12)) + "px";
}
export function showPop(anchor, body, { pin = false, cls = "", label = "" } = {}) {
  hidePop();
  const el = h("div", { class: "pop" + (cls ? " " + cls : ""), role: "dialog", "aria-label": label }, body);
  document.body.append(el);
  place(el, anchor.getBoundingClientRect());
  el.addEventListener("mouseenter", () => clearTimeout(Pop.timer));
  el.addEventListener("mouseleave", () => { if (!Pop.pinned) Pop.timer = setTimeout(hidePop, 200); });
  Pop.el = el; Pop.pinned = pin; Pop.anchor = anchor;
  typeset(el).then(() => { if (Pop.el === el && anchor.isConnected) place(el, anchor.getBoundingClientRect()); });
  return el;
}
export function wirePop() {
  document.addEventListener("click", e => { if (Pop.el && !Pop.el.contains(e.target) && !(Pop.anchor && Pop.anchor.contains(e.target)) && !e.target.closest?.(".term,[data-code],.tchips")) hidePop(); });
  document.addEventListener("keydown", e => { if (e.key === "Escape" && Pop.el) { const a = Pop.anchor; hidePop(); a?.focus?.(); } });
  window.addEventListener("scroll", () => { if (Pop.el && !Pop.pinned) hidePop(); }, { passive: true });
}

// ---------- dialog ----------
export function ask({ title, text, body, ok = "确定", cancel = "取消", danger = false }) {
  return new Promise(resolve => {
    const done = v => { d.close(); d.remove(); resolve(v); };
    const d = h("dialog", { class: "modal" }, h("h2", null, title), text ? h("p", null, text) : null, body,
      h("div", { class: "row end" }, btn(cancel, () => done(false)), btn(ok, () => done(true), danger ? "danger" : "primary")));
    d.addEventListener("cancel", e => { e.preventDefault(); done(false); });
    document.body.append(d);
    d.showModal();
    typeset(d);
  });
}

// ---------- a little confetti for a finished lesson or test ----------
export function celebrate(n = 80, near) {
  if (calm()) return;
  const cv = $("#confetti");
  if (!cv) return;
  const g = cv.getContext("2d"), W = (cv.width = innerWidth), H = (cv.height = innerHeight), cs = getComputedStyle(document.documentElement);
  const cols = ["--accent", "--sun", "--good", "--warn"].map(v => cs.getPropertyValue(v).trim() || "#3355ff");
  let ox = W / 2, oy = H * 0.35;
  if (near) { const r = near.getBoundingClientRect(); ox = r.left + r.width / 2; oy = r.top + 20; }
  const ps = Array.from({ length: n }, () => ({ x: ox, y: oy, vx: (Math.random() - 0.5) * 12, vy: -Math.random() * 11 - 3, r: Math.random() * 6 + 4, a: Math.random() * 6, va: (Math.random() - 0.5) * 0.4, c: cols[Math.floor(Math.random() * cols.length)] }));
  let t = 0;
  (function frame() {
    g.clearRect(0, 0, W, H);
    for (const p of ps) { p.vy += 0.35; p.x += p.vx; p.y += p.vy; p.a += p.va; g.save(); g.translate(p.x, p.y); g.rotate(p.a); g.fillStyle = p.c; g.fillRect(-p.r / 2, -p.r / 4, p.r, p.r / 2); g.restore(); }
    if (++t < 90) requestAnimationFrame(frame); else g.clearRect(0, 0, W, H);
  })();
}
