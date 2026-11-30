/* Mark schemes: every code with an example of earning and losing it, the rules of thumb, and "be the examiner". */
import { uniq } from "./util.js";
import { h, put, btn, pill, icon, line, prose, typeset, being, empty } from "./core.js";
import { Data, loadMarking, loadCourses, componentName } from "./data.js";
import { Store } from "./store.js";
import { href, Router } from "./router.js";
import { codeBody, codeChip, codeList, schemeRows, useCodes } from "./marking.js";

const nameOf = k => { const c = Data.courses.find(x => x.components.some(y => y.id === k)); return c ? componentName(c.id, k) : Data.byId[k]?.zh || k; };
// the first sentence, never cut inside a formula
function firstLine(s) {
  const t = String(s || "").replace(/\$\$/g, "$").split(/\n/)[0];
  if (t.length <= 110) return t;
  const cut = t.slice(0, 110), odd = (cut.match(/\$/g) || []).length % 2;
  return (odd ? cut.slice(0, cut.lastIndexOf("$")) : cut.replace(/\s+\S*$/, "")) + " …";
}

export async function viewMarks(part, id) {
  const [m] = await Promise.all([loadMarking(), loadCourses()]);
  useCodes(m.codes);
  if (part === "examiner" && id) {
    const e = m.examiner.find(x => x.id === id);
    return { title: "当一次考官", el: e ? exercise(e, m) : h("div", { class: "wrap narrow" }, empty("没有这一题。"), h("div", null, h("a", { class: "btn", href: "#/marks" }, "回到评分标准"))) };
  }
  const best = Store.pref("examiner", {}), comps = uniq(m.examiner.map(e => e.component || e.course)), pick = Router.query.get("c") || "";
  const list = m.examiner.filter(e => !pick || (e.component || e.course) === pick);
  const state = e => { const b = best[e.id]; return h("span", { class: "state" + (!b ? "" : b[0] === b[1] ? " done" : " started") }, b ? String(b[0]) : icon("marks", 14)); };
  return { title: "评分标准", el: h("div", { class: "wrap" },
    h("div", { class: "section-head" }, h("h1", null, "评分标准", h("span", { class: "en" }, "Mark schemes")), h("span", { class: "muted small" }, "看懂每个字母，就知道一分是怎么给、怎么丢的")),
    h("section", { class: "stack" }, h("h2", null, "代码", h("span", { class: "en" }, "Codes")), h("div", { class: "codes-grid" }, codeList().map(c => h("div", { class: "card" }, codeBody(c))))),
    h("section", { class: "stack" }, h("h2", null, "通用规则", h("span", { class: "en" }, "Rules of thumb")), m.rules.length ? h("div", { class: "panel" }, m.rules.map(r => h("div", { class: "mis" }, r.title ? line(r.title, "b") : null, r.zh || r.text ? line(r.zh || r.text, "div") : null, r.example ? h("div", { class: "muted" }, "例：", line(r.example)) : null))) : being("这些规则")),
    h("section", { class: "stack" }, h("div", { class: "section-head" }, h("h2", null, "当一次考官", h("span", { class: "en" }, "Be the examiner")), h("span", { class: "muted small" }, "给一份虚构的答卷逐分判分，再看正确的判法")),
      comps.length > 1 ? h("nav", { class: "tabs", "aria-label": "试卷" }, h("a", { href: "#/marks", "aria-current": pick ? null : "page" }, "全部"), comps.map(k => h("a", { href: `#/marks?c=${encodeURIComponent(k)}`, "aria-current": pick === k ? "page" : null }, nameOf(k)))) : null,
      list.length ? h("div", { class: "panel slist" }, list.map(e => h("a", { class: "sitem", href: href("marks", "examiner", e.id) }, state(e), h("span", null, h("div", { class: "st", style: { fontWeight: "600" } }, line(firstLine(e.prompt))), h("div", { class: "ss" }, `${nameOf(e.component || e.course)} · ${Data.course[e.course]?.ch[e.chapter]?.zh || e.chapter || ""}`)), h("span", { class: "pills" }, pill(`${e.total || e.scheme.length} 分`))))) : being("这些练习"))) };
}

