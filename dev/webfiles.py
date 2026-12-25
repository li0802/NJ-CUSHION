"""The files deliberately included in the site. No asset folder listing."""
from pathlib import Path
import json
ROOT=Path(__file__).resolve().parents[1]
def files():
    paths=[ROOT/'index.html',ROOT/'style.css',ROOT/'manifest.json']
    for pattern in ('scripts/*.js','art/*.png','art/sfx/*.wav','art/*.woff2','art/*license.txt','game-assets/sprites/*.png','game-assets/notes/*.png','game-assets/animated/*单人像素.gif','game-assets/animated/*飞行-无字.gif'):
        paths.extend(sorted(ROOT.glob(pattern)))
    songs=json.loads((ROOT/'scripts'/'songs.js').read_text(encoding='utf-8').split('=',1)[1].strip().rstrip(';'))
    for s in songs:paths.append(ROOT/s['path'])
    for p in paths:
        if not p.resolve().is_relative_to(ROOT) or not p.is_file():
            raise ValueError(p.name)
    return {p.relative_to(ROOT).as_posix():p for p in paths}
if __name__=='__main__':
    from zipfile import ZipFile, ZIP_DEFLATED, ZIP_STORED
    with ZipFile(ROOT/'NJ-CUSHION-web.zip','w') as z:
        for name,p in files().items():
            z.write(p,name,compress_type=ZIP_DEFLATED if p.suffix in ['.js','.css','.html','.txt'] else ZIP_STORED)
    print('Static site packaged.')
