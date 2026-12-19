# SPDX-License-Identifier: GPL-3.0-or-later
"""Prepare fresh, pinned source trees without resetting the user's checkouts."""
import importlib.util
from pathlib import Path
import subprocess
import sys

REPOS = {
    'dm32': 'DM32-nxdn-p25', 'dm36': 'DM36-firmware', 'mduv380': 'MD-UV390-firmware',
    'rt950': 'RT-950-Pro-Web-Flasher', 'rt1000': 'Radtel-rt-1000-pro',
}


def checkout(dest, project, commit):
    url = f'https://github.com/{project}.git'
    if dest.exists():
        raise ValueError(f'{dest} must be a new directory')
    subprocess.run(['git','init','-q',dest],check=True)
    subprocess.run(['git','fetch','-q','--depth=1',url,commit],cwd=dest,check=True)
    subprocess.run(['git','checkout','-q','--detach',commit],cwd=dest,check=True)


def load(path):
    spec = importlib.util.spec_from_file_location('upstream_builder', path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def prepare(root, work, base, jobs):
    board, commit = base['board'], base['git_full']
    tree = work/'firmware'
    if board == 'db25d' and base['variant'] in ('ysf', 'multimode'):
        builder = load(root/'firmware/db25d/source/build.py')
        if commit != builder.REVISION or base['version'] != builder.VERSIONS[base['variant']]:
            raise ValueError('DB25-D source and release differ')
        return builder.prepare(work, jobs, base['variant'])
    if board in ('dm32','dm36','mduv380'):
        source = work/'source'
        checkout(source, 'donttellmeimcute/'+REPOS[board], commit)
        if board == 'mduv380':
            _, tree = load(source/'build.py').prepare()
            return tree
        # The upstream script applies further board-specific patches in main()
        # after prepare(). Intercept its final make and run it with our UI instead.
        upstream = load(source/'tools/build_current.py')
        run = upstream.run

        def before_make(*command, cwd=None):
            if command[0] != 'make' or cwd != tree:
                return run(*command, cwd=cwd)
        upstream.run = before_make
        saved = sys.argv
        try:
            sys.argv = [str(upstream.__file__),'--tree',str(tree),'--jobs',str(jobs)]
            if board == 'dm36':
                sys.argv += ['--board',board]
            if base['variant'] == 'p25-phase2':
                sys.argv += ['--p25-phase2']
            upstream.main()
        finally:
            sys.argv = saved
    else:
        family = 'dm1701' if board == 'dm1701' else 'md9600'
        upstream = load(root/'firmware'/family/'source/build.py')
        if commit != (upstream.DM32_REV if family == 'dm1701' else upstream.REVISION):
            raise ValueError('Board source and release revision do not match')
        if family == 'dm1701' or (board == 'md9600' and base['variant'] == 'full'):
            return upstream.prepare(work, jobs)
        return upstream.prepare_legacy(work, jobs)
    return tree


def prepare_radtel(work, board, rev):
    if board == 'rt1000':
        checkout(work/'source', 'donttellmeimcute/'+REPOS[board], rev)
        return work/'source/firmware'
    source = work/'overlay'
    checkout(source, 'donttellmeimcute/'+REPOS[board], 'c532075639540c3903866f5a9c9a40bc2c80dab8')
    tree = work/'source'
    checkout(tree,'Hertzz58/Radtel-RT950-Pro-Firmware',rev)
    for name in ('rt950-digital-source','talkaround-key-vfo-home','battery-poll','night-shift-green','advanced-rx'):
        subprocess.run(['git','apply','--whitespace=nowarn',source/'firmware'/(name+'.patch')],cwd=tree,check=True)
    for name,project,pin in [
        ('codec2','drowe67/codec2','310777b1c6f1af0bc7c72f5b32f80f6fd9136962'),
        ('mbelib','szechyjs/mbelib','9a04ed5c78176a9965f3d43f7aa1b1f5330e771f'),
        ('op25','boatbod/op25','a43e6cd8d78be991553a5db263f9280688679fb2'),
        ('advanced-rf','RadioFoundry/RadioFoundry','f1f677586a39272b1f1d163c81666c3eb99ceee0'),
    ]:
        checkout(tree/'third_party'/name,project,pin)
    subprocess.run(['git','apply',source/'firmware/p25-echo.patch'],cwd=tree/'third_party/advanced-rf',check=True)
    target = tree/'third_party/rt950-advanced'
    target.mkdir(exist_ok=True)
    for path in (source/'experimental/advanced-digital').iterdir():
        if path.suffix in ('.c','.h') or path.name == 'Makefile':
            (target/path.name).write_bytes(path.read_bytes())
    return tree
