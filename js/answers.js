/* Reading and checking typed answers. No eval, no new Function; pure, so Node can test it.
     parseAnswer("2sqrt3, -2√3")  -> the values he wrote, with how precisely he wrote them
     checkAnswer(text, spec)      -> { status, ... }   spec = { value, tol, rel, sf, dp, unit, exact, frac, also, behind }
       right     the exact value, or correctly rounded
       accuracy  the right value with too few figures, or badly rounded
       form      the right value, rounded, where an exact value is asked for
       unit      the right value with another unit
       part      some of the values are missing            extra   more values than the question wants
       wrong · unparsed · empty
     matchTrap(q, response)       -> the trap whose value (or choice) he gave */
import { isNum, asList, roundSig, roundDp, fmtRounded } from "./util.js";

// ---------- the text he typed, in one plain spelling ----------
const SUP = { "⁰": "0", "¹": "1", "²": "2", "³": "3", "⁴": "4", "⁵": "5", "⁶": "6", "⁷": "7", "⁸": "8", "⁹": "9", "⁺": "+", "⁻": "-", "⁽": "(", "⁾": ")" };
const VULGAR = { "¼": "1/4", "½": "1/2", "¾": "3/4", "⅓": "1/3", "⅔": "2/3", "⅕": "1/5", "⅖": "2/5", "⅗": "3/5", "⅘": "4/5", "⅙": "1/6", "⅚": "5/6", "⅛": "1/8", "⅜": "3/8", "⅝": "5/8", "⅞": "7/8" };
export function clean(raw) {
  let s = String(raw ?? "");
  s = s.replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁽⁾]+/g, m => `^(${[...m].map(c => SUP[c]).join("")})`);
  s = s.replace(/(\d+)\s*([¼½¾⅓⅔⅕⅖⅗⅘⅙⅚⅛⅜⅝⅞])/g, (_, d, f) => `(${d}+${VULGAR[f]})`).replace(/[¼½¾⅓⅔⅕⅖⅗⅘⅙⅚⅛⅜⅝⅞]/g, f => `(${VULGAR[f]})`);
  s = s.normalize("NFKC");
  // pasted LaTeX
  s = s.replace(/\$/g, " ").replace(/\\(?:left|right|displaystyle|quad|[,;:! ])/g, " ");
  s = s.replace(/\\(?:mathrm|text|mathbf|operatorname)\s*\{([^{}]*)\}/g, "$1").replace(/\^\s*\{?\s*\\circ\s*\}?|\\degree/g, "°");
  for (let k = 0; k < 12 && /\\(?:[dt]?frac|sqrt|binom)/.test(s); k++) {
    const t = s.replace(/\\[dt]?frac\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g, "(($1)/($2))").replace(/\\[dt]?frac\s*(\d)\s*(\d)/g, "(($1)/($2))")
      .replace(/\\sqrt\s*\[([^\]]*)\]\s*\{([^{}]*)\}/g, "(($2)^(1/($1)))").replace(/\\sqrt\s*\{([^{}]*)\}/g, " sqrt($1)")
      .replace(/\\binom\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g, " ncr($1,$2)");
    if (t === s) break;
    s = t;
  }
  s = s.replace(/\\(?:times|cdot)/g, "*").replace(/\\div/g, "/").replace(/\\pm/g, "±").replace(/\\(?:leq?|geq?|lt|gt)\b/g, "<").replace(/\\%/g, "%").replace(/\\/g, " ");
  s = s.replace(/\{/g, "(").replace(/\}/g, ")").replace(/\[/g, "(").replace(/\]/g, ")");
  // symbols and words
  s = s.replace(/[−–—\u2012﹣]/g, "-").replace(/[×✕✖·⋅∙•∗]/g, "*").replace(/[÷∕⁄]/g, "/").replace(/\*\*/g, "^");
  s = s.replace(/√|根号/g, " sqrt ").replace(/∛/g, " cbrt ").replace(/[πΠ]/g, " pi ").replace(/ℯ/g, "e").replace(/[≈≃≅]/g, "=").replace(/[º˚]|度/g, "°");
  s = s.replace(/或者|或|以及|和|、|；|;|\n/g, ",").replace(/，/g, ",").replace(/约等于|约|等于/g, "=").replace(/\s(?:or|and)\s/gi, ",");
  s = s.replace(/(\d|\))\s*[xX]\s*(?=\d)/g, "$1*");
  return s.trim();
}

