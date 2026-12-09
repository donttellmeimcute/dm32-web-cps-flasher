# SPDX-License-Identifier: MIT
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest


class FeatureDataTest(unittest.TestCase):
    def test_phase2_profiles_use_their_manifest_without_changing_full(self):
        base = {"FM", "DMR", "P25", "P25_TRUNK", "NXDN", "M17", "DMR_REPLAY"}
        dm32_phase2 = (base - {"DMR_REPLAY"}) | {"P25_PHASE2"}
        dm36_phase2 = dm32_phase2 - {"M17"}
        with tempfile.TemporaryDirectory() as tmp:
            data = Path(tmp) / "data"
            data.mkdir()
            files = {
                "features": {"features": [], "reported": ["P25", "P25_PHASE2"]},
                "releases": {"releases": [
                    {"board": "dm32", "variant": "full", "features": ",".join(sorted(base))},
                    {"board": "dm32", "variant": "p25-phase2", "features": ",".join(sorted(dm32_phase2))},
                    {"board": "dm36", "variant": "full", "features": ",".join(sorted(base))},
                    {"board": "dm36", "variant": "p25-phase2", "features": ",".join(sorted(dm36_phase2))},
                    {"board": "md380", "variant": "full", "features": "FM,DMR"},
                ]},
                "radios": {"radios": [
                    {"id": "dm32", "config": {"full": sorted(base)}},
                    {"id": "dm36", "config": {"full": sorted(base)}},
                ]},
            }
            for name, value in files.items():
                (data / (name + ".json")).write_text(json.dumps(value), encoding="utf-8")
            for _ in range(2):
                subprocess.run([sys.executable, str(Path(__file__).with_name("p25_data.py")), tmp],
                               check=True, capture_output=True)
            radios = {r["id"]: r for r in json.loads((data / "radios.json").read_text())["radios"]}
            self.assertEqual(set(radios["dm32"]["config"]["full"]), base)
            self.assertEqual(set(radios["dm36"]["config"]["full"]), base)
            self.assertEqual(set(radios["dm32"]["config"]["p25-phase2"]), dm32_phase2)
            self.assertEqual(set(radios["dm36"]["config"]["p25-phase2"]), dm36_phase2)
            features = json.loads((data / "features.json").read_text())
            matches = [f for f in features["features"] if f["name"] == "P25_PHASE2"]
            self.assertEqual(len(matches), 1)
            self.assertIn("experimental", matches[0]["title"])
            self.assertNotIn("no physical layer", matches[0]["help"])
            self.assertNotIn("P25_PHASE2", features["reported"])
            self.assertIn("P25", features["reported"])

    def test_optional_features_follow_the_image(self):
        base = {"P25", "NXDN", "P25_TRUNK"}
        # the patch-series images, then the current base's
        for optional in (set(), {"DV_AES", "P25_TRUNK_TX", "P25_NATIVE", "P25_PHASE2"}, {"AIR_AES"}):
            with self.subTest(optional=optional), tempfile.TemporaryDirectory() as tmp:
                data = Path(tmp) / "data"
                data.mkdir()
                files = {
                    "features": {"features": []},
                    "releases": {"releases": [{"features": ",".join(sorted(base | optional))}]},
                    "radios": {"radios": [{"id": "dm32", "config": {
                        "full": ["DMR", "DV_AES", "P25_TRUNK_TX", "AIR_AES"]}}]},
                }
                for name, value in files.items():
                    (data / (name + ".json")).write_text(json.dumps(value), encoding="utf-8")
                subprocess.run([sys.executable, str(Path(__file__).with_name("p25_data.py")), tmp],
                               check=True, capture_output=True)
                radio = json.loads((data / "radios.json").read_text(encoding="utf-8"))["radios"][0]
                self.assertEqual(set(radio["config"]["full"]), base | optional | {"DMR"})
                self.assertEqual("Trunk TX is experimental" in radio["support"], "P25_TRUNK_TX" in optional)
                self.assertEqual("AES-256 on DMR" in radio["support"], "AIR_AES" in optional)


if __name__ == "__main__":
    unittest.main()
