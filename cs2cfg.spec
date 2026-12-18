# PyInstaller spec: a folder holding both executables and what they need.
#
# A folder rather than one file, deliberately. A one-file build unpacks itself
# to a temporary directory at every launch and guards that directory by asking
# the operating system for its parent process's executable path. FACEIT's
# anti-cheat blocks that query, so the check cannot complete and the bootloader
# refuses to start -- "Security validation failure: failed to obtain executable
# path for parent process!" -- with nothing actually wrong with the program.
#
# A folder build extracts nothing, so there is no directory to guard and no
# check to fail, and it starts faster besides. Everything writable still goes
# beside the executables at runtime (see cs2cfg/paths.py), so the whole tool
# still travels on a USB stick and leaves nothing behind.

import pathlib
from importlib.util import find_spec

from PyInstaller.utils.hooks import collect_data_files, collect_submodules

block_cipher = None

# The window and shortcut icon, generated at build time rather than committed
# as a binary. See cs2cfg/appicon.py.
import sys as _sys
_sys.path.insert(0, ".")
from cs2cfg import appicon as _appicon
from cs2cfg.overlay.presentmon import EXECUTABLE_NAME, verify_executable

PRESENTMON = pathlib.Path("tools") / "presentmon" / EXECUTABLE_NAME
if not verify_executable(PRESENTMON):
    raise SystemExit("Fetch the pinned PresentMon binary first: docs/overlay/README.md")
ICON = str(_appicon.write_ico(pathlib.Path("build") / "cs2cfg.ico"))
if find_spec("demoparser2") is None:
    raise SystemExit("Install requirements.txt before building the replay reader.")

# Bundled resources. The probe is a PowerShell script rather than Python, and
# the knowledge base and web page are data files, so none of them are picked up
# by import analysis — they have to be listed.
datas = collect_data_files("webview") + [
    (str(PRESENTMON), "tools/presentmon"),
    ("cs2cfg/probe.ps1", "cs2cfg"),
    ("cs2cfg/helper/*.ps1", "cs2cfg/helper"),
    ("cs2cfg/knowledge/*.json", "cs2cfg/knowledge"),
    ("cs2cfg/lineups/data/*.json", "cs2cfg/lineups/data"),
    ("docs/lineups/THIRD_PARTY.md", "docs/lineups"),
    ("cs2cfg/web/*", "cs2cfg/web"),
    ("cs2cfg/web/assets/brand/*", "cs2cfg/web/assets/brand"),
    ("cs2cfg/web/assets/home/*", "cs2cfg/web/assets/home"),
    ("cs2cfg/web/assets/prism/*", "cs2cfg/web/assets/prism"),
    ("cs2cfg/web/assets/devices/*", "cs2cfg/web/assets/devices"),
    ("cs2cfg/web/assets/faceit/*", "cs2cfg/web/assets/faceit"),
    ("cs2cfg/web/assets/accounts/*", "cs2cfg/web/assets/accounts"),
    ("cs2cfg/web/assets/apps/*", "cs2cfg/web/assets/apps"),
    ("cs2cfg/web/assets/goxlr/*", "cs2cfg/web/assets/goxlr"),
    ("cs2cfg/web/assets/config/*", "cs2cfg/web/assets/config"),
    ("cs2cfg/web/assets/aimmatch/*", "cs2cfg/web/assets/aimmatch"),
    ("cs2cfg/web/assets/changes/*", "cs2cfg/web/assets/changes"),
    ("cs2cfg/web/assets/brightness/*", "cs2cfg/web/assets/brightness"),
    ("cs2cfg/web/assets/fixit/*", "cs2cfg/web/assets/fixit"),
    ("cs2cfg/web/assets/hardware/*", "cs2cfg/web/assets/hardware"),
    ("cs2cfg/web/assets/maps/*", "cs2cfg/web/assets/maps"),
    ("cs2cfg/web/assets/overlay/*", "cs2cfg/web/assets/overlay"),
    ("cs2cfg/web/assets/overlay/tools/*", "cs2cfg/web/assets/overlay/tools"),
]

# tkinter is imported lazily by the `gui` command, so the analyser never sees
# it. Named explicitly, or the native window silently fails to open.
hiddenimports = [
    "tkinter", "tkinter.ttk", "tkinter.messagebox",
    # The native desktop window. Imported lazily inside desktop.py so the CLI
    # never pays for it, which also means the analyser cannot see it.
    "webview", "webview.platforms.edgechromium", "clr_loader", "pythonnet",
    # Decompresses FACEIT demos, which are zstd. Imported lazily inside
    # demos.py behind a try, so the analyser cannot see it either.
    "zstandard",
    # The replay reader's Rust extension imports these Python modules itself.
    "demoparser2", "pandas", "polars", "_polars_runtime_32", "pyarrow",
] + collect_submodules("cs2cfg") + collect_submodules("webview")

a = Analysis(
    ["run_cs2cfg.py"],
    pathex=["."],
    binaries=[],
    datas=datas,
    hiddenimports=hiddenimports,
    hookspath=[],
    runtime_hooks=[],
    # Trimmed: none of these are used, and each drags in tens of megabytes.
    excludes=[
        "numpy", "pandas", "matplotlib", "scipy", "PIL", "pytest",
        "setuptools", "pip", "wheel", "test", "unittest",
    ],
    win_no_prefer_redirects=False,
    win_private_assemblies=False,
    cipher=block_cipher,
    noarchive=False,
)

pyz = PYZ(a.pure, a.zipped_data, cipher=block_cipher)

# Two executables from one analysis, the way Windows expects.
#
#   CS2 Launcher.exe   GUI subsystem. Double-clicking opens the window and
#                      never flashes a console.
#   cs2cfg.exe         console subsystem. The shell waits for it and its
#                      output arrives in order, which a GUI-subsystem binary
#                      cannot do -- it returns immediately and prints after
#                      the prompt.
#
# This is the python.exe / pythonw.exe split. One binary cannot be both.

common = dict(
    debug=False,
    bootloader_ignore_signals=False,
    strip=False,
    upx=False,
    runtime_tmpdir=None,
    disable_windowed_traceback=False,
    argv_emulation=False,
    target_arch=None,
    codesign_identity=None,
    entitlements_file=None,
    icon=ICON,
)

app = EXE(
    pyz, a.scripts, [],
    exclude_binaries=True,
    name="CS2 Launcher",
    console=False,
    **common,
)

cli = EXE(
    pyz, a.scripts, [],
    exclude_binaries=True,
    name="cs2cfg",
    console=True,
    **common,
)

# Both executables and everything they need, in one folder. The name is what
# the folder under dist/ is called; the installer and the portable zip both
# take its contents rather than the folder itself, so the program still sits
# directly in its install directory.
COLLECT(
    app, cli,
    a.binaries, a.zipfiles, a.datas,
    strip=False,
    upx=False,
    name="cs2-autoconfig",
)
