// A photo's small picture. `thumb` is the id of a stored picture of its own, or `id#x,y,w,h`: its place, in pixels, on a sheet of many (../sheets.py), as the page's
// store holds only so many files.
export const placeOn = (thumb) => { const [, id, ...at] = /^([^#]+)#(\d+),(\d+),(\d+),(\d+)$/.exec(thumb ?? '') ?? []; return id ? { id, at: at.map(Number) } : null; };
const cut = new Map(), sheets = new Map(); // thumb -> its address once cut out, or a promise of it; the sheets open now

function sheet(id) {
  let s = sheets.get(id); if (!s) sheets.set(id, s = { open: fetch(`/_blob/${id}`).then((r) => { if (!r.ok) throw new Error(`the sheet of small pictures ${id}: ${r.status}`); return r.blob(); }).then(createImageBitmap) });
  clearTimeout(s.later); s.later = setTimeout(() => { sheets.delete(id); s.open.then((b) => b.close(), () => {}); }, 20000); return s.open; // open, each takes some 10 MB
}
async function take({ id, at: [x, y, w, h] }) {
  const all = await sheet(id), c = Object.assign(document.createElement('canvas'), { width: w, height: h }); c.getContext('2d').drawImage(all, x, y, w, h, 0, 0, w, h);
  return URL.createObjectURL(await new Promise((ok, no) => { c.toBlob((b) => (b ? ok(b) : no(new Error('no picture'))), 'image/jpeg', 0.9); }));
}
// Its address, or a promise of it for one on a sheet that has not been cut out yet.
export function addressOf(thumb) {
  const on = placeOn(thumb); if (!on) return thumb ? `/_blob/${thumb}` : '';
  if (!cut.has(thumb)) cut.set(thumb, take(on).then((url) => { cut.set(thumb, url); return url; }, (e) => { cut.delete(thumb); throw e; }));
  return cut.get(thumb);
}
// Puts it in an <img>. One that is `lazy` waits until it is nearly in sight, as the browser does for the others.
let sight; const waiting = new WeakMap();
const fill = (img, thumb) => { const a = addressOf(thumb); if (typeof a === 'string') img.src = a; else a.then((url) => { img.src = url; }, (e) => console.warn(e.message)); return img; };
export function withThumb(img, thumb) {
  if (img.loading !== 'lazy' || typeof IntersectionObserver === 'undefined' || !placeOn(thumb) || typeof cut.get(thumb) === 'string') return fill(img, thumb);
  sight ??= new IntersectionObserver((seen) => { for (const { target, isIntersecting } of seen) if (isIntersecting) { sight.unobserve(target); fill(target, waiting.get(target)); } }, { rootMargin: '400px' });
  waiting.set(img, thumb); sight.observe(img); return img;
}
