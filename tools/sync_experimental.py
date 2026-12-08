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


def matches_asset(asset, body):
    return len(body) == asset["size"] and asset.get("digest") == f"sha256:{sha256(body).hexdigest()}"


def mirrored_asset(path, asset):
    return bool(asset and asset.get("state") == "uploaded" and path.is_file()
                and matches_asset(asset, path.read_bytes()))


def download(repo, tag, assets, name):
    asset = assets.get(name)
    if not asset or asset.get("state") != "uploaded":
        raise ValueError(f"{repo} {tag} is missing {name}")
    url = f"https://github.com/{OWNER}/{repo}/releases/download/{tag}/{name}"
    if asset["browser_download_url"] != url or not 0 < asset["size"] <= 4_000_000:
        raise ValueError(f"Unexpected download for {repo}/{name}")
    body = get(url)
    if not matches_asset(asset, body):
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
    directory = ROOT / "firmware" / folder
    assets = {asset["name"]: asset for asset in release["assets"]}
    has_provenance = folder == "uv390" and "provenance.json" in assets
    current = {item["board"]: item for item in catalog if item["variant"] == "full"}
    current_targets = [current[target[0]] for target in targets]
    names = ["SHA256SUMS"]
    for _, _, file_id, _, _ in targets:
        names.extend(f"rfoundry-{file_id}-{version}.{suffix}" for suffix in ("json", "bin"))
    if has_provenance:
        names.append("provenance.json")
    # A release can replace its assets without changing the tag or firmware version.
    catalog_matches = all(item["version"] == version and
                          assets.get(Path(item["image"]).name, {}).get("digest") == f"sha256:{item['sha256']}"
                          for item in current_targets)
    if catalog_matches and all(mirrored_asset(directory / name, assets.get(name)) for name in names):
        return None

    commit, git_time = release_commit(repo, tag)
    if commit[:8] != tag[-8:]:
        raise ValueError(f"{repo} {tag} points to the wrong revision")
    for item in current_targets:
        installed = item.get("git_time") or release_commit(repo, item["git"])[1]
        if git_time < installed:
            print(f"Keeping newer installed firmware for {repo}")
            return None

    files = {"SHA256SUMS": download(repo, tag, assets, "SHA256SUMS")}
    sums = dict(line.split()[::-1] for line in files["SHA256SUMS"].decode("ascii").splitlines())
    entries = {}
    for radio, board, file_id, name, options in targets:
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
                or manifest["variant"] != "full" or manifest.get("build_options", {}) != options
                or manifest["codec"]["included"] is not False
                or image["file"] != image_name or image["size"] != len(files[image_name])
                or image["sha256"] != sums[image_name]):
            raise ValueError(f"Incompatible experimental firmware in {manifest_name}")
        entries[radio] = {
            "board": radio, "variant": "full", "version": version, "name": f"{name} · {version}",
            "git": commit[:8], "git_time": git_time, "features": manifest["features"], "off": manifest.get("off"),
            "image": f"firmware/{folder}/{image_name}", "manifest": f"firmware/{folder}/{manifest_name}",
            "size": image["size"], "sha256": image["sha256"],
        }
    if has_provenance:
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
        current = [entries.get(item["board"], item) if item["variant"] == "full" else item for item in current]
        for old in directory.glob("rfoundry-*"):
            if old.name not in files:
                old.unlink()
        print(f"Prepared {', '.join(entry['name'] for entry in entries.values())}")
    if pending:
        catalog["releases"] = current
        CATALOG.write_text(json.dumps(catalog, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    else:
        print("Experimental firmware is current.")


if __name__ == "__main__":
    main()