function exercise(e, m) {
  const rows = schemeRows(e.scheme), given = rows.map(() => null), out = h("div", { class: "stack" }), list = h("div", { class: "mtable" });
  const next = m.examiner[m.examiner.indexOf(e) + 1], total = e.total || rows.reduce((s, r) => s + r.n, 0);
  let shown = false;
  const draw = () => {
    put(list, rows.map((r, k) => {
      const a = e.awards[k], ok = given[k] === !!a.given;
      return h("div", { class: "mrow2" + (shown ? (ok ? " got" : " lost") : "") },
        h("span", { class: "mseg", role: "group", "aria-label": `${r.label} 给不给` }, [[true, "给"], [false, "不给"]].map(([v, t]) => h("button", { type: "button", disabled: shown, "aria-pressed": String(given[k] === v), "data-k": `${k}${v}`, onclick: () => { given[k] = v; draw(); list.querySelector(`[data-k="${k}${v}"]`)?.focus({ preventScroll: true }); } }, t))),
        codeChip(r.code, { stack: true }),
        h("div", { class: "mtext", style: { cursor: "default" } }, h("span", { class: "mfor", lang: "en" }, line(r.for)), r.zh && shown ? h("span", { class: "mzh" }, line(r.zh)) : null),
        shown ? h("div", { class: "mcause", style: { color: "inherit" } }, pill(a.given ? "该给" : "不该给", a.given ? "good" : "warn"), ok ? null : pill(`你判了“${given[k] ? "给" : "不给"}”`), line(a.why || "")) : null);
    }));
    typeset(list);
    const left = given.filter(x => x === null).length, agree = rows.filter((_, k) => given[k] === !!e.awards[k].given).length;
    const sumOf = f => rows.reduce((s, r, k) => s + (f(k) ? r.n : 0), 0);
    put(out, shown
      ? [h("div", { class: "fb " + (agree === rows.length ? "good" : "neutral") }, h("b", null, `${rows.length} 行里你判对了 ${agree} 行。`), h("div", null, `你给了 ${sumOf(k => given[k])} 分，应该是 ${sumOf(k => e.awards[k].given)} / ${total} 分。`), e.verdict ? line(e.verdict, "div") : null),
        h("div", { class: "row" }, btn("再判一次", () => { shown = false; given.fill(null); draw(); }), next ? h("a", { class: "btn primary", href: href("marks", "examiner", next.id) }, "下一份答卷") : null, h("a", { class: "btn", href: "#/marks" }, "全部"))]
      : h("div", { class: "row" }, btn("看正确的判法", () => { shown = true; Store.setPref("examiner", { ...Store.pref("examiner", {}), [e.id]: [agree, rows.length] }); draw(); out.scrollIntoView({ block: "nearest" }); }, left ? "" : "primary", { disabled: left > 0 }), left ? h("span", { class: "muted" }, `还有 ${left} 行没判`) : null));
    typeset(out);
  };
  draw();
  return h("div", { class: "wrap narrow" }, h("nav", { class: "crumb" }, h("a", { href: "#/marks" }, "评分标准"), "›", h("span", null, "当一次考官")), h("h1", null, "当一次考官", h("span", { class: "en" }, "Be the examiner")),
    h("section", { class: "card" }, h("div", { class: "label" }, `题目 · ${total} 分`), prose(e.prompt)),
    h("section", { class: "stack" }, h("div", { class: "label" }, "考生的答卷（虚构）"), h("div", { class: "script", lang: "en" }, e.script.map(s => h("div", { class: "ln" }, line(s.line, "div"))))),
    h("section", { class: "stack" }, h("div", { class: "label" }, "评分标准：每一行给不给？"), list, out));
}
