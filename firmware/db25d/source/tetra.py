#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (c) 2026 lyra XE1POC
"""Build the DB25-D PRO DBB TETRA RX experiment from the pinned handheld core and mobile drivers."""
import argparse
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
from tempfile import TemporaryDirectory
from build import BOARD_FILES, CORE, MOBILE, SOURCE

REV = "4a58fd65333adfeb1bb7700eedec481d1a1026bc"
FLAGS = ("RFOUNDRY_PRESET=custom LTO=1 CONFIG_TETRA=y CONFIG_UI_KAWAII=n CONFIG_NET_PPP=n "
         "CONFIG_DMR_IP_GATEWAY=n CONFIG_M17=y CONFIG_MDC1200=y CONFIG_DSTAR=y CONFIG_MONITOR_SCAN=y "
         "CONFIG_CW=n CONFIG_SATELLITE_TLE=n CONFIG_NET_HTTP=n CONFIG_SFR=n CONFIG_LANG_ES=y "
         "CONFIG_LANG_DEFAULT_ES=y CONFIG_TONE_SCAN=y").split()


def build(work, cross, jobs, out):
    env = {k: v for k, v in os.environ.items() if not k.startswith("CONFIG_")
           and k not in ("MAKEFLAGS", "MFLAGS", "VARIANT", "RFOUNDRY_PRESET", "BUILD")}

    def run(cwd, *args):
        subprocess.run(args, cwd=cwd, env=env, check=True)

    source = work / "source"
    tree = work / "mobile"
    run(work, "git", "init", "-q", source)
    run(source, "git", "fetch", "-q", "--depth=1", "https://github.com/donttellmeimcute/DM32-nxdn-p25.git", REV)
    run(source, "git", "checkout", "-q", "--detach", REV)
    run(source, sys.executable, "tools/build_current.py", "--tetra", "--tree", tree, "--cross", cross, "--jobs", str(jobs))
    if subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=tree, text=True).strip() != CORE:
        raise ValueError("Unexpected RadioFoundry source")
    run(tree, "git", "fetch", "-q", "--depth=1", "origin", MOBILE)
    run(tree, "git", "restore", "--source=" + MOBILE, "--", *BOARD_FILES)
    run(tree, "git", "apply", "-C2", SOURCE / "ysf.patch")
    run(tree, "git", "apply", SOURCE / "tetra.patch")
    run(tree, "git", "fetch", "-q", "--depth=1", source, REV)
    host = tree / "tests/host"
    tests = ["bk4819Test", "bootDb25dTest", "db25dCalTest", "sharedPttTest", "plugPttTest"]
    run(host, "make", "-s", f"-j{jobs}", "run-tetra", "check-tetra-ui", *tests)
    for test in tests:
        run(host, "./" + test)
    run(host, "./tetraSim", "--geom", "160x128", "--script", "tetra:call expect:screen=tetra",
        "--out", work / "mobile.png")
    stamp = subprocess.check_output(["git", "show", "-s", "--format=%ct", REV], cwd=source, text=True).strip()
    version = REV[:8] + "-tetra"
    flags = ["CROSS=" + cross, *FLAGS]
    run(tree, "make", "-s", f"-j{jobs}", "BOARD=db25d", *flags, "GITVERSION=" + version,
        "GITDIRTY=", "RFOUNDRY_GIT_TIME=" + stamp, "all", "stack-check")
    env["MAKEFLAGS"] = " ".join(flags)
    run(tree, sys.executable, "tools/release.py", "--board", "db25d", "--version", version, "--git", REV, "--out", out)
    manifest = json.loads((out / f"rfoundry-db25d-{version}.json").read_text())
    if (manifest["codec"]["included"] or manifest["codec"]["profile"] != "db25d-018"
            or "TETRA" not in manifest["features"].split(",") or manifest["sectors"] != [0]):
        raise ValueError("Unexpected mobile TETRA image")


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--cross", default=os.environ.get("CROSS", "csky-elf-"))
    ap.add_argument("--out", type=Path, default=Path("dist/tetra/db25d"))
    ap.add_argument("--jobs", type=int, default=4)
    args = ap.parse_args()
    cc = shutil.which(args.cross + "gcc")
    if not cc or args.jobs < 1:
        ap.error("Specify a C-SKY GCC prefix and a positive job count")
    with TemporaryDirectory(prefix="tetra-dbb-") as directory:
        build(Path(directory), str(Path(cc).absolute())[:-3], args.jobs, args.out.resolve())
