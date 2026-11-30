/* Data plots of lessons: `curve` (functions and data on one pair of axes) and `stem` (bars at whole numbers). */
import { h, S, mdi } from "./core.js";
import { isNum, asList } from "./util.js";

const COLORS = ["var(--accent)", "var(--bad)", "var(--good)", "var(--violet)", "var(--warn)"];
const DASH = ["", "7 4", "2 4", "10 3 2 3", "4 2"];
const MONO = { "font-family": "var(--f-mono)", "font-size": 12, fill: "var(--muted)" };
export function niceStep(range, target = 6) {
  const raw = range / target, p = 10 ** Math.floor(Math.log10(raw)), m = raw / p;
  return (m < 1.5 ? 1 : m < 3 ? 2 : m < 7 ? 5 : 10) * p;
}
const num = v => (Math.abs(v) < 1e-9 ? "0" : String(+v.toFixed(3)).replace("-", "−"));
const bare = s => String(s ?? "").replace(/\$/g, "").replace(/\\(?:mathrm|text)\{([^}]*)\}/g, "$1").replace(/\\([a-zA-Z]+)/g, "$1");
const legend = list => (list.length > 1 || (list.length === 1 && list[0].label) ? h("div", { class: "plot-legend" }, list.map(k => h("span", { style: { color: k.color } }, h("i", { style: { borderTopStyle: k.dash ? "dashed" : "solid" } }), h("span", { style: { color: "var(--ink)" }, html: mdi(k.label) })))) : null);

export function curvePlot(b) {
  const series = asList(b.series).filter(s => s && Array.isArray(s.t) && Array.isArray(s.v));
  const pts = series.flatMap(s => s.t.map((t, i) => [t, s.v[i]])).filter(([t, v]) => isNum(t) && isNum(v));
  if (!pts.length) return h("div", { class: "todo" }, "图还在准备。");
  const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
  const x0 = Math.min(0, ...xs), x1 = Math.max(0, ...xs), y0 = Math.min(0, ...ys), y1 = Math.max(0, ...ys);
  const sx = niceStep(x1 - x0 || 1), sy = niceStep(y1 - y0 || 1, 5);
  const xlo = Math.floor(x0 / sx + 1e-9) * sx, xhi = Math.ceil(x1 / sx - 1e-9) * sx, ylo = Math.floor(y0 / sy + 1e-9) * sy, yhi = Math.ceil(y1 / sy - 1e-9) * sy;
  const W = 640, H = 400, L = 50, R = 34, T = 28, B = 34;
  const X = v => L + (v - xlo) / (xhi - xlo || 1) * (W - L - R), Y = v => T + (yhi - v) / (yhi - ylo || 1) * (H - T - B);
  const svg = S("svg", { viewBox: `0 0 ${W} ${H}`, width: W, role: "img", "aria-label": `${bare(b.ylabel)} / ${bare(b.xlabel)}: ${series.map(s => bare(s.label)).join(", ")}` });
  for (let v = xlo; v <= xhi + sx / 1e6; v += sx) svg.append(S("line", { x1: X(v), x2: X(v), y1: T, y2: H - B, stroke: "var(--line)", "stroke-width": 1 }));
  for (let v = ylo; v <= yhi + sy / 1e6; v += sy) svg.append(S("line", { x1: L, x2: W - R, y1: Y(v), y2: Y(v), stroke: "var(--line)", "stroke-width": 1 }));
  const ax = X(0), ay = Y(0);
  svg.append(S("line", { x1: L, x2: W - R + 12, y1: ay, y2: ay, stroke: "var(--muted)", "stroke-width": 1.5 }), S("line", { x1: ax, x2: ax, y1: H - B, y2: T - 12, stroke: "var(--muted)", "stroke-width": 1.5 }));
  svg.append(S("path", { d: `M${W - R + 18},${ay} l-9,-4 v8 z M${ax},${T - 18} l-4,9 h8 z`, fill: "var(--muted)" }));
  for (let v = xlo; v <= xhi + sx / 1e6; v += sx) if (Math.abs(v) > sx / 1e6) svg.append(S("text", { ...MONO, x: X(v), y: Math.min(ay + 17, H - B + 17), "text-anchor": "middle" }, num(v)));
  for (let v = ylo; v <= yhi + sy / 1e6; v += sy) if (Math.abs(v) > sy / 1e6) svg.append(S("text", { ...MONO, x: ax - 7, y: Y(v) + 4, "text-anchor": "end" }, num(v)));
  svg.append(S("text", { ...MONO, x: ax - 7, y: ay + 15, "text-anchor": "end" }, "0"));
  svg.append(S("text", { x: W - 4, y: ay - 8, fill: "var(--ink)", "font-size": 14, "font-style": "italic", "text-anchor": "end" }, bare(b.xlabel)));
  svg.append(S("text", { x: ax + 10, y: T - 10, fill: "var(--ink)", "font-size": 14, "font-style": "italic" }, bare(b.ylabel)));
  const keys = [];
  series.forEach((s, k) => {
    const color = COLORS[k % COLORS.length], dash = DASH[k % DASH.length];
    // a jump to a value that cannot be drawn breaks the line
    let d = "", on = false;
    const dots = [];
    s.t.forEach((t, i) => { const v = s.v[i]; if (!isNum(t) || !isNum(v)) { on = false; return; } d += `${on ? "L" : "M"}${X(t).toFixed(1)},${Y(v).toFixed(1)}`; on = true; dots.push([t, v]); });
    svg.append(S("path", { d, fill: "none", stroke: color, "stroke-width": 2.6, "stroke-dasharray": dash || null, "stroke-linejoin": "round", "stroke-linecap": "round" }));
    if (dots.length <= 12) dots.forEach(([t, v]) => svg.append(S("circle", { cx: X(t), cy: Y(v), r: 4, fill: color })));
    keys.push({ label: s.label, color, dash });
  });
  return h("div", { class: "stack tight" }, svg, legend(keys));
}

