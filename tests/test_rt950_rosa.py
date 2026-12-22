# SPDX-License-Identifier: MIT
"""Release checks that need neither factory firmware nor a serial port."""
from hashlib import sha256
from pathlib import Path
import struct
import unittest
from zipfile import ZipFile

FLASHER = Path(__file__).resolve().parents[1] / "flash" / "rt950"
RELEASE = FLASHER / "rosa" / "1.46a"


class RosaRelease(unittest.TestCase):
    def test_release_pair(self):
        self.check_release(RELEASE, "RT950-Pro-Rosa-1.46a.btf", "Fuentes-Rosa-1.46a.zip", 483,
                           "2fe441e199d7d9cb2bd3094889d33247fc133598223d4a47e673dc20315a3843")
        self.check_release(RELEASE / "en", "RT950-Pro-Rosa-1.46a-en.btf", "Sources-Rosa-1.46a-en.zip", 482,
                           "eefb3cbd5d961366fcab34aaeb65a2eb25bc58707e82d1f46e91d44062f46000")
        html = (FLASHER / "index.html").read_text(encoding="utf-8")
        self.assertIn('href="rosa/1.46a/Fuentes-Rosa-1.46a.zip"', html)
        for field in ("ssb-file", "firmware-language", "rosa-language"):
            self.assertIn('id="' + field + '"', html)
        self.assertNotIn("rosa-rt950:", html)

    def check_release(self, directory, image, source, blocks, digest):
        data = (directory / image).read_bytes()
        self.assertEqual(len(data), blocks * 1024)
        self.assertEqual(data[992:1004], b"RT-950      ")
        self.assertEqual(sha256(data).hexdigest(), digest)
        adapter = (FLASHER / "rosa.js").read_text(encoding="utf-8")
        for field in (image, source, digest):
            self.assertIn(field, adapter)
        with ZipFile(directory / source) as z:
            self.assertIn("Rosa-1.46a/src/app/rosa_tiles.inc", z.namelist())
            self.assertIn(b"git=rosa-1.46a", z.read("Rosa-1.46a/src/app/rt950_cps.c"))
            if directory.name == "en":
                self.assertIn("Rosa-1.46a/include/app/rosa_language.h", z.namelist())
                self.assertIn(b"ROSA_LANG=en", z.read("Rosa-1.46a/README.md"))
            self.assertIsNone(z.testzip())
            self.assertIn(sha256(data).hexdigest(), z.read("Rosa-1.46a/README.md").decode())
            for name in ("Makefile", "LICENSE", "tools/ssb_release.py", "src/app/explore.c"):
                self.assertIn("Rosa-1.46a/" + name, z.namelist())
            for name in z.namelist():
                self.assertFalse(name.endswith(("owner_ssb.inc", ".btf", ".BTF", ".bin", ".elf")))
                self.assertNotIn("..", Path(name).parts)
                self.assertNotIn(".git", Path(name).parts)

    def test_layout_excludes_the_owner_slot(self):
        self.check_layout(RELEASE, 498, "aa8ded50142ba6c5a456d5d332c3f1bce338ea3f63b903c3625f3f69473e9d2f")
        self.check_layout(RELEASE / "en", 497, "e100addbde31e50252719cc5cdf3151888b98fb9d6dcbf194f641bb712c98e82")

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
