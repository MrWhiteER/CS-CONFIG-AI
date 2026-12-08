"""Publish a release. Run only when a release is actually wanted.

This is the one script here that reaches outside the machine: it pushes to
GitHub and publishes a release that every installed copy will be offered
within five minutes. Nothing else in the project does that, and nothing calls
this automatically -- it exists to be run deliberately, by hand.

    py tools/release.py                        # next patch, notes from the commits
    py tools/release.py minor                  # or major, or an explicit 1.4.0
    py tools/release.py --dry-run              # say what would happen, do none of it
    py tools/release.py --notes "..."          # override the generated notes

With no arguments it steps the last number up by one and writes the notes from
the commit subjects since the previous tag, so publishing needs nothing typed
but the command itself.

The order matters. Tests run before the version is touched, the build runs
before anything is pushed, and the tag is only pushed once there is an
archive to attach to it -- so a failure at any step leaves nothing published
and nothing half-tagged.

The repository the built application checks for updates is not typed in
anywhere: it is read from the `origin` remote and written into the source
before building, so a build can never point somewhere its own repository does
not.
"""

from __future__ import annotations

import argparse
import hashlib
import os
import re
import shutil
import subprocess
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
INIT = ROOT / "cs2cfg" / "__init__.py"
UPDATES = ROOT / "cs2cfg" / "updates.py"
DIST = ROOT / "dist"
ISS = ROOT / "installer.iss"
# The folder PyInstaller collects into, and the two executables inside it.
BUILT = DIST / "cs2-autoconfig"
BINARIES = ("CS2 Launcher.exe", "cs2cfg.exe")

# Where Inno Setup's compiler lands. Looked for rather than assumed to be on
# PATH, because its installer does not put it there. The per-user location is
# first: that is where winget puts it, and winget is how the README says to
# install it -- looking only under Program Files missed a working install.
ISCC_HOMES = (
    os.environ.get("LOCALAPPDATA", ""),
    os.environ.get("ProgramFiles(x86)", ""),
    os.environ.get("ProgramFiles", ""),
)


def find_iscc() -> str:
    found = shutil.which("ISCC") or shutil.which("iscc")
    if found:
        return found
    for home in ISCC_HOMES:
        if not home:
            continue
        for folder in ("Programs", ""):
            for version in ("Inno Setup 6", "Inno Setup 5"):
                candidate = Path(home) / folder / version / "ISCC.exe"
                if candidate.is_file():
                    return str(candidate)
    return ""


# Same problem as the compiler above, and the same answer. A shell started
# before the CLI was installed has a PATH that predates it, so `which` reports
# nothing while a perfectly good, signed-in gh sits where the installer put it.
GH_CANDIDATES = (
    os.path.join(os.environ.get("ProgramFiles", ""), "GitHub CLI", "gh.exe"),
    os.path.join(os.environ.get("ProgramFiles(x86)", ""), "GitHub CLI", "gh.exe"),
    os.path.join(os.environ.get("LOCALAPPDATA", ""),
                 "Programs", "GitHub CLI", "gh.exe"),
)


def find_gh() -> str:
    found = shutil.which("gh")
    if found:
        return found
    for candidate in GH_CANDIDATES:
        if candidate and Path(candidate).is_file():
            return candidate
    return ""


class Stop(SystemExit):
    """A refusal with a reason, printed without a traceback."""

    def __init__(self, message: str) -> None:
        super().__init__(f"\n  stopped: {message}\n")


def say(text: str) -> None:
    """Print without letting the console's encoding stop the release.

    Windows consoles still default to cp1252, and release notes are prose --
    an arrow or a dash somebody typed is enough to raise UnicodeEncodeError.
    Losing a release halfway through, tagged and pushed but never published,
    because a character could not be *echoed* is not a trade worth making, so
    anything unprintable is replaced and the run carries on.
    """
    stream = getattr(sys, "stdout", None)
    encoding = getattr(stream, "encoding", None) or "utf-8"
    try:
        print(text)
    except UnicodeEncodeError:
        print(text.encode(encoding, "replace").decode(encoding, "replace"))


def run(command, capture: bool = False, check: bool = True, env=None) -> str:
    printed = command if isinstance(command, str) else " ".join(command)
    say(f"    $ {printed}")
    result = subprocess.run(
        command, cwd=ROOT, shell=isinstance(command, str),
        capture_output=capture, text=True, env=env)
    if check and result.returncode != 0:
        if capture and result.stderr:
            print(result.stderr.strip())
        raise Stop(f"`{printed}` failed with exit code {result.returncode}")
    return (result.stdout or "").strip() if capture else ""


