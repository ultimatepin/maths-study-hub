/* One question, wherever it appears: read-first gate → answer → check and confidence → feedback → marking → cause.
   Modes: lesson (feedback at once, may try again), check (warm-up, no gate), practice (revision: one try, feedback at
   once), exam (marked when the test is handed in). */
import { asList, rng, shuffled, plain } from "./util.js";
import { instantiate } from "./expr.js";
import { h, put, add, md, btn, pill, icon, line, prose, work, typeset, celebrate, copyText, safeSvg, scrollTo } from "./core.js";
import { Store } from "./store.js";
import { Care, readGate, checkStrip, causePicker, stepBar, readingLoad, speedLine, causeOfKind, KIND_ZH, CAUSE_ZH, partsIn, stepsFor, CONF_ZH } from "./reading.js";
import { checkAnswer, matchTrap, specOfQuestion, statusLine, showAnswer, STATUS_KIND, schemeRows, marksOfRows, autoRows, markTable, foldBtn } from "./marking.js";

export const KIND = { predict: ["先猜一猜", "Predict"], why: ["为什么", "Why"], "spot-error": ["找错", "Spot the error"], compute: ["动手算", "Work it out"], transfer: ["换个情境", "Transfer"], exam: ["考试题", "Exam style"] };
export const letter = k => String.fromCharCode(65 + k);
export const marksOf = q => q.marks || (q.marking?.length ? marksOfRows(schemeRows(q.marking)) : 0) || (q.type === "mcq" ? 1 : q.type === "multi" ? 2 : (q.difficulty || 2) + (q.type === "numeric" ? 1 : 2));
export const hasTable = q => !!q.marking?.length && (q.type === "free" || q.kind === "exam" || !!q.marks);

// the question as this seed shows it: numbers filled in, choices in a fixed shuffled order (perm = original numbers)
export function prepare(q0, seed) {
  const q = instantiate(q0, seed);
  if (q.type === "mcq" || q.type === "multi") {
    const n = q.choices.length, last = [...Array(n).keys()].filter(i => /^(none|all) of (these|the above)\.?$/i.test(String(q.choices[i]).trim()));
    q.perm = [...shuffled([...Array(n).keys()].filter(i => !last.includes(i)), rng(`${seed}:${q.id}:choices`)), ...last];
  }
  return q;
}
export const isAnswered = (q, st) => (q.type === "mcq" ? st.r !== null && st.r !== undefined : q.type === "multi" ? Array.isArray(st.r) && st.r.length > 0 : q.type === "numeric" ? !!String(st.r ?? "").trim() : !!st.paper || !!String(st.r ?? "").trim());

// { ok, status, res }: ok is null for a written answer (it is marked by hand)
export function grade(q, st) {
  if (!isAnswered(q, st)) return { ok: false, status: "empty" };
  if (q.type === "mcq") return { ok: st.r === q.answer, status: st.r === q.answer ? "right" : "wrong" };
  if (q.type === "multi") { const want = new Set(q.answer), ok = st.r.length === want.size && st.r.every(i => want.has(i)); return { ok, status: ok ? "right" : "wrong" }; }
  if (q.type === "numeric") { const res = checkAnswer(st.r, specOfQuestion(q)); return { ok: st.override || res.status === "right", status: res.status, res }; }
  return { ok: null, status: "marked" };
}
// why a wrong answer is wrong, when the answer itself says so
export function diagnose(q, st, g) {
  if (g.ok) return null;
  const t = matchTrap(q, q.type === "numeric" ? String(st.r ?? "") : st.r);
  if (t) return { kind: t.kind || "method", cause: causeOfKind(t.kind || "method"), text: t.why || "", trap: true };
  const kind = STATUS_KIND[g.status];
  return kind && g.res ? { kind, cause: causeOfKind(kind), text: statusLine(g.res, specOfQuestion(q)), trap: false } : null;
}
export const saidText = (q, st) => (q.type === "mcq" ? (st.r === null || st.r === undefined ? "" : q.choices[st.r]) : q.type === "multi" ? asList(st.r).map(i => q.choices[i]).join("；") : q.type === "free" ? String(st.r || "").slice(0, 160) || (st.paper ? "写在纸上" : "") : String(st.r ?? ""));
export const answerText = q => (q.type === "mcq" ? q.choices[q.answer] : q.type === "multi" ? asList(q.answer).map(i => q.choices[i]).join("；") : q.type === "numeric" ? showAnswer(specOfQuestion(q), { tex: q.exact }) : q.model_answer || "");

