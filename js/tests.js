/* Unit tests, revision sets and mock papers, drawn from the chapter banks with a seed, so that a finished test can be
   reviewed with the same questions and numbers. One test is open at a time (Store.data.open). */
import { rng, shuffled, sum, uniq, pct, newId, agoZh, minsZh, clock, asList } from "./util.js";
import { h, put, add, btn, pill, icon, line, prose, work, typeset, toast, celebrate, being, empty, armed, scrollTo } from "./core.js";
import { Data, loadCourse, loadBank, loadPapers, componentName, component } from "./data.js";
import { Store } from "./store.js";
import { href, go, refresh, onLeave } from "./router.js";
import { chapterReadiness, PASS, chaptersOf } from "./readiness.js";
import { prepare, questionCard, reviewCard, grade, diagnose, marksOf, isAnswered, hasTable, saidText, attempt, settleCause, figureOf, answerText } from "./questions.js";
import { Care, causePicker, readingLoad, speedLine } from "./reading.js";
import { schemeRows, markTable, autoRows } from "./marking.js";
import { useTerms } from "./terms.js";

export const UNIT = { size: 10, mix: { 1: 3, 2: 5, 3: 2 } };
export const KIND_NAME = { unit: "单元测试 Unit test", revision: "复习 Revision", mock: "模拟卷 Mock paper", paper: "专题真题 By topic" };

