/* Notes on highlighted text (from the EE2 hub). A note is anchored to one lesson block (data-bi) by its exact text plus
   up to 32 characters on either side, so it finds its place again when the lesson is drawn again. */
import { h, put, btn, md, typeset, toast, scrollTo, armed, place, hidePop, empty } from "./core.js";
import { Store } from "./store.js";
import { Data, loadCourses } from "./data.js";
import { href, go, refresh, onLeave } from "./router.js";
import { agoZh, newId } from "./util.js";

const CTX = 32;
export const Notes = { view: null, observer: null, dirty: new Set(), timer: null, sel: null, focus: null, pending: null, btn: null, pop: null, popTimer: null, pinned: false, editing: false };

const mathText = el => ((el.querySelector("mjx-assistive-mml") || {}).textContent || "[式]").replace(/\s+/g, " ").trim();
// plain text of a block in reading order; each typeset formula counts as one unit
function model(root) {
  const parts = [];
  let text = "";
  (function walk(node) {
    for (let n = node.firstChild; n; n = n.nextSibling) {
      if (n.nodeType === 3) { parts.push({ node: n, start: text.length, len: n.data.length }); text += n.data; } else if (n.nodeType === 1) {
        if (n.matches("mjx-container")) { const t = mathText(n); parts.push({ node: n, start: text.length, len: t.length, math: true }); text += t; } else if (!n.matches("button, textarea, input, select, svg, canvas")) walk(n);
      }
    }
  })(root);
  return { text, parts };
}
function offset(m, container, off, isEnd) {
  for (const p of m.parts) if (p.math ? p.node.contains(container) : p.node === container) return p.start + (p.math ? (isEnd ? p.len : 0) : Math.min(off, p.len));
  const probe = document.createRange();
  try { probe.setStart(container, off); } catch { return isEnd ? m.text.length : 0; }
  for (const p of m.parts) { const r = document.createRange(); r.selectNode(p.node); if (probe.compareBoundaryPoints(Range.START_TO_START, r) <= 0) return p.start; }
  return m.text.length;
}
function locate(m, n) {
  let best = -1, score = -1;
  for (let i = m.text.indexOf(n.quote); n.quote && i >= 0; i = m.text.indexOf(n.quote, i + 1)) {
    const pre = m.text.slice(0, i), suf = m.text.slice(i + n.quote.length);
    let a = 0, b = 0;
    while (a < n.prefix.length && pre[pre.length - 1 - a] === n.prefix[n.prefix.length - 1 - a]) a++;
    while (b < n.suffix.length && suf[b] === n.suffix[b]) b++;
    if (a + b > score) { score = a + b; best = i; }
  }
  return best;
}
function wrap(m, s, e, id) {
  for (const p of m.parts) {
    const ps = p.start, pe = p.start + p.len;
    if (pe <= s || ps >= e) continue;
    if (p.math) { p.node.classList.add("note-hl"); p.node.dataset.note = id; continue; }
    const a = Math.max(s, ps) - ps, b = Math.min(e, pe) - ps;
    if (!p.node.data.slice(a, b).trim()) continue;
    let node = p.node;
    if (b < node.data.length) node.splitText(b);
    if (a > 0) node = node.splitText(a);
    const mk = h("mark", { class: "note-hl", "data-note": id, tabindex: "0" });
    node.parentNode.insertBefore(mk, node);
    mk.append(node);
  }
}
export function notesApply(root) {
  const v = Notes.view;
  if (!v || !root?.isConnected) return;
  for (const n of Store.notes(v.sid)) {
    if (v.content.querySelector(`[data-note="${n.id}"]`)) continue;
    const blk = v.content.querySelector(`[data-bi="${n.bi}"]`);
    if (!blk || !(root === blk || root.contains(blk) || blk.contains(root))) continue;
    const m = model(blk), i = locate(m, n);
    if (i >= 0) wrap(m, i, i + n.quote.length, n.id);
  }
  Notes.observer?.takeRecords();
  const id = Notes.focus, mk = id && v.content.querySelector(`[data-note="${id}"]`);
  if (mk) { Notes.focus = null; setTimeout(() => { scrollTo(mk, "center"); flash(id); }, 200); }
}
function flash(id) { const els = document.querySelectorAll(`[data-note="${id}"]`); els.forEach(e => e.classList.add("flash")); setTimeout(() => els.forEach(e => e.classList.remove("flash")), 1600); }
export function notesWatch(content, { sid, cid }) {
  Notes.observer?.disconnect();
  Notes.view = { content, sid, cid };
  Notes.observer = new MutationObserver(recs => {
    for (const r of recs) { const b = r.target.closest?.("[data-bi]"); if (b) Notes.dirty.add(b); }
    clearTimeout(Notes.timer);
    Notes.timer = setTimeout(() => { const bs = [...Notes.dirty]; Notes.dirty.clear(); bs.forEach(b => notesApply(b)); }, 350);
  });
  Notes.observer.observe(content, { childList: true, subtree: true });
  onLeave(() => { Notes.observer?.disconnect(); Notes.view = null; hideNote(true); hideAdd(); });
}

