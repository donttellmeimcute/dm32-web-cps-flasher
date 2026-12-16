#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
"""Run the pinned DM-32UV builder in a private tree with the selected UI."""
import argparse
import importlib.util
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

from radio_locale import NAMES, set_language
from build import ROOT, release

REPO = 'https://github.com/donttellmeimcute/DM32-nxdn-p25.git'


def main():
    _, manifest = release(ROOT, 'dm32', 'full')
    pin = manifest['git_full']
    parser = argparse.ArgumentParser(description=__doc__, allow_abbrev=False)
    parser.add_argument('--lang', choices=NAMES, required=True)
    parser.add_argument('--source', type=Path, help='local checkout of DM32-nxdn-p25 at '+pin)
    parser.add_argument('--out', type=Path, default=Path('build/languages'))
    parser.add_argument('--cross', default=os.environ.get('CROSS','csky-elf-'))
    parser.add_argument('--jobs', type=int, default=4)
    parser.add_argument('--with', dest='include', action='append', default=[])
    parser.add_argument('--without', action='append', default=[])
    args = parser.parse_args()
    with tempfile.TemporaryDirectory(prefix='dm32-') as tmp:
        root = Path(tmp)
        source = args.source.resolve() if args.source else root/'source'
        if not args.source:
            subprocess.run(['git','init','-q',source], check=True)
            subprocess.run(['git','fetch','-q','--depth=1',REPO,pin], cwd=source, check=True)
            subprocess.run(['git','checkout','-q','--detach',pin], cwd=source, check=True)
        if subprocess.check_output(['git','rev-parse','HEAD'], cwd=source, text=True).strip() != pin:
            parser.error('Unexpected source revision')
        sys.path.insert(0, str(source/'tools'))
        spec = importlib.util.spec_from_file_location('upstream_builder', source/'tools/build_current.py')
        upstream = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(upstream)
        run = upstream.run
        tree = root/'radiofoundry'

        def local_build(*command, cwd=None):
            if command[0] == 'make' and cwd == tree:
                set_language(tree, args.lang)
                command = (*command, 'CONFIG_LANG_ES=n')
            run(*command, cwd=cwd)

        upstream.run = local_build
        sys.argv = [str(spec.origin),'--cross',args.cross,'--jobs',str(args.jobs),'--tree',str(tree)]
        for name in args.include:
            sys.argv.extend(['--with',name])
        for name in args.without:
            sys.argv.extend(['--without',name])
        upstream.main()
        binary, = (tree/'build').rglob('rfoundry_dm32.bin')
        args.out.mkdir(exist_ok=True,parents=True)
        dest = args.out / f'dm32-custom-{args.lang}.bin'
        shutil.copyfile(binary, dest)
        print(dest.resolve())


if __name__ == '__main__':
    main()