// ---------- units ----------
const UNIT_NAME = {
  metre: "m", metres: "m", meter: "m", meters: "m", second: "s", seconds: "s", sec: "s", secs: "s", minute: "min", minutes: "min", mins: "min", hour: "h", hours: "h", hr: "h", hrs: "h",
  degree: "°", degrees: "°", deg: "°", radian: "rad", radians: "rad", rads: "rad", newton: "n", newtons: "n", joule: "j", joules: "j", watt: "w", watts: "w",
  kilogram: "kg", kilograms: "kg", gram: "g", grams: "g", centimetre: "cm", centimetres: "cm", centimeters: "cm", kilometre: "km", kilometres: "km", unit: "units", percent: "%", ms: "m s",
};
const BASE_UNITS = new Set(["m", "cm", "mm", "km", "s", "min", "h", "kg", "g", "t", "n", "kn", "j", "kj", "w", "kw", "pa", "hz", "rad", "°", "%", "units", "rev", "l", "ml", "tonne", "tonnes", "day", "days", "year", "years"]);
// "m s^-1", "ms-1" and "m/s" give the same key; null when it is not a unit
export function unitKey(u) {
  let s = String(u ?? "").normalize("NFKC").replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻]+/g, m => [...m].map(c => SUP[c]).join("")).replace(/[−–]/g, "-").replace(/\\circ|\^\s*\{?\\circ\}?/g, "°")
    .replace(/\\(?:mathrm|text)\s*\{([^{}]*)\}/g, "$1").replace(/[${}()]/g, "").replace(/\\[,; ]/g, " ").replace(/per cent/gi, "%").replace(/\bper\b/gi, "/").toLowerCase().trim();
  if (!s) return null;
  const pow = new Map();
  let sign = 1;
  for (const tok of s.match(/\/|°|%|[a-z]+(?:\s*\^?\s*-?\d+)?/g) || []) {
    if (tok === "/") { sign = -1; continue; }
    const m = tok.match(/^([a-z°%]+)\s*\^?\s*(-?\d+)?$/);
    if (!m) return null;
    let names = [UNIT_NAME[m[1]] || m[1]];
    if (names[0] === "m s") names = ["m", "s"];
    if (names[0] === "nm" || names[0] === "ns") names = ["n", names[0][1]];
    names.forEach((n, i) => { const p = sign * (i === names.length - 1 && m[2] ? +m[2] : 1); pow.set(n, (pow.get(n) || 0) + p); });
    if (names.some(n => !BASE_UNITS.has(n))) return null;
  }
  if (!pow.size || s.replace(/\/|°|%|[a-z]+(?:\s*\^?\s*-?\d+)?|\s|\.|\*/g, "")) return null;
  return [...pow].filter(([, p]) => p).sort(([a], [b]) => (a < b ? -1 : 1)).map(([n, p]) => (p === 1 ? n : n + p)).join(" ");
}

