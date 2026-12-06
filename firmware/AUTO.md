# AUTO digital reception

Choose the full firmware for your radio and its exact band or power option. Select **AUTO** in the VFO or choose **AUTO** as a memory channel's mode in the Web CPS. Tune the control frequency to follow a trunked system. A voice frequency can identify the protocol, but it carries no guarantee that the control channel or the next voice assignment will be advertised there.

| Installed firmware | AUTO reception in the published full profile |
| --- | --- |
| DM-32UV, DM-36, MD-UV380/390 and RT3S family, DM-1701 family | DMR conventional and Tier III, P25 conventional and Phase 1 trunk following, NXDN48/96 conventional and Type-C, and the D-STAR, YSF, M17 and dPMR probes included in that build. The receiver must provide the corresponding input and codec. |
| MD-9600/RT90, DB25-D PRO, DM-1801 Pro, RT10 | DMR conventional and Tier III. P25 conventional/Phase 1 and conventional NXDN depend on the receiver interface supplied by that board. Program the RT10 with the CPS and use its channel selector. |
| Original MD-380 UHF and VHF | DMR conventional and Tier III. Choose the image matching the band printed on the radio. |
| RT-1000 Pro open firmware | The separate RT-1000 installer supplies an AFSK receiver for AX.25 APRS packets. A valid address, UI control, protocol and frame check sequence are required. |

While probing or following a discovered system, the firmware inhibits PTT and subscriber access. An unresolved grant stays on the control frequency. On the multimode firmware, open **Tools → Frequency Scan** to view the system or enter a missing receive frequency. On display-equipped legacy firmware use **Tools → AUTO system**. Each control frequency can retain up to eight manual channel mappings. A saved AUTO channel reacquires the site when selected. Learned network identity and the complete broadcast plan currently need to be reacquired. Hardware profiles and optional presets differ; the full profile is the reference for this table.

P25 Phase 2 voice still needs a working physical receive path. A Phase 1 control channel advertising a two-slot voice channel can be monitored while the firmware declines that voice grant. On the other voice radios, APRS and MDC-1200 remain separate receive functions where provided. The private development fork and ADC capture experiment have separate builds.

## Physical acceptance

Record the radio model, board revision, installed image hash, receive frequency, protocol and reference receiver. Use a conducted or shielded setup for checking transmitter output. A software trace alone cannot show whether the PA emitted RF.

| RF stimulus | Evidence to record |
| --- | --- |
| Valid conventional call, wrong sync, corrupted control CRC, then a different valid protocol on the same frequency | Protocol indication, false locks, acquisition delay and time to switch |
| Valid control channel and a clear grant to an unlisted talkgroup | Control and voice frequencies, talkgroup, source, slot, voice audio and return time |
| Unmapped grant, followed by manual mapping and a second grant | Displayed channel number, no retune on the first grant, correct RF on the second, and persistence after restart |
| Interrupted control channel or voice call | End-of-call return, control reacquisition and time until the next followed call |
| PTT, emergency key, beacon interval, registration/affiliation request during AUTO | Independent RF observation and PA key line if accessible, for the entire session including tune transitions |
| Existing analog or manual digital memory, scanning, Digital Monitor and Dual Watch | Entry into AUTO, exit, and restoration of the original receiver configuration |

The published images passed software checks. Per-revision over-the-air acquisition, audio, latency, false locks and RF silence still require measurements.
