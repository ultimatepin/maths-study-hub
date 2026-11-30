/* Past papers: the list, one paper's answer sheet (timed or study) and practice by topic. The site holds no question
   text: the question is seen as pictures from the local pack, in the PDF beside the sheet, or in another tab; the gate
   asks which conditions it states and what it wants. Obsolete parts are shown with their answers and never count. */
import { sum, uniq, newId, agoZh, minsZh, clock, pct, clamp, ymd } from "./util.js";
import { h, put, add, btn, pill, icon, line, typeset, toast, being, empty, armed, scrollTo, celebrate } from "./core.js";
import { Data, loadCourse, loadPapers, loadPaper, componentName, counts } from "./data.js";
import { Store } from "./store.js";
import { href, go, refresh, onLeave, Router } from "./router.js";
import { Care, readGate, checkStrip, stepBar, stepsFor, KIND_ZH, causeOfKind, CONF_ZH } from "./reading.js";
import { checkAnswer, matchTrap, specOfPart, statusLine, canCheck, STATUS_KIND, schemeRows, marksOfRows, autoRows, markTable, foldBtn, showAnswer, codeChip } from "./marking.js";
import { numberInput, levelNote } from "./questions.js";
import { openPack, covers, entry, questionImages, importButton, waitSeconds } from "./pack.js";
import { useTerms } from "./terms.js";

export const STATUS = { current: ["现行考纲", "In syllabus"], part: ["部分超纲", "Partly obsolete"], obsolete: ["已移出考纲", "Obsolete"] };
export const OPTIONAL = "可选，不影响任何成绩";
export const statusPill = s => h("span", { class: `pill st-${s}` }, `${STATUS[s][0]} ${STATUS[s][1]}`);
const ORDER = ["P2", "P3", "P5", "FP1", "FP2", "FM", "FS"];
const rank = k => (ORDER.includes(k) ? ORDER.indexOf(k) : 99);
const MONTH = { March: 1, June: 2, November: 3 };
const when = p => (p.year || 0) * 10 + (MONTH[String(p.series).split(" ")[0]] || 0);
const compText = p => (Data.byId[p.course] ? componentName(p.course, p.component) : p.component);
export const currentMarks = p => sum(p.questions.flatMap(q => q.parts.filter(counts).map(x => x.marks)));
export const countsOf = p => (p.questions ? { n: p.questions.length, current: p.questions.filter(q => q.status === "current").length, part: p.questions.filter(q => q.status === "part").length, obsolete: p.questions.filter(q => q.status === "obsolete").length } : p);

// marks of the current parts only. Timed: every question counts once handed in; study: the questions that were marked.
export function score(p, open) {
  const per = {}, qs = {};
  let got = 0, max = 0;
  for (const q of p.questions) {
    const live = q.parts.filter(counts), s = open.q[q.key] || {};
    if (!live.length) continue;
    const m = sum(live.map(x => x.marks)), ts = Object.values(s.parts || {}), counted = open.mode === "timed" ? open.stage === "mark" : s.done || ts.some(t => t.done);
    if (!counted) continue;
    const g = Math.min(m, sum(ts.map(t => t.got || 0)));
    qs[q.key] = [g, m];
    got += g; max += m;
    if (q.chapter) { const k = (per[q.chapter] ||= [0, 0]); k[0] += g; k[1] += m; }
  }
  return { got, max, per, q: qs };
}
// one question of topic practice, added to the day's record of its chapter
export function addTopic(rec, { id, got, max, course, chapter, title, now = Date.now() }) {
  const r = rec ? { ...rec, items: rec.items.filter(i => i.q !== id) } : { id: `topic-${course}-${chapter}-${ymd(now)}`, course, kind: "paper", title, chapters: [chapter], at: now, items: [] };
  r.items.push({ q: id, got, max });
  r.got = sum(r.items.map(i => i.got)); r.max = sum(r.items.map(i => i.max));
  r.per = { [chapter]: [r.got, r.max] };
  r.done = now;
  return r;
}

// the syllabus counts: one green pill when nothing in the paper is out of it
const countPills = (k, long = false) => {
  const t = s => (long ? ` ${STATUS[s].join(" ")}` : { current: "现行", part: "部分超纲", obsolete: "已移出" }[s]);
  if (!k.part && !k.obsolete) return k.n || k.current ? [h("span", { class: "pill st-current" }, long ? `全部 ${k.n || k.current} 题 ${STATUS.current.join(" ")}` : `${k.n || k.current} 题，全部现行`)] : [];
  return ["current", "part", "obsolete"].filter(s => k[s]).map(s => h("span", { class: `pill st-${s}` }, `${k[s]} 题${t(s)}${long && s === "obsolete" ? `，${OPTIONAL}` : ""}`));
};
const ext = (url, text, cls = "") => (url ? h("a", { class: "btn " + cls, href: url, target: "_blank", rel: "noopener noreferrer" }, icon("open", 16), text) : null);
const links = p => h("div", { class: "row" }, ext(p.qp, "打开试卷 Question paper"), ext(p.ms, "官方评分标准 Mark scheme"));
const offerPack = (text, onDone = refresh) => h("div", { class: "banner" }, h("span", null, text), importButton({ onDone }));

