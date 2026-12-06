# XE1POC DM-36 source

The complete corresponding source for the firmware served by this flasher is linked in [SOURCE.txt](../SOURCE.txt). It is maintained in [XE1POC DM36-firmware](https://github.com/donttellmeimcute/DM36-firmware), including every shared patch, the DM-36 overlays, codec placement maps, tests and build scripts. The launcher checks out the pinned RadioFoundry and FreeRTOS sources. RadioFoundry's license and attribution are included here.

Use the complete repository at the revision listed in SOURCE.txt. The overlay and launcher copies in this directory describe the initial bring-up and are retained for reference; they do not include subsequent firmware changes. Build the complete checkout with Python 3.11+, Node.js 22 and a C-SKY ELF compiler with newlib.

```sh
python3 tools/build_current.py --board dm36
python3 -m unittest discover -s tests -p test_dm36_codec.py
```

Factory codec profiles include DM36.NRFB.01.015, .020 and .026. The flasher obtains the matching codec from the owner's radio or backup; public images contain no factory codec bytes. The public binary is built with C-SKY GCC 14.2.0. See [the board notes](dm36.md) for compatibility and testing status.
