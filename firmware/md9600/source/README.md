# TYT MD-9600 / Retevis RT90 · v26.12b4

This release applies the shared DMR Tier III transmit correction to RadioFoundry
[`72242ab0cea6bb463863e0fa5aa0bb4f8187b548`](https://github.com/RadioFoundry/RadioFoundry/tree/72242ab0cea6bb463863e0fa5aa0bb4f8187b548),
the same source revision used for the previous `rf-72242ab0` image on this site.
The local changes are in [dmr-tier3-tx.patch](dmr-tier3-tx.patch).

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
submodules, applies the patch, runs the radio/Tier III/HR_C6000 regressions,
builds the firmware, checks task stacks and packages the application without
the proprietary AMBE codec. The generated `provenance.json` records the source
revision and SHA-256 of every local patch.

The manifest's `git_full` and `git_time` identify the upstream base. The version
`v26.12b4` and the patch hashes identify this modified build; the unmodified
upstream commit alone does not contain the correction.

Source and license: [RadioFoundry](https://github.com/RadioFoundry/RadioFoundry/blob/72242ab0cea6bb463863e0fa5aa0bb4f8187b548/LICENSE).
The build helper and patch preserve the source files' MIT licensing and author
notices. The AMBE codec is obtained locally from the user's radio or stock
firmware by the flasher and is not distributed here.