export const askText = (where, text) => `【Maths Study Hub】${where}\n\n${plain(text)}\n\n我没看懂这一步：它为什么成立？是怎么想到的？请用中文讲，术语和式子用英文写法。`;
export const copyBtn = get => h("button", { type: "button", class: "copybtn", title: "复制这一步，拿去问老师或任何聊天机器人", onclick: () => copyText(get(), "已复制，可以直接粘贴去问") }, icon("copy", 14), "复制去问");
export const kindTag = kind => { const k = KIND[kind] || KIND.compute; return h("span", { class: "kind k-" + (KIND[kind] ? kind : "compute") }, icon(KIND[kind] ? kind : "compute"), h("span", null, k[0], h("span", { class: "muted small", lang: "en" }, " " + k[1]))); };
export const figureOf = q => (q.svg ? h("figure", { class: "figure" }, h("div", { class: "plot" }, safeSvg(q.svg, plain(q.figure_caption || q.describe || ""))), q.figure_caption ? line(q.figure_caption, "figcaption") : null) : null);

export function choiceButtons(q, { onPick }) {
  const btns = q.perm.map((i, k) => h("button", { type: "button", class: "choice", "aria-pressed": "false", onclick: () => onPick(i) }, h("span", { class: "k" }, letter(k)), line(q.choices[i])));
  const of = i => btns[q.perm.indexOf(i)];
  return {
    el: h("div", { class: "choices" }, btns), btns, of,
    select(sel) { q.perm.forEach((i, k) => { const on = sel.includes(i); btns[k].classList.toggle("sel", on); btns[k].setAttribute("aria-pressed", String(on)); }); },
    paint(i, cls) { const b = of(i); if (b) { b.classList.remove("sel", "right", "wrong"); if (cls) b.classList.add(cls); } },
    lock() { btns.forEach(b => (b.disabled = true)); },
  };
}
const HOW = "可以写 5/8、2sqrt3、pi/6、e^2、ln 3、3x10^-2 或小数";
export function numberInput({ id, value = "", label = "你的答案", unit = null, lab = null, onInput, onEnter }) {
  const inp = h("input", { type: "text", id, inputmode: "text", autocomplete: "off", autocapitalize: "off", spellcheck: "false", "aria-label": label, placeholder: "" });
  inp.value = value;
  inp.addEventListener("input", () => onInput?.(inp.value));
  inp.addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); onEnter?.(); } });
  return { inp, el: h("div", { class: "numrow" }, lab ? h("span", { class: "lab" }, line(lab), " =") : null, inp, unit ? h("span", null, line(unit)) : null) };
}

const verdictWord = (g, st) => (st.override ? "按你的判断算对。" : { right: "答对了。", accuracy: "数值对，精度不够。", form: "数值对，形式不对。", unit: "数值对，单位不对。", part: "对了一部分。", extra: "写多了。" }[g.status] || "不对。");

/* ctx: { mode, seed, where: "lesson"|"test", id (lesson or test id), title, course, state, number, head, timed, plainHead,
          onState(st), onResult(ok, st) } */
