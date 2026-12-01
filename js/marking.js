/* Marking against a Cambridge-style scheme (APP-spec section 4). Self-contained.
   First half: pure functions (codes, dependencies, what a right answer proves), tested in dev/test_logic.mjs.
   Second half: the mark table and the code chips. The answer parser lives in answers.js and is re-exported here. */
import { asList, sum } from "./util.js";
import { h, put, btn, icon, line, work, typeset, showPop, md } from "./core.js";
import { causePicker } from "./reading.js";
export { parseAnswer, checkAnswer, matchTrap, specOfQuestion, specOfPart, statusLine, showAnswer, canCheck, STATUS_KIND } from "./answers.js";

// ====================================================================== pure part

// "DM1", "A1 CAO", "*M1", "B2,1,0", "1FT", "SC B1" -> { kind, n, ft, star, tags, label }
const TAGS = ["CAO", "CWO", "ISW", "AWRT", "AEF", "SOI", "NFWW", "WWW", "BOD", "AG", "OE", "SC", "MR", "PA", "FT"];
export function parseCode(code) {
  const raw = String(code ?? "").trim();
  let s = raw.replace(/[√✓]/g, "FT").toUpperCase();
  const tags = [];
  for (const t of TAGS) { const re = new RegExp(`(^|[^A-Z])${t}(?![A-Z])|(\\d)${t}(?![A-Z])`, "g"); if (re.test(s)) { tags.push(t); s = s.replace(re, "$1$2 "); } }
  const dep = /\bDEP\b|\bD+(?=[MB]\d?)/.test(s) || /^\*?D+[MB]/.test(s.trim());
  const star = /\*/.test(s);
  s = s.replace(/\bDEP\b/g, "");
  const m = s.match(/D*([MAB])\s*(\d+)?/), digits = s.match(/(\d+)/);
  const letter = m ? m[1] : null;
  const n = letter && m[2] ? +m[2] : digits ? +digits[1] : 1;
  const kind = letter === "M" ? (dep ? "DM" : "M") : letter === "B" ? (dep ? "DB" : "B") : letter === "A" ? "A" : "B";
  return { kind, n: n > 0 ? n : 0, ft: tags.includes("FT"), ag: tags.includes("AG"), star, tags, plain: !letter, label: raw || "B1" };
}
export function schemeRows(scheme) {
  return asList(scheme).map((r, i) => {
    const o = typeof r === "string" ? { for: r } : r || {};
    const c = parseCode(o.code || "B1");
    return { i, code: o.code || "B1", for: o.for || "", zh: o.zh || "", part: o.part ?? null, needs: o.needs || null, indep: o.indep === true, ...c };
  });
}
export const marksOfRows = rows => sum(rows.map(r => r.n));

