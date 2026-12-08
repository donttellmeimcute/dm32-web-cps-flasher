#!/usr/bin/env python3
# SPDX-License-Identifier: MIT
"""Install the latest verified experimental firmware from the two public firmware repos."""

from datetime import datetime
from hashlib import sha256
import json
import os
from pathlib import Path
import re
from urllib.parse import quote
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parent.parent
CATALOG = ROOT / "data/releases.json"
OWNER = "donttellmeimcute"
REPOS = (
    ("MD-UV390-firmware", "uv390", "uv390-", "", (
        ("mduv390-5w", "mduv380", "mduv380", "TYT MD-UV390 (5 W)", {"POWER": "5w"}),
        ("mduv390-10w", "mduv380", "mduv380-10w", "TYT MD-UV390 Plus (10 W)", {"POWER": "10w"}),
    )),
    ("DM36-firmware", "dm36", "dm36-bringup-", "dm36-", (
        ("dm36", "dm36", "dm36", "XE1POC DM36", {}),
    )),
)


def get(url, headers=None):
    request = Request(url, headers={"User-Agent": "XE1POC-web-flasher", **(headers or {})})
    with urlopen(request, timeout=30) as response:
        return response.read()


def api(repo, path):
    headers = {"Accept": "application/vnd.github+json"}
    if token := os.environ.get("GH_TOKEN"):
        headers["Authorization"] = f"Bearer {token}"
    return json.loads(get(f"https://api.github.com/repos/{OWNER}/{repo}/{path}", headers))


def release_commit(repo, ref):
    commit = api(repo, f"commits/{quote(ref, safe='')}")
    date = datetime.fromisoformat(commit["commit"]["committer"]["date"])
    return commit["sha"], int(date.timestamp())


def download(repo, tag, assets, name):
    asset = assets.get(name)
    if not asset or asset.get("state") != "uploaded":
        raise ValueError(f"{repo} {tag} is missing {name}")
    url = f"https://github.com/{OWNER}/{repo}/releases/download/{tag}/{name}"
    if asset["browser_download_url"] != url or not 0 < asset["size"] <= 4_000_000:
        raise ValueError(f"Unexpected download for {repo}/{name}")
    body = get(url)
    if len(body) != asset["size"] or asset.get("digest") != f"sha256:{sha256(body).hexdigest()}":
        raise ValueError(f"GitHub digest mismatch for {repo}/{name}")
    return body


def updates(spec, catalog):
    repo, folder, tag_prefix, version_drop, targets = spec
    releases = api(repo, "releases?per_page=20")
    candidates = (item for item in releases if item["prerelease"] and not item["draft"]
                  and re.fullmatch(re.escape(tag_prefix) + r"[0-9a-f]{8}", item["tag_name"]))
    # The API order can favor an older manually marked release. GitHub's created_at is the tagged commit's date.
    release = max(candidates, key=lambda item: (item["created_at"], item["id"]), default=None)
    if release is None:
        return None
    tag = release["tag_name"]
    version = tag.removeprefix(version_drop)
    assets = {asset["name"]: asset for asset in release["assets"]}
    targets = [(*target, "full") for target in targets]
    satellite = f"rfoundry-dm36-satellite-{version}.json"
    if folder == "dm36" and satellite in assets:
        targets.append(("dm36", "dm36", "dm36-satellite", "XE1POC DM36 Satellite Tracking", {}, "satellite"))
    current = {(item["board"], item["variant"]): item for item in catalog}
    current_targets = [current.get((target[0], target[-1])) for target in targets]
    if all(item and item["version"] == version for item in current_targets):
        return None

    commit, git_time = release_commit(repo, tag)
    if commit[:8] != tag[-8:]:
        raise ValueError(f"{repo} {tag} points to the wrong revision")
    for item in filter(None, current_targets):
        installed = item.get("git_time") or release_commit(repo, item["git"])[1]
        if git_time < installed:
            print(f"Keeping newer installed firmware for {repo}")
            return None

    directory = ROOT / "firmware" / folder
    files = {"SHA256SUMS": download(repo, tag, assets, "SHA256SUMS")}
    sums = dict(line.split()[::-1] for line in files["SHA256SUMS"].decode("ascii").splitlines())
    entries = {}
    for radio, board, file_id, name, options, variant in targets:
        stem = f"rfoundry-{file_id}-{version}"
        manifest_name = f"{stem}.json"
        image_name = f"{stem}.bin"
        for filename in (manifest_name, image_name):
            files[filename] = download(repo, tag, assets, filename)
            if sums.get(filename) != sha256(files[filename]).hexdigest():
                raise ValueError(f"SHA256SUMS does not match {filename}")
        manifest = json.loads(files[manifest_name])
        image = manifest["image"]
        if (manifest["format"] != "rfoundry-release/1" or manifest["board"] != board
                or manifest["version"] != version or manifest["git_full"] != commit
                or manifest["variant"] != variant or manifest.get("build_options", {}) != options
                or manifest["codec"]["included"] is not False
                or image["file"] != image_name or image["size"] != len(files[image_name])
                or image["sha256"] != sums[image_name]):
            raise ValueError(f"Incompatible experimental firmware in {manifest_name}")
        if variant == "satellite" and "SATELLITE_TLE" not in manifest["features"].split(","):
            raise ValueError(f"{manifest_name} lacks Satellite Tracking")
        entries[radio, variant] = {
            "board": radio, "variant": variant, "version": version, "name": f"{name} · {version}",
            "git": commit[:8], "git_time": git_time, "features": manifest["features"], "off": manifest.get("off"),
            "image": f"firmware/{folder}/{image_name}", "manifest": f"firmware/{folder}/{manifest_name}",
            "size": image["size"], "sha256": image["sha256"],
        }
    if folder == "uv390" and "provenance.json" in assets:
        files["provenance.json"] = download(repo, tag, assets, "provenance.json")
        if json.loads(files["provenance.json"])["port"] != commit:
            raise ValueError(f"{repo} {tag} has mismatched provenance")
    files["SOURCE.txt"] = f"Corresponding source\nhttps://github.com/{OWNER}/{repo}/tree/{commit}\n".encode()
    return directory, entries, files


def main():
    catalog = json.loads(CATALOG.read_text(encoding="utf-8"))
    current = catalog["releases"]
    pending = [update for spec in REPOS if (update := updates(spec, current))]
    for directory, entries, files in pending:
        for name, body in files.items():
            (directory / name).write_bytes(body)
        updated_names = [entry["name"] for entry in entries.values()]
        current = [entries.pop((item["board"], item["variant"]), item) for item in current]
        current.extend(entries.values())
        retained = {ROOT / item[field] for item in current for field in ("image", "manifest")}
        for old in directory.glob("rfoundry-*"):
            if old.name not in files and old not in retained:
                old.unlink()
        print(f"Prepared {', '.join(updated_names)}")
    if pending:
        catalog["releases"] = current
        CATALOG.write_text(json.dumps(catalog, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    else:
        print("Experimental firmware is current.")


if __name__ == "__main__":
    main()
