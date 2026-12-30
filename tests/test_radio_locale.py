# SPDX-License-Identifier: GPL-3.0-or-later
import json
from pathlib import Path
import tempfile
import unittest

from tools.languages.radio_locale import HERE, NAMES, encoded, font, prepare_bubbles


class RadioLocale(unittest.TestCase):
    def test_channel_delete_and_aprs_format_labels(self):
        hint = '{OK change  hold OK save  # delete|OK change  # delete}'
        for code in NAMES:
            if code == 'en':
                continue
            with self.subTest(code=code):
                labels = json.loads((HERE / f'{code}.json').read_text(encoding='utf-8'))
                for source in ('Cancel', 'Yes, delete', 'Delete from all zones?', "Couldn't delete channel",
                               'Channel deleted', 'Uncompressed', '{Beacon format|Format}',
                               '{DMR protocol|DMR mode}'):
                    self.assertTrue(labels[source].strip())
                    self.assertNotEqual(labels[source], source)
                self.assertEqual(labels['Base-91'], 'Base-91')
                self.assertRegex(labels[hint], r'^\{[^|]*#[^|]*\|[^|]*#[^|]*\}$')

    def test_only_bubbles_font_dispatch_changes(self):
        with tempfile.TemporaryDirectory() as tmp:
            ui = Path(tmp)
            path = ui / 'custom_ui.inc'
            prepare_bubbles(ui)
            self.assertFalse(path.exists())
            path.write_text('#if CONFIG_UI_BUBBLE_FONT\nstatic color_t cu_mix(void);\n'
                            '#include "fonts/saira_bold.inc"\n#endif\n'
                            '#if CONFIG_UI_BUBBLE_FONT\n/* layout */\n#endif\n')
            prepare_bubbles(ui)
            source = path.read_text()
            self.assertIn('#if CONFIG_UI_BUBBLE_FONT && !UI_EXTENDED\nstatic color_t cu_mix', source)
            self.assertIn('#if CONFIG_UI_BUBBLE_FONT\n/* layout */', source)
            prepare_bubbles(ui)
            self.assertEqual(path.read_text(), source)

    def test_bubbles_style_and_script_in_each_image(self):
        root = HERE.parents[1]
        releases = json.loads((root / 'data/releases.json').read_text(encoding='utf-8'))['releases']
        for code, name in NAMES.items():
            messages = {} if code == 'en' else json.loads((HERE / f'{code}.json').read_text(encoding='utf-8'))
            points, bitmap = font(code, [*messages.values(), name])
            indices = {chr(point): i for i, point in enumerate(points)}
            label = encoded(messages.get('Light Pink', 'Light Pink'), code, {}, indices)
            for row in releases:
                board, variant = row['board'], row['variant']
                if board not in ('dm32', 'dm36') or 'UI_BUBBLES' not in row['features'].split(','):
                    continue
                with self.subTest(board=board, code=code, variant=variant):
                    folder = root / 'firmware/languages' / board / variant / code
                    data = (folder / f'{board}-{variant}-{code}.bin').read_bytes()
                    self.assertTrue(label in data, 'Missing Light Pink translation')
                    if bitmap:
                        self.assertTrue(bitmap in data, 'Missing script font')
                    if board == 'dm36' and 'NXDN_SCRAMBLER' in row['features'].split(','):
                        self.assertTrue(b'NXDN Scrambler' in data and b'NXDN-S' in data)


if __name__ == '__main__':
    unittest.main()