function selection() {
  const v = Notes.view, sel = window.getSelection();
  if (!v || !v.content.isConnected || !sel || sel.isCollapsed || !sel.rangeCount) return null;
  const r = sel.getRangeAt(0), blockOf = n => (n.nodeType === 1 ? n : n.parentElement)?.closest("[data-bi]"), blk = blockOf(r.startContainer);
  if (!blk || blk !== blockOf(r.endContainer) || !v.content.contains(blk)) return null;
  const m = model(blk);
  let s = offset(m, r.startContainer, r.startOffset, false), e = offset(m, r.endContainer, r.endOffset, true);
  while (s < e && /\s/.test(m.text[s])) s++;
  while (e > s && /\s/.test(m.text[e - 1])) e--;
  if (e <= s || e - s > 2000) return null;
  return { bi: +blk.dataset.bi, quote: m.text.slice(s, e), prefix: m.text.slice(Math.max(0, s - CTX), s), suffix: m.text.slice(e, e + CTX), rect: r.getBoundingClientRect() };
}
function showAdd(rect) {
  if (!Notes.btn) { Notes.btn = h("button", { type: "button", class: "note-add", onmousedown: e => e.preventDefault(), onclick: () => editor({ rect: Notes.btn.getBoundingClientRect(), pending: Notes.pending }) }, "+ 记笔记"); document.body.append(Notes.btn); }
  const b = Notes.btn, bw = b.offsetWidth, bh = b.offsetHeight;
  let y = rect.bottom + 8;
  if (y + bh > window.innerHeight - 8) y = rect.top - bh - 8;
  b.style.left = Math.min(Math.max(8, rect.right - bw / 2), window.innerWidth - bw - 8) + "px";
  b.style.top = Math.max(8, y) + "px";
}
const hideAdd = () => { Notes.btn?.remove(); Notes.btn = null; };
function showIn(pop, rect) {
  document.body.append(pop);
  place(pop, rect);
  pop.addEventListener("mouseenter", () => clearTimeout(Notes.popTimer));
  pop.addEventListener("mouseleave", () => { if (!Notes.pinned && !Notes.editing) Notes.popTimer = setTimeout(() => hideNote(), 200); });
  Notes.pop = pop;
}
export function hideNote(force = false) {
  if (Notes.editing && !force) return;
  clearTimeout(Notes.popTimer);
  Notes.pop?.remove();
  Notes.pop = null; Notes.pinned = false; Notes.editing = false;
}
function showNote(id, anchor, pin = false) {
  const n = Store.data.notes[id];
  if (!n || n.deleted || Notes.editing) return;
  hideNote(); hidePop();
  const body = h("div", { class: "prose", html: md(n.text) });
  showIn(h("div", { class: "pop note-pop", role: "dialog", "aria-label": "笔记" }, h("div", { class: "row between" }, h("span", { class: "label" }, "笔记"), h("span", { class: "meta" }, agoZh(n.at))), body,
    h("div", { class: "row" }, btn("改", () => editor({ rect: anchor.getBoundingClientRect(), note: n }), "small"), delBtn(id))), anchor.getBoundingClientRect());
  Notes.pinned = pin;
  typeset(body);
}
function editor({ rect, note, pending }) {
  const v = Notes.view;
  if (!note && (!pending || !v)) return;
  hideAdd(); hideNote(true); hidePop();
  const ta = h("textarea", { placeholder: "写下你的想法。式子写在 $…$ 里。", "aria-label": "笔记内容", maxlength: "4000" });
  ta.value = note ? note.text : "";
  const save = () => {
    const text = ta.value.trim();
    if (!text) { ta.focus(); return; }
    if (note) Store.setNote({ ...note, text });
    else {
      Store.setNote({ id: newId("n"), cid: v.cid, sid: v.sid, bi: pending.bi, quote: pending.quote, prefix: pending.prefix, suffix: pending.suffix, text, created: Date.now() });
      window.getSelection()?.removeAllRanges();
      notesApply(v.content);
      toast("记下了。点标黄的地方可以再看。");
    }
    hideNote(true);
    Store.emit();
    if (!Notes.view) refresh();
  };
  ta.addEventListener("keydown", e => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); save(); } else if (e.key === "Escape") { e.stopPropagation(); hideNote(true); } });
  showIn(h("div", { class: "pop note-pop", role: "dialog", "aria-label": note ? "改笔记" : "新笔记" }, h("div", { class: "label" }, note ? "改笔记" : "新笔记"), h("div", { class: "note-quote" }, (note ? note.quote : pending.quote).slice(0, 280)), ta,
    h("div", { class: "row between" }, h("span", { class: "meta" }, "Ctrl+Enter 保存"), h("div", { class: "row" }, btn("取消", () => hideNote(true), "small"), btn("保存", save, "small primary")))), rect);
  Notes.editing = true; Notes.pinned = true;
  ta.focus();
}
const delBtn = id => armed("删除", "再点一次删除", () => {
  Store.dropNote(id);
  const parents = new Set();
  document.querySelectorAll(`mark[data-note="${id}"]`).forEach(m => { parents.add(m.parentNode); m.replaceWith(...m.childNodes); });
  parents.forEach(p => p.normalize());
  document.querySelectorAll(`mjx-container[data-note="${id}"]`).forEach(m => { m.classList.remove("note-hl"); delete m.dataset.note; });
  hideNote(true);
  Store.emit();
  toast("笔记删掉了。");
  if (!Notes.view) refresh();
});

