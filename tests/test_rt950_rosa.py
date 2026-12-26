# SPDX-License-Identifier: MIT
"""Release checks that need neither factory firmware nor a serial port."""
from hashlib import sha256
from pathlib import Path
import json
import sys
import tempfile
import shutil
import struct
import unittest
from zipfile import ZipFile

FLASHER = Path(__file__).resolve().parents[1] / "flash" / "rt950"
RELEASE = FLASHER / "rosa" / "1.50e"


class RosaStage(unittest.TestCase):
    def test_web_binaries_and_source_status_are_independent(self):
        sys.path.insert(0, str(FLASHER.parents[1] / "tools"))
        try:
            from stage_rt950 import stage
        finally:
            sys.path.pop(0)
        with tempfile.TemporaryDirectory() as tmp:
            site = Path(tmp)
            app = site / "flash/rt950"
            (app / "rosa").mkdir(parents=True)
            spec = json.loads((FLASHER / "edition.json").read_text(encoding="utf8"))
            spec["sourceSHA256"] = sha256(b"test archive").hexdigest()
            (app / "edition.json").write_text(json.dumps(spec))
            archive = app / "rosa" / f"Fuentes-Rosa-{spec['version']}.zip"
            (app / "rosa.js").write_text("", encoding="utf8")
            with self.assertRaisesRegex(ValueError, "checksum mismatch"):
                stage(site, lambda _: b"unexpected asset")
            self.assertFalse((app / "rosa" / spec["version"]).exists())
            assets = {item["id"]: name.encode() for name, item in spec["assets"].items()}
            for item in spec["assets"].values():
                item["sha256"] = sha256(assets[item["id"]]).hexdigest()
            (app / "edition.json").write_text(json.dumps(spec))
            (app / "rosa.js").write_text(json.dumps(spec))
            for body, expected in ((None, "pending"), (b"test archive", "ready")):
                with self.subTest(expected=expected), tempfile.TemporaryDirectory() as work:
                    copy = Path(work) / "flash/rt950"
                    shutil.copytree(app, copy)
                    html = copy / "index.html"
                    html.write_text(f'data-rosa="pending" data-source="pending" {archive.name}')
                    if body is not None:
                        (copy / "rosa" / archive.name).write_bytes(body)
                    self.assertTrue(stage(Path(work), assets.__getitem__))
                    self.assertIn('data-rosa="ready"', html.read_text())
                    self.assertIn(f'data-source="{expected}"', html.read_text())
                    for name, item in spec["assets"].items():
                        self.assertEqual((copy / "rosa" / spec["version"] / name).read_bytes(), assets[item["id"]])

    def test_release_metadata(self):
        spec = json.loads((FLASHER / "edition.json").read_text(encoding="utf8"))
        self.assertEqual(spec["version"], RELEASE.name)
        js = (FLASHER / "rosa.js").read_text(encoding="utf8")
        html = (FLASHER / "index.html").read_text(encoding="utf8")
        self.assertIn("Rosa 1.50e UHF7", html)
        self.assertIn("rosa150e7", html)
        self.assertIn("volume rises more slowly", html)
        self.assertIn("microphone noise", html)
        self.assertIn("standard silence", html)
        self.assertIn("late DMR packets", html)
        self.assertIn("TMO clock CRC OK", html)
        self.assertIn("Genderfluid", html)
        self.assertIn("P25 Phase 2", html)
        self.assertEqual(len(spec["assets"]), 4)
        for entry in spec["assets"].values():
            self.assertIn(entry["sha256"], js)
        source = RELEASE.parent / f"Fuentes-Rosa-{RELEASE.name}.zip"
        if RELEASE.exists():
            self.assertIn('data-rosa="ready"', html)
            verified = source.is_file() and sha256(source.read_bytes()).hexdigest() == spec["sourceSHA256"]
            self.assertIn('data-source="ready"' if verified else 'data-source="pending"', html)
        else:
            self.assertIn('data-rosa="pending"', html)
            self.assertIn('id="pending-info"', html)


