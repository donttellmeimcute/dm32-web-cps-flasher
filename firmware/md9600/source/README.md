# TYT MD-9600 / Retevis RT90 · v26.12b13

## Full · digital voice

Choose **TYT MD-9600 → Full** and your radio language in the web flasher.
Open **Mode** in the VFO quick menu or edit a saved channel to choose **YSF**
(Yaesu System Fusion), **M17** or **D-STAR**. Full also includes FM, DMR
(including Tier III), P25 Phase 1, conventional NXDN48/96 and receive-only AUTO.
For YSF, set your source callsign in the CPS and match the other station’s
DG-ID and voice profile. The mode selector has one YSF entry.

Full retains the USB serial CPS connection and regular hotspot. It includes
APRS, MDC-1200, CW, Monitor Scan and satellite TLE support. For USB networking,
DMR IP services, a single-frequency repeater or split hotspot, choose **USB
network + SFR**. That option uses the original v26.12b12 binaries and lacks
YSF, M17 and D-STAR. The [upstream board notes](https://github.com/RadioFoundry/RadioFoundry/blob/72242ab0cea6bb463863e0fa5aa0bb4f8187b548/boards/md9600/board.toml)
report dropped frames in SFR. The two sets of features exceed the available memory
when built together. P25 Phase 2, airband AM and broadcast FM are unavailable.

**Experimental on every revision.** Check the original firmware version,
keep a stock firmware and codeplug backup, and confirm the board revision
before use. The flasher preserves the radio's codec sectors. This build has
passed software tests and ARM stack checks. Boot, RF performance and audio
still need verification on physical radios. The HR_C6000 approximates the M17
and D-STAR transmit pulse shapes. See the [hardware and recovery notes](https://github.com/RadioFoundry/RadioFoundry/blob/72242ab0cea6bb463863e0fa5aa0bb4f8187b548/docs/spec/hardware-md9600.md).

The [shared build helper](../../dm1701/source/build.py) prepares the STM32F405
and HR_C6000 digital modes from [DM32-nxdn-p25 at f72c12bd](https://github.com/donttellmeimcute/DM32-nxdn-p25/tree/f72c12bdd51845379db373ddcb5a7e7f4395e67c)
and [RadioFoundry at e89121e9](https://github.com/RadioFoundry/RadioFoundry/tree/e89121e97a314f0ddd0475f848713ba10710d7db).
[build.py](build.py) restores the MD-9600 radio, calibration, storage and
codec files from RadioFoundry at 72242ab0. [multimode.patch](multimode.patch)
routes decoded audio through the modem's prompt FIFO, uses fixed-point Codec 2
for M17 and allocates the task stacks. The manifest's git fields identify the
MD-9600 board source. The build uses its timestamp as SOURCE_DATE_EPOCH.
[Provenance](../provenance.json) lists all three revisions and local patch hashes.

## Earlier releases and USB network + SFR

## Lectura de batería · v26.12b12

[El cambio de batería](battery-poll.patch) toma una lectura al iniciar y después cada 60 segundos.
Las lecturas bajas o fallidas se vuelven a comprobar cada segundo. La primera detección puede
tardar un minuto y se aplaza durante la transmisión y los 3 segundos siguientes. Los modelos
con alimentación externa conservan la frecuencia de lectura de la fuente.

## Talk Around y VFO · v26.12b11

El MD-9600, el RT90, el MD-380 (UHF o VHF), el DB25-D PRO, el DM-1801 Pro y el RT10 permiten asignar **Talk Around** a una tecla para responder directamente en la frecuencia de recepción de un canal FM o DMR. En modelos con la tecla Atrás y VFO, mantén presionada **Atrás** en Inicio para abrir el VFO guardado.

En el RT10, lee el codeplug con el CPS web, abre **Radio → Modo directo (teclas laterales del RT10)**, marca las pulsaciones de SK1 o SK2 y escribe el codeplug al radio.

The v26.12b12 build includes multi-band VFO scanning and retains the shared DMR Tier III
transmit correction on RadioFoundry
[`72242ab0cea6bb463863e0fa5aa0bb4f8187b548`](https://github.com/RadioFoundry/RadioFoundry/tree/72242ab0cea6bb463863e0fa5aa0bb4f8187b548),
the same source revision used for the previous `rf-72242ab0` image on this site.
The Tier III changes are in [dmr-tier3-tx.patch](dmr-tier3-tx.patch). The VFO
scanner changes are in [scanner-rx-bands.patch](scanner-rx-bands.patch), adapted
to this source revision with its existing omission-list capacity and range-start
behavior.

## VFO scanning across receive bands

The VFO scanner visits both supported receive intervals, 136–174 and 400–480 MHz,
by default. It skips the gap between them and wraps after the upper limit. A
user-defined range can also span both bands while preserving its frequency grid.
Cancel and PTT while searching restore the original receive frequency, transmit
split and mode. The transmit limits and hardware band table are unchanged.

The USB network + SFR image uses the original VFO scanner. Monitor Scan is available in Full.

## DMR Tier III correction retained

The system's control channel and voice grants choose the timeslot and repeater
framing. A conventional contact override or timeslot shortcut cannot replace
that selection. A configured system Radio ID also works when the radio-wide
DMR ID is unset.

Trunked voice and control/data access do not send a conventional Tier II base
station activation or retry one after a failed aligned start. The modem still
requires valid slot timing before keying the transmitter.

An immediate refusal from the modem clears the pending control transmission
state, allowing the next attempt and channel retunes to proceed.

The hardware revision selection, calibration checks, transmit enable setting,
codec placement and feature set remain those of the pinned MD-9600 source.
The existing experimental hardware notice still applies; these changes have
been checked with host simulations and an ARM build, and require an RF test
with a physical radio and Tier III system.

## Reproduce Full v26.12b13

From the root of this flasher repository, with Git, Python 3.11+, Make, a host C
compiler and xPack GNU Arm Embedded GCC 14.2.1-1.1 with newlib-nano, run

```sh
python3 firmware/md9600/source/build.py --out dist/md9600
python3 tools/languages/build.py --board md9600 --variant full --out dist/languages
cd dist/md9600
sha256sum --check SHA256SUMS
```

Use `--cross /path/to/arm-none-eabi-` if the compiler is not in `PATH`.
`--work /path/to/empty-directory` keeps the prepared source, host tests and
build products. The script fetches the exact source revision and its pinned
submodules, applies the listed patches, runs the radio/Tier III/HR_C6000, scanner and UI
regressions,
builds the firmware, checks task stacks and packages the application without
the proprietary AMBE codec. The generated `provenance.json` records the source
revision and SHA-256 of every local patch.

The [previous build helper](https://github.com/donttellmeimcute/dm32-web-cps-flasher/tree/39906f65e4f38cbf40ae053508a7dcb967e203f0/firmware/md9600/source)
and [network provenance](../network-provenance.json) describe v26.12b12,
built with Arm GNU Toolchain 14.3.Rel1. The web catalog gives this image the
preset name `network`. The radio still reports its original preset `full`.

Preserve the source files' individual license and copyright notices. The flasher
obtains the AMBE codec locally from the user's radio or stock firmware.

## Receive-only AUTO mode

Select AUTO in the VFO Mode tile or channel editor. AUTO tests the board's DMR and available air-interface decoders on the selected frequency. The DMR Tier III follower validates the control message, uses matching programmed channels and accepts group grants regardless of the contact list. P25 Phase 1 uses known and broadcast identifiers. PTT, data access and automatic modem transmissions are inhibited while AUTO owns the receiver. Loss of decodable signaling restarts acquisition.

Host checks cover an invalid control CRC, a valid unlisted talkgroup grant, a missing logical channel, PTT during reception and loss of the site. Over-the-air acquisition and audio require testing on each hardware revision. NXDN conventional reception depends on the board's symbol receiver. P25 Phase 2 speech and NXDN trunk following are outside the current decoder in this build.

### Other full builds from the same source

The web flasher also offers the Radioddity DB25-D PRO, Baofeng DM-1801 Pro, Retevis RT10 and separate UHF and VHF TYT MD-380 images. Choose the band printed on a single-band MD-380. Its receiver currently supports AUTO DMR. Its P25 and NXDN receive paths are missing from this firmware. The RT10 has a channel knob and lacks a display and numeric keypad. Program an AUTO memory in the Web CPS, then select that memory on the radio.

To reproduce a full build, run this directory's `build.py --board db25d`, substituting `dm1801pro`, `rt10`, `md9600`, or `md380 --band uhf` / `md380 --band vhf`. The three HR_C7000 targets use csky-elf-gcc. The MD-380 and MD-9600 use arm-none-eabi-gcc. Each release folder includes the SHA-256 manifest and the hashes of the source patches. These images passed builds and host tests. Flashing, receiver acquisition and RF silence still need measurement on the physical radio.

### Entering a missing grant channel

Open **Tools → AUTO system** while the radio is receiving a control channel. In **Map channel**, press OK, enter the voice frequency in MHz and press OK again. The radio stores up to eight receive mappings per control frequency, keyed by protocol and by the complete grant channel number. Selecting the same control frequency in the VFO or a saved AUTO memory uses the same entries. Existing programmed plans and broadcast identifiers still work. P25 overrides are for Phase 1 FDMA. An advertised TDMA grant remains unsupported.
