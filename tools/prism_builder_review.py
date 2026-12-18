"""Decode step-7 screenshots and collate review sheets; no Python tests."""
from pathlib import Path
import json
from PIL import Image, ImageDraw, ImageFont

out = Path(__file__).resolve().parents[1] / 'docs/redesign/liquid-glass/build'
files = sorted(p for p in out.glob('step7-*.png') if p.stem.endswith(('-dark', '-day')))
font = ImageFont.truetype('C:/Windows/Fonts/segoeui.ttf', 17)
decoded, sheets = [], []
for start in range(0, len(files), 6):
    sheet = Image.new('RGB', (1920, 1890), '#151822')
    draw = ImageDraw.Draw(sheet)
    for i, file in enumerate(files[start:start + 6]):
        with Image.open(file) as original:
            original.load()
            assert original.size == (2880, 1800), file.name
            decoded.append({'file': file.name, 'size': list(original.size), 'decoded': True})
            preview = original.convert('RGB').resize((960, 600), Image.Resampling.LANCZOS)
        x, y = i % 2 * 960, i // 2 * 630
        sheet.paste(preview, (x, y))
        draw.text((x + 10, y + 603), file.stem, font=font, fill='#f3f3f3')
    name = f'step7-review-{start // 6 + 1:02}.png'
    sheet.save(out / name)
    sheets.append(name)
# Character crops provide an unscaled view of every pose and its controls.
for theme in ('dark', 'day'):
    poses = [p for p in files if p.stem.startswith('step7-builder-') and p.stem.endswith('-' + theme) and not any(s in p.stem for s in ('debugger', 'tooltip'))]
    for start in range(0, len(poses), 8):
        sheet = Image.new('RGB', (1600, 1500), '#151822')
        draw = ImageDraw.Draw(sheet)
        for i, file in enumerate(poses[start:start + 8]):
            with Image.open(file) as original:
                crop = original.crop((1930, 620, 2765, 1515)).convert('RGB')
                crop.thumbnail((395, 700), Image.Resampling.LANCZOS)
            x, y = i % 4 * 400, i // 4 * 750
            sheet.paste(crop, (x, y))
            draw.text((x + 5, y + 710), file.stem.replace('step7-builder-', ''), font=font, fill='#f3f3f3')
        name = f'step7-review-poses-{theme}-{start // 8 + 1:02}.png'
        sheet.save(out / name)
        sheets.append(name)
(out / 'step7-decoded.json').write_text(json.dumps({'images': decoded, 'sheets': sheets}, indent=2), encoding='utf-8')
print(json.dumps({'fully_decoded': len(decoded), 'sheets': len(sheets)}))
