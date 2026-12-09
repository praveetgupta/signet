# Signet roadmap

## M0 — research and architecture (complete)

- Audit AltStore, SideStore, Impactor, iPASide, IPAForge, libimobiledevice, pymobiledevice3, zsign, and related tooling.
- Choose GPL-3.0-or-later licensing because pymobiledevice3 is GPL-3.0-or-later.
- Choose Tauri + React shell with isolated local engine protocol.
- Vendor and rebrand the MIT-licensed iPASide engine as the initial signing/device core.

## M1 — product foundation

- Tauri shell with Apple-class visual system.
- Home, Sideload, Library, Account, Diagnostics, and Settings screens.
- Engine command bridge with typed results and progress events.
- Drag-and-drop IPA selection and local inspection.
- Engine test suite running in CI.
- Linux development build.

## M2 — Windows-first alpha

- Windows engine packaging.
- Apple Devices/iTunes service detection and guided setup.
- Apple ID login and 2FA UI.
- Device pairing/trust checklist.
- Real IPA sign-and-install flow.
- Progress/cancellation and recovery screens.
- NSIS installer.

## M3 — library and refresh

- Installed app inventory with icons and expiry.
- Refresh one/all.
- Stable bundle ID handling.
- Background refresh scheduling on Windows and macOS.
- Signed IPA retention controls.

## M4 — account and quota intelligence

- Multiple Apple IDs.
- Certificate, App ID, and device inventory.
- Quota forecasting before install.
- Extension cost estimation and selective stripping.
- Paid-team capability support.

## M5 — polish and release quality

- Full light/dark themes, keyboard navigation, localization foundation.
- Secure storage hardening.
- Signed/notarized release pipeline.
- Auto-update verification.
- Hardware test matrix across Windows/macOS/Linux and iOS versions.

## Long-term technical direction

- Replace Python engine internals with a Rust implementation behind the same protocol.
- Evaluate integration or cooperation with SideStore/LiveContainer for on-device refresh.
- Maintain compatibility adapters for Apple endpoint and anisette changes.

## Verification policy

Claims are only made after verification. Unit tests do not prove a phone install; each release must distinguish:

- unit-tested behavior;
- simulated device behavior;
- real-device verified behavior, with device model and iOS version recorded.
