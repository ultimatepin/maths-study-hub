/* Courses: the three subjects, one subject (chapters grouped by exam component), one chapter (opening, lessons, concept
   map, summary sheet, unit test). */
import { pct, agoZh, asList, plain } from "./util.js";
import { h, S, put, btn, pill, icon, bar, line, prose, typeset, being, empty } from "./core.js";
import { Data, loadCourse, loadCourses, loadBank, loadPapers, loadFoundations, componentName } from "./data.js";
import { Store } from "./store.js";
import { href } from "./router.js";
import { chapterReadiness, componentReadiness, courseReadiness, courseProgress, conceptState, label, nextLesson, STATE_ZH, STATE_PILL } from "./readiness.js";
import { shapePill, BEYOND } from "./lesson.js";
import { unitRow, startRevision, KIND_NAME } from "./tests.js";
import { conceptName, openConcept, whereTaught, useTerms, linkTerms } from "./terms.js";

export const readyPill = s => { const [t, c] = label(s); return pill(t, c); };
const hue = m => ({ "--h": String(m.hue) });

export async function viewCourses() {
  await loadCourses();
  return { title: "课程", el: h("div", { class: "wrap" }, h("h1", null, "课程", h("span", { class: "en" }, "Courses")), Data.courses.map(m => {
    const c = Data.course[m.id], p = c && courseProgress(c), r = c && courseReadiness(c), n = c && nextLesson(c);
    return h("section", { class: "panel pad stack cc", style: { ...hue(m), borderLeft: "6px solid var(--cc)" } },
      h("div", { class: "row between" }, h("div", { class: "course-head" }, h("span", { class: "code" }, m.code || ""), h("h2", null, h("a", { href: href("c", m.id), style: { color: "inherit", textDecoration: "none" } }, m.zh, h("span", { class: "en" }, m.name)))), r ? readyPill(r.score) : null),
      h("div", { class: "muted small" }, `${m.chapters.length} 章 · ${m.components.map(k => `${k.zh || k.name} ${k.code || ""}`).join("、")}`),
      c ? bar(r.score) : null,
      h("div", { class: "row" }, h("a", { class: "btn small", href: href("c", m.id) }, "看章节"), n ? h("a", { class: "btn small primary", href: href("l", n.id) }, `继续：${n.zh || n.title}`) : null, p ? h("span", { class: "muted small tnum" }, `学完 ${p.done} 课，写好 ${p.ready} 课，共 ${p.total} 课`) : null));
  })) };
}

