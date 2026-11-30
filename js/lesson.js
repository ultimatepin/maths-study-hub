/* The lesson page: warm-up, blocks that open one "停一停" at a time, worked examples step by step, outline. */
import { asList, plain, shuffled, rng } from "./util.js";
import { h, put, btn, pill, icon, line, prose, work, md, typeset, safeSvg, scrollTo, toast, celebrate, being, empty } from "./core.js";
import { Data, loadCourse, loadLesson, loadFoundations, foundationFor, courseOfLesson, loadCourses } from "./data.js";
import { Store } from "./store.js";
import { href, go, refresh, onLeave } from "./router.js";
import { useTerms, linkTerms, conceptName, whereTaught, Terms, termCard } from "./terms.js";
import { showPop } from "./core.js";
import { questionCard, copyBtn, askText, KIND } from "./questions.js";
import { buildPrompt, checkLine } from "./reading.js";
import { codeChip, chips } from "./marking.js";
import { curvePlot, stemPlot } from "./plots.js";
import { notesWatch, notesApply } from "./notes.js";

export const SHAPE = { quick: ["速览", "Quick", ""], standard: ["标准", "Standard", ""], deep: ["深入", "Deep", "sun"] };
export const shapePill = l => { const s = SHAPE[l.shape] || SHAPE.standard; return pill(`${l.minutes ? `${l.minutes} 分钟 · ` : ""}${s[0]} ${s[1]}`, s[2]); };
export const BEYOND = "超纲，可选";