export function questionCard(q0, ctx) {
  const q = prepare(q0, ctx.seed ?? q0.id), st = ctx.state || {}, mode = ctx.mode || "lesson";
  const exam = mode === "exam", lesson = mode === "lesson", gated = !!q.read && mode !== "check";
  if (st.level === undefined) st.level = gated ? Care.level : 0;
  const steps = gated ? stepsFor(st.level, { read: q.read, timed: !!ctx.timed }) : [];
  const needsCheck = steps.includes("check");
  const box = h("article", { class: "q block", "data-qid": q.id, "data-kind": q.kind || "", "aria-label": ctx.number ? `第 ${ctx.number} 题` : KIND[q.kind]?.[0] || "题目" });
  const load = readingLoad(q.prompt);
  let t0 = null, tries = 0, gate = null;
  const started = () => { t0 ||= Date.now(); };
  const seconds = () => (t0 ? (Date.now() - t0) / 1000 : 0);
  const save = () => ctx.onState?.(st);

  // ---- header ----
  const last = lesson ? Store.last(q.id) : null;
  const head = h("div", { class: "qh" },
    ctx.number ? h("span", { class: "strong" }, `第 ${ctx.number} 题`) : mode === "check" ? h("span", { class: "label" }, "热身 Warm-up") : kindTag(q.kind),
    q.marks || (mode !== "check" && mode !== "lesson") ? pill(`${marksOf(q)} 分`) : null,
    gated && st.level > 0 && !st.sent ? pill(`读题 ${st.level} 级`, "", "这道题按你现在的读题级别出") : null,
    last ? pill(last.ok ? "做过，上次对" : "做过，上次没对", last.ok ? "good" : "warn") : null,
    ctx.head || null);
  box.append(head);

  // ---- prompt, with or without the gate ----
  const body = h("div", { class: "stack" });
  if (gated && steps.length && !st.gate && !st.sent) {
    gate = readGate({
      read: q.read, src: q.prompt, seed: `${ctx.seed ?? ""}:${q.id}`, level: st.level, timed: !!ctx.timed,
      onSlip: ({ chosen }) => { st.chosen = chosen; st.slip = true; Care.slip({ q: q.id }); save(); },
      onPass: (r, focus) => { st.gate = { target: r.target, missed: r.missed }; save(); build(focus); },
    });
    box.append(gate.el, body);
  } else {
    box.append(prose(q.prompt, "prompt"), st.gate && q.read?.asks && steps.includes("target") && !st.sent ? h("div", { class: "rg-asks" }, icon("target", 16), h("span", null, "要你给出 ", line(q.read.asks))) : "", body);
    build(false);
  }
  const fig = figureOf(q);
  if (fig) body.before(fig);
  // the clock starts when the question is really in front of him
  if (exam || typeof IntersectionObserver === "undefined") started();
  else { const ob = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { started(); ob.disconnect(); } }, { threshold: 0.35 }); ob.observe(box); }
  box.addEventListener("pointerdown", started, { passive: true });
  // the level may change while he works on an earlier question of the page: one he has not begun follows it
  if (gated && !st.gate && !st.sent) {
    let begun = false;
    const begin = () => { begun = true; Care.watch.delete(follow); };
    const follow = () => {
      if (begun || !box.isConnected) { Care.watch.delete(follow); return; }
      Care.watch.delete(follow);
      const next = questionCard(q0, { ...ctx, state: Object.assign(st, { level: undefined, r: undefined }) }).el;
      for (const a of ["id", "data-bi"]) if (box.hasAttribute(a)) next.setAttribute(a, box.getAttribute(a));
      box.replaceWith(next);
      typeset(next);
    };
    Care.watch.add(follow);
    for (const ev of ["pointerdown", "keydown", "click"]) box.addEventListener(ev, begin, { once: true, capture: true });
  }

  // ---- the answer area ----
  function build(focus) {
    put(body);
    if (st.sent && exam) return locked();
    if (q.hint && mode !== "check" && !exam) body.append(h("details", { class: "hint", ontoggle: e => e.target.open && typeset(e.target) }, h("summary", null, "提示 Hint"), prose(q.hint)));
    const area = h("div", { class: "stack" }), strip = h("div"), fb = h("div", { class: "stack", role: "status" });
    body.append(area, strip, fb);
    let check = null;
    const ready = () => {
      if (!needsCheck) return false;
      if (isAnswered(q, st) && !check && !st.sent) {
        if (gate) { const bar = gate.el.querySelector(".rg-steps"); bar?.replaceWith(stepBar(steps, "check")); }
        check = checkStrip({ form: q.read.form, unit: q.unit, parts: partsIn(q.prompt), onSend: c => { st.conf = c; submit(); } });
        put(strip, check.el);
        typeset(strip);
      } else if (!isAnswered(q, st) && check) { put(strip); check = null; }
      return true;
    };
    const sendBtn = label => h("div", null, btn(label, () => submit(), "small primary"));
    const done = () => { if (gate) { const bar = gate.el.querySelector(".rg-steps"); bar?.replaceWith(stepBar(steps, "done")); } };
    let choices = null, input = null, sender = null;

    if (q.type === "mcq" || q.type === "multi") {
      choices = choiceButtons(q, {
        onPick: i => {
          started();
          if (q.type === "multi") { const cur = new Set(asList(st.r)); if (cur.has(i)) cur.delete(i); else cur.add(i); st.r = [...cur]; choices.select(st.r); } else if (!st.sent || lesson || mode === "check") { st.r = i; if (!st.sent) choices.select([i]); }
          if (st.sent) { if (q.type === "mcq") again(); return; }
          save();
          if (ready()) return;
          if (!exam && q.type === "mcq") submit();
        },
      });
      area.append(choices.el);
      choices.select(asList(st.r));
      if (q.type === "multi") { area.prepend(h("div", { class: "muted small" }, "多选题：选出所有对的。")); if (!needsCheck && !exam) area.append((sender = sendBtn("交答案 Submit"))); }
      if (focus) choices.btns[0]?.focus({ preventScroll: true });
    } else if (q.type === "numeric") {
      input = numberInput({ id: `in-${q.id}`, value: st.r ?? "", unit: q.unit, onInput: v => { started(); st.r = v; save(); ready(); }, onEnter: () => { if (st.sent) again(); else if (needsCheck) { ready(); check?.focus(); } else if (!exam) submit(); } });
      area.append(input.el, h("div", { class: "howto" }, HOW));
      if (!needsCheck && !exam) input.el.append((sender = btn("交答案 Submit", () => (st.sent ? again() : submit()), "small primary")));
      if (focus) input.inp.focus({ preventScroll: true });
    } else {
      const tick = h("input", { type: "checkbox", onchange: e => { started(); st.paper = e.target.checked; save(); ready(); } });
      tick.checked = !!st.paper;
      const ta = h("textarea", { "aria-label": "你的答案", placeholder: "也可以打字", oninput: e => { st.r = e.target.value; save(); ready(); } });
      ta.value = st.r ?? "";
      area.append(h("label", { class: "tick-row" }, tick, h("span", null, "过程写在纸上，我写完了 ", h("span", { class: "muted", lang: "en" }, "Done on paper"))), h("details", { class: "small", open: !!st.r }, h("summary", { class: "muted" }, "想打字也可以"), ta));
      if (!needsCheck && !exam) area.append((sender = sendBtn("写完了，去判分")));
      if (focus) tick.focus({ preventScroll: true });
    }
    typeset(area);
    ready();
    // a question that was already handed in and is drawn again
    if (st.sent && !exam) { put(strip); if (q.type === "free") showMarking(); else { const g = grade(q, st); feedback(g, diagnose(q, st, g), false); } }
    if (gate) requestAnimationFrame(() => { const r = body.getBoundingClientRect(); if (r.top > window.innerHeight - 80) scrollTo(body, "nearest"); });

    // first submission
    function submit() {
      started();
      if (!isAnswered(q, st)) { put(fb, h("div", { class: "fb neutral" }, "先写答案。")); return; }
      if (exam) {
        if (q.type === "numeric") { const g = grade(q, st); if (g.status === "unparsed") { put(fb, h("div", { class: "fb neutral" }, statusLine(g.res, specOfQuestion(q)))); return; } }
        st.sent = true; st.t = seconds(); done(); save(); build(true); ctx.onResult?.(null, st);
        return;
      }
      const g = grade(q, st);
      if (g.status === "unparsed") { put(fb, h("div", { class: "fb neutral" }, statusLine(g.res, specOfQuestion(q)))); input?.inp.focus(); return; }
      st.sent = true; st.t = seconds(); tries++;
      done();
      put(strip);
      if (q.type === "free") { showMarking(); return; }
      finishAuto(g);
    }
    // a later try in a lesson: no gate, no check, not counted for the reading level
    function again() {
      const g = grade(q, st);
      if (g.status === "unparsed" || g.status === "empty") { put(fb, h("div", { class: "fb neutral" }, g.res ? statusLine(g.res, specOfQuestion(q)) : "先写答案。")); return; }
      tries++;
      Store.answer(q.id, { ok: g.ok, r: saidText(q, st).slice(0, 160), again: true });
      feedback(g, diagnose(q, st, g), false);
      ctx.onResult?.(g.ok, st);
    }

    function finishAuto(g) {
      const d = diagnose(q, st, g), before = Care.level;
      st.ok = g.ok; st.cause = g.ok ? null : d ? d.cause : gated ? "pending" : null; st.kind = d?.kind || null;
      st.got = g.ok ? marksOf(q) : 0; st.max = marksOf(q);
      Store.answer(q.id, { ok: g.ok, r: saidText(q, st).slice(0, 160), got: st.got, max: st.max, cause: st.cause === "pending" ? null : st.cause, conf: st.conf || null });
      if (gated) st.log = attempt(q, st, ctx, g.ok, d);
      save();
      feedback(g, d, true, before);
      if (g.ok && lesson && ["why", "spot-error", "transfer"].includes(q.kind)) celebrate(40, box);
      ctx.onResult?.(g.ok, st);
    }
    function feedback(g, d, first, before = Care.level) {
      const out = [], right = g.ok, open = right || !lesson || mode === "check" || st.revealed;
      if (choices) {
        const want = new Set(asList(q.answer));
        if (q.type === "mcq") { if (first && !right) choices.paint(st.r, "wrong"); else choices.paint(st.r, right ? "right" : "wrong"); if (right || mode === "practice") choices.paint(q.answer, "right"); } else q.perm.forEach(i => { const on = asList(st.r).includes(i); choices.paint(i, on ? (want.has(i) ? "right" : "wrong") : open && want.has(i) ? "right" : ""); });
        if (right || mode === "practice") choices.lock();
      }
      if (input && (right || mode === "practice")) { input.inp.disabled = true; if (sender) sender.hidden = true; }
      const f = q.type === "mcq" ? q.feedback[st.r] : q.type === "multi" ? null : Array.isArray(q.feedback) ? q.feedback[0] : q.feedback;
      const bodyFb = h("div", { class: "fb " + (right ? "good" : "bad") }, h("span", { class: "fbh" }, verdictWord(g, st)));
      if (g.status === "right" && g.res?.loose) add(bodyFb, h("span", null, statusLine(g.res, specOfQuestion(q))));
      if (f && (q.type === "mcq" || open)) bodyFb.append(prose(f));
      if (q.type === "multi") for (const i of q.perm) { const on = asList(st.r).includes(i), w = asList(q.answer).includes(i); if ((on !== w || right) && q.feedback[i] && (open || on)) bodyFb.append(h("div", null, h("b", null, letter(q.perm.indexOf(i)) + " "), line(q.feedback[i]))); }
      if (!right && d && (d.text || d.kind)) bodyFb.append(h("div", { class: "trapline" }, pill(KIND_ZH[d.kind] || "", "warn"), line(d.text)));
      if (!right && open && q.type === "numeric") bodyFb.append(h("div", null, "答案是 ", line(answerText(q)), "。"));
      out.push(bodyFb);
      if (first && gated) {
        const sp = speedLine(load.seconds, st.t, right);
        if (sp) out.push(h("div", { class: "muted small" }, sp));
      }
      if (!right && st.cause === "pending") out.push(causePicker(c => { Care.classify(st.log, c); st.cause = c; Store.amend(q.id, { cause: c }); save(); put(note, levelNote(before)); }));
      const note = h("div", { class: "muted small" }, first && gated ? levelNote(before) : null);
      if (gated) out.push(note);
      if (!right && lesson) {
        const reveal = btn("看答案 Show the answer", () => { st.revealed = true; feedback(g, d, false, before); }, "small");
        out.push(h("div", { class: "row" }, h("span", { class: "muted small" }, q.type === "mcq" ? "再选一次，或者" : "改一改再交（Enter），或者"), reveal));
        if (input) { if (!sender) input.el.append((sender = btn("再交一次", () => again(), "small primary"))); sender.hidden = false; }
        if (q.type === "multi") { if (!sender) area.append((sender = sendBtn("再交一次"))); sender.hidden = false; sender.querySelector("button")?.replaceWith(btn("再交一次", () => again(), "small primary")); }
      }
      if (st.revealed && lesson && !right) { choices?.paint(q.answer, "right"); choices?.lock(); if (input) input.inp.disabled = true; if (sender) sender.hidden = true; out.pop(); }
      if (open) {
        if (hasTable(q) && mode !== "check") out.push(tableBox(g));
        else out.push(folds());
      }
      put(fb, out);
      if (mode !== "check") fb.append(h("div", { class: "row end" }, copyBtn(() => askText(ctx.title || "", `${q.prompt}${q.choices?.length ? "\n" + q.perm.map((i, k) => `${letter(k)}) ${q.choices[i]}`).join("\n") : ""}\n\n我的答案：${saidText(q, st)}`))));
      typeset(fb);
    }
    const folds = () => h("div", { class: "foldrow" }, q.model_answer && q.type !== "free" ? foldBtn("标准写法 Model answer", q.model_answer) : null, q.solution ? foldBtn("完整解答 Worked solution", q.solution, { open: mode === "practice" && !st.ok }) : null);
    function tableBox(g) {
      const rows = schemeRows(q.marking), a = q.type === "numeric" ? autoRows(rows, g.ok) : { proved: [], failed: [] };
      const t = markTable({
        id: q.id, rows, ticks: st.ticks, ...a, done: st.tdone, causes: (st.causes ||= {}),
        onChange: x => { st.ticks = x; save(); },
        onDone: r => { st.tdone = true; st.got = r.got; st.max = r.max; save(); Store.amend(q.id, { got: r.got, max: r.max }); ctx.onResult?.(st.ok, st); },
        onEdit: () => { st.tdone = false; save(); }, onCause: (i, c) => { st.causes[i] = c; save(); },
        onOverride: () => { st.override = true; st.ok = true; Store.amend(q.id, { ok: true }); save(); ctx.onResult?.(true, st); },
      });
      return h("div", { class: "stack" }, h("div", { class: "label" }, "对照评分标准，勾出你写出来的每一步 Mark scheme"), t.el, folds());
    }
    // written answers: model answer and table, then the lost marks tell the cause
    function showMarking() {
      area.querySelectorAll("input,textarea").forEach(x => (x.disabled = true));
      if (sender) sender.hidden = true;
      const rows = schemeRows(q.marking), before = Care.level, note = h("div", { class: "muted small" });
      const finish = r => {
        const firstTime = st.ok === undefined;
        st.got = r.got; st.max = r.max; st.ok = r.got >= r.max - (r.max >= 3 ? 1 : 0); st.tdone = true;
        const sure = r.got === r.max;
        if (firstTime) {
          st.cause = sure ? null : "pending";
          Store.answer(q.id, { ok: st.ok, r: saidText(q, st).slice(0, 160), got: r.got, max: r.max, conf: st.conf || null });
          if (gated) st.log = attempt(q, st, ctx, sure, null);
          const sp = gated ? speedLine(load.seconds, st.t, sure) : null;
          put(note, sp, " ", levelNote(before));
        } else Store.amend(q.id, { ok: st.ok, got: r.got, max: r.max });
        save();
        ctx.onResult?.(st.ok, st);
      };
      const t = rows.length ? markTable({
        id: q.id, rows, ticks: st.ticks, done: st.tdone, causes: (st.causes ||= {}),
        onChange: x => { st.ticks = x; save(); }, onDone: finish, onEdit: () => { st.tdone = false; },
        onCause: (i, c) => { st.causes[i] = c; settleCause(q, st); put(note, levelNote(before)); save(); },
      }) : null;
      put(fb, q.model_answer ? h("div", { class: "fold" }, h("div", { class: "label" }, "标准写法 Model answer"), work(q.model_answer)) : null,
        t ? h("div", { class: "label" }, "逐行对照，勾出你写出来的每一步 Mark scheme") : null, t?.el, note, q.solution ? foldBtn("完整解答 Worked solution", q.solution) : null,
        t ? null : h("div", { class: "row" }, h("span", { class: "muted" }, "对照标准写法，你写出来了吗？"), btn("写出来了", () => finish({ got: marksOf(q), max: marksOf(q) }), "small"), btn("没有", () => finish({ got: 0, max: marksOf(q) }), "small")),
        h("div", { class: "row end" }, copyBtn(() => askText(ctx.title || "", `${q.prompt}\n\nModel answer:\n${q.model_answer || ""}`))));
      typeset(fb);
    }
    // exam mode: kept until the test is handed in
  }
  function locked() {
    body.append(h("div", { class: "lockrow" }, icon("check", 16), h("span", { class: "grow" }, "已记下：", line(saidText(q, st) || "—"), st.conf ? h("span", { class: "muted" }, `（${CONF_ZH[st.conf]}）`) : null), btn("改答案", () => { st.sent = false; save(); build(true); ctx.onResult?.(null, st); }, "small")));
    typeset(body);
  }
  return { el: box, q, st };
}

