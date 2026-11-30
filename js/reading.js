/* Careful reading: the heart of the hub (APP-spec section 3). Self-contained.
   First half: pure functions (levels, steps, sentences, keys, speed, statistics), tested in dev/test_logic.mjs.
   Second half: the read-first gate, the check before sending and the cause picker, as DOM pieces. */
import { rng, shuffled, asList, newId } from "./util.js";
import { h, put, add, md, mdi, btn, icon, typeset, line, calm } from "./core.js";
import { Store } from "./store.js";

// ====================================================================== pure part

export const LEVELS = [
  { n: 0, zh: "放手", en: "Free", what: "直接答题" },
  { n: 1, zh: "提醒", en: "Remind", what: "先选题目要什么，交之前看一眼" },
  { n: 2, zh: "认真", en: "Careful", what: "先标关键词，再选题目要什么，交之前看一眼" },
  { n: 3, zh: "严格", en: "Strict", what: "一句一句读，标关键词，选题目要什么，交之前看一眼" },
];
export const RUN = 8; // careful answers in a row for one level less
export const CAUSES = [["misread", "读错题"], ["slip", "抄错 / 粗心"], ["method", "方法错"], ["unknown", "不会"]];
export const CAUSE_ZH = Object.fromEntries(CAUSES);
export const KIND_ZH = {
  "wrong-target": "答非所问", "missed-condition": "漏看条件", accuracy: "精度", form: "答案形式", "units-mode": "单位 / 角度制", inequality: "不等号",
  "ignored-hence": "没用 hence", "part-missing": "漏答一部分", "copied-wrong": "抄错", "defined-term": "术语", method: "方法", target: "目标选错", misread: "读错题", slip: "粗心",
};
const SLIPS = new Set(["accuracy", "copied-wrong"]);
export const causeOfKind = kind => (kind === "method" ? "method" : SLIPS.has(kind) ? "slip" : "misread");
export const isMisread = e => e.target === false || e.cause === "misread" || e.cause === "slip";
export const kindOfEntry = e => (e.kind && e.kind !== "method" ? e.kind : e.target === false ? "target" : e.cause);

// which steps this question goes through: read, mark, target, check
// (past papers have no text here; with the question pack their pictures take the place of the sentences)
export function stepsFor(level, { read, timed = false, paper = false, images = false } = {}) {
  if (!read || !(level > 0)) return [];
  const has = paper ? asList(read.given).length > 0 : asList(read.keys).length > 0;
  const out = [];
  if (level >= 3 && !timed && (!paper || images)) out.push("read");
  if (level >= 2 && has) out.push("mark");
  if (read.asks && asList(read.not).length) out.push("target");
  out.push("check");
  return out;
}

export const newReading = () => ({ level: 3, run: 0, last: null, log: [], at: 0 });
// one finished question: bad = "target" | "misread" | "slip" | null (a careful answer)
export function applyReading(state, { bad = null, at = Date.now(), q = null } = {}) {
  const from = state.level;
  if (bad) { const to = Math.min(3, from + 1); return { ...state, level: to, run: 0, at, last: { at, from, to, why: bad, q } }; }
  const run = state.run + 1;
  if (run >= RUN && from > 0) return { ...state, level: from - 1, run: 0, at, last: { at, from, to: from - 1, why: "run", q } };
  return { ...state, run, at };
}
export const addLog = (state, entry, max = 300) => ({ ...state, log: [...state.log, entry].slice(-max) });
// what an entry means for the level: "careful", one of the bad reasons, or null (no effect: pending, or already counted)
export function verdict(e) {
  if (e.target === false) return null; // counted when the wrong target was chosen
  if (e.cause === "pending") return null;
  return e.cause === "misread" || e.cause === "slip" ? e.cause : "careful";
}
export function lastChange(state) {
  const l = state.last;
  if (!l) return "从最严格的一级开始。";
  const why = { run: `连续 ${RUN} 题读得很仔细`, target: "上一次把题目要什么选错了", misread: "上一次读错了题", slip: "上一次抄错或粗心" }[l.why] || "";
  return l.to === l.from ? `${why}，级别保持 ${l.to}。` : `${why}，级别 ${l.from} → ${l.to}。`;
}