// why row i cannot be ticked yet: null, or { row, zh } (dependencies only look upwards, inside one part)
export function blocked(rows, ticks, i) {
  const r = rows[i], got = j => Number(ticks[j] || 0) > 0;
  const above = rows.slice(0, i).filter(x => (x.part ?? null) === (r.part ?? null));
  if (r.needs === "prev" && above.length && !got(above.at(-1).i)) return { row: above.at(-1).i, zh: `这一分要求上一行 ${above.at(-1).label} 已经拿到。` };
  // [[1, 2]]: at least one of those rows, instead of the usual rule
  if (Array.isArray(r.needs) && Array.isArray(r.needs[0])) {
    const any = above.filter((_, k) => r.needs[0].includes(k + 1));
    return any.length && !any.some(x => got(x.i)) ? { row: any.at(-1).i, zh: `这一分要求前面的 ${any.map(x => x.label).join(" 或 ")} 至少拿到一个。` } : null;
  }
  // "all": every mark above in this part; [1, 3]: those rows of the part, counted from 1
  const miss = (r.needs === "all" ? above : Array.isArray(r.needs) ? above.filter((_, k) => r.needs.includes(k + 1)) : []).find(x => !got(x.i));
  if (miss) return { row: miss.i, zh: r.needs === "all" ? `这一分要求本问前面的分全部拿到，还差 ${miss.label}。` : `这一分要求前面的 ${miss.label} 已经拿到。` };
  if (r.indep) return null;
  if (r.kind === "A") {
    const ms = above.filter(x => x.kind === "M" || x.kind === "DM");
    if (ms.length && !ms.some(x => got(x.i))) return { row: ms.at(-1).i, zh: `${r.label} 是准确分，跟着方法分走：它前面的 M 一个都没拿到，这一分就不能给。` };
  }
  const depends = kinds => { const list = above.filter(x => kinds.includes(x.kind)); return list.filter(x => x.star).at(-1) || list.at(-1); };
  if (r.kind === "DM") { const m = depends(["M", "DM"]); if (m && !got(m.i)) return { row: m.i, zh: `${r.label} 依赖前面的 ${m.label}：那一分拿到了，这一分才算数。` }; }
  if (r.kind === "DB") { const b = depends(["B", "DB"]); if (b && !got(b.i)) return { row: b.i, zh: `${r.label} 依赖前面的 ${b.label}：那一分拿到了，这一分才算数。` }; }
  return null;
}
// the closest M above an A mark is not ticked: allowed, but worth a word
export function weak(rows, ticks, i) {
  const r = rows[i];
  if (r.kind !== "A" || r.indep) return null;
  const m = rows.slice(0, i).filter(x => (x.part ?? null) === (r.part ?? null) && (x.kind === "M" || x.kind === "DM")).at(-1);
  return m && !(Number(ticks[m.i] || 0) > 0) ? `它上面最近的 ${m.label} 没有勾。通常这一步的方法分没拿到，${r.label} 也拿不到。` : null;
}
// the marks that count: ticks and proved rows, minus everything whose mark above is missing
export function award(rows, ticks, proved = []) {
  const eff = rows.map(() => 0), waiting = [];
  rows.forEach((r, i) => {
    const want = proved.includes(i) ? r.n : Math.min(r.n, Number(ticks[i] === true ? r.n : ticks[i] || 0));
    if (!want) return;
    if (blocked(rows, eff, i)) { if (proved.includes(i)) waiting.push(i); return; }
    eff[i] = want;
  });
  return { eff, waiting, got: sum(eff), max: marksOfRows(rows) };
}
// a tick or untick, with everything that can no longer stand taken away
export function setTick(rows, ticks, i, value) {
  const next = rows.map((r, k) => Number(ticks[k] === true ? r.n : ticks[k] || 0));
  if (value) { const why = blocked(rows, next, i); if (why) return { ticks: next, removed: [], why }; }
  next[i] = value === true ? rows[i].n : Math.max(0, Math.min(rows[i].n, Number(value) || 0));
  const removed = [];
  rows.forEach((r, k) => { if (next[k] && k !== i && blocked(rows, next, k)) { next[k] = 0; removed.push(k); } });
  return { ticks: next, removed, why: null };
}
// what the typed final answer says about the table: a right one proves the last accuracy mark, a wrong one rules it out
export function autoRows(rows, ok) {
  if (ok === null || ok === undefined || !rows.length) return { proved: [], failed: [] };
  const last = rows.filter(r => (r.kind === "A" || r.kind === "B" || r.kind === "DB") && !r.ag).at(-1);
  if (!last) return { proved: [], failed: [] };
  // B marks before other marks are not the final answer
  if (last.kind !== "A" && rows.some(r => r.i > last.i)) return { proved: [], failed: [] };
  return ok ? { proved: [last.i], failed: [] } : { proved: [], failed: [last.i] };
}
export const lostRows = (rows, eff) => rows.filter((r, i) => eff[i] < r.n);

