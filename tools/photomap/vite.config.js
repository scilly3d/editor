// The photo map's page, with the game's own islands in its 3D view.
//   npx vite --config tools/photomap/vite.config.js          to work on it
//   npx vite build --config tools/photomap/vite.config.js    to publish: everything in tools/photomap/dist/
import { cpSync, existsSync, readFileSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig } from 'vite';
import { handOver, inStore, pack, squeeze, together } from './pack.mjs';
import { scilly } from '../../../world/vite.js';
import { MADE } from '../../../world/src/scenery/made/index.js';

const here = import.meta.dirname, root = resolve(here, 'page'), data = resolve(here, '../../../data/public'), outDir = resolve(here, 'dist');

// Which of the models' pictures, and of the scanned surfaces, are in the page's own store of assets (pictures.mjs). Without it they stay in the models, and the page is too large to publish.
const STORED = process.env.STORED ?? '/mnt/project-files/scenery-work/photo-tools/stored.json';

const stored = existsSync(STORED) ? JSON.parse(readFileSync(STORED)) : {}, scans = inStore(resolve(data, 'scenery/scans'), stored); // the models' pictures, and the scanned surfaces
const hand = () => ({ name: 'scans', apply: 'build', transform: (code, id) => handOver(code, id.split('?')[0]) });

export default defineConfig(({ command }) => ({
  root,
  define: { __SCANS__: JSON.stringify(command === 'build' ? scans : {}), __MADE__: JSON.stringify(Object.keys(MADE).map((id) => `w${id}`)) }, // the buildings made by hand, for their grades
  publicDir: false,
  build: { target: 'es2022', outDir, emptyOutDir: true, chunkSizeWarningLimit: 1200 },
  worker: { format: 'es', plugins: () => [hand()] },
  plugins: [scilly({ data: './' }), hand(), { // a page on claude.ai may fetch nothing from elsewhere, so it carries the islands' files with it
    name: 'data', apply: 'build',
    async closeBundle() { // the land, what stands on it, and the boats and things modelled close to: the gigs are not in this view
      for (const f of ['map.json', 'seen.json', 'seen.png']) cpSync(resolve(root, f), resolve(outDir, f));
      for (const d of ['scenery/scans', 'scilly', 'models/close', 'models/animals']) cpSync(resolve(data, d), resolve(outDir, d), { recursive: true }); // public/scenery comes with scilly()
      for (const f in scans) rmSync(resolve(outDir, 'scenery/scans', f));
      pack(resolve(outDir, 'scilly')); together(resolve(outDir, 'scilly')); await squeeze(resolve(outDir, 'models/close'), stored);
    },
  }],
}));
