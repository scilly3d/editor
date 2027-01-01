#!/usr/bin/env python3
"""The small pictures of photos to be added, 25 to a sheet, as the page's store holds 5,000 files and no more (docs/photo-map.md, "Room").

  sheets.py OUTDIR PHOTO...         writes OUTDIR/sheet0.jpg and so on, and OUTDIR/sheets.json: by photo, [sheet, "x,y,w,h"]

Upload the sheets (upload_asset). A photo's `thumb` is then the sheet's id, "#", and the place: "6832842c...#364,0,360,240". Upload each photo itself as before, for its `asset`.
Leave out photos with `keep_until`: a sheet would keep their small pictures after the photo is deleted. Needs Pillow."""
import json
import os
import sys

from PIL import Image, ImageOps

SIDE, GAP, EACH, ACROSS = 360, 4, 25, 5  # pixels: the longest side, as the page makes them, and between two


def small(path):
    with Image.open(path) as i:
        i = ImageOps.exif_transpose(i).convert('RGBA')
        flat = Image.new('RGB', i.size, 'white')
        flat.paste(i, mask=i.getchannel('A'))
    flat.thumbnail((SIDE, SIDE), Image.LANCZOS)
    return flat


def sheets(paths, out):
    at = {}
    os.makedirs(out, exist_ok=True)
    for n in range(0, len(paths), EACH):
        few = [(p, small(p)) for p in paths[n:n + EACH]]
        rows = [few[k:k + ACROSS] for k in range(0, len(few), ACROSS)]
        tall = [max(i.height for _, i in r) for r in rows]
        sheet = Image.new('RGB', (max(sum(i.width + GAP for _, i in r) for r in rows), sum(tall) + GAP * len(rows)), 'white')
        y = 0
        for r, h in zip(rows, tall):
            x = 0
            for p, i in r:
                sheet.paste(i, (x, y))
                at[p] = [f'sheet{n // EACH}.jpg', f'{x},{y},{i.width},{i.height}']
                x += i.width + GAP
            y += h + GAP
        sheet.save(os.path.join(out, f'sheet{n // EACH}.jpg'), quality=84, optimize=True)
    with open(os.path.join(out, 'sheets.json'), 'w') as f:
        json.dump(at, f, indent=1)
    return at


if __name__ == '__main__':
    if len(sys.argv) < 3:
        sys.exit(__doc__)
    done = sheets(sys.argv[2:], sys.argv[1])
    print(len(done), 'small pictures on', len({s for s, _ in done.values()}), 'sheets')