// ---------- the expression in one item ----------
const R2 = Math.PI / 180;
export const numsOf = v => asList(v).map(x => (typeof x === "string" && x.trim() !== "" && Number.isFinite(+x) ? +x : x)).filter(isNum);
const fact = n => { if (n < 0 || n !== Math.round(n) || n > 170) return NaN; let r = 1; for (let i = 2; i <= n; i++) r *= i; return r; };
const ncr = (n, k) => { if (k < 0 || k > n || n !== Math.round(n) || k !== Math.round(k)) return NaN; let r = 1; for (let i = 1; i <= Math.min(k, n - k); i++) r = r * (n - Math.min(k, n - k) + i) / i; return Math.round(r); };
const npr = (n, k) => { let r = 1; for (let i = 0; i < k; i++) r *= n - i; return k >= 0 && k <= n ? r : NaN; };
const TRIG = { sin: Math.sin, cos: Math.cos, tan: Math.tan, sec: x => 1 / Math.cos(x), cosec: x => 1 / Math.sin(x), csc: x => 1 / Math.sin(x), cot: x => 1 / Math.tan(x), sinh: Math.sinh, cosh: Math.cosh, tanh: Math.tanh };
const INV = { sin: Math.asin, cos: Math.acos, tan: Math.atan, sinh: Math.asinh, cosh: Math.acosh, tanh: Math.atanh, sec: x => Math.acos(1 / x), cosec: x => Math.asin(1 / x), csc: x => Math.asin(1 / x), cot: x => Math.atan(1 / x) };
const FN = {
  ...TRIG, ln: Math.log, log: Math.log10, lg: Math.log10, log10: Math.log10, log2: Math.log2, exp: Math.exp, sqrt: Math.sqrt, root: Math.sqrt, cbrt: Math.cbrt, abs: Math.abs, fact,
  arcsin: Math.asin, arccos: Math.acos, arctan: Math.atan, asin: Math.asin, acos: Math.acos, atan: Math.atan, sech: x => 1 / Math.cosh(x), cosech: x => 1 / Math.sinh(x), coth: x => 1 / Math.tanh(x),
  arsinh: Math.asinh, arcosh: Math.acosh, artanh: Math.atanh, arcsinh: Math.asinh, arccosh: Math.acosh, arctanh: Math.atanh, asinh: Math.asinh, acosh: Math.acosh, atanh: Math.atanh,
};
const FN2 = { ncr, npr, comb: ncr, perm: npr };
const CONST = { pi: Math.PI, e: Math.E };
const ROOTS = new Set(["sqrt", "root", "cbrt"]);
const NAMES = [...Object.keys(FN), ...Object.keys(FN2), ...Object.keys(CONST)].sort((a, b) => b.length - a.length);
const splitNames = run => {
  const out = [];
  for (let p = 0; p < run.length;) {
    const n = NAMES.find(x => run.startsWith(x, p));
    if (!n) return null;
    out.push(n); p += n.length;
  }
  return out;
};
function lex(s, sci) {
  const toks = [];
  let i = 0;
  while (i < s.length) {
    const rest = s.slice(i);
    let m;
    if ((m = rest.match(/^\s+/))) { i += m[0].length; continue; }
    if (sci && (m = rest.match(/^(?:\d+\.?\d*|\.\d+)[eE][+-]?\d+(?![\w.])/))) { toks.push({ t: "num", v: +m[0], raw: m[0], sci: true }); i += m[0].length; continue; }
    if ((m = rest.match(/^(?:\d+\.?\d*|\.\d+)/))) { toks.push({ t: "num", v: +m[0], raw: m[0] }); i += m[0].length; continue; }
    if ((m = rest.match(/^(?:log10|log2)(?=\s*\()/i))) { toks.push({ t: "id", v: m[0].toLowerCase() }); i += m[0].length; continue; }
    if ((m = rest.match(/^[A-Za-z]+/))) {
      const run = m[0], low = run.toLowerCase(), after = rest.slice(run.length).trimStart();
      const prev = toks[toks.length - 1];
      // 8C3 and 8P3
      if (/^[CP]$/.test(run) && prev?.t === "num" && /^\d/.test(after)) { toks.push({ t: "op", v: run === "C" ? "nCr" : "nPr" }); i += 1; continue; }
      const unitLike = toks.length && (UNIT_NAME[low] || BASE_UNITS.has(low)) && !/^[(\d]/.test(after) && !(low in CONST);
      const names = unitLike ? null : splitNames(low === "E" ? run : low);
      if (!names) return { toks, rest };
      names.forEach(n => toks.push({ t: "id", v: n }));
      i += run.length;
      continue;
    }
    if (/^[-+*/^()!,±%°]/.test(rest)) { toks.push({ t: "op", v: rest[0] }); i++; continue; }
    return { toks, rest };
  }
  return { toks, rest: "" };
}
// one reading of the text: implicit products tight or not, ln 3/2 as (ln 3)/2 or ln(3/2), 3e-2 as 0.03 or 3e − 2
function evaluate(s, { tight, greedy, sci }) {
  const { toks, rest } = lex(s, sci);
  let i = 0, depth = 0, inFn = 0;
  const is = v => toks[i]?.t === "op" && toks[i].v === v;
  const eat = v => is(v) && ++i;
  const fail = () => { throw new SyntaxError(s); };
  const starts = () => toks[i] && (toks[i].t === "num" || toks[i].t === "id" || is("("));
  const group = () => { depth++; const v = add(); if (!eat(")")) fail(); depth--; return v; };
  function atom() {
    const k = toks[i++];
    if (!k) fail();
    if (k.t === "num") return k.v;
    if (k.t === "op" && k.v === "(") return group();
    if (k.t !== "id") fail();
    if (k.v in CONST) return CONST[k.v];
    if (k.v in FN2) {
      if (!eat("(")) fail();
      depth++;
      const a = add(); if (!eat(",")) fail();
      const b = add(); if (!eat(")")) fail();
      depth--;
      return FN2[k.v](a, b);
    }
    let f = FN[k.v], p = 1;
    if (k.v in TRIG && eat("^")) { p = unary(); if (p === -1) { f = INV[k.v]; p = 1; } }
    inFn++;
    let x;
    if (eat("(")) x = group();
    else if (ROOTS.has(k.v)) x = atom();
    else if (greedy) x = term(true);
    else { x = signed(); while (starts() && !(toks[i].t === "id" && toks[i].v in FN)) x *= power(); }
    inFn--;
    return f(x) ** p;
  }
  function postfix() {
    let v = atom();
    for (;;) {
      if (eat("!")) v = fact(v);
      else if (is("°") && (depth || inFn)) { i++; v *= R2; }
      else if (is("nCr")) { i++; v = ncr(v, atom()); }
      else if (is("nPr")) { i++; v = npr(v, atom()); }
      else return v;
    }
  }
  function power() { const b = postfix(); return eat("^") ? b ** unary() : b; }
  function signed() { return eat("-") ? -signed() : eat("+") ? signed() : power(); }
  function unary() { return signed(); }
  function factor(inside) {
    let v = signed();
    if (tight) while (starts()) { if (toks[i].t === "num" && toks[i - 1].t === "num") fail(); v *= power(); }
    return v;
  }
  function term(inside = false) {
    let v = factor(inside);
    for (;;) {
      if (eat("*")) v *= factor(inside);
      else if (eat("/")) v /= factor(inside);
      else if (starts()) { if (toks[i].t === "num" && toks[i - 1].t === "num") fail(); v *= power(); }
      else return v;
    }
  }
  function add() { let v = term(); for (;;) { if (eat("+")) v += term(); else if (eat("-")) v -= term(); else return v; } }
  try {
    if (!toks.length) return null;
    const v = add();
    let unit = null;
    if (i < toks.length) {
      const tail = toks.slice(i);
      if (tail.length === 1 && tail[0].t === "op" && (tail[0].v === "°" || tail[0].v === "%")) unit = tail[0].v; else return null;
    }
    return Number.isFinite(v) ? { v: Object.is(v, -0) ? 0 : v, toks, rest: rest.trim(), unit } : null;
  } catch { return null; }
}

const precision = raw => {
  const m = String(raw).match(/^(\d*)\.?(\d*)(?:[eE]([+-]?\d+))?$/);
  if (!m) return { sig: null, places: null };
  const digits = (m[1] + m[2]).replace(/^0+/, "");
  return { sig: Math.max(digits.length, 1), places: Math.max(0, m[2].length - (m[3] ? +m[3] : 0)) };
};
// one value as typed: { v, alts, unit, pct, dec, sig, places }
function readItem(text) {
  let s = text.trim().replace(/\(\s*([A-Za-z°%][A-Za-z°%^/\s\d.-]*)\)\s*$/, (m, u) => (unitKey(u) ? " " + u : m));
  const mixed = s.match(/^([+-]?)\s*(\d+)\s+(\d+)\s*\/\s*(\d+)$/);
  if (mixed) { const v = (mixed[1] === "-" ? -1 : 1) * (+mixed[2] + +mixed[3] / +mixed[4]); return Number.isFinite(v) ? { v, alts: [], unit: null, dec: false, sig: null, places: null } : { err: "unparsed" }; }
  s = s.replace(/^[£$€]\s*/, "");
  // 3.20*10^-2 is one number: it keeps the precision of its first factor
  const sciText = s.replace(/^([+-]?\s*)(\d+\.?\d*|\.\d+)\s*\*\s*10\s*\^\s*(?:\(\s*([+-]?\d+)\s*\)|([+-]?\d+))(?=\s*(?:$|[A-Za-z°%]))/, (m, g, a, x, y) => `${g}${a}e${x ?? y} `).trimEnd();
  const isSci = sciText !== s;
  let first = null;
  const vals = [];
  s = sciText;
  for (const sci of isSci ? [true] : [true, false]) for (const tight of [false, true]) for (const greedy of [false, true]) {
    const r = evaluate(s, { tight, greedy, sci });
    if (!r) continue;
    first ||= r;
    if (!vals.some(v => Math.abs(v - r.v) <= 1e-12 * Math.max(1, Math.abs(v)))) vals.push(r.v);
  }
  if (!first) {
    const letters = s.replace(/[^A-Za-z]/g, "");
    return { err: letters && !splitNames(letters.toLowerCase()) ? "symbol" : "unparsed" };
  }
  let unit = first.unit;
  if (first.rest) {
    const key = unitKey(first.rest);
    if (key) unit = key;
    else if (!/^[A-Za-z][A-Za-z\s.]*$/.test(first.rest) || !/[A-Za-z]{3,}/.test(first.rest)) return { err: "symbol" };
  }
  const nums = first.toks.filter(t => t.t === "num"), named = first.toks.some(t => t.t === "id");
  const single = nums.length === 1 && !named && first.toks.every(t => t.t === "num" || (t.t === "op" && "+-%°".includes(t.v)));
  const p = single ? precision(nums[0].raw) : { sig: null, places: null };
  const out = { v: vals[0], alts: vals.slice(1), unit: unit === "%" ? "%" : unit, dec: !named && nums.some(t => /[.eE]/.test(t.raw)), single, ...p };
  if (unit === "%") { out.pct = true; out.alts = [out.v / 100, ...out.alts]; }
  return out;
}
// cut at commas that are not inside brackets
function cut(s) {
  const out = [];
  let d = 0, cur = "";
  for (const ch of s) {
    if (ch === "(") d++;
    if (ch === ")") d--;
    if (ch === "," && d <= 0) { out.push(cur); cur = ""; } else cur += ch;
  }
  out.push(cur);
  return out.map(x => x.trim()).filter(Boolean);
}
export function parseAnswer(raw, { one = false } = {}) {
  let s = clean(raw);
  if (!s) return { err: "empty", items: [] };
  s = s.replace(/^[A-Za-z]\w*\s*\([^()]*\)\s*=/, "").trim(); // P(X > 2) = 0.3
  if (/[<>≤≥≠]/.test(s)) return { err: "inequality", items: [] };
  if (one && /^[^,=]*?-?\d{1,3}(?:,\d{3})+(?:\.\d+)?\b/.test(s) && !/[()]/.test(s)) s = s.replace(/(\d),(?=\d{3}\b)/g, "$1"); // 1,200 as one number
  const items = [];
  let err = null;
  const put = txt => {
    // x = 5/8 = 0.625: the first part that is a value counts
    const parts = txt.split("=").map(x => x.trim()).filter(Boolean);
    let got = null, why = "unparsed";
    for (const p of parts) {
      if (parts.length > 1 && p === parts[0] && /^[A-Za-z]\w*(?:'|\([^)]*\))*$|^d[a-z]\/d[a-z]$/i.test(p) && !(p.toLowerCase() in CONST)) continue;
      const signs = /±|\+\/-|\+-/.test(p) ? ["+", "-"] : [null];
      const xs = signs.map(g => readItem(g ? p.replace(/±|\+\/-|\+-/, g) : p));
      if (xs.every(x => !x.err)) { got = xs; break; }
      why = xs.find(x => x.err).err;
    }
    if (got) items.push(...got); else err ||= why;
  };
  for (const piece of cut(s)) {
    const head = piece.match(/^([A-Za-z]\w*)\s*=?\s*\(/)?.[1] || "", fn = head.toLowerCase() in FN || head.toLowerCase() in FN2;
    const inner = (fn ? piece : piece.replace(/^[A-Za-z]\w*\s*(?==?\s*\()/, "")).replace(/^=/, "").trim(); // A(2, 3)
    const m = inner.match(/^\((.*)\)$/s);
    if (m && cut(m[1]).length > 1 && cut(inner).length === 1) cut(m[1]).forEach(put); // coordinates (2, -4)
    else put(piece);
  }
  return { err: err && !items.length ? err : err ? "unparsed" : null, items };
}

// ---------- checking ----------
const near = (a, b, rel = 1e-9) => Math.abs(a - b) <= rel * Math.max(1, Math.abs(a), Math.abs(b));
// a terminating decimal such as 0.625 is its own exact value; 1.0986 (a rounded ln 3) is not
function simple(x) { for (let d = 1; d <= 200; d++) if (Math.abs(x * d - Math.round(x * d)) < 1e-9 * d) return true; return false; }
const digits = x => String(Math.abs(x)).replace(/e.*$/i, "").replace(".", "").replace(/^0+|0+$/g, "").length;
// no room is left around the stored number: the writer means the value itself, not a rounding of it
const tight = (x, spec) => isNum(spec.tol) && spec.tol <= 1e-6 * Math.max(Math.abs(x), 1e-3);
// a decimal that is exact as it stands: 0.625, or 0.0864 with no tolerance around it
const itself = (x, spec) => simple(x) || (tight(x, spec) && digits(x) <= 10);
const enough = (item, { sf, dp }) => !item.single || ((!sf || item.sig === null || item.sig >= sf) && (dp === undefined || dp === null || item.places === null || item.places >= dp));
function roundedOk(v, want, { sf, dp }, item) {
  const rnd = x => (dp !== undefined && dp !== null ? roundDp(x, dp) : roundSig(x, sf));
  if (!enough(item, { sf, dp })) return false;
  if (near(rnd(v), rnd(want), 1e-10)) return true;
  // a value given to more figures than asked must be right in all of them
  if (item.single && item.places !== null && Math.abs(v - want) <= 0.5000001 * 10 ** -item.places) return true;
  return false;
}
function coarse(v, want, item) {
  if (!item.single) return false;
  for (let n = 1; n <= 6; n++) if (near(v, roundSig(want, n), 1e-10)) return true;
  return false;
}
function judgeOne(v, item, want, spec) {
  const size = Math.max(1, Math.abs(want));
  const tol = isNum(spec.tol) ? spec.tol : 0, rel = isNum(spec.rel) ? spec.rel * Math.abs(want) : 0;
  const rounds = !!spec.sf || (spec.dp !== undefined && spec.dp !== null);
  if (near(v, want)) return spec.exact && item.dec && !itself(want, spec) ? "form" : "right";
  if (!item.dec && Math.abs(v - want) <= Math.max(Math.min(tol || rel, 1e-3 * size), 5e-7 * size) && !Number.isInteger(v)) return "right"; // ln 3 against a stored 1.0986
  if (spec.exact) return item.dec && (item.sig === null || item.sig >= 2) && (coarse(v, want, item) || Math.abs(v - want) <= Math.max(tol, 0.005 * Math.abs(want))) ? "form" : "wrong";
  if (rounds) {
    if (roundedOk(v, want, spec, item)) return "right";
    // a tolerance of about half a unit in the last required figure only says "rounded": a value inside it that rounds
    // differently is not accepted; a wider tolerance is an accepted range stated by the scheme
    const unit = spec.dp !== undefined && spec.dp !== null ? 10 ** -spec.dp : want ? 10 ** (Math.floor(Math.log10(Math.abs(roundSig(want, spec.sf)))) - spec.sf + 1) : 0;
    if (tol && Math.abs(v - want) <= tol + 1e-12) return !enough(item, spec) ? "accuracy" : tol > 0.6 * unit ? "right" : "accuracy";
    if (rel && Math.abs(v - want) <= rel + 1e-12) return "accuracy";
  } else {
    if (Math.abs(v - want) <= Math.max(tol, rel) + 1e-12) return "right";
    // no rounding and no tolerance stated: the Cambridge default, 3 significant figures
    if (!isNum(spec.tol) && !isNum(spec.rel) && !Number.isInteger(want) && roundedOk(v, want, { sf: 3 }, item)) return "right";
  }
  if (Number.isInteger(want) && !item.dec && !rounds) return "wrong";
  if (want !== 0 && item.dec !== undefined && (coarse(v, want, item) || Math.abs(v - want) <= 0.01 * Math.abs(want))) return Number.isInteger(v) && Number.isInteger(want) ? "wrong" : "accuracy";
  return "wrong";
}
const RANK = { right: 5, form: 4, unit: 3, accuracy: 2, wrong: 0 };
function judge(item, want, spec) {
  let best = "wrong", loose = false;
  // also: other values the marker accepts; behind: the exact value of which the stored one is a rounding
  const wants = [[want, spec], ...asList(spec.also).map(w => [w, spec]), ...asList(spec.behind).map(w => [w, { ...spec, tol: 0, rel: undefined }])];
  [item.v, ...item.alts].forEach((v, k) => wants.forEach(([w, sp]) => {
    const r = judgeOne(v, item, w, sp);
    if (RANK[r] > RANK[best]) { best = r; loose = k > 0 && !item.pct; }
  }));
  const want1 = unitKey(spec.unit);
  if (item.unit && want1 && item.unit !== want1) {
    if (best === "right" || best === "accuracy") best = "unit";
    else if (best === "wrong" && item.unit === "°" && want1 === "rad" && near(item.v * R2, want, 5e-3)) best = "unit";
    else if (best === "wrong" && item.unit === "rad" && want1 === "°" && near(item.v / R2, want, 5e-3)) best = "unit";
  }
  return { status: best, loose };
}
export function checkAnswer(raw, spec) {
  const wants = numsOf(spec.value);
  if (!wants.length) return { status: "unparsed", why: "nokey" };
  const p = parseAnswer(raw, { one: wants.length === 1 });
  if (p.err === "empty") return { status: "empty" };
  if (p.err || !p.items.length) return { status: "unparsed", why: p.err || "unparsed" };
  const items = p.items;
  if (wants.length === 1 && items.length === 1) { const r = judge(items[0], wants[0], spec); return { ...r, value: items[0].v, values: [items[0].v], items }; }
  // several values: any order, each used once
  spec = { ...spec, also: [], behind: [] };
  const left = [...wants], got = [];
  for (const it of items) {
    let best = { status: "wrong" }, at = -1;
    left.forEach((w, k) => { const r = judge(it, w, spec); if (RANK[r.status] > RANK[best.status]) { best = r; at = k; } });
    if (at >= 0) left.splice(at, 1);
    got.push(best);
  }
  const values = items.map(i => i.v), worst = got.reduce((a, b) => (RANK[b.status] < RANK[a.status] ? b : a), { status: "right" });
  const base = { value: values[0], values, items };
  if (items.length < wants.length) return { ...base, status: worst.status === "wrong" ? "wrong" : "part", missing: wants.length - items.length };
  if (items.length > wants.length) return { ...base, status: left.length ? "wrong" : "extra", extra: items.length - wants.length };
  return { ...base, status: worst.status, loose: got.some(g => g.loose) };
}

// ---------- what a question accepts ----------
const opt = v => (v === undefined || v === null ? undefined : v);
const rounds = a => !!a.sf || (opt(a.dp) !== undefined);
const isExact = form => /exact|fraction/i.test(String(form || ""));
const isFrac = form => /fraction/i.test(String(form || "")) && !/exact/i.test(String(form || ""));
// "exact value" alone, not one form among others ("probability; exact value" speaks of several parts)
const onlyExact = form => isExact(form) && !/\d\s*s\.?\s?f|\d\s*d\.?\s?p|significant|decimal|degree|probabilit|integer|whole number|estimat|diagram|graph|percent/i.test(String(form));
export const specOfQuestion = q => {
  const form = q.read?.form, spec = { value: q.answer, tol: opt(q.tolerance ?? q.tol), rel: opt(q.rel_tol), sf: opt(q.sf), dp: opt(q.dp), unit: q.unit || null };
  const v = numsOf(q.answer);
  return { ...spec, exact: isExact(form) && !rounds(q) && (onlyExact(form) || (v.length > 0 && v.every(x => tight(x, spec)))), frac: isFrac(form), also: numsOf(q.accept), behind: behind(q.exact, v, spec.tol) };
};
export const specOfPart = (a, read) => {
  const form = read?.form, tol = opt(a.tol ?? a.tolerance);
  return { value: a.value, tol, rel: opt(a.rel_tol), sf: opt(a.sf), dp: opt(a.dp), unit: a.unit || null, frac: isFrac(form), also: numsOf(a.accept), behind: behind(a.exact, numsOf(a.value), tol),
    exact: isExact(form) && (onlyExact(form) ? !!a.exact || !rounds(a) : !!a.exact && !rounds(a)) };
};
// "\frac{28}{33}" next to a stored 0.848: the value itself, when it can be read and agrees
function behind(tex, values, tol) {
  if (typeof tex !== "string" || values.length !== 1) return [];
  const p = parseAnswer(tex, { one: true }), x = p.items[0]?.v;
  return !p.err && p.items.length === 1 && isNum(x) && Math.abs(x - values[0]) <= Math.max(1.01 * (tol || 0), 0.006 * Math.abs(values[0])) ? [x] : [];
}
export const canCheck = a => numsOf(a?.value).length > 0;
export const needText = s => (s.dp !== undefined && s.dp !== null ? `${s.dp} d.p.` : s.sf ? `${s.sf} s.f.` : "3 s.f.");

// ---------- the exact way to write a stored number: 5/8, 2√3/3, π/6, ½ ln 5, e² ----------
const gcd = (a, b) => (b ? gcd(b, a % b) : a);
function ratio(x, plain = false) {
  for (const [most, eps] of plain ? [[200, 1e-10], [5000, 2e-13]] : [[400, 1e-12]])
    for (let q = 1; q <= most; q++) { const p = Math.round(x * q); if (p > 0 && Math.abs(x * q - p) <= eps * p) return [p, q]; }
  return null;
}
const over = (p, q, u = "") => { const top = u && p === 1 ? u : `${p}${u}`; return q === 1 ? top : `\\frac{${top}}{${q}}`; };
const times = (p, q, u) => (p === 1 && q === 1 ? u : `${over(p, q)}${u}`);
export function exactTex(x, { frac = false } = {}) {
  if (!isNum(x)) return null;
  if (Number.isInteger(x)) return String(x);
  const s = x < 0 ? "-" : "", a = Math.abs(x), short = digits(a) <= 10, r = ratio(a, true);
  if (r && (frac || !short || r[1] <= 200)) return s + over(r[0], r[1]);
  if (short) return null; // a decimal as the writer typed it
  const sq = ratio(a * a, true), n = sq ? sq[0] * sq[1] : 0;
  if (sq && n <= 1e8) {
    let d = Math.min(10000, Math.floor(Math.sqrt(n)));
    while (d > 1 && n % (d * d)) d--;
    const g = gcd(d, sq[1]), rad = n / (d * d);
    if (rad <= 2000 && sq[1] / g <= 400) return s + over(d / g, sq[1] / g, `\\sqrt{${rad}}`);
  }
  const pi = ratio(a / Math.PI);
  if (pi && pi[1] <= 360) return s + over(pi[0], pi[1], "\\pi");
  const ln = a < 12 ? ratio(Math.exp(a)) : null;
  if (ln && ln[0] <= 2000) return s + (ln[1] === 1 ? `\\ln ${ln[0]}` : `\\ln\\frac{${ln[0]}}{${ln[1]}}`);
  for (const k of [2, 3, 5, 6, 7, 10]) { const c = ratio(a / Math.log(k)); if (c && c[0] <= 50 && c[1] <= 20) return s + times(c[0], c[1], `\\ln ${k}`); }
  for (const [k, t] of [[1, ""], [2, "^{2}"], [3, "^{3}"], [4, "^{4}"], [-1, "^{-1}"], [-2, "^{-2}"], [-3, "^{-3}"], [-4, "^{-4}"], [0.5, "^{1/2}"], [-0.5, "^{-1/2}"], [1.5, "^{3/2}"]]) { const c = ratio(a / Math.exp(k)); if (c && c[0] <= 500 && c[1] <= 100) return s + times(c[0], c[1], `\\mathrm{e}${t}`); }
  return null;
}
export function showAnswer(spec, { tex } = {}) {
  const u = spec.unit ? ` ${spec.unit}` : "", list = numsOf(spec.value), whole = v => !rounds(spec) && tight(v, spec) && digits(v) <= 10 && Math.abs(v) >= 1e-6;
  const vs = list.map(v => (whole(v) ? String(v) : fmtRounded(v, spec))).join(", ");
  if (tex) return `$${tex}$${vs && rounds(spec) ? ` (${vs})` : ""}${u}`;
  const neat = spec.exact ? list.map(v => exactTex(v, spec)) : [];
  if (!neat.length || !neat.every(Boolean)) return vs + u;
  return `$${neat.join(",\\ ")}$${list.length === 1 && whole(list[0]) && neat[0].startsWith("\\frac") && !spec.frac ? ` (${vs})` : ""}${u}`;
}
// one calm Chinese line for everything that is not simply right or wrong
export function statusLine(res, spec) {
  switch (res.status) {
    case "accuracy": {
      const want = numsOf(spec.value);
      if (!rounds(spec) && want.length && want.every(v => tight(v, spec))) return "数值很接近，但这里要准确的值，题目没有让你取近似：把它完整写出来。";
      const few = res.items?.some(it => it.single && !enough(it, { sf: spec.sf || (spec.dp === undefined ? 3 : undefined), dp: spec.dp }));
      return few ? `数值是对的，但精度不够：题目要 ${needText(spec)}，再多写几位。` : `数值很接近，但不是正确的 ${needText(spec)} 结果：看看四舍五入，或者中间步骤是不是提前取了近似。`;
    }
    case "form": return spec.frac ? "数值对，但取了近似：题目要 fraction，写成最简分数。" : "数值对，形式不对：题目要 exact value，写成分数、根号、π、e 或 ln，不写近似的小数。";
    case "unit": return `数值对，单位不对：题目要的是 ${spec.unit}。`;
    case "part": return `写出来的值是对的，但不全：还少 ${res.missing} 个。`;
    case "extra": return `题目只要 ${numsOf(spec.value).length} 个值，你写了 ${res.values.length} 个。回去看一眼限制条件。`;
    case "unparsed":
      return res.why === "inequality" ? "这里只填数，不写不等号。" : res.why === "symbol" ? "答案里还有没算出来的字母，这里要一个具体的数。"
        : "没看懂这个写法。可以写 5/8、2sqrt3、pi/6、e^2、ln 3、3x10^-2、0.625；几个值用逗号隔开。";
    case "right": return res.loose ? "算对了。写在试卷上时加上括号，免得被看成别的式子。" : "";
    default: return "";
  }
}
// a status that says by itself what went wrong -> the kind of mistake
export const STATUS_KIND = { accuracy: "accuracy", form: "form", unit: "units-mode", part: "part-missing", extra: "missed-condition" };

// ---------- traps ----------
export function matchTrap(q, r, traps = q.traps) {
  const list = Array.isArray(traps) ? traps : [];
  if (!list.length || r === null || r === undefined || r === "") return null;
  if (typeof r === "number" || Array.isArray(r)) {
    const want = new Set(asList(q.answer)), picks = asList(r);
    return list.find(t => t.choice !== undefined && picks.includes(t.choice) && !want.has(t.choice)) || null;
  }
  const spec = q.value !== undefined ? q : specOfQuestion(q);
  const p = parseAnswer(r, { one: numsOf(spec.value).length <= 1 });
  if (p.err || !p.items.length) return null;
  const loose = { ...spec, exact: false, sf: spec.sf || (spec.dp === undefined ? 3 : undefined) };
  for (const t of list) {
    const vs = numsOf(t.value);
    if (!vs.length || vs.length !== p.items.length) continue;
    const left = [...vs];
    if (p.items.every(it => { const k = left.findIndex(v => [it.v, ...it.alts].some(x => judgeOne(x, it, v, loose) === "right" && sameSize(x, v))); if (k < 0) return false; left.splice(k, 1); return true; })) return t;
  }
  return null;
}
const sameSize = (a, b) => (a === 0) === (b === 0) && Math.sign(a) === Math.sign(b);
