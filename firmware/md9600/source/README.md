# TYT MD-9600 / Retevis RT90 · v26.12b5

This release adds multi-band VFO scanning and retains the shared DMR Tier III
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

This image uses the VFO scanner provided by its pinned source. Monitor Scan is
not part of that source revision.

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

## Reproduce the image

From the root of this flasher repository, with Git, Python 3.11+, Make, a host C
compiler and Arm GNU Toolchain 14.3.Rel1:

```sh
python3 firmware/md9600/source/build.py --out dist/md9600
cd dist/md9600
sha256sum --check SHA256SUMS
```

Use `--cross /path/to/arm-none-eabi-` if the compiler is not in `PATH`.
`--work /path/to/empty-directory` keeps the prepared source, host tests and
build products. The script fetches the exact source revision and its pinned
submodules, applies both patches, runs the radio/Tier III/HR_C6000, scanner and UI
regressions,
builds the firmware, checks task stacks and packages the application without
the proprietary AMBE codec. The generated `provenance.json` records the source
revision and SHA-256 of every local patch.

The manifest's `git_full` and `git_time` identify the upstream base. The version
`v26.12b5` and the patch hashes identify this modified build; the unmodified
upstream commit alone does not contain the correction.

Source and license: [RadioFoundry](https://github.com/RadioFoundry/RadioFoundry/blob/72242ab0cea6bb463863e0fa5aa0bb4f8187b548/LICENSE).
The build helper and patch preserve the source files' MIT licensing and author
notices. The AMBE codec is obtained locally from the user's radio or stock
firmware by the flasher and is not distributed here.

## Receive-only AUTO mode

Select AUTO in the VFO Mode tile or channel editor. AUTO tests the board's DMR and available air-interface decoders on the selected frequency. The DMR Tier III follower validates the control message, uses matching programmed channels and accepts group grants regardless of the contact list. P25 Phase 1 uses known and broadcast identifiers. PTT, data access and automatic modem transmissions are inhibited while AUTO owns the receiver. Loss of decodable signaling restarts acquisition.

Host checks cover an invalid control CRC, a valid unlisted talkgroup grant, a missing logical channel, PTT during reception and loss of the site. Over-the-air acquisition and audio require testing on each hardware revision. NXDN conventional reception depends on the board's symbol receiver. P25 Phase 2 speech and NXDN trunk following are outside the current decoder in this build.

### Other full builds from the same source

The web flasher also offers the Radioddity DB25-D PRO, Baofeng DM-1801 Pro, Retevis RT10 and separate UHF and VHF TYT MD-380 images. Choose the band printed on a single-band MD-380. Its receiver currently supports AUTO DMR. Its P25 and NXDN receive paths are missing from this firmware. The RT10 has a channel knob and lacks a display and numeric keypad. Program an AUTO memory in the Web CPS, then select that memory on the radio.

To reproduce a full build, run this directory's `build.py --board db25d`, substituting `dm1801pro`, `rt10`, `md9600`, or `md380 --band uhf` / `md380 --band vhf`. The three HR_C7000 targets use csky-elf-gcc. The MD-380 and MD-9600 use arm-none-eabi-gcc. Each release folder includes the SHA-256 manifest and the hashes of the source patches. These images passed builds and host tests. Flashing, receiver acquisition and RF silence still need measurement on the physical radio.

### Entering a missing grant channel

Open **Tools → AUTO system** while the radio is receiving a control channel. In **Map channel**, press OK, enter the voice frequency in MHz and press OK again. The radio stores up to eight receive mappings per control frequency, keyed by protocol and by the complete grant channel number. Selecting the same control frequency in the VFO or a saved AUTO memory uses the same entries. Existing programmed plans and broadcast identifiers still work. P25 overrides are for Phase 1 FDMA. An advertised TDMA grant remains unsupported.

## Retevis RT10 satellite tracking

The RT10 uses a serial connection for satellite controls. This model works only in its 902–928 MHz receive band. Use a downlink that actually falls within that range. TLE installation and receive-only session control use the prepared firmware tree:

1. From the prepared tree, install current TLEs with `python3 tools/satellite_tle.py --port PORT sync --id NORAD_ID`.
2. Use the computer position source. Send current GPS RMC and GGA sentences through `python3 tools/rfoundry_debug.py --port PORT aprs nmea SENTENCE`. Refresh both periodically while tracking for UTC, position and altitude.
3. Start with `python3 tools/satellite_tle.py --port PORT track-rx NORAD_ID --downlink-hz HZ`.
4. Check elevation, Doppler offset and pass countdowns with `python3 tools/satellite_tle.py --port PORT track-status`. To stop and restore the channel, use `track-rx 0`.

On the single-band MD-380 and MD-390, the same commands support receive-only tracking when a satellite downlink is in the radio's VHF or UHF band. **Tools > Satellite** also remains available for profiles supported by the radio.

These images have been tested in software. The normal frequency limits continue to apply.
