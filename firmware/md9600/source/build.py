#!/usr/bin/env python3
# SPDX-License-Identifier: MIT
# Copyright (c) 2026 lyra XE1POC
"""Build the public multi-board AUTO receiver images from the pinned RadioFoundry source."""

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
SATELLITE_VERSION = "v26.12b8"
SATELLITE_BOARDS = ("rt10", "md380")
SATELLITE_PATCH = "satellite-headless.patch"
PATCHES = ("dmr-tier3-tx.patch", "scanner-rx-bands.patch", "auto-digital.patch", "auto-mappings.patch")
SUBMODULES = ("FreeRTOS-Kernel", "cmsis-core", "cmsis-device-f4", "stm32f4xx-hal-driver", "tinyusb")
HOST_TESTS = ("radioCoreTestP25T", "radioCoreTestNxdn", "radioCoreTest", "dmrCallTest", "t3AccessTest", "t3MsTest", "t3PduTest",
              "hrc6000DmrTest", "hrc7000DmrTest", "radioFeaturesTest", "radioListenBandsTest", "uiFlowTest")


def run(*args, cwd, env=None, capture=False):
    return subprocess.run(
        args, cwd=cwd, env=env, check=True, text=True, capture_output=capture,
    ).stdout


def build(work, out, compiler, jobs, board="md9600", band=None):
    tree = work / "firmware"
    tree.mkdir()
    run("git", "init", "-q", cwd=tree)
    run("git", "fetch", "-q", "--depth=1", REPO, REVISION, cwd=tree)
    run("git", "checkout", "-q", "--detach", REVISION, cwd=tree)
    run("git", "submodule", "update", "--init", "--depth=1", "--jobs", str(jobs),
        *(f"third_party/{name}" for name in SUBMODULES), cwd=tree)
    patches = (*PATCHES, SATELLITE_PATCH) if board in SATELLITE_BOARDS else PATCHES
    for patch in patches:
        run("git", "apply", "--binary", SOURCE / patch, cwd=tree)
    compile_and_package(tree, work, out, compiler, jobs, board, band)


def compile_and_package(tree, work, out, compiler, jobs, board="md9600", band=None):
    timestamp = run("git", "show", "-s", "--format=%ct", REVISION, cwd=tree, capture=True).strip()
    env = {name: value for name, value in os.environ.items()
           if not name.startswith("CONFIG_") and name not in {"MAKEFLAGS", "MFLAGS", "VARIANT"}}
    env["CROSS"] = str(Path(compiler).absolute())[:-3]
    temporary = work / "tmp"
    temporary.mkdir(exist_ok=True)
    env["TMPDIR"] = str(temporary)

    version = SATELLITE_VERSION if board in SATELLITE_BOARDS else VERSION
    patches = (*PATCHES, SATELLITE_PATCH) if board in SATELLITE_BOARDS else PATCHES
    host = tree / "tests/host"
    tests = (*HOST_TESTS, "satelliteStoreTest", "satelliteOrbitTest", "satelliteServiceTest") if board in SATELLITE_BOARDS else HOST_TESTS
    run("make", f"-j{jobs}", *tests, cwd=host)
    for test in tests:
        run(f"./{test}", cwd=host)
    if board in SATELLITE_BOARDS:
        run(sys.executable, "satelliteTleTest.py", cwd=host)
    options = [f"BAND={band}"] if band else []
    run("make", "-s", f"-j{jobs}", f"BOARD={board}", *options, f"GITVERSION={REVISION[:8]}",
        "GITDIRTY=", f"RELEASE={version}", f"RFOUNDRY_GIT_TIME={timestamp}",
        "BUILD_SOURCE=fork", "BUILD_SOURCE_REPO=donttellmeimcute/dm32-web-cps-flasher",
        "all", "stack-check", cwd=tree, env=env)

    toolchain = run(compiler, "--version", cwd=tree, capture=True).splitlines()[0]
    release_options = ["--build-option", options[0]] if options else []
    run(sys.executable, "tools/release.py", "--board", board, *release_options, "--version", version,
        "--git", REVISION, "--toolchain", toolchain, "--out", out, cwd=tree, env=env)
    image_id = board + ("-vhf" if band == "vhf" else "")
    manifest = json.loads((out / f"rfoundry-{image_id}-{version}.json").read_text(encoding="utf-8"))
    required = {"DMR", "DMR_TRUNK", "AUTO_DIGITAL"}
    if board in SATELLITE_BOARDS:
        required.add("SATELLITE_TLE")
    missing = required.difference(manifest["features"].split(","))
    if missing:
        raise SystemExit(f"Missing firmware modes: {', '.join(sorted(missing))}")
    if manifest["codec"]["included"] is not False:
        raise SystemExit("Release must not contain the AMBE codec")
    provenance = {
        "source": REPO, "revision": REVISION, "version": version, "toolchain": toolchain,
        "patches": {name: sha256((SOURCE / name).read_bytes()).hexdigest() for name in patches},
    }
    (out / "provenance.json").write_text(json.dumps(provenance, indent=2) + "\n", encoding="utf-8")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--board", choices=("md9600", "md380", "rt10", "db25d", "dm1801pro"), default="md9600")
    parser.add_argument("--band", choices=("uhf", "vhf"), help="Band marked on a single-band MD-380")
    parser.add_argument("--cross", default=os.environ.get("CROSS"))
    parser.add_argument("--jobs", type=int, default=min(os.cpu_count() or 2, 8))
    parser.add_argument("--out", type=Path, default=None)
    parser.add_argument("--work", type=Path, help="Retain the prepared source in this empty directory")
    args = parser.parse_args()
    if args.band and args.board != "md380":
        parser.error("--band applies to the MD-380")
    if args.board == "md380" and not args.band:
        parser.error("specify --band for the single-band MD-380")
    if not args.cross:
        args.cross = "csky-elf-" if args.board in ("rt10", "db25d", "dm1801pro") else "arm-none-eabi-"
    if args.out is None:
        args.out = Path("dist") / (args.board + ("-" + args.band if args.band else ""))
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
        build(work, args.out.resolve(), compiler, args.jobs, args.board, args.band)
        return
    with TemporaryDirectory(prefix="md9600-") as work:
        build(Path(work), args.out.resolve(), compiler, args.jobs, args.board, args.band)


if __name__ == "__main__":
    main()
