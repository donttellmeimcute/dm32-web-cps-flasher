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
    builds = [(radio, board, file_id, name, options, "full", version)
              for radio, board, file_id, name, options in targets]
    if folder == "dm36":
        phase2_version = tag[-8:] + "-p25p2"
        phase2_stem = f"rfoundry-dm36-{phase2_version}"
        # Before Phase 2 was published, a release only carried Full. Once either
        # Phase 2 asset appears, require its complete verified pair.
        if any(f"{phase2_stem}.{suffix}" in assets for suffix in ("json", "bin")):
            builds.append(("dm36", "dm36", "dm36", "XE1POC DM36 P25 Phase 2",
                           {}, "p25-phase2", phase2_version))
    current = {(item["board"], item["variant"]): item for item in catalog}
    current_targets = [current.get((radio, variant)) for radio, _, _, _, _, variant, _ in builds]
    names = ["SHA256SUMS"]
    for _, _, file_id, _, _, _, build_version in builds:
        names.extend(f"rfoundry-{file_id}-{build_version}.{suffix}" for suffix in ("json", "bin"))
    if has_provenance:
        names.append("provenance.json")
    # A release can replace its assets without changing the tag or firmware version.
    catalog_matches = all(item and item["version"] == build[-1] and
                          assets.get(Path(item["image"]).name, {}).get("digest") == f"sha256:{item['sha256']}"
                          for item, build in zip(current_targets, builds))
    if folder == "dm36" and ("dm36", "p25-phase2") in current and len(builds) == len(targets):
        catalog_matches = False
    if catalog_matches and all(mirrored_asset(directory / name, assets.get(name)) for name in names):
        return None

    commit, git_time = release_commit(repo, tag)
    if commit[:8] != tag[-8:]:
        raise ValueError(f"{repo} {tag} points to the wrong revision")
    managed_boards = {target[0] for target in targets}
    installed_targets = [item for item in catalog if item["board"] in managed_boards
                         and item["variant"] in ("full", "p25-phase2")]
    for item in installed_targets:
        installed = item.get("git_time") or release_commit(repo, item["git"])[1]
        if git_time < installed:
            print(f"Keeping newer installed firmware for {repo}")
            return None

    files = {"SHA256SUMS": download(repo, tag, assets, "SHA256SUMS")}
    sums = dict(line.split()[::-1] for line in files["SHA256SUMS"].decode("ascii").splitlines())
    entries = {}
    for radio, board, file_id, name, options, variant, build_version in builds:
        stem = f"rfoundry-{file_id}-{build_version}"
        manifest_name = f"{stem}.json"
        image_name = f"{stem}.bin"
        for filename in (manifest_name, image_name):
            files[filename] = download(repo, tag, assets, filename)
            if sums.get(filename) != sha256(files[filename]).hexdigest():
                raise ValueError(f"SHA256SUMS does not match {filename}")
        manifest = json.loads(files[manifest_name])
        image = manifest["image"]
        if (manifest["format"] != "rfoundry-release/1" or manifest["board"] != board
                or manifest["version"] != build_version or manifest["git_full"] != commit
                or manifest["variant"] != variant or manifest.get("build_options", {}) != options
                or manifest["codec"]["included"] is not False
                or image["file"] != image_name or image["size"] != len(files[image_name])
                or image["sha256"] != sums[image_name]):
            raise ValueError(f"Incompatible experimental firmware in {manifest_name}")
        if variant == "p25-phase2" and not {"P25", "P25_TRUNK", "P25_PHASE2"} <= set(manifest["features"].split(",")):
            raise ValueError(f"Missing Phase 2 support in {manifest_name}")
        entries[(radio, variant)] = {
            "board": radio, "variant": variant, "version": build_version, "name": f"{name} · {build_version}",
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


def replace_entries(current, entries):
    """Replace a board's published Full/Phase 2 pair without dropping other presets."""
    pending = dict(entries)
    boards = {radio for radio, _ in entries}
    result = []
    for item in current:
        key = (item["board"], item["variant"])
        if key in pending:
            result.append(pending.pop(key))
        elif item["board"] in boards and item["variant"] == "p25-phase2":
            # A newer source release without Phase 2 must not keep offering an
            # older Phase 2 image as the default for that board.
            continue
        else:
            result.append(item)
    result.extend(pending.values())
    return result


def main():
    catalog = json.loads(CATALOG.read_text(encoding="utf-8"))
    current = catalog["releases"]
    pending = [update for spec in REPOS if (update := updates(spec, current))]
    for directory, entries, files in pending:
        for name, body in files.items():
            (directory / name).write_bytes(body)
        current = replace_entries(current, entries)
        # Alternate presets remain in the catalog. Keep their referenced files
        # when pruning the old Full/Phase 2 images from this board's directory.
        referenced = {Path(item[key]).name for item in current for key in ("image", "manifest")
                      if item.get(key) and Path(item[key]).parent == directory.relative_to(ROOT)}
        for old in directory.glob("rfoundry-*"):
            if old.name not in files and old.name not in referenced:
                old.unlink()
        print(f"Prepared {', '.join(entry['name'] for entry in entries.values())}")
    if pending:
        catalog["releases"] = current
        CATALOG.write_text(json.dumps(catalog, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    else:
        print("Experimental firmware is current.")


if __name__ == "__main__":
    main()
