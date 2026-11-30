/* Progress, in one localStorage key (mathshub.v1). Everything is kept by entry with a time stamp, so two tabs or an
   imported file merge by "the newer entry wins". mergeData, sane and shrink are pure and tested in dev/. */
import { isObj, newId } from "./util.js";

export const KEY = "mathshub.v1";
export const LIMITS = { attempts: 3, tests: 60, log: 300, hist: 6 };
export const blank = () => ({
  v: 1, resetAt: 0,
  progress: { lessons: {}, gates: {}, reads: {} }, // lesson id -> {s: started|done, at}; warm-up gates; "read" blocks
  answers: {},                                     // question id -> {f: first try right, n, at, a: last 3 attempts}
  tests: {},                                       // finished tests
  open: null,                                      // the test being taken
  papers: {},                                      // paper id -> {at, open, hist}
  reading: { level: 3, run: 0, last: null, log: [], at: 0 },
  notes: {}, prefs: {},
});
const MAPS = ["answers", "tests", "papers", "notes"];
const SUB = ["lessons", "gates", "reads"];
const stamp = v => (isObj(v) ? v.mod || v.at || 0 : 0);
const entries = m => Object.fromEntries(Object.entries(isObj(m) ? m : {}).filter(([, v]) => isObj(v)));

// anything that came from storage or from a file, brought into the expected shape (null: not our data)
export function sane(raw) {
  if (!isObj(raw) || raw.v !== 1) return null;
  const d = blank();
  d.resetAt = Number(raw.resetAt) || 0;
  for (const k of SUB) d.progress[k] = entries(raw.progress?.[k]);
  for (const k of MAPS) d[k] = entries(raw[k]);
  for (const a of Object.values(d.answers)) { a.a = Array.isArray(a.a) ? a.a.filter(isObj).slice(-LIMITS.attempts) : []; a.n = Number(a.n) || a.a.length; }
  for (const [id, t] of Object.entries(d.tests)) if (!Array.isArray(t.items) || !(t.max > 0)) delete d.tests[id];
  for (const p of Object.values(d.papers)) { p.hist = Array.isArray(p.hist) ? p.hist.filter(isObj) : []; if (!isObj(p.open)) p.open = null; }
  const r = isObj(raw.reading) ? raw.reading : {};
  d.reading = {
    level: [0, 1, 2, 3].includes(r.level) ? r.level : 3, run: Number.isInteger(r.run) && r.run >= 0 ? r.run : 0,
    last: isObj(r.last) ? r.last : null, log: Array.isArray(r.log) ? r.log.filter(isObj).slice(-LIMITS.log) : [], at: Number(r.at) || 0,
  };
  d.open = isObj(raw.open) && Array.isArray(raw.open.items) ? raw.open : null;
  d.prefs = isObj(raw.prefs) ? raw.prefs : {};
  return d;
}

// entry by entry, the newer one wins; a later reset drops everything older than it
export function mergeData(a, b) {
  const out = blank();
  out.resetAt = Math.max(a.resetAt || 0, b.resetAt || 0);
  const keep = v => stamp(v) >= out.resetAt;
  const join = (x, y) => {
    const m = {};
    for (const src of [x, y]) for (const [id, v] of Object.entries(src || {})) if (keep(v) && (!m[id] || stamp(v) >= stamp(m[id]))) m[id] = v;
    return m;
  };
  for (const k of SUB) out.progress[k] = join(a.progress[k], b.progress[k]);
  for (const k of MAPS) out[k] = join(a[k], b[k]);
  for (const id of Object.keys(out.papers)) { // attempts of both copies are kept
    const seen = new Map();
    for (const src of [a, b]) for (const t of src.papers[id]?.hist || []) if (keep(t)) seen.set(t.id || t.at, t);
    out.papers[id] = { ...out.papers[id], hist: [...seen.values()].sort((x, y) => (x.done || x.at) - (y.done || y.at)).slice(-LIMITS.hist) };
  }
  const newer = (x, y) => ((y?.at || 0) >= (x?.at || 0) ? y : x);
  const r = newer(a.reading, b.reading);
  const log = new Map();
  for (const src of [a, b]) for (const e of src.reading.log) if (keep(e)) log.set(e.id || `${e.at}:${e.q}`, e);
  out.reading = r.at >= out.resetAt ? { ...r } : { ...blank().reading };
  out.reading.log = [...log.values()].sort((x, y) => x.at - y.at).slice(-LIMITS.log);
  const open = !a.open ? b.open : !b.open ? a.open : newer(a.open, b.open);
  out.open = open && keep(open) && !out.tests[open.id] ? open : null;
  out.prefs = { ...newer(a.prefs, b.prefs) };
  return trim(out);
}

