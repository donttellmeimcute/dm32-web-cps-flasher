#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
# Keep mirrored DM36/UV390 releases and their translations in the same commit.
set -euo pipefail
cd "$(dirname "$0")/../.."
pending=$(jq -r --slurpfile packs data/firmware-languages.json '
  .releases[] | select(.board == "dm36" or .board == "mduv390-5w" or .board == "mduv390-10w") |
  . as $r | $packs[0][.sha256] as $p |
  select($p.version != .version or $p.board != .board or $p.variant != .variant or
         (($p.languages // {} | keys) != ["en","es","ja","ko","ru"])) |
  [$r.board, $r.variant] | @tsv' data/releases.json)

# Use the same pinned compilers as the two upstream firmware workflows.
if [[ "$pending" == *dm36* ]]; then
  image=ghcr.io/radiofoundry/rfoundry-csky-gcc14@sha256:dde69b4d359c1371300c19dbc94586ce0f47dac4dd84f0cbae43920240977e97
  container=$(docker create "$image")
  trap 'docker rm "$container" >/dev/null' EXIT
  mkdir -p "$RUNNER_TEMP/csky"
  docker cp "$container:/opt/csky-elf/." "$RUNNER_TEMP/csky/"
  export PATH="$RUNNER_TEMP/csky/bin:$PATH"
fi
if [[ "$pending" == *mduv390-* ]]; then
  archive=arm-gnu-toolchain-14.3.rel1-x86_64-arm-none-eabi.tar.xz
  (
    cd "$RUNNER_TEMP"
    curl -fsSL --retry 3 "https://developer.arm.com/-/media/Files/downloads/gnu/14.3.rel1/binrel/$archive" -o "$archive"
    echo "8f6903f8ceb084d9227b9ef991490413014d991874a1e34074443c2a72b14dbd  $archive" | sha256sum --check
    tar -xf "$archive"
  )
  export PATH="$RUNNER_TEMP/${archive%.tar.xz}/bin:$PATH"
fi

while read -r board variant; do
  [[ -n "$board" ]] || continue
  python3 tools/languages/build.py --board "$board" --variant "$variant" --out firmware/languages
done <<< "$pending"
python3 tools/languages/index.py
