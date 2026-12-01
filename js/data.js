/* Content files (APP-spec section 7), loaded relative to the page and brought into one shape. This is the only place
   that reads content: plain x.json in a local build, x.json.enc through the lock in a deployed one. Any file may be
   missing: the loaders then give empty data and the pages say 还在编写. ?content=… changes the folder for tests. */
import { isObj, asList, safeUrl } from "./util.js";
import { kindOf } from "./expr.js";
import { Lock, decrypt } from "./lock.js";

function baseOf() {
  try {
    const b = new URLSearchParams(location.search).get("content");
    if (b && !/^[a-z][a-z0-9+.-]*:|^\/\//i.test(b)) return b.replace(/\/+$/, "") + "/";
  } catch { /* not in a page */ }
  return "content/";
}
export const BASE = baseOf();
async function read(path) {
  const locked = Lock.state === "open", r = await fetch(BASE + path + (locked ? ".enc" : ""));
  if (!r.ok) return null;
  if (!locked) return r.json();
  try { return JSON.parse(await decrypt(Lock.key, path, await r.arrayBuffer())); } catch { /* a damaged copy, e.g. from a cache on the way: ask the server once more */ }
  const again = await fetch(BASE + path + ".enc", { cache: "reload" });
  return again.ok ? JSON.parse(await decrypt(Lock.key, path, await again.arrayBuffer())) : null;
}
const pending = new Map();
export function loadJSON(path) {
  if (!pending.has(path)) pending.set(path, read(path).catch(() => { pending.delete(path); return null; }));
  return pending.get(path);
}
// a file that was not there may be there later (offline, or content published meanwhile)
export const forget = path => pending.delete(path);

// after the first visit everything should work without a network: fetch what is not in the cache yet, one file at a
// time, so that the service worker keeps it (ciphertext only; nothing is decrypted here)
export const allFiles = () => ["index.json", ...Data.courses.flatMap(c => [`${c.id}.json`, `bank-${c.id}.json`]), "papers.json", "marking.json", "gym.json", "foundations.json",
  ...Object.values(Data.course).flatMap(c => c.order.filter(id => c.lessons[id].ready).map(id => `${c.id}/${id}.json`)), ...(Data.papers || []).filter(p => p.ready).map(p => `papers/${p.paper}.json`)];
export async function keepOffline({ onStep, force = false } = {}) {
  if (Lock.state !== "open" || typeof caches === "undefined") return { done: 0, of: 0 };
  await Promise.all([loadCourses(), loadPapers()]);
  const list = allFiles();
  let done = 0;
  for (const f of list) {
    const url = new URL(BASE + f + ".enc", location.href).href;
    try { if (force || !(await caches.match(url))) { await fetch(url); await new Promise(r => setTimeout(r, 60)); } done++; } catch { /* offline: next time */ }
    onStep?.(done, list.length);
  }
  return { done, of: list.length };
}

export const Data = { built: null, courses: [], byId: {}, course: {}, bank: {}, lesson: {}, papers: null, paper: {}, marking: null, gym: null, foundations: null };

export const HUES = { p23: 228, s1: 162, fm: 266 };
export async function loadIndex() {
  const raw = await loadJSON("index.json");
  if (!isObj(raw)) return false;
  Data.built = raw.built || null;
  Data.courses = asList(raw.courses).filter(c => isObj(c) && c.id).map(c => ({
    ...c, zh: c.zh || c.name, hue: c.hue ?? HUES[c.id] ?? 228, components: asList(c.components).filter(isObj),
    chapters: asList(c.chapters).filter(x => isObj(x) && x.id).map(x => ({ ...x, component: asList(x.component) })).sort((a, b) => (a.n || 0) - (b.n || 0)),
  }));
  Data.byId = Object.fromEntries(Data.courses.map(c => [c.id, c]));
  return true;
}
export const component = (cid, id) => Data.byId[cid]?.components.find(c => c.id === id) || null;
export const componentName = (cid, id) => { const c = component(cid, id); return c ? c.zh || c.name || id : id; };

// ---------- a course: chapters, concepts, lessons, glossary, formulas ----------
export function normaliseCourse(meta, raw) {
  const r = isObj(raw) ? raw : {};
  const withId = m => Object.fromEntries(Object.entries(isObj(m) ? m : {}).filter(([, v]) => isObj(v)).map(([id, v]) => [id, { ...v, id }]));
  const chapters = withId(r.chapters), concepts = withId(r.concepts), lessons = withId(r.lessons);
  for (const m of meta.chapters) chapters[m.id] = { ...m, ...chapters[m.id], id: m.id, component: asList(chapters[m.id]?.component ?? m.component), total: m.lessons ?? asList(chapters[m.id]?.lessons).length };
  for (const ch of Object.values(chapters)) { ch.component = asList(ch.component); ch.lessons = (Array.isArray(ch.lessons) ? ch.lessons : []).filter(id => lessons[id]); }
  // lessons that no chapter lists still belong to their chapter
  for (const l of Object.values(lessons)) { const ch = chapters[l.chapter]; if (ch && !ch.lessons.includes(l.id)) ch.lessons.push(l.id); }
  for (const k of Object.values(concepts)) { k.needs = asList(k.needs); k.component = asList(k.component); }
  const list = Object.values(chapters).sort((a, b) => (a.n || 0) - (b.n || 0));
  const order = list.flatMap(ch => ch.lessons), teacherOf = {}, qOf = {};
  for (const id of order) {
    const l = lessons[id];
    l.teaches = asList(l.teaches); l.needs = asList(l.needs); l.ready = !!l.ready; l.course = meta.id;
    for (const k of l.teaches) teacherOf[k] ||= id;
    for (const q of asList(l.questions)) if (isObj(q) && q.concept && q.kind !== "read") (qOf[q.concept] ||= []).push(q.id);
  }
  return {
    id: meta.id, meta, chapters: list, ch: chapters, concepts, lessons, order, teacherOf, qOf, written: isObj(raw),
    glossary: asList(r.glossary).filter(g => isObj(g) && g.term), formulas: asList(r.formulas).filter(f => isObj(f) && (f.tex || f.name)),
    conceptsIn: id => Object.values(concepts).filter(k => k.chapter === id),
  };
}
const tried = new Map(); // a course file that is missing is asked for again after a minute, not on every page
export async function loadCourse(id) {
  const have = Data.course[id], meta = Data.byId[id];
  if (!meta || have?.written || (have && Date.now() - tried.get(id) < 60000)) return have || null;
  const raw = await loadJSON(`${id}.json`);
  if (!raw) { tried.set(id, Date.now()); forget(`${id}.json`); }
  if (Data.course[id]?.written) return Data.course[id];
  return (Data.course[id] = normaliseCourse(meta, raw));
}
export const loadCourses = () => Promise.all(Data.courses.map(c => loadCourse(c.id)));
export const courseOfLesson = lid => Data.courses.find(c => lid.startsWith(c.id + "-"))?.id || null;

// ---------- a lesson ----------
const text = b => b.md ?? b.text ?? b.body ?? b.content ?? "";
export function normaliseQuestion(q, more = {}) {
  const out = { ...q, ...more, type: kindOf(q) };
  if (out.type === "mcq" || out.type === "multi") { out.choices = asList(q.choices).map(String); out.feedback = asList(q.feedback); }
  if (out.type === "mcq" && Array.isArray(out.answer)) out.answer = out.answer[0];
  if (out.type === "multi") out.answer = asList(q.answer);
  out.traps = asList(q.traps).filter(isObj);
  out.marking = asList(q.marking);
  if (!isObj(out.read) || !out.read.asks) out.read = null;
  return out;
}
export function normaliseLesson(raw, id) {
  if (!isObj(raw)) return null;
  const blocks = asList(raw.blocks).filter(isObj).map((b, i) => {
    const type = b.type === "text" ? "md" : b.type === "extension" ? "future" : b.type;
    const o = { ...b, type, i };
    if (["md", "goal", "core", "key", "pitfall", "note", "recap"].includes(type)) o.md = String(text(b) ?? "");
    if (type === "check") o.questions = asList(b.questions ?? b.items).filter(isObj).map(q => ({ ...normaliseQuestion(q), read: null }));
    if (type === "question") o.q = normaliseQuestion(isObj(b.q) ? b.q : isObj(b.question) ? b.question : b, {});
    if (type === "english") o.items = asList(b.items ?? b.phrases).filter(isObj);
    if (type === "example") { o.steps = asList(b.steps).filter(isObj); if (!isObj(o.read)) o.read = null; }
    if (type === "read") { o.choices = asList(b.choices).map(String); o.feedback = asList(b.feedback); o.id = b.id || `${id}-read-${i}`; }
    return o;
  });
  return { ...raw, id: raw.id || id, blocks };
}
export async function loadLesson(cid, lid) {
  if (Data.lesson[lid]) return Data.lesson[lid];
  const c = Data.course[cid];
  if (c?.written && !c.lessons[lid]?.ready) return null; // not written yet, or no such lesson
  const raw = await loadJSON(`${cid}/${lid}.json`);
  const l = normaliseLesson(raw, lid);
  if (l) Data.lesson[lid] = l; else forget(`${cid}/${lid}.json`);
  return l;
}

// ---------- banks ----------
export async function loadBank(cid) {
  const have = Data.bank[cid];
  if (have?.written || (have && Date.now() - tried.get("bank-" + cid) < 60000)) return have;
  const raw = await loadJSON(`bank-${cid}.json`);
  const bank = { course: cid, chapters: {}, all: [], byId: {}, written: isObj(raw) };
  for (const [ch, qs] of Object.entries(isObj(raw?.chapters) ? raw.chapters : {})) {
    bank.chapters[ch] = asList(Array.isArray(qs) ? qs : qs?.questions).filter(q => isObj(q) && q.id && q.prompt).map(q => normaliseQuestion(q, { chapter: ch, course: cid, difficulty: [1, 2, 3].includes(q.difficulty) ? q.difficulty : 2 }));
    for (const q of bank.chapters[ch]) { bank.all.push(q); bank.byId[q.id] = q; }
  }
  if (!raw) { tried.set("bank-" + cid, Date.now()); forget(`bank-${cid}.json`); }
  return (Data.bank[cid] = bank);
}

// ---------- past papers ----------
const STATUS = ["current", "part", "obsolete"];
export function normalisePaper(raw) {
  if (!isObj(raw)) return null;
  const questions = asList(raw.questions).filter(isObj).map((q, i) => {
    const status = STATUS.includes(q.status) ? q.status : "current";
    const own = asList(q.parts).filter(isObj);
    const parts = (own.length ? own : [q]).map(p => ({
      n: own.length ? String(p.n ?? "") : "", marks: Number(p.marks) || 0, status: STATUS.includes(p.status) && own.length ? p.status : status === "obsolete" ? "obsolete" : "current",
      answer: asList(p.answer).filter(isObj), scheme: asList(p.scheme ?? p.marking), solution: p.solution || "", traps: asList(p.traps).filter(isObj),
      ft: p.ft || null, common: p.common || null, alt: asList(p.alt).map(String), key_note: p.key_note || null,
    }));
    return { ...q, i, n: q.n ?? i + 1, key: String(q.n ?? i + 1), marks: Number(q.marks) || parts.reduce((s, p) => s + p.marks, 0), status, status_note: isObj(q.status_note) ? q.status_note : q.status_note ? { zh: String(q.status_note) } : null, read: isObj(q.read) && q.read.asks ? q.read : null, also: asList(q.also), parts };
  });
  return { ...raw, questions };
}
export const counts = part => part.status !== "obsolete"; // obsolete parts never count anywhere
export async function loadPapers() {
  if (Data.papers) return Data.papers;
  const raw = await loadJSON("papers.json");
  const list = asList(raw).filter(p => isObj(p) && p.paper).map(p => ({ ...p, qp: safeUrl(p.qp), ms: safeUrl(p.ms), chapters: asList(p.chapters), ready: !!p.ready }));
  if (raw) Data.papers = list; else forget("papers.json");
  return list;
}
export async function loadPaper(pid) {
  if (Data.paper[pid]) return Data.paper[pid];
  const index = (await loadPapers()).find(p => p.paper === pid);
  if (Data.papers && !index?.ready) return null;
  const raw = await loadJSON(`papers/${pid}.json`);
  const p = normalisePaper(raw);
  if (!p) { forget(`papers/${pid}.json`); return null; }
  return (Data.paper[pid] = { ...index, ...p, qp: safeUrl(p.qp) || index?.qp || null, ms: safeUrl(p.ms) || index?.ms || null, course: p.course || index?.course });
}

// ---------- mark schemes, reading gym, foundation cards ----------
export async function loadMarking() {
  if (Data.marking) return Data.marking;
  const raw = await loadJSON("marking.json"), r = isObj(raw) ? raw : {};
  const examiner = asList(r.examiner).filter(e => isObj(e) && asList(e.scheme).length).map(e => {
    const scheme = asList(e.scheme), awards = asList(e.awards).filter(isObj);
    const oneBased = awards.length > 0 && !awards.some(a => a.row === 0) && Math.max(...awards.map(a => a.row ?? -1)) === scheme.length;
    return { ...e, scheme, script: asList(e.script).map(s => (isObj(s) ? { ...s, line: s.line ?? s.text ?? "" } : { line: String(s) })), awards: scheme.map((_, i) => awards.find(a => a.row === (oneBased ? i + 1 : i)) || awards[i] || { row: i, given: false, why: "" }) };
  });
  const m = { written: !!raw, codes: asList(r.codes).filter(c => isObj(c) && c.code), rules: asList(r.rules).map(x => (isObj(x) ? x : { zh: String(x) })), examiner };
  if (raw) Data.marking = m; else forget("marking.json");
  return m;
}
export async function loadGym() {
  if (Data.gym) return Data.gym;
  const raw = await loadJSON("gym.json");
  const list = asList(raw).filter(g => isObj(g) && g.a && g.b);
  if (raw) Data.gym = list; else forget("gym.json");
  return list;
}
export function normaliseFoundation(f) {
  if (asList(f.blocks).length) return { ...f, title: f.title || f.name || f.id, concepts: asList(f.concepts).length ? asList(f.concepts) : [f.id], blocks: normaliseLesson(f, f.id).blocks };
  // the plain form of the course maps: explain + example + question
  const blocks = [];
  if (f.explain) blocks.push({ type: "md", md: f.explain });
  if (isObj(f.example)) blocks.push({ type: "md", md: `**Example.** ${f.example.prompt || ""}\n\n${f.example.answer || ""}\n\n${f.example.why || ""}` });
  if (isObj(f.question)) blocks.push({ type: "check", questions: [{ id: `${f.id}-q`, concept: f.id, type: "mcq", ...f.question }] });
  return { ...f, title: f.title || f.name || f.id, concepts: asList(f.concepts).length ? asList(f.concepts) : [f.id], blocks: normaliseLesson({ blocks }, f.id).blocks };
}
export async function loadFoundations() {
  if (Data.foundations) return Data.foundations;
  const raw = await loadJSON("foundations.json");
  const list = asList(raw).filter(f => isObj(f) && f.id).map(normaliseFoundation);
  if (raw) Data.foundations = list; else forget("foundations.json");
  return list;
}
export const foundationFor = concept => (Data.foundations || []).find(f => f.concepts.includes(concept) || f.id === concept) || null;
