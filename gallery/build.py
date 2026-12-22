"""Turns the pictures in this folder into the site's gallery. GitHub runs it after every upload (.github/workflows/gallery.yml).
The file name is the caption: "Pumpkin in the snow by Elly.png" becomes "Pumpkin in the snow -by Elly"."""
import json, re, hashlib, sys
from pathlib import Path
from PIL import Image, ImageOps
try:
    import pillow_heif; pillow_heif.register_heif_opener()  # photos straight from an iPhone
except ImportError: pass
here = Path(__file__).parent; web = here / 'web'; web.mkdir(exist_ok=True); lst = here / 'list.json'
KIND = {'.png', '.jpg', '.jpeg', '.webp', '.gif', '.heic', '.heif', '.avif', '.bmp'}
old = json.loads(lst.read_text(encoding='utf8')) if lst.exists() else []
files = {f.name: f for f in here.iterdir() if f.suffix.lower() in KIND}
known = {e['file']: e for e in old if 'file' in e}; made, bad = [], []
def caption(name):
    t = re.sub(r'\s+', ' ', re.sub(r'\.[^.]+$', '', name).replace('_', ' ')).strip(); m = re.match(r'(.+?)[\s,.-]*\bby\s+(.+)$', t, re.I)
    return f'{m[1].strip()} -by {m[2].strip()}' if m else t
for name in sorted(files):
    data = files[name].read_bytes(); mark = hashlib.sha1(data).hexdigest()[:12]
    if name in known and known[name].get('mark') == mark: continue
    try:
        im = ImageOps.exif_transpose(Image.open(files[name])); im = im.convert('RGBA'); bg = Image.new('RGBA', im.size, '#cbb2ea'); bg.alpha_composite(im); im = bg.convert('RGB')
    except Exception as e: bad.append(f'{name}: {e}'); continue
    big = im.copy(); big.thumbnail((2000, 2000), Image.LANCZOS); big.save(web / f'{mark}.webp', quality=88); im.thumbnail((640, 640), Image.LANCZOS); im.save(web / f'{mark}-small.webp', quality=82); c = caption(name)
    e = {'src': f'../gallery/web/{mark}.webp', 'small': f'../gallery/web/{mark}-small.webp', 'w': im.width, 'h': im.height, 'alt': c, 'caption': c, 'file': name, 'mark': mark}
    if name in known: known[name].update(e)
    else: made.append(e)
new = made + [e for e in old if 'file' not in e or e['file'] in files]
keep = {Path(e[k]).name for e in new for k in ('src', 'small')}
for f in web.iterdir():
    if f.name not in keep: f.unlink()
lst.write_text(json.dumps(new, ensure_ascii=False, indent=2) + '\n', encoding='utf8')
print(f'{len(new)} pictures, {len(made)} new'); [print('::warning::Could not read ' + b) for b in bad]
