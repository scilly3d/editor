# editor

The photo map: a page for matching photographs of the Isles of Scilly to the buildings in the 3D islands. Photographs are laid over the 3D view until the two agree, then used to model what they show.

The page is private, and is published by hand as a Claude artifact. The photographs, their names and the notes on them are kept in that page's own store. **None of them goes in this repository, which is public.**
Only the outcome is here: which building is where in which photograph, by number.

## Working on it

```bash
git clone https://github.com/scilly3d/editor && cd editor
npm install      # also fetches world and data, about 700 MB, and puts them beside this folder
npm run dev      # the page, at http://localhost:5173
npm test
npm run build    # what is published, in tools/photomap/dist/
```

After `npm install SOMETHING`, run `npm run setup`, as npm takes the links to the other repositories away.

| Part | What | Read |
|---|---|---|
| `tools/photomap/page/` | the page: map, photographs, comments, reviews, and the 3D view from [world](https://github.com/scilly3d/world) | [photo-map.md](docs/photo-map.md) |
| `tools/photomap/` | lining a photograph up, working out what each one covers, and packing the page | [photo-map.md](docs/photo-map.md) |
| `tools/api-worker/` | runs photo jobs through the Claude API | [api-worker.md](docs/api-worker.md) |
| `docs/photos-wanted.md` | the photographs still wanted, by place | [photos-wanted.md](docs/photos-wanted.md) |

The Python tools need `numpy`, `scipy`, `Pillow`, `rasterio`, `shapely` and `contourpy`. They read and write `../world` and `../data`. Paths in the docs that begin `src/`, `public/` or `tools/scenery/` are in world.

Every pull request is tested and built. Nothing is published by a merge.

## Licence

The code is under the [MIT licence](LICENSE). The names and outlines of buildings and roads are from OpenStreetMap, © OpenStreetMap contributors, ODbL.
