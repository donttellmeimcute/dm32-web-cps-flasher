#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (c) 2026 lyra XE1POC
"""Build and package the experimental DM-1701 firmware without AMBE."""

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
DM32_REPO = "https://github.com/donttellmeimcute/DM32-nxdn-p25.git"
DM32_REV = "f72c12bdd51845379db373ddcb5a7e7f4395e67c"
RADIOFOUNDRY_REV = "e89121e97a314f0ddd0475f848713ba10710d7db"
VERSION = "v26.12b11"
# Keep the CPS build timestamp reproducible across local and CI builds.
SOURCE_DATE_EPOCH = 1796500894
SHARED_ENHANCEMENTS_REV = "82dc0e338316430a7db650a18bfd5a26917e370d"
PATCHES = (
    "port.patch", "ysf-hotspot-profile.patch",
    "black-orange-theme.patch", "dstar-tx-eq.patch",
    "tier3-grant-parameters.patch", "tier3-access-alignment.patch",
    "tier3-send-completion.patch", "scanner-all-rx-bands.patch", "ysf-station-info.patch", "auto-digital.patch", "auto-mappings.patch",
    "digital-rx-audio.patch", "talkaround-key-vfo-home.patch", "dstar-shared-interop.patch",
    "battery-poll.patch",
)
HOST_TESTS = ("batteryTest", "ysfTest", "ysfEngineTest", "radioCoreTestYsf", "radioCoreTest", "dmrCallTest", "dmrCallTestAes", "t3AccessTest", "t3MsTest", "t3PduTest",
              "hrc6000DmrTest", "hrc6000AirTest", "hrc7000DmrTest", "radioFeaturesTest", "radioListenBandsTest",
              "radioListenBandsTestMonitor", "radioCoreTestMonitor", "uiSignalToolsTest", "uiFlowTest",
              "keyassignTest", "uiFlowTestDstar", "dstarLateHeaderTest")
SUBMODULES = ("cmsis-core", "cmsis-device-f4", "stm32f4xx-hal-driver", "tinyusb")
MODES = {
    "FM", "DMR", "DMR_TRUNK", "DMR_TRUNK_TX", "P25", "NXDN", "YSF", "M17", "DSTAR", "APRS", "MDC1200",
    "CW", "MONITOR_SCAN", "RSSI_GRAPH", "SATELLITE_TLE", "P25_DES", "NXDN_SCRAMBLER",
    "DSTAR_TX_EQ", "UI_COLOR", "AUTO_DIGITAL", "TALKAROUND",
}


def run(*args, cwd, env=None, capture=False):
    return subprocess.run(
        args, cwd=cwd, env=env, check=True, text=True, capture_output=capture,
    ).stdout


def prepare(work, jobs):
    dm32 = work / "dm32"
    dm32.mkdir()
    run("git", "init", "-q", cwd=dm32)
    run("git", "fetch", "-q", "--depth=1", DM32_REPO, DM32_REV, cwd=dm32)
    run("git", "checkout", "-q", "--detach", DM32_REV, cwd=dm32)

    tree = work / "firmware"
    run(sys.executable, "-c", """
from pathlib import Path
import sys
from tools.build_current import PIN, prepare

if PIN != sys.argv[2]:
    raise SystemExit("RadioFoundry revision differs from the DM-1701 source pin")
prepare(Path(sys.argv[1]), dstar=True)
""", tree, RADIOFOUNDRY_REV, cwd=dm32)
    run("git", "submodule", "update", "--init", "--depth=1", "--jobs", str(jobs),
        *(f"third_party/{name}" for name in SUBMODULES), cwd=tree)
    for patch in PATCHES:
        run("git", "apply", "--binary", SOURCE / patch, cwd=tree)
    run("git", "fetch", "-q", "--depth=1", dm32, DM32_REV, cwd=tree)
    return tree


def build(work, out, compiler, jobs):
    tree = prepare(work, jobs)
    compile_and_package(tree, work, out, compiler, jobs)


def compile_and_package(tree, work, out, compiler, jobs):
    timestamp = run("git", "show", "-s", "--format=%ct", DM32_REV, cwd=tree, capture=True).strip()
    env = {name: value for name, value in os.environ.items()
           if not name.startswith("CONFIG_") and name not in {"MAKEFLAGS", "MFLAGS", "VARIANT"}}
    env["CROSS"] = str(Path(compiler).absolute())[:-3]
    env["SOURCE_DATE_EPOCH"] = str(SOURCE_DATE_EPOCH)
    temporary = work / "tmp"
    temporary.mkdir(exist_ok=True)
    env["TMPDIR"] = str(temporary)

    host = tree / "tests/host"
    run("make", "check-run", cwd=host)
    run("make", f"-j{jobs}", *HOST_TESTS, cwd=host)
    for test in HOST_TESTS:
        run(f"./{test}", cwd=host)

    run("make", "-s", f"-j{jobs}", "BOARD=dm1701", "LTO=1", f"GITVERSION={DM32_REV[:8]}",
        "GITDIRTY=", f"RELEASE={VERSION}", f"RFOUNDRY_GIT_TIME={timestamp}",
        "all", "stack-check", cwd=tree, env=env)

    toolchain = run(compiler, "--version", cwd=tree, capture=True).splitlines()[0]
    run(sys.executable, "tools/release.py", "--board", "dm1701", "--version", VERSION,
        "--git", DM32_REV, "--toolchain", toolchain, "--out", out, cwd=tree, env=env)
    manifest = json.loads((out / f"rfoundry-dm1701-{VERSION}.json").read_text(encoding="utf-8"))
    missing = MODES.difference(manifest["features"].split(","))
    if missing:
        raise SystemExit(f"Missing firmware modes: {', '.join(sorted(missing))}")
    if manifest["codec"]["included"] is not False:
        raise SystemExit("Release must not contain the AMBE codec")
    provenance = {
        "source": DM32_REPO, "revision": DM32_REV, "radiofoundry": RADIOFOUNDRY_REV,
        "version": VERSION, "toolchain": toolchain, "source_date_epoch": SOURCE_DATE_EPOCH,
        "patches": {name: sha256((SOURCE / name).read_bytes()).hexdigest() for name in PATCHES},
    }
    (out / "provenance.json").write_text(json.dumps(provenance, indent=2) + "\n", encoding="utf-8")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cross", default=os.environ.get("CROSS", "arm-none-eabi-"))
    parser.add_argument("--jobs", type=int, default=min(os.cpu_count() or 2, 8))
    parser.add_argument("--out", type=Path, default=Path("dist"))
    parser.add_argument("--work", type=Path,
                        help="Retain the prepared source and build files in this empty directory")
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
        build(work, args.out.resolve(), str(Path(compiler).absolute()), args.jobs)
        return
    with TemporaryDirectory(prefix="dm1701-") as work:
        build(Path(work), args.out.resolve(), str(Path(compiler).absolute()), args.jobs)


if __name__ == "__main__":
    main()