export async function viewLesson(lid) {
  const cid = courseOfLesson(lid), c = cid && (await loadCourse(cid));
  const meta = c?.lessons[lid];
  const [lesson] = await Promise.all([c ? loadLesson(cid, lid) : null, loadFoundations()]);
  if (!lesson) return { title: meta?.zh || "课程", el: h("div", { class: "wrap narrow" }, being(meta ? `《${meta.zh || meta.title}》` : "这节课"), h("div", null, h("a", { class: "btn", href: cid ? href("c", cid) : "#/courses" }, "回到课程"))) };
  const L = { ...meta, ...lesson, id: lid };
  const ch = c.ch[L.chapter];
  Store.setLesson(lid, "started");
  Store.setPref("lastLesson", lid);
  useTerms(c, L.chapter);
  const blocks = lesson.blocks, goal = blocks.find(b => b.type === "goal"), check = blocks.find(b => b.type === "check");
  const coreAt = blocks.findIndex(b => b.type === "core"), firstBody = blocks.findIndex(b => !["goal", "check", "core"].includes(b.type));
  const coreInHead = coreAt >= 0 && (firstBody < 0 || coreAt < firstBody);
  const ready = c.order.map(id => c.lessons[id]).filter(x => x.ready), pos = ready.findIndex(x => x.id === lid);
  const prev = ready[pos - 1], next = ready[pos + 1];

  const content = h("div", { class: "lesson-body" }), outline = h("aside", { class: "outline", "aria-label": "这节课的目录" }), foot = h("div");
  const ctx = { c, L, cid, title: `${L.zh || ""} ${L.title || lid}`.trim(), refresh: () => drawOutline(outline, content, ctx) };
  const body = blocks.filter(b => !["goal", "check"].includes(b.type) && !(b.type === "core" && coreInHead));
  const isOpen = b => b.type !== "read" || !!Store.read(b.id)?.ok;

  // everything up to and including the next unanswered "read" block
  let at = 0, lock = null;
  const more = async () => {
    lock?.remove(); lock = null;
    const added = [];
    while (at < body.length) {
      const b = body[at++];
      const el = renderBlock(b, ctx, () => { more(); ctx.refresh(); });
      if (el) { el.dataset.bi = b.i; content.append(el); if (["md", "core", "key", "pitfall", "note", "recap", "future"].includes(b.type)) linkTerms(el); added.push(el); }
      if (!isOpen(b)) break;
    }
    const left = body.slice(at).filter(b => b.type === "read").length;
    if (at < body.length) { lock = h("div", { class: "locked" }, icon("lock", 16), left ? `下面还有 ${left + 1} 段，答对上面这一问就接着打开。` : "答对上面这一问，后面的内容就打开。"); content.append(lock); } else put(foot, lessonFoot());
    for (const el of added) typeset(el).then(() => notesApply(el));
    setTimeout(ctx.refresh, 0);
  };
  const lessonFoot = () => h("div", { class: "lesson-foot" },
    prev ? h("a", { class: "btn", href: href("l", prev.id) }, `← ${prev.zh || prev.title}`) : h("span"),
    btn(Store.lesson(lid) === "done" ? (next ? `下一课：${next.zh || next.title} →` : "回到这一章") : next ? `学完了，下一课：${next.zh || next.title} →` : "学完了", () => {
      const first = Store.lesson(lid) !== "done";
      Store.setLesson(lid, "done");
      if (first) { celebrate(110); toast("这节课学完了"); }
      go(next ? href("l", next.id) : href("c", cid, L.chapter));
    }, "primary"));

  const coreEl = coreInHead ? linkTerms(h("div", { class: "core-idea" }, h("span", { class: "label" }, "核心想法 Core idea"), prose(blocks[coreAt].md))) : null;
  const gateBox = h("div");
  const open = () => { gateBox.replaceChildren(); gateBox.hidden = true; more(); };
  outline.append(h("div", { class: "card" }, h("div", { class: "label" }, "这节课"), h("div", { class: "muted small" }, "做完热身，这里会出现目录和术语。")));
  if (check?.questions.length && !Store.gate(lid)) gateBox.append(warmup(check, ctx, () => { open(); requestAnimationFrame(() => scrollTo(content)); }));
  else open();
  notesWatch(content, { sid: lid, cid });
  onLeave(() => ctx.spy?.disconnect());

  const el = h("div", { class: "wrap wide cc", style: { "--h": String(c.meta.hue) } }, h("div", { class: "session-grid" }, h("article", { class: "lesson" },
    h("div", { class: "lesson-head" },
      h("nav", { class: "crumb", "aria-label": "位置" }, h("a", { href: href("c", cid) }, c.meta.zh), "›", ch ? h("a", { href: href("c", cid, ch.id) }, `第 ${ch.n} 章 ${ch.zh || ch.title}`) : null, "›", h("span", null, `第 ${c.ch[L.chapter]?.lessons.indexOf(lid) + 1 || "?"} 课`)),
      h("h1", null, L.zh || L.title, h("span", { class: "en", lang: "en" }, L.zh ? L.title : "")),
      h("div", { class: "row tight" }, shapePill(L), L.beyond ? pill(BEYOND, "warn", "课本里有，现行考纲不考") : null, asList(L.teaches).map(id => pill(`新：${conceptName(id, c)}`, "accent")),
        L.syllabus?.ref || L.ref ? pill(`考纲 ${L.syllabus?.ref || L.ref}`) : null,
        check?.questions.length && Store.gate(lid) ? h("button", { type: "button", class: "linkish small", onclick: () => { Store.setGate(lid, null); refresh(); } }, "重做热身") : null),
      goal ? h("div", { class: "goal" }, icon("target", 22), line(goal.md, "div")) : null,
      coreEl),
    gateBox, content, foot,
    L.book?.section ? h("div", { class: "sources" }, `对应课本 ${L.book.title || ""} ${L.book.section}${L.book.pages ? `（pp. ${L.book.pages}）` : ""}`) : null), outline));
  return { title: L.zh || L.title, el };
}

