#!/usr/bin/env python3
# SPDX-License-Identifier: MIT
# Copyright (c) 2026 lyra XE1POC
"""Build the public multi-board AUTO receiver images from the pinned RadioFoundry source."""

import argparse
import importlib.util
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
VERSION = "v26.12b13"
LEGACY_VERSION = "v26.12b12"
BOARD_FILES = (
    "boards/md9600/board.toml", "boards/md9600/c6000_md9600.c", "boards/md9600/cal_md9600.c",
    "boards/md9600/cal_md9600.h", "boards/md9600/md9600.h", "boards/md9600/radio_md9600.c",
    "boards/md9600/rfcal_md9600.c", "boards/md9600/rfseq_md9600.c", "boards/md9600/store_md9600.c",
    "boards/md9600/vocoder_md9600.c", "boards/md9600/tests", "drivers/cal/calblock",
    "drivers/modem/hrc6000/hrc6000.h", "tools/rfoundry/rfoundry/stockfw.py", "core/radio/cal_curve.h",
)
MODES = {"FM", "DMR", "DMR_TRUNK", "P25", "P25_TRUNK", "NXDN", "YSF", "M17", "DSTAR",
         "APRS", "MDC1200", "CW", "MONITOR_SCAN", "SATELLITE_TLE", "HOTSPOT"}
MD9600_TESTS = (
    "md9600RfTest", "md9600RfTestV5", "md9600RfSeqTest", "md9600RfSeqTestNoTx", "md9600RfSeqTestV5",
    "md9600CalTest", "md9600AudioTest", "md9600StoreTest", "ysfTest", "ysfEngineTest", "ysfCodeplugTest",
    "radioCoreTestYsf", "m17Test", "m17VoiceTestUp", "radioCoreTestM17Up", "radioCoreTestDstar",
    "dstarLateHeaderTest", "dstarTxEqTest", "radioCoreTestAirInterop", "radioCoreTestMonitor", "hrc6000AirTest",
    "uiFlowTestDstar", "uiSignalToolsTest", "uiFlowTestNoColor",
)
PATCHES = ("dmr-tier3-tx.patch", "scanner-rx-bands.patch", "auto-digital.patch",
           "auto-mappings.patch", "talkaround-vfo-home.patch", "battery-poll.patch")
SUBMODULES = ("FreeRTOS-Kernel", "cmsis-core", "cmsis-device-f4", "stm32f4xx-hal-driver", "tinyusb")
HOST_TESTS = ("batteryTest", "radioCoreTestP25T", "radioCoreTestNxdn", "radioCoreTest", "dmrCallTest", "t3AccessTest", "t3MsTest", "t3PduTest",
              "hrc6000DmrTest", "hrc7000DmrTest", "radioFeaturesTest", "radioListenBandsTest", "uiFlowTest", "keyassignTest")


def run(*args, cwd, env=None, capture=False):
    return subprocess.run(
        args, cwd=cwd, env=env, check=True, text=True, capture_output=capture,
    ).stdout


def prepare_legacy(work, jobs):
    tree = work / "firmware"
    tree.mkdir()
    run("git", "init", "-q", cwd=tree)
    run("git", "fetch", "-q", "--depth=1", REPO, REVISION, cwd=tree)
    run("git", "checkout", "-q", "--detach", REVISION, cwd=tree)
    run("git", "submodule", "update", "--init", "--depth=1", "--jobs", str(jobs),
        *(f"third_party/{name}" for name in SUBMODULES), cwd=tree)
    for patch in PATCHES:
        run("git", "apply", "--binary", SOURCE / patch, cwd=tree)
    return tree


def shared_builder():
    path = SOURCE.parents[1] / "dm1701/source/build.py"
    spec = importlib.util.spec_from_file_location("multimode_builder", path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def prepare(work, jobs):
    # The two STM32F405 radios share the HR_C6000 air interface and digital engines.
    # Keep the MD-9600's own RF, calibration, storage and codec layouts.
    tree = shared_builder().prepare(work, jobs)
    run("git", "fetch", "-q", "--depth=1", REPO, REVISION, cwd=tree)
    run("git", "restore", f"--source={REVISION}", "--", *BOARD_FILES, cwd=tree)
    run("git", "apply", SOURCE / "multimode.patch", cwd=tree)
    return tree


def build(work, out, compiler, jobs, board="md9600", band=None):
    tree = prepare(work, jobs) if board == "md9600" else prepare_legacy(work, jobs)
    compile_and_package(tree, work, out, compiler, jobs, board, band)


def compile_and_package(tree, work, out, compiler, jobs, board="md9600", band=None):
    multimode = board == "md9600"
    version = VERSION if multimode else LEGACY_VERSION
    timestamp = run("git", "show", "-s", "--format=%ct", REVISION, cwd=tree, capture=True).strip()
    env = {name: value for name, value in os.environ.items()
           if not name.startswith("CONFIG_") and name not in {"MAKEFLAGS", "MFLAGS", "VARIANT"}}
    env["CROSS"] = str(Path(compiler).absolute())[:-3]
    temporary = work / "tmp"
    temporary.mkdir(exist_ok=True)
    env["TMPDIR"] = str(temporary)

    if multimode:
        env["SOURCE_DATE_EPOCH"] = timestamp
    tests = HOST_TESTS + MD9600_TESTS if multimode else HOST_TESTS
    host = tree / "tests/host"
    run("make", f"-j{jobs}", *tests, cwd=host)
    for test in tests:
        run(f"./{test}", cwd=host)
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
    missing = {"DMR", "DMR_TRUNK", "AUTO_DIGITAL", "TALKAROUND"}.difference(manifest["features"].split(","))
    if multimode:
        missing.update(MODES.difference(manifest["features"].split(",")))
    if missing:
        raise SystemExit(f"Missing firmware modes: {', '.join(sorted(missing))}")
    if manifest["codec"]["included"] is not False:
        raise SystemExit("Release must not contain the AMBE codec")
    patches = ("multimode.patch",) if multimode else PATCHES
    provenance = {
        "source": REPO, "revision": REVISION, "version": version, "toolchain": toolchain,
        "patches": {name: sha256((SOURCE / name).read_bytes()).hexdigest() for name in patches},
    }
    if multimode:
        shared = shared_builder()
        provenance["shared"] = {
            "source": shared.DM32_REPO, "revision": shared.DM32_REV, "base": shared.RADIOFOUNDRY_REV,
            "patches": {name: sha256((shared.SOURCE / name).read_bytes()).hexdigest() for name in shared.PATCHES},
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
