# RT-950 Pro in the main Codeplug Editor

The RT-950 Pro adapter requires this project's experimental firmware advertising board `RT950` and feature
`RT950_CPS`. It uses the existing editor at `/codeplug/` (Spanish) or `/en/codeplug/` (English). Original Radtel
firmware and earlier experimental builds do not speak this configuration protocol.

## First use

1. Install the corresponding RT-950 Pro firmware with its dedicated BTF installer.
2. Start the radio normally and set **VFO & CH → Digital UART = Off**. Diagnostic UART mode cannot serve a CPS
   session. Connect the programming cable; the accessory UART runs at 115200 baud.
3. In the main Codeplug Editor choose **USB / cable** and **Read from Radio**. Select the cable's serial port.
4. Set the DMR/P25 IDs and M17/YSF/D-STAR callsigns in **Radio**, then edit **Channels**, **Contacts** and **Zones**.
5. In the channel form choose YSF, then **DN (V/D Mode 2)** or **VW**, and the RX/TX DG-ID. DG-ID 0 accepts all
   incoming groups. Each channel has a receive-only option.
6. Under **Radio → Startup channels**, use 0 for a VFO's own settings or an existing memory number 1–990.
   The three VFO buttons edit their frequencies and modes. Enable 3 VFOs before selecting active VFO C.
7. Choose **Write to Radio**, review the proposed change and confirm. The editor reads back and verifies the
   committed configuration. Save a `.bin` for a complete editable native backup.

The initial native configuration has empty memory/contact/zone tables and three default FM VFOs. Reading it
**does not import the factory codeplug**. The first successful write activates the native configuration.
The factory SPI codeplug, fonts and RF calibration remain separate. Installation/recovery continue to use
BTF; this editor only transfers configuration.

## Supported model and limits

| Editor feature | RT-950 mapping |
| --- | --- |
| Memory channels | 990 fixed slots, 16-character printable ASCII names |
| Contacts | 990 slots, group/private, 24-bit ID, optional DMR timeslot override |
| Zones | 10 zones, up to 80 unique existing channel references each |
| VFO | A/B/C frequencies, native mode, TX/RX-only, startup memory assignment |
| Analog | FM RX/TX; AM/USB/LSB receive-only |
| Digital | M17, DMR, inverted DMR, P25 conventional, YSF DN, D-STAR, YSF VW |
| Experimental digital modes | NXDN48, NXDN96, P25T (Phase 1/2), DMR Tier III |
| Identity | DMR ID; P25 unit ID (0 uses DMR ID); per-mode callsigns and channel source overrides |
| Digital access | DMR CC/slot, P25 RX/TX NAC, YSF RX/TX DG-ID, M17 CAN/destination |
| Analog access | Supported CTCSS/DCS tones; native squelch 0–9; busy-channel lockout |
| Transmission | Global enable, channel RX-only, calibrated LOW digital power, 60-second digital timeout |

Digital RX/TX is limited to 136–174 or 400–480 MHz. Use same-band pairs for DMR, NXDN and trunked access.
M17, conventional P25, YSF and D-STAR TX are simplex. Analog RX uses the firmware's 136–174, 220–260,
300–390 and 400–520 MHz ranges; TX validation uses the supported VHF/UHF ranges. DCS currently requires the
same RX/TX code and polarity because the native runtime shares that hardware setting.

### NXDN and authorized trunking

Select **NXDN48**, **NXDN96**, **P25T P1/P2** or **DMR Tier III**. The
editor defaults these channels to **RX only**. A connected radio must
advertise `RT950_ADV_RX` for monitoring and `RT950_ADV_TX` to enable TX.
Older firmware is rejected before a write starts. The same checks apply to
codeplugs prepared offline. Back up the existing codeplug before editing.

Group 0 listens to all groups. RAN 0 accepts all RANs in NXDN. A blank P25
receive NAC accepts any NAC. In receive-only Tier III, use base 0 for
broadcast channel definitions or the first logical channel's RX frequency
in Hz for a fixed plan.

**Enabling trunked TX allows automatic registration as soon as the channel
is selected.** Use only an authorized test system. Enter the assigned unit
ID and a nonzero group on the channel itself. Select Low power, enable global
transmit permission and clear **RX only**. The editor accepts decimal values.

- For NXDN, enter the voice RX/TX frequencies and RAN. TX uses clear EHR group voice.
- For P25T, set the control downlink and uplink, WACN, system ID and exact RX and TX NACs.
  Wait for **P25 ready** after registration and affiliation. PTT requests a group grant.
  Phase 1 supports clear group TX. Phase 2 remains receive-only.
- For Tier III, set the control downlink and uplink, color code and full system
  code including PAR. Set the fixed plan's first logical channel, **mobile TX**
  base frequency in Hz and spacing. The firmware derives the duplex split from
  the control pair. Recheck the base when changing a listening channel to active
  access. Wait for **T3 ready**. Access requires aligned slots and a site that
  does not require a subscriber authentication key.