# --------------------------------------------------------------------------
# where this is published

def build_env() -> dict:
    """dev.bat honours CS2CFG_PYTHON, so the build matches the tested Python."""
    return {**os.environ, "CS2CFG_PYTHON": sys.executable}


def origin_repo() -> str:
    """owner/name for the `origin` remote, in whichever form it is written."""
    url = run(["git", "remote", "get-url", "origin"], capture=True, check=False)
    if not url:
        raise Stop(
            "there is no `origin` remote yet, so there is nowhere to publish.\n"
            "  Create the repository on GitHub, then:\n"
            "    git remote add origin https://github.com/<you>/cs2-autoconfig.git")
    match = re.search(r"github\.com[:/]+([^/]+)/([^/]+?)(?:\.git)?/?$", url)
    if not match:
        raise Stop(f"could not read an owner/name out of the origin remote: {url}")
    return f"{match.group(1)}/{match.group(2)}"


def point_updater_at(repo: str) -> bool:
    """Write the repository into everything built from this source.

    Two places name it -- the updater, which asks it for releases, and the
    installer, which shows it as the support and updates link. Both are filled
    from the origin remote rather than typed, so a build cannot point somewhere
    its own repository does not, and neither can drift from the other.
    """
    changed = False

    text = UPDATES.read_text(encoding="utf-8")
    new = re.sub(r'^DEFAULT_REPO = ".*"$', f'DEFAULT_REPO = "{repo}"',
                 text, count=1, flags=re.M)
    if new != text:
        UPDATES.write_text(new, encoding="utf-8")
        changed = True

    if ISS.is_file():
        text = ISS.read_text(encoding="utf-8")
        new = re.sub(r'^#define AppUrl\s+".*"$',
                     f'#define AppUrl        "https://github.com/{repo}"',
                     text, count=1, flags=re.M)
        if new != text:
            ISS.write_text(new, encoding="utf-8")
            changed = True

    return changed


# --------------------------------------------------------------------------
# version

def read_version() -> str:
    match = re.search(r'^__version__ = "(.+?)"$', INIT.read_text(encoding="utf-8"), re.M)
    if not match:
        raise Stop("could not find __version__ in cs2cfg/__init__.py")
    return match.group(1)


def write_version(version: str) -> None:
    text = INIT.read_text(encoding="utf-8")
    INIT.write_text(
        re.sub(r'^__version__ = ".+?"$', f'__version__ = "{version}"',
               text, count=1, flags=re.M),
        encoding="utf-8")


def as_numbers(version: str) -> tuple:
    parts = [int(p) for p in re.findall(r"\d+", version)[:3]]
    while len(parts) < 3:
        parts.append(0)
    return tuple(parts)


def resolve_version(asked: str, current: str) -> str:
    """Work out the version to publish.

    "patch", "minor", "major" step up from what is there now; anything else is
    taken as an explicit version and checked below. Defaulting to a patch bump
    is what makes a release a single word -- the common case is a handful of
    fixes, and that is exactly what the last number is for.
    """
    major, minor, patch = as_numbers(current)
    step = (asked or "patch").strip().lower()
    if step == "patch":
        return f"{major}.{minor}.{patch + 1}"
    if step == "minor":
        return f"{major}.{minor + 1}.0"
    if step == "major":
        return f"{major + 1}.0.0"
    return step.lstrip("vV")


def last_tag() -> str:
    """The most recent release tag, or "" before the first one."""
    return run(["git", "describe", "--tags", "--abbrev=0"],
               capture=True, check=False)


def notes_from_git(since: str) -> str:
    """The commit subjects since the last release, as the notes.

    Written once, in the commit, and read back here -- rather than written
    again by hand at release time and slowly drifting away from the truth.
    """
    span = f"{since}..HEAD" if since else "HEAD"
    subjects = run(["git", "log", span, "--no-merges", "--pretty=format:%s"],
                   capture=True, check=False)
    lines = [s.strip() for s in subjects.splitlines() if s.strip()]
    if not lines:
        return ""
    return "\n".join("- " + line for line in lines)


# --------------------------------------------------------------------------
# the archive

def _report(path: Path) -> Path:
    digest = hashlib.sha256(path.read_bytes()).hexdigest()
    size = path.stat().st_size / (1024 * 1024)
    print(f"    {path.name}  {size:.1f} MB")
    print(f"    sha256 {digest}")
    return path