// ====================================================================== the list
export async function viewPapers() {
  const papers = await loadPapers();
  if (!papers.length) return { title: "真题", el: h("div", { class: "wrap" }, h("h1", null, "真题", h("span", { class: "en" }, "Past papers")), being("真题目录")) };
  await openPack();
  const f = { comp: "", series: "", topic: "", status: "", done: "", ...Store.pref("paperFilter", {}) };
  const comps = uniq(papers.map(p => p.component)).sort((a, b) => rank(a) - rank(b) || String(a).localeCompare(String(b)));
  const topics = Data.courses.flatMap(c => c.chapters.filter(ch => papers.some(p => p.course === c.id && p.chapters.includes(ch.id))).map(ch => [`${c.id}/${ch.id}`, `${c.zh} · ${ch.zh || ch.title}`]));
  const list = h("div", { class: "stack mid" }), info = h("span", { class: "muted small" }), anyOld = papers.some(p => p.part > 0 || p.obsolete > 0);
  const doneOf = p => Store.data.papers[p.paper]?.hist?.length > 0;
  const keep = p => (!f.comp || p.component === f.comp) && (!f.series || p.series === f.series) && (!f.topic || (f.topic.startsWith(p.course + "/") && p.chapters.includes(f.topic.slice(p.course.length + 1))))
    && (!f.status || (f.status === "ready" ? p.ready : f.status === "current" ? p.ready && !p.part && !p.obsolete : p.part > 0 || p.obsolete > 0)) && (!f.done || (f.done === "yes") === doneOf(p));
  const sel = (k, name, opts) => h("label", null, name, h("select", { onchange: e => { f[k] = e.target.value; Store.setPref("paperFilter", { ...f }); draw(); } }, h("option", { value: "" }, "全部"), opts.map(([v, t]) => h("option", { value: v, selected: f[k] === v }, t))));
  const card = p => {
    const st = Store.data.papers[p.paper], last = st?.hist?.at(-1);
    return h("div", { class: "pcard" }, h("div", { class: "stack tight" },
      h("div", { class: "row tight" }, h("span", { class: "t" }, p.series || p.paper), h("span", { class: "muted small" }, [p.code, p.minutes ? minsZh(p.minutes) : "", p.total ? `${p.total} 分` : ""].filter(Boolean).join(" · "))),
      h("div", { class: "row tight" }, p.ready ? countPills(countsOf(p)) : pill("答题纸还在编写，先用链接"),
        covers(p.paper) ? pill("题目包里有", "accent") : null, st?.open ? pill("没做完", "sun") : null, last ? pill(`上次 ${last.got} / ${last.max} · ${agoZh(last.done)}`, last.got / last.max >= 0.8 ? "good" : "") : null)),
    h("div", { class: "row tight" }, p.ready ? h("a", { class: "btn small primary", href: href("paper", p.paper) }, st?.open ? "接着做" : "答题纸") : null, p.qp ? h("a", { class: "btn small", href: p.qp, target: "_blank", rel: "noopener noreferrer" }, "试卷") : null, p.ms ? h("a", { class: "btn small", href: p.ms, target: "_blank", rel: "noopener noreferrer" }, "评分标准") : null));
  };
  const draw = () => {
    const hits = papers.filter(keep);
    info.textContent = `${hits.length} 份，${hits.filter(p => p.ready).length} 份有答题纸`;
    put(list, hits.length ? comps.filter(k => hits.some(p => p.component === k)).map(k => {
      const ps = hits.filter(p => p.component === k).sort((a, b) => when(b) - when(a)), c = Data.byId[ps[0].course];
      return h("section", { class: "stack cc", style: { "--h": String(c?.hue ?? 228) } }, h("h2", null, compText(ps[0]), h("span", { class: "en" }, `${c?.code || ""} ${k}`)), h("div", { class: "panel" }, ps.map(card)));
    }) : empty("没有符合条件的试卷。"));
  };
  if (!anyOld && (f.status === "current" || f.status === "old")) f.status = "";
  draw();
  const series = uniq(papers.slice().sort((a, b) => when(b) - when(a)).map(p => p.series).filter(Boolean));
  return { title: "真题", el: h("div", { class: "wrap" }, h("div", { class: "section-head" }, h("h1", null, "真题", h("span", { class: "en" }, "Past papers")), info),
    h("p", { class: "muted" }, "答题纸、解答和评分讲解在这里，题目看题目包里的图片或原来网站上的试卷。", anyOld ? `超纲的题都标了出来，${OPTIONAL}。` : ""),
    h("div", { class: "filters" }, sel("comp", "试卷 Component", comps.map(k => [k, `${compText(papers.find(p => p.component === k))} ${k}`])), sel("series", "考季 Series", series.map(s => [s, s])), topics.length ? sel("topic", "专题 Topic", topics) : null, sel("status", anyOld ? "考纲 Syllabus" : "答题纸", [["ready", "有答题纸"], ...(anyOld ? [["current", "全部现行"], ["old", "含超纲题"]] : [])]), sel("done", "做过没有", [["no", "没做过"], ["yes", "做过"]])), list) };
}

