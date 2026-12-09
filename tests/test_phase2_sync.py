#!/usr/bin/env python3
# SPDX-License-Identifier: MIT
"""Exercise release verification and mirroring without a radio or network."""

from contextlib import ExitStack, redirect_stdout
from hashlib import sha256
import importlib.util
import io
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch


ROOT = Path(__file__).resolve().parents[1]


def module(name):
    spec = importlib.util.spec_from_file_location(name, ROOT / "tools" / f"{name}.py")
    loaded = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(loaded)
    return loaded


set_firmware = module("set_firmware")
sync = module("sync_experimental")
COMMIT = "a" * 40
GIT_TIME = 1796770800


def firmware(board, variant, commit=COMMIT):
    version = (f"{commit[:8]}-p25p2" if variant == "p25-phase2" else
               f"bringup-{commit[:8]}" if board == "dm36" else f"2026.12.08-{commit[:8]}")
    name = f"rfoundry-{board}-{version}"
    image = f"{board}:{variant}:{commit}".encode()
    manifest = {
        "format": "rfoundry-release/1", "board": board, "variant": variant,
        "version": version, "git": commit[:8], "git_full": commit, "git_time": GIT_TIME,
        "features": "DMR,P25,P25_TRUNK" + (",P25_PHASE2" if variant == "p25-phase2" else ",M17"),
        "off": "DMR_REPLAY,M17" if variant == "p25-phase2" else "",
        "image": {"file": name + ".bin", "size": len(image), "sha256": sha256(image).hexdigest()},
        "ranges": [{"addr": "0xc000", "size": len(image)}],
        "codec": {"included": False, "windows": [{"addr": "0xf0000", "size": 65536}]},
    }
    return name + ".json", manifest, image


class DM32ImportTests(unittest.TestCase):
    def setUp(self):
        self.stack = ExitStack()
        self.addCleanup(self.stack.close)
        self.root = Path(self.stack.enter_context(tempfile.TemporaryDirectory()))
        self.dest = self.root / "firmware/dm32"
        self.dest.mkdir(parents=True)
        (self.root / "data").mkdir()
        self.catalog = self.root / "data/releases.json"
        self.other = {"board": "dm36", "variant": "full", "version": "existing"}
        self.catalog.write_text(json.dumps({"releases": [self.other]}))
        self.source = self.root / "incoming"
        self.source.mkdir()
        self.stack.enter_context(patch.object(set_firmware, "ROOT", str(self.root)))
        self.stack.enter_context(patch.object(set_firmware, "DIR", str(self.dest)))
        self.stack.enter_context(patch.object(set_firmware, "stamp_pages", return_value=0))
        self.stack.enter_context(redirect_stdout(io.StringIO()))

    def write(self, release):
        filename, manifest, image = release
        (self.source / manifest["image"]["file"]).write_bytes(image)
        path = self.source / filename
        path.write_text(json.dumps(manifest))
        return path

    def test_imports_same_commit_phase2_suffix_and_keeps_other_board(self):
        full = self.write(firmware("dm32", "full"))
        phase2 = self.write(firmware("dm32", "p25-phase2"))
        set_firmware.main([phase2, full])
        rows = json.loads(self.catalog.read_text())["releases"]
        self.assertEqual([r["variant"] for r in rows[:2]], ["full", "p25-phase2"])
        self.assertNotEqual(rows[0]["version"], rows[1]["version"])
        self.assertEqual(rows[-1], self.other)
        for row in rows[:2]:
            self.assertEqual(sha256((self.root / row["image"]).read_bytes()).hexdigest(), row["sha256"])
            self.assertEqual(json.loads((self.root / row["manifest"]).read_text())["variant"], row["variant"])
        for line in (self.dest / "SHA256SUMS").read_text().splitlines():
            digest, filename = line.split()
            self.assertEqual(sha256((self.dest / filename).read_bytes()).hexdigest(), digest)

    def test_rejects_bad_phase2_before_replacing_existing_release(self):
        full = self.write(firmware("dm32", "full"))
        old = self.dest / "rfoundry-dm32-kept.bin"
        old.write_bytes(b"keep until every incoming variant is verified")
        before = self.catalog.read_bytes()
        for problem in ("board", "hash", "commit", "features", "version", "codec", "codec-overlap"):
            with self.subTest(problem=problem):
                filename, manifest, image = firmware("dm32", "p25-phase2", "b" * 40 if problem == "commit" else COMMIT)
                if problem == "board":
                    manifest["board"] = "dm36"
                elif problem == "hash":
                    image += b"damaged download"
                elif problem == "features":
                    manifest["features"] = "DMR,P25,P25_TRUNK"
                elif problem == "version":
                    manifest["version"] = "bbbbbbbb-p25p2"
                elif problem == "codec":
                    manifest["codec"]["included"] = True
                elif problem == "codec-overlap":
                    manifest["codec"]["windows"][0]["addr"] = "0xc000"
                phase2 = self.write((filename, manifest, image))
                with self.assertRaises(SystemExit):
                    set_firmware.main([full, phase2])
                self.assertTrue(old.is_file())
                self.assertEqual(self.catalog.read_bytes(), before)


