# SDR++ Brown + DSD-Neo for iPhone (experimental)
This is an isolated development branch, not a release of DM32 CPS. Do not merge it into CPS main. The intended destination is a standalone repository.
 
## Milestone 1
GitHub Actions builds the real DSD-Neo engine and its pinned dependencies for physical iPhone arm64. A link-only target instantiates the adapter with Brown's actual dsp::complex_t. No Apple credentials are needed for this step. The upstream projects are pinned to the commits in the workflow. The bridge accepts channelized IQ and returns raw digital audio datagrams; no desktop computer is required for decoding. This target is not an IPA or runtime test.

## Remaining release gates
- Replace the legacy Brown DSD module and implement iOS UI/graphics, sources, audio output and static module registration.
- Validate decoding against real fixtures, not merely link success. Trunk following needs tuner-control integration: upstream fixed-frequency IQ streams reject trunking commands. TETRA needs IQ and explicit mode selection.
- Provide complete corresponding source, GPL notices and audit dependency license/patent terms and TestFlight distribution rights before distribution.
- Set up independent app record, Bundle ID io.github.donttellmeimcute.sdrbrown, provisioning profile, signing and upload workflow; never reuse the CPS provisioning profile or place secrets in the repository.
- Archive only a functional app; verify Apple processing and internal beta assignment before claiming TestFlight availability.

Credit: [SDRPlusPlusBrown](https://github.com/sannysanoff/SDRPlusPlusBrown), [DSD-Neo](https://github.com/arancormonk/dsd-neo), [mbelib-neo](https://github.com/arancormonk/mbelib-neo) and their contributors. New bridge source is GPL-3.0-or-later. Retain upstream licenses and notices.
