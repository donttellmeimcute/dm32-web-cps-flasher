# SPDX-License-Identifier: MIT
"""Release checks that need neither factory firmware nor a serial port."""
from hashlib import sha256
from pathlib import Path
import struct
import unittest
from zipfile import ZipFile

FLASHER = Path(__file__).resolve().parents[1] / "flash" / "rt950"
RELEASE = FLASHER / "rosa" / "1.44"


class RosaRelease(unittest.TestCase):
    def test_release_pair(self):
        data = (RELEASE / "RT950-Pro-Rosa-1.44.btf").read_bytes()
        self.assertEqual(len(data), 478 * 1024)
        self.assertEqual(data[992:1004], b"RT-950      ")
        self.assertEqual(sha256(data).hexdigest(),
                         "54e9b921e10590d99d93bf80584c231ec18eddb7c5948bbf52ff7af648c67db4")
        with ZipFile(RELEASE / "Fuentes-Rosa-1.44.zip") as z:
            self.assertIsNone(z.testzip())
            self.assertIn(sha256(data).hexdigest(), z.read("Rosa-1.44/README.md").decode())
            for name in ("Makefile", "LICENSE", "tools/ssb_release.py", "src/app/explore.c"):
                self.assertIn("Rosa-1.44/" + name, z.namelist())
            for name in z.namelist():
                self.assertFalse(name.endswith(("owner_ssb.inc", ".btf", ".BTF", ".bin", ".elf")))
                self.assertNotIn("..", Path(name).parts)
                self.assertNotIn(".git", Path(name).parts)
        html = (FLASHER / "index.html").read_text(encoding="utf-8")
        self.assertIn('href="rosa/1.44/Fuentes-Rosa-1.44.zip"', html)
        self.assertIn('id="ssb-file"', html)
        self.assertNotIn("rosa-rt950:", html)

    def test_layout_excludes_the_owner_slot(self):
        data = (RELEASE / "rosa.ssb-layout").read_bytes()
        self.assertEqual(sha256(data).hexdigest(),
                         "a7d7cc83300072e62ac3deb6d3bdbc311316e225db00d71ff39d6b542d201838")
        self.assertEqual(data[:8], b"RT950R44")
        cursor, end = 8, 0
        while cursor < len(data):
            i, count = struct.unpack_from("<IH", data, cursor)
            self.assertGreater(count, 0)
            self.assertGreaterEqual(i, end)
            end = i + count
            self.assertLessEqual(end, 494 * 1024 - 15832)
            cursor += 6 + count
        self.assertEqual(cursor, len(data))
