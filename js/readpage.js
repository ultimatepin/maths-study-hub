/* The reading page: level, statistics, the last misreadings, and four short drills made from the content. */
import { rng, shuffled, asList, sum, agoZh, pct, newId, uniq } from "./util.js";
import { instantiate, isTemplate } from "./expr.js";
import { h, put, btn, pill, icon, line, prose, typeset, being, empty, scrollTo } from "./core.js";
import { Data, loadCourses, loadBank, loadGym, loadLesson, loadPapers } from "./data.js";
import { Store } from "./store.js";
import { href, go } from "./router.js";
import { Care, levelMeter, readingStats, KIND_ZH, CONF, CONF_ZH, CAUSE_ZH, kindOfEntry, buildPrompt, readGate, locateKeys, targetItems, readingLoad, tooFast, drillPoints } from "./reading.js";
import { answerText } from "./questions.js";
import { showAnswer, specOfQuestion, numsOf } from "./answers.js";

export const DRILLS = [
  ["want", "它要什么？", "What does it want?", "读一道题，选出它要你给出的东西。", 8],
  ["find", "找条件", "Find the conditions", "点出不能漏的词和式子。", 6],
  ["word", "只差一个词", "One word changed", "两道几乎一样的题：哪里变了？答案怎么变？", 6],
  ["back", "读完再答", "Read back", "题目只出现一遍，然后收起来，问你两个问题。", 5],
];

// where a logged question came from
function source(e) {
  if (e.where === "paper") { const [pid, n] = String(e.q).split("#"), p = (Data.papers || []).find(x => x.paper === pid); return { text: `${p ? `${p.code} ${p.series}` : pid} 第 ${n} 题`, to: href("paper", pid) }; }
  if (e.where === "test") { const t = Store.data.tests[e.ref]; return { text: t?.title || "测试", to: t ? href("review", t.id) : null }; }
  const l = e.ref && Object.values(Data.course).map(c => c.lessons[e.ref]).find(Boolean);
  return { text: l ? l.zh || l.title : "课里的题", to: e.ref ? href("l", e.ref) : null };
}

export async function viewReading(which) {
  await Promise.all([loadCourses(), loadPapers()]);
  const d = DRILLS.find(x => x[0] === which);
  if (d) return { title: d[1], el: await drillPage(d) };
  const log = Store.data.reading.log, s = readingStats(log), most = s.byKind[0]?.[1] || 1, best = Store.pref("drills", {});
  return { title: "读题训练", el: h("div", { class: "wrap" },
    h("h1", null, "读题训练", h("span", { class: "en" }, "Reading")),
    h("div", { class: "grid2" },
      h("div", { class: "stack big" },
        h("section", { class: "stack" }, h("h2", null, "四个小练习", h("span", { class: "en" }, "Drills")), h("div", { class: "grid-cards" }, DRILLS.map(([id, zh, en, text]) => h("a", { class: "next-card", href: href("reading", id) }, h("span", { class: "t" }, zh, h("span", { class: "muted small", lang: "en" }, ` ${en}`)), h("span", { class: "muted small" }, text), h("span", { class: "foot" }, best[id] ? h("span", { class: "tnum" }, `上次 ${best[id].right} / ${best[id].of} · ${agoZh(best[id].at)}`) : h("span", null, "还没做过")))))),
        h("section", { class: "stack" }, h("div", { class: "section-head" }, h("h2", null, "最近十次读错", h("span", { class: "en" }, "Last misreadings")), h("span", { class: "muted small" }, "只有事实：要什么，你写了什么，为什么")),
          h("div", { class: "panel" }, s.last.length ? s.last.map(e => { const w = source(e); return h("div", { class: "mis" }, h("div", { class: "row between" }, h("span", { class: "row tight" }, pill(KIND_ZH[kindOfEntry(e)] || "读错题", "warn"), w.to ? h("a", { class: "small", href: w.to }, w.text) : h("span", { class: "small" }, w.text)), h("span", { class: "muted small" }, agoZh(e.at))), e.asked ? h("div", null, h("span", { class: "muted small" }, "题目要："), line(e.asked)) : null, e.said ? h("div", null, h("span", { class: "muted small" }, e.target === false && e.ok ? "你先选了：" : "你写的："), line(e.said)) : null, e.why || CAUSE_ZH[e.cause] ? h("div", null, h("span", { class: "muted small" }, "为什么："), line(e.why || CAUSE_ZH[e.cause])) : null); }) : h("div", { class: "empty" }, "还没有。")))),
      h("div", { class: "stack big" },
        h("section", { class: "stack" }, h("h2", null, "现在的级别", h("span", { class: "en" }, "Level")), h("div", { class: "panel" }, levelMeter())),
        h("section", { class: "stack" }, h("h2", null, "读错在哪里", h("span", { class: "en" }, "Kinds")), h("div", { class: "panel pad stack" }, s.n ? [h("div", { class: "muted small tnum" }, `记录 ${s.n} 题，读错或粗心 ${s.bad} 题${s.fastWrong ? `，其中 ${s.fastWrong} 题答得太快（不到读完所需时间的一半）` : ""}。`), s.byKind.length ? s.byKind.map(([k, n]) => h("div", { class: "statrow" }, h("span", null, KIND_ZH[k] || k), h("div", { class: "bar" }, h("i", { style: { width: `${Math.round(100 * n / most)}%`, background: "var(--warn)" } })), h("span", { class: "tnum" }, n))) : h("div", { class: "muted" }, "没有读错的记录。")] : h("div", { class: "muted" }, "答过几道题以后，这里会分类。"))),
        Object.keys(s.conf).length ? h("section", { class: "stack" }, h("h2", null, "把握准不准", h("span", { class: "en" }, "Confidence")), h("div", { class: "panel pad stack" }, CONF.filter(([c]) => s.conf[c]).map(([c, zh]) => { const [r, n] = s.conf[c]; return h("div", { class: "statrow" }, h("span", null, `说“${zh}”`), h("div", { class: "bar" }, h("i", { style: { width: pct(r / n), background: "var(--good)" } })), h("span", { class: "tnum" }, pct(r / n))); }), h("div", { class: "muted small" }, `绿条是说这句话时真正答对的比例（${sum(Object.values(s.conf).map(x => x[1]))} 题）。`))) : null))) };
}

