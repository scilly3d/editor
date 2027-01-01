// Moves small pictures that are stored one by one onto sheets of 25, as the store holds only so many files (Andy, 2027-01-01: "Yes, move them"). Each sheet is fetched back and compared with what
// went on it before any photo is changed to use it, and an old small picture is deleted only once its photo has been. It can be stopped, or cut off, anywhere and carried on later.
import { placeOn } from './thumbs.js';

export const EACH = 25; const ACROSS = 5, GAP = 4, SIDE = 720, LEFT = 'old-thumbs';

// The photos whose small picture can move, in order of their number: [id, photo]. Not one that is the photo itself or is also another's, and not photos with `keep_until`: their copies must be
// deleted whole, and a sheet would keep the small one.
export function toMove(photos) {
  const uses = new Map(); for (const p of photos.values()) for (const a of [p.asset, p.thumb]) uses.set(a, (uses.get(a) ?? 0) + 1);
  return [...photos].filter(([, p]) => p.thumb && !placeOn(p.thumb) && uses.get(p.thumb) === 1 && !p.keep_until).sort(([, a], [, b]) => (a.no ?? 0) - (b.no ?? 0));
}
// Where each goes, five to a row, and how large the sheet is.
export function layOut(sizes) {
  const at = []; let y = 0, wide = 0;
  for (let i = 0; i < sizes.length; i += ACROSS) { let x = 0, tall = 0; for (const { width: w, height: h } of sizes.slice(i, i + ACROSS)) { at.push([x, y, w, h]); x += w + GAP; tall = Math.max(tall, h); } wide = Math.max(wide, x - GAP); y += tall + GAP; }
  return { at, width: wide, height: y - GAP };
}
// How far apart two pictures are on average, of 255, looked at 16 by 16.
function apart(a, [x, y, w, h], b) {
  const look = (i, ...from) => { const g = new OffscreenCanvas(16, 16).getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(i, ...from, 0, 0, 16, 16); return g.getImageData(0, 0, 16, 16).data; };
  const p = look(a, x, y, w, h), q = look(b, 0, 0, b.width, b.height); return p.reduce((s, v, i) => s + Math.abs(v - q[i]), 0) / (16 * 16 * 3);
}
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
// Tries again after a while if the store is busy, four times at most.
async function patient(f) { for (let go = 0; ; go++) try { return await f(); } catch (e) { if (go === 4 || !/^(rate_limited|store_unavailable|resource_exhausted|unavailable)$/.test(e?.code ?? '')) throw e; await wait(4000 * 2 ** go); } }
const few = async (list, n, f) => { const rest = [...list]; await Promise.all(Array.from({ length: n }, async () => { for (let x; (x = rest.shift());) await f(x); })); };
const remembered = (v) => { try { if (v) localStorage[LEFT] = JSON.stringify(v); else return JSON.parse(localStorage[LEFT] || '[]'); } catch { /* no store in this browser */ } return []; };

// photos: the page's own map of them, kept up to date. say(done, all): after each sheet. stopped(): whether to leave off. Resolves to how many moved and how many could not be read.
export async function tidy({ db, assets, photos, say, stopped }) {
  const get = async (id, how) => { const r = await fetch(`/_blob/${id}`, how); if (!r.ok) throw new Error(`the picture ${id}: ${r.status}`); return createImageBitmap(await r.blob()); };
  const drop = async (list) => { // old ones whose photo has its place on a sheet, and that nothing else uses
    const used = new Set([...photos.values()].flatMap((p) => [p.asset, p.thumb])); await few(list.filter(([id, old]) => placeOn(photos.get(id)?.thumb) && !used.has(old)), 4, ([, old]) => patient(() => assets.delete(old))); remembered([]);
  };
  await drop(remembered()); // where it was cut off last time
  const all = toMove(photos), bad = new Set(); let done = 0;
  for (let i = 0; i < all.length && !stopped(); i += EACH) {
    const lot = []; await few(all.slice(i, i + EACH), 6, async ([id, p]) => { try { const pic = await get(p.thumb); if (Math.max(pic.width, pic.height) > SIDE) throw new Error('too large'); lot.push({ id, old: p.thumb, no: p.no ?? 0, pic }); } catch { bad.add(id); } });
    if (!lot.length) continue; lot.sort((a, b) => a.no - b.no);
    const { at, width, height } = layOut(lot.map((l) => l.pic)), c = new OffscreenCanvas(width, height), g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, width, height); lot.forEach((l, k) => g.drawImage(l.pic, at[k][0], at[k][1]));
    const blob = await c.convertToBlob({ type: 'image/jpeg', quality: 0.88 }), { id: sheet } = await patient(() => assets.upload(blob));
    let moved = 0;
    try {
      const back = await get(sheet, { cache: 'no-store' }); if (back.width !== width || back.height !== height || lot.some((l, k) => apart(back, at[k], l.pic) > 8)) throw new Error('a sheet did not come back as it was sent'); back.close();
      remembered(lot.map((l) => [l.id, l.old]));
      await few(lot.map((l, k) => ({ ...l, to: `${sheet}#${at[k].join(',')}` })), 4, async ({ id, old, to }) => {
        if (photos.get(id)?.thumb !== old) return; // changed or deleted meanwhile
        await patient(() => db.doc(`photos/${id}`).update({ thumb: to })); moved++; photos.set(id, { ...photos.get(id), thumb: to });
      });
    } catch (e) { if (!moved) await assets.delete(sheet).catch(() => {}); throw e; } finally { for (const l of lot) l.pic.close(); }
    await drop(lot.map((l) => [l.id, l.old])); done += moved; say(done, all.length);
  }
  return { done, bad: bad.size };
}
