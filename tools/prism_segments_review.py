"""Decode the Step 10 captures and assemble legible review sheets."""
from pathlib import Path
import json
import sys
from PIL import Image, ImageDraw, ImageFont

out = Path(__file__).resolve().parents[1] / 'docs/redesign/liquid-glass/build'
result = json.loads((out / (sys.argv[1] if len(sys.argv) > 1 else 'step10-checks.json')).read_text(encoding='utf-8'))
font = ImageFont.truetype('C:/Windows/Fonts/segoeui.ttf', 17)
decoded, sheets = [], []
for name in result['screenshots']:
    with Image.open(out / name) as image:
        image.load()
        assert image.size == ((568, 136) if '-picker-' in name else (2880, 1800)), name
        decoded.append({'file': name, 'size': list(image.size), 'decoded': True})
full = [name for name in result['screenshots'] if '-picker-' not in name]
for start in range(0, len(full), 6):
    sheet = Image.new('RGB', (1920, 1890), '#151822')
    draw = ImageDraw.Draw(sheet)
    for i, name in enumerate(full[start:start + 6]):
        with Image.open(out / name) as original:
            preview = original.convert('RGB').resize((960, 600), Image.Resampling.LANCZOS)
        x, y = i % 2 * 960, i // 2 * 630
        sheet.paste(preview, (x, y))
        draw.text((x + 10, y + 603), name, font=font, fill='#f3f3f3')
    name = f'step10-review-{start // 6 + 1:02}.png'
    sheet.save(out / name)
    sheets.append(name)
(out / 'step10-decoded.json').write_text(json.dumps({'images': decoded, 'sheets': sheets}, indent=2), encoding='utf-8')
print(json.dumps({'fully_decoded': len(decoded), 'sheets': len(sheets)}))
