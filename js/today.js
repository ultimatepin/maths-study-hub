/* Today: the one next best step with its reason, where he stopped, readiness, the reading-care meter and what is due.
   No dates, no plan, no streaks. */
import { DAY, pct, agoZh, minsZh } from "./util.js";
import { h, btn, pill, bar } from "./core.js";
import { Data, loadCourses, loadBank, loadPapers, componentName } from "./data.js";
import { Store } from "./store.js";
import { href, go } from "./router.js";
import { chapterReadiness, componentReadiness, courseReadiness, courseProgress, nextLesson, label } from "./readiness.js";
import { startUnit, startRevision, UNIT, KIND_NAME } from "./tests.js";
import { levelMeter, isMisread } from "./reading.js";
import { readyPill } from "./course.js";

// one action, by a fixed order of priority, always with the reason: what is half done → a chapter to test → careful
// reading → a fading or weak chapter → the next lesson
export function nextStep(now = Date.now()) {
  const list = Data.courses.map(m => Data.course[m.id]).filter(Boolean), name = c => c.meta.zh, hue = c => c.meta.hue, d = Store.data;
  const t = d.open;
  if (t && Data.byId[t.course] && now - (t.at || t.started) < 14 * DAY) return { hue: Data.byId[t.course].hue, label: KIND_NAME[t.kind], title: t.title, why: "这份测试还没做完。", btn: "接着做", act: () => go("test") };
  const paper = Object.entries(d.papers).filter(([, p]) => p.open && now - (p.open.at || 0) < 14 * DAY).sort((a, b) => b[1].open.at - a[1].open.at)[0];
  if (paper) { const p = (Data.papers || []).find(x => x.paper === paper[0]); return { hue: Data.byId[p?.course]?.hue, label: "真题 Past paper", title: p ? `${p.code} ${p.series}` : paper[0], why: `${agoZh(paper[1].open.at, now)}开始的，还没做完。`, btn: "接着做", act: () => go(href("paper", paper[0])) }; }
  let half = null;
  for (const c of list) for (const l of Object.values(c.lessons)) { const s = d.progress.lessons[l.id]; if (l.ready && s?.s === "started" && now - s.at < 21 * DAY && (!half || s.at > half.at)) half = { c, l, at: s.at }; }
  if (half) return { hue: hue(half.c), label: name(half.c), title: half.l.zh || half.l.title, why: `${agoZh(half.at, now)}打开的，还没学完。`, btn: "接着学", act: () => go(href("l", half.l.id)) };
  const weak = [];
  for (const c of list) for (const ch of c.chapters) {
    const ls = ch.lessons.map(id => c.lessons[id]).filter(l => l.ready && !l.beyond);
    if (!ls.length || ch.beyond) continue;
    const r = chapterReadiness(c, ch.id, d, now), done = ls.every(l => d.progress.lessons[l.id]?.s === "done"), n = Data.bank[c.id]?.chapters[ch.id]?.length || 0;
    if (done && !r.passed && n >= UNIT.size && !(r.tested && r.days < 1)) return { hue: hue(c), label: name(c), title: `${ch.zh || ch.title}：单元测试`, why: "这一章的课都学完了，测一下哪些真的记住了。", btn: "开始单元测试", act: () => startUnit(c.id, ch.id) };
    if (n && (r.due || (r.tested && r.score < 0.5))) weak.push({ c, ch, r });
  }
  const last = d.reading.log.slice(-10);
  if (last.length >= 6 && last.filter(isMisread).length >= 3 && now - (Store.pref("lastDrill", 0)) > DAY) return { hue: 40, label: "读题 Reading", title: "读题训练：五分钟", why: `最近 ${last.length} 题里，有 ${last.filter(isMisread).length} 题是读错或粗心丢的，不是不会。`, btn: "去读题训练", act: () => go("reading") };
  if (weak.length) { const { c, ch, r } = weak.sort((a, b) => a.r.score - b.r.score)[0]; return { hue: hue(c), label: name(c), title: `复习：${ch.zh || ch.title}`, why: r.due ? `最近一次结果是 ${Math.round(r.days)} 天前的，正在慢慢忘（准备程度 ${pct(r.score)}）。` : `准备程度 ${pct(r.score)}，是测过的章里最低的。`, btn: "开始复习 10 题", act: () => startRevision(c.id, [ch.id], 10) }; }
  // the subject he worked on last comes first
  const recent = c => Math.max(0, ...c.order.map(id => d.progress.lessons[id]?.seen || d.progress.lessons[id]?.at || 0));
  for (const c of [...list].sort((a, b) => recent(b) - recent(a))) { const l = nextLesson(c, d); if (l) return { hue: hue(c), label: name(c), title: l.zh || l.title, why: recent(c) ? "接着往下的下一课。" : "从这里开始。", btn: "打开这一课", act: () => go(href("l", l.id)) }; }
  return null;
}