// ====================================================================== by topic
async function topicRows(cid, ch) {
  const mine = (await loadPapers()).filter(p => p.course === cid && p.ready && p.chapters.includes(ch));
  const full = (await Promise.all(mine.map(p => loadPaper(p.paper)))).filter(Boolean);
  return full.sort((a, b) => when(b) - when(a)).flatMap(p => p.questions.filter(q => q.chapter === ch).map(q => ({ p, q })));
}
const topicLink = (cid, ch, { p, q }) => `${href("paper", p.paper)}?q=${encodeURIComponent(q.key)}&topic=${encodeURIComponent(`${cid}/${ch}`)}`;
export async function viewTopic(cid, ch) {
  const [c, rows] = await Promise.all([loadCourse(cid), topicRows(cid, ch), openPack()]);
  const title = c?.ch[ch]?.zh || ch, live = rows.filter(r => r.q.status !== "obsolete");
  const last = ({ p, q }) => { const t = Store.data.answers[`${p.paper}#${q.key}`]?.a.at(-1); return t?.max ? t : null; };
  const next = live.find(r => !last(r));
  return { title: `真题：${title}`, el: h("div", { class: "wrap cc", style: { "--h": String(c?.meta.hue ?? 228) } }, h("nav", { class: "crumb" }, h("a", { href: href("tests", cid) }, "练习与测试"), "›", h("a", { href: href("c", cid, ch) }, title)), h("div", { class: "section-head" }, h("h1", null, `${title}：真题`, h("span", { class: "en" }, "By topic")), next ? h("a", { class: "btn primary", href: topicLink(cid, ch, next) }, "做下一道没做过的") : null),
    rows.length ? h("div", { class: "panel" }, rows.map(r => { const { p, q } = r, t = last(r); return h("div", { class: "pcard" }, h("div", { class: "stack tight" }, h("div", { class: "row tight" }, h("span", { class: "t" }, `${p.series} 第 ${q.n} 题`), h("span", { class: "muted small" }, `${p.code} · ${q.marks} 分`), q.status !== "current" ? statusPill(q.status) : null, t ? pill(`上次 ${t.got} / ${t.max}`, t.got === t.max ? "good" : "") : null)), h("div", null, h("a", { class: "btn small primary", href: topicLink(cid, ch, r) }, t ? "再做" : "做这题"))); })) : being("这个专题的真题")) };
}

// ====================================================================== one paper
const own = new Map(); // his own PDF, for this session only
export async function viewPaper(pid) {
  const [p] = await Promise.all([loadPaper(pid), openPack()]);
  if (!p) {
    const idx = (await loadPapers()).find(x => x.paper === pid);
    return { title: "真题", el: h("div", { class: "wrap narrow" }, h("h1", null, idx ? `${idx.code || ""} ${idx.series || ""}` : pid), being("这份试卷的答题纸"), idx ? links(idx) : null, h("div", null, h("a", { class: "btn", href: "#/papers" }, "回到真题"))) };
  }
  const c = await loadCourse(p.course);
  useTerms(c);
  const rec = Store.paper(pid), want = Router.query.get("q"), mode = Router.query.get("mode"), topic = Router.query.get("topic"), title = `${p.code || pid} ${p.series || ""}`;
  if (topic && p.questions.some(q => q.key === want)) {
    const [cid, ch] = topic.split("/"), rows = await topicRows(cid, ch);
    rec.topic = rec.topic && rec.topic.q ? rec.topic : { id: newId("p"), mode: "study", at: Date.now(), started: Date.now(), stage: "answer", q: {} };
    return { title, el: sheet(p, c, { open: rec.topic, only: want, topic: { cid, ch, rows, at: rows.findIndex(r => r.p.paper === pid && r.q.key === want), title: c?.ch[ch]?.zh || ch } }) };
  }
  if (!rec.open && (mode === "study" || mode === "timed")) begin(p, mode);
  return { title, el: rec.open ? sheet(p, c, { open: rec.open, want }) : cover(p, c, rec) };
}
function begin(p, mode) {
  const rec = Store.paper(p.paper);
  rec.open = { id: newId("p"), mode, at: Date.now(), started: Date.now(), endsAt: mode === "timed" && p.minutes ? Date.now() + p.minutes * 60000 : null, stage: "answer", q: {} };
  Store.touchPaper(p.paper);
}
function cover(p, c, rec) {
  const k = countsOf(p), cur = currentMarks(p), start = m => { begin(p, m); refresh(); window.scrollTo(0, 0); };
  return h("div", { class: "wrap narrow cc", style: { "--h": String(c?.meta.hue ?? 228) } }, h("nav", { class: "crumb" }, h("a", { href: "#/papers" }, "真题"), "›", h("span", null, compText(p))),
    h("section", { class: "panel pad stack" }, h("div", { class: "course-head" }, h("span", { class: "code" }, compText(p)), h("h1", null, p.code || p.paper, h("span", { class: "en" }, p.series || ""))),
      h("div", { class: "facts" }, [[p.minutes ? `${p.minutes} 分钟` : "—", "时间"], [`${p.total ?? cur} 分`, "总分"], [k.n, "题数"], cur !== (p.total ?? cur) ? [`${cur} 分`, "其中现行考纲"] : null].filter(Boolean).map(([v, t]) => h("div", null, h("span", { class: "big-num tnum" }, v), h("span", { class: "muted small" }, t)))),
      h("div", { class: "row tight" }, countPills(k, true)),
      p.note ? h("p", { class: "muted" }, line(p.note)) : null, links(p),
      h("div", { class: "row" }, btn([icon("clock", 17), `计时模考${p.minutes ? ` ${p.minutes} 分钟` : ""} Timed`], () => start("timed"), "primary"), btn([icon("read", 17), "边做边判 Study"], () => start("study"))),
      h("p", { class: "muted small" }, "计时：做完一起判分。边做边判：每做一题就对评分标准。两种都先过读题这一关。")),
    covers(p.paper) ? null : offerPack("导入题目包以后，这份试卷的题目图片会直接出现在答题纸上。"),
    rec.hist.length ? h("section", { class: "stack" }, h("h2", null, "做过的记录"), h("div", { class: "panel" }, [...rec.hist].reverse().map(t => h("div", { class: "pcard" }, h("div", null, h("b", { class: "tnum" }, `${t.got} / ${t.max} 分`), h("span", { class: "muted" }, ` · ${pct(t.got / t.max)} · ${t.mode === "timed" ? "计时" : "边做边判"} · ${agoZh(t.done)}`)), h("div", { class: "chips" }, Object.entries(t.q || {}).map(([n, [g, m]]) => pill(`${n}: ${g}/${m}`, g === m ? "good" : g ? "" : "warn"))))))) : null,
    h("details", { class: "panel pad", ontoggle: e => e.target.open && typeset(e.target) }, h("summary", { class: "strong" }, "每题考什么（先读题的话，别急着看）"), h("div", { class: "stack", style: { marginTop: "10px" } }, p.questions.map(q => h("div", { class: "row top" }, h("b", { class: "tnum" }, `${q.n}.`), h("div", { class: "grow" }, line(q.about || ""), h("span", { class: "muted small" }, ` ${q.marks} 分 · ${c?.ch[q.chapter]?.zh || q.chapter || ""}`)), q.status !== "current" ? statusPill(q.status) : null)))));
}

