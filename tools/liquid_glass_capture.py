"""Render the isolated Step 1 concepts over the real cs2cfg/web/index.html.

Run: python tools/liquid_glass_capture.py
Needs: Python 3.12, playwright (pip install playwright), installed Edge or Chrome.
No npm packages, backend calls, game launch, or user-config writes.
--serve starts only the read-only concept server on 127.0.0.1:8823.
Optional dependency-free capture: node tools/liquid_glass_capture.cjs
with this server running. The production app is never modified.
"""
from __future__ import annotations

import argparse
import json
import mimetypes
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import re
import threading
from urllib.parse import unquote, urlsplit

ROOT = Path(__file__).resolve().parents[1]
WEB = ROOT / 'cs2cfg/web'
CONCEPTS = ROOT / 'docs/redesign/liquid-glass/concepts'
PREVIEW = ROOT / 'docs/redesign/liquid-glass/preview'
NAMES = ('tide', 'prism', 'lens')


def runtime() -> str:
    source = (WEB / 'index.html').read_text(encoding='utf-8')
    fixture = (ROOT / 'tests/stats_merge_browser.js').read_text(encoding='utf-8').split('async function choose(')[0]
    handlers = source[source.index('let demoData = null;'):source.index('/* Crosshair X.', source.index('let demoData = null;'))]
    return '\n'.join(('function renderAccountsDock() {}', fixture,
                      (WEB / 'assets/faceit/dashboard.js').read_text(encoding='utf-8'), handlers,
                      (CONCEPTS / 'shared/concept.js').read_text(encoding='utf-8')))


def layered_index() -> str:
    source = (WEB / 'index.html').read_text(encoding='utf-8')
    # Disable the live backend bootstrap, as the repository's existing browser
    # harness does. Retain the actual DOM, styles, assets and Stats renderer.
    source = re.sub(r'<script\b[^>]*>[\s\S]*?</script>', '', source, flags=re.I)
    styles = '\n'.join(f'<link rel="stylesheet" href="/__concept/{name}/concept.css">'
                       for name in ('shared', *NAMES))
    source = source.replace('</head>', styles + '</head>')
    return source.replace('</body>', '<script src="/__preview-runtime.js"></script></body>')


class Handler(BaseHTTPRequestHandler):
    def handle(self):
        try:
            super().handle()
        except (ConnectionResetError, BrokenPipeError):
            # Navigating between captures can cancel an in-progress image or
            # speculative connection. This is not a failed render.
            pass

    def do_GET(self):
        path = unquote(urlsplit(self.path).path)
        if path in ('/', '/index.html'):
            data, mime = layered_index().encode(), 'text/html; charset=utf-8'
        elif path == '/__preview-runtime.js':
            data, mime = runtime().encode(), 'text/javascript; charset=utf-8'
        elif path.startswith('/api/'):
            self.send_error(403, 'Concept server never calls the backend')
            return
        elif path.startswith('/mode-icon/'):
            data, mime = b'<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>', 'image/svg+xml'
        else:
            base, part = (CONCEPTS, path.removeprefix('/__concept/')) if path.startswith('/__concept/') else (WEB, path.lstrip('/'))
            candidate = (base / part).resolve()
            if not candidate.is_relative_to(base.resolve()) or not candidate.is_file():
                self.send_error(404)
                return
            data = candidate.read_bytes()
            mime = mimetypes.guess_type(candidate.name)[0] or 'application/octet-stream'
            if candidate.suffix == '.js':
                mime = 'text/javascript; charset=utf-8'
        self.send_response(200)
        self.send_header('Content-Type', mime)
        self.send_header('Content-Length', str(len(data)))
        self.send_header('Cache-Control', 'no-store')
        self.end_headers()
        self.wfile.write(data)

    def log_message(self, *_):
        pass


def browser_path() -> str:
    for path in (r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe',
                 r'C:\Program Files\Google\Chrome\Application\chrome.exe'):
        if Path(path).is_file():
            return path
    raise RuntimeError('Set up Edge or Chrome before capturing.')


