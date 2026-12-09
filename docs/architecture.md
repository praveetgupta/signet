# Signet product architecture

## Product thesis

Sideloading fails in ways users cannot reasonably diagnose: pairing state, Apple ID two-factor authentication, stale anisette data, missing Windows drivers, provisioning quotas, invalid entitlements, expired profiles, and invisible device-side install errors. Signet's differentiator is not secret protocol knowledge; it is making every one of those states legible and recoverable.

The product is therefore designed as a **guided device companion**, not a file converter with a progress bar.

## Principles

1. **No silent magic.** Every network and device action is visible in plain language.
2. **No credential brokerage.** Apple ID credentials never leave the local engine except to Apple's authentication endpoints.
3. **No redistribution of Apple proprietary material.** The app detects or invokes user-installed Apple components; it does not ship them.
4. **Graceful degradation.** Signing, device discovery, installation, refresh, and diagnostics are separate capabilities so one failure does not corrupt the rest.
5. **Engine replaceability.** The UI speaks to a local engine protocol rather than embedding protocol logic in the renderer.

## Components

### Desktop shell

Tauri 2 with a React/TypeScript interface.

Responsibilities:

- first-run setup and platform guidance;
- device, account, library, diagnostics, and settings screens;
- drag-and-drop IPA selection;
- progress and recovery presentation;
- invoking local engine operations;
- auto-update and packaging integration.

### Engine

A local Python service in `engine/`, exposed as newline-delimited JSON over stdio.

Responsibilities:

- Apple GrandSlam authentication and two-factor flows;
- developer-team, certificate, device, App ID, and provisioning-profile operations;
- IPA inspection, entitlement reconciliation, and Mach-O code signing;
- pairing, lockdown, installation, uninstallation, installed-app enumeration;
- expiry registry and refresh;
- diagnostics and machine-readable errors.

The initial engine is derived from the MIT-licensed iPASide engine because it is the most complete openly licensed Python implementation found during research. It uses pymobiledevice3, which is GPL-3.0-or-later; Signet is therefore GPL-3.0-or-later.

### Protocol boundary

The desktop never imports engine modules. It invokes commands such as:

- `doctor`
- `devices`
- `device-info`
- `inspect <ipa>`
- `login`
- `teams`
- `sideload <ipa>`
- `installs`
- `refresh`
- `apps`
- `uninstall`

Long-running operations stream progress frames. Final frames are typed JSON results. This boundary is deliberately small enough that a Rust engine can replace the Python implementation later.

## Core user flows

### First run

1. Detect platform device-service prerequisites.
2. Ask the user to connect and trust an iPhone.
3. Verify pairing and Developer Mode.
4. Sign in with Apple ID and 2FA.
5. Register the device only when an install requires it.
6. Explain the free-account limits before the first install.

### Sideload

1. Inspect the IPA locally before any account mutation.
2. Reject encrypted or malformed packages with a specific explanation.
3. Estimate App ID cost, including extensions.
4. Provision device/app/certificate/profile.
5. Sign inside-out.
6. Install and surface device-side progress.
7. Record expiry and refresh metadata.

### Refresh

1. Locate original IPA and signing identity.
2. Reuse stable bundle identifiers so user data survives.
3. Renew profile and reinstall without deleting the app.
4. Notify when user action is required; never silently re-authenticate.

## Failure taxonomy

Every engine error should eventually carry:

- stable machine code;
- user-safe title;
- plain-language cause;
- recovery actions;
- documentation anchor;
- redacted diagnostic context.

Initial classes: `device unreachable`, `pairing required`, `developer mode off`, `driver missing`, `2fa required`, `apple auth rejected`, `anisette unavailable`, `quota exhausted`, `app slots full`, `encrypted ipa`, `entitlements unsupported`, `install rejected`, `profile expired`.

## Milestones

See [roadmap.md](roadmap.md) for the implementation sequence.


The concrete shell/engine wire format, cancellation semantics, timeout behavior, validation boundary, and redaction rules are specified in [the engine protocol](engine-protocol.md).