// ---------- the PDF beside the sheet (when the pack does not have the paper) ----------
function pdfPane(p, { allowMs }) {
  let kind = own.has(p.paper) ? "own" : p.qp ? "qp" : null, page = 1, shownAs = null;
  const bar = h("div", { class: "pane-bar" }), hold = h("div", { style: { display: "contents" } }), el = h("div", { class: "pane-pdf", role: "region", "aria-label": "试卷" }, bar, hold);
  const file = h("input", { type: "file", accept: "application/pdf,.pdf", hidden: true, onchange: e => { const f = e.target.files[0]; if (!f) return; const old = own.get(p.paper); if (old) URL.revokeObjectURL(old); own.set(p.paper, URL.createObjectURL(f)); kind = "own"; draw(); } });
  const url = () => (kind === "own" ? own.get(p.paper) : kind === "ms" ? p.ms : p.qp);
  // only on a wide screen: a phone would download the file instead of showing it
  const wide = window.matchMedia("(min-width: 1080px)");
  const draw = () => {
    const tab = (k, text) => h("button", { type: "button", class: "btn small", "aria-pressed": String(kind === k), onclick: () => { kind = k; page = 1; draw(); } }, text);
    put(bar, p.qp ? tab("qp", "试卷") : null, p.ms && allowMs() ? tab("ms", "评分标准") : null, own.has(p.paper) ? tab("own", "我的 PDF") : null,
      btn(own.has(p.paper) ? "换一份 PDF" : "用我自己的 PDF", () => file.click(), "small ghost"), h("span", { class: "grow" }), url() ? ext(`${url()}#page=${page}`, "新标签", "small ghost") : null, file);
    const src = url() && wide.matches ? `${url()}#page=${page}` : "";
    if (src === shownAs) return;
    shownAs = src;
    // a fresh frame every time: the viewer ignores a new #page on the document it already shows
    put(hold, src ? h("iframe", { src, title: kind === "ms" ? "官方评分标准" : "试卷", referrerpolicy: "no-referrer" }) : h("div", { class: "blank" }, "这份试卷没有链接。可以用上面的按钮打开你自己的 PDF。"));
  };
  draw();
  wide.addEventListener("change", draw);
  onLeave(() => wide.removeEventListener("change", draw));
  return { el, go(n) { if (kind === "ms") kind = own.has(p.paper) ? "own" : "qp"; page = n || 1; draw(); }, refresh: draw, get visible() { return el.offsetParent !== null; }, url };
}
function divider(split) {
  const el = h("div", { class: "divider", role: "separator", tabindex: "0", "aria-orientation": "vertical", "aria-label": "拖动调整左右宽度", "aria-valuemin": "25", "aria-valuemax": "75" });
  const set = x => { const v = Math.round(clamp(x, 25, 75)); split.style.setProperty("--left", v + "%"); el.setAttribute("aria-valuenow", String(v)); return v; };
  let v = set(Store.pref("split", 52));
  const move = e => { const r = split.getBoundingClientRect(); v = set(100 * (e.clientX - r.left) / r.width); };
  const up = () => { el.classList.remove("drag"); document.body.classList.remove("dragging"); el.removeEventListener("pointermove", move); Store.setPref("split", v); };
  el.addEventListener("pointerdown", e => { e.preventDefault(); el.setPointerCapture(e.pointerId); el.classList.add("drag"); document.body.classList.add("dragging"); el.addEventListener("pointermove", move); });
  el.addEventListener("pointerup", up);
  el.addEventListener("pointercancel", up);
  el.addEventListener("keydown", e => { const d = { ArrowLeft: -2, ArrowRight: 2 }[e.key]; if (d) { e.preventDefault(); v = set(v + d); Store.setPref("split", v); } });
  return el;
}