Keep PTT held while requesting the channel. Releasing it cancels the local
request. A missing, late or denied grant cannot key group voice. The mode
has no direct fallback. Test results cover synthetic networks and ARM emulation.
See the [firmware PR](https://github.com/donttellmeimcute/RT-950-Pro-Web-Flasher/pull/1)
for the OP25 credits, source and bench-test limitations.

Conventional DMR RX remains monitor-oriented. A contact chooses the TX destination; it does not implement received talkgroup
address filtering. P25 RX NAC and YSF RX DG-ID filtering are available. RX group lists, encryption, private trunked calls,
APRS, downloadable DMR ID databases, MDC signaling and routed D-STAR calls are rejected. The UI hides unsupported
options in a native RT-950 file; imported unsupported data produces explicit validation errors.

YSF callsigns allow letters, digits and slash up to 10 characters; D-STAR up to 8. M17 allows letters, digits,
slash, dash and dot up to 9, without spaces. Empty identities may be saved so an initial configuration remains
editable; valid operational identities must be configured before digital PTT.

## Native format and preservation

The wire snapshot is `RT95CP01`, version 1, exactly 129280 bytes, little endian. It comprises a 256-byte header,
990 channel records of 128 bytes, three VFO records of 128 bytes, and ten zone records of 192 bytes. The native
firmware header `include/app/rt950_config.h` is the authoritative ABI. Contacts occupy bytes 96–119 of each channel record independently of whether a channel
exists. RX DG-ID occupies byte 90 and P25 global unit ID occupies header bytes 84–87.
Native modes 11–14 use the RX-only flag as the access gate. Bytes 12–15 hold the explicit unit ID and 16–19 the group.
NXDN48/96 use byte 91 for RAN. P25T uses bytes 20–21 for TX NAC and 22–23 for RX NAC.
Bytes 92–95 store the P25 WACN in the upper 20 bits and system ID in the lower
12, or the 16-bit Tier III code with zero upper bits. Tier III
uses bytes 120–123 for the base frequency in Hz, 124–125 for the first channel and 126 for
the spacing index (5, 6.25, 10, 12.5, 15, 20, 25 or 30 kHz).

The browser's `.bin` combines its standard editor image prefix with the complete native snapshot. Only native
bytes are transferred to the radio. The prefix is a projection for existing editor helpers, not an RT-950 flash
map. Digital records do not consume the generic editor's 4 KiB settings area, so all 990 channels can be digital.
Opening raw native snapshots is also supported. Save/reopen and browser drafts retain all VFOs and native fields.
Reserved bytes in the target snapshot survive supported edits; RF gain fields are retained from the target and
are never offered as user controls. Native `.bin` files are blocked on other radio transports, and TFTP/DM-32
clone export is hidden for this model.

## Wire transaction

The link uses `A5 5A` framing, sequence numbers, little-endian payload length and CRC-16/CCITT-FALSE. Responses
use `command | 0x80`, the same sequence and a leading status byte. Command `0x30` has these suboperations:

| Suboperation | Request after suboperation byte | Successful payload, excluding status |
| --- | --- | --- |
| 0 INFO | None | Version, chunk size, snapshot size, generation, CRC32, record counts/sizes |
| 1 READ | Offset u32, length u16 | Offset u32, data |
| 2 BEGIN | Size u32, CRC32 u32, expected generation u32 | Transaction token u32 |
| 3 WRITE | Token u32, offset u32, up to 512 bytes | Next received offset u32 |
| 4 COMMIT | Token u32 | New generation u32, CRC32 u32 |
| 5 ABORT | Token u32 | Empty |
| 6 CLOSE | None | Empty |

INFO is 24 bytes: u16 version at 0, u16 chunk size at 2, u32 snapshot size at 4, u32 generation at 8, u32 CRC32
at 12, u16 channel count at 16, u8 VFO count at 18, u8 zone count at 19, u16 record size at 20 and u16 zone size
at 22. CRC32 is the standard reflected CRC32 used by the existing editor.

The editor checks revision/CRC before and after reading and again before BEGIN. Ordered writes may retry one
exact block after a lost reply. Errors or cancellation abort the pending transaction. Firmware validates the
entire candidate before atomically selecting its alternate internal-flash bank. The editor then reads back the
active bytes. No generic raw flash read/write command is used for native configuration.

## Reproducible site integration and verification

`generator/rt950-cps.patch` applies the integration to the current verified upstream CPS. The two native modules
are copied from `static/js/codeplug/`. `tools/bluetooth_cps.py` applies this overlay during `tools/sync_cps.py` and
publishes a new content-addressed editor directory. The original verified CPS archive digest is retained in
`data/cps-release.json`; `editor_digest` identifies the resulting site bundle.

Run:

```sh
node --test tests/*.test.mjs
python -m unittest discover -s tests -p test_rt950_overlay.py -v
```

`tests/rt950-cps.test.mjs` imports the exact module bundle linked by the public page. It checks the firmware-generated
native default fixture, all 990 channel/contact slots, modes, reserved-byte preservation, files/drafts, native UI
field definitions, framed serial read/write/verify, stale generations, retry, abort and normal-radio isolation.
The overlay test removes and reapplies the native delta and checks an identical content digest, including
idempotent application. The native default and a full browser-generated fixture were accepted by the matching
firmware C validator. Hardware cable transfer, power-loss behavior on actual flash, and over-the-air RF remain
physical-radio verification steps; mocks and native validators do not establish those results.