export function stemPlot(b) {
  const series = asList(b.series).filter(s => s && Array.isArray(s.n) && Array.isArray(s.v));
  const ns = series.flatMap(s => s.n).filter(isNum), vs = series.flatMap(s => s.v).filter(isNum);
  if (!ns.length || !vs.length) return h("div", { class: "todo" }, "图还在准备。");
  const n0 = Math.min(...ns), n1 = Math.max(...ns), y0 = Math.min(0, ...vs), y1 = Math.max(0, ...vs), sy = niceStep(y1 - y0 || 1, 5);
  const ylo = Math.floor(y0 / sy + 1e-9) * sy, yhi = Math.ceil(y1 / sy - 1e-9) * sy;
  const W = 640, H = 320, L = 58, R = 20, T = 28, B = 46, k = series.length;
  const step = (W - L - R) / (n1 - n0 + 1), X = n => L + (n - n0 + 0.5) * step, Y = v => T + (yhi - v) / (yhi - ylo || 1) * (H - T - B);
  const svg = S("svg", { viewBox: `0 0 ${W} ${H}`, width: W, role: "img", "aria-label": `${bare(b.ylabel)} / ${bare(b.xlabel)}: ${series.map(s => bare(s.label)).join(", ")}` });
  for (let v = ylo; v <= yhi + sy / 1e6; v += sy) { svg.append(S("line", { x1: L, x2: W - R, y1: Y(v), y2: Y(v), stroke: "var(--line)", "stroke-width": 1 })); svg.append(S("text", { ...MONO, x: L - 8, y: Y(v) + 4, "text-anchor": "end" }, num(v))); }
  const bw = Math.min(26, Math.max(3, step * 0.62 / k)), keys = [];
  series.forEach((s, i) => {
    const color = COLORS[i % COLORS.length];
    s.n.forEach((n, j) => {
      const v = s.v[j];
      if (!isNum(n) || !isNum(v)) return;
      const x = X(n) + (i - (k - 1) / 2) * bw, y = Math.min(Y(v), Y(0));
      svg.append(S("rect", { x: x - bw / 2 + 0.5, y, width: Math.max(1, bw - 1), height: Math.max(Math.abs(Y(v) - Y(0)), 0.6), rx: 2, fill: color, opacity: 0.88 }));
      if (ns.length <= 14 && Math.abs(v) > 1e-12) svg.append(S("text", { ...MONO, "font-size": 11, x, y: v >= 0 ? y - 5 : Y(v) + 14, "text-anchor": "middle" }, num(v)));
    });
    keys.push({ label: s.label, color, dash: "" });
  });
  svg.append(S("line", { x1: L, x2: W - R, y1: Y(0), y2: Y(0), stroke: "var(--muted)", "stroke-width": 1.5 }));
  const every = Math.max(1, Math.ceil((n1 - n0 + 1) / 22));
  for (let n = Math.ceil(n0); n <= n1; n++) if ((n - Math.ceil(n0)) % every === 0) svg.append(S("text", { ...MONO, x: X(n), y: H - B + 18, "text-anchor": "middle" }, num(n)));
  svg.append(S("text", { x: W - R, y: H - 8, fill: "var(--ink)", "font-size": 14, "text-anchor": "end" }, bare(b.xlabel)), S("text", { x: 6, y: 16, fill: "var(--ink)", "font-size": 14 }, bare(b.ylabel)));
  return h("div", { class: "stack tight" }, svg, legend(keys));
}
