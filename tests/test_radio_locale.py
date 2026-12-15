# SPDX-License-Identifier: GPL-3.0-or-later
import json
from pathlib import Path
import tempfile
import unittest

from tools.languages.radio_locale import HERE, NAMES, encoded, font, prepare_bubbles


class RadioLocale(unittest.TestCase):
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

    def test_dm36_mode_and_style_in_each_localized_image(self):
        root = HERE.parents[1] / 'firmware/languages/dm36'
        for code, name in NAMES.items():
            messages = {} if code == 'en' else json.loads((HERE / f'{code}.json').read_text(encoding='utf-8'))
            points, _ = font(code, [*messages.values(), name])
            indices = {chr(point): i for i, point in enumerate(points)}
            label = encoded(messages.get('Light Pink', 'Light Pink'), code, {}, indices)
            for variant in ('full', 'p25-phase2'):
                with self.subTest(code=code, variant=variant):
                    data = (root / variant / code / f'dm36-{variant}-{code}.bin').read_bytes()
                    for text in (label, b'NXDN Scrambler', b'NXDN-S'):
                        self.assertTrue(text in data, f'Missing {text!r}')


if __name__ == '__main__':
    unittest.main()