// ---------- reading time: words 0.35 s, formulas 1.2 s ----------
export function readingLoad(src) {
  let s = String(src || "");
  let formulas = 0;
  s = s.replace(/\$\$[\s\S]+?\$\$|\$(?:\\[\s\S]|[^$\\])+?\$/g, () => { formulas++; return " "; });
  const words = (s.match(/[A-Za-z]+(?:['’-][A-Za-z]+)*|\d+(?:\.\d+)?/g) || []).length, han = (s.match(/[㐀-鿿]/g) || []).length;
  return { words: words + han / 2, formulas, seconds: (words + han / 2) * 0.35 + formulas * 1.2 };
}
export const tooFast = (expected, t) => expected > 0 && t > 0 && t < expected / 2;
export function speedLine(expected, t, ok) {
  if (ok || !tooFast(expected, t)) return null;
  return `按正常速度读完这道题大约要 ${Math.max(1, Math.round(expected))} 秒，你从看到题到交答案用了 ${Math.max(1, Math.round(t))} 秒。`;
}

// ---------- sentences ----------
// tokens: [{ raw, lead, tail, gap, block, math }] in reading order -> the sentence number of each
const ABBR = /^(?:e\.g|i\.e|etc|s\.f|d\.p|sig|fig|figs|no|vs|cf|approx|eq|eqn|p|pp|mr|mrs|ms|dr|st|a\.m|p\.m|resp)$/i;
const NEVER = /^(?:e\.g|i\.e|fig|figs|no|vs|cf|eq|eqn|mr|mrs|ms|dr|resp|approx)$/i;
const marksTag = t => /^\[\d{1,2}\]$/.test(`${t.lead || ""}${t.raw}${t.tail || ""}`); // [3]
export function sentenceIds(tokens) {
  const ids = [];
  let n = 0;
  tokens.forEach((t, i) => {
    if (i > 0 && t.block !== tokens[i - 1].block) n++;
    ids.push(n);
    const next = tokens[i + 1];
    if (!next || next.block !== t.block) return;
    if (marksTag(next)) return; // the marks belong to the sentence before them, and end it
    if (marksTag(t)) { n++; return; }
    // a displayed formula may carry the full stop itself: $$x=1.$$
    const tail = String(t.tail || (t.math && t.raw.match(/([.?!])\s*\$+$/)?.[1]) || "").replace(/["'”’)\]）】]+$/, "");
    if (/[?!。？！]$/.test(tail)) { n++; return; }
    if (!/\.$/.test(tail)) return;
    const word = t.raw.replace(/^[([]/, "") + tail.slice(0, -1), start = (next.lead || "") + next.raw;
    if (NEVER.test(word) || NEVER.test(t.raw)) return;
    const big = /^["'“‘([]*(?:[A-Z\d$]|[㐀-鿿])/.test(start);
    if (big && (!ABBR.test(word) || /^["'“‘([]*[A-Z]/.test(start))) n++;
  });
  return ids;
}

// ---------- key phrases ----------
const norm = s => String(s || "").replace(/\*\*|__/g, "").replace(/\s+/g, " ").trim();
// for every key, the token numbers it covers (first list of the first place it is found; every place counts)
export function locateKeys(tokens, keys) {
  let text = "";
  const at = tokens.map((t, i) => {
    if (i && t.gap) text += " ";
    text += t.lead || "";
    const a = text.length;
    text += norm(t.raw);
    const b = text.length;
    text += t.tail || "";
    return [a, b];
  });
  const places = (hay, needle) => { const out = []; for (let i = hay.indexOf(needle); needle && i >= 0; i = hay.indexOf(needle, i + 1)) out.push(i); return out; };
  return asList(keys).map(key => {
    const k = norm(key);
    let found = places(text, k), len = k.length;
    if (!found.length) found = places(text.toLowerCase(), k.toLowerCase());
    if (!found.length) { const bare = k.replace(/^[([“"']+|[.,;:!?)\]”"']+$/g, ""); found = places(text.toLowerCase(), bare.toLowerCase()); len = bare.length; }
    const runs = found.map(i => at.flatMap(([a, b], n) => (a < i + len && b > i ? [n] : []))).filter(r => r.length);
    return { key: k, runs };
  }).filter(k => k.runs.length);
}
// runs of neighbouring taps count as one mark
export const markCount = taps => [...taps].sort((a, b) => a - b).filter((x, i, xs) => !i || x !== xs[i - 1] + 1).length;
export const tooMany = (taps, keys, tokens) => {
  const n = markCount(taps), limit = keys.length + 3;
  return n > limit || (tokens > 12 && taps.size > 0.6 * tokens);
};
export const keyFound = (key, taps) => key.runs.some(r => r.some(i => taps.has(i)));
export function gradeKeys(keys, taps) {
  const found = keys.map(k => keyFound(k, taps));
  return { found, missed: keys.map((_, i) => i).filter(i => !found[i]) };
}

// ---------- the choices of the target step and the conditions of a past-paper question ----------
export const targetItems = (read, seed) => shuffled([{ text: read.asks, right: true }, ...asList(read.not).map(text => ({ text, right: false }))], rng(`${seed}:target`));
export const conditionItems = (read, seed) => shuffled([...asList(read.given).map(text => ({ text, given: true })), ...asList(read.decoys).map(text => ({ text, given: false }))], rng(`${seed}:given`));
export const gradeConditions = (items, ticks) => ({ missed: items.map((it, i) => i).filter(i => items[i].given && !ticks.has(i)), wrong: items.map((it, i) => i).filter(i => !items[i].given && ticks.has(i)) });

// ---------- the line to check before sending ----------
const FORMS = [
  [/exact/i, "exact value：写成分数、根号、π、e 或 ln，没有取近似的小数"],
  [/(\d)\s*s\.?f|significant/i, m => `${m?.[1] || 3} s.f.：保留 ${m?.[1] || 3} 位有效数字，中间步骤没有提前取近似`],
  [/degree|°/i, "角度用度，写到 1 d.p.，计算器在 DEG"],
  [/(\d)\s*d\.?p|decimal place/i, m => `${m?.[1] || 1} d.p.：保留 ${m?.[1] || 1} 位小数`],
  [/radian/i, "角度用 radians，计算器在 RAD"],
  [/integer|whole number/i, "答案是整数"],
  [/fraction/i, "写成最简分数，没有小数"],
  [/inequalit|range|interval|set of/i, "不等号的方向和等号取不取，都看过了"],
  [/coordinate/i, "两个坐标都写了，而且配好了对"],
  [/equation/i, "写的是一个方程，形式和题目要的一样"],
  [/expression|in terms of/i, "只用题目允许的字母"],
  [/vector/i, "写成向量，分量的顺序和符号都看过了"],
  [/table|distribution/i, "表里的概率都在 0 和 1 之间，加起来等于 1"],
  [/probabilit/i, "概率在 0 和 1 之间，写成分数或 3 s.f."],
  [/estimat/i, "估计值：读数或算式写出来了，单位也写了"],
  [/proof|show/i, "每一步都写出来了，最后一行就是要证的式子"],
  [/explan|reason|comment/i, "回答的正是题目问的那一点，并且写了理由"],
  [/sketch|graph/i, "坐标轴、交点和渐近线都标了"],
  [/diagram|plot|histogram|chart|tree/i, "图上的轴、刻度、单位和要标的点都写了"],
];
export function checkLine(form, { unit = null, parts = 0 } = {}) {
  const pieces = String(form || "").split(/[;；]|,\s+(?=\D)/).map(x => x.trim()).filter(Boolean), out = [];
  for (const piece of pieces) {
    const hit = FORMS.find(([re]) => re.test(piece));
    if (!hit) continue;
    const text = typeof hit[1] === "function" ? hit[1](piece.match(hit[0])) : hit[1];
    if (!out.includes(text)) out.push(text);
  }
  if (!out.length && form) out.push(`答案的形式：${form}`);
  // several forms for several parts: which one belongs to which part only the paper says
  if (parts > 1 && pieces.length > 1) return `每一小问都答了，形式各按题目的要求（${pieces.join("、")}）${unit ? `；单位是 ${unit}` : ""}`;
  if (unit) out.push(`单位是 ${unit}`);
  if (parts > 1) out.unshift("每一小问都答了");
  return out.slice(0, 3).join("；") || "题目问的，正是我写下的";
}
export const partsIn = src => new Set([...String(src || "").matchAll(/(?:^|\n)\s*\*{0,2}\(([a-h]|i{1,3}|iv|v)\)/g)].map(m => m[1])).size;

// ---------- statistics ----------
export function readingStats(log) {
  const seen = log.filter(e => e.q), bad = seen.filter(isMisread);
  const byKind = {};
  for (const e of bad) { const k = kindOfEntry(e); byKind[k] = (byKind[k] || 0) + 1; }
  const conf = {};
  for (const e of seen) if (e.conf) { const c = (conf[e.conf] ||= [0, 0]); c[1]++; if (e.ok) c[0]++; }
  return { n: seen.length, bad: bad.length, right: seen.filter(e => e.ok).length, byKind: Object.entries(byKind).sort((a, b) => b[1] - a[1]), conf, fastWrong: seen.filter(e => !e.ok && tooFast(e.exp, e.t)).length, last: bad.slice(-10).reverse() };
}
// drill scores: a fast wrong answer costs more than a slow right one loses (which is nothing)
export const drillPoints = (ok, expected, t) => (ok ? 1 : tooFast(expected, t) ? -2 : -1);

// ====================================================================== the state, kept in Store

export const Care = {
  get state() { return Store.data.reading; },
  set state(s) {
    const before = Store.data.reading.level;
    Store.data.reading = s;
    Store.save();
    Store.emit();
    if (s.level !== before) for (const f of [...this.watch]) f(); // questions he has not begun follow the new level
  },
  watch: new Set(),
  get level() { return this.state.level; },
  // the target was wrong at the first try: counts at once, even if he leaves the question
  slip({ q }) { this.state = applyReading(this.state, { bad: "target", q }); },
  // a finished question; returns the id of its log entry
  attempt(e) {
    const entry = { id: newId("r"), at: Date.now(), ...e };
    let s = addLog({ ...this.state, at: entry.at }, entry);
    const v = verdict(entry);
    if (v) s = applyReading(s, { bad: v === "careful" ? null : v, at: entry.at, q: entry.q });
    this.state = s;
    return entry.id;
  },
  // he says himself why the answer was wrong
  classify(id, cause, kind = null) {
    const s = this.state, i = s.log.findIndex(e => e.id === id);
    if (i < 0) return;
    const old = s.log[i], e = { ...old, cause, ...(kind ? { kind } : {}), why: old.why || CAUSE_ZH[cause] };
    let next = { ...s, log: s.log.map((x, k) => (k === i ? e : x)), at: Date.now() };
    const bad = c => c === "misread" || c === "slip";
    if (old.cause === "pending") { const v = verdict(e); if (v) next = applyReading(next, { bad: v === "careful" ? null : v, q: e.q }); }
    // a second lost mark of the same answer, or a second thought, can still turn it into a misread; never twice
    else if (!bad(old.cause) && bad(cause) && e.target !== false) next = applyReading(next, { bad: cause, q: e.q });
    this.state = next;
  },
};

// ====================================================================== DOM part

// ---------- a prompt split into words and formulas ----------
const BLOCKS = new Set(["P", "LI", "UL", "OL", "TABLE", "THEAD", "TBODY", "TR", "TD", "TH", "H1", "H2", "H3", "H4", "H5", "H6", "BLOCKQUOTE", "PRE", "DIV"]);
const LEAD = /^[([{（【“‘"']+/, TAIL = /[.,;:!?)\]}，。；：！？）】”’"']+$/;
export function buildPrompt(src) {
  const el = h("div", { class: "prose prompt", html: md(src) });
  const tokens = [], blocks = [];
  let block = 0, cur = null, gap = false, space = null;
  const begin = math => { cur = { i: tokens.length, raw: "", lead: "", tail: "", gap: gap || !tokens.length || tokens.at(-1).block !== block, block, math, els: [], pun: [], space }; tokens.push(cur); gap = false; space = null; };
  let pendingLead = [];
  const flushLead = () => { for (const p of pendingLead) { cur.lead += p.textContent; cur.pun.push(p); } pendingLead = []; };
  // a formula and the letters that follow it without a gap ($x$-axis) are one word, in one span
  const word = (text, math, node, before = node?.previousSibling) => {
    const goesOn = cur && !gap && !cur.tail, lastEl = cur?.els.at(-1);
    if (!goesOn) begin(math);
    flushLead();
    cur.raw += text; cur.math ||= math;
    if (goesOn && lastEl && before === lastEl) { lastEl.append(node || text); return null; }
    const span = h("span", { class: "tk", "data-i": String(cur.i) });
    if (node) { node.replaceWith(span); span.append(node); } else span.textContent = text;
    cur.els.push(span);
    return span;
  };
  const punct = text => {
    const span = h("span", { class: "pn" }, text);
    if (cur && !gap) { cur.tail += text; cur.pun.push(span); } else pendingLead.push(span);
    return span;
  };
  const breakRun = () => { for (const p of pendingLead) if (cur) cur.pun.push(p); pendingLead = []; cur = null; gap = true; };
  const textNode = node => {
    const out = [];
    for (const piece of node.data.split(/(\s+)/)) {
      if (!piece) continue;
      if (/^\s+$/.test(piece)) { space = h("span", { class: "sp" }, piece); out.push(space); gap = true; continue; }
      const lead = piece.match(LEAD)?.[0] || "", rest = piece.slice(lead.length), tail = rest.match(TAIL)?.[0] || "", core = rest.slice(0, rest.length - tail.length);
      if (lead) out.push(punct(lead));
      if (core) { const w = word(core, false, null, out.length ? out.at(-1) : node.previousSibling); if (w) out.push(w); }
      if (tail) out.push(punct(tail));
    }
    node.replaceWith(...out);
  };
  (function walk(node) {
    for (const n of [...node.childNodes]) {
      if (n.nodeType === 3) textNode(n);
      else if (n.nodeType !== 1) continue;
      else if (n.matches(".mi,.dm")) { word(n.textContent, true, n); }
      else if (BLOCKS.has(n.tagName)) { block++; breakRun(); const from = tokens.length; walk(n); breakRun(); block++; blocks.push({ el: n, from, to: tokens.length - 1 }); }
      else if (n.tagName === "BR") breakRun();
      else walk(n);
    }
  })(el);
  const ids = sentenceIds(tokens);
  tokens.forEach((t, i) => (t.s = ids[i]));
  const total = ids.length ? ids[ids.length - 1] + 1 : 0;
  const all = t => [...t.els, ...t.pun];
  return {
    el, tokens, total,
    keys: keys => locateKeys(tokens, keys),
    show(n) { // sentences 0..n are visible
      tokens.forEach(t => { const off = t.s > n; all(t).forEach(x => x.classList.toggle("wait", off)); t.els.forEach(x => x.classList.toggle("now", t.s === n && n < total)); });
      blocks.forEach(b => b.el.classList.toggle("waitb", b.from <= b.to && tokens[b.from].s > n));
    },
    showAll() { el.querySelectorAll(".wait,.now,.waitb").forEach(x => x.classList.remove("wait", "now", "waitb")); },
    paint(list, cls, on = true) { // a run of tokens, with the gaps between them
      list.forEach((i, k) => { tokens[i].els.forEach(x => x.classList.toggle(cls, on)); if (k && list[k - 1] === i - 1 && tokens[i].block === tokens[i - 1].block) tokens[i].space?.classList.toggle(cls, on); });
    },
    clear(...cls) { for (const c of cls) el.querySelectorAll("." + c).forEach(x => x.classList.remove(c)); },
    // the sentence that carries the task (the last one with a key in it, otherwise the last)
    paintKeys(keys, cls = "hint") { locateKeys(tokens, keys).forEach(k => this.paint(k.runs[0], cls)); },
  };
}

const STEP_LABEL = { read: ["读", "Read"], mark: ["标", "Mark"], target: ["问", "Target"], answer: ["答", "Answer"], check: ["查", "Check"] };
export function stepBar(steps, now) {
  const list = [...steps.filter(s => s !== "check"), "answer", ...(steps.includes("check") ? ["check"] : [])];
  const k = list.indexOf(now);
  return h("ol", { class: "rg-steps", "aria-label": "读题步骤" }, list.map((s, i) => h("li", { class: now === "done" || i < k ? "past" : i === k ? "now" : "", "aria-current": i === k ? "step" : null }, h("b", null, STEP_LABEL[s][0]), h("span", null, STEP_LABEL[s][1]))));
}

// hint after a wrong target: what kind of thing the answer is
const FORM_ZH = [[/exact/i, "一个 exact value（精确值）"], [/s\.?f|d\.?p|decimal|integer|fraction/i, "一个数"], [/degree|radian/i, "一个角"], [/coordinate/i, "点的坐标"], [/equation/i, "一个方程"], [/inequal|range|interval|set of/i, "一个范围"], [/proof|show/i, "一段完整的推导"], [/explan|reason|comment/i, "一个说明"], [/probab/i, "一个概率"], [/vector/i, "一个向量"], [/expression|in terms/i, "一个式子"], [/sketch|graph/i, "一张图"]];
const formHint = form => { const f = FORM_ZH.find(([re]) => re.test(form || "")); return f ? `最后交出来的应该是${f[1]}。` : ""; };

// runs f once, when the element is first on screen; returns a function that stops waiting
export function whenSeen(el, f) {
  if (typeof IntersectionObserver === "undefined") { f(); return () => {}; }
  const ob = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { ob.disconnect(); f(); } }, { threshold: 0, rootMargin: "0px 0px -15% 0px" });
  ob.observe(el);
  return () => ob.disconnect();
}

/* The gate itself. opts:
     read, src (prompt; none for past papers), seed, level, timed, paper
     images, wait  a past-paper question shown as pictures above the gate, and how long they stand alone at level 3
     onSlip({chosen})  first wrong target        onPass({target: true|false|null, missed, steps})
   Returns { el, prompt, steps }; the caller puts the answer area under it when onPass fires. */
export function readGate({ read, src = null, seed, level, timed = false, paper = false, images = false, wait = 0, onSlip, onPass }) {
  const steps = stepsFor(level, { read, timed, paper, images });
  const prompt = src !== null ? buildPrompt(src) : null;
  const keys = prompt ? prompt.keys(read?.keys) : [];
  const run = steps.filter(s => s !== "check" && !(s === "mark" && !paper && !keys.length));
  const bars = h("div"), panel = h("div", { class: "rg-panel" });
  const el = h("div", { class: "rg" }, run.length ? bars : null, prompt ? h("div", { class: "rg-prompt" }, prompt.el) : null, panel);
  const result = { target: null, missed: 0, steps: run };
  let k = -1, off = null;
  const focusIn = () => el.contains(document.activeElement);
  const next = focus => {
    off?.(); off = null;
    k++;
    if (k >= run.length) {
      el.classList.add("passed");
      put(bars, stepBar(steps, "answer"));
      put(panel, read?.asks && run.includes("target") ? h("div", { class: "rg-asks" }, icon("target", 16), h("span", null, "要你给出 ", line(read.asks))) : null);
      typeset(panel);
      onPass?.(result, focus);
      return;
    }
    put(bars, stepBar(steps, run[k]));
    ({ read: paper ? stepAlone : stepRead, mark: paper ? stepGiven : stepMark, target: stepTarget })[run[k]](focus);
    typeset(panel);
  };
  const keydown = f => { const g = e => { if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) && e.target.type !== "checkbox") return; f(e); }; el.addEventListener("keydown", g); return () => el.removeEventListener("keydown", g); };

  // 1. past papers with pictures: the question alone, for as long as it takes to read it
  function stepAlone(focus) {
    let left = Math.ceil(wait), timer = null;
    const b = btn("读完了，继续 Continue", () => next(true), "primary", { disabled: left > 0 }), msg = h("span", { class: "muted tnum", role: "status" });
    const draw = () => { b.disabled = left > 0; msg.textContent = left > 0 ? `${left} 秒以后可以继续` : ""; };
    const start = () => { if (timer || !left) return; timer = setInterval(() => { left--; draw(); if (left <= 0) clearInterval(timer); }, 1000); };
    const stop = whenSeen(el, start);
    off = () => { stop(); clearInterval(timer); };
    draw();
    put(panel, h("div", { class: "rg-q" }, "先读完题 ", h("span", { class: "muted", lang: "en" }, "Read it all first")), h("div", { class: "row" }, b, msg));
    if (focus) b.focus({ preventScroll: true });
  }

  // 1. sentence by sentence
  function stepRead(focus) {
    let n = 0;
    const b = btn("", () => go(), "primary");
    const count = h("span", { class: "muted" });
    const go = () => {
      if (n + 1 >= prompt.total) { prompt.showAll(); prompt.el.classList.remove("tapnext"); prompt.el.removeEventListener("click", tap); next(true); return; }
      n++; draw();
    };
    const draw = () => {
      prompt.show(n);
      const last = n + 1 >= prompt.total;
      put(b, last ? "读完了" : "下一句", h("kbd", null, "空格"));
      count.textContent = prompt.total > 1 ? `${n + 1} / ${prompt.total} 句` : "";
    };
    const tap = e => { if (!e.target.closest("a")) go(); };
    prompt.el.classList.add("tapnext");
    prompt.el.addEventListener("click", tap);
    const keys1 = keydown(e => { if ((e.key === " " || e.key === "ArrowRight") && e.target !== b) { e.preventDefault(); go(); } });
    // space also works when nothing has the focus and this question is the first one on screen
    const page = e => {
      if (!el.isConnected) { document.removeEventListener("keydown", page); return; }
      if (e.key !== " " || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || !(e.target === document.body || e.target.id === "main")) return;
      const r = el.getBoundingClientRect();
      if (r.top < window.innerHeight - 60 && r.bottom > 80) { e.preventDefault(); go(); }
    };
    document.addEventListener("keydown", page);
    off = () => { keys1(); document.removeEventListener("keydown", page); };
    draw();
    put(panel, h("div", { class: "row" }, b, count));
    if (focus) b.focus({ preventScroll: true });
  }

  // 2. tap what must not be missed
  function stepMark(focus) {
    const taps = new Set(), n = keys.length;
    const msg = h("div", { class: "rg-msg", role: "status" });
    const ok = btn("标好了", () => confirm(), "primary");
    let fixing = null, at = 0;
    const firsts = prompt.tokens.map(t => t.els[0]);
    prompt.el.classList.add("marking");
    prompt.el.setAttribute("role", "listbox");
    prompt.el.setAttribute("aria-multiselectable", "true");
    prompt.el.setAttribute("aria-label", "点出不能漏的词或式子");
    firsts.forEach((x, i) => { x.setAttribute("role", "option"); x.setAttribute("aria-selected", "false"); x.tabIndex = i ? -1 : 0; if (prompt.tokens[i].math) x.setAttribute("aria-label", prompt.tokens[i].raw.replace(/\$/g, "")); });
    const roam = i => { firsts[at].tabIndex = -1; at = Math.max(0, Math.min(firsts.length - 1, i)); firsts[at].tabIndex = 0; firsts[at].focus(); };
    const toggle = i => {
      at = i;
      if (fixing) {
        const key = fixing.find(x => x.runs.some(r => r.includes(i)));
        if (!key) return;
        key.runs.forEach(r => { prompt.paint(r, "miss", false); }); prompt.paint(key.runs[0], "ok");
        fixing = fixing.filter(x => x !== key);
        if (fixing.length) put(msg, `还有 ${fixing.length} 处。`); else finish();
        return;
      }
      const on = !taps.has(i);
      if (on) taps.add(i); else taps.delete(i);
      prompt.paint([i], "on", on);
      firsts[i].setAttribute("aria-selected", String(on));
      // neighbouring taps read as one mark
      [i, i + 1].forEach(j => prompt.tokens[j]?.space?.classList.toggle("on", taps.has(j) && taps.has(j - 1) && prompt.tokens[j].block === prompt.tokens[j - 1].block));
      put(msg);
    };
    const click = e => { const t = e.target.closest(".tk"); if (t && prompt.el.contains(t)) toggle(+t.dataset.i); };
    prompt.el.addEventListener("click", click);
    off = keydown(e => {
      const t = e.target.closest?.(".tk");
      if (!t) return;
      if (e.key === "ArrowRight" || e.key === "ArrowDown") { e.preventDefault(); roam(at + 1); }
      else if (e.key === "ArrowLeft" || e.key === "ArrowUp") { e.preventDefault(); roam(at - 1); }
      else if (e.key === " ") { e.preventDefault(); toggle(+t.dataset.i); }
      else if (e.key === "Enter") { e.preventDefault(); confirm(); }
    });
    const clean = () => {
      prompt.el.removeEventListener("click", click);
      prompt.el.classList.remove("marking", "fixing");
      ["role", "aria-multiselectable", "aria-label"].forEach(a => prompt.el.removeAttribute(a));
      firsts.forEach(x => { x.removeAttribute("role"); x.removeAttribute("aria-selected"); x.removeAttribute("tabindex"); x.removeAttribute("aria-label"); });
    };
    const finish = () => { clean(); next(true); };
    function confirm() {
      if (fixing) { put(msg, "点一下虚线框里的词再继续。"); return; }
      if (!taps.size) { put(msg, "先点出你觉得不能漏的地方。"); return; }
      if (tooMany(taps, keys, prompt.tokens.length)) { put(msg, `标得太多就等于没标。留下最要紧的 ${n} 处左右。`); return; }
      const { found, missed } = gradeKeys(keys, taps);
      result.missed = missed.length;
      prompt.clear("on");
      keys.forEach((key, i) => { if (found[i]) prompt.paint(key.runs.find(r => r.some(x => taps.has(x))), "ok"); });
      if (!missed.length) { finish(); return; }
      const keep = focusIn();
      fixing = missed.map(i => keys[i]);
      fixing.forEach(key => prompt.paint(key.runs[0], "miss"));
      prompt.el.classList.add("fixing");
      ok.hidden = true;
      put(msg, `漏了 ${missed.length} 处，在虚线框里。读一遍，再点一下。`);
      at = fixing[0].runs[0][0];
      if (keep) roam(at);
    }
    put(panel, h("div", { class: "rg-q" }, `点出不能漏的词或式子（${n} 处）`), h("div", { class: "row" }, ok, msg));
    if (focus) firsts[0]?.focus({ preventScroll: true });
  }

  // 2b. past papers: which of these does the question state?
  function stepGiven(focus) {
    const items = conditionItems(read, seed), ticks = new Set(), msg = h("div", { class: "rg-msg", role: "status" });
    const rows = items.map((it, i) => {
      const box = h("input", { type: "checkbox", onchange: e => { if (e.target.checked) ticks.add(i); else ticks.delete(i); rows[i].classList.remove("miss", "bad"); } });
      return h("label", { class: "tick-row" }, box, line(it.text));
    });
    let tries = 0;
    const ok = btn("核对", () => {
      const g = gradeConditions(items, ticks);
      if (!tries++) result.missed = g.missed.length + g.wrong.length;
      if (!g.missed.length && !g.wrong.length) { next(true); return; }
      rows.forEach((r, i) => { r.classList.toggle("miss", g.missed.includes(i)); r.classList.toggle("bad", g.wrong.includes(i)); });
      put(msg, [g.missed.length ? `题目里还写了虚线框的 ${g.missed.length} 条` : "", g.wrong.length ? `有 ${g.wrong.length} 条题目没有说（划线的），去掉它` : ""].filter(Boolean).join("；"), "。回卷子上找到再继续。");
    }, "primary");
    put(panel, h("div", { class: "rg-q" }, "看着卷子上的这道题：它写明了哪些条件？"), h("div", { class: "tick-list" }, rows), h("div", { class: "row" }, ok, msg));
    if (focus) rows[0]?.querySelector("input").focus({ preventScroll: true });
  }

  // 3. what does the question want?
  function stepTarget(focus) {
    const items = targetItems(read, seed), msg = h("div", { class: "rg-msg", role: "status" });
    let first = true;
    const pick = i => {
      if (btns[i].disabled) return;
      if (items[i].right) {
        btns[i].classList.add("right");
        result.target = first;
        btns.forEach(b => (b.disabled = true));
        prompt?.clear("hint");
        setTimeout(() => next(true), calm() ? 0 : 220);
        return;
      }
      btns[i].disabled = true;
      btns[i].classList.add("out");
      if (first) {
        first = false;
        result.target = false;
        result.chosen = items[i].text;
        onSlip?.({ chosen: items[i].text });
        prompt?.paintKeys(read.keys, "hint");
      }
      put(msg, paper ? "不是这个。回卷子上再读一遍最后一句：动词后面的那个东西，就是要你给出的。" : "不是这个。再读一遍题目：动词后面的那个东西，就是要你给出的。", formHint(read.form));
      if (focusIn()) btns.find(b => !b.disabled)?.focus({ preventScroll: true });
    };
    const btns = items.map((it, i) => h("button", { type: "button", class: "choice", onclick: () => pick(i) }, h("span", { class: "k" }, i + 1), line(it.text)));
    off = keydown(e => { const i = +e.key - 1; if (i >= 0 && i < items.length) { e.preventDefault(); pick(i); } });
    put(panel, h("div", { class: "rg-q" }, "这道题要你给出什么？"), h("div", { class: "choices" }, btns), msg);
    if (focus) btns[0].focus({ preventScroll: true });
  }

  next(false);
  return { el, prompt, steps, get passed() { return k >= run.length; } };
}

// ---------- check before sending + confidence (the three buttons send) ----------
export const CONF = [["sure", "确定"], ["unsure", "不太确定"], ["guess", "猜的"]];
export const CONF_ZH = Object.fromEntries(CONF);
export function checkStrip({ form, unit, parts, onSend, text }) {
  const box = h("input", { type: "checkbox", onchange: () => draw() });
  const row = h("label", { class: "tick-row check-line" }, box, line(text || checkLine(form, { unit, parts })));
  const msg = h("span", { class: "rg-msg", role: "status" });
  const send = c => { if (!box.checked) { row.classList.add("miss"); put(msg, "先看一眼，打上勾。"); box.focus({ preventScroll: true }); return; } onSend(c); };
  const btns = CONF.map(([c, zh], i) => btn([h("kbd", null, i + 1), zh], () => send(c)));
  const draw = () => { row.classList.remove("miss"); put(msg); btns.forEach(b => b.classList.toggle("dim", !box.checked)); };
  const el = h("div", { class: "check-strip" }, row, h("div", { class: "row" }, h("span", { class: "muted" }, "有多大把握？选一个就交："), btns, msg));
  el.addEventListener("keydown", e => {
    const i = ["1", "2", "3"].indexOf(e.key);
    if (i >= 0 && !e.ctrlKey && !e.metaKey) { e.preventDefault(); send(CONF[i][0]); }
  });
  draw();
  return { el, focus: () => box.focus({ preventScroll: true }) };
}

// ---------- why was it wrong? ----------
export function causePicker(onPick, picked = null, { small = false, label = "这一题为什么错？" } = {}) {
  const btns = CAUSES.map(([c, zh]) => h("button", { type: "button", class: "btn small", "aria-pressed": String(c === picked), onclick: () => { btns.forEach((b, i) => b.setAttribute("aria-pressed", String(CAUSES[i][0] === c))); onPick(c); } }, zh));
  return h("div", { class: "causes" + (small ? " small" : ""), role: "group", "aria-label": label }, small ? null : h("span", { class: "muted" }, label), btns);
}

// ---------- level meter ----------
export function levelDots(n) { return h("span", { class: "lv-dots", "aria-hidden": "true" }, [1, 2, 3].map(i => h("i", { class: i <= n ? "on" : "" }))); }
export function levelMeter({ compact = false } = {}) {
  const s = Care.state, L = LEVELS[s.level];
  const run = h("span", { class: "lv-run", role: "img", "aria-label": `连续细心 ${Math.min(s.run, RUN)} 题，满 ${RUN} 题降一级` }, Array.from({ length: RUN }, (_, i) => h("i", { class: i < s.run ? "on" : "" })));
  if (compact) return h("span", { class: "lv" }, levelDots(s.level), h("span", null, `读题 ${s.level} 级`), run);
  return h("div", { class: "lv-card" },
    h("div", { class: "row between" }, h("b", { class: "lv-name" }, `${s.level} 级 · ${L.zh} ${L.en}`), levelDots(s.level)),
    h("div", { class: "muted" }, L.what),
    h("div", { class: "lv-line" }, run, h("span", { class: "muted tnum" }, s.level > 0 ? `连续细心 ${Math.min(s.run, RUN)} / ${RUN}` : `已经是最轻的一级，连续细心 ${s.run} 题`)),
    h("div", { class: "muted small" }, lastChange(s)));
}