export async function viewCourse(cid) {
  const c = await loadCourse(cid);
  if (!c) return { title: "课程", el: h("div", { class: "wrap" }, empty("没有这个科目。"), h("div", null, h("a", { class: "btn", href: "#/courses" }, "回到课程"))) };
  const p = courseProgress(c), n = nextLesson(c), m = c.meta;
  // chapters that serve the same papers stand together
  const groups = new Map();
  for (const ch of c.chapters) { const k = ch.component.join("+") || "-"; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(ch); }
  const heading = k => { const ids = k.split("+"); return ids.length > 1 ? `${ids.map(id => componentName(cid, id)).join(" 和 ")} 都考` : componentName(cid, ids[0]); };
  return { title: m.zh, el: h("div", { class: "wrap cc", style: hue(m) },
    h("div", { class: "row between" }, h("div", { class: "course-head" }, h("span", { class: "code" }, m.code || ""), h("h1", null, m.zh, h("span", { class: "en" }, m.name))), n ? h("a", { class: "btn primary", href: href("l", n.id) }, `继续：${n.zh || n.title}`) : null),
    h("div", { class: "muted small tnum" }, `学完 ${p.done} 课 · 写好 ${p.ready} 课 · 共 ${p.total} 课`),
    h("section", { class: "panel pad stack" }, h("div", { class: "section-head" }, h("h2", null, "准备程度", h("span", { class: "en" }, "Readiness")), h("span", { class: "muted small" }, "按每一章的测试、复习、模拟卷和真题算")),
      m.components.map(k => { const r = componentReadiness(c, k.id); return h("div", { class: "comp-row" }, h("span", null, h("b", null, k.zh || k.name), h("span", { class: "muted small" }, ` ${k.code || ""}`)), bar(r.score), h("span", { class: "tnum" }, pct(r.score)), readyPill(r.score)); }),
      (() => { const r = courseReadiness(c); return r.live < r.of ? h("div", { class: "muted small" }, `先按已经写好的 ${r.live} 章算，全科共 ${r.of} 章。`) : null; })()),
    [...groups].map(([k, chs]) => h("section", { class: "stack" }, h("h2", null, heading(k), h("span", { class: "en" }, k.replace(/\+/g, " & "))), h("div", { class: "panel ch-list" }, chs.map(ch => chapterRow(c, ch))))),
    h("div", { class: "row" }, h("a", { class: "btn small", href: href("tests", cid) }, "练习与测试 Tests"), h("a", { class: "btn small", href: href("ref", cid) }, "公式与术语 Formulas"), h("a", { class: "btn small", href: "#/papers" }, "真题 Past papers"))) };
}
function chapterRow(c, ch) {
  const r = chapterReadiness(c, ch.id), ls = ch.lessons.map(id => c.lessons[id]), ready = ls.filter(l => l.ready).length, done = ls.filter(l => l.ready && Store.lesson(l.id) === "done").length;
  return h("a", { class: "ch-item", href: href("c", c.id, ch.id) }, h("span", { class: "ch-n" }, ch.n ?? "·"),
    h("span", null, h("div", { class: "ch-t" }, ch.zh || ch.title, h("span", { class: "muted small", lang: "en" }, ch.zh ? `  ${ch.title}` : "")), h("div", { class: "ch-s tnum" }, ready ? `${done} / ${ready} 课${ready < (ls.length || ch.total) ? `（共 ${ls.length || ch.total}）` : ""}` : `还在编写，共 ${ls.length || ch.total || 0} 课`, r.due ? " · 该复习了" : "")),
    bar(r.score), ready || r.tested ? readyPill(r.score) : pill("编写中"));
}

