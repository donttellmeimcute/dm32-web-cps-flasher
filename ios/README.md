# DM32 CPS for iPhone and iPad (experimental)

This native WKWebView shell bundles the existing CPS, not an independently guessed codeplug format.
ES/EN, file import/export, offline editing, and DM36 ET25 BLE (FFE1/FFE2/FFE3) share the existing CPS transport.
The native layer exposes only BLE discovery, connection, notification and paced CPS data writes to the packaged editor.
There is no iOS USB-serial implementation for arbitrary programming cables. Other models can use file editing on iOS,
and their existing wired transports on Android or desktop. Hardware capability checks remain in the original editor.

## Use

On a DM36 running a compatible build, Settings → Connections → Host port → Bluetooth.
Open the app, select DM36 Bluetooth and Read from radio. Select the nearby ET25SE_BLE device explicitly.
Read and export a backup before editing; keep the app in the foreground. After any disconnect, read again before writing.
Disconnect and restore Host port → Cable when done. The radio's BLE link is not an authenticated pairing.

## GitHub Actions and TestFlight

Create an explicit App ID and an App Store Connect app record from the web portal:

- Platform: iOS
- Suggested name: DM32 CPS
- Bundle ID: io.github.donttellmeimcute.dm32cps
- SKU: DM32-CPS-IOS-001

Generate an Apple Distribution certificate, a matching App Store Connect provisioning profile for that Bundle ID,
and an App Store Connect team API key. Put secrets in the GitHub environment `testflight` (prefer protection rules
and limit deployment branches; do not send secrets in chat or commit them).

Required secrets:

| Secret | Contents |
|---|---|
| APPLE_TEAM_ID | Your Apple Developer Team ID |
| APPLE_CERTIFICATE_BASE64 | Base64 of the Apple Distribution p12 |
| APPLE_CERTIFICATE_PASSWORD | Password used for the p12 |
| APPLE_PROVISIONING_PROFILE_BASE64 | Base64 of the matching App Store Connect mobileprovision |
| APPSTORE_API_KEY_ID | App Store Connect team key ID |
| APPSTORE_ISSUER_ID | App Store Connect issuer ID |
| APPSTORE_API_PRIVATE_KEY | Raw PEM text from AuthKey_*.p8 |

From Windows/WSL use `base64 -w 0 distribution.p12 | clip.exe` and
`base64 -w 0 profile.mobileprovision | clip.exe` and paste each into the correct secret.

CI first builds the Android APK and the unsigned iOS Simulator app. After the branch is reviewed and merged, run
the Mobile CPS workflow manually with publish_testflight=true on main. This archives, signs, exports and uploads
the build to App Store Connect; processing, export-compliance declarations and adding the build to a TestFlight group
remain subject to Apple and account settings. No production credentials are needed for PR builds.

The editor can handle radio privacy settings and encrypted backups. Review Apple's encryption/export-compliance
questions accurately for your distribution; no automatic claim of exemption is made.

No physical radio or iPhone has been tested by CI. Test a read/backup, edit, write and verified reread on the actual
DM36; also test disconnects and cable transfers on each Android-supported board before recommending the beta.