export async function viewToday() {
  await Promise.all([loadCourses(), loadPapers()]);
  await Promise.all(Data.courses.map(m => loadBank(m.id)));
  const list = Data.courses.map(m => Data.course[m.id]).filter(Boolean), s = nextStep();
  const due = list.flatMap(c => c.chapters.map(ch => ({ c, ch, r: chapterReadiness(c, ch.id) }))).filter(x => x.r.due || (x.r.tested && x.r.score < 0.5)).sort((a, b) => a.r.score - b.r.score);
  const cards = list.map(c => {
    const l = nextLesson(c), p = courseProgress(c), ch = l && c.ch[l.chapter];
    return h("a", { class: "next-card cc", style: { "--h": String(c.meta.hue) }, href: l ? href("l", l.id) : href("c", c.id) }, h("span", { class: "code" }, c.meta.zh), h("span", { class: "t" }, l ? l.zh || l.title : p.ready ? "写好的课都学完了" : "课还在编写"), h("span", { class: "muted small" }, l ? `第 ${ch?.n} 章 ${ch?.zh || ch?.title || ""}` : "先看看章节和概念图"), h("span", { class: "foot" }, h("span", { class: "tnum" }, `${p.done} / ${p.ready || p.total} 课`), l?.minutes ? h("span", null, minsZh(l.minutes)) : h("span")));
  });
  return { title: "今天", el: h("div", { class: "wrap" },
    h("h1", null, "今天", h("span", { class: "en" }, "Today")),
    s ? h("section", { class: "panel next-step cc", style: { "--h": String(s.hue ?? 228) } }, h("div", { class: "row between" }, h("span", { class: "label" }, "下一步最值得做的事 Next best step"), pill(s.label)), h("h2", null, s.title), h("div", { class: "muted" }, s.why), h("div", null, btn(s.btn, s.act, "primary"))) : h("section", { class: "panel next-step" }, h("h2", null, "内容还在编写"), h("div", { class: "muted" }, "写好的课会出现在这里。")),
    h("div", { class: "grid2" },
      h("div", { class: "stack big" },
        list.length ? h("section", { class: "stack" }, h("h2", null, "接着学", h("span", { class: "en" }, "Continue")), h("div", { class: "grid-cards" }, cards)) : null,
        list.length ? h("section", { class: "stack" }, h("div", { class: "section-head" }, h("h2", null, "三科的准备程度", h("span", { class: "en" }, "Readiness"))), h("div", { class: "panel" }, list.map(c => { const r = courseReadiness(c); return h("div", { class: "subj cc", style: { "--h": String(c.meta.hue) } }, h("div", { class: "row between" }, h("a", { href: href("c", c.id), style: { color: "inherit", textDecoration: "none" } }, h("b", null, c.meta.zh)), readyPill(r.score)), c.meta.components.length > 1 ? c.meta.components.map(k => { const x = componentReadiness(c, k.id); return h("div", { class: "comp-row" }, h("span", null, componentName(c.id, k.id)), bar(x.score), h("span", { class: "tnum" }, pct(x.score)), h("span", { class: "muted small" }, label(x.score)[0].split(" ")[0])); }) : h("div", { class: "comp-row" }, h("span", null, c.meta.components[0] ? componentName(c.id, c.meta.components[0].id) : "全科"), bar(r.score), h("span", { class: "tnum" }, pct(r.score)), h("span"))); }))) : null),
      h("div", { class: "stack big" },
        h("section", { class: "stack" }, h("div", { class: "section-head" }, h("h2", null, "读题", h("span", { class: "en" }, "Reading care")), h("a", { href: "#/reading", class: "small" }, "看详细")), h("div", { class: "panel" }, levelMeter())),
        h("section", { class: "stack" }, h("h2", null, "该复习的章", h("span", { class: "en" }, "Due")), h("div", { class: "panel" }, due.length ? due.slice(0, 6).map(({ c, ch, r }) => h("div", { class: "alert cc", style: { "--h": String(c.meta.hue) } }, h("span", { class: "stripe" }), h("div", null, h("a", { href: href("c", c.id, ch.id), style: { color: "inherit", textDecoration: "none" } }, h("b", null, ch.zh || ch.title)), h("div", { class: "muted small" }, `${c.meta.zh} · ${pct(r.score)}${r.due ? ` · ${agoZh(r.last)}测的` : ""}`)), btn("复习", () => startRevision(c.id, [ch.id], 10), "small"))) : h("div", { class: "empty" }, "现在没有。测过的章三周没碰，或者不到一半，会出现在这里。")))))) };
}