// ---------- the reading log ----------
export function attempt(q, st, ctx, ok, d) {
  const load = readingLoad(q.prompt);
  return Care.attempt({
    q: q.id, course: ctx.course || q.course || null, where: ctx.where || "lesson", ref: ctx.id || null, level: st.level, target: st.gate ? st.gate.target : st.slip ? false : null, missed: st.gate?.missed || 0,
    ok, cause: ok ? null : d ? d.cause : "pending", kind: ok ? null : d?.kind || null, asked: q.read?.asks || "", said: st.slip && ok ? String(st.chosen || "") : saidText(q, st).slice(0, 160), why: d?.text || "",
    t: Math.round(st.t || 0), exp: Math.round(load.seconds), conf: st.conf || null,
  });
}
// the cause of a written answer is the worst cause among its lost marks
const rankOf = c => ["misread", "slip", "method", "unknown"].indexOf(c);
export function settleCause(q, st) {
  const cs = Object.values(st.causes || {}), cause = ["misread", "slip", "method", "unknown"].find(c => cs.includes(c));
  if (!cause || !st.log || (st.cause && st.cause !== "pending" && rankOf(cause) >= rankOf(st.cause))) return;
  st.cause = cause;
  Care.classify(st.log, cause);
  Store.amend(q.id, { cause });
}
export function levelNote(before) {
  const now = Care.level, why = { run: "连续八题读得仔细", target: "这题把题目要什么选错了", misread: "这题读错了", slip: "这题抄错或粗心" }[Care.state.last?.why];
  return now === before ? null : `读题级别 ${before} → ${now}：${why || ""}。`;
}

