// The page may hold 256 MiB in one version, and the models would fill more than that, so pack.mjs squeezes them with gzip under their own names, and leaves their
// largest pictures to the page's store of assets. The artifact's server sends the files as they are; this opens them on the way in, puts the pictures back where they
// were, and asks for the full model in place of a middle one, which the page does not carry. Import it before anything that loads a model.
const plain = window.fetch.bind(window);
let pictures; // by model: [where in the file, how long, the asset's id]. None when run with vite
const list = () => (pictures ??= plain('models/close/pictures.json').then((r) => (r.ok && /json/.test(r.headers.get('content-type') ?? '') ? r.json() : {})).catch(() => { pictures = undefined; throw new Error('no list of pictures'); }));
const picture = async (id, long) => { for (let go = 0; go < 2; go++) { const b = await plain(`/_blob/${id}`).then((r) => (r.ok ? r.arrayBuffer() : null)).catch(() => null); if (b?.byteLength === long) return new Uint8Array(b); } throw new Error(`the stored picture ${id} did not come`); };
// The small models come together, in one file: a page may hold only so many.
let small; const pack = () => (small ??= (async () => {
  const at = await plain('models/close/small.json').then((r) => (r.ok && /json/.test(r.headers.get('content-type') ?? '') ? r.json() : {})); if (!Object.keys(at).length) return () => null;
  const r = await plain('models/close/small.bin'); if (!r.ok) throw new Error('no small models'); const all = await r.blob(); return (f) => at[f] && all.slice(...at[f]);
})().catch((e) => { small = undefined; throw e; }));
// The land's fine squares come four or so together (pack.mjs), and the scanned surfaces from the page's store.
const json = async (url) => { const r = await plain(url); return r.ok && /json/.test(r.headers.get('content-type') ?? '') ? r.json() : null; };
let fine; const fines = new Map();
const tile = async (name) => {
  const at = (await (fine ??= json('scilly/fine.json').catch((e) => { fine = undefined; throw e; })))?.[name]; if (!at) return null; const [file, from, to] = at;
  if (!fines.has(file)) fines.set(file, plain(`scilly/fine/${file}`).then((r) => { if (!r.ok) throw new Error(`${file}: ${r.status}`); return r.blob(); }).catch((e) => { fines.delete(file); throw e; }));
  return new Response((await fines.get(file)).slice(from, to));
};
// For src/scenery/scans.js in world, whose worker cannot come through here: what it is about to ask for, fetched on the page (vite.config.js puts the call in). By address.
window.__scans = async (message) => {
  const urls = message.light ? [message.light.url] : message.names.filter(Boolean).flatMap((n) => [`${message.base}${n}-c.webp`, `${message.base}${n}-s.webp`]);
  const got = await Promise.all(urls.map(async (u) => { const s = __SCANS__[u.split('/').at(-1)]; return s && [u, new Blob([await picture(...s)], { type: 'image/webp' })]; }));
  return { ...message, files: Object.fromEntries(got.filter(Boolean)) };
};
window.fetch = async (what, how) => {
  const from = what.url ?? String(what), square = /scilly\/fine\/(\d+_\d+)\.bin$/.exec(from)?.[1], found = square && (await tile(square)); if (found) return found;
  const to = from.replace(/-mid\.glb$/, '.glb');
  const kept = /models\/close\/[^/]+\.glb$/.test(to) && (await pack())(to.split('/').at(-1));
  const r = kept ? new Response(kept) : await plain(to === from ? what : what.url ? new Request(to, what) : to, how);
  if (!r.ok || !/\.glb$/.test(to)) return r;
  const b = await r.blob(), [x, y] = new Uint8Array(await b.slice(0, 2).arrayBuffer());
  if (x !== 0x1f || y !== 0x8b) return new Response(b); // not squeezed when run with vite
  const open = new Response(b.stream().pipeThrough(new DecompressionStream('gzip'))), gone = (await list())[to.split('/').at(-1)]; if (!gone) return open;
  const all = new Uint8Array(await open.arrayBuffer());
  await Promise.all(gone.map(async ([at, long, id]) => all.set(await picture(id, long), at)));
  return new Response(all);
};
