/* Template questions: `vars`, `derived` and {{placeholders}}. An expression evaluator with Python's precedence
   (no eval, no new Function): -x**2 is -(x**2), a**b**c is a**(b**c). Pure: Node can import it. */
import { rng, fmtVal, isNum, isObj } from "./util.js";

const fact = n => { if (n < 0 || n !== Math.round(n) || n > 170) return NaN; let r = 1; for (let i = 2; i <= n; i++) r *= i; return r; };
export function comb(n, k) {
  if (n < 0 || k < 0 || n !== Math.round(n) || k !== Math.round(k)) return NaN;
  if (k > n) return 0;
  const m = Math.min(k, n - k);
  let r = 1;
  for (let i = 1; i <= m; i++) r = r * (n - m + i) / i; // multiply first: every step stays a whole number
  return r < 1e15 ? Math.round(r) : r;
}
export const FUNCS = {
  sin: Math.sin, cos: Math.cos, tan: Math.tan, asin: Math.asin, acos: Math.acos, atan: Math.atan,
  exp: Math.exp, log: Math.log, sqrt: Math.sqrt, abs: Math.abs, sinh: Math.sinh, cosh: Math.cosh, tanh: Math.tanh,
  comb, fact,
};
const ARGS = { comb: 2 };
const CONSTS = { pi: Math.PI };
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

// compileExpr("a*n", ["a","n"]) -> (2, 3) => 6; null when the text is not a valid expression
export function compileExpr(expr, names = []) {
  const toks = String(expr ?? "").match(/\d+\.?\d*(?:[eE][+-]?\d+)?|\.\d+(?:[eE][+-]?\d+)?|[A-Za-z_]\w*|\*\*|\/\/|\S/g) || [];
  let i = 0;
  const eat = t => toks[i] === t && ++i;
  const fail = () => { throw new SyntaxError(String(expr)); };
  const atom = () => {
    const t = toks[i++];
    if (t === undefined) fail();
    if (/^[\d.]/.test(t)) { const v = +t; if (Number.isNaN(v)) fail(); return () => v; }
    if (t === "(") { const e = add(); if (!eat(")")) fail(); return e; }
    const k = names.indexOf(t);
    if (k >= 0) return v => v[k];
    if (own(CONSTS, t)) return () => CONSTS[t];
    if (own(FUNCS, t)) {
      if (!eat("(")) fail();
      const args = [add()];
      while (eat(",")) args.push(add());
      if (!eat(")") || args.length !== (ARGS[t] || 1)) fail();
      const f = FUNCS[t];
      return v => f(...args.map(a => a(v)));
    }
    return fail();
  };
  const power = () => { const b = atom(); if (!eat("**")) return b; const e = unary(); return v => b(v) ** e(v); };
  const unary = () => {
    if (eat("-")) { const u = unary(); return v => -u(v); }
    return eat("+") ? unary() : power();
  };
  const chain = (next, ops) => () => {
    let l = next();
    while (toks[i] !== undefined && own(ops, toks[i])) { const op = ops[toks[i++]], a = l, b = next(); l = v => op(a(v), b(v)); }
    return l;
  };
  const mul = chain(unary, { "*": (a, b) => a * b, "/": (a, b) => a / b, "//": (a, b) => Math.floor(a / b), "%": (a, b) => a - b * Math.floor(a / b) });
  const add = chain(mul, { "+": (a, b) => a + b, "-": (a, b) => a - b });
  try {
    if (!toks.length) return null;
    const e = add();
    return i < toks.length ? null : (...vals) => e(vals);
  } catch { return null; }
}
export function evalExpr(src, env = {}) {
  if (typeof src === "number") return src;
  const names = Object.keys(env), f = compileExpr(src, names);
  return f ? f(...names.map(n => env[n])) : NaN;
}

// [min, max, step] -> every value, free of floating-point dust
export function varValues(spec) {
  const [lo, hi, step] = spec;
  if (!(step > 0) || !(hi >= lo)) return [lo];
  const n = Math.round((hi - lo) / step) + 1, places = Math.max(0, -Math.floor(Math.log10(step)) + 1);
  return Array.from({ length: Math.min(n, 1000) }, (_, i) => +(lo + i * step).toFixed(places));
}

export function fill(v, env) {
  if (typeof v === "string") return v.includes("{{") ? v.replace(/\{\{\s*(\w+)\s*\}\}/g, (m, k) => (own(env, k) ? fmtVal(env[k]) : m)) : v;
  if (Array.isArray(v)) return v.map(x => fill(x, env));
  if (isObj(v)) return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fill(x, env)]));
  return v;
}
const TEXT = ["prompt", "context", "solution", "model_answer", "marking", "feedback", "choices", "read", "hint", "unit"];
export const isTemplate = q => !!(q && ((q.vars && Object.keys(q.vars).length) || (q.derived && Object.keys(q.derived).length)));

// the question with one set of numbers: same seed, same numbers
export function instantiate(q, seed) {
  const env = {}, rnd = rng(`${seed}:${q.id}`);
  for (const [k, spec] of Object.entries(q.vars || {})) {
    const vs = Array.isArray(spec) && spec.length === 3 && spec.every(isNum) ? varValues(spec) : Array.isArray(spec) ? spec : [spec];
    env[k] = vs[Math.floor(rnd() * vs.length)];
  }
  for (const [k, src] of Object.entries(q.derived || {})) env[k] = evalExpr(src, env);
  const num = a => (Array.isArray(a) ? a.map(num) : typeof a === "string" ? evalExpr(a, env) : a);
  const out = { ...q };
  if (kindOf(q) === "numeric") {
    out.answer = num(q.answer);
    if (isNum(out.answer)) env.ans = out.answer;
  }
  for (const k of TEXT) if (q[k] !== undefined) out[k] = fill(q[k], env);
  if (Array.isArray(q.traps)) out.traps = q.traps.map(t => ({ ...t, ...(t.value !== undefined ? { value: num(t.value) } : {}), ...(t.why ? { why: fill(t.why, env) } : {}) }));
  return out;
}
// mcq | multi | numeric | free, whatever field the content uses
export const kindOf = q => {
  const t = q.qtype || (q.type !== "question" ? q.type : null);
  if (t) return t;
  if (Array.isArray(q.choices)) return Array.isArray(q.answer) ? "multi" : "mcq";
  return q.answer !== undefined ? "numeric" : "free";
};
