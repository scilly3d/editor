// Joins the squares of close ground (scilly/close/*.bin) into one file, close.bin, and says in close.json where each is:
// the private pages take only so many files at a time.   node tools/photomap/pack.mjs dist/scilly
import { readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import sharp from 'sharp';

export function pack(dir) {
  const at = {}, parts = []; let n = 0;
  for (const f of readdirSync(join(dir, 'close')).sort()) { const b = readFileSync(join(dir, 'close', f)); at[f.replace('.bin', '')] = [n, n + b.length]; n += b.length; parts.push(b); }
  writeFileSync(join(dir, 'close.bin'), Buffer.concat(parts));
  writeFileSync(join(dir, 'close.json'), JSON.stringify({ ...JSON.parse(readFileSync(join(dir, 'close.json'))), pack: at }));
  rmSync(join(dir, 'close'), { recursive: true });
}
// The land's fine squares (scilly/fine/I_J.bin), up to four neighbours to a file, as they are wanted together. fine.json says where each is: [file, from, to].
export function together(dir) {
  const at = {}, files = new Map(), from = join(dir, 'fine');
  for (const f of readdirSync(from).sort()) {
    const [i, j] = f.replace('.bin', '').split('_').map(Number), to = `by2-${i >> 1}_${j >> 1}.bin`, b = readFileSync(join(from, f)), parts = files.get(to) ?? []; files.set(to, parts);
    const n = parts.reduce((s, p) => s + p.length, 0); at[f.replace('.bin', '')] = [to, n, n + b.length]; parts.push(b); rmSync(join(from, f));
  }
  for (const [f, parts] of files) writeFileSync(join(from, f), Buffer.concat(parts));
  writeFileSync(join(dir, 'fine.json'), JSON.stringify(at));
}
// The scanned surfaces that are to be had from the page's store: by file, [asset's id, how long].
export const inStore = (dir, stored) => Object.fromEntries(readdirSync(dir).filter((f) => f.endsWith('.webp')).map((f) => { const b = readFileSync(join(dir, f)); return [f, [stored[createHash('sha256').update(b).digest('hex')], b.length]]; }).filter(([, [id]]) => id));
// world's scans.js and its worker, changed so that the page fetches what the store holds (page/squeezed.js, __scans) and hands it to the worker. Stops the build if they no longer read as expected.
export function handOver(code, file) {
  const swap = (a, b) => { if (code.split(a).length !== 2) throw new Error(`${file} has changed: pack.mjs (handOver) looks for "${a}"`); code = code.replace(a, () => b); };
  if (/scenery\/scans\.js$/.test(file)) swap('w.postMessage(message);', 'globalThis.__scans(message).then((m) => w.postMessage(m)).catch((e) => { w.terminate(); no(e); });');
  else if (/scenery\/scans-worker\.js$/.test(file)) {
    swap('const r = await fetch(url);', 'const given = handed[url], r = given ? new Response(given) : await fetch(url);'); swap('light: small } }) => {', 'light: small, files } }) => { handed = files ?? {};');
    code = `let handed = {};\n${code}`;
  } else return null;
  return code;
}
// A model with its big pictures made smaller. Shine (roughness and metal, 2048 and up) at half its size, as it hardly shows. (smartSubsample, or roughness and metal bleed into
// each other.) Colours of 4096 keep their size and are packed harder, to about two thirds of the bytes and 1 to 2 of 255 off on average. The rest, bumps too, stay as they are.
// Everything keeps its place in the file: a smaller picture leaves a run of zeros behind it, which gzip takes out.
export async function lighter(b) {
  const len = b.readUInt32LE(12), j = JSON.parse(b.toString('utf8', 20, 20 + len)), at = 20 + len + 8, out = Buffer.from(b), done = new Set();
  const source = (x) => x && (j.textures[x.index].extensions?.EXT_texture_webp?.source ?? j.textures[x.index].source);
  const colours = new Set(j.materials?.map((m) => source(m.pbrMetallicRoughness?.baseColorTexture))), bumps = new Set(j.materials?.map((m) => source(m.normalTexture)));
  const shrink = async (n, least, how) => {
    if (n === undefined || done.has(n) || bumps.has(n)) return; done.add(n);
    const v = j.bufferViews[j.images[n].bufferView], from = at + (v.byteOffset ?? 0), was = b.subarray(from, from + v.byteLength), { width, height } = await sharp(was).metadata(); if (width < least) return;
    const now = await how(sharp(was), width, height).toBuffer(); if (now.length >= was.length) return;
    out.fill(0, from, from + v.byteLength); now.copy(out, from); v.byteLength = now.length;
  };
  for (const m of j.materials ?? []) {
    const shine = source(m.pbrMetallicRoughness?.metallicRoughnessTexture);
    await shrink(source(m.pbrMetallicRoughness?.baseColorTexture), 4096, (p) => p.webp({ quality: 75, effort: 5 }));
    if (!colours.has(shine)) await shrink(shine, 2048, (p, w, h) => p.resize(w / 2, h / 2).webp({ quality: 84, effort: 5, smartSubsample: true }));
  }
  const text = Buffer.from(JSON.stringify(j)); if (text.length > len) return b; // the sizes only get shorter, so what is said about them fits where it was
  out.fill(0x20, 20, 20 + len); text.copy(out, 20); return out;
}
// The pictures in a model that are to be had from the page's store of assets, which has room of its own, taken out: `stored` gives an asset's id by the sha256 of its bytes.
// Each leaves a run of zeros. Returns the file and [where in the file, how long, id] for each, by which page/squeezed.js puts them back.
export function lift(b, stored) {
  const len = b.readUInt32LE(12), j = JSON.parse(b.toString('utf8', 20, 20 + len)), at = 20 + len + 8, out = Buffer.from(b), gone = [];
  for (const i of j.images ?? []) {
    const v = j.bufferViews[i.bufferView]; if (!v) continue; const from = at + (v.byteOffset ?? 0), id = stored[createHash('sha256').update(b.subarray(from, from + v.byteLength)).digest('hex')];
    if (id && !gone.some((g) => g[0] === from)) { out.fill(0, from, from + v.byteLength); gone.push([from, v.byteLength, id]); }
  }
  return [out, gone];
}
// Makes the models in a folder fit the page: leaves out the middle versions, which are the full ones with smaller pictures, and squeezes the rest, keeping
// their names. page/squeezed.js opens them again, and gives the full one where a middle one is asked for.
// The small ones go together in small.bin, as the page may hold no more than 512 files; small.json says where each is.
export async function squeeze(dir, stored = {}, small = 60000) {
  const pictures = {}, all = new Set(readdirSync(dir)), todo = [...all].filter((f) => f.endsWith('.glb'));
  const one = async () => {
    for (let f; (f = todo.pop());) {
      if (f.endsWith('-mid.glb') && all.has(f.replace('-mid.glb', '.glb'))) rmSync(join(dir, f));
      else { const [b, gone] = lift(await lighter(readFileSync(join(dir, f))), stored); if (gone.length) pictures[f] = gone; writeFileSync(join(dir, f), gzipSync(b, { level: 9 })); }
    }
  };
  await Promise.all([one(), one(), one(), one()]);
  writeFileSync(join(dir, 'pictures.json'), JSON.stringify(Object.fromEntries(Object.entries(pictures).sort(([x], [y]) => (x < y ? -1 : 1)))));
  const at = {}, parts = []; let n = 0;
  for (const f of readdirSync(dir).filter((g) => g.endsWith('.glb')).sort()) { const b = readFileSync(join(dir, f)); if (b.length >= small) continue; at[f] = [n, n + b.length]; n += b.length; parts.push(b); rmSync(join(dir, f)); }
  writeFileSync(join(dir, 'small.bin'), Buffer.concat(parts)); writeFileSync(join(dir, 'small.json'), JSON.stringify(at));
}
if (process.argv[1] === import.meta.filename) pack(process.argv[2]);