class DM36MirrorTests(unittest.TestCase):
    def setUp(self):
        self.stack = ExitStack()
        self.addCleanup(self.stack.close)
        self.root = Path(self.stack.enter_context(tempfile.TemporaryDirectory()))
        self.dest = self.root / "firmware/dm36"
        self.dest.mkdir(parents=True)
        (self.root / "data").mkdir()
        self.catalog_path = self.root / "data/releases.json"
        self.other = {"board": "dm32", "variant": "multimode", "version": "unchanged"}
        self.catalog_path.write_text(json.dumps({"releases": [self.other]}))
        self.spec = next(s for s in sync.REPOS if s[1] == "dm36")
        self.releases = []
        self.bodies = {}
        self.commit = COMMIT
        self.git_time = GIT_TIME
        self.stack.enter_context(patch.object(sync, "ROOT", self.root))
        self.stack.enter_context(patch.object(sync, "CATALOG", self.catalog_path))
        self.stack.enter_context(patch.object(sync, "REPOS", (self.spec,)))
        self.stack.enter_context(patch.object(sync, "api", side_effect=self.api))
        self.stack.enter_context(patch.object(sync, "get", side_effect=lambda url, headers=None: self.bodies[url]))
        self.stack.enter_context(patch.object(sync, "release_commit", side_effect=lambda repo, ref: (self.commit, self.git_time)))
        self.stack.enter_context(redirect_stdout(io.StringIO()))

    def api(self, repo, path):
        self.assertEqual(repo, "DM36-firmware")
        self.assertEqual(path, "releases?per_page=20")
        return self.releases

    def publish(self, phase2=True, mutate=None, missing=None):
        tag = f"dm36-bringup-{self.commit[:8]}"
        files = {}
        for variant in ("full", "p25-phase2") if phase2 else ("full",):
            filename, manifest, image = firmware("dm36", variant, self.commit)
            if variant == "p25-phase2" and mutate:
                mutate(manifest)
            files[filename] = (json.dumps(manifest) + "\n").encode()
            files[manifest["image"]["file"]] = image
        files["SHA256SUMS"] = "".join(f"{sha256(body).hexdigest()}  {name}\n" for name, body in files.items()).encode()
        assets = []
        self.bodies.clear()
        for name, body in files.items():
            if missing and name.endswith(missing):
                continue
            url = f"https://github.com/donttellmeimcute/DM36-firmware/releases/download/{tag}/{name}"
            self.bodies[url] = body
            assets.append({"name": name, "state": "uploaded", "browser_download_url": url,
                           "size": len(body), "digest": "sha256:" + sha256(body).hexdigest()})
        self.releases = [{"tag_name": tag, "prerelease": True, "draft": False, "id": 1,
                          "created_at": "2026-12-08T23:00:00Z", "assets": assets}]

    def catalog(self):
        return json.loads(self.catalog_path.read_text())["releases"]

    def test_mirrors_both_verified_variants_then_is_idempotent(self):
        self.publish()
        sync.main()
        rows = self.catalog()
        self.assertEqual(rows[0], self.other)
        self.assertEqual({r["variant"] for r in rows if r["board"] == "dm36"}, {"full", "p25-phase2"})
        for row in rows[1:]:
            self.assertEqual(sha256((self.root / row["image"]).read_bytes()).hexdigest(), row["sha256"])
            self.assertEqual(json.loads((self.root / row["manifest"]).read_text())["variant"], row["variant"])
        self.assertIsNone(sync.updates(self.spec, rows))

    def test_rejects_verified_assets_with_incompatible_phase2_metadata(self):
        changes = {
            "board": lambda m: m.update(board="dm32"),
            "commit": lambda m: m.update(git_full="b" * 40),
            "features": lambda m: m.update(features="P25,P25_TRUNK"),
            "variant": lambda m: m.update(variant="full"),
            "image hash": lambda m: m["image"].update(sha256="0" * 64),
            "codec": lambda m: m["codec"].update(included=True),
        }
        for problem, mutate in changes.items():
            with self.subTest(problem=problem):
                self.publish(mutate=mutate)
                with self.assertRaises(ValueError):
                    sync.main()
                self.assertEqual(self.catalog(), [self.other])
                self.assertEqual(list(self.dest.iterdir()), [])

    def test_rejects_partial_phase2_release_and_corrupt_download(self):
        self.publish(missing="-p25p2.bin")
        with self.assertRaisesRegex(ValueError, "missing.*p25p2.bin"):
            sync.main()
        self.publish()
        url = next(u for u in self.bodies if u.endswith("-p25p2.bin"))
        self.bodies[url] += b"truncated or modified transfer"
        with self.assertRaisesRegex(ValueError, "GitHub digest mismatch"):
            sync.main()
        self.assertEqual(self.catalog(), [self.other])
        self.assertEqual(list(self.dest.iterdir()), [])

    def test_refuses_older_release_and_replaces_obsolete_phase2_on_newer_full(self):
        self.publish()
        sync.main()
        original = self.catalog()
        self.git_time -= 1
        self.commit = "b" * 40
        self.publish()
        self.assertIsNone(sync.updates(self.spec, original))
        self.assertEqual(self.catalog(), original)
        self.git_time = GIT_TIME + 1
        self.publish(phase2=False)
        sync.main()
        rows = self.catalog()
        self.assertEqual(rows[0], self.other)
        self.assertEqual([r["variant"] for r in rows if r["board"] == "dm36"], ["full"])
        self.assertFalse(any("p25p2" in p.name for p in self.dest.iterdir()))

    def test_retains_unmanaged_presets_and_their_files(self):
        image = self.dest / "rfoundry-dm36-custom.bin"
        manifest = image.with_suffix(".json")
        image.write_bytes(b"existing custom preset")
        manifest.write_text("{}")
        custom = {"board": "dm36", "variant": "custom-preset", "version": "existing",
                  "image": image.relative_to(self.root).as_posix(),
                  "manifest": manifest.relative_to(self.root).as_posix()}
        self.catalog_path.write_text(json.dumps({"releases": [self.other, custom]}))
        self.publish()
        sync.main()
        self.assertIn(custom, self.catalog())
        self.assertTrue(image.is_file())
        self.assertTrue(manifest.is_file())

    def test_older_full_only_release_cannot_remove_a_newer_phase2(self):
        current = [
            {"board": "dm36", "variant": "full", "version": "old-full", "git_time": GIT_TIME - 1},
            {"board": "dm36", "variant": "p25-phase2", "version": "newer-phase2", "git_time": GIT_TIME + 1},
        ]
        self.publish(phase2=False)
        self.assertIsNone(sync.updates(self.spec, current))


if __name__ == "__main__":
    unittest.main()
