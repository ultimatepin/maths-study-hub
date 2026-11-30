/* A few values that do not belong in localStorage (the key of the lock, the question pack), in one IndexedDB store. */
let opening = null;
function db() {
  return (opening ||= new Promise((ok, no) => {
    const r = indexedDB.open("mathshub", 1);
    r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains("kv")) r.result.createObjectStore("kv"); };
    r.onsuccess = () => { r.result.onversionchange = () => { r.result.close(); opening = null; }; ok(r.result); };
    r.onerror = () => no(r.error);
    r.onblocked = () => no(new Error("blocked"));
  }).catch(e => { opening = null; throw e; }));
}
async function run(mode, f) {
  const d = await db();
  return new Promise((ok, no) => {
    const t = d.transaction("kv", mode), q = f(t.objectStore("kv"));
    t.oncomplete = () => ok(q.result);
    t.onerror = t.onabort = () => no(t.error || q.error || new Error("IndexedDB"));
  });
}
export const idbGet = k => run("readonly", s => s.get(k));
export const idbPut = (k, v) => run("readwrite", s => s.put(v, k));
export const idbDel = k => run("readwrite", s => s.delete(k));
