/* Small pure helpers shared by every module. No DOM here, so Node can import it for tests. */

export const DAY = 86400000;
export const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
export const isObj = x => x !== null && typeof x === "object" && !Array.isArray(x);
export const asList = x => (Array.isArray(x) ? x : x === null || x === undefined ? [] : [x]);
export const isNum = x => typeof x === "number" && Number.isFinite(x);
export const uniq = xs => [...new Set(xs)];
export const sum = xs => xs.reduce((a, b) => a + b, 0);
export const pct = x => `${Math.round(100 * x)}%`;
export const newId = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

// ---------- seeded randomness (same seed, same test) ----------
export function hashStr(s) {
  let x = 1779033703 ^ s.length;
  for (const ch of s) { x = Math.imul(x ^ ch.charCodeAt(0), 3432918353); x = (x << 13) | (x >>> 19); }
  return x >>> 0;
}
export function rng(seed) { // mulberry32
  let s = hashStr(String(seed));
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function shuffled(arr, rnd) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

// ---------- rounding and showing numbers ----------
export function roundSig(x, n) {
  if (!x || !Number.isFinite(x)) return x;
  const e = Math.floor(Math.log10(Math.abs(x)));
  return roundDp(x, n - 1 - e);
}
export function roundDp(x, d) {
  if (!Number.isFinite(x)) return x;
  const p = 10 ** Math.abs(d), s = Math.sign(x), a = Math.abs(x);
  const y = d >= 0 ? a * p : a / p;
  const r = Math.floor(y + 0.5 + 1e-9 * Math.max(1, y) * 1e-2);
  return +(s * (d >= 0 ? r / p : r * p)).toPrecision(15);
}
// 4 significant figures, whole numbers in full (the same rule as build/expr.py show())
export function fmtVal(x) {
  if (typeof x !== "number") return String(x);
  if (!Number.isFinite(x)) return "?";
  if (Number.isInteger(x) && Math.abs(x) < 1e15) return String(x);
  let v = +x.toPrecision(4);
  if (Object.is(v, -0)) v = 0;
  let s = String(v);
  if (/e/i.test(s)) s = v.toFixed(10).replace(/0+$/, "").replace(/\.$/, "");
  return s;
}
// an answer with the rounding the question asked for: trailing zeros are kept (2.50 to 3 s.f.)
export function fmtRounded(x, { sf, dp } = {}) {
  if (!isNum(x)) return String(x);
  if (dp !== undefined && dp !== null) return roundDp(x, dp).toFixed(dp);
  if (sf) {
    const r = roundSig(x, sf);
    if (r === 0) return "0";
    const d = sf - 1 - Math.floor(Math.log10(Math.abs(r)) + 1e-12);
    return d > 0 ? r.toFixed(Math.min(d, 12)) : String(r);
  }
  return fmtVal(x);
}

// ---------- dates, in Chinese ----------
export function agoZh(ts, now = Date.now()) {
  if (!ts) return "";
  const day = d => Math.floor((d - new Date(d).getTimezoneOffset() * 60000) / DAY);
  const n = day(now) - day(ts);
  if (n <= 0) return now - ts < 60000 ? "刚刚" : "今天";
  if (n === 1) return "昨天";
  if (n < 14) return `${n} 天前`;
  if (n < 60) return `${Math.round(n / 7)} 周前`;
  return `${Math.round(n / 30)} 个月前`;
}
export const dateZh = ts => { const d = new Date(ts); return `${d.getMonth() + 1} 月 ${d.getDate()} 日`; };
export const ymd = ts => { const d = new Date(ts); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
export const minsZh = m => (m >= 60 ? `${Math.floor(m / 60)} 小时${m % 60 ? ` ${m % 60} 分钟` : ""}` : `${m} 分钟`);
export const clock = s => { const t = Math.max(0, Math.round(s)); const h = Math.floor(t / 3600), m = Math.floor(t / 60) % 60; return (h ? `${h}:${String(m).padStart(2, "0")}` : `${m}`) + `:${String(t % 60).padStart(2, "0")}`; };

// links in content may only be web links or paths inside the site
export function safeUrl(u) {
  const s = String(u ?? "").trim();
  if (!s) return null;
  if (/^https?:\/\//i.test(s)) return s;
  if (/^[a-z][a-z0-9+.-]*:/i.test(s) || s.startsWith("//") || /[\u0000- ]/.test(s)) return null;
  return s;
}

// plain text of a Markdown + LaTeX string, for labels and for the clipboard
export const plain = s => String(s ?? "").replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, "$2 $1").replace(/\*\*|__/g, "").trim();
