#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (c) 2026 lyra XE1POC
"""Build the opt-in Radioddity DB25-D PRO System Fusion image with the mobile's IAP first stage."""
import argparse
from hashlib import sha256
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
from tempfile import TemporaryDirectory

SOURCE = Path(__file__).resolve().parent
ROOT = SOURCE.parents[2]
REVISION = "ec37333f34570fe66c6a3d1bc080d60f5731c3b0"
CORE = "e89121e97a314f0ddd0475f848713ba10710d7db"
MOBILE = "72242ab0cea6bb463863e0fa5aa0bb4f8187b548"
VERSION = "v26.12b14"
# Keep the mobile's RF chips, squelch, calibration, TLE partition and PTT guards
# from Full. The board's IAP first stage and DMR glue match both source pins.
BOARD_FILES = (
    "boards/db25d/board.c", "boards/db25d/calibration_db25d.c", "boards/db25d/db25d.h",
    "boards/db25d/diag_db25d.c", "boards/db25d/flash_db25d.c", "boards/db25d/input_db25d.c",
    "boards/db25d/pins.h", "boards/db25d/radio_db25d.c", "boards/db25d/rfchip_db25d.c",
    "boards/db25d/rfchip_db25d.h", "boards/db25d/tests/host.mk", "drivers/input/sharedptt",
    "drivers/input/plugptt", "drivers/rf/bk4819", "drivers/rf/fd6818",
    "core/radio/sql_rssi.c", "core/radio/sql_rssi.h", "tests/host/sharedPttTest.c",
    "tests/host/plugPttTest.c", "tests/host/fd6818Test.c", "tests/host/fd6818shTest.c",
    "tests/host/bk4819Test.c", "tests/host/sqlRssiTest.c",
)
TESTS = ("ysfTest", "ysfCodeplugTest", "ysfEngineTest", "radioCoreTestYsf", "radioCoreTestAirInterop",
         "radioCoreTestMonitor", "hrc7000AirTest", "bootDb25dTest", "db25dCalTest",
         "sharedPttTest", "plugPttTest", "bk4819Test", "fd6818Test", "fd6818shTest")
REQUIRED = {"YSF", "P25", "NXDN", "FM", "DMR", "AUTO_DIGITAL", "MONITOR_SCAN", "HOTSPOT",
            "VFO", "NAND_STORAGE", "CPS_OPENFW", "SATELLITE_TLE", "STUB_ENTRY"}


def run(cwd, *args, env=None):
    subprocess.run(args, cwd=cwd, env=env, check=True)


def prepare(work, jobs):
    # Use the complete digital voice stack, including the WIRES-X patches
    # applied after the common builder's prepare() step.
    sys.path.insert(0, str(ROOT / "tools/languages"))
    try:
        from prepare import prepare as shared
        tree = shared(ROOT, work, dict(board="dm32", git_full=REVISION, variant="full"), jobs)
    finally:
        sys.path.pop(0)
    if subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=tree, text=True).strip() != CORE:
        raise ValueError("Unexpected RadioFoundry source")
    run(tree, "git", "fetch", "-q", "--depth=1", "origin", MOBILE)
    run(tree, "git", "restore", "--source=" + MOBILE, "--", *BOARD_FILES)
    run(tree, "git", "apply", "-C2", SOURCE / "ysf.patch")
    run(tree, "git", "fetch", "-q", "--depth=1", work / "source", REVISION)
    return tree


def build(tree, out, cross, jobs):
    timestamp = subprocess.check_output(["git", "show", "-s", "--format=%ct", REVISION],
                                        cwd=tree, text=True).strip()
    env = {k: v for k, v in os.environ.items() if not k.startswith("CONFIG_")
           and k not in ("MAKEFLAGS", "MFLAGS", "VARIANT", "RFOUNDRY_PRESET", "BUILD")}
    env.update(CROSS=cross, SOURCE_DATE_EPOCH=timestamp)
    host = tree / "tests/host"
    run(host, "make", "-s", f"-j{jobs}", *TESTS, env=env)
    for test in TESTS:
        run(host, "./" + test, env=env)
    run(host, "cc", "-std=c11", "-I../../core", "-I../../hal", "-I../../drivers", "-I.",
        "sqlRssiTest.c", "../../core/radio/sql_rssi.c", "-o", "sqlRssiTest", env=env)
    run(host, "./sqlRssiTest", env=env)
    run(tree, "make", "-s", f"-j{jobs}", "BOARD=db25d", "VARIANT=ysf", "LTO=1",
        "GITVERSION=" + REVISION[:8], "GITDIRTY=", "RFOUNDRY_GIT_TIME=" + timestamp,
        "RELEASE=" + VERSION, "all", "stack-check", env=env)
    run(tree, sys.executable, "tools/release.py", "--board", "db25d", "--variant", "ysf",
        "--version", VERSION, "--git", REVISION, "--out", out, env=env)
    m = json.loads((out / f"rfoundry-db25d-ysf-{VERSION}.json").read_text())
    missing = REQUIRED.difference(m["features"].split(","))
    if (missing or m["board"] != "db25d" or m["variant"] != "ysf" or m["codec"]["included"]
            or m["codec"]["profile"] != "db25d-018" or m["sectors"] != [0]):
        raise ValueError(f"Invalid DB25-D System Fusion build, missing {sorted(missing)}")
    info = dict(source="https://github.com/donttellmeimcute/DM32-nxdn-p25", revision=REVISION,
                radiofoundry=CORE, db25d_board=MOBILE, version=VERSION, toolchain=m["toolchain"],
                source_date_epoch=int(timestamp), patches={"ysf.patch": sha256((SOURCE / "ysf.patch").read_bytes()).hexdigest()})
    (out / "ysf-provenance.json").write_text(json.dumps(info, indent=2) + "\n")


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--out", type=Path, default=Path("dist/db25d"))
    ap.add_argument("--work", type=Path, help="Retain sources in a new directory for language builds")
    ap.add_argument("--cross", default=os.environ.get("CROSS", "csky-elf-"))
    ap.add_argument("--jobs", type=int, default=4)
    args = ap.parse_args()
    cc = shutil.which(args.cross + "gcc")
    if not cc or args.jobs < 1:
        ap.error("Specify a C-SKY GCC prefix and a positive job count")
    with TemporaryDirectory(prefix="db25d-ysf-") as tmp:
        work = args.work.resolve() if args.work else Path(tmp)
        work.mkdir(parents=True, exist_ok=True)
        if any(work.iterdir()):
            ap.error("The build directory must be empty")
        build(prepare(work, args.jobs), args.out.resolve(), str(Path(cc).absolute())[:-3], args.jobs)
