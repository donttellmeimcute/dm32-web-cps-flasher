# SPDX-License-Identifier: MIT
"""Release checks that need neither factory firmware nor a serial port."""
from hashlib import sha256
from pathlib import Path
import struct
import unittest
from zipfile import ZipFile

FLASHER = Path(__file__).resolve().parents[1] / "flash" / "rt950"
RELEASE = FLASHER / "rosa" / "1.48d"


class RosaRelease(unittest.TestCase):
    def test_release_pair(self):
        self.check_release(RELEASE, "RT950-Pro-Rosa-1.48d.btf", "Fuentes-Rosa-1.48d.zip", 473,
                           "1809be9f105547d3485529034616434e2bca2c96c211f3cf96554b9ca8954af8",
                           "ed31387b3f965610baf1536a82cf1ea764d8b7c7f7e22cd626319c40cfc90381")
        self.check_release(RELEASE / "en", "RT950-Pro-Rosa-1.48d-en.btf", "Sources-Rosa-1.48d-en.zip", 472,
                           "0804da4cb6357ab5f59006a000cc4ec7312853eaa12838bff65b5dd2f4376b61",
                           "8ddeee7190ccdf31b0920e94212e882f9ca0634dfbcb646a4a01666b31e5b82f")
        html = (FLASHER / "index.html").read_text(encoding="utf-8")
        self.assertIn('href="rosa/1.48d/Fuentes-Rosa-1.48d.zip"', html)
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
        self.assertEqual(sha256((directory / source).read_bytes()).hexdigest(), source_digest)
        with ZipFile(directory / source) as z:
            self.assertIn("Rosa-1.48d/src/app/rosa_tiles.inc", z.namelist())
            self.assertIn(b"git=rosa-1.48d", z.read("Rosa-1.48d/src/app/rt950_cps.c"))
            if directory.name == "en":
                self.assertIn("Rosa-1.48d/include/app/rosa_language.h", z.namelist())
                self.assertIn(b"ROSA_LANG=en", z.read("Rosa-1.48d/README.md"))
            self.assertIsNone(z.testzip())
            self.assertIn(sha256(data).hexdigest(), z.read("Rosa-1.48d/README.md").decode())
            for name in ("Makefile", "LICENSE", "tools/ssb_release.py", "src/app/explore.c",
                         "tools/test_dmr_onset.py", "src/drivers/tx_supply.inc", "src/app/rosa_channel.inc"):
                self.assertIn("Rosa-1.48d/" + name, z.namelist())
            for name in z.namelist():
                self.assertFalse(name.endswith(("owner_ssb.inc", ".btf", ".BTF", ".bin", ".elf")))
                self.assertNotIn("..", Path(name).parts)
                self.assertNotIn(".git", Path(name).parts)

    def test_layout_excludes_the_owner_slot(self):
        self.check_layout(RELEASE, 489, "31f9c77897dee2c343e99c32e056ca4d1a7ede85bb4819b4aee298ec63a43efb")
        self.check_layout(RELEASE / "en", 488, "b7823209caeb23fd99b8153f881091309aba03265b66ab8420c54477191491ba")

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
