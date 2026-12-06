#!/usr/bin/env python3
# SPDX-License-Identifier: MIT
# Copyright (c) 2026 lyra XE1POC
"""Build the MD-9600 release with multi-band VFO scan and DMR Tier III corrections."""

import argparse
from hashlib import sha256
import json
import os
from pathlib import Path
import shutil
import subprocess
from tempfile import TemporaryDirectory
import sys

SOURCE = Path(__file__).resolve().parent
REPO = "https://github.com/RadioFoundry/RadioFoundry.git"
REVISION = "72242ab0cea6bb463863e0fa5aa0bb4f8187b548"
VERSION = "v26.12b7"
PATCHES = ("dmr-tier3-tx.patch", "scanner-rx-bands.patch", "p25-adp.patch")
SUBMODULES = ("FreeRTOS-Kernel", "cmsis-core", "cmsis-device-f4", "stm32f4xx-hal-driver", "tinyusb")
HOST_TESTS = ("p25EngineTestAdp", "p25CodeplugTest", "radioCoreTest", "dmrCallTest", "t3AccessTest", "t3MsTest", "t3PduTest",
              "hrc6000DmrTest", "hrc7000DmrTest", "radioFeaturesTest", "radioListenBandsTest", "uiFlowTest")


def run(*args, cwd, env=None, capture=False):
    return subprocess.run(
        args, cwd=cwd, env=env, check=True, text=True, capture_output=capture,
    ).stdout


def build(work, out, compiler, jobs):
    tree = work / "firmware"
    tree.mkdir()
    run("git", "init", "-q", cwd=tree)
    run("git", "fetch", "-q", "--depth=1", REPO, REVISION, cwd=tree)
    run("git", "checkout", "-q", "--detach", REVISION, cwd=tree)
    run("git", "submodule", "update", "--init", "--depth=1", "--jobs", str(jobs),
        *(f"third_party/{name}" for name in SUBMODULES), cwd=tree)
    for patch in PATCHES:
        run("git", "apply", "--binary", SOURCE / patch, cwd=tree)
    compile_and_package(tree, work, out, compiler, jobs)


def compile_and_package(tree, work, out, compiler, jobs):
    timestamp = run("git", "show", "-s", "--format=%ct", REVISION, cwd=tree, capture=True).strip()
    env = {name: value for name, value in os.environ.items()
           if not name.startswith("CONFIG_") and name not in {"MAKEFLAGS", "MFLAGS", "VARIANT"}}
    env["CROSS"] = str(Path(compiler).absolute())[:-3]
    temporary = work / "tmp"
    temporary.mkdir(exist_ok=True)
    env["TMPDIR"] = str(temporary)

    host = tree / "tests/host"
    run("make", f"-j{jobs}", *HOST_TESTS, cwd=host)
    for test in HOST_TESTS:
        run(f"./{test}", cwd=host)
    run("make", "-s", f"-j{jobs}", "BOARD=md9600", f"GITVERSION={REVISION[:8]}",
        "GITDIRTY=", f"RELEASE={VERSION}", f"RFOUNDRY_GIT_TIME={timestamp}",
        "BUILD_SOURCE=fork", "BUILD_SOURCE_REPO=donttellmeimcute/dm32-web-cps-flasher",
        "all", "stack-check", cwd=tree, env=env)

    toolchain = run(compiler, "--version", cwd=tree, capture=True).splitlines()[0]
    run(sys.executable, "tools/release.py", "--board", "md9600", "--version", VERSION,
        "--git", REVISION, "--toolchain", toolchain, "--out", out, cwd=tree, env=env)
    manifest = json.loads((out / f"rfoundry-md9600-{VERSION}.json").read_text(encoding="utf-8"))
    missing = {"DMR", "DMR_TRUNK", "DMR_TRUNK_TX", "P25_ADP"}.difference(manifest["features"].split(","))
    if missing:
        raise SystemExit(f"Missing firmware modes: {', '.join(sorted(missing))}")
    if manifest["codec"]["included"] is not False:
        raise SystemExit("Release must not contain the AMBE codec")
    provenance = {
        "source": REPO, "revision": REVISION, "version": VERSION, "toolchain": toolchain,
        "patches": {name: sha256((SOURCE / name).read_bytes()).hexdigest() for name in PATCHES},
    }
    (out / "provenance.json").write_text(json.dumps(provenance, indent=2) + "\n", encoding="utf-8")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cross", default=os.environ.get("CROSS", "arm-none-eabi-"))
    parser.add_argument("--jobs", type=int, default=min(os.cpu_count() or 2, 8))
    parser.add_argument("--out", type=Path, default=Path("dist/md9600"))
    parser.add_argument("--work", type=Path, help="Retain the prepared source in this empty directory")
    args = parser.parse_args()
    compiler = shutil.which(f"{args.cross}gcc")
    if compiler is None:
        parser.error(f"{args.cross}gcc is missing")
    if args.jobs < 1:
        parser.error("--jobs must be positive")
    if args.work is not None:
        work = args.work.resolve()
        work.mkdir(parents=True, exist_ok=True)
        if any(work.iterdir()):
            parser.error(f"{work} must be empty before the build")
        build(work, args.out.resolve(), compiler, args.jobs)
        return
    with TemporaryDirectory(prefix="md9600-") as work:
        build(Path(work), args.out.resolve(), compiler, args.jobs)


if __name__ == "__main__":
    main()
