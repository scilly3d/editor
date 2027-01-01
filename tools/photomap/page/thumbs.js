// A photo's small picture. `thumb` is the id of a stored picture of its own, or `id#x,y,w,h`: its place, in pixels, on a sheet of many (../sheets.py, tidy.js), as the
// page's store holds only so many files.
export const placeOn = (thumb) => { const [, id, ...at] = /^([^#]+)#(\d+),(\d+),(\d+),(\d+)$/.exec(thumb ?? '') ?? []; return id ? { id, at: at.map(Number) } : null; };

// Sheets are opened two at a time and the last three stay open, as each takes some 10 MB. What is wanted for the page goes before what hangs in the 3D view, which asks for all of them at once.
const open = new Map(), wanted = new Map(), busy = new Set(); // id -> a promise of its picture, the last used last; id -> what to do with it
const load = (id) => fetch(`/_blob/${id}`).then((r) => { if (!r.ok) throw new Error(`the sheet of small pictures ${id}: ${r.status}`); return r.blob(); }).then((b) => createImageBitmap(b));
function next() { while (busy.size < 2) { const id = [...wanted.keys()].find((k) => !busy.has(k)); if (id === undefined) return; work(id); } }
async function work(id) {
  busy.add(id); let p = open.get(id); open.delete(id); open.set(id, p ??= load(id));
  try {
    const all = await p; for (let n = 1, job; (job = wanted.get(id)?.shift()); n++) { try { job.ok(job.draw(all)); } catch (e) { job.no(e); } if (n % 6 === 0) await new Promise((r) => { setTimeout(r); }); }
  } catch (e) { open.delete(id); for (const job of wanted.get(id) ?? []) job.no(e); }
  wanted.delete(id); busy.delete(id);
  for (const k of [...open.keys()]) if (open.size > 3 && !busy.has(k)) { open.get(k).then((b) => b.close(), () => {}); open.delete(k); }
  next();
}
const onSheet = (id, draw, first) => new Promise((ok, no) => {
  const jobs = wanted.get(id) ?? []; jobs.push({ draw, ok, no }); if (first && !busy.has(id)) { const rest = [...wanted].filter(([k]) => k !== id); wanted.clear(); wanted.set(id, jobs); for (const [k, j] of rest) wanted.set(k, j); } else wanted.set(id, jobs); next();
});
// One small picture on a canvas of its own, at most `most` pixels on its longer side.
export const cutOut = (thumb, most = Infinity, first = false) => {
  const { id, at: [x, y, w, h] } = placeOn(thumb), f = Math.min(1, most / Math.max(w, h));
  return onSheet(id, (all) => { const c = Object.assign(document.createElement('canvas'), { width: Math.round(w * f), height: Math.round(h * f) }), g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(all, x, y, w, h, 0, 0, c.width, c.height); return c; }, first);
};

const cut = new Map(); // thumb -> its address once cut out, or a promise of it
function addressOf(thumb) {
  if (!placeOn(thumb)) return thumb ? `/_blob/${thumb}` : '';
  if (!cut.has(thumb)) cut.set(thumb, cutOut(thumb, Infinity, true).then((c) => new Promise((ok, no) => { c.toBlob((b) => (b ? ok(URL.createObjectURL(b)) : no(new Error('no picture'))), 'image/jpeg', 0.9); })).then((url) => { cut.set(thumb, url); return url; }, (e) => { cut.delete(thumb); throw e; }));
  return cut.get(thumb);
}
// Puts it in an <img>, or the whole photo (`asset`) if it is gone. One that is `lazy` waits until it is nearly in sight, as the browser does for the others.
let sight; const waiting = new WeakMap();
const fill = (img, thumb) => { const a = addressOf(thumb); if (typeof a === 'string') img.src = a; else a.then((url) => { img.src = url; }, (e) => { console.warn(e.message); img.onerror?.(); }); return img; };
export function withThumb(img, thumb, asset) {
  if (asset) img.onerror = () => { img.onerror = null; img.src = `/_blob/${asset}`; };
  if (img.loading !== 'lazy' || typeof IntersectionObserver === 'undefined' || !placeOn(thumb) || typeof cut.get(thumb) === 'string') return fill(img, thumb);
  sight ??= new IntersectionObserver((seen) => { for (const { target, isIntersecting } of seen) if (isIntersecting) { sight.unobserve(target); fill(target, waiting.get(target)); } }, { rootMargin: '400px' });
  waiting.set(img, thumb); sight.observe(img); return img;
}
