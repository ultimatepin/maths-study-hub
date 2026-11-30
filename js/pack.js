/* The question pack (APP-spec section 10): pictures of exam questions, imported from one local file, kept in this browser
   and never sent anywhere. File: "MHPACK01", uint32 LE header length, JSON header, then WebP images.
   readPack, checkHeader and waitSeconds are pure and tested in dev/. */
import { h, btn, icon, toast, armed, typeset } from "./core.js";
import { idbGet, idbPut, idbDel } from "./idb.js";
import { onLeave } from "./router.js";
import { isObj, dateZh } from "./util.js";

export const MAGIC = "MHPACK01";
export const waitSeconds = marks => Math.min(20, 4 + 2 * Math.max(0, Number(marks) || 0));
const bad = zh => Object.assign(new Error(zh), { zh });
// the first 12 bytes -> length of the JSON header
export function headLength(bytes, size) {
  if (bytes.length < 12 || String.fromCharCode(...bytes.slice(0, 8)) !== MAGIC) throw bad("这不是题目包文件（.mhpack）。");
  const n = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(8, true);
  if (!n || n > 64 * 1024 * 1024 || 12 + n > size) throw bad("题目包不完整，请重新复制一份。");
  return n;
}
// every picture must lie inside the file; returns how many papers, questions and pictures there are
export function checkHeader(head, start, size) {
  if (!isObj(head) || head.v !== 1 || !isObj(head.papers)) throw bad("这个题目包的版本读不了。");
  let questions = 0, images = 0;
  const whole = n => Number.isInteger(n) && n >= 0;
  for (const qs of Object.values(head.papers)) {
    if (!isObj(qs)) throw bad("题目包的目录有问题。");
    for (const list of Object.values(qs)) {
      if (!Array.isArray(list)) throw bad("题目包的目录有问题。");
      questions++;
      for (const x of list) {
        if (!isObj(x) || !whole(x.o) || !whole(x.l) || !x.l || start + x.o + x.l > size) throw bad("题目包不完整，请重新复制一份。");
        images++;
      }
    }
  }
  return { papers: Object.keys(head.papers).length, questions, images };
}
// reads only the header of a Blob or File
export async function readPack(file) {
  const n = headLength(new Uint8Array(await file.slice(0, 12).arrayBuffer()), file.size), start = 12 + n;
  let head;
  try { head = JSON.parse(await file.slice(12, start).text()); } catch { throw bad("题目包的目录读不出来。"); }
  return { head, start, ...checkHeader(head, start, file.size) };
}
export const sizeText = n => (n >= 1048576 ? `${(n / 1048576).toFixed(n >= 104857600 ? 0 : 1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

export const Pack = { ready: null, blob: null, head: null, start: 0, papers: 0, questions: 0, images: 0, size: 0, at: 0 };
const use = (blob, p, at) => Object.assign(Pack, { blob, head: p.head, start: p.start, papers: p.papers, questions: p.questions, images: p.images, size: blob.size, at });
const clear = () => Object.assign(Pack, { blob: null, head: null, start: 0, papers: 0, questions: 0, images: 0, size: 0, at: 0 });
// what an earlier visit imported; asked for once, when a page needs it
export const openPack = () => (Pack.ready ||= (async () => {
  try {
    const rec = await idbGet("pack");
    if (rec?.blob) use(rec.blob, await readPack(rec.blob), rec.at);
  } catch { clear(); }
  return Pack;
})());
export async function importPack(file) {
  const p = await readPack(file), blob = file.slice(0, file.size, "application/octet-stream");
  try { await idbPut("pack", { blob, at: Date.now() }); } catch { throw bad("浏览器放不下这个题目包：空间不够，或者不允许保存。"); }
  const rec = await idbGet("pack").catch(() => null); // the stored copy, so the file can be moved away
  use(rec?.blob || blob, p, Date.now());
  Pack.ready = Promise.resolve(Pack);
  return Pack;
}
export async function removePack() { await idbDel("pack").catch(() => {}); clear(); }
export const entry = (paper, n) => { const list = Pack.head?.papers?.[paper]?.[String(n)]; return Array.isArray(list) && list.length ? list : null; };
export const covers = paper => isObj(Pack.head?.papers?.[paper]);

// ---------- pictures of one question ----------
const live = new Set();
const release = () => { for (const u of live) URL.revokeObjectURL(u); live.clear(); };
let armedLeave = false;
export function questionImages(paper, n, label = "题目") {
  const list = entry(paper, n);
  if (!list) return null;
  if (!armedLeave) { armedLeave = true; onLeave(() => { release(); armedLeave = false; }); }
  return h("div", { class: "qimg", role: "group", "aria-label": `${label}的图片，点一下放大` }, list.map((x, i) => {
    const url = URL.createObjectURL(Pack.blob.slice(Pack.start + x.o, Pack.start + x.o + x.l, "image/webp"));
    live.add(url);
    const img = h("img", { src: url, width: x.w || null, height: x.h || null, alt: `${label}${list.length > 1 ? `，第 ${i + 1} 张，共 ${list.length} 张` : ""}`, loading: "lazy", decoding: "async" });
    return h("button", { type: "button", class: "qimg-b", "aria-label": `放大${label}`, style: x.w ? { maxWidth: `${Math.round(x.w * 0.75)}px` } : null, onclick: () => zoom(list, label, i) }, img);
  }), h("div", { class: "qimg-tip muted small" }, "左右滑动看完整行，点一下放大。"));
}
function zoom(list, label, at) {
  const urls = list.map(x => URL.createObjectURL(Pack.blob.slice(Pack.start + x.o, Pack.start + x.o + x.l, "image/webp")));
  let k = 1;
  const imgs = list.map((x, i) => h("img", { src: urls[i], alt: label, width: x.w || null })), box = h("div", { class: "zoom-in" }, imgs);
  const size = () => imgs.forEach((im, i) => { const w = list[i].w || im.naturalWidth; im.style.width = `${Math.round(w * k)}px`; });
  const close = () => { d.close(); d.remove(); urls.forEach(u => URL.revokeObjectURL(u)); };
  const d = h("dialog", { class: "zoom", "aria-label": label }, h("div", { class: "zoom-bar" }, btn("缩小 −", () => { k = Math.max(0.4, k / 1.25); size(); }, "small"), btn("放大 +", () => { k = Math.min(4, k * 1.25); size(); }, "small"), h("span", { class: "grow" }), btn("关闭", () => close(), "small primary")), box);
  d.addEventListener("cancel", e => { e.preventDefault(); close(); });
  box.addEventListener("click", e => { if (e.target === box || e.target.tagName === "IMG") close(); });
  document.body.append(d);
  d.showModal();
  // starts at the width of the window or the real size, whichever is larger on a small screen
  k = Math.max(1, Math.min(1.6, (box.clientWidth - 24) / (list[0].w || 1000)));
  size();
  requestAnimationFrame(() => imgs[at]?.scrollIntoView({ block: "start" }));
}

// ---------- importing ----------
export function importButton({ onDone, small = true, label = "导入题目包 Import question pack" } = {}) {
  const file = h("input", { type: "file", accept: ".mhpack,application/octet-stream", hidden: true, onchange: async e => {
    const f = e.target.files[0];
    e.target.value = "";
    if (!f) return;
    b.disabled = true; put2(b, "正在导入…");
    try { const p = await importPack(f); toast(`导入好了：${p.papers} 份试卷，${sizeText(p.size)}`); onDone?.(); } catch (err) { toast(err.zh || "导入没有成功。"); }
    b.disabled = false; put2(b, icon("data", 16), label);
  } });
  const put2 = (el, ...k) => { el.replaceChildren(...k.map(x => (typeof x === "string" ? document.createTextNode(x) : x))); };
  const b = btn([icon("data", 16), label], () => file.click(), small ? "small" : "");
  return h("span", { class: "row tight" }, b, file);
}
export function packPanel({ onDone } = {}) {
  const box = h("section", { class: "panel pad stack" });
  const draw = async () => {
    await openPack();
    box.replaceChildren(h("h2", null, "题目包", h("span", { class: "en" }, "Question pack")),
      h("p", null, Pack.blob ? `已导入 ${Pack.papers} 份试卷，${Pack.questions} 题，占 ${sizeText(Pack.size)}（${dateZh(Pack.at)}导入${Pack.head.built ? `，${String(Pack.head.built).slice(0, 10)} 制作` : ""}）。` : "还没有导入。导入以后，做真题时题目的图片直接出现在答题纸上。"),
      h("p", { class: "muted small" }, "文件名是 maths-hub-questions.mhpack，每台设备导入一次。它只留在这个浏览器里，不会上传。"),
      h("div", { class: "row" }, importButton({ label: Pack.blob ? "换一份题目包" : "导入题目包 Import question pack", onDone: () => { draw(); onDone?.(); } }), Pack.blob ? armed("移除题目包", "再点一次移除", async () => { await removePack(); toast("题目包移除了。"); draw(); onDone?.(); }) : h("span")));
    typeset(box);
  };
  draw();
  return box;
}
