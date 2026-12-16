#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
"""Make a temporary DM32-only catalog from the published release manifests."""
import argparse
import json
import re
from hashlib import sha256
from pathlib import Path

from build import read, write


def stage(source, root, tag):
    checksums = {name: digest for digest, name in
                 (line.split() for line in (source/'SHA256SUMS').read_text().splitlines())}
    variants = set()
    rows = []
    for path in sorted(source.glob('rfoundry-dm32-*.json')):
        if sha256(path.read_bytes()).hexdigest() != checksums[path.name]:
            raise ValueError(f'Bad manifest digest for {path.name}')
        m = read(path)
        preset = m['variant']
        commit = m['git_full']
        image = m['image']
        version = commit[:8] + '-p25p2' if preset == 'p25-phase2' else tag.removeprefix('v')
        if (not re.fullmatch(r'[a-z0-9-]+', preset) or preset in variants
                or m['board'] != 'dm32' or m['format'] != 'rfoundry-release/1'
                or not re.fullmatch(r'[0-9a-f]{40}', commit) or m['version'] != version
                or m['codec']['included'] is not False or image['file'] != path.with_suffix('.bin').name
                or checksums[image['file']] != image['sha256']):
            raise ValueError(f'Inconsistent release manifest {path.name}')
        variants.add(preset)
        dest = Path('firmware/dm32') / path.name
        write(root/dest, m)
        rows.append(dict(board='dm32', variant=preset, version=version, git_time=m['git_time'],
                         manifest=dest.as_posix(), sha256=image['sha256']))
    if 'full' not in variants or len({read(root/r['manifest'])['git_full'] for r in rows}) != 1:
        raise ValueError('Expected the complete set of presets for a single revision')
    if {name for name in checksums if name.endswith('.json')} != {Path(r['manifest']).name for r in rows}:
        raise ValueError('Incomplete manifest set')
    write(root/'data/releases.json', {'releases': rows})
    return sorted(variants)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source', type=Path)
    parser.add_argument('root', type=Path)
    parser.add_argument('tag')
    args = parser.parse_args()
    print(json.dumps(stage(args.source, args.root, args.tag)))
