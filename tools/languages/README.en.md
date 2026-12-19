# DM32 firmware in English and other languages

For the standard firmware, open the [English flasher](https://donttellmeimcute.github.io/dm32-web-cps-flasher/en/flash/), choose your radio, select **Full**, then select **English** under **Firmware language**. The page language and the radio language are separate settings. No local build is needed for a published preset.

The same steps work for Spanish, Russian, Japanese and Korean. **Custom** also uses a published image whenever your selected modules match one. D-STAR requires P25. M17 requires P25, NXDN or YSF. The dedicated Satellite preset omits M17 and D-STAR. The separate Full preset retains both with satellite support.

For the Radioddity DB25-D PRO, choose **Multimode** for all supported voice modes or **C4FM / YSF** for the [earlier System Fusion build](../../firmware/db25d/source/README.md). Full remains the default.

Before writing, confirm the model, power and band. Keep backups of your codeplug, calibration and original firmware. If a download cannot be verified, reload the page when online. Do not use an image for another model or revision.

## Optional local builds

Only use these steps if you want to compile your own image. Download the flasher repository and run commands from its root on Linux or WSL. Install Git, Python 3.11 or later, GNU Make, GCC and G++. For the DM32, put the C-SKY GCC 14.3.0 toolchain with newlib on PATH. The [firmware repository](https://github.com/donttellmeimcute/DM32-nxdn-p25) includes the bootstrap scripts. Internet access is required to fetch the pinned sources.

To build Full in English or a published mode combination in Japanese, run the corresponding command.

~~~sh
python3 tools/languages/build.py --board dm32 --variant full --lang en --out dist
python3 tools/languages/build.py --board dm32 --variant modes-ysf-m17 --lang ja --out dist
~~~

The binary and its manifest are under `dist/dm32/<variant>/<language>/`. Omit `--lang` to build all five languages. The available codes are `en`, `es`, `ru`, `ja` and `ko`.

For a custom selection without a published image, use the command displayed under **Custom**. For example, to omit satellite support, run

~~~sh
python3 tools/languages/custom.py --lang en --without satellite
~~~

Use the resulting file printed by the builder. Custom combinations are subject to module dependencies and memory limits.

## Release checks

GitHub Actions builds each published DM32 preset against the commit in its release manifest. The flasher imports the complete archive together with the corresponding firmware and editor. It verifies the archive digest, board, version, enabled and disabled features, language, memory layout and individual binary hashes before publishing.