export async function viewChapter(cid, id) {
  const [c, bank, papers] = await Promise.all([loadCourse(cid), loadBank(cid), loadPapers(), loadFoundations()]);
  const ch = c?.ch[id];
  if (!ch) return { title: "章节", el: h("div", { class: "wrap" }, empty("没有这一章。"), h("div", null, h("a", { class: "btn", href: cid ? href("c", cid) : "#/courses" }, "回到课程"))) };
  useTerms(c, id);
  const r = chapterReadiness(c, id), ls = ch.lessons.map(x => c.lessons[x]), n = bank.chapters[id]?.length || 0, k = c.chapters.indexOf(ch), prev = c.chapters[k - 1], next = c.chapters[k + 1];
  const pp = papers.filter(p => p.course === cid && p.ready && p.chapters.includes(id)).length, fs = c.formulas.filter(f => f.chapter === id), running = asList(ch.running).filter(x => x && typeof x === "object");
  const opening = ch.answers || ch.follows || ch.why ? h("section", { class: "panel opening" }, h("dl", null, ch.answers ? h("div", null, h("dt", null, "这一章回答什么"), h("dd", { class: "lead" }, line(ch.answers, "div"))) : null, ch.follows ? h("div", null, h("dt", null, "它怎么长出来"), h("dd", null, line(ch.follows, "div"))) : null, ch.why ? h("div", null, h("dt", null, "为什么值得学"), h("dd", null, line(ch.why, "div"))) : null,
    running.length ? h("div", null, h("dt", null, "贯穿全章的例子"), h("dd", null, running.map(x => h("div", null, h("b", null, line(x.name || "")), " ", typeof x.data === "string" ? line(x.data) : facts(x.data), x.use ? h("span", { class: "muted" }, "（", line(x.use), "）") : null)))) : null)) : being("这一章的介绍");
  const el = h("div", { class: "wrap cc", style: hue(c.meta) },
    h("nav", { class: "crumb", "aria-label": "位置" }, h("a", { href: href("c", cid) }, c.meta.zh), "›", h("span", null, `第 ${ch.n} 章`)),
    h("div", { class: "row between" }, h("h1", null, ch.zh || ch.title, h("span", { class: "en" }, ch.zh ? ch.title : "")), h("span", { class: "row tight" }, ch.component.map(x => pill(`${componentName(cid, x)}`)), ch.beyond ? pill(BEYOND, "warn") : null, readyPill(r.score))),
    h("div", { class: "row small muted" }, bar(r.score), h("span", { class: "tnum" }, pct(r.score)), h("span", null, r.n ? `${r.n} 次结果，最近一次在${agoZh(r.last)}${r.due ? "，该复习了" : ""}` : `还没有测试，先按课里的题估计`)),
    opening,
    h("section", { class: "stack" }, h("h2", null, "课", h("span", { class: "en" }, "Lessons")), ls.length ? h("div", { class: "panel slist" }, ls.map((l, i) => lessonRow(c, l, i)), n ? unitRow(c, ch, r, n) : null) : being("这一章的课")),
    h("section", { class: "stack" }, h("div", { class: "section-head" }, h("h2", null, "概念图", h("span", { class: "en" }, "Concept map")), h("span", { class: "muted small" }, "从左往右读；点一个概念，就打开讲它的那一课")), conceptMap(c, id)),
    ch.summary || fs.length ? h("section", { class: "stack" }, h("h2", null, "一页总结", h("span", { class: "en" }, "Summary")), ch.summary ? h("details", { class: "panel pad", ontoggle: e => e.target.open && typeset(e.target) }, h("summary", { class: "strong" }, "展开这一章的总结"), h("div", { style: { marginTop: "10px" } }, linkTerms(prose(summaryText(ch.summary))))) : null, fs.length ? h("div", { class: "panel" }, fs.map(formulaRow)) : null) : null,
    h("div", { class: "row" }, n ? btn("复习这一章", () => startRevision(cid, [id], 10)) : null, pp ? h("a", { class: "btn", href: href("topic", cid, id) }, "这一章的真题") : null),
    history(c, id),
    h("div", { class: "lesson-foot" }, prev ? h("a", { class: "btn", href: href("c", cid, prev.id) }, `← 第 ${prev.n} 章 ${prev.zh || prev.title}`) : h("span"), next ? h("a", { class: "btn", href: href("c", cid, next.id) }, `第 ${next.n} 章 ${next.zh || next.title} →`) : null));
  return { title: ch.zh || ch.title, el };
}
// a running example given as data: unit: ms · group a: 12, 14, 18
const tidy = t => String(t).replace(/<=/g, "≤").replace(/>=/g, "≥");
const facts = d => (d && typeof d === "object" ? h("span", { class: "muted" }, Object.entries(d).map(([k, v]) => `${k.replace(/_/g, " ")}: ${Array.isArray(v) ? v.map(tidy).join(", ") : v && typeof v === "object" ? Object.entries(v).map(([a, b]) => `${a.replace(/_/g, " ")} ${Array.isArray(b) ? b.map(tidy).join(", ") : tidy(b)}`).join(", ") : tidy(v)}`).join(" · ")) : "");
// the map writers mark each formula (MF19) or (learn)
const summaryText = s => String(s).replace(/\(MF19\)|（MF19）/g, "**〔MF19 有〕**").replace(/\(learn\)|（learn）/gi, "**〔要背〕**");
export const mfPill = f => (f.mf19 ? pill("MF19 公式表里有", "good", "in the MF19 formula list") : pill("要背", "sun", "learn by heart"));
export const formulaRow = f => h("div", { class: "formula" }, h("div", null, h("div", { class: "strong" }, f.zh || f.name, h("span", { class: "muted small", lang: "en" }, f.zh ? ` ${f.name}` : "")), f.when ? h("div", { class: "muted small" }, line(f.when)) : null), h("div", { class: "fx" }, f.tex ? `$$${f.tex}$$` : ""), mfPill(f));
function lessonRow(c, l, i) {
  const s = Store.lesson(l.id), inner = [h("span", { class: "state " + (s || "") }, s === "done" ? icon("check", 15) : i + 1), h("span", null, h("div", { class: "st" }, l.zh || l.title, h("span", { class: "en", lang: "en" }, l.zh ? `  ${l.title}` : "")), l.ready ? (l.about ? h("div", { class: "ss" }, line(l.about)) : null) : h("div", { class: "ss" }, "还在编写 Being written")), h("span", { class: "pills" }, l.beyond ? pill(BEYOND, "warn") : null, shapePill(l))];
  return l.ready ? h("a", { class: "sitem", href: href("l", l.id) }, inner) : h("div", { class: "sitem off" }, inner);
}
function history(c, id) {
  const list = Object.values(Store.data.tests).filter(t => t.course === c.id && t.per?.[id]).sort((a, b) => b.done - a.done).slice(0, 6);
  return list.length ? h("section", { class: "stack" }, h("h2", null, "这一章的结果"), h("div", { class: "panel" }, list.map(t => h("div", { class: "pcard" }, h("div", null, h("b", { class: "tnum" }, `${t.per[id][0]} / ${t.per[id][1]}`), h("span", { class: "muted small" }, ` ${KIND_NAME[t.kind] || ""} · ${agoZh(t.done)}`)), h("a", { class: "btn small", href: href("review", t.id) }, "回看"))))) : null;
}

