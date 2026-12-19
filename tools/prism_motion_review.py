"""Fully decode the step-5 captures and prepare labeled review contact sheets."""
from pathlib import Path
import json
from PIL import Image, ImageDraw, ImageFont

root = Path(__file__).resolve().parents[1]
out = root / "docs/redesign/liquid-glass/build"
files = sorted(p for p in out.glob("step5-*.png") if p.stem.endswith(("-dark", "-day")))
font = ImageFont.truetype("C:/Windows/Fonts/segoeui.ttf", 17)
decoded = []
sheets = []
for start in range(0, len(files), 9):
    batch = files[start:start + 9]
    sheet = Image.new("RGB", (1920, 3 * 430), "#151822")
    draw = ImageDraw.Draw(sheet)
    for i, file in enumerate(batch):
        with Image.open(file) as original:
            original.load()
            assert original.size == (2880, 1800), (file.name, original.size)
            decoded.append({"file": file.name, "size": list(original.size), "decoded": True})
            preview = original.convert("RGB").resize((640, 400), Image.Resampling.LANCZOS)
        x, y = (i % 3) * 640, (i // 3) * 430
        sheet.paste(preview, (x, y))
        draw.text((x + 10, y + 403), file.stem, font=font, fill="#f3f3f3")
    name = f"step5-review-{start // 9 + 1:02}.png"
    sheet.save(out / name)
    sheets.append(name)
(out / "step5-decoded.json").write_text(json.dumps({"images": decoded, "sheets": sheets}, indent=2), encoding="utf-8")
def detail_sheets(names, prefix):
    for start in range(0, len(names), 9):
        batch = names[start:start + 9]
        sheet = Image.new("RGB", (1920, ((len(batch) + 2) // 3) * 430), "#151822")
        draw = ImageDraw.Draw(sheet)
        for i, name in enumerate(batch):
            with Image.open(out / name) as original:
                preview = original.convert("RGB").resize((640, 400), Image.Resampling.LANCZOS)
            x, y = (i % 3) * 640, (i // 3) * 430
            sheet.paste(preview, (x, y))
            draw.text((x + 10, y + 403), Path(name).stem, font=font, fill="#f3f3f3")
        sheet.save(out / f"{prefix}-{start // 9 + 1:02}.png")

refresh = out / "step5-refresh-checks.json"
if refresh.exists():
    detail_sheets(json.loads(refresh.read_text(encoding="utf-8"))["screenshots"], "step5-refresh-review")
detail_sheets([f"step5-motion-{at}-dark.png" for at in (0, 35, 70, 110, 160, 260)], "step5-motion-review")
print(json.dumps({"fully_decoded": len(decoded), "contact_sheets": sheets}))