def capture(port: int):
    try:
        from playwright.sync_api import sync_playwright
    except ImportError as exc:
        raise SystemExit('Playwright is missing. Run: pip install playwright; then rerun this script. '
                         'Or run --serve and use node tools/liquid_glass_capture.cjs.') from exc
    PREVIEW.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=browser_path(), headless=True)
        page = browser.new_page(viewport={'width': 1440, 'height': 900}, device_scale_factor=2)
        errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))
        for name in NAMES:
            for screen in ('play', 'stats', 'advanced'):
                for theme in ('dark', 'day'):
                    page.goto(f'http://127.0.0.1:{port}/?concept={name}&screen={screen}&theme={theme}')
                    page.wait_for_function('document.documentElement.dataset.conceptReady === "true"')
                    page.evaluate('LiquidGlass.ready()')
                    page.wait_for_timeout(650)
                    page.screenshot(path=str(PREVIEW / f'{name}-{screen}-{theme}.png'))
            page.goto(f'http://127.0.0.1:{port}/?concept={name}&screen=play&theme=dark')
            page.wait_for_function('!!window.LiquidGlass')
            page.evaluate('LiquidGlass.ready()')
            page.wait_for_timeout(200)
            frames = []
            box = page.locator('.lg-main-nav').bounding_box()
            box = {'x': box['x']-8, 'y': box['y']-8, 'width': box['width']+16, 'height': box['height']+16}
            page.evaluate('LiquidGlass.show("faceit")')
            page.evaluate('document.querySelector("#lg-main-tabs .lg-bubble").getAnimations().forEach(a => a.pause())')
            for ms in (0, 80, 160, 260, 380, 500):
                page.evaluate('(ms) => document.querySelector("#lg-main-tabs .lg-bubble").getAnimations().forEach(a => a.currentTime=ms)', ms)
                page.wait_for_timeout(35)
                import base64
                image = base64.b64encode(page.screenshot(clip=box)).decode()
                frames.append({'ms': ms, 'image': image})
            page.goto('about:blank')
            page.set_content(strip_html(name, frames))
            page.wait_for_function('[...document.images].every(i=>i.complete)')
            page.screenshot(path=str(PREVIEW / f'{name}-bubble-strip.png'), clip={'x':0,'y':0,'width':1440,'height':330})
        browser.close()
        if errors:
            raise RuntimeError('Browser errors: ' + json.dumps(errors))
    print(f'Captured 21 PNGs in {PREVIEW}')


def strip_html(name: str, frames: list[dict]) -> str:
    images = ''.join(f'<figure><img src="data:image/png;base64,{f["image"]}"><figcaption>{f["ms"]} ms</figcaption></figure>' for f in frames)
    return f'''<!doctype html><html><head><style>*{{box-sizing:border-box}}body{{margin:0;background:#111721;color:#e5edf9;font:14px "Segoe UI",sans-serif;padding:24px 34px}}h1{{font-size:20px;font-weight:500;margin:0 0 5px}}p{{font-size:11px;color:#a7b5c9;margin:0 0 24px}}main{{display:grid;grid-template-columns:repeat(6,1fr);gap:16px;align-items:start}}figure{{margin:0;min-width:0;padding:8px 0;background:#ffffff04;border:1px solid #ffffff13;border-radius:12px;text-align:center}}img{{max-width:100%;max-height:185px;object-fit:contain}}figcaption{{font-size:10px;color:#a7b5c9;margin-top:8px}}</style></head><body><h1>{name.title()} · Play → Stats</h1><p>Real browser frames · shared sliding glass bubble · 500 ms spring · 1440 × 900 / 2× capture</p><main>{images}</main></body></html>'''


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--serve', action='store_true')
    parser.add_argument('--port', type=int, default=8823)
    args = parser.parse_args()
    server = ThreadingHTTPServer(('127.0.0.1', args.port), Handler)
    print(f'Isolated concepts: http://127.0.0.1:{args.port}/?concept=tide', flush=True)
    if args.serve:
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
        finally:
            server.server_close()
    else:
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            capture(args.port)
        finally:
            server.shutdown()
            server.server_close()


if __name__ == '__main__':
    main()
