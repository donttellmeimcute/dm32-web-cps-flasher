#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
"""Localize the Radtel menu and build images in an isolated copy of a prepared source tree."""
import argparse
from hashlib import sha256
from pathlib import Path
import re
import shutil
import subprocess
import tempfile

from build import ROOT, NAMES, read, write
from radio_locale import HERE, edit, font

PINS = {'rt1000':'aa941bad19f5a10a9ffd361ca78722b5e2608152',
        'rt950':'6c4d419b71eba8e227d9c0de322a51bbb1b755fc'}


def localize(src, board, code):
    large = board == 'rt1000'
    labels = {k:row[code] for k,row in read(HERE/'radtel.json')[board].items() if k != row[code]}
    chars, bits = font(code, labels.values())
    width = 8 if code == 'ru' else 16
    index = {cp:i for i,cp in enumerate(chars)}

    def literal(match):
        text = labels.get(match.group(1))
        if not text:
            return match.group(0)
        data = bytearray()
        for c in text:
            if ord(c) < 128:
                data.append(ord(c))
            else:
                i = index[ord(c)]
                data.extend((0x90 + i//128, 0x80 + i%128))
        return '"' + ''.join('\\%03o' % b for b in data) + '"'

    names = ['menu']
    if large:
        names += ['app','app_tools','app_bcast','app_aprs_gps','main_screen','ui']
    for name in names:
        path = src/(name+'.c')
        lines = path.read_text().splitlines(keepends=True)
        for pos,line in enumerate(lines):
            if name != 'menu' and not re.search(r'\b(ui_\w+|lcd_text\w*|app_toast)\(', line):
                continue
            if re.search(r'\b(str\w+|mem\w+|s?n?printf)\(|\btap\[', line):
                continue
            lines[pos] = re.sub(r'"([^"\\]*)"', literal, line)
        path.write_text(''.join(lines))
    if not chars:
        return
    display = src/('lcd.c' if large else 'display.c')
    header = f'''// GNU Unifont 16.0.04, GPL-2.0-or-later with font exception
enum {{ GLYPH_W = {width}, GLYPH_COUNT = {len(chars)} }};
static const unsigned char glyph_bits[] = {{
''' + ''.join(','.join(map(str,bits[i:i+32]))+',\n' for i in range(0,len(bits),32)) + '''};
static const unsigned char *menu_glyph(const char *s) {
    const unsigned char *p = (const unsigned char *)s;
    if (p[0] < 0x90 || p[1] < 0x80) return 0;
    unsigned i = (p[0] - 0x90) * 128u + (p[1] - 0x80);
    return i < GLYPH_COUNT ? glyph_bits + i * (GLYPH_W * 2) : 0;
}
'''
    display.write_text(header + display.read_text())
    if large:
        edit(display, 'for (; *s && x + f->w <= LCD_W; s++) x += lcd_char(x, y, *s, f, fg, bg);',
             '''while (*s) {
        const unsigned char *g = menu_glyph(s);
        if (x + (g ? GLYPH_W : f->w) > LCD_W) break;
        if (g) {
            lcd_bitmap(x, y, GLYPH_W, 16, g, fg, bg);
            x += GLYPH_W;
            s += 2;
        } else x += lcd_char(x, y, *s++, f, fg, bg);
    }''')
        edit(display, 'int n = 0; while (*s++) n++;\n    return n * f->w;',
             '''int n = 0;
    while (*s) {
        int wide = menu_glyph(s) != 0;
        n += wide ? GLYPH_W : f->w;
        s += wide ? 2 : 1;
    }
    return n;''')
        edit(display,'lcd_text((LCD_W - w) / 2,','lcd_text(w < LCD_W ? (LCD_W - w) / 2 : 0,')
    else:
        edit(display, 'if (x + DISPLAY_FONT_W > LCD_WIDTH)', '''const unsigned char *g = menu_glyph(str);
        if (g) {
            if (x + GLYPH_W > LCD_WIDTH || y + 16 > LCD_HEIGHT) break;
            uint16_t ink = display_theme_color(fg), paper = display_theme_color(bg);
            lcd_set_window(x, y, x + GLYPH_W - 1, y + 15);
            lcd_gram_write();
            for (unsigned i = 0; i < GLYPH_W * 16; i++) {
                uint16_t c = (g[i / 8] & (0x80 >> (i & 7))) ? ink : paper;
                lcd_write_data(c >> 8);
                lcd_write_data(c & 255);
            }
            str += 2;
            x += GLYPH_W;
            continue;
        }
        if (x + DISPLAY_FONT_W > LCD_WIDTH)''')
        menu = src/'menu.c'
        edit(menu, 'uint16_t vx = mi == MENU_THEME ? LCD_WIDTH - 10 - 6 * strlen(vstr) : LCD_WIDTH - 70;',
             f'''unsigned pixels = 0;
        for (const unsigned char *p = (const unsigned char *)vstr; *p; p++) {{
            if (*p >= 0x90 && p[1] >= 0x80) {{ p++; pixels += {width}; }}
            else pixels += 6;
        }}
        uint16_t vx = LCD_WIDTH - 10 - (pixels > 120 ? 120 : pixels);''')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--board', choices=PINS, required=True)
    parser.add_argument('--tree', type=Path, help='reuse prepared upstream sources')
    parser.add_argument('--out', type=Path, default=ROOT/'firmware')
    parser.add_argument('--jobs', type=int, default=4)
    parser.add_argument('--lang', nargs='+', choices=NAMES, default=list(NAMES))
    args = parser.parse_args()
    board = args.board
    with tempfile.TemporaryDirectory(prefix='radtel-src-') as directory:
        if not args.tree:
            from prepare import prepare_radtel
            args.tree = prepare_radtel(Path(directory), board, PINS[board])
        build_images(args, board)


def build_images(args, board):
    rev = subprocess.check_output(['git','rev-parse','HEAD'], cwd=args.tree,text=True).strip()
    if rev != PINS[board]:
        raise SystemExit('Unexpected source revision')
    dest = args.out/board
    catalog = dest/'languages.json'
    packages = read(catalog) if catalog.exists() else {}
    large = board == 'rt1000'
    with tempfile.TemporaryDirectory(prefix=board+'-') as tmp:
        tree = Path(tmp)/'firmware'
        shutil.copytree(args.tree,tree,ignore=shutil.ignore_patterns('.git','build','binary'))
        src = 'src' if large else 'src/app'
        for code in args.lang:
            shutil.copytree(args.tree/src,tree/src,dirs_exist_ok=True)
            localize(tree/src,board,code)
            make = ['make','-s',f'-j{args.jobs}']
            if large:
                subprocess.run(make, cwd=tree,check=True)
                data = (tree/'build/rt1000.bin').read_bytes()
                if not 8 <= len(data) <= 246*1024:
                    raise ValueError('Invalid image size')
            else:
                subprocess.run(make+['digital-firmware'],cwd=tree,check=True)
                subprocess.run(make+['btf','BUILD_DIR=build/digital-firmware','DV_APP=1','DV_SPEAKER=1',
                                     'DV_DMR_TX=1','DV_M17_RF=1'],cwd=tree,check=True)
                data = (tree/'build/digital-firmware/rt950-custom.BTF').read_bytes()
            dest.mkdir(parents=True,exist_ok=True)
            name = f'{board}-{code}.' + ('bin' if large else 'btf')
            (dest/name).write_bytes(data)
            packages[code] = dict(board=board+'pro',language=code,file=name,size=len(data),
                                  sha256=sha256(data).hexdigest(),git_full=rev)
            print(name,len(data),flush=True)
        write(catalog,packages)


if __name__ == '__main__':
    main()