// ---------- outline ----------
function drawOutline(outline, content, ctx) {
  if (!content.isConnected) return;
  const items = [];
  let qn = 0, sn = 0;
  content.querySelectorAll(".prose>h2, .q, .key-idea, .stop").forEach((el, i) => {
    el.id ||= `sec-${i}`;
    if (el.tagName === "H2") items.push({ el, kind: "h", label: el.querySelector("mjx-assistive-mml") ? plainOf(el) : el.textContent });
    else if (el.classList.contains("key-idea")) items.push({ el, kind: "k", label: "关键结论" });
    else if (el.classList.contains("stop")) { sn++; items.push({ el, kind: "q", label: `停一停 ${sn}`, st: el.classList.contains("ok") ? "ok" : "" }); } else { qn++; const a = Store.last(el.dataset.qid); items.push({ el, kind: "q", label: `题 ${qn} · ${KIND[el.dataset.kind]?.[0] || "练习"}`, st: a ? (a.ok ? "ok" : "no") : "" }); }
  });
  const qs = items.filter(x => x.kind === "q"), done = qs.filter(x => x.st).length;
  const terms = [...Terms.seen];
  put(outline,
    h("div", { class: "card" }, h("div", { class: "label" }, "这节课"), h("div", { class: "bar" }, h("i", { style: { width: `${qs.length ? Math.round(100 * done / qs.length) : 0}%` } })), h("div", { class: "muted small tnum" }, `${done} / ${qs.length} 处已答`),
      h("ul", { class: "toc" }, items.map(it => h("li", null, h("button", { type: "button", "data-for": it.el.id, onclick: () => scrollTo(it.el) }, it.kind === "h" ? h("span", { class: "hd" }) : it.kind === "k" ? icon("star", 13) : h("span", { class: "qdot " + (it.st || "") }), h("span", null, it.label)))))),
    terms.length ? h("div", { class: "card" }, h("div", { class: "label" }, "出现的术语 Terms"), h("div", { class: "tchips" }, terms.map(g => h("button", { type: "button", onclick: e => showPop(e.currentTarget, termCard(g.term, g.zh), { pin: true, label: g.zh || g.term }) }, g.zh || g.term)))) : null);
  ctx.spy?.disconnect();
  ctx.spy = new IntersectionObserver(es => { for (const e of es) if (e.isIntersecting) outline.querySelectorAll(".toc button").forEach(b => b.classList.toggle("on", b.dataset.for === e.target.id)); }, { rootMargin: "-10% 0px -75% 0px" });
  items.forEach(it => ctx.spy.observe(it.el));
}
// a heading's text with its formulas in plain letters
function plainOf(el) {
  const c = el.cloneNode(true);
  c.querySelectorAll("mjx-container").forEach(m => m.replaceWith(m.querySelector("mjx-assistive-mml")?.textContent || ""));
  return c.textContent;
}