@unittest.skipUnless(RELEASE.exists(), "Binary checks run in the staged Pages artifact")
class RosaRelease(unittest.TestCase):
    def test_release_pair(self):
        self.check_release(RELEASE, "RT950-Pro-Rosa-1.50e.btf", "Fuentes-Rosa-1.50e.zip", 502,
                           "da96e981f08028de8c812f7181e041387509ff5d316c3be1101a6b4621b50152",
                           "211f0ac00b39926073bd924d877d9176d0c3eb17811790b1e30209209b77b57b")
        self.check_release(RELEASE / "en", "RT950-Pro-Rosa-1.50e-en.btf", "Fuentes-Rosa-1.50e.zip", 501,
                           "791bac1c4c5e1444bf87b8bb6da743c5166303e21b7ad427e1927e5881193928",
                           "211f0ac00b39926073bd924d877d9176d0c3eb17811790b1e30209209b77b57b")
        html = (FLASHER / "index.html").read_text(encoding="utf-8")
        self.assertIn('href="rosa/Fuentes-Rosa-1.50e.zip"', html)
        for field in ("ssb-file", "firmware-language", "rosa-language"):
            self.assertIn('id="' + field + '"', html)
        self.assertNotIn("rosa-rt950:", html)

    def check_release(self, directory, image, source, blocks, digest, source_digest):
        data = (directory / image).read_bytes()
        self.assertEqual(len(data), blocks * 1024)
        self.assertEqual(data[992:1004], b"RT-950      ")
        self.assertEqual(sha256(data).hexdigest(), digest)
        adapter = (FLASHER / "rosa.js").read_text(encoding="utf-8")
        for field in (image, source, digest):
            self.assertIn(field, adapter)
        if not (RELEASE.parent / source).is_file():
            self.assertIn('data-source="pending"', (FLASHER / "index.html").read_text(encoding="utf8"))
            return
        self.assertEqual(sha256((RELEASE.parent / source).read_bytes()).hexdigest(), source_digest)
        with ZipFile(RELEASE.parent / source) as z:
            self.assertIn("Rosa-1.50e/src/app/rosa_tiles.inc", z.namelist())
            self.assertIn(b"git=rosa-1.50e-UHF7", z.read("Rosa-1.50e/src/app/rt950_cps.c"))
            if directory.name == "en":
                self.assertIn("Rosa-1.50e/include/app/rosa_language.h", z.namelist())
                self.assertIn(b"ROSA_LANG=en", z.read("Rosa-1.50e/README.md"))
            self.assertIsNone(z.testzip())
            self.assertIn(sha256(data).hexdigest(), z.read("Rosa-1.50e/README.md").decode())
            for name in ("Makefile", "LICENSE", "tools/ssb_release.py", "src/app/explore.c",
                         "include/app/rx_range.h", "tools/test_wide_rx.py", "tools/test_wide_digital.py", "tools/test_dmr_continuity.py", "tools/test_dmr_onset.py", "src/drivers/tx_supply.inc", "src/app/rosa_channel.inc",
                         "tools/test_uhf_profile.py", "tools/test_p25_headroom.py",
                         "tools/test_p25_file.py", "tools/test_tetra_file.py", "tools/test_genderfluid.py",
                         "tools/test_dmr_extended.py", "tools/test_dmr_reorder.py",
                         "tools/test_dmr_link_level.py", "tools/test_tetra_metric.py",
                         "tools/test_tmo_clock.py", "tools/test_bsch_clock.py",
                         "tools/test_bsch_fixture.py", "tools/test_bsch_arm.py",
                         "src/app/bs_code.inc", "tools/test_fm_mic.py", "third_party/dm32-tetra/THIRD_PARTY"):
                self.assertIn("Rosa-1.50e/" + name, z.namelist())
            for name in z.namelist():
                self.assertFalse(name.endswith(("owner_ssb.inc", ".btf", ".BTF", ".bin", ".elf")))
                self.assertNotIn("..", Path(name).parts)
                self.assertNotIn(".git", Path(name).parts)

    def test_layout_excludes_the_owner_slot(self):
        self.check_layout(RELEASE, 518, "4e29267fe05fc409a71b6dabb60002e0e97ec2faef0366f2f618bc7f4b1b6ae0")
        self.check_layout(RELEASE / "en", 517, "f9cbeb8ca607f6d16b227f18a0a2de2e707362238bba5754e8f02835a9674ea8")

    def check_layout(self, directory, blocks, digest):
        data = (directory / "rosa.ssb-layout").read_bytes()
        self.assertEqual(sha256(data).hexdigest(), digest)
        self.assertIn(digest, (FLASHER / "rosa.js").read_text(encoding="utf-8"))
        self.assertEqual(data[:8], b"RT950R44")
        # Check the actual public image against the reserved layout size.
        base = next(directory.glob("*.btf")).read_bytes()
        body_size = blocks * 1024 - 15832
        self.assertFalse(base[body_size:].strip(b"\xff"))
        cursor, end = 8, 0
        while cursor < len(data):
            i, count = struct.unpack_from("<IH", data, cursor)
            self.assertGreater(count, 0)
            self.assertGreaterEqual(i, end)
            end = i + count
            self.assertLessEqual(end, blocks * 1024 - 15832)
            cursor += 6 + count
        self.assertEqual(cursor, len(data))
