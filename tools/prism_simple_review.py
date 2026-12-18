"""Fully decode step-6 screens and make labeled review contact sheets."""
from pathlib import Path
import json
from PIL import Image, ImageDraw, ImageFont

root = Path(__file__).resolve().parents[1]
out = root / "docs/redesign/liquid-glass/build"
files = sorted(p for p in out.glob("step6-*.png") if p.stem.endswith(("-dark", "-day")))
font = ImageFont.truetype("C:/Windows/Fonts/segoeui.ttf", 17)
decoded, sheets = [], []
for start in range(0, len(files), 6):
    batch = files[start:start + 6]
    sheet = Image.new("RGB", (1920, 2 * 630), "#151822")
    draw = ImageDraw.Draw(sheet)
    for i, file in enumerate(batch):
        with Image.open(file) as original:
            original.load()
            assert original.size == (2880, 1800), (file.name, original.size)
            decoded.append({"file": file.name, "size": list(original.size), "decoded": True})
            preview = original.convert("RGB").resize((960, 600), Image.Resampling.LANCZOS)
        x, y = (i % 2) * 960, (i // 2) * 630
        # Three rows retain enough detail to review the five preview scenes.
        if y + 630 > sheet.height:
            expanded = Image.new("RGB", (1920, y + 630), "#151822")
            expanded.paste(sheet, (0, 0))
            sheet, draw = expanded, ImageDraw.Draw(expanded)
        sheet.paste(preview, (x, y))
        draw.text((x + 10, y + 603), file.stem, font=font, fill="#f3f3f3")
    name = f"step6-review-{start // 6 + 1:02}.png"
    sheet.save(out / name)
    sheets.append(name)
(out / "step6-decoded.json").write_text(json.dumps({"images": decoded, "sheets": sheets}, indent=2), encoding="utf-8")
print(json.dumps({"fully_decoded": len(decoded), "contact_sheets": sheets}))
