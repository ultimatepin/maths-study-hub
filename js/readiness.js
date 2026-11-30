/* Mastery of concepts and readiness of chapters and components (APP-spec section 5). Pure: the data comes in as arguments. */
import { DAY, sum } from "./util.js";
import { Store } from "./store.js";

export const WEIGHT = { mock: 2, unit: 1.5, paper: 1.5, revision: 1 };
export const RECENCY = 0.6, PRIOR = 0.5, FADE_AFTER = 21, FADE = 0.015, PASS = 0.7;
const SCORE = { solid: 1, learning: 0.5, shaky: 0.25, new: 0 };
export const STATE_ZH = { solid: "掌握了", learning: "在学", shaky: "不稳", new: "还没开始" };
export const STATE_PILL = { solid: "good", learning: "accent", shaky: "warn", new: "" };

export function conceptState(c, kid, data = Store.data) {
  let tried = 0, s = 0;
  const qs = c.qOf[kid] || [];
  for (const id of qs) {
    const a = data.answers[id];
    if (!a) continue;
    tried++;
    s += (a.f ? 0.5 : 0) + (a.a.at(-1)?.ok ? 0.5 : 0);
  }
  const taught = data.progress.lessons[c.teacherOf[kid]]?.s === "done";
  if (!tried) return { state: taught ? "learning" : "new", tried, qs: qs.length };
  const r = s / tried;
  return { state: r >= 0.75 && tried >= 2 ? "solid" : r < 0.5 ? "shaky" : "learning", tried, qs: qs.length };
}

// every result of a chapter, newest first: { at, w, s, kind }
export function evidence(cid, ch, data = Store.data) {
  const out = [];
  for (const t of Object.values(data.tests)) {
    const p = t.course === cid && t.done ? t.per?.[ch] : null;
    if (p && p[1] > 0) out.push({ at: t.done, w: WEIGHT[t.kind] || 1, s: p[0] / p[1], kind: t.kind });
  }
  for (const p of Object.values(data.papers)) for (const t of p.hist || []) {
    const x = t.course === cid && t.done ? t.per?.[ch] : null;
    if (x && x[1] > 0) out.push({ at: t.done, w: WEIGHT.paper, s: x[0] / x[1], kind: "paper" });
  }
  return out.sort((a, b) => b.at - a.at);
}
// the formula itself, separate so that it can be tested with numbers
export function readinessOf(ev, prior, now = Date.now()) {
  let num = PRIOR * prior, den = PRIOR;
  ev.forEach((e, i) => { const w = e.w * RECENCY ** i; num += w * e.s; den += w; });
  let score = ev.length ? num / den : prior;
  const days = ev.length ? (now - ev[0].at) / DAY : 0, due = ev.length > 0 && days > FADE_AFTER;
  if (due) score *= Math.max(0.5, 1 - FADE * (days - FADE_AFTER));
  return { score, days, due };
}
export function chapterReadiness(c, ch, data = Store.data, now = Date.now()) {
  const ks = c.conceptsIn(ch), prior = ks.length ? sum(ks.map(k => SCORE[conceptState(c, k.id, data).state])) / ks.length : 0;
  const ev = evidence(c.id, ch, data), r = readinessOf(ev, prior, now);
  const units = Object.values(data.tests).filter(t => t.course === c.id && t.kind === "unit" && t.done && t.chapters?.[0] === ch);
  const best = units.length ? Math.max(...units.map(t => t.got / t.max)) : null;
  const ls = (c.ch[ch]?.lessons || []).map(id => c.lessons[id]);
  const started = ls.some(l => data.progress.lessons[l.id]);
  return { ...r, prior, n: ev.length, last: ev[0]?.at || null, best, passed: best !== null && best >= PASS, tested: ev.length > 0, started };
}
export const label = s => (s >= 0.8 ? ["就绪 Ready", "good"] : s >= 0.5 ? ["接近 Nearly", "accent"] : s > 0 ? ["在建 Building", "warn"] : ["还没开始", ""]);

const weightOf = (c, ch, comp) => {
  const ks = c.conceptsIn(ch.id), mine = comp ? ks.filter(k => !k.component.length || k.component.includes(comp)) : ks;
  return Math.max(1, mine.length || Number(ch.concepts) || ch.total || 1);
};
// readiness over a set of chapters (a component or a whole subject): weighted by how many concepts each has,
// over the chapters that exist so far or already have a result
export function readinessOver(c, chapters, comp = null, data = Store.data, now = Date.now()) {
  let num = 0, den = 0, live = 0, untested = 0;
  for (const ch of chapters) {
    const ready = ch.lessons.some(id => c.lessons[id].ready), r = chapterReadiness(c, ch.id, data, now);
    if (!ready && !r.tested) continue;
    live++;
    if (!r.tested) untested++;
    const w = weightOf(c, ch, comp);
    num += w * r.score; den += w;
  }
  return { score: den ? num / den : 0, live, of: chapters.length, untested };
}
export const chaptersOf = (c, comp) => c.chapters.filter(ch => ch.component.includes(comp));
export const componentReadiness = (c, comp, data = Store.data, now = Date.now()) => readinessOver(c, chaptersOf(c, comp), comp, data, now);
export const courseReadiness = (c, data = Store.data, now = Date.now()) => readinessOver(c, c.chapters, null, data, now);

export function courseProgress(c, data = Store.data) {
  const ls = c.order.map(id => c.lessons[id]), ready = ls.filter(l => l.ready);
  return { done: ready.filter(l => data.progress.lessons[l.id]?.s === "done").length, ready: ready.length, total: Math.max(ls.length, sum(c.chapters.map(ch => ch.total || 0))) };
}
export const nextLesson = (c, data = Store.data) => c.order.map(id => c.lessons[id]).find(l => l.ready && !l.beyond && data.progress.lessons[l.id]?.s !== "done") || null;