export function wireNotes() {
  const target = e => (e.target.closest?.(".term") ? null : e.target.closest?.("[data-note]"));
  document.addEventListener("selectionchange", () => {
    clearTimeout(Notes.sel);
    Notes.sel = setTimeout(() => { if (Notes.editing) return; const p = selection(); if (!p) { hideAdd(); return; } Notes.pending = p; showAdd(p.rect); }, 250);
  });
  document.addEventListener("mouseover", e => { const t = target(e); if (!t || Notes.pinned || Notes.editing) return; clearTimeout(Notes.popTimer); Notes.popTimer = setTimeout(() => showNote(t.dataset.note, t), 180); });
  document.addEventListener("mouseout", e => { if (target(e) && !Notes.pinned && !Notes.editing) { clearTimeout(Notes.popTimer); Notes.popTimer = setTimeout(() => { if (!Notes.pop || !Notes.pop.matches(":hover")) hideNote(); }, 250); } });
  document.addEventListener("click", e => { const t = target(e); if (t && window.getSelection()?.isCollapsed !== false) { showNote(t.dataset.note, t, true); return; } if (Notes.pop && !Notes.pop.contains(e.target) && !Notes.editing) hideNote(); });
  document.addEventListener("keydown", e => {
    if (e.key === "Escape" && Notes.pop && !Notes.editing) hideNote();
    const t = e.target.closest?.("mark[data-note]");
    if (t && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); showNote(t.dataset.note, t, true); }
  });
  window.addEventListener("scroll", () => { if (Notes.pop && !Notes.pinned && !Notes.editing) hideNote(); if (Notes.btn) { const p = selection(); if (p) { Notes.pending = p; showAdd(p.rect); } else hideAdd(); } }, { passive: true });
}

// ---------- the notes page ----------
export async function viewNotes() {
  await loadCourses();
  const all = Store.notes(), box = h("div", { class: "stack mid" });
  const search = h("input", { type: "search", class: "search", placeholder: "搜索笔记", "aria-label": "搜索笔记", oninput: () => draw() });
  const card = n => {
    const l = Data.course[n.cid]?.lessons[n.sid];
    const edit = btn("改", () => editor({ rect: edit.getBoundingClientRect(), note: n }), "small");
    return h("div", { class: "note-card" }, h("div", { class: "note-quote" }, n.quote.length > 280 ? n.quote.slice(0, 280) + "…" : n.quote), h("div", { class: "prose", html: md(n.text) }),
      h("div", { class: "row between" }, h("span", { class: "meta" }, agoZh(n.at)), h("div", { class: "row" }, l?.ready ? btn("回到原文", () => { Notes.focus = n.id; go(href("l", n.sid)); }, "small") : null, edit, delBtn(n.id))));
  };
  const draw = () => {
    const q = search.value.trim().toLowerCase(), hits = all.filter(n => !q || `${n.text} ${n.quote}`.toLowerCase().includes(q));
    if (!all.length) { put(box, empty("还没有笔记。在课里选中一段文字，就会出现“+ 记笔记”。")); return; }
    if (!hits.length) { put(box, empty("没有找到。")); return; }
    put(box, Data.courses.filter(m => hits.some(n => n.cid === m.id)).map(m => {
      const c = Data.course[m.id], order = c?.order || [], by = {};
      hits.filter(n => n.cid === m.id).forEach(n => (by[n.sid] ||= []).push(n));
      return h("section", { class: "stack cc", style: { "--h": String(m.hue) } }, h("h2", null, m.zh), Object.keys(by).sort((a, b) => order.indexOf(a) - order.indexOf(b)).map(sid => h("div", { class: "panel" }, h("div", { class: "pad strong", style: { paddingBottom: "0" } }, c?.lessons[sid]?.zh || c?.lessons[sid]?.title || sid), by[sid].sort((a, b) => a.bi - b.bi || (a.created || 0) - (b.created || 0)).map(card))));
    }));
    typeset(box);
  };
  draw();
  return { title: "笔记", el: h("div", { class: "wrap" }, h("div", { class: "section-head" }, h("h1", null, "笔记", h("span", { class: "en" }, "Notes")), h("span", { class: "muted" }, `${all.length} 条 · 在课里选中文字就能记`)), all.length ? search : null, box) };
}
