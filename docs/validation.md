[← Back to README](../README.md) · [Installing →](installing.md)

# Validation

Last updated: 15 December 2026

Signet separates automated verification from real-hardware validation. Passing unit tests or a simulated install is not treated as proof that a physical iPhone or iPad accepted an install.

## Current status

For `0.1.0-alpha.12`:

- macOS, Windows and Linux installer builds completed in the release workflow.
- Unit, typecheck, lint, boundary, locale, license and dependency checks pass in CI on all three operating systems.
- The browser layout/accessibility suite passes.
- The live catalog probe resolves every built-in catalog app/channel to a downloadable release with a SHA-256 and validates every curated icon as bounded raster artwork.
- Release checksums were compared with the published GitHub asset digests, and the release carries Sigstore bundles from the release workflow.
- **Real-device validation is still incomplete.** Do not treat the alpha as proven across devices, iOS versions, Windows configurations, or Apple account states until reports below exist.

## Real-hardware matrix

The minimum matrix before a stable release is:

| Area | Required validation |
|---|---|
| Windows USB | Windows 10/11 with Apple Devices installed; first pairing, trust prompt, catalog install, direct `.ipa` install, refresh, unplug/reconnect |
| Windows recovery | Windows without Apple Devices or with Apple Mobile Device Service stopped; the setup guide must explain the fix accurately |
| macOS USB | Apple silicon and Intel where possible; first pairing, catalog install, refresh, keychain persistence, local-network permission flow |
| Wi-Fi | Cable pairing first, then install/refresh over the same network without a cable |
| Apple account | Free Apple ID sign-in with trusted-device 2FA, expired session recovery, wrong-password handling, account sign-out, and capability provisioning: an app using Increased Memory Limit plus apps declaring HealthKit/background delivery, HomeKit, Inter-App Audio, Wireless Accessory Configuration or Data Protection. Confirm whether Apple grants each capability, what the downloaded profile contains, whether the installed app receives it, and the degraded fallback if Apple refuses. If a paid team is available, separately validate push, associated domains, Siri, multipath, NFC, hotspot, Access WiFi Information, AutoFill Credential Provider, Game Center, Group Activities, Network Extensions, Personal VPN, ClassKit, Sign in with Apple, Low Latency HLS, Extended Virtual Addressing, user fonts, Increased Debugging Memory Limit and Sustained Execution (including whether Apple accepts the relationship write and grants the profile entitlement); separately validate WiFi Aware where Apple has approved that managed capability for the team; a free team must skip those requests rather than fail the whole capability update. On a reused App ID that already has capabilities, confirm Signet does not duplicate them, corrects wrong Sign in with Apple settings, and preserves unrelated capabilities when requesting relationship-managed capabilities |
| iOS versions | Oldest supported iOS for the chosen app, a current stable iOS/iPadOS, and an iOS 17.4+ device for remote-pairing/tunnel paths |
| Remote-only pairing | Playport pairing placement on iOS 26+: house_arrest accepts whole-container access, the RP file lands at `Documents/StikJIT/pairingFile.plist` without classic pairing keys, and Playport's setup check accepts/imports it. Also interrupt or prevent remote-pairing creation once after the app install: the run must fail with `device.remote_pairing_unavailable` rather than report success, then resume from the pairing step after the device is connected by cable and unlocked |
| AltKit/JIT | UTM installed to a target device with a real AltServer available: its AltJIT path is attempted instead of being disabled by the missing server key, a wrong/absent preferred server still falls back correctly, UTM SE remains unmarked, and a saved signed IPA without a target device does not gain the marker |
| Expiry/refresh | App expiry display, manual refresh, automatic refresh where enabled, and behavior after the free-app/App ID quota is reached |
| Failure recovery | Locked device, disconnected cable, wrong 2FA code, device not trusted, missing Developer Mode, full disk/network interruption |
| Updates | Alpha-to-alpha automatic update on macOS `.zip`, Windows `.exe`, and Linux AppImage; update signature refusal for an altered file where practical |
| Desktop background | macOS/Windows close-to-tray, tray reopen/quit, hidden login launch, renderer recovery, and automatic-refresh attention notification delivery/click plus fallback when notifications are unavailable |

Apple TV and Vision Pro pairing/install support exists in the engine but is explicitly unvalidated until tested on those devices.

## Reporting a result

Use the [device validation report](https://github.com/praveetgupta/signet/issues/new?template=device-validation.yml). Include the Signet version, computer OS, device model class, iOS/iPadOS version, connection type, flow, and result. The successful-install validation action prefills the fields it already knows without identifiers or secrets; confirm the computer OS version, add the architecture when you know it, and correct anything else before submitting.

Never include:

- Apple ID passwords or verification codes;
- pairing files, certificates, private keys, or device UDIDs;
- full names or personal data shown in developer-team responses;
- unredacted logs.

A report that says “worked” is still useful. A failed report with the exact error code is often more useful.

## Maintainer review

Validation issues use the `validation` label. Before a stable release, the maintainer should summarize which rows are validated, which are partial, and which remain unknown rather than implying universal support.
