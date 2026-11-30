/* Formulas and glossary of one subject, searchable in both languages. */
import { asList } from "./util.js";
import { h, put, pill, line, typeset, being, empty } from "./core.js";
import { Data, loadCourse } from "./data.js";
import { Store } from "./store.js";
import { href } from "./router.js";
import { formulaRow } from "./course.js";

let query = "";
export async function viewRef(cid) {
  if (!Data.byId[cid]) cid = Data.byId[Store.pref("refCourse")] ? Store.pref("refCourse") : Data.courses[0]?.id;
  if (!cid) return { title: "公式与术语", el: h("div", { class: "wrap" }, being("公式与术语")) };
  if (Store.pref("refCourse") !== cid) Store.setPref("refCourse", cid);
  const c = await loadCourse(cid), box = h("div", { class: "stack big" });
  let mf = "";
  const hit = (...xs) => { const q = query.trim().toLowerCase(); return !q || xs.flat().some(x => String(x ?? "").toLowerCase().includes(q)); };
  const draw = () => {
    const fs = c.formulas.filter(f => hit(f.name, f.zh, f.tex, f.when) && (!mf || (mf === "mf") === !!f.mf19));
    const gl = c.glossary.filter(g => hit(g.term, g.zh, g.def, g.zhdef, asList(g.aliases))).sort((a, b) => a.term.localeCompare(b.term));
    put(box,
      h("section", { class: "stack" }, h("div", { class: "section-head" }, h("h2", null, "公式", h("span", { class: "en" }, "Formulas")), h("span", { class: "seg inline", role: "group", "aria-label": "只看" }, [["", "全部"], ["mf", "MF19 有"], ["learn", "要背"]].map(([v, t]) => h("button", { type: "button", "aria-pressed": String(mf === v), onclick: () => { mf = v; draw(); } }, t)))),
        fs.length ? c.chapters.filter(ch => fs.some(f => f.chapter === ch.id)).map(ch => h("div", { class: "stack tight" }, h("a", { class: "label", href: href("c", cid, ch.id), style: { textDecoration: "none" } }, `第 ${ch.n} 章 ${ch.zh || ch.title}`), h("div", { class: "panel" }, fs.filter(f => f.chapter === ch.id).map(formulaRow)))) : c.formulas.length ? empty("没有找到公式。") : being("公式表")),
      h("section", { class: "stack" }, h("div", { class: "section-head" }, h("h2", null, "术语", h("span", { class: "en" }, "Glossary")), h("span", { class: "muted small tnum" }, `${gl.length} 个`)),
        gl.length ? h("div", { class: "panel scroll-x" }, h("table", { class: "tbl" }, h("thead", null, h("tr", null, ["English", "中文", "意思 Meaning"].map(x => h("th", null, x)))), h("tbody", null, gl.map(g => h("tr", null, h("td", { lang: "en", class: "strong" }, line(g.term)), h("td", null, line(g.zh || "")), h("td", null, g.def ? h("div", { lang: "en" }, line(g.def)) : null, g.zhdef ? h("div", { class: "muted" }, line(g.zhdef)) : null)))))) : c.glossary.length ? empty("没有找到术语。") : being("术语表")));
    typeset(box);
  };
  let timer;
  const search = h("input", { type: "search", class: "search", placeholder: "搜公式和术语（English 或中文）", "aria-label": "搜公式和术语", value: query, oninput: e => { query = e.target.value; clearTimeout(timer); timer = setTimeout(draw, 160); } });
  draw();
  return { title: "公式与术语", el: h("div", { class: "wrap cc", style: { "--h": String(c.meta.hue) } },
    h("div", { class: "section-head" }, h("h1", null, "公式与术语", h("span", { class: "en" }, "Formulas & glossary")), pill(c.meta.zh)),
    h("nav", { class: "tabs", "aria-label": "科目" }, Data.courses.map(m => h("a", { href: href("ref", m.id), "aria-current": m.id === cid ? "page" : null }, m.zh))), search, box) };
}
