/* Start: saved progress → lock → index → page. Then, in the background, the service worker and the offline copy. */
import { $, h, put, btn, wirePop } from "./core.js";
import { Store } from "./store.js";
import { Lock, bootLock, lockScreen } from "./lock.js";
import { BASE, Data, loadIndex, loadMarking, keepOffline } from "./data.js";
import { wireTerms } from "./terms.js";
import { wireNotes } from "./notes.js";
import { useCodes } from "./marking.js";
import { drawPrefs, wireShell, route } from "./app.js";

async function start() {
  Store.load();
  Store.wire();
  // the worker first: what the page loads from now on is kept for the next visit without a network
  if ("serviceWorker" in navigator && window.isSecureContext) navigator.serviceWorker.register("sw.js").catch(() => {});
  if ((await bootLock(BASE)) === "locked" || Lock.state === "offline") await lockScreen();
  if (!(await loadIndex())) {
    put($("#main"), h("div", { class: "wrap narrow" }, h("div", { class: "panel empty" }, "目录没有读出来。检查网络以后再试。"), h("div", null, btn("重试 Retry", () => location.reload(), "primary"))));
    return;
  }
  $("#brand-sub").textContent = Data.courses.map(c => c.code).filter((x, i, xs) => x && xs.indexOf(x) === i).join(" · ");
  wirePop(); wireTerms(); wireNotes(); wireShell();
  drawPrefs();
  await route(true);
  loadMarking().then(m => useCodes(m.codes));
  later();
}
// after everything is on screen: the rest of the content, unless he is saving data
function later() {
  const c = navigator.connection;
  if (Lock.state !== "open" || c?.saveData || c?.type === "cellular") return;
  const run = () => keepOffline({ force: Store.pref("offlineBuilt") !== Data.built }).then(r => { if (r.of && r.done === r.of) Store.setPref("offlineBuilt", Data.built); });
  setTimeout(() => ("requestIdleCallback" in window ? requestIdleCallback(run, { timeout: 8000 }) : run()), 3000);
}
start();
