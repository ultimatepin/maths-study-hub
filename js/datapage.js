/* My data: progress out and in, the question pack, the offline copy, the lock, reset. */
import { ymd } from "./util.js";
import { h, btn, ask, copyText, toast, armed } from "./core.js";
import { Store } from "./store.js";
import { refresh } from "./router.js";
import { Lock, lockDevice } from "./lock.js";
import { packPanel } from "./pack.js";
import { keepOffline, Data } from "./data.js";

const save = (text, name) => {
  const url = URL.createObjectURL(new Blob([text], { type: "application/json" })), a = h("a", { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
};
const part = (zh, en, ...kids) => h("section", { class: "panel pad stack" }, h("h2", null, zh, h("span", { class: "en" }, en)), kids);

export async function viewData() {
  const n = Store.counts();
  const take = async text => {
    const box = h("div", { class: "stack" },
      h("label", { class: "tick-row" }, h("input", { type: "radio", name: "how", value: "merge", checked: true }), h("span", null, h("b", null, "合并 Merge："), "两边都留着，同一项以较新的为准。")),
      h("label", { class: "tick-row" }, h("input", { type: "radio", name: "how", value: "replace" }), h("span", null, h("b", null, "替换 Replace："), "用导入的进度换掉这台设备上的。")));
    if (!(await ask({ title: "导入进度", body: box, ok: "导入" }))) return;
    const bad = Store.importText(text, box.querySelector("input:checked").value);
    toast(bad || "进度导入好了。");
    if (!bad) refresh();
  };
  const ta = h("textarea", { "aria-label": "粘贴进度文字", placeholder: "把复制来的进度文字粘贴在这里" });
  const file = h("input", { type: "file", accept: ".json,application/json", hidden: true, onchange: async e => { const f = e.target.files[0]; if (f) { const text = await f.text(); e.target.value = ""; take(text); } } });
  const off = h("span", { class: "muted tnum", role: "status" });
  const offBtn = btn("现在全部存好", async () => {
    offBtn.disabled = true;
    const r = await keepOffline({ force: true, onStep: (d, of) => { off.textContent = `${d} / ${of}`; } }), all = r.of > 0 && r.done === r.of;
    offBtn.disabled = false;
    off.textContent = all ? "都存好了，没有网也能用。" : "没有全部存好，连上网再试一次。";
    if (all) Store.setPref("offlineBuilt", Data.built);
  }, "small");
  const reset = async () => {
    if (!(await ask({ title: "清空全部进度？", text: "课、测试、真题、笔记和读题记录都会删除，不能恢复。建议先导出一份。", ok: "清空", danger: true }))) return;
    Store.reset();
    toast("清空了。");
    refresh();
  };
  return { title: "我的数据", el: h("div", { class: "wrap narrow" },
    h("h1", null, "我的数据", h("span", { class: "en" }, "My data")),
    Store.full ? h("div", { class: "banner" }, "浏览器的存储空间满了，新的进度可能没有存下来。先导出一份，再清理浏览器空间。") : null,
    Store.corrupt ? h("div", { class: "banner" }, h("span", null, "这台设备上原来的进度读不出来，已经另存了一份。"), btn("下载那一份", () => save(Store.unreadable || "", "maths-hub-unreadable.txt"), "small")) : null,
    h("section", { class: "panel pad stack" }, h("p", null, "进度只保存在这台设备的这个浏览器里，没有账号，也不会上传。换设备之前先导出。"),
      h("div", { class: "facts" }, [[n.lessons, "学完的课"], [n.answers, "答过的题"], [n.tests, "测试记录"], [n.papers, "做过的试卷"], [n.notes, "笔记"], [n.log, "读题记录"]].map(([v, t]) => h("div", null, h("span", { class: "big-num tnum" }, v), h("span", { class: "muted small" }, t))))),
    part("导出", "Export", h("div", { class: "row" }, btn("存成文件", () => save(Store.exportText(), `maths-hub-progress-${ymd(Date.now())}.json`), "primary"), btn("复制成文字", () => copyText(Store.exportText(), "进度已复制，可以粘贴到别处保存")))),
    part("导入", "Import", h("div", { class: "row" }, btn("选择文件", () => file.click()), file), h("details", null, h("summary", { class: "muted" }, "或者粘贴文字"), h("div", { class: "stack", style: { marginTop: "8px" } }, ta, h("div", null, btn("导入这段文字", () => (ta.value.trim() ? take(ta.value) : ta.focus()), "small"))))),
    packPanel(),
    Lock.state === "open" ? part("离线", "Offline", h("p", null, "打开过的内容没有网也能用。出门之前可以一次全部存好。"), h("div", { class: "row" }, offBtn, off)) : null,
    Lock.state === "open" ? part("锁定", "Lock", h("p", null, "锁定以后，这台设备要重新输入口令才能打开。进度和题目包不会删除。"), h("div", null, armed("锁定这台设备 Lock this device", "再点一次就锁定", lockDevice, ""))) : null,
    part("清空", "Reset", h("p", null, "删除这台设备上的全部进度、测试、笔记和读题记录，不能恢复。"), h("div", null, btn("清空全部进度", reset, "danger")))) };
}
