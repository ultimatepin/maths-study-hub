/* Routes to pages, the navigation rail, theme and text size. */
import { $, h, put, icon, typeset, forgetMath, hidePop, empty } from "./core.js";
import { Data } from "./data.js";
import { Store } from "./store.js";
import { Router, parse, href, left } from "./router.js";
import { courseProgress } from "./readiness.js";
import { levelMeter, levelDots, Care } from "./reading.js";
import { hideNote } from "./notes.js";
import { viewToday } from "./today.js";
import { viewCourses, viewCourse, viewChapter } from "./course.js";
import { viewLesson, viewFoundation } from "./lesson.js";
import { viewTests, viewTest, viewReview } from "./tests.js";
import { viewPapers, viewPaper, viewTopic } from "./papers.js";
import { viewReading } from "./readpage.js";
import { viewMarks } from "./marks.js";
import { viewRef } from "./refpage.js";
import { viewNotes } from "./notes.js";
import { viewData } from "./datapage.js";

// path -> [page, the navigation entry it belongs to]
const ROUTES = {
  today: [viewToday, "today"], courses: [viewCourses, "courses"], c: [(cid, ch) => (ch ? viewChapter(cid, ch) : viewCourse(cid)), "courses"], l: [viewLesson, "courses"], f: [viewFoundation, "courses"],
  tests: [viewTests, "tests"], test: [viewTest, "tests"], review: [viewReview, "tests"], papers: [viewPapers, "papers"], paper: [viewPaper, "papers"], topic: [viewTopic, "tests"],
  reading: [viewReading, "reading"], marks: [viewMarks, "marks"], ref: [viewRef, "ref"], notes: [viewNotes, "notes"], data: [viewData, "data"],
};
const NAV = [["today", "今天", "Today", "today"], ["courses", "课程", "Courses", "book"], ["tests", "练习与测试", "Tests", "test"], ["papers", "真题", "Past papers", "paper"], ["reading", "读题训练", "Reading", "eye"], ["marks", "评分标准", "Mark schemes", "marks"], ["ref", "公式与术语", "Formulas", "formula"], ["notes", "笔记", "Notes", "note"], ["data", "我的数据", "My data", "data"]];

let turn = 0;
export async function render() {
  const mine = ++turn, main = $("#main"), { parts, query } = parse(location.hash), [name = "today", ...args] = parts;
  const [page, section] = ROUTES[name] || ROUTES.today;
  left();
  hidePop(); hideNote(true);
  Router.parts = parts; Router.query = query;
  document.body.classList.remove("menu-open", "split-on", "rail-off");
  $("#menu-btn").setAttribute("aria-expanded", "false");
  let view;
  const wait = setTimeout(() => { if (mine === turn) put(main, h("div", { class: "wrap" }, h("p", { class: "muted" }, "正在打开…"))); }, 400);
  try { view = await page(...args); } catch (e) {
    console.error(e);
    view = { title: "", el: h("div", { class: "wrap narrow" }, empty("这一页没有打开。"), h("div", { class: "row" }, h("a", { class: "btn", href: "#/" }, "回到今天"))) };
  }
  clearTimeout(wait);
  if (mine !== turn) return;
  forgetMath();
  put(main, view.el);
  document.title = view.title ? `${view.title} · Maths Study Hub` : "Maths Study Hub";
  $("#topbar-title").textContent = view.title || "Maths Study Hub";
  drawNav(section);
  typeset(main);
}
export async function route(first = false) {
  await render();
  const top = () => { window.scrollTo(0, 0); };
  top();
  requestAnimationFrame(top);
  if (!first) $("#main").focus({ preventScroll: true });
}

let shownIn = "today";
export function drawNav(section = shownIn) {
  shownIn = section;
  const here = Router.parts, course = here[0] === "c" || here[0] === "tests" || here[0] === "ref" || here[0] === "topic" ? here[1] : here[0] === "l" ? String(here[1] || "").split("-")[0] : null;
  put($("#nav-main"), NAV.map(([id, zh, en, ic]) => h("a", { href: id === "today" ? "#/" : `#/${id}`, "aria-current": id === section ? "page" : null }, icon(ic, 19), h("span", null, zh, " ", h("span", { class: "en", lang: "en" }, en)), id === "notes" && Store.notes().length ? h("span", { class: "meta" }, Store.notes().length) : null)));
  $("#nav-courses-label").hidden = !Data.courses.length;
  put($("#nav-courses"), Data.courses.map(m => { const c = Data.course[m.id], p = c ? courseProgress(c) : null; return h("a", { class: "cc", style: { "--h": String(m.hue) }, href: href("c", m.id), "aria-current": m.id === course ? "page" : null }, h("span", { class: "dot" }), h("span", null, m.zh), p?.ready ? h("span", { class: "meta" }, `${p.done}/${p.ready}`) : null); }));
  put($("#topbar-level"), h("a", { href: "#/reading", class: "lv", "aria-label": `读题 ${Care.level} 级`, style: { textDecoration: "none" } }, levelDots(Care.level)));
  put($("#rail-foot"), h("a", { href: "#/reading", style: { textDecoration: "none" } }, levelMeter({ compact: true })), Store.full ? h("a", { href: "#/data" }, "存储空间满了，请先导出进度") : h("span", null, "进度只保存在这台设备上。"));
}

// ---------- theme and text size ----------
const SIZES = [["小", 15], ["中", 16], ["大", 18], ["特大", 20]];
export function drawPrefs() {
  const theme = Store.pref("theme", "system"), size = Store.pref("size", 16), root = document.documentElement;
  put($("#theme-seg"), [["system", "自动"], ["light", "浅色"], ["dark", "深色"]].map(([v, t]) => h("button", { type: "button", "aria-pressed": String(theme === v), onclick: () => { Store.setPref("theme", v); if (v === "system") root.removeAttribute("data-theme"); else root.setAttribute("data-theme", v); drawPrefs(); } }, t)));
  put($("#size-seg"), SIZES.map(([t, px]) => h("button", { type: "button", "aria-pressed": String(size === px), "aria-label": `字号${t}`, onclick: () => { Store.setPref("size", px); root.style.setProperty("--base", px + "px"); drawPrefs(); } }, t)));
}
export function wireShell() {
  Router.render = render;
  window.addEventListener("hashchange", () => route());
  $("#skip").addEventListener("click", e => { e.preventDefault(); $("#main").focus(); });
  const menu = $("#menu-btn"), set = on => { document.body.classList.toggle("menu-open", on); menu.setAttribute("aria-expanded", String(on)); if (on) $("#nav-main a")?.focus(); };
  menu.addEventListener("click", () => set(!document.body.classList.contains("menu-open")));
  document.addEventListener("click", e => { if (document.body.classList.contains("menu-open") && !e.target.closest("#rail, #menu-btn")) set(false); });
  document.addEventListener("keydown", e => { if (e.key === "Escape" && document.body.classList.contains("menu-open")) { set(false); menu.focus(); } });
  // an entry of the page he is on: scroll to the top instead of nothing
  document.addEventListener("click", e => { const a = e.target.closest?.('a[href^="#/"]'); if (a && a.getAttribute("href") === location.hash && !e.ctrlKey && !e.metaKey) { e.preventDefault(); route(); } });
  let full = Store.full;
  Store.listeners.add(() => { drawNav(); if (Store.full !== full) { full = Store.full; if (Router.parts[0] === "data") render(); } });
}
