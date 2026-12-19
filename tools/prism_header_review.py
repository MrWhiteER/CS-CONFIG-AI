"""Decode Step 8 renders and make header/full-screen review sheets."""
from pathlib import Path
import json
from PIL import Image, ImageDraw, ImageFont

out = Path(__file__).resolve().parents[1] / 'docs/redesign/liquid-glass/build'
files = sorted(p for p in out.glob('step8-*.png') if p.stem.endswith(('-dark', '-day')))
font = ImageFont.truetype('C:/Windows/Fonts/segoeui.ttf', 17)
decoded, sheets = [], []
for file in files:
    with Image.open(file) as original:
        original.load()
        assert original.size == (2880, 320 if '-header-' in file.stem else 1800), file.name
        decoded.append({'file': file.name, 'size': list(original.size), 'decoded': True})
full = [p for p in files if '-header-' not in p.stem]
for start in range(0, len(full), 6):
    sheet = Image.new('RGB', (1920, 1890), '#151822')
    draw = ImageDraw.Draw(sheet)
    for i, file in enumerate(full[start:start + 6]):
        with Image.open(file) as original:
            preview = original.convert('RGB').resize((960, 600), Image.Resampling.LANCZOS)
        x, y = i % 2 * 960, i // 2 * 630
        sheet.paste(preview, (x, y))
        draw.text((x + 10, y + 603), file.stem, font=font, fill='#f3f3f3')
    name = f'step8-review-{start // 6 + 1:02}.png'
    sheet.save(out / name)
    sheets.append(name)
headers = [out / f'step8-header-{state}-{theme}.png' for theme in ('dark', 'day') for state in ('before', 'after', '760', '1100')]
headers += [p for p in files if '-header-' in p.stem and p not in headers]
for start in range(0, len(headers), 8):
    sheet = Image.new('RGB', (1920, 1944), '#151822')
    draw = ImageDraw.Draw(sheet)
    for i, file in enumerate(headers[start:start + 8]):
        with Image.open(file) as original:
            preview = original.convert('RGB').resize((1920, 213), Image.Resampling.LANCZOS)
        y = i * 243
        sheet.paste(preview, (0, y))
        draw.text((10, y + 214), file.stem, font=font, fill='#f3f3f3')
    name = f'step8-review-headers-{start // 8 + 1:02}.png'
    sheet.save(out / name)
    sheets.append(name)
(out / 'step8-decoded.json').write_text(json.dumps({'images': decoded, 'sheets': sheets}, indent=2), encoding='utf-8')
print(json.dumps({'fully_decoded': len(decoded), 'sheets': len(sheets)}))