// ---------- a finished question, as the history shows it ----------
export function reviewCard(q0, item, { seed, number, title }) {
  const q = prepare(q0, seed), st = { r: item.r, paper: item.paper, override: item.override };
  const g = q.type === "free" ? { ok: item.got >= item.max, status: "marked" } : grade(q, st), d = diagnose(q, st, g);
  const full = item.got >= item.max;
  const box = h("article", { class: "q", "data-qid": q.id }, h("div", { class: "qh" }, h("span", { class: "strong" }, `第 ${number} 题`), pill(`${item.got} / ${item.max} 分`, full ? "good" : item.got > 0 ? "accent" : "warn"), item.conf ? pill(CONF_ZH[item.conf]) : null, item.cause && CAUSE_ZH[item.cause] ? pill(CAUSE_ZH[item.cause], "warn") : null), prose(q.prompt, "prompt"), figureOf(q));
  if (q.type === "mcq" || q.type === "multi") {
    const c = choiceButtons(q, { onPick: () => {} });
    c.lock();
    q.perm.forEach(i => { const on = asList(item.r).includes(i), w = asList(q.answer).includes(i); c.paint(i, w ? "right" : on ? "wrong" : ""); });
    box.append(c.el);
    const notes = q.perm.filter(i => q.feedback[i] && (asList(item.r).includes(i) || asList(q.answer).includes(i)));
    if (notes.length) box.append(h("div", { class: "fb neutral" }, notes.map(i => h("div", null, h("b", null, letter(q.perm.indexOf(i)) + " "), line(q.feedback[i])))));
  } else {
    box.append(h("div", { class: "fb " + (full ? "good" : "bad") }, h("div", null, h("b", null, "你的答案 "), line(saidText(q, st) || "没有作答")), q.type === "numeric" ? h("div", null, h("b", null, "正确答案 "), line(answerText(q))) : null));
  }
  if (!full && d) box.append(h("div", { class: "trapline" }, pill(KIND_ZH[d.kind] || "", "warn"), line(d.text)));
  if (hasTable(q) && item.ticks) box.append(markTable({ id: "rv-" + q.id, rows: schemeRows(q.marking), ticks: item.ticks, done: true, locked: true, causes: item.causes || {}, askCauses: false }).el);
  box.append(h("div", { class: "foldrow" }, q.model_answer ? foldBtn("标准写法 Model answer", q.model_answer) : null, q.solution ? foldBtn("完整解答 Worked solution", q.solution) : null), h("div", { class: "row end" }, copyBtn(() => askText(title || "", `${q.prompt}\n\n我的答案：${saidText(q, st)}`))));
  return box;
}