// ---------- warm-up ----------
export function warmup(check, ctx, onPass) {
  const results = {}, qs = check.questions, verdict = h("div", { class: "stack" });
  const done = s => { if (ctx.L) Store.setGate(ctx.L.id, s); onPass(); };
  const evaluate = () => {
    if (Object.keys(results).length < qs.length) return;
    const missed = [...new Set(qs.filter(q => !results[q.id]).map(q => q.concept))];
    if (!missed.length) { put(verdict, h("div", { class: "fb good" }, "都记得，可以开始了。")); if (ctx.L) Store.setGate(ctx.L.id, "passed"); setTimeout(() => { if (verdict.isConnected) onPass(); }, 600); return; }
    if (verdict.childElementCount) return;
    put(verdict, h("div", { class: "fb neutral" }, "新内容要用到下面这些。先花一两分钟补一下，再继续。"),
      missed.map(id => {
        const f = foundationFor(id), t = whereTaught(id, ctx.c);
        return h("div", { class: "card" }, h("b", null, conceptName(id, ctx.c)),
          f ? foundationBody(f, ctx) : null,
          t?.lesson.ready && t.lesson.id !== ctx.L?.id ? h("div", null, h("a", { class: "btn small", href: href("l", t.lesson.id) }, `回看：${t.lesson.zh || t.lesson.title}`)) : !f ? h("span", { class: "muted" }, "这张补习卡还在编写。") : null);
      }), h("div", null, btn("补好了，继续这节课", () => done("refreshed"), "primary")));
    typeset(verdict);
  };
  return h("section", { class: "card", "aria-label": "热身" }, h("div", null, h("h2", null, "热身", h("span", { class: "en" }, "Warm-up")), h("p", { class: "muted" }, `${qs.length} 个小问题，看看这节课要用到的东西还在不在。`)),
    qs.map(q => questionCard(q, { mode: "check", seed: q.id, id: ctx.L?.id, title: ctx.title, course: ctx.cid, onResult: ok => { if (!(q.id in results)) { results[q.id] = ok; evaluate(); } } }).el), verdict);
}
export function foundationBody(f, ctx) {
  return h("div", { class: "stack" }, f.blocks.map(b => {
    if (b.type === "check") return b.questions.map(q => questionCard(q, { mode: "check", seed: q.id, title: f.title, course: ctx.cid }).el);
    if (b.type === "question") return questionCard({ ...b.q, read: null }, { mode: "check", seed: b.q.id, title: f.title, course: ctx.cid }).el;
    return renderBlock(b, { ...ctx, L: null, title: `${f.zh || ""} ${f.title}` }, () => {});
  }));
}
export async function viewFoundation(id) {
  await Promise.all([loadFoundations(), loadCourses()]);
  const f = foundationFor(id);
  if (!f) return { title: "补习卡", el: h("div", { class: "wrap narrow" }, being("这张补习卡")) };
  useTerms(Data.course[f.course] || Data.course[Data.courses[0]?.id] || null);
  return { title: f.zh || f.title, el: h("div", { class: "wrap narrow" }, h("div", { class: "lesson-head" }, h("div", { class: "crumb" }, h("a", { href: "#/courses" }, "课程"), "›", h("span", null, `补习卡 ${f.source || ""}`)), h("h1", null, f.zh || f.title, h("span", { class: "en" }, f.zh ? f.title : ""))), foundationBody(f, { c: null, cid: f.course || null })) };
}

// ---------- blocks ----------
const labelled = (cls, label, b, ctx, copy = true) => h("section", { class: cls + " block" }, h("div", { class: "head-line" }, h("span", { class: "label" }, label), copy ? copyBtn(() => askText(ctx.title || "", b.md)) : null), prose(b.md));
export function renderBlock(b, ctx, onRead) {
  switch (b.type) {
    case "md": return prose(b.md, "block");
    case "core": return labelled("core-idea", "核心想法 Core idea", b, ctx, false);
    case "key": return labelled("key-idea", "关键结论 Key result", b, ctx);
    case "pitfall": return labelled("pitfall", "容易错 Pitfall", b, ctx);
    case "note": return h("details", { class: "notebox block", ontoggle: e => e.target.open && typeset(e.target) }, h("summary", { class: "label" }, "细节 Fine print"), prose(b.md));
    case "recap": return h("section", { class: "recap block" }, h("div", { class: "label" }, "小结 Recap"), prose(b.md));
    case "read": return stopBlock(b, ctx, onRead);
    case "question": return questionCard(b.q, { mode: "lesson", seed: b.q.id, where: "lesson", id: ctx.L?.id, title: ctx.title, course: ctx.cid, onResult: () => ctx.refresh?.() }).el;
    case "example": return exampleBlock(b, ctx);
    case "english": return englishBlock(b);
    case "curve": return figure(b, curvePlot(b));
    case "stem": return figure(b, stemPlot(b));
    case "diagram": return diagram(b);
    case "future": return futureBlock(b);
    case "check": return h("div", { class: "stack" }, b.questions.map(q => questionCard(q, { mode: "check", seed: q.id, title: ctx.title, course: ctx.cid }).el));
    case "widget": return h("div", { class: "todo block" }, h("div", { class: "label" }, "互动图还在准备"), b.purpose ? prose(b.purpose) : null);
    default: return null;
  }
}
export function figure(b, inner) { return h("figure", { class: "figure block" }, h("div", { class: "plot" }, inner), b.caption ? line(b.caption, "figcaption") : null); }
function diagram(b) {
  const svg = b.svg ? safeSvg(b.svg, plain(b.describe || b.caption || "")) : null;
  if (svg) return figure(b, svg);
  return h("figure", { class: "todo block" }, h("div", { class: "label" }, "图还在绘制 Being drawn"), b.caption ? line(b.caption, "figcaption") : null, b.describe ? h("details", null, h("summary", { class: "small" }, "图上会有什么"), prose(b.describe)) : null);
}