def build_archive(version: str) -> Path:
    """The portable edition: the built folder's contents, at the zip's root."""
    missing = [name for name in BINARIES if not (BUILT / name).is_file()]
    if missing:
        raise Stop("the build did not produce: " + ", ".join(missing))

    archive = DIST / f"cs2-autoconfig-{version}-win64.zip"
    archive.unlink(missing_ok=True)
    # The folder's contents rather than the folder, so unpacking the zip gives
    # the program directly -- and so the updater can copy what it unpacks
    # straight over the folder the executables already live in.
    with zipfile.ZipFile(archive, "w", zipfile.ZIP_DEFLATED) as bundle:
        for item in sorted(BUILT.rglob("*")):
            if item.is_file():
                bundle.write(item, arcname=str(item.relative_to(BUILT)))
    return _report(archive)


def build_installer(version: str) -> Path:
    """The installed edition, compiled by Inno Setup.

    The version is passed in rather than written into the script, so it can
    only ever come from the same place as everything else in this release.
    """
    iscc = find_iscc()
    if not iscc:
        raise Stop(
            "Inno Setup is not installed, so the installer edition cannot be "
            "built.\n    winget install -e --id JRSoftware.InnoSetup\n"
            "  Releases carry both editions, so this is not optional -- an "
            "installed copy\n  looks for the Setup.exe and would find nothing.")

    setup = DIST / f"cs2-autoconfig-{version}-Setup.exe"
    setup.unlink(missing_ok=True)
    run([iscc, f"/DAppVersion={version}", str(ISS)])
    if not setup.is_file():
        raise Stop(f"Inno Setup ran but {setup.name} is not there")
    return _report(setup)


# --------------------------------------------------------------------------

def main() -> int:
    parser = argparse.ArgumentParser(
        description="Publish a release to GitHub.")
    parser.add_argument("version", nargs="?", default="patch",
                        help='"patch" (the default), "minor", "major", '
                             'or an explicit version like "1.4.0"')
    parser.add_argument("--notes", default="",
                        help="release notes; shown in the update centre")
    parser.add_argument("--notes-file", default="",
                        help="read the release notes from a file instead")
    parser.add_argument("--dry-run", action="store_true",
                        help="say what would happen and change nothing")
    parser.add_argument("--skip-tests", action="store_true",
                        help="do not run the suite first (not recommended)")
    args = parser.parse_args()

    previous = read_version()
    version = resolve_version(args.version, previous)
    if not re.fullmatch(r"\d+\.\d+\.\d+", version):
        raise Stop(f"{version!r} is not a three-part version like 1.2.0")

    if as_numbers(version) <= as_numbers(previous):
        raise Stop(
            f"{version} is not newer than the current {previous}. "
            "Installed copies compare version numbers, so they would never "
            "be offered it.")

    notes = args.notes
    if args.notes_file:
        notes = Path(args.notes_file).read_text(encoding="utf-8")
    if not notes.strip():
        notes = notes_from_git(last_tag())
    if not notes.strip():
        notes = f"Version {version}."

    repo = origin_repo()
    gh = find_gh()
    has_gh = bool(gh)

    print(f"\n  releasing {previous} -> {version}   to {repo}")
    if args.dry_run:
        # A dry run is for checking the plan, so it reports a missing `gh`
        # rather than refusing over it -- there is nothing to publish with yet.
        print("\n  --dry-run: nothing below will actually be done\n")
        for step in (f"point the updater at {repo}",
                     "run the test suite",
                     f"set __version__ to {version}",
                     "build both executables",
                     f"package cs2-autoconfig-{version}-win64.zip (portable)",
                     f"compile cs2-autoconfig-{version}-Setup.exe (installed)",
                     f"commit, tag v{version}, push to {repo}",
                     "publish the release with the zip attached"):
            print(f"    - {step}")
        iscc = find_iscc()
        print(f"\n  gh:   {'found' if has_gh else 'NOT INSTALLED -- publishing would stop here'}")
        print(f"  ISCC: {iscc or 'NOT INSTALLED -- the installer edition could not be built'}")
        print("\n  notes it would publish:")
        for line in notes.splitlines()[:12]:
            print(f"    {line}")
        print()
        return 0

    # Both tools are checked before anything is run, built or written. The
    # first release discovered a missing Inno Setup only after the tests, the
    # build and the packaging had already happened.
    if not has_gh:
        raise Stop(
            "the GitHub CLI (`gh`) is not installed, so this cannot publish.\n"
            "    winget install --id GitHub.cli\n"
            "  then sign in once with:  gh auth login")
    if not find_iscc():
        raise Stop(
            "Inno Setup is not installed, so the installer edition cannot be "
            "built.\n    winget install -e --id JRSoftware.InnoSetup\n"
            "  Releases carry both editions, so this is not optional -- an "
            "installed copy\n  looks for the Setup.exe and would find nothing.")

    dirty = run(["git", "status", "--porcelain"], capture=True)
    if dirty:
        raise Stop("the working tree has uncommitted changes. Commit them "
                   "first, so the release matches what is in the repository:\n"
                   + "\n".join("    " + line for line in dirty.splitlines()))

    # Everything written before the push is remembered, so a failure can put
    # it all back. Nothing here is committed until step 6.
    written = {path: path.read_bytes()
               for path in (INIT, UPDATES, ISS) if path.is_file()}
    # What step 6 has already done. Once the release commit exists, the files
    # above *are* the commit, so putting the old bytes back would not undo
    # anything -- it would leave a stray edit setting the version backwards,
    # and a re-run would then step past a version that was never published.
    done: dict = {}

    def undo(why: str) -> None:
        if done.get("committed"):
            finish_later(version, notes, done)
            return
        for path, before in written.items():
            if path.read_bytes() != before:
                path.write_bytes(before)
                print(f"    put back {path.name}")
        print(f"\n  nothing was published. {why}\n")

    try:
        return _publish(args, repo, previous, version, notes, done)
    except Stop:
        undo("The working tree is back as it was.")
        raise
    except KeyboardInterrupt:
        undo("Interrupted.")
        raise


