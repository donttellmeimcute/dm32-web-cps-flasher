# SPDX-License-Identifier: MIT
"""Stage verified RT-950 files in the Pages copy. Never edit the checkout."""
from hashlib import sha256
import json
from pathlib import Path
import re
import subprocess
import sys

REPO = "donttellmeimcute/dm32-web-cps-flasher"


def download(asset_id):
    # The workflow token stays with gh. No token or API response headers go to Pages.
    return subprocess.check_output([
        "gh", "api", "-H", "Accept: application/octet-stream",
        f"repos/{REPO}/releases/assets/{asset_id}",
    ], timeout=60)


def stage(site, fetch=download, verify_pending=False):
    app = site / "flash/rt950"
    spec = json.loads((app / "edition.json").read_text(encoding="utf8"))
    version = spec["version"]
    if not re.fullmatch(r"[0-9]+[.][0-9]+[a-z]?", version):
        raise ValueError("Invalid RT-950 version")
    names = {f"RT950-Pro-Rosa-{version}.btf", f"en/RT950-Pro-Rosa-{version}-en.btf",
             "rosa.ssb-layout", "en/rosa.ssb-layout"}
    if set(spec["assets"]) != names:
        raise ValueError("Unexpected RT-950 asset list")
    source = app / "rosa" / f"Fuentes-Rosa-{version}.zip"
    dest = source.parent / version
    if dest.exists():
        raise ValueError("Keep this edition out of the public git tree")
    ready = source.is_file() and sha256(source.read_bytes()).hexdigest() == spec["sourceSHA256"]
    if not ready:
        if source.exists():
            print("::warning::RT-950 source ZIP does not match this build")
        print(f"RT-950 {version} pending {source.name}. Local file mode available.")
        if not verify_pending:
            return False
    adapter = (app / "rosa.js").read_text(encoding="utf8")
    assets = {}
    for name, item in spec["assets"].items():
        if not isinstance(item["id"], int) or item["id"] <= 0:
            raise ValueError("Invalid asset ID")
        data = fetch(item["id"])
        digest = sha256(data).hexdigest()
        if digest != item["sha256"] or digest not in adapter:
            raise ValueError(f"RT-950 checksum mismatch: {name}")
        assets[name] = data
    if not ready:
        print("RT-950 draft verified. No new firmware staged.")
        return False
    html = app / "index.html"
    text = html.read_text(encoding="utf8")
    flag = 'data-rosa="pending"'
    if text.count(flag) != 1 or source.name not in text:
        raise ValueError("RT-950 page and release do not match")
    for name, data in assets.items():
        path = dest / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(data)
    html.write_text(text.replace(flag, 'data-rosa="ready"'), encoding="utf8")
    print(f"RT-950 {version} verified. Both languages and SSB layouts staged.")
    return True


if __name__ == "__main__":
    stage(Path(sys.argv[1]), verify_pending="--verify-pending" in sys.argv[2:])