// ---------- concept map: one chapter, layered left to right by its prerequisites ----------
function lines(name) {
  if (/[㐀-鿿]/.test(name)) { const out = [name.slice(0, 11), name.slice(11, 22)].filter(Boolean); if (name.length > 22) out[1] = out[1].slice(0, 10) + "…"; return out; }
  const out = [""];
  for (const w of name.split(" ")) { if ((out.at(-1) + " " + w).trim().length > 24 && out.length < 2) out.push(w); else out[out.length - 1] = (out.at(-1) + " " + w).trim(); }
  return out.map(t => (t.length > 27 ? t.slice(0, 26) + "…" : t));
}
const short = (t, n) => (t.length > n ? t.slice(0, n - 1) + "…" : t);
export function conceptMap(c, chId) {
  const nodes = c.conceptsIn(chId);
  if (!nodes.length) return being("概念图");
  const all = new Set(nodes.map(k => k.id)), layer = {}, outside = [];
  const depth = (id, seen = new Set()) => { if (layer[id] !== undefined) return layer[id]; if (seen.has(id)) return 0; seen.add(id); const ps = c.concepts[id].needs.filter(n => all.has(n)); return (layer[id] = ps.length ? Math.max(...ps.map(p => depth(p, seen))) + 1 : 0); };
  nodes.forEach(k => { depth(k.id); k.needs.forEach(n => { if (!all.has(n) && !outside.includes(n)) outside.push(n); }); });
  const order = c.order, place = k => { const i = order.indexOf(c.teacherOf[k.id]); return i < 0 ? 999 : i; }, cols = [];
  nodes.forEach(k => (cols[layer[k.id]] ||= []).push(k));
  const pos = {}, avg = k => { const ps = k.needs.filter(x => pos[x] !== undefined); return ps.length ? ps.reduce((s, x) => s + pos[x], 0) / ps.length : 99; };
  cols.forEach((col, i) => { col.sort((a, b) => (i ? avg(a) - avg(b) : 0) || place(a) - place(b)); col.forEach((k, j) => (pos[k.id] = j)); });
  const W = 184, H = 54, GX = 46, GY = 16, P = 10, rows = Math.max(...cols.map(x => x.length)), w = P * 2 + cols.length * W + (cols.length - 1) * GX, ht = P * 2 + rows * H + (rows - 1) * GY, xy = {};
  cols.forEach((col, i) => { const off = (rows - col.length) * (H + GY) / 2; col.forEach((k, j) => (xy[k.id] = [P + i * (W + GX), P + off + j * (H + GY)])); });
  const fills = { solid: ["var(--good-soft)", "var(--good)"], learning: ["var(--accent-soft)", "var(--accent)"], shaky: ["var(--warn-soft)", "var(--warn)"], new: ["var(--surface)", "var(--line)"] };
  const svg = S("svg", { viewBox: `0 0 ${w} ${ht}`, width: w, height: ht, "aria-label": "概念图", role: "group" });
  for (const k of nodes) for (const n of k.needs) if (xy[n]) { const [x1, y1] = xy[n], [x2, y2] = xy[k.id], a = [x1 + W, y1 + H / 2], b = [x2, y2 + H / 2], m = (a[0] + b[0]) / 2; svg.append(S("path", { d: `M${a[0]},${a[1]} C${m},${a[1]} ${m},${b[1]} ${b[0]},${b[1]}`, fill: "none", stroke: "var(--faint)", "stroke-width": 1.3, opacity: 0.7 })); }
  const info = h("div", { class: "muted small", role: "status", style: { minHeight: "1.6em" } }, "指到一个概念上，这里会写它要用到什么、通向什么。");
  for (const k of nodes) {
    const [x, y] = xy[k.id], st = conceptState(c, k.id).state, t = whereTaught(k.id, c), open = !!t?.lesson.ready;
    const tell = () => { const users = Object.values(c.concepts).filter(u => u.needs.includes(k.id)); put(info, h("b", null, k.zh || k.name), `（${STATE_ZH[st]}）`, k.needs.length ? ` 要用到：${k.needs.map(n => conceptName(n, c)).join("、")}。` : "", users.length ? ` 通向：${users.slice(0, 5).map(u => u.zh || u.name).join("、")}。` : "", open ? "" : " 讲它的那一课还在编写。"); };
    const a = S("a", { href: open ? href("l", t.lesson.id) : null, tabindex: "0", role: open ? null : "img", "aria-label": `${k.zh || ""} ${k.name}，${STATE_ZH[st]}${open ? "" : "，还在编写"}`, style: open ? "cursor:pointer" : "cursor:default" });
    a.append(S("rect", { x, y, width: W, height: H, rx: 10, fill: fills[st][0], stroke: fills[st][1], "stroke-width": 1.6, opacity: open ? 1 : 0.75 }));
    const zh = plain(k.zh || "").replace(/\$/g, ""), en = plain(k.name || "").replace(/\$/g, "");
    if (zh) a.append(S("text", { x: x + 11, y: y + 23, fill: "var(--ink)", "font-size": 13.5, "font-weight": 700, "font-family": "var(--f)" }, short(zh, 12)), S("text", { x: x + 11, y: y + 41, fill: "var(--muted)", "font-size": 11, "font-family": "var(--f)" }, short(en, 29)));
    else lines(en).forEach((t2, i, ls) => a.append(S("text", { x: x + 11, y: y + (ls.length === 1 ? 31 : 23 + i * 17), fill: "var(--ink)", "font-size": 12.5, "font-family": "var(--f)" }, t2)));
    a.addEventListener("mouseenter", tell);
    a.addEventListener("focus", tell);
    if (!open) a.addEventListener("click", tell);
    svg.append(a);
  }
  return h("div", { class: "stack" },
    h("div", { class: "legend" }, ["new", "learning", "shaky", "solid"].map(s => h("span", null, h("i", { style: { background: fills[s][0], borderColor: fills[s][1] } }), STATE_ZH[s]))),
    outside.length ? h("div", { class: "row tight" }, h("span", { class: "label" }, "先要会"), outside.map(id => { const st = conceptState(c, id).state; return h("button", { type: "button", class: "btn small", onclick: () => { if (!openConcept(id, c)) put(info, `${conceptName(id, c)}：这张补习卡还在编写。`); } }, conceptName(id, c), st !== "new" ? pill(STATE_ZH[st], STATE_PILL[st]) : null); })) : null,
    h("div", { class: "panel map-wrap" }, svg), info);
}