def finish_later(version: str, notes: str, done: dict) -> None:
    """Say how to finish a release that stopped after its commit.

    The commit (and maybe the tag and the push) already happened, so the
    working tree is left exactly as committed, and what remains is printed
    as commands. Running this script again would not finish it: it would
    see the new version as current and step past it.
    """
    tag = f"v{version}"
    steps = []
    if not done.get("tagged"):
        steps.append(f'git tag -a {tag} -m "Release {version}"')
    if not done.get("pushed_head"):
        steps.append("git push origin HEAD")
    if not done.get("pushed_tag"):
        steps.append(f"git push origin {tag}")
    archive = done.get("archive", f"dist/cs2-autoconfig-{version}-win64.zip")
    setup = done.get("setup", f"dist/cs2-autoconfig-{version}-Setup.exe")
    notes_file = DIST / f"release-notes-{version}.txt"
    try:
        DIST.mkdir(parents=True, exist_ok=True)
        notes_file.write_text(notes, encoding="utf-8")
    except OSError:
        pass
    steps.append(f'gh release create {tag} "{archive}" "{setup}" '
                 f'--title {version} --notes-file "{notes_file}"')
    say(f"\n  {version} is committed but not published. The working tree is "
        "left as committed.\n  Do NOT run this script again for it -- it "
        f"would release the next version instead.\n  To finish {version}, "
        "run from the project folder:\n")
    for step in steps:
        say(f"    {step}")
    print()


def _publish(args, repo: str, previous: str, version: str, notes: str,
             done: dict | None = None) -> int:
    """The steps that change things. Wrapped by main so they can be undone."""
    done = {} if done is None else done
    print("\n  [1/6] pointing the updater at the release repository")
    if point_updater_at(repo):
        print(f"    DEFAULT_REPO = {repo!r}")
    else:
        print(f"    already {repo!r}")

    if not args.skip_tests:
        print("\n  [2/6] running the tests")
        run([sys.executable, "-m", "unittest", "discover", "-s", "tests"])
    else:
        print("\n  [2/6] tests skipped")

    print(f"\n  [3/6] setting the version to {version}")
    write_version(version)

    print("\n  [4/6] building")
    # Build with the Python that ran the tests, not whatever `py -3` picks.
    run(str(ROOT / "dev.bat") + " build", env=build_env())

    print("\n  [5/6] packaging both editions")
    archive = build_archive(version)
    setup = build_installer(version)

    print("\n  [6/6] publishing")
    done["archive"], done["setup"] = str(archive), str(setup)
    run(["git", "add", "-A"])
    run(["git", "commit", "-m", f"Release {version}"])
    done["committed"] = True
    run(["git", "tag", "-a", f"v{version}", "-m", f"Release {version}"])
    done["tagged"] = True
    run(["git", "push", "origin", "HEAD"])
    done["pushed_head"] = True
    run(["git", "push", "origin", f"v{version}"])
    done["pushed_tag"] = True
    run([find_gh(), "release", "create", f"v{version}", str(archive), str(setup),
         "--title", f"{version}", "--notes", notes])

    print(f"\n  published: https://github.com/{repo}/releases/tag/v{version}")
    print("  Both editions are attached. Installed copies will be offered it")
    print("  within five minutes.\n")
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except Stop as stop:
        print(stop.args[0] if stop.args else "stopped")
        raise SystemExit(1)