// ---------- drawing (pure: the history comes in as an argument) ----------
const ofCourse = (cid, tests) => Object.values(tests).filter(t => t.course === cid && t.done);
export const recentIds = (cid, tests, keep, n) => new Set(ofCourse(cid, tests).filter(keep).sort((a, b) => b.done - a.done).slice(0, n).flatMap(t => t.items.map(i => i.q)));
export function missedIds(cid, tests) {
  const last = new Map();
  for (const t of ofCourse(cid, tests).sort((a, b) => a.done - b.done)) for (const i of t.items) last.set(i.q, i.got < i.max);
  return new Set([...last].filter(([, m]) => m).map(([q]) => q));
}
// n questions: shuffled, the preferred ones first, spread over the concepts
export function pickSpread(pool, n, rnd, prefer = () => 0) {
  const order = shuffled(pool, rnd).sort((a, b) => prefer(b) - prefer(a)), used = new Map(), out = [];
  const count = q => used.get(q.concept) || 0;
  while (out.length < n && order.length) {
    let best = 0;
    for (let i = 1; i < order.length && count(order[best]) > 0; i++) if (count(order[i]) < count(order[best]) && prefer(order[i]) >= prefer(order[best])) best = i;
    const [q] = order.splice(best, 1);
    out.push(q);
    used.set(q.concept, count(q) + 1);
  }
  return out;
}
export const inComponent = (q, comp, c) => { const own = asList(q.paper); if (!own.length) return !!c.ch[q.chapter]?.component.includes(comp); return own.includes(comp) || (comp === "P3" && own.includes("P2")); };
export function drawUnit(bank, ch, seed, tests = {}) {
  const rnd = rng(seed), pool = bank.chapters[ch] || [], old = recentIds(bank.course, tests, t => t.kind === "unit" && t.chapters[0] === ch, 2), fresh = q => (old.has(q.id) ? 0 : 1);
  const out = [];
  for (const d of [1, 2, 3]) out.push(...pickSpread(pool.filter(q => q.difficulty === d), UNIT.mix[d], rnd, fresh));
  out.push(...pickSpread(pool.filter(q => !out.includes(q)), UNIT.size - out.length, rnd, fresh));
  return apart(out.sort((a, b) => a.difficulty - b.difficulty));
}
// two reading twins in one test: never next to each other
export function apart(qs) {
  const out = [...qs];
  for (let i = 1; i < out.length; i++) {
    if (out[i].twin !== out[i - 1].id && out[i - 1].twin !== out[i].id) continue;
    const j = out.findIndex((q, k) => k > i + 1 && q.difficulty === out[i].difficulty);
    if (j > 0) [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}
export function drawRevision(bank, chs, n, seed, readiness, tests = {}) {
  const rnd = rng(seed), missed = missedIds(bank.course, tests), recent = recentIds(bank.course, tests, () => true, 3);
  const prefer = q => (missed.has(q.id) ? 2 : 0) + (recent.has(q.id) ? 0 : 1);
  const live = chs.filter(ch => bank.chapters[ch]?.length), need = live.map(ch => 1.2 - (readiness[ch] ?? 0)), total = sum(need) || 1;
  const share = need.map(x => Math.max(1, Math.round(n * x / total)));
  while (sum(share) > n && Math.max(...share) > 0) share[share.indexOf(Math.max(...share))]--;
  while (share.length && sum(share) < n) share[share.indexOf(Math.min(...share))]++;
  const out = live.flatMap((ch, i) => pickSpread(bank.chapters[ch], share[i], rnd, prefer));
  if (out.length < n) out.push(...pickSpread(live.flatMap(ch => bank.chapters[ch]).filter(q => !out.includes(q)), n - out.length, rnd, prefer));
  return apart(shuffled(out, rnd));
}
// a whole paper: the component's real total, shared over its chapters by their size; written questions first
export function drawMock(bank, c, comp, total, seed, tests = {}) {
  const rnd = rng(seed), old = recentIds(bank.course, tests, t => t.kind === "mock", 2), chs = chaptersOf(c, comp).filter(ch => (bank.chapters[ch.id] || []).some(q => inComponent(q, comp, c)));
  const rank = q => (old.has(q.id) ? 0 : 3) + (q.type === "free" ? 2 : q.type === "numeric" ? 1 : 0) + (q.difficulty === 3 ? 1 : 0);
  const lists = new Map(chs.map(ch => [ch.id, shuffled(bank.chapters[ch.id].filter(q => inComponent(q, comp, c) && q.difficulty >= 2), rnd).sort((a, b) => rank(b) - rank(a))]));
  const weight = ch => Math.max(1, c.conceptsIn(ch.id).length || ch.total || 1), got = new Map(chs.map(ch => [ch.id, 0]));
  const out = [];
  let left = total;
  for (;;) {
    // the chapter that is furthest behind its share and still has a question that fits
    const open = chs.filter(ch => lists.get(ch.id).some(q => marksOf(q) <= left));
    if (!open.length) break;
    const ch = open.reduce((a, b) => (got.get(b.id) / weight(b) < got.get(a.id) / weight(a) ? b : a));
    const list = lists.get(ch.id), i = list.findIndex(q => marksOf(q) <= left), [q] = list.splice(i, 1);
    out.push(q); left -= marksOf(q); got.set(ch.id, got.get(ch.id) + marksOf(q));
  }
  return apart(out.sort((a, b) => marksOf(a) - marksOf(b) || a.difficulty - b.difficulty));
}

// ---------- starting ----------
function begin(c, o) {
  if (!o.qs.length) { toast("这一章的题还在编写。"); return; }
  const chapters = uniq(o.qs.map(q => q.chapter));
  Store.setOpen({
    id: newId("t"), course: c.id, kind: o.kind, title: o.title, chapters: o.chapters || chapters, comp: o.comp || null, seed: o.seed, mode: o.kind === "revision" ? "practice" : "exam",
    minutes: o.minutes || 0, endsAt: o.timer && o.minutes ? Date.now() + o.minutes * 60000 : null, started: Date.now(), items: o.qs.map(q => q.id), st: {}, i: 0, stage: "answer",
    before: Object.fromEntries(chapters.map(ch => [ch, chapterReadiness(c, ch).score])),
  });
  go("test");
}
export async function startUnit(cid, ch) {
  const [c, bank] = await Promise.all([loadCourse(cid), loadBank(cid)]), seed = newId("s");
  begin(c, { kind: "unit", title: `${c.ch[ch]?.zh || ch}：单元测试`, chapters: [ch], seed, qs: drawUnit(bank, ch, seed, Store.data.tests) });
}
export async function startRevision(cid, chs, n = 10) {
  const [c, bank] = await Promise.all([loadCourse(cid), loadBank(cid)]), seed = newId("s"), names = chs.map(ch => c.ch[ch]?.zh || ch);
  begin(c, { kind: "revision", title: `复习：${names.length > 2 ? `${names.length} 章` : names.join("、")}`, seed, qs: drawRevision(bank, chs, n, seed, Object.fromEntries(chs.map(ch => [ch, chapterReadiness(c, ch).score])), Store.data.tests) });
}
export async function startMock(cid, comp, timer) {
  const [c, bank] = await Promise.all([loadCourse(cid), loadBank(cid)]), seed = newId("s"), k = component(cid, comp) || { total: 75, minutes: 110 };
  const qs = drawMock(bank, c, comp, k.total || 75, seed, Store.data.tests), marks = sum(qs.map(marksOf));
  begin(c, { kind: "mock", title: `${componentName(cid, comp)} 模拟卷`, comp, seed, qs, timer, minutes: Math.round((k.minutes || 110) * marks / (k.total || 75)) });
}

// ---------- the test page ----------
export async function viewTest() {
  const t = Store.data.open;
  if (!t) return { title: "测试", el: h("div", { class: "wrap narrow" }, empty("现在没有在做的测试。"), h("div", null, h("a", { class: "btn", href: "#/tests" }, "去练习与测试"))) };
  const [c, bank] = await Promise.all([loadCourse(t.course), loadBank(t.course)]);
  useTerms(c);
  const qs = t.items.map(id => bank.byId[id]);
  if (qs.some(q => !q)) return { title: "测试", el: h("div", { class: "wrap narrow" }, empty("这份测试的题目更新过，不能继续了。"), h("div", null, btn("放弃这份测试", () => { Store.setOpen(null); go("tests"); }))) };
  if (t.stage === "mark") return { title: t.title, el: markStage(t, c, qs) };
  return { title: t.title, el: answerStage(t, c, qs) };
}
const stOf = (t, i) => (t.st[i] ||= {});
const head = (t, c, ...more) => h("div", { class: "course-head cc", style: { "--h": String(c.meta.hue) } }, h("span", { class: "code" }, `${c.meta.zh} · ${KIND_NAME[t.kind]}`), h("h1", null, t.title), more.length ? h("div", { class: "row small muted" }, more) : null);

function answerStage(t, c, qs) {
  const exam = t.mode === "exam", n = qs.length, prepared = qs.map(q => prepare(q, t.seed));
  const wrap = h("div", { class: "wrap narrow cc", style: { "--h": String(c.meta.hue) } }), nav = h("div", { class: "tnav", role: "group", "aria-label": "题号" }), slot = h("div"), foot = h("div", { class: "row between" }), prog = h("span", { class: "tnum" });
  const answered = i => (exam ? isAnswered(prepared[i], stOf(t, i)) && (stOf(t, i).sent || !prepared[i].read || !stOf(t, i).level) : !!stOf(t, i).sent);
  const drawNav = () => {
    prog.textContent = `${qs.filter((_, i) => answered(i)).length} / ${n} 题已答`;
    put(nav, qs.map((q, i) => { const s = stOf(t, i); return h("button", { type: "button", class: exam ? (answered(i) ? "ans" : "") : s.sent ? (s.ok ? "ok" : "no") : "", "aria-current": String(i === t.i), "aria-label": `第 ${i + 1} 题${answered(i) ? "，已答" : ""}`, onclick: () => show(i) }, i + 1); }));
  };
  const show = (i, focus = true) => {
    t.i = i; Store.touchOpen();
    const s = stOf(t, i), q = qs[i];
    let was = answered(i);
    const changed = () => { Store.touchOpen(); if (answered(i) !== was) { was = !was; drawNav(); drawFoot(); } };
    const card = !exam && s.sent && s.ok !== undefined ? reviewCard(q, itemOf(prepared[i], s), { seed: t.seed, number: i + 1, title: t.title })
      : questionCard(q, { mode: exam ? "exam" : "practice", seed: t.seed, where: "test", id: t.id, title: t.title, course: t.course, number: i + 1, state: s, timed: !!t.endsAt, onState: changed, onResult: () => { drawNav(); drawFoot(); }, head: t.chapters.length > 1 ? pill(c.ch[q.chapter]?.zh || q.chapter) : null }).el;
    put(slot, card);
    typeset(slot);
    drawNav(); drawFoot();
    if (focus) scrollTo(wrap, "start");
  };
  const submitBtn = () => {
    const left = qs.filter((_, i) => !answered(i)).length;
    return left ? armed(exam ? "交卷" : "结束并保存", exam ? `还有 ${left} 题没答，再点一次就交卷` : `还有 ${left} 题没做，再点一次结束`, finish, "") : btn(exam ? "交卷" : "结束并保存", finish, "primary");
  };
  const drawFoot = () => put(foot, h("div", { class: "row" }, t.i > 0 ? btn("上一题", () => show(t.i - 1)) : null, t.i < n - 1 ? btn("下一题", () => show(t.i + 1), answered(t.i) ? "primary" : "") : null), h("div", { class: "row" }, submitBtn(), armed("放弃", "再点一次放弃这份测试", () => { Store.setOpen(null); go("tests"); }, "ghost")));
  const finish = () => { if (exam) handIn(t, c, qs); else close(t, c, qs, true); };
  const timer = t.endsAt ? h("div", { class: "timer timer-float", role: "timer" }) : null;
  if (timer) {
    const tick = () => { const left = Math.max(0, t.endsAt - Date.now()) / 1000; timer.textContent = `剩 ${clock(left)}`; timer.classList.toggle("low", left < 300); if (!left && Store.data.open === t) { stop(); toast("时间到，试卷已交。"); handIn(t, c, qs); } };
    const id = setInterval(tick, 1000), stop = () => clearInterval(id);
    onLeave(stop);
    tick();
  }
  add(wrap, head(t, c, prog, t.minutes ? h("span", null, `${sum(prepared.map(marksOf))} 分 · ${minsZh(t.minutes)}${t.endsAt ? "" : "（不计时）"}`) : null, exam ? h("span", null, "交卷以后才判分") : h("span", null, "每答一题马上讲解")), nav, slot, foot, timer);
  show(Math.min(t.i || 0, n - 1), false);
  return wrap;
}
const itemOf = (q, s) => ({ q: q.id, got: s.got ?? 0, max: s.max ?? marksOf(q), r: typeof s.r === "string" ? s.r.slice(0, 240) : s.r ?? null, ...(s.paper ? { paper: true } : {}), ...(s.conf ? { conf: s.conf } : {}), ...(s.cause && s.cause !== "pending" ? { cause: s.cause } : {}), ...(s.kind ? { kind: s.kind } : {}), ...(s.log ? { log: s.log } : {}), ...(s.override ? { override: true } : {}), ...(s.tdone ? { ticks: s.ticks, causes: s.causes } : {}), ...(s.t ? { t: Math.round(s.t) } : {}) });

// exam mode: everything that can be marked is marked now; written answers go to the marking stage
function handIn(t, c, qs) {
  qs.forEach((q0, i) => {
    const q = prepare(q0, t.seed), s = stOf(t, i), done = isAnswered(q, s), g = grade(q, s), d = done ? diagnose(q, s, g) : null;
    s.max = marksOf(q);
    if (q.type === "free") { s.got = 0; return; }
    s.ok = g.ok; s.got = g.ok ? s.max : 0; s.kind = d?.kind || null;
    s.cause = g.ok ? null : d ? d.cause : done && q.read ? "pending" : null;
    if (done) Store.answer(q.id, { ok: g.ok, r: saidText(q, s).slice(0, 160), got: s.got, max: s.max, cause: s.cause === "pending" ? null : s.cause, conf: s.conf || null });
    if (done && q.read) s.log = attempt(q, s, { where: "test", id: t.id, course: t.course }, g.ok, d);
  });
  const hand = qs.some((q0, i) => { const q = prepare(q0, t.seed); return (q.type === "free" || hasTable(q)) && isAnswered(q, stOf(t, i)); });
  if (hand) { t.stage = "mark"; Store.touchOpen(); refresh(); window.scrollTo(0, 0); } else close(t, c, qs, false);
}
function markStage(t, c, qs) {
  const wrap = h("div", { class: "wrap narrow cc", style: { "--h": String(c.meta.hue) } }), todo = [];
  const cards = qs.map((q0, i) => {
    const q = prepare(q0, t.seed), s = stOf(t, i);
    if (!(q.type === "free" || hasTable(q)) || !isAnswered(q, s)) return null;
    const rows = schemeRows(q.marking), a = q.type === "numeric" ? autoRows(rows, s.ok) : { proved: [], failed: [] };
    if (!rows.length) return simpleMark(q, s, i);
    const table = markTable({ id: "m" + i, rows, ticks: s.ticks, ...a, done: !!s.tdone, causes: (s.causes ||= {}), askCauses: true,
      onChange: x => { s.ticks = x; Store.touchOpen(); },
      onDone: r => { s.tdone = true; s.got = r.got; s.max = r.max; if (q.type === "free") freeDone(q, s, r); else Store.amend(q.id, { got: r.got, max: r.max }); Store.touchOpen(); drawFoot(); },
      onEdit: () => { s.tdone = false; drawFoot(); }, onCause: (k, cause) => { s.causes[k] = cause; settleCause(q, s); Store.touchOpen(); },
      onOverride: () => { s.override = true; s.ok = true; Store.touchOpen(); } });
    todo.push({ table, s });
    return h("article", { class: "q" }, h("div", { class: "qh" }, h("span", { class: "strong" }, `第 ${i + 1} 题`), pill(`${marksOf(q)} 分`)), prose(q.prompt, "prompt"), figureOf(q),
      h("div", { class: "fb neutral" }, h("div", null, h("b", null, "你的答案 "), line(saidText(q, s) || "没有作答"))), h("div", { class: "fold" }, h("div", { class: "label" }, "标准写法 Model answer"), work(q.model_answer || q.solution || answerText(q))),
      h("div", { class: "label" }, "逐行对照，勾出你写出来的每一步 Mark scheme"), table.el);
  });
  const freeDone = (q, s, r) => {
    const first = s.ok === undefined, full = r.got === r.max;
    s.ok = r.got >= r.max - (r.max >= 3 ? 1 : 0);
    if (!first) return;
    s.cause = full ? null : "pending";
    Store.answer(q.id, { ok: s.ok, r: saidText(q, s).slice(0, 160), got: r.got, max: r.max, conf: s.conf || null });
    if (q.read) s.log = attempt(q, s, { where: "test", id: t.id, course: t.course }, full, null);
  };
  function simpleMark(q, s, i) {
    const set = ok => { s.tdone = true; s.got = ok ? marksOf(q) : 0; s.max = marksOf(q); freeDone(q, s, { got: s.got, max: s.max }); Store.touchOpen(); drawFoot(); };
    return h("article", { class: "q" }, h("div", { class: "qh" }, h("span", { class: "strong" }, `第 ${i + 1} 题`)), prose(q.prompt, "prompt"), h("div", { class: "fold" }, work(q.model_answer || "")), h("div", { class: "row" }, btn("写出来了", () => set(true), "small"), btn("没有", () => set(false), "small")));
  }
  const foot = h("div", { class: "row" });
  const drawFoot = () => { const left = todo.filter(x => !x.s.tdone).length; put(foot, left ? [armed("看结果", `还有 ${left} 题没点“判完了”，再点一次按现在勾的算`, finish, "primary"), h("span", { class: "muted" }, `还有 ${left} 题没判完`)] : btn("看结果", finish, "primary")); };
  const finish = () => { todo.forEach(x => { if (!x.s.tdone) x.table.finish(); }); close(t, c, qs, false); };
  add(wrap, head(t, c, h("span", null, "选择题和填空题已经判好。下面是写过程的题：对照评分标准，一行一行地判。")), cards, foot);
  drawFoot();
  return wrap;
}
// the record: per chapter marks, and every question as it was answered
function close(t, c, qs, practice) {
  const per = {}, items = [];
  let got = 0, max = 0;
  qs.forEach((q0, i) => {
    const q = prepare(q0, t.seed), s = stOf(t, i);
    if (practice && (!s.sent || s.ok === undefined)) return;
    const it = itemOf(q, s);
    items.push(it);
    const p = (per[q.chapter] ||= [0, 0]);
    p[0] += it.got; p[1] += it.max; got += it.got; max += it.max;
  });
  if (!max) { Store.setOpen(null); toast("一题都没答，没有保存。"); go("tests"); return; }
  Store.recordTest({ id: t.id, course: t.course, kind: t.kind, title: t.title, chapters: t.chapters, comp: t.comp, seed: t.seed, at: t.started, done: Date.now(), got, max, per, items, before: t.before, minutes: t.minutes || 0 });
  Store.setOpen(null);
  if (got / max >= PASS && !practice) setTimeout(() => celebrate(t.kind === "unit" ? 90 : 60), 150);
  go(href("review", t.id));
}

// ---------- result and review ----------
export async function viewReview(id) {
  const rec = Store.data.tests[id];
  if (!rec) return { title: "结果", el: h("div", { class: "wrap narrow" }, empty("找不到这份结果。只保留最近 60 份测试。"), h("div", null, h("a", { class: "btn", href: "#/tests" }, "回到练习与测试"))) };
  const [c, bank] = await Promise.all([loadCourse(rec.course), loadBank(rec.course)]);
  useTerms(c);
  const ratio = rec.got / rec.max, pass = rec.kind === "unit" ? (ratio >= PASS ? ["通过 Passed", "good"] : ["还没过 70%", "warn"]) : null;
  const fresh = Date.now() - rec.done < 10 * 60000;
  if (rec.kind === "paper") { // questions of real papers: each opens on its own sheet
    const all = await loadPapers(), ch = rec.chapters[0];
    return { title: rec.title, el: h("div", { class: "wrap narrow" }, head(rec, c, h("span", null, agoZh(rec.done))), h("section", { class: "panel result" }, h("div", { class: "big tnum" }, pct(ratio)), h("div", { class: "muted tnum" }, `${rec.got} / ${rec.max} 分`)),
      h("div", { class: "panel" }, rec.items.map(it => { const [pid, n] = it.q.split("#"), p = all.find(x => x.paper === pid); return h("div", { class: "pcard" }, h("div", null, h("b", null, `${p ? `${p.series} ${p.code}` : pid} 第 ${n} 题`), " ", pill(`${it.got} / ${it.max}`, it.got === it.max ? "good" : "")), h("a", { class: "btn small", href: `${href("paper", pid)}?q=${encodeURIComponent(n)}&topic=${encodeURIComponent(`${rec.course}/${ch}`)}` }, "打开")); })), h("div", null, h("a", { class: "btn", href: href("topic", rec.course, ch) }, "接着做这个专题"))) };
  }
  const cards = rec.items.map((it, i) => {
    const q0 = bank.byId[it.q];
    if (!q0) return h("article", { class: "q" }, h("span", { class: "muted" }, `第 ${i + 1} 题已经从题库里换掉了（${it.got} / ${it.max} 分）。`));
    const card = reviewCard(q0, it, { seed: rec.seed, number: i + 1, title: rec.title }), q = prepare(q0, rec.seed);
    if (it.got < it.max) {
      const sp = q.read && it.t ? speedLine(readingLoad(q.prompt).seconds, it.t, false) : null;
      if (sp) card.append(h("div", { class: "muted small" }, sp));
      if (!it.cause && it.log && !Object.keys(it.causes || {}).length) card.append(causePicker(cause => { it.cause = cause; Care.classify(it.log, cause); Store.amend(it.q, { cause }); rec.mod = Date.now(); Store.save(); }));
    }
    return card;
  });
  const wrong = rec.items.filter(i => i.got < i.max).length;
  const table = h("table", { class: "tbl" }, h("thead", null, h("tr", null, ["章", "得分", "准备程度"].map(x => h("th", null, x)))), h("tbody", null, Object.entries(rec.per).map(([ch, [g, m]]) => {
    const now = chapterReadiness(c, ch).score, b = rec.before?.[ch];
    return h("tr", null, h("td", null, h("a", { href: href("c", c.id, ch) }, c.ch[ch]?.zh || ch)), h("td", { class: "tnum" }, `${g} / ${m}`), h("td", { class: "tnum" }, fresh && b !== undefined ? `${pct(b)} → ${pct(now)}` : pct(now)));
  })));
  const el = h("div", { class: "wrap narrow" }, head({ ...rec }, c, h("span", null, agoZh(rec.done))),
    h("section", { class: "panel result" }, h("div", { class: "row between" }, h("div", null, h("div", { class: "big tnum" }, pct(ratio)), h("div", { class: "muted tnum" }, `${rec.got} / ${rec.max} 分`)), pass ? pill(...pass) : null), h("div", { class: "scroll-x" }, table),
      h("div", { class: "row" }, rec.kind === "unit" ? btn("再测一次（换一套题）", () => startUnit(rec.course, rec.chapters[0]), ratio >= PASS ? "" : "primary") : null, rec.kind === "revision" ? btn("再来一组", () => startRevision(rec.course, rec.chapters, rec.items.length), "primary") : null, rec.kind === "mock" ? btn("再做一份", () => startMock(rec.course, rec.comp, rec.minutes), "primary") : null, h("a", { class: "btn", href: href("tests", rec.course) }, "练习与测试"), wrong ? btn("直接看错题", () => scrollTo([...el.querySelectorAll(".q")][rec.items.findIndex(i => i.got < i.max)]), "ghost") : null)),
    cards);
  return { title: rec.title, el };
}

// ---------- the tests page ----------
const picks = {};
export function unitRow(c, ch, r, n) {
  const ls = ch.lessons.map(id => c.lessons[id]).filter(l => l.ready && !l.beyond), done = ls.filter(l => Store.lesson(l.id) === "done").length;
  const text = r.best === null ? (done < ls.length ? `建议学完再测（${done} / ${ls.length} 课）` : "还没测过") : `最好 ${pct(r.best)}${r.passed ? "，通过" : "，70% 通过"}${r.last ? ` · ${agoZh(r.last)}` : ""}`;
  return h("div", { class: "sitem unit" }, h("span", { class: "state" + (r.passed ? " done" : "") }, r.passed ? icon("check", 14) : icon("star", 14)), h("span", null, h("div", { class: "st" }, `第 ${ch.n} 章 ${ch.zh || ch.title}：单元测试`), h("div", { class: "ss" }, n < UNIT.size ? `题库现有 ${n} 题。${text}` : text)),
    h("span", { class: "pills" }, btn(r.best === null ? "开始" : "再测", () => startUnit(c.id, ch.id), "small" + (ls.length && done === ls.length && !r.passed ? " primary" : "")), btn("复习", () => startRevision(c.id, [ch.id], 10), "small")));
}
export function openBanner() {
  const t = Store.data.open;
  return t ? h("div", { class: "banner" }, h("span", null, h("b", null, "没做完："), t.title), h("span", { class: "row tight" }, h("a", { class: "btn small primary", href: "#/test" }, "接着做"), armed("放弃", "再点一次放弃", () => { Store.setOpen(null); refresh(); }))) : null;
}
export async function viewTests(cid) {
  if (!Data.byId[cid]) cid = Data.byId[Store.pref("testCourse")] ? Store.pref("testCourse") : Data.courses[0]?.id;
  if (!cid) return { title: "练习与测试", el: h("div", { class: "wrap" }, being("题库")) };
  if (Store.pref("testCourse") !== cid) Store.setPref("testCourse", cid);
  const [c, bank, papers] = await Promise.all([loadCourse(cid), loadBank(cid), loadPapers()]);
  const chs = c.chapters.filter(ch => bank.chapters[ch.id]?.length), rs = Object.fromEntries(c.chapters.map(ch => [ch.id, chapterReadiness(c, ch.id)]));
  const picked = (picks[cid] ||= new Set(pickWeak(chs, rs)));
  let size = Store.pref("revSize", 10);
  const chip = ch => h("button", { type: "button", class: "btn small", "aria-pressed": String(picked.has(ch.id)), onclick: e => { if (picked.has(ch.id)) picked.delete(ch.id); else picked.add(ch.id); e.currentTarget.setAttribute("aria-pressed", String(picked.has(ch.id))); } }, ch.zh || ch.title);
  const timer = h("input", { type: "checkbox", checked: Store.pref("mockTimer", true), onchange: e => Store.setPref("mockTimer", e.target.checked) });
  const history = ofCourse(cid, Store.data.tests).sort((a, b) => b.done - a.done);
  const withPapers = c.chapters.filter(ch => papers.some(p => p.course === cid && p.ready && p.chapters.includes(ch.id)));
  const sec = (title, en, note, ...kids) => h("section", { class: "stack" }, h("div", { class: "section-head" }, h("h2", null, title, h("span", { class: "en" }, en)), note ? h("span", { class: "muted small" }, note) : null), kids);
  return { title: "练习与测试", el: h("div", { class: "wrap cc", style: { "--h": String(c.meta.hue) } },
    h("div", { class: "section-head" }, h("h1", null, "练习与测试", h("span", { class: "en" }, "Tests")), h("span", { class: "muted small" }, "题目和课里的不重复；结果决定每一章的准备程度")),
    h("nav", { class: "tabs", "aria-label": "科目" }, Data.courses.map(m => h("a", { href: href("tests", m.id), "aria-current": m.id === cid ? "page" : null }, m.zh))),
    openBanner(),
    !chs.length ? being("这一科的题库") : [
      sec("单元测试", "Unit tests", "10 题，70% 通过；再测会换一套", h("div", { class: "panel slist" }, chs.map(ch => unitRow(c, ch, rs[ch.id], bank.chapters[ch.id].length)))),
      sec("复习", "Revision set", "弱的章多出题，错过的题先出；每答一题马上讲解", h("div", { class: "panel pad stack" }, h("div", { class: "chips" }, chs.map(chip)), h("div", { class: "row" },
        h("select", { "aria-label": "题数", onchange: e => { size = +e.target.value; Store.setPref("revSize", size); } }, [5, 10, 15, 20].map(n => h("option", { value: n, selected: n === size }, `${n} 题`))), btn("开始复习", () => (picked.size ? startRevision(cid, [...picked], size) : toast("先选至少一章。")), "primary")))),
      sec("模拟卷", "Mock papers", "真实的分数和时间，交卷以后判分", h("label", { class: "row tight small" }, timer, "计时"), h("div", { class: "grid-cards" }, c.meta.components.filter(k => bank.all.some(q => inComponent(q, k.id, c))).map(k => h("div", { class: "panel tcard" }, h("div", { class: "t" }, k.zh || k.name, h("span", { class: "muted small" }, ` ${k.code || ""}`)), h("div", { class: "muted small" }, `${k.total} 分 · ${minsZh(k.minutes)}`), h("div", null, btn("开始", () => startMock(cid, k.id, timer.checked), "small primary")))))),
    ],
    sec("按专题做真题", "Past papers by topic", null, withPapers.length ? h("div", { class: "panel pad chips" }, withPapers.map(ch => h("a", { class: "btn small", href: href("topic", cid, ch.id) }, ch.zh || ch.title))) : being("真题的答题纸")),
    history.length ? sec("记录", "History", "点开可以看每一题", h("div", { class: "panel scroll-x" }, h("table", { class: "tbl" }, h("thead", null, h("tr", null, ["时间", "测试", "得分", ""].map(x => h("th", null, x)))), h("tbody", null, history.slice(0, 30).map(t => h("tr", null, h("td", { class: "muted" }, agoZh(t.done)), h("td", null, h("div", { class: "strong" }, t.title), h("div", { class: "muted small" }, KIND_NAME[t.kind] || "")), h("td", { class: "tnum" }, pct(t.got / t.max)), h("td", null, h("a", { class: "btn small", href: href("review", t.id) }, "回看")))))))) : null) };
}
function pickWeak(chs, rs) {
  const started = chs.filter(ch => rs[ch.id].tested || rs[ch.id].prior > 0);
  return (started.length ? [...started].sort((a, b) => rs[a.id].score - rs[b.id].score) : chs).slice(0, 2).map(ch => ch.id);
}