// ====================================================================== the answer sheet
// open: the attempt {mode, stage, q: {key: state}}; only + topic: one question of topic practice
function sheet(p, c, { open, want = null, only = null, topic = null }) {
  const rec = Store.paper(p.paper), timed = open.mode === "timed", packed = covers(p.paper), qs = only ? p.questions.filter(q => q.key === only) : p.questions;
  const save = () => { open.at = Date.now(); Store.touchPaper(p.paper); };
  const marking = () => open.stage === "mark" || !timed;
  const pane = packed ? null : pdfPane(p, { allowMs: () => open.stage === "mark" || !timed });
  const body = h("div", { class: "stack mid" }), side = h("div", { class: "pane-sheet" }), top = h("div", { class: "lockrow stick" }), navbox = h("div", { class: "tnav", role: "group", "aria-label": "题号" });
  const cards = new Map(), stOf = q => (open.q[q.key] ||= {});
  const timer = open.endsAt && open.stage === "answer" ? h("span", { class: "timer", role: "timer" }) : null;
  const jump = q => {
    const url = pane?.url() || p.qp;
    if (!q.page || !url || entry(p.paper, q.key)) return null;
    return btn(`第 ${q.page} 页`, () => { if (pane?.visible) pane.go(q.page); else window.open(`${pane?.url() || p.qp}#page=${q.page}`, "_blank", "noopener"); }, "small ghost", { title: "把试卷翻到这一页" });
  };
  const discard = () => { if (topic) { delete open.q[only]; } else rec.open = null; Store.touchPaper(p.paper); refresh(); window.scrollTo(0, 0); };
  const drawTop = () => {
    const t = score(p, open), prev = topic?.rows[topic.at - 1], next = topic?.rows[topic.at + 1];
    const wide = pane ? btn("全宽", () => document.body.classList.toggle("rail-off"), "small ghost only-wide", { title: "收起或展开左边的导航" }) : null;
    if (topic) put(top, h("b", null, `专题：${topic.title}`), h("span", { class: "muted tnum" }, `${topic.at + 1} / ${topic.rows.length}`), h("span", { class: "grow" }), wide, stOf(qs[0]).done ? btn("重做这题", discard, "small") : null,
      prev ? h("a", { class: "btn small", href: topicLink(topic.cid, topic.ch, prev) }, "上一题") : null, next ? h("a", { class: "btn small primary", href: topicLink(topic.cid, topic.ch, next) }, "下一题") : null, h("a", { class: "btn small ghost", href: href("topic", topic.cid, topic.ch) }, "全部"));
    else {
      put(top, h("b", null, `${p.code || p.paper} · ${p.series || ""}`), timer, h("span", { class: "muted tnum" }, marking() ? `${t.got} / ${t.max} 分` : `${p.questions.filter(q => stOf(q).sent).length} / ${p.questions.filter(q => q.status !== "obsolete").length} 题已答`), h("span", { class: "grow" }), wide,
        timed && open.stage === "answer" ? armed("交卷", "再点一次交卷", handIn, "small primary") : btn(timed ? "看结果" : "结束，保存结果", finish, "small primary"), armed("放弃", "再点一次放弃这次作答", discard, "small ghost"));
      put(navbox, p.questions.map(q => { const s = stOf(q); return h("button", { type: "button", class: q.status === "obsolete" ? "" : s.done ? (s.got === s.max ? "ok" : "no") : s.sent ? "ans" : "", "aria-label": `第 ${q.n} 题，${STATUS[q.status][0]}`, title: STATUS[q.status][0], onclick: () => { scrollTo(cards.get(q.key)); if (pane?.visible && q.page) pane.go(q.page); } }, q.n); }));
    }
  };
  const redraw = q => { const el = questionBox(q); cards.get(q.key).replaceWith(el); cards.set(q.key, el); typeset(el); drawTop(); pane?.refresh(); };

  function questionBox(q) {
    const s = stOf(q), box = h("article", { class: "q pq", "data-q": q.key, "aria-label": `第 ${q.n} 题` });
    box.append(h("div", { class: "qh" }, h("span", { class: "strong" }, only ? `${p.series} 第 ${q.n} 题` : `第 ${q.n} 题`), pill(`${q.marks} 分`), statusPill(q.status), q.status === "obsolete" ? pill(OPTIONAL) : null, h("span", { class: "grow" }), jump(q)));
    if (q.status !== "current" && q.status_note) box.append(h("div", { class: "obs-note s-" + q.status }, q.status_note.zh ? line(q.status_note.zh, "div") : null, q.status_note.en ? line(q.status_note.en, "div", "muted small") : null));
    const images = questionImages(p.paper, q.key, `第 ${q.n} 题`);
    if (images) box.append(images);
    if (q.status === "obsolete") { box.append(...q.parts.map(x => answerOnly(q, x))); return box; }
    if (marking() && (s.sent || open.stage === "mark")) { markBox(box, q, s); return box; }
    if (s.sent) { box.append(h("div", { class: "lockrow" }, icon("check", 16), h("span", { class: "grow" }, "已记下", s.conf ? h("span", { class: "muted" }, `（${CONF_ZH[s.conf]}）`) : null), btn("改答案", () => { s.sent = false; save(); redraw(q); }, "small"))); return box; }
    const level = (s.level ??= q.read ? Care.level : 0), steps = q.read ? stepsFor(level, { read: q.read, timed, paper: true, images: !!images }) : [], area = h("div", { class: "stack" });
    let gate = null;
    if (steps.length && !s.gate) {
      let begun = false;
      const begin = () => { begun = true; Care.watch.delete(follow); };
      const follow = () => { Care.watch.delete(follow); if (!begun && box.isConnected) { s.level = Care.level; redraw(q); } };
      Care.watch.add(follow);
      for (const ev of ["pointerdown", "keydown", "click"]) box.addEventListener(ev, begin, { once: true, capture: true });
      gate = readGate({ read: q.read, seed: `${p.paper}:${q.key}`, level, timed, paper: true, images: !!images, wait: images ? waitSeconds(q.marks) : 0, onSlip: ({ chosen }) => { s.chosen = chosen; s.slip = true; Care.slip({ q: `${p.paper}#${q.key}` }); save(); }, onPass: (r, focus) => { s.gate = { target: r.target, missed: r.missed }; save(); answers(focus); } });
      box.append(gate.el, area);
    } else { if (steps.includes("target")) box.append(h("div", { class: "rg-asks" }, icon("target", 16), h("span", null, "要你给出 ", line(q.read.asks)))); box.append(area); answers(false); }
    return box;

    function answers(focus) {
      s.t0 ||= Date.now();
      const strip = h("div"), live = q.parts.filter(counts);
      let check = null, first = null;
      const filled = x => { const r = s.r?.[x.n] || {}; return r.paper || x.answer.some((a, i) => canCheck(a) && String(r[i] ?? "").trim()); };
      const send = conf => { s.conf = conf || null; s.sent = true; s.t = Math.round((Date.now() - s.t0) / 1000); save(); redraw(q); };
      const ready = () => {
        if (!live.some(filled)) { put(strip); check = null; return; }
        if (check) return;
        if (steps.includes("check")) { gate?.el.querySelector(".rg-steps")?.replaceWith(stepBar(steps, "check")); check = checkStrip({ form: q.read.form, parts: live.length, onSend: send }); put(strip, check.el); typeset(strip); } else { check = { focus() {} }; put(strip, h("div", null, btn(timed ? "记下答案" : "去判分", () => send(null), "small primary"))); }
      };
      put(area, q.parts.map(x => {
        if (!counts(x)) return answerOnly(q, x);
        const r = ((s.r ||= {})[x.n] ||= {}), boxes = x.answer.map((a, i) => (canCheck(a) ? numberInput({ id: `a-${q.key}-${x.n}-${i}`, value: r[i] ?? "", label: `${q.n}${x.n ? ` (${x.n})` : ""} ${a.label || "答案"}`, lab: a.label || null, unit: a.unit, onInput: v => { r[i] = v; save(); ready(); }, onEnter: () => { ready(); check?.focus(); } }) : null)).filter(Boolean);
        const tick = h("input", { type: "checkbox", checked: !!r.paper, onchange: e => { r.paper = e.target.checked; save(); ready(); } });
        first ||= boxes[0]?.inp || tick;
        return h("div", { class: "part" }, x.n ? h("div", { class: "row tight" }, h("span", { class: "ph" }, `(${x.n})`), h("span", { class: "muted small" }, `${x.marks} 分`)) : null, boxes.map(b => b.el), boxes.length ? null : h("label", { class: "tick-row" }, tick, h("span", null, "写在纸上，做完了 ", h("span", { class: "muted", lang: "en" }, "Done on paper"))));
      }), strip);
      typeset(area);
      ready();
      if (focus) first?.focus({ preventScroll: true });
    }
  }

  // answers, scheme and solution of a part that does not count: open at once, nothing to fill in
  function answerOnly(q, x) {
    return h("div", { class: "part" }, h("div", { class: "row tight" }, x.n ? h("span", { class: "ph" }, `(${x.n})`) : null, h("span", { class: "muted small" }, `${x.marks} 分`), q.status !== "obsolete" ? [statusPill("obsolete"), pill(OPTIONAL)] : null),
      h("div", { class: "foldrow" }, x.answer.length ? foldBtn("答案 Answer", () => answerList(q, x)) : null, x.scheme.length ? foldBtn("评分讲解 Mark scheme", () => schemeList(x)) : null, x.solution ? foldBtn("我们的解答 Our worked solution", x.solution) : null, p.ms && marking() ? ext(p.ms, "官方评分标准 Mark scheme", "small") : null));
  }
  const answerList = (q, x) => h("div", { class: "stack tight" }, x.answer.map(a => h("div", null, a.label ? [line(a.label), " = "] : null, line(canCheck(a) ? showAnswer(specOfPart(a, q.read), { tex: a.exact }) : a.exact ? `$${a.exact}$` : String(a.value ?? a.text ?? "")))));
  const schemeList = x => h("div", { class: "stack tight" }, x.scheme.map(m => h("div", { class: "sm" }, h("div", { class: "smr" }, codeChip(m.code || "B1"), h("span", null, line(m.for || ""), m.zh ? h("span", { class: "muted" }, " ", line(m.zh)) : null)))));

  // ---------- marking one question ----------
  function judge(q, x, s) {
    const r = s.r?.[x.n] || {}, auto = x.answer.map((a, i) => (canCheck(a) ? { a, said: String(r[i] ?? ""), spec: specOfPart(a, q.read) } : null)).filter(Boolean);
    for (const k of auto) { k.res = checkAnswer(k.said, k.spec); k.ok = k.res.status === "right" || !!r.override; k.trap = k.ok || k.res.status === "empty" ? null : matchTrap({ ...k.spec }, k.said, x.traps); }
    return { auto, ok: auto.length ? auto.every(k => k.ok) : null, some: auto.some(k => k.said.trim()) };
  }
  function autoBox(j, diag) {
    return h("div", { class: "fb " + (j.ok ? "good" : j.some ? "bad" : "neutral") }, j.auto.map(k => {
      const told = !!k.said.trim(), status = STATUS_KIND[k.res.status], zh = k.trap?.why || (k.ok ? "" : statusLine(k.res, k.spec)), kind = k.trap?.kind || status;
      if (!k.ok && told) diag.push(k.trap ? { kind: k.trap.kind || "method", cause: causeOfKind(k.trap.kind || "method"), text: k.trap.why || "" } : status ? { kind: status, cause: causeOfKind(status), text: zh } : null);
      return h("div", { class: "stack tight" }, h("div", null, k.a.label ? [line(k.a.label), "："] : null, told ? [h("b", null, k.said), k.ok ? "，对了。" : "，正确的是 "] : "没有填，答案是 ", k.ok ? null : line(showAnswer(k.spec, { tex: k.a.exact }))), !k.ok && told && (zh || kind) ? h("div", { class: "trapline" }, kind ? pill(KIND_ZH[kind] || kind, "warn") : null, line(zh || "")) : null);
    }));
  }
  // what it tests, and where that is taught: only after he has answered
  function topicLine(q) {
    const taught = uniq([q.concept, ...q.also].map(k => c?.teacherOf[k]).filter(id => c?.lessons[id]?.ready)).map(id => c.lessons[id]);
    return q.about || taught.length ? h("div", { class: "row tight small" }, q.about ? h("span", null, h("span", { class: "muted" }, "这题考 "), line(q.about)) : null, taught.slice(0, 3).map(l => h("a", { href: href("l", l.id) }, l.zh || l.title))) : null;
  }
  function markBox(box, q, s) {
    box.append(topicLine(q) || "");
    const before = Care.level, note = h("div", { class: "muted small" }), tables = [], diag = [];
    let earlierWrong = false;
    for (const x of q.parts) {
      if (!counts(x)) { box.append(answerOnly(q, x)); continue; }
      const j = judge(q, x, s), rows = schemeRows(x.scheme), t = ((s.parts ||= {})[x.n] ||= {}), part = h("div", { class: "part" }, x.n ? h("div", { class: "row tight" }, h("span", { class: "ph" }, `(${x.n})`), h("span", { class: "muted small" }, `${x.marks} 分`)) : null);
      if (j.auto.length) part.append(autoBox(j, diag));
      if (x.key_note) part.append(h("div", { class: "obs-note" }, line(x.key_note)));
      if (rows.length) {
        const a = j.ok === null || !(j.some || j.ok) ? { proved: [], failed: [] } : autoRows(rows, j.ok);
        const table = markTable({ id: `${q.key}-${x.n}`, rows, ticks: t.ticks, ...a, done: !!t.done, causes: (t.causes ||= {}), ft: x.ft, ftOn: earlierWrong,
          onChange: v => { t.ticks = v; save(); }, onDone: r => { t.done = true; t.got = r.got; t.max = r.max; settle(); }, onEdit: () => { t.done = false; s.done = false; save(); drawTop(); },
          onCause: (k, cause) => { t.causes[k] = cause; classify(); save(); }, onOverride: () => { (s.r ||= {})[x.n] = { ...(s.r[x.n] || {}), override: true }; save(); redraw(q); } });
        tables.push({ t, table });
        part.append(h("div", { class: "label" }, "对着你的过程，一行一行地勾 Mark scheme"), table.el);
      } else { t.done = true; t.got = j.ok ? x.marks : 0; t.max = x.marks; tables.push({ t }); }
      if (x.alt.length) part.append(h("details", { class: "small", ontoggle: e => e.target.open && typeset(e.target) }, h("summary", { class: "muted" }, "别的做法怎么给分"), x.alt.map(v => h("div", null, line(v)))));
      if (x.common) part.append(h("div", { class: "muted small" }, h("b", null, "常见的丢分 "), line(x.common)));
      part.append(h("div", { class: "foldrow" }, x.answer.length ? foldBtn("答案 Answer", () => answerList(q, x)) : null, x.solution ? foldBtn("我们的解答 Our worked solution", x.solution) : null, p.ms ? ext(x.ms_page || q.ms_page ? `${p.ms}#page=${x.ms_page || q.ms_page}` : p.ms, "官方评分标准", "small") : null));
      box.append(part);
      if (j.ok === false) earlierWrong = true;
    }
    box.append(note);
    box.finishTables = () => tables.forEach(k => { if (!k.t.done) k.table?.finish(); });
    function settle() {
      if (!tables.every(k => k.t.done)) { save(); return; }
      s.got = sum(tables.map(k => k.t.got || 0)); s.max = sum(tables.map(k => k.t.max || 0));
      s.done = true;
      if (!s.logged) {
        s.logged = true;
        const ok = s.got === s.max, d = diag.find(Boolean);
        if (s.sent) Store.answer(`${p.paper}#${q.key}`, { ok: s.got >= s.max - (s.max >= 3 ? 1 : 0), got: s.got, max: s.max, conf: s.conf || null });
        if (q.read && s.sent) { s.cause = ok ? null : d ? d.cause : "pending"; s.log = Care.attempt({ q: `${p.paper}#${q.key}`, course: p.course, where: "paper", ref: p.paper, level: s.level || 0, target: s.gate ? s.gate.target : null, missed: s.gate?.missed || 0, ok, cause: s.cause, kind: ok ? null : d?.kind || null, asked: q.read.asks, said: ok && s.slip ? String(s.chosen || "") : said(s), why: d?.text || "", t: s.t || 0, exp: 0, conf: s.conf || null }); }
      } else if (s.sent) Store.amend(`${p.paper}#${q.key}`, { got: s.got, max: s.max });
      if (topic && q.chapter) Store.recordTest(addTopic(Store.data.tests[`topic-${p.course}-${q.chapter}-${ymd(Date.now())}`], { id: `${p.paper}#${q.key}`, got: s.got, max: s.max, course: p.course, chapter: q.chapter, title: `专题真题：${topic.title}` }));
      classify();
      save(); drawTop(); pane?.refresh();
      put(note, levelNote(before));
    }
    function classify() {
      const order = ["misread", "slip", "method", "unknown"], all = Object.values(s.parts || {}).flatMap(t => Object.values(t.causes || {})), cause = order.find(k => all.includes(k));
      if (!cause || !s.log || (s.cause !== "pending" && !(order.indexOf(cause) < order.indexOf(s.cause) && !diag.some(Boolean)))) return;
      s.cause = cause;
      Care.classify(s.log, cause);
      put(note, levelNote(before));
    }
    if (!s.done && tables.length && tables.every(k => k.t.done)) settle();
  }
  const said = s => Object.values(s.r || {}).flatMap(r => Object.entries(r).filter(([k]) => /^\d+$/.test(k)).map(([, v]) => v)).filter(Boolean).join("；").slice(0, 160);

  function handIn() { open.stage = "mark"; save(); toast("试卷已交。对着你的过程判分。"); refresh(); window.scrollTo(0, 0); }
  let sure = false;
  function finish() {
    const left = p.questions.filter(q => q.parts.some(counts) && (timed || stOf(q).sent) && !stOf(q).done);
    if (left.length && !sure) { sure = true; setTimeout(() => (sure = false), 6000); toast(`第 ${left.map(q => q.n).join("、")} 题还没点“判完了”。再点一次就按现在勾的保存。`); scrollTo(cards.get(left[0].key)); return; }
    left.forEach(q => cards.get(q.key)?.finishTables?.());
    const t = score(p, open);
    if (!t.max) { toast("还没有判过分的题。先做一题，或者点“放弃”。"); return; }
    rec.open = null;
    rec.hist = [...rec.hist, { id: open.id, at: open.started, done: Date.now(), mode: open.mode, course: p.course, got: t.got, max: t.max, per: t.per, q: t.q }].slice(-6);
    Store.touchPaper(p.paper);
    if (t.got / t.max >= 0.8) celebrate(80);
    refresh();
    window.scrollTo(0, 0);
  }
  if (timer) {
    const tick = () => { const left = Math.max(0, open.endsAt - Date.now()) / 1000; timer.textContent = `剩 ${clock(left)}`; timer.classList.toggle("low", left < 600); if (!left) { clearInterval(id); if (rec.open === open && open.stage === "answer") { toast("时间到，试卷已交。"); handIn(); } } };
    const id = setInterval(tick, 1000);
    onLeave(() => clearInterval(id));
    tick();
  }
  for (const q of qs) { const el = questionBox(q); cards.set(q.key, el); body.append(el); }
  drawTop();
  if (pane) { document.body.classList.add("split-on"); onLeave(() => document.body.classList.remove("split-on", "rail-off")); }
  add(side, h("div", { class: "row tight" }, ext(p.qp, "打开试卷 Question paper", "small"), marking() ? ext(p.ms, "官方评分标准 Mark scheme", "small") : null), packed ? null : offerPack("没有题目包，题目看试卷的 PDF。"), only ? null : navbox, body);
  const focus = only || want;
  if (focus) setTimeout(() => { const el = cards.get(focus), q = p.questions.find(x => x.key === focus); if (el && !only) scrollTo(el); if (q?.page && pane?.visible) pane.go(q.page); }, 250);
  if (!pane) return h("div", { class: "wrap narrow paper-page cc", style: { "--h": String(c?.meta.hue ?? 228) } }, top, side);
  const split = h("div", { class: "split" }, pane.el);
  add(split, divider(split), side);
  return h("div", { class: "wrap full paper-page cc", style: { "--h": String(c?.meta.hue ?? 228) } }, top, split);
}