// ---------- what the codes mean: marking.json when it is there, otherwise these ----------
export const CODES = [
  ["M", "Method mark", "方法分", "奖励正确的方法。式子列对、步骤走对就给，后面算错数不影响它；只写公式不代入、或者方法本身错了，就没有。"],
  ["A", "Accuracy mark", "准确分", "奖励正确的结果或中间式。它依赖前面的方法分：对应的 M 没拿到，A 也不能给。"],
  ["B", "Independent mark", "独立分", "独立的一分：这一条写对就给，和其他分没有关系。"],
  ["DM", "Dependent method mark", "依赖型方法分", "这个方法分依赖前面一个方法分：前面的 M 拿到了，它才算数。"],
  ["DB", "Dependent B mark", "依赖型独立分", "依赖前面某个 B 分的一分。"],
  ["FT", "Follow through (√)", "跟随得分", "前面的结果算错了，但你用它把后面正确地做下去，这一分仍然给。"],
  ["AG", "Answer given", "答案已给出", "题目已经把答案写出来（show that）。分数只给过程：每一步都要写，跳步就丢分。"],
  ["AEF", "Any equivalent form", "任何等价形式", "写成任何等价的形式都算对。"],
  ["OE", "Or equivalent", "或等价写法", "等价的写法同样给分。"],
  ["CAO", "Correct answer only", "只认正确答案", "只有完全正确的答案才给分，不跟随前面的错误。"],
  ["CWO", "Correct working only", "只认正确过程", "答案对、过程也必须全对，才给这一分。"],
  ["WWW", "Without wrong working", "过程无误", "过程里没有错误才给。"],
  ["NFWW", "Not from wrong working", "不能来自错误过程", "答案虽然对，但如果来自错误的过程，就不给。"],
  ["ISW", "Ignore subsequent working", "忽略后续", "已经写出正确答案以后，多写的内容不再扣分。"],
  ["SOI", "Seen or implied", "写出或可看出", "写出来，或者从后面的步骤能看出你用了它，都算。"],
  ["AWRT", "Answer which rounds to", "四舍五入后等于", "只要你的答案四舍五入后等于给出的数，就算对。"],
  ["SC", "Special case", "特殊情形", "方法有错，但属于事先约定的特殊情形，给少量的分。"],
  ["MR", "Misread", "误读数据", "把题目里的数看错了，但难度没有降低：之后的 A 和 B 变成跟随得分，再扣 1 分。"],
  ["PA", "Premature approximation", "过早近似", "中间步骤取近似太早，最后一位不准，扣准确分。"],
  ["BOD", "Benefit of the doubt", "从宽处理", "写得不够清楚，但考官愿意相信你懂，给分。"],
].map(([code, name, zh, meaning]) => ({ code, name, zh, meaning }));
let known = null;
export const useCodes = list => { known = Array.isArray(list) && list.length ? list : null; };
export const codeList = () => known || CODES;
const same = (a, b) => String(a).replace(/[\s()]/g, "").toUpperCase() === b;
// "*M1" -> [*] [M1]; "A1 AG CWO" -> [A1] [AG] [CWO]: every piece has its own explanation
export function codeParts(label) {
  let s = String(label ?? "").trim() || "B1";
  const out = [];
  if (s.startsWith("*")) { out.push({ text: "*", keys: ["*"] }); s = s.slice(1).trim(); }
  const m = s.match(/^d?[MAB](?:\d+(?:[,/]\d)*|(?![A-Za-z]))/i) || s.match(/^\d+/);
  if (m) { const c = parseCode(m[0]); out.push({ text: m[0].replace(/^d(?=[mb])/i, "D"), main: true, keys: [c.kind, ...(/[,/]/.test(m[0]) ? ["B2/1/0"] : [])] }); s = s.slice(m[0].length); }
  for (const w of s.match(/dep\s*\*?|\*|√|✓|[A-Za-z]+(?:\s+[-−]?\d+(?:\.\d+)?)?/gi) || []) {
    const t = w.trim(), k = t.toUpperCase();
    out.push({ text: t, keys: /^DEP/.test(k) ? ["DEP*", "DM"] : k === "*" ? ["*"] : /[√✓]/.test(t) ? ["√", "FT"] : [k.split(/\s/)[0]] });
  }
  return out;
}
const findCode = k => {
  const look = list => list.find(x => same(x.code, k)) || (k.length > 1 ? list.find(x => same(String(x.code).split(/[,/ (]/)[0], k)) : null) || (k === "FT" ? list.find(x => /FT|√/.test(String(x.code))) : null);
  return look(codeList()) || look(CODES);
};
const infoOf = p => { const list = p.keys.map(findCode).filter(Boolean); return list.length ? list.slice(0, p.main ? 2 : 1) : [{ code: p.text, meaning: "这个代码的解释还在编写。" }]; };
export function codeInfo(label) {
  return codeParts(label).flatMap(p => infoOf(p).slice(0, 1));
}

// ====================================================================== DOM part

const sample = (x, cls, head) => {
  if (!x) return null;
  const o = typeof x === "string" ? { work: x } : x, work = o.work ?? o.line ?? o.text ?? "", why = o.why ?? o.zh ?? "";
  return h("div", { class: "code-eg " + cls }, h("span", { class: "tagm" }, head), h("span", null, work ? line(work) : null, why ? h("span", { class: "muted" }, work ? " " : "", line(why)) : null));
};
export const codeBody = c => h("div", { class: "code-body" },
  h("div", { class: "tt" }, h("b", { class: "mchip k-" + (/^D?[MAB](?:\d|$)/.test(c.code) ? parseCode(c.code).kind : "X") }, c.code), ` ${c.zh || ""} `, h("span", { class: "muted", lang: "en" }, c.name || "")),
  c.meaning ? h("div", { html: md(c.meaning) }) : null, sample(c.earn, "earn", "得"), sample(c.lose, "lose", "丢"));
export const codeChip = (label, { stack = false } = {}) => h("span", { class: "mcode" + (stack ? " stack-v" : "") }, codeParts(label).map(p => {
  const b = h("button", { type: "button", class: p.main ? "mchip k-" + parseCode(label).kind : "mchip mq", "data-code": p.text, "aria-label": `${p.text}：这个代码的意思`, onclick: e => { e.preventDefault(); e.stopPropagation(); showPop(b, infoOf(p).map(codeBody), { pin: true, cls: "code-pop", label: `${p.text} 的意思` }); } }, p.text);
  return b;
}));
export const chips = list => h("span", { class: "mchips" }, asList(list).map(m => codeChip(m.code || m)));

/* The mark table. opts:
     rows            schemeRows(...)
     ticks           array (kept by the caller), proved / failed: row numbers from the typed answer
     done, causes    saved state ({row: cause})
     onChange(ticks) onDone({got, max, eff, ticks})   onCause(row, cause)   onOverride()
     ft (text), ftOn, title, askCauses */
export function markTable(opts) {
  const { rows, causes = {}, ft, ftOn } = opts;
  let { proved = [], failed = [] } = opts;
  let ticks = rows.map((r, i) => Number(opts.ticks?.[i] === true ? r.n : opts.ticks?.[i] || 0));
  let done = !!opts.done;
  const el = h("div", { class: "mtable-box" });
  const notes = {};
  const state = () => award(rows, ticks, proved);
  const set = (i, v) => {
    if (failed.includes(i) && v) { notes[i] = "你填的最后答案和标准答案不一致，这一分一般拿不到。"; draw(); return; }
    const r = setTick(rows, ticks.map((t, k) => (proved.includes(k) ? (award(rows, ticks, proved).eff[k] || 0) : t)), i, v);
    for (const k of Object.keys(notes)) delete notes[k];
    if (r.why) notes[i] = r.why.zh;
    else {
      ticks = r.ticks.map((t, k) => (proved.includes(k) ? ticks[k] : t));
      r.removed.filter(k => !proved.includes(k)).forEach(k => (notes[k] = "前面的分去掉了，这一分也跟着去掉。"));
      const w = v ? weak(rows, state().eff, i) : null;
      if (w) notes[i] = w;
    }
    opts.onChange?.(ticks);
    draw();
  };
  const tickBox = (r, i, st) => {
    const on = st.eff[i], isProved = proved.includes(i), dead = failed.includes(i);
    if (r.n > 1) {
      return h("span", { class: "mseg", role: "group", "aria-label": `${r.label} 给几分` }, Array.from({ length: r.n + 1 }, (_, v) =>
        h("button", { type: "button", "aria-pressed": String(on === v), disabled: done || isProved, onclick: () => set(i, v) }, v)));
    }
    const box = h("input", { type: "checkbox", id: `mt-${opts.id}-${i}`, "aria-label": `${r.label} ${r.for}`.replace(/\$/g, ""), disabled: done || isProved, onchange: e => { set(i, e.target.checked); el.querySelector(`#${CSS.escape(`mt-${opts.id}-${i}`)}`)?.focus({ preventScroll: true }); } });
    box.checked = on > 0 || (isProved && st.waiting.includes(i));
    box.indeterminate = isProved && st.waiting.includes(i);
    if (dead && !done) box.classList.add("dead");
    return box;
  };
  function draw() {
    const st = state();
    const list = rows.map((r, i) => {
      const lost = done && st.eff[i] < r.n;
      const tag = proved.includes(i) ? (st.waiting.includes(i) ? h("span", { class: "pill warn" }, "答案已对，等前面的 M") : h("span", { class: "pill good" }, "答案已证明")) : failed.includes(i) ? h("span", { class: "pill" }, "答案不符") : null;
      return h("div", { class: "mrow2" + (st.eff[i] ? " got" : "") + (lost ? " lost" : "") },
        h("span", { class: "mtick" }, tickBox(r, i, st)), codeChip(r.code, { stack: true }),
        h("label", { class: "mtext", for: r.n > 1 ? null : `mt-${opts.id}-${i}` },
          h("span", { class: "mfor", lang: "en" }, line(r.for), tag ? [" ", tag] : null),
          r.zh ? h("span", { class: "mzh" }, line(r.zh)) : null),
        notes[i] ? h("div", { class: "mnote", role: "status" }, notes[i]) : null,
        lost && opts.askCauses !== false ? h("div", { class: "mcause" }, h("span", { class: "muted" }, "这一分为什么丢："), causePicker(c => pickCause(i, c), causes[i] || null, { small: true, label: `${r.label} 为什么丢` })) : null);
    });
    const lostN = st.max - st.got;
    put(el,
      ft && ftOn ? h("div", { class: "fb neutral" }, h("b", null, "跟随得分 FT："), line(ft)) : null,
      h("div", { class: "mtable", role: "group", "aria-label": "评分表" }, list),
      done
        ? h("div", { class: "msum" }, h("span", { class: "mgot tnum" }, `${st.got} / ${st.max}`), h("span", null, lostN ? `考试里你会拿到 ${st.got} 分。` : "考试里这里是满分。"),
          opts.locked ? null : btn("改一下", () => { done = false; draw(); opts.onEdit?.(); }, "small ghost"))
        : h("div", { class: "msum" }, h("span", { class: "tnum muted" }, `已勾 ${st.got} / ${st.max}`), btn("判完了", finish, "small primary"),
          failed.length && opts.onOverride ? btn("我写的其实是对的", () => { failed = []; opts.onOverride(); draw(); }, "small ghost") : null));
    typeset(el);
  }
  const pickCause = (i, c) => {
    causes[i] = c;
    const st = state();
    // the other lost marks of this part start from the same cause; each can still be changed
    rows.forEach((r, k) => { if (st.eff[k] < r.n && !causes[k]) { causes[k] = c; opts.onCause?.(k, c, true); } });
    opts.onCause?.(i, c, false);
    const open = document.activeElement?.textContent;
    draw();
    [...el.querySelectorAll(".mcause button")].find(b => b.textContent === open && b.closest(".mrow2") === el.querySelectorAll(".mrow2")[i])?.focus({ preventScroll: true });
  };
  function finish() { done = true; const st = state(); opts.onDone?.({ got: st.got, max: st.max, eff: st.eff, ticks }); draw(); }
  draw();
  return { el, get state() { return state(); }, get done() { return done; }, finish, causes, refresh(p, f) { proved = p; failed = f; draw(); } };
}

// "Model answer" and "Our worked solution": closed until asked for
export function foldBtn(label, content, { open = false, cls = "" } = {}) {
  let body = null;
  const b = btn([icon("read", 16), label], () => {
    const on = b.getAttribute("aria-expanded") !== "true";
    b.setAttribute("aria-expanded", String(on));
    if (on && !body) { body = h("div", { class: "fold " + cls }, typeof content === "function" ? content() : work(content)); box.append(body); typeset(body); } else if (body) body.hidden = !on;
  }, "small", { "aria-expanded": "false" });
  const box = h("div", { class: "foldbox" }, b);
  if (open) b.click();
  return box;
}
