# XE1POC DM-36 source

This directory contains the DM-36 overlay and build launcher for the experimental firmware served by the flasher. The GPL-3.0-or-later base is [XE1POC DM32-nxdn-p25 at f72c12bd](https://github.com/donttellmeimcute/DM32-nxdn-p25/tree/f72c12bdd51845379db373ddcb5a7e7f4395e67c). That checkout includes the other integration patches, toolchain sources and build scripts. The launcher checks out [RadioFoundry e89121e9](https://github.com/RadioFoundry/RadioFoundry/tree/e89121e97a314f0ddd0475f848713ba10710d7db) and the pinned FreeRTOS source. RadioFoundry's license and attribution are included here.

In the pinned XE1POC checkout, put `bringup.patch` in `integration/dm36/` and `build_current.py` in `tools/`. Build with Python 3.11+ and a C-SKY ELF compiler with newlib.

```sh
python3 tools/build_current.py --board dm36
```

The public binary was built with C-SKY GCC 14.2.0. See [the board notes](dm36.md) for hardware and testing status.