// ---------- questions for the drills ----------
async function pool() {
  const banks = await Promise.all(Data.courses.map(c => loadBank(c.id))), seed = newId("d");
  let qs = banks.flatMap(b => b.all).filter(q => q.read).map(q => ({ ...instantiate(q, seed), course: q.course }));
  if (qs.length < 24) { // the banks are still being written: the lessons have questions too
    const lessons = Data.courses.flatMap(m => (Data.course[m.id]?.order || []).map(id => Data.course[m.id].lessons[id])).filter(l => l.ready).sort((a, b) => (Store.data.progress.lessons[b.id]?.at || 0) - (Store.data.progress.lessons[a.id]?.at || 0)).slice(0, 8);
    for (const l of await Promise.all(lessons.map(l => loadLesson(l.course, l.id)))) for (const b of l?.blocks || []) if (b.type === "question" && b.q.read) qs.push({ ...instantiate(b.q, seed), course: l.course, chapter: l.chapter });
  }
  return { qs, banks, seed };
}
// two prompts word by word: the words of b that a does not have (longest common subsequence)
export function changed(a, b) {
  const n = a.length, m = b.length, L = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = a[i] === b[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const inA = [], inB = [];
  let i = 0, j = 0;
  while (i < n || j < m) { if (i < n && j < m && a[i] === b[j]) { i++; j++; } else if (j < m && (i >= n || L[i][j + 1] >= L[i + 1][j])) inB.push(j++); else inA.push(i++); }
  return { inA, inB };
}
function pairs(banks, gym, rnd) {
  const out = gym.map(g => ({ kind: g.kind, course: g.course, a: g.a, b: g.b, change: Array.isArray(g.change) ? g.change : null, text: Array.isArray(g.change) ? null : g.change, answer_a: g.answer_a, answer_b: g.answer_b, why: g.why, ask: g.ask }));
  for (const bank of banks) for (const q of bank.all) {
    const t = q.twin && bank.byId[q.twin];
    if (!t || q.id > t.id || isTemplate(q) || isTemplate(t) || q.type === "free" || t.type === "free") continue;
    const A = answerText(q), B = answerText(t);
    if (A === B) continue;
    // a wrong value is written the way the right ones are, so that the look of it gives nothing away
    const written = (u, x) => (x.choice !== undefined ? u.choices?.[x.choice] : numsOf(x.value).length ? showAnswer({ ...specOfQuestion(u), value: x.value }) : undefined);
    const wrong = uniq([...asList(t.traps).map(x => written(t, x)), ...asList(q.traps).map(x => written(q, x))].filter(x => x !== undefined && x !== "" && x !== A && x !== B).map(String)).slice(0, 1);
    const choices = shuffled([B, A, ...wrong], rnd);
    out.push({ course: q.course, a: q.prompt, b: t.prompt, change: null, answer_a: A, answer_b: B, why: t.traps.find(x => x.why)?.why || "", ask: { prompt: "第二题的答案是哪一个？", choices, answer: choices.indexOf(B), feedback: choices.map(x => (x === B ? "" : x === A ? "这是第一题的答案：变了的词还没有用上。" : "")) } });
  }
  return shuffled(out, rnd);
}

// ---------- running a drill ----------
async function drillPage([id, zh, en, text, size]) {
  const { qs, banks, seed } = await pool(), gym = await loadGym(), rnd = rng(seed + id);
  let rounds = [];
  if (id === "want") rounds = shuffled(qs.filter(q => asList(q.read.not).length), rnd);
  if (id === "find") rounds = shuffled(qs.filter(q => asList(q.read.keys).length), rnd);
  if (id === "word") rounds = pairs(banks, gym, rnd);
  if (id === "back") rounds = shuffled(qs.filter(q => asList(q.read.not).length && asList(q.read.keys).length && readingLoad(q.prompt).words >= 12), rnd);
  rounds = rounds.slice(0, size);
  const wrap = h("div", { class: "wrap narrow" }), slot = h("div", { class: "stack" }), prog = h("span", { class: "muted tnum" });
  put(wrap, h("nav", { class: "crumb" }, h("a", { href: "#/reading" }, "读题训练"), "›", h("span", null, zh)), h("div", { class: "section-head" }, h("h1", null, zh, h("span", { class: "en" }, en)), prog), h("p", { class: "muted" }, text), rounds.length ? slot : being("这个练习的题"));
  if (!rounds.length) return wrap;
  let i = 0, right = 0, points = 0;
  const next = () => {
    if (i >= rounds.length) { end(); return; }
    prog.textContent = `${i + 1} / ${rounds.length}`;
    const q = rounds[i++];
    put(slot, ({ want, find, word, back })[id](q, (ok, pts = ok ? 1 : 0) => { if (ok) right++; points += pts; return h("div", { class: "row end" }, nextBtn()); }));
    typeset(slot);
    if (i > 1) scrollTo(wrap);
  };
  const nextBtn = () => { const b = btn(i >= rounds.length ? "看结果" : "下一题", next, "primary"); setTimeout(() => b.focus({ preventScroll: true })); return b; };
  const end = () => {
    prog.textContent = "";
    Store.setPref("lastDrill", Date.now());
    Store.setPref("drills", { ...Store.pref("drills", {}), [id]: { right, of: rounds.length, at: Date.now() } });
    put(slot, h("section", { class: "panel result" }, h("div", { class: "big tnum" }, `${right} / ${rounds.length}`), id === "want" ? h("div", { class: "muted" }, `计分 ${points}：选对 +1，选错 −1，读得太快又选错 −2。慢一点选对，一分也不少。`) : null, h("div", { class: "row" }, btn("再来一组", () => go(href("reading", id)), "primary"), h("a", { class: "btn", href: "#/reading" }, "回到读题训练"))));
  };
  next();
  return wrap;
}
const choiceList = (items, onPick) => { const bs = items.map((x, k) => h("button", { type: "button", class: "choice", onclick: () => onPick(k, bs) }, h("span", { class: "k" }, k + 1), line(x))); return bs; };
const keysOf = (bs, box) => box.addEventListener("keydown", e => { const k = +e.key - 1; if (bs[k] && !bs[k].disabled && !/INPUT|TEXTAREA/.test(e.target.tagName)) { e.preventDefault(); bs[k].click(); } });

// (a) what does it want? The clock only measures; a fast wrong answer costs more than a slow right one.
function want(q, done) {
  const t0 = Date.now(), load = readingLoad(q.prompt), items = targetItems(q.read, q.id + t0), fb = h("div", { class: "stack", role: "status" });
  const prompt = buildPrompt(q.prompt);
  const bs = choiceList(items.map(x => x.text), k => {
    const ok = items[k].right, t = (Date.now() - t0) / 1000;
    bs.forEach((b, j) => { b.disabled = true; if (items[j].right) b.classList.add("right"); else if (j === k) b.classList.add("wrong"); });
    if (!ok) prompt.paintKeys(q.read.keys, "hint");
    const fast = tooFast(load.seconds, t);
    put(fb, h("div", { class: "fb " + (ok ? "good" : "bad") }, h("span", null, ok ? "对了。" : "题目要的不是这个。", ` 你用了 ${Math.max(1, Math.round(t))} 秒，正常读完大约 ${Math.max(1, Math.round(load.seconds))} 秒。`, !ok && fast ? "这次扣 2 分。" : "")), done(ok, drillPoints(ok, load.seconds, t)));
    typeset(fb);
  });
  const box = h("article", { class: "q" }, prompt.el, h("div", { class: "rg-q" }, "这道题要你给出什么？"), h("div", { class: "choices" }, bs), fb);
  keysOf(bs, box);
  return box;
}
// (b) find the conditions
function find(q, done) {
  const fb = h("div", { class: "stack", role: "status" });
  const gate = readGate({ read: { asks: q.read.asks, not: [], keys: q.read.keys }, src: q.prompt, seed: q.id, level: 2, onPass: r => { put(fb, h("div", { class: "fb " + (r.missed ? "bad" : "good") }, r.missed ? `第一遍漏了 ${r.missed} 处。` : "一处都没漏。", h("div", { class: "muted small" }, "它们在题里决定：", asList(q.read.keys).map((k, i) => [i ? " · " : "", line(k)]))), done(!r.missed)); typeset(fb); } });
  return h("article", { class: "q" }, gate.el, fb);
}
// (c) one word changed
function word(g, done) {
  const A = buildPrompt(g.a), B = buildPrompt(g.b), fb = h("div", { class: "stack", role: "status" }), msg = h("div", { class: "rg-msg", role: "status" });
  const wordsOf = p => p.tokens.map(t => t.raw + (t.tail.replace(/[.,;:?!]$/, "") || "")), diff = changed(wordsOf(A), wordsOf(B));
  // the words the writer names, at the place where the two prompts really differ ("$B$" may stand in both)
  const place = (p, text, differ) => { const runs = g.change ? locateKeys(p.tokens, [text])[0]?.runs || [] : []; return runs.find(r => r.some(i => differ.includes(i))) || runs[0]; };
  const runB = place(B, g.change?.[1], diff.inB), runA = place(A, g.change?.[0], diff.inA);
  const hitB = runB?.length ? runB : diff.inB, hitA = runA?.length ? runA : diff.inA;
  let tries = 0, over = false;
  const tap = i => {
    if (over) return;
    if (hitB.includes(i) || !hitB.length) { over = true; B.paint([i], "on", false); B.paint(hitB, "ok"); A.paint(hitA, "ok"); B.el.classList.remove("marking"); put(msg); ask(); return; }
    tries++;
    B.paint([i], "miss");
    setTimeout(() => B.paint([i], "miss", false), 700);
    put(msg, tries >= 3 ? "一句一句对着看：先看最后一句，再看数字和式子。" : "这里两题是一样的。");
    if (tries >= 5) { over = true; B.paint(hitB, "ok"); A.paint(hitA, "ok"); put(msg, "变的是标出来的地方。"); ask(); }
  };
  B.el.classList.add("marking");
  B.el.addEventListener("click", e => { const t = e.target.closest(".tk"); if (t) tap(+t.dataset.i); });
  B.tokens.forEach((t, i) => { const x = t.els[0]; x.tabIndex = i ? -1 : 0; x.setAttribute("role", "button"); });
  B.el.addEventListener("keydown", e => { const t = e.target.closest?.(".tk"); if (!t) return; const i = +t.dataset.i, d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (d && B.tokens[i + d]) { e.preventDefault(); t.tabIndex = -1; const n = B.tokens[i + d].els[0]; n.tabIndex = 0; n.focus(); } else if (e.key === " " || e.key === "Enter") { e.preventDefault(); tap(i); } });
  const end = ok => { put(fb, h("div", { class: "fb " + (ok ? "good" : "bad") }, g.ask?.feedback ? line(asList(g.ask.feedback)[g.picked] || "", "div") : null, h("div", null, h("b", null, "第一题 "), line(String(g.answer_a ?? "")), h("br"), h("b", null, "第二题 "), line(String(g.answer_b ?? ""))), g.why ? line(g.why, "div") : null, g.text ? line(g.text, "div", "muted small") : null), done(ok && tries < 3)); typeset(fb); };
  function ask() {
    const a = g.ask, choices = asList(a?.choices);
    if (choices.length < 2) { end(true); return; }
    const order = shuffled(choices.map((_, i) => i), rng(g.a)), fixed = choices.every(c => String(c).length <= 14) && /^(\(a\)|both|neither)/i.test(String(choices[0])) ? choices.map((_, i) => i) : order;
    const bs = choiceList(fixed.map(i => String(choices[i])), k => { bs.forEach((b, j) => { b.disabled = true; if (fixed[j] === a.answer) b.classList.add("right"); else if (j === k) b.classList.add("wrong"); }); g.picked = fixed[k]; end(fixed[k] === a.answer); });
    put(fb, h("div", { class: "rg-q" }, line(a.prompt || "答案怎么变？")), h("div", { class: "choices" }, bs));
    keysOf(bs, fb);
    typeset(fb);
    bs[0].focus({ preventScroll: true });
  }
  return h("article", { class: "q" }, h("div", { class: "gym2" }, h("div", { class: "card" }, h("span", { class: "label" }, "第一题 (a)"), A.el), h("div", { class: "card" }, h("span", { class: "label" }, "第二题 (b)"), B.el)), h("div", { class: "rg-q" }, "点出第二题里变了的词。"), msg, fb);
}
// (d) read back: shown once, then hidden
function back(q, done) {
  const prompt = buildPrompt(q.prompt), panel = h("div", { class: "stack" }), box = h("article", { class: "q" }), slot = h("div");
  let n = 0, hits = 0, asked = 0;
  const b = btn("", () => step(), "primary"), count = h("span", { class: "muted tnum" });
  const draw = () => { prompt.show(n); put(b, n + 1 >= prompt.total ? "读完了，收起来" : "下一句", h("kbd", null, "空格")); count.textContent = `${n + 1} / ${prompt.total} 句`; };
  const step = () => { if (n + 1 < prompt.total) { n++; draw(); return; } slot.replaceChildren(h("div", { class: "locked" }, icon("eye", 16), "题目收起来了。")); question(); };
  // what it wants, and one condition it really states among some it does not
  const text = q.prompt.replace(/\s+/g, " "), keys = asList(q.read.keys).filter(k => text.includes(k.replace(/\s+/g, " ")));
  const key = keys.find(k => !String(q.read.asks).includes(k)) || keys[0] || asList(q.read.keys)[0];
  const decoys = shuffled(uniq(Object.values(Data.bank).flatMap(x => x.all).filter(x => x.course === q.course && x.id !== q.id && x.read && !/\{\{/.test(x.prompt)).flatMap(x => asList(x.read.keys)).filter(k => !text.includes(k) && k.length < 40 && !/\{\{/.test(k) && /\$/.test(k) === /\$/.test(key))), rng(q.id + n)).slice(0, 2);
  const filler = ["$x>0$", "integer", "exact", "at least", "in radians", "positive", "distinct"].filter(k => !text.toLowerCase().includes(k.toLowerCase()) && k !== key);
  while (decoys.length < 2) decoys.push(filler.shift());
  const qsList = [{ ask: "题目要你给出什么？", items: targetItems(q.read, q.id) }, { ask: "下面哪一个，题目里真的写了？", items: shuffled([{ text: key, right: true }, ...decoys.map(t => ({ text: t, right: false }))], rng(q.id + "k")) }];
  function question() {
    const { ask, items } = qsList[asked];
    const bs = choiceList(items.map(x => x.text), k => {
      const ok = items[k].right;
      if (ok) hits++;
      bs.forEach((x, j) => { x.disabled = true; if (items[j].right) x.classList.add("right"); else if (j === k) x.classList.add("wrong"); });
      asked++;
      if (asked < qsList.length) { setTimeout(question, 450); return; }
      prompt.showAll();
      slot.replaceChildren(prompt.el);
      prompt.paintKeys(q.read.keys, "hint");
      panel.append(h("div", { class: "fb " + (hits === 2 ? "good" : "bad") }, hits === 2 ? "两个都对。" : "把题目再看一遍，标黄的是不能漏的地方。"), done(hits === 2));
      typeset(box);
    });
    const part = h("div", { class: "stack" }, h("div", { class: "rg-q" }, `${asked + 1}. ${ask}`), h("div", { class: "choices" }, bs));
    if (!asked) put(panel);
    panel.append(part);
    keysOf(bs, part);
    typeset(part);
    bs[0].focus({ preventScroll: true });
  }
  slot.append(prompt.el);
  put(panel, h("div", { class: "row" }, b, count));
  box.append(slot, panel);
  box.addEventListener("keydown", e => { if (e.key === " " && e.target !== b && !asked && b.isConnected) { e.preventDefault(); step(); } });
  draw();
  setTimeout(() => b.focus({ preventScroll: true }));
  return box;
}
export { Care, CONF_ZH, prose, empty };
