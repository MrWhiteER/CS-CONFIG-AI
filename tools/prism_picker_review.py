"""Fully decode step-11 PNGs and build contact sheets for visual inspection."""
from pathlib import Path
import json
from PIL import Image, ImageDraw, ImageFont

out = Path(__file__).resolve().parents[1] / 'docs/redesign/liquid-glass/build'
result = json.loads((out / 'step11-checks.json').read_text(encoding='utf-8'))
font = ImageFont.truetype('C:/Windows/Fonts/segoeui.ttf', 17)
decoded, sheets = [], []
for name in result['screenshots']:
    with Image.open(out / name) as image:
        image.load()
        crop = name.startswith(('step11-picker-collapsed-', 'step11-picker-expanded-', 'step11-picker-opening-', 'step11-picker-closing-'))
        assert image.size == ((600, 160) if crop else (2880, 1800)), name
        decoded.append({'file': name, 'size': list(image.size), 'decoded': True})
full = [n for n in result['screenshots'] if not n.startswith(('step11-picker-collapsed-', 'step11-picker-expanded-', 'step11-picker-opening-', 'step11-picker-closing-'))]
for start in range(0, len(full), 6):
    sheet = Image.new('RGB', (1920, 1890), '#151822')
    draw = ImageDraw.Draw(sheet)
    for i, name in enumerate(full[start:start + 6]):
        with Image.open(out / name) as original:
            preview = original.convert('RGB').resize((960, 600), Image.Resampling.LANCZOS)
        x, y = i % 2 * 960, i // 2 * 630
        sheet.paste(preview, (x, y))
        draw.text((x + 10, y + 603), name, font=font, fill='#f3f3f3')
    name = f'step11-review-{start // 6 + 1:02}.png'
    sheet.save(out / name)
    sheets.append(name)
(out / 'step11-decoded.json').write_text(json.dumps({'images': decoded, 'sheets': sheets}, indent=2), encoding='utf-8')
print(json.dumps({'fully_decoded': len(decoded), 'sheets': sheets}))