// 停一停: everything below stays closed until this is answered
function stopBlock(b, ctx, onRead) {
  const seen = Store.read(b.id);
  const head = h("div", { class: "sth" }), body = h("div", { class: "stb" });
  const el = h("section", { class: "stop block" + (seen?.ok ? " ok" : ""), id: `stop-${b.id}`, "aria-label": "停一停" }, head, body);
  const order = shuffled(b.choices.map((_, i) => i), rng(b.id));
  const fb = h("div", { role: "status" });
  const title = ok => put(head, icon(ok ? "check" : "stop", 18), h("span", null, ok ? "停一停：读懂了" : "停一停：刚才这段说了什么？"));
  const above = () => { // the paragraph it asks about
    const prev = el.previousElementSibling;
    if (!prev) return [];
    const kids = prev.classList.contains("prose") ? [...prev.children] : [...(prev.querySelector(".prose")?.children || [])];
    if (!kids.length) return [prev];
    const out = [kids.at(-1)];
    for (let k = kids.length - 2; k >= 0 && out.length < 3 && (out[0].classList.contains("dmx") || out.length < 2) && !/^H\d$/.test(kids[k].tagName); k--) out.unshift(kids[k]);
    return out;
  };
  const btns = order.map((i, k) => h("button", { type: "button", class: "choice", onclick: () => pick(i, k) }, h("span", { class: "k" }, k + 1), line(b.choices[i])));
  const pick = (i, k) => {
    if (i === b.answer) {
      btns.forEach((x, j) => { x.disabled = true; x.classList.toggle("right", j === k); if (j !== k) x.hidden = true; });
      above().forEach(x => x.classList.remove("reread"));
      put(fb, b.feedback[i] ? h("div", { class: "fb good" }, prose(b.feedback[i])) : null);
      title(true);
      el.classList.add("ok");
      typeset(fb);
      const first = !Store.read(b.id)?.ok;
      Store.setRead(b.id, true);
      if (first) onRead();
      return;
    }
    Store.setRead(b.id, false);
    btns.forEach(x => (x.disabled = true));
    btns[k].classList.add("out");
    const spot = above();
    spot.forEach(x => x.classList.add("reread"));
    const bar = h("div", { class: "wait-bar" }, h("i"));
    put(fb, h("div", { class: "fb neutral" }, b.feedback[i] ? prose(b.feedback[i]) : null, h("div", { class: "muted" }, "上面标黄的那段再读一遍，3 秒后再选。")), bar);
    typeset(fb);
    const top = spot[0]?.getBoundingClientRect().top;
    if (top !== undefined && (top < 60 || top > window.innerHeight)) scrollTo(spot[0], "center");
    const timer = setTimeout(() => { bar.remove(); btns.forEach(x => { if (!x.classList.contains("out")) x.disabled = false; }); btns.find(x => !x.disabled)?.focus({ preventScroll: true }); }, 3000);
    onLeave(() => clearTimeout(timer));
  };
  title(!!seen?.ok);
  put(body, prose(b.prompt), h("div", { class: "choices" }, btns), fb);
  if (seen?.ok) { btns.forEach((x, j) => { x.disabled = true; x.classList.toggle("right", order[j] === b.answer); if (order[j] !== b.answer) x.hidden = true; }); put(fb, b.feedback[b.answer] ? h("div", { class: "fb good" }, prose(b.feedback[b.answer])) : null); }
  return el;
}

