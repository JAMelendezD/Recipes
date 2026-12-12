"""Build a standalone reader from this cookbook's LaTeX macros and print PDF."""
import hashlib
import json
from pathlib import Path
import re
import shutil
import subprocess
import sys
from tempfile import TemporaryDirectory

from PIL import Image, ImageOps

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent


def source(path):
    return re.sub(r'(?<!\\)%.*', '', path.read_text(encoding='utf-8'))


def argument(text, start):
    """Read a balanced LaTeX argument, including nested units and emphasis."""
    start = text.index('{', start)
    depth = 1
    for i in range(start + 1, len(text)):
        if text[i] == '{':
            depth += 1
        elif text[i] == '}':
            depth -= 1
            if not depth:
                return text[start + 1:i], i + 1
    raise ValueError(f'Unclosed argument near {text[start:start + 50]}')


def field(text, name):
    match = re.search(r'\\' + name + r'\s*\{', text)
    return argument(text, match.end() - 1)[0].strip() if match else ''


def plain(text):
    text = re.sub(r'\\unit(?:\[([^\]]+)\]|\{([^}]+)\})\{([^}]+)\}',
                  lambda m: (m[1] or m[2]) + ' ' + m[3], text)
    text = re.sub(r'\\(?:textbf|emph|textit)\{([^{}]+)\}', r'\1', text)
    text = re.sub(r'\\textdegree\s*', '°', text)
    text = re.sub(r'\\(oe|OE)\s*', lambda m: 'œ' if m[1] == 'oe' else 'Œ', text)
    text = text.replace(r'$\thicksim$', '—').replace('~', ' ')
    text = re.sub(r'\\([%&#_$])', r'\1', text)
    return ' '.join(text.split())


def inside(folder, name):
    path = (folder / name).resolve()
    if not path.is_relative_to(folder):
        raise ValueError(f'Unexpected path {name}')
    return path


def recipes(out):
    category = ''
    photo_count = 0
    for kind, value in re.findall(r'\\(chapter|input)\{([^}]+)\}', source(ROOT / 'OCR.tex')):
        if kind == 'chapter':
            category = plain(value)
            continue
        if not value.startswith('Recipes/'):
            continue
        key = value.removeprefix('Recipes/').removesuffix('.tex')
        text = source(inside(ROOT / 'Recipes', key + '.tex'))
        times = []
        for name, label in [('preptime', 'Prep'), ('cooktime', 'Cook'), ('baketime', 'Bake'),
                            ('cooltime', 'Chill'), ('people', 'Serves'), ('robot', 'Mixer')]:
            if raw := field(text, name):
                times.append([label, plain(raw)])
        ingredients, cursor = argument(text, text.index(r'\recipe') + len(r'\recipe'))
        method, _ = argument(text, cursor)
        rows = []
        for row in ingredients.split(r'\\'):
            if row.strip():
                parts = re.split(r'(?<!\\)&', row, maxsplit=1)
                amount, item = parts if len(parts) == 2 else ('', row)
                rows.append([plain(amount), plain(item)])
        steps = [plain(s) for s in re.split(r'\\item\b', method) if s.strip()]
        photo = field(text, 'photo')
        image = ''
        if photo:
            photo_count += 1
            image = f'dish-{photo_count}.webp'
            with Image.open(inside(ROOT / 'Pictures', photo)) as original:
                picture = ImageOps.exif_transpose(original)
                picture.thumbnail((1500, 1500))
                picture.save(out / image, quality=89)
        yield dict(id=key, title=plain(field(text, 'recette')), category=category,
                   times=times, ingredients=rows, steps=steps, note=plain(field(text, 'info')),
                   image=image)


def build(out):
    if out.exists() and any(out.iterdir()):
        sys.exit('Choose an empty output directory to avoid overwriting files.')
    out.mkdir(parents=True, exist_ok=True)
    for file in ('index.html', 'reader.css', 'reader.js', 'shopping.js', 'tomato.svg', 'manifest.webmanifest'):
        shutil.copyfile(HERE / file, out / file)
    shutil.copytree(HERE / 'icons', out / 'icons')
    dishes = list(recipes(out))
    if not dishes:
        sys.exit('No recipe inputs found in OCR.tex')
    # Render the committed print edition separately. No TeX installation required.
    pdf = ROOT / 'OCR.pdf'
    shutil.copyfile(pdf, out / 'OCR.pdf')
    with TemporaryDirectory() as tmp:
        subprocess.run(['pdftoppm', '-scale-to', '1600', '-jpeg', '-jpegopt', 'quality=89',
                        str(pdf), str(Path(tmp) / 'page')], check=True)
        pages = list(Path(tmp).glob('page-*.jpg'))
        for page in pages:
            number = int(page.stem.split('-')[-1])
            shutil.copyfile(page, out / f'page-{number}.jpg')
    data = json.dumps(dict(recipes=dishes, pages=len(pages)), ensure_ascii=False)
    (out / 'book.js').write_text(f'const cookbook = {data};\n', encoding='utf-8')
    assets = sorted(p for p in out.rglob('*') if p.is_file())
    core = [p.relative_to(out).as_posix() for p in assets
            if p.name == 'page-1.jpg' or p.suffix not in ('.jpg', '.pdf')]
    worker = (HERE / 'sw.js').read_text(encoding='utf-8')
    digest = hashlib.sha256(worker.encode())
    for path in assets:
        digest.update(path.relative_to(out).as_posix().encode())
        digest.update(path.read_bytes())
    version = digest.hexdigest()[:16]
    (out / 'sw.js').write_text(f'const version = "{version}", core = {json.dumps(core)};\n' + worker,
                               encoding='utf-8')
    print(f'Built {len(dishes)} recipes and {len(pages)} print pages in {out}')


if __name__ == '__main__':
    if len(sys.argv) != 2:
        sys.exit('Usage: python3 website/build.py EMPTY_OUTPUT_DIRECTORY')
    build(Path(sys.argv[1]).resolve())
