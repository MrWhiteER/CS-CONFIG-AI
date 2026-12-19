"""Decode every Step 9 render and generate contact sheets for visual inspection."""
from pathlib import Path
import json
from PIL import Image, ImageDraw, ImageFont

out = Path(__file__).resolve().parents[1] / 'docs/redesign/liquid-glass/build'
files = sorted(p for p in out.glob('step9-*.png') if p.stem.endswith(('-dark', '-day')))
font = ImageFont.truetype('C:/Windows/Fonts/segoeui.ttf', 17)
decoded, sheets = [], []
for file in files:
    with Image.open(file) as original:
        original.load()
        assert original.size == (2880, 960 if '-crop-' in file.stem else 1800), file.name
        decoded.append({'file': file.name, 'size': list(original.size), 'decoded': True})
full = [p for p in files if '-crop-' not in p.stem]
for start in range(0, len(full), 6):
    sheet = Image.new('RGB', (1920, 1890), '#151822')
    draw = ImageDraw.Draw(sheet)
    for i, file in enumerate(full[start:start + 6]):
        with Image.open(file) as original:
            preview = original.convert('RGB').resize((960, 600), Image.Resampling.LANCZOS)
        x, y = i % 2 * 960, i // 2 * 630
        sheet.paste(preview, (x, y))
        draw.text((x + 10, y + 603), file.stem, font=font, fill='#f3f3f3')
    name = f'step9-review-{start // 6 + 1:02}.png'
    sheet.save(out / name)
    sheets.append(name)
for i, palette in enumerate(('dark', 'day')):
    sheet = Image.new('RGB', (1920, 1360), '#151822')
    draw = ImageDraw.Draw(sheet)
    for j, state in enumerate(('before', 'after')):
        file = out / f'step9-play-{state}-crop-{palette}.png'
        with Image.open(file) as original:
            preview = original.convert('RGB').resize((1920, 640), Image.Resampling.LANCZOS)
        # One before/after sheet per palette keeps the gap legible.
        sheet.paste(preview, (0, j * 680))
        draw.text((10, j * 680 + 643), file.stem, font=font, fill='#f3f3f3')
    name = f'step9-review-gap-{palette}-sheet.png'
    sheet.save(out / name)
    sheets.append(name)
(out / 'step9-decoded.json').write_text(json.dumps({'images': decoded, 'sheets': sheets}, indent=2), encoding='utf-8')
print(json.dumps({'fully_decoded': len(decoded), 'sheets': len(sheets)}))