export function trim(d, { tests = LIMITS.tests, log = LIMITS.log, attempts = LIMITS.attempts } = {}) {
  const ids = Object.values(d.tests).sort((x, y) => (y.done || 0) - (x.done || 0)).map(t => t.id);
  ids.slice(tests).forEach(id => delete d.tests[id]);
  if (d.reading.log.length > log) d.reading.log = d.reading.log.slice(-log);
  for (const a of Object.values(d.answers)) if (a.a.length > attempts) a.a = a.a.slice(-attempts);
  for (const [id, n] of Object.entries(d.notes)) if (n.deleted && Date.now() - n.at > 90 * 86400000) delete d.notes[id];
  return d;
}
// storage full: give up the oldest details step by step
const STEPS = [{ tests: 40, log: 200, attempts: 2 }, { tests: 20, log: 100, attempts: 1 }, { tests: 8, log: 40, attempts: 1 }];
export const shrink = (d, k) => trim(d, STEPS[Math.min(k, STEPS.length - 1)]);

export const Store = {
  data: blank(), seen: null, timer: null, full: false, corrupt: false, listeners: new Set(), dirty: false,
  raw() { try { return globalThis.localStorage?.getItem(KEY) ?? null; } catch { return null; } },
  load() {
    const raw = this.raw();
    this.seen = raw;
    if (!raw) return;
    let d = null;
    try { d = sane(JSON.parse(raw)); } catch { d = null; }
    if (d) { this.data = d; return; }
    this.corrupt = true; // keep the unreadable text so that nothing is lost for good
    try { localStorage.setItem(KEY + ".unreadable", raw); } catch { /* no room: it stays only in this page */ }
    this.unreadable = raw;
  },
  save() { this.dirty = true; clearTimeout(this.timer); this.timer = setTimeout(() => this.flush(), 350); },
  flush() {
    clearTimeout(this.timer);
    if (!this.dirty) return;
    this.dirty = false;
    const raw = this.raw();
    if (raw !== this.seen && raw) this.absorb(raw); // another tab wrote meanwhile
    for (let k = 0; k <= STEPS.length; k++) {
      const text = JSON.stringify(this.data);
      try { localStorage.setItem(KEY, text); this.seen = text; this.full = false; return; } catch (e) {
        if (k === STEPS.length || !/quota|exceeded/i.test(`${e?.name} ${e?.message}`)) { this.full = true; break; }
        shrink(this.data, k);
      }
    }
    this.emit();
  },
  absorb(raw) {
    try {
      const other = sane(JSON.parse(raw));
      if (!other) return false;
      this.data = mergeData(other, this.data);
      this.seen = raw;
      return true;
    } catch { return false; }
  },
  emit() { for (const f of this.listeners) try { f(); } catch (e) { console.warn(e); } },
  wire() {
    window.addEventListener("pagehide", () => this.flush());
    document.addEventListener("visibilitychange", () => { if (document.hidden) this.flush(); });
    window.addEventListener("storage", e => {
      if (e.key !== KEY || !e.newValue || e.newValue === this.seen) return;
      if (this.absorb(e.newValue)) this.emit();
    });
  },

  // ---- lessons ----
  lesson: id => Store.data.progress.lessons[id]?.s || null,
  setLesson(id, s) {
    const cur = this.data.progress.lessons[id];
    if (cur?.s === "done" && s === "started") { cur.seen = Date.now(); this.save(); return; }
    this.data.progress.lessons[id] = { s, at: Date.now() };
    this.save();
  },
  gate: id => Store.data.progress.gates[id]?.s || null,
  setGate(id, s) { if (s) this.data.progress.gates[id] = { s, at: Date.now() }; else delete this.data.progress.gates[id]; this.save(); },
  read: id => Store.data.progress.reads[id] || null,
  setRead(id, ok) {
    const cur = this.data.progress.reads[id];
    this.data.progress.reads[id] = { ok: !!(cur?.ok || ok), n: (cur?.n || 0) + (cur?.ok ? 0 : 1), at: Date.now() };
    this.save();
  },
  // ---- answers: whether the first try was right, how many tries, and the last three ----
  answer(qid, at) {
    const now = Date.now(), cur = this.data.answers[qid];
    const a = { at: now, ...at };
    this.data.answers[qid] = { f: cur ? cur.f : !!at.ok, n: (cur?.n || 0) + 1, at: now, a: [...(cur?.a || []), a].slice(-LIMITS.attempts) };
    this.save();
  },
  // the latest attempt learnt something more (marks, cause)
  amend(qid, more) {
    const cur = this.data.answers[qid];
    if (!cur?.a.length) return;
    Object.assign(cur.a[cur.a.length - 1], more);
    cur.at = Date.now();
    this.save();
  },
  last: qid => Store.data.answers[qid]?.a.at(-1) || null,
  // ---- tests ----
  recordTest(rec) { this.data.tests[rec.id] = { ...rec, mod: Date.now() }; trim(this.data); this.save(); },
  setOpen(t) { this.data.open = t ? { ...t, at: Date.now() } : null; this.save(); },
  touchOpen() { if (this.data.open) { this.data.open.at = Date.now(); this.save(); } },
  // ---- papers ----
  paper(id) { return (this.data.papers[id] ||= { at: 0, open: null, hist: [] }); },
  touchPaper(id) { this.paper(id).at = Date.now(); this.save(); },
  // ---- notes: a deleted note stays as a marker so that a merge does not bring it back ----
  notes(sid) { return Object.values(this.data.notes).filter(n => !n.deleted && (!sid || n.sid === sid)); },
  setNote(n) { this.data.notes[n.id] = { ...n, at: Date.now() }; this.save(); },
  dropNote(id) { this.data.notes[id] = { id, deleted: true, at: Date.now() }; this.save(); },
  // ---- preferences ----
  pref: (k, d) => Store.data.prefs[k] ?? d,
  setPref(k, v) { this.data.prefs = { ...this.data.prefs, [k]: v, at: Date.now() }; this.save(); },

  // ---- my data ----
  exportText() { return JSON.stringify({ ...this.data, app: "maths-study-hub", exported: new Date().toISOString() }); },
  // mode: merge (newer entry wins) | replace. Returns null or a Chinese message saying what is wrong.
  importText(text, mode) {
    let raw;
    try { raw = JSON.parse(String(text).trim().replace(/^\uFEFF/, "")); } catch { return "这不是完整的进度文件：内容读不出来。"; }
    const d = sane(raw);
    if (!d) return "这不是 Maths Study Hub 的进度文件。";
    this.data = mode === "replace" ? trim(d) : mergeData(this.data, d);
    this.dirty = true;
    this.seen = this.raw();
    this.flush();
    this.emit();
    return null;
  },
  reset() {
    const prefs = this.data.prefs;
    this.data = { ...blank(), resetAt: Date.now(), prefs };
    this.dirty = true;
    this.seen = this.raw();
    this.flush();
    this.emit();
  },
  counts() {
    const d = this.data;
    return {
      lessons: Object.values(d.progress.lessons).filter(l => l.s === "done").length, answers: Object.keys(d.answers).length, tests: Object.keys(d.tests).length,
      papers: Object.values(d.papers).filter(p => p.hist.length).length, notes: this.notes().length, log: d.reading.log.length,
    };
  },
  newId,
};
