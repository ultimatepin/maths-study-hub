/* Technical terms: [[en|zh]] marks and the glossary words of the lesson's chapter open a definition in both languages. */
import { h, line, showPop, hidePop, Pop, $ } from "./core.js";
import { Data } from "./data.js";
import { href, go } from "./router.js";
import { plain } from "./util.js";

const norm = t => String(t).toLowerCase().replace(/[^a-z0-9\u3400-\u9fff]+/g, " ").trim();
const root = t => norm(t).replace(/(?:es|s)$/, "");
export const Terms = { course: null, byKey: new Map(), seen: new Set(), re: null, han: null };

export function useTerms(c, chapter = null) {
  Terms.course = c; Terms.byKey = new Map(); Terms.seen = new Set(); Terms.re = Terms.han = null;
  const en = [], zh = [];
  for (const g of c?.glossary || []) {
    for (const name of [g.term, ...(Array.isArray(g.aliases) ? g.aliases : [])]) if (name) { Terms.byKey.set(norm(name), g); if (!Terms.byKey.has(root(name))) Terms.byKey.set(root(name), g); }
    if (g.zh && !Terms.byKey.has(norm(g.zh))) Terms.byKey.set(norm(g.zh), g);
    if (chapter && g.chapter !== chapter) continue;
    for (const name of [g.term, ...(Array.isArray(g.aliases) ? g.aliases : [])]) if (/^[A-Za-z][A-Za-z -]{3,}$/.test(name || "")) en.push(name);
    if (/^[\u3400-\u9fff]{3,}$/.test(g.zh || "")) zh.push(g.zh);
  }
  const alt = xs => [...new Set(xs)].sort((a, b) => b.length - a.length).map(x => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/[\s-]+/g, "[\\s-]+")).join("|");
  if (en.length) Terms.re = new RegExp(`\\b(?:${alt(en)})(?:s|es)?\\b`, "gi");
  if (zh.length) Terms.han = new RegExp(`(?:${alt(zh)})`, "g");
}
export const findTerm = text => Terms.byKey.get(norm(text)) || Terms.byKey.get(root(text)) || null;

// the first time a glossary word appears in a lesson it becomes tappable
export function linkTerms(el) {
  if (!Terms.course) return el;
  el.querySelectorAll?.(".term").forEach(t => { const g = findTerm(t.dataset.t) || findTerm(t.dataset.zh); if (g) Terms.seen.add(g); });
  const skip = ".mi,.dm,code,pre,a,button,.term,mjx-container,h1,h2,h3,h4,summary,.no-terms,svg";
  for (const re of [Terms.re, Terms.han]) {
    if (!re) continue;
    const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, { acceptNode: n => (n.parentElement?.closest(skip) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT) });
    const nodes = [];
    while (walk.nextNode()) nodes.push(walk.currentNode);
    for (const node of nodes) {
      const hits = [...node.data.matchAll(re)];
      for (let k = hits.length - 1; k >= 0; k--) {
        const m = hits[k], g = findTerm(m[0]);
        if (!g || Terms.seen.has(g) || hits.slice(0, k).some(x => findTerm(x[0]) === g)) continue;
        Terms.seen.add(g);
        const tail = node.splitText(m.index);
        tail.splitText(m[0].length);
        const span = h("span", { class: "term", tabindex: "0", role: "button", "data-t": g.term, "data-zh": g.zh || "" });
        tail.replaceWith(span);
        span.append(tail);
      }
    }
  }
  return el;
}

export function termCard(en, zh) {
  const g = findTerm(en) || findTerm(zh), c = Terms.course;
  const ch = g && c?.ch[g.chapter], f = g && c?.formulas.find(x => norm(x.name) === norm(g.term));
  return [
    h("div", { class: "tt" }, h("span", { lang: "zh" }, g?.zh || zh), h("span", { class: "zh", lang: "en" }, g?.term || en)),
    g?.def ? h("div", { lang: "en" }, line(g.def)) : null,
    g?.zhdef ? h("div", null, line(g.zhdef)) : null,
    !g?.def && !g?.zhdef ? h("div", { class: "muted" }, "这个词的解释还在编写。") : null,
    f?.tex ? h("div", { class: "fx" }, `$${f.tex}$`) : null,
    ch ? h("div", { class: "small" }, h("span", { class: "muted" }, "出现在 "), h("a", { href: href("c", c.id, ch.id), onclick: () => hidePop() }, `第 ${ch.n} 章 ${ch.zh || ch.title}`)) : null,
  ];
}
export const openTerm = (el, pin) => showPop(el, termCard(el.dataset.t, el.dataset.zh), { pin, label: plain(el.dataset.zh || el.dataset.t) });

export function wireTerms() {
  const at = e => e.target.closest?.(".term");
  document.addEventListener("mouseover", e => { const t = at(e); if (!t || Pop.pinned) return; clearTimeout(Pop.timer); Pop.timer = setTimeout(() => openTerm(t, false), 180); });
  document.addEventListener("mouseout", e => { if (at(e) && !Pop.pinned) { clearTimeout(Pop.timer); Pop.timer = setTimeout(() => { if (!Pop.el || !Pop.el.matches(":hover")) hidePop(); }, 250); } });
  document.addEventListener("click", e => { const t = at(e); if (t) { e.preventDefault(); openTerm(t, true); } });
  document.addEventListener("keydown", e => { const t = at(e); if (t && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); openTerm(t, true); } });
}

// names of concepts, wherever they are taught (a lesson of another subject, or a foundation card)
export function conceptName(id, c = null) {
  const k = c?.concepts[id] || Object.values(Data.course).map(x => x.concepts[id]).find(Boolean);
  if (k) return k.zh || k.name;
  const f = (Data.foundations || []).find(x => x.concepts.includes(id));
  return f ? f.zh || f.title : id.split(".").pop().replace(/-/g, " ");
}
export function whereTaught(id, c = null) {
  for (const x of [c, ...Object.values(Data.course)].filter(Boolean)) { const l = x.lessons[x.teacherOf[id]]; if (l) return { lesson: l, course: x }; }
  return null;
}
export const openConcept = (id, c) => { const t = whereTaught(id, c); if (t?.lesson.ready) { go(href("l", t.lesson.id)); return true; } const f = (Data.foundations || []).find(x => x.concepts.includes(id)); if (f) { go(href("f", f.id)); return true; } return false; };
export const $main = () => $("#main");