function exampleBlock(b, ctx) {
  let shown = 0;
  const steps = b.steps, list = h("div", { class: "steps" }), ans = h("div"), ctrl = h("div", { class: "row" });
  const prompt = buildPrompt(b.prompt);
  const stepEl = (s, i) => h("div", { class: "step" }, h("span", { class: "n" }, i + 1), h("div", { class: "sb" },
    h("div", { class: "sh" }, line(s.title || `第 ${i + 1} 步`, "b"), h("span", { class: "row tight" }, asList(s.marks).length ? chips(s.marks) : null, copyBtn(() => askText(ctx.title || "", `例题 Worked example:\n${b.prompt}\n\n第 ${i + 1} 步：${s.title || ""}\n${s.body || ""}\n${s.why || ""}`)))),
    h("div", { class: "sw", lang: "en" }, work(s.body)),
    s.why ? h("div", { class: "why" }, prose(s.why)) : null,
    asList(s.marks).length ? h("div", { class: "sm" }, asList(s.marks).map(m => h("div", { class: "smr" }, codeChip(m.code), h("span", null, line(m.for, "span"), m.zh ? h("span", { class: "muted" }, " ", line(m.zh)) : null)))) : null));
  const add = n => {
    for (; shown < n; shown++) { const el = stepEl(steps[shown], shown); list.append(el); typeset(el); }
    if (shown >= steps.length && b.answer) { put(ans, h("div", { class: "answer prose" }, h("b", null, "答案 Answer "), h("div", { html: md(b.answer, { lines: true }) }))); typeset(ans); }
    put(ctrl, shown < steps.length ? [btn(shown ? `看第 ${shown + 1} 步` : "看第 1 步", () => { add(shown + 1); const b2 = ctrl.querySelector("button"); (b2 || list.lastElementChild)?.focus?.({ preventScroll: true }); }, "small primary"), btn("全部展开", () => add(steps.length), "small ghost")] : null,
      shown === 0 ? h("span", { class: "muted small" }, "先自己在纸上做，再一步一步对。") : null);
  };
  const read = b.read ? h("details", { class: "hint", ontoggle: e => { prompt.clear("hint"); if (e.target.open) { prompt.paintKeys(b.read.keys, "hint"); typeset(e.target); } } }, h("summary", null, "读题示范：它要什么？哪些词不能漏？"),
    h("div", { class: "stack tight", style: { marginTop: "6px" } }, b.read.asks ? h("div", null, h("b", null, "要你给出 "), line(b.read.asks)) : null, asList(b.read.keys).length ? h("div", null, h("b", null, "不能漏 "), asList(b.read.keys).map((k, i) => [i ? " · " : "", line(k)])) : null, b.read.form ? h("div", null, h("b", null, "交之前 "), line(checkLine(b.read.form))) : null)) : null;
  add(0);
  return h("section", { class: "card block", "aria-label": "例题" }, h("div", { class: "head-line" }, h("span", { class: "label" }, "例题 Worked example"), b.marks ? pill(`${b.marks} 分`) : null), prompt.el, read, list, ans, ctrl);
}

function englishBlock(b) {
  return h("section", { class: "eng block" }, h("div", { class: "label" }, icon("read", 17), "读题英语 Exam English"),
    b.items.map(it => h("div", { class: "eng-row" }, h("b", { lang: "en" }, line(it.phrase)), line(it.zh), it.watch ? line(it.watch, "span", "watch") : null)));
}
function futureBlock(b) {
  const deep = b.deep && typeof b.deep === "object" ? b.deep : b.deep ? { body: String(b.deep) } : null;
  return h("section", { class: "future block" }, h("div", { class: "fh" }, h("div", { class: "label" }, icon("compass", 18), "以后用在哪里 Where this leads"), prose(b.short || b.md || "")),
    deep ? h("details", { ontoggle: e => e.target.open && typeset(e.target) }, h("summary", null, `再往深一步：${deep.title || ""}`), prose(deep.body || "")) : null);
}
export const nothing = empty;
