"""One local/CI release gate. All app data is isolated for the entire run."""
from pathlib import Path
import argparse
import os
import shutil
import subprocess
import sys
import tempfile

ROOT=Path(__file__).resolve().parents[1]

# Rough seconds on a CI runner. They only balance the shards: a check missing
# here still runs, at the default weight.
SECONDS={'unittest':90,'check_prism_gap.cjs':480,'check_prism_segments.cjs':480,
         'check_prism_header.cjs':320,'check_prism_merge.cjs':300,'check_prism_picker.cjs':280,
         'check_prism_simple.cjs':160,'check_prism_builder.cjs':130,'check_prism_motion.cjs':120,
         'check_prism_sounds.cjs':80,'check_prism_quicksetup.cjs':70}


def shard(commands,index,total):
    """Split the commands so that every one lands in exactly one shard."""
    def cost(command):
        return next((seconds for name,seconds in SECONDS.items()
                     if any(Path(part).name==name for part in command)),20)
    shards=[[] for _ in range(total)]
    loads=[0]*total
    for command in sorted(commands,key=cost,reverse=True):
        lightest=loads.index(min(loads))
        shards[lightest].append(command)
        loads[lightest]+=cost(command)
    return shards[index-1]


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('--browser',action='store_true',help='Require Node and Chrome browser checks too')
    parser.add_argument('--shard',default='1/1',help='Run one part of the checks, for example 2/4')
    args=parser.parse_args()
    try:
        index,total=(int(part) for part in args.shard.split('/'))
    except ValueError:
        parser.error('--shard must look like 2/4')
    if not 1<=index<=total:
        parser.error('--shard must look like 2/4')
    with tempfile.TemporaryDirectory(prefix='cs2cfg-verify-') as data:
        data = str(Path(data).resolve())
        env = dict(os.environ, CS2CFG_DATA=data, PYTHONUTF8='1',
                   TEMP=data, TMP=data, TMPDIR=data,
                   # The Prism checks assert on the page; their review pictures are not needed here.
                   PRISM_NO_CAPTURE='1',
                   CS2CFG_TEST_PREVIEWS=str(Path(data) / 'browser-previews'))
        commands=[[sys.executable,'-m','unittest','discover','-s','tests']]
        if args.browser:
            node=shutil.which('node')
            if not node:
                parser.error('Node is required for --browser')
            checks=sorted(p for p in (ROOT/'tools').glob('check_*.cjs') if p.name!='check_faceit_dashboard.cjs')
            commands.extend([node,str(p)] for p in checks)
            commands.extend([[node,'tools/lineups_preview.cjs','--check'],[node,'tools/overlay_preview.cjs','--check']])
        failures = []
        for command in shard(commands,index,total):
            print('\nRunning: '+' '.join(command),flush=True)
            result=subprocess.run(command,cwd=ROOT,env=env)
            if result.returncode:
                failures.append((' '.join(command), result.returncode))
        if failures:
            for command, code in failures:
                print(f'Failed ({code}): {command}')
            return 1
    print('\nAll required verification checks passed.')
    return 0


if __name__=='__main__':
    raise SystemExit(main())
