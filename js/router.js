/* Hash routes (#/l/p23-diff-06, #/paper/…?q=3). Pages import go() from here, so nothing imports the app back. */
export const Router = { parts: [], query: new URLSearchParams(), render: null, leave: [] };
export function parse(hash) {
  const [path, query = ""] = String(hash || "").replace(/^#\/?/, "").split("?");
  let parts;
  try { parts = path.split("/").filter(Boolean).map(decodeURIComponent); } catch { parts = []; }
  return { parts, query: new URLSearchParams(query) };
}
export const href = (...parts) => "#/" + parts.map(p => encodeURIComponent(p)).join("/");
export function go(to) {
  const h = to.startsWith("#") ? to : "#/" + to;
  if (location.hash === h) Router.render?.();
  else location.hash = h;
}
export const refresh = () => Router.render?.();
// something to stop when the page is left (timers, listeners, object URLs)
export const onLeave = f => Router.leave.push(f);
export function left() { const fs = Router.leave; Router.leave = []; for (const f of fs) try { f(); } catch (e) { console.warn(e); } }
