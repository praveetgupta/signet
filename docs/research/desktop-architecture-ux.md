# Research Report: Cross-Platform iOS Sideloading App (Sideloadly-class)

## 1. Problem Space

Sideloading an `.ipa` onto an iPhone without Xcode or a paid Apple Developer account requires:

1. **Device communication over USB** — via Apple's `usbmuxd` protocol (the same pipe iTunes uses). Open implementations: [libimobiledevice](https://libimobiledevice.org) (C), which exposes `lockdownd`, `installd`, `afc`, `mobileactivation`, etc.
2. **Code signing** — every app binary must be re-signed with a valid certificate. Free Apple ID accounts get a 7-day provisioning profile via Apple's undocumented-but-widely-used provisioning endpoints (the same ones Xcode and AltStore use). Open references: [AltStore](https://github.com/altstoreio/AltStore), [SideStore](https://github.com/SideStore/SideStore), [ipatool](https://github.com/majd/ipatool), [zsign](https://github.com/zhlynn/zsign) / [ios-signer-service](https://github.com/DanTheMan827/ios-signer-service).
3. **Anisette data** — Apple's auth servers require "anisette" headers (device-identity metadata). Generating these locally is the hard part: [SideStore's anisette-server](https://github.com/SideStore/anisette-server) uses Apple's own libraries (Windows iCloud/iTunes binaries or macOS `CoreADI`) as a reference implementation. **This is the single biggest technical and legal risk area.**
4. **Wi-Fi sync pairing** — enabling wireless install after first USB pairing (like iTunes Wi-Fi sync).

Existing landscape:

| Tool | Stack | Weakness |
|---|---|---|
| Sideloadly | Closed-source, Qt-ish C++ | Dated UI, closed, Windows/mac only, ad-laden |
| AltServer | Closed (AltStore) | mac/Win only, pairs to AltStore on-device |
| SideStore | On-device + anisette server | Complex setup, VPN required |
| ios-signer-service | Go, server-based | Not a consumer desktop app |
| ESign / Scarlet | On-device, enterprise certs | Cert revocations, piracy-adjacent |

**Opportunity: a genuinely polished, open-source, Windows-first desktop companion app — nothing like that exists.** The AltStore/SideStore ecosystem has already validated the legal model (signing with the user's own Apple ID for personal use).

## 2. Stack Comparison

Criteria weighted for this project: native USB/library integration (libimobiledevice is C), security (handles Apple ID credentials!), packaging on Windows, UI quality ceiling, contributor ecosystem, auto-updates.

| | Tauri (Rust) | Electron | Qt 6 (C++) | .NET (WPF/WinUI3 + Avalonia for x-plat) | Go + Fyne |
|---|---|---|---|---|---|
| Native C lib integration | Excellent — Rust FFI to libimobiledevice is clean; [idevice Rust crates](https://github.com/jkcoxson/idevice) exist | Weak — needs native node addons, painful for libimobiledevice | Excellent — direct C interop, it's the natural home | Good — P/Invoke works but libimobiledevice .NET bindings are immature | Good — cgo works, and Go has [go-ios](https://github.com/danielpaulus/go-ios), a pure-Go reimplementation of usbmuxd/lockdownd |
| UI quality ceiling | High — full web frontend (Svelte/React), any design achievable | High — same web tech | High — QML is capable but design talent is rarer | Very high on Windows (WinUI 3 / Fluent), but cross-platform story splits | Low-medium — Fyne widgets look generic, custom design is laborious |
| Security posture | Strong — Rust memory safety, small attack surface, no Node runtime shipped | Weak — huge Chromium+Node surface for a credential-handling app | Medium — C++ memory safety concerns in signing/parsing code | Strong — memory-safe managed code | Strong — memory-safe, static binaries |
| Windows packaging | MSI/NSIS, ~10-20 MB installers, signed easily | Large installer (~150 MB+), well-trodden | Good — windeployqt, medium size | Excellent MSIX/squirrel | Single static exe, but driver deps still external |
| Auto-update | Built-in updater (signed, delta) | electron-updater mature | No built-in; third-party (Sparkle-win ports) | ClickOnce/Squirrel/MSIX | No standard; self-rolled |
| Contributor ecosystem | Fast-growing, very active; Rust attracts OSS contributors | Largest pool of JS devs | Shrinking for desktop OSS | Solid, but Windows-dev centric | Enthusiastic but small for GUI work |
| Apple ecosystem fit | Rust already used in the sideloading community (SideStore anisette-server is Rust-adjacent; idevice-rs active) | — | Sideloadly itself is Qt-ish | — | go-ios powers real device-farm tooling |

### Honorable mentions
- **Flutter Desktop**: great UI velocity, but FFI to libimobiledevice via `dart:ffi` is workable yet the desktop Windows embedding is heavier; smaller OSS contributor pool for this niche. Reasonable second choice.
- **Kotlin Compose Multiplatform**: promising, desktop still niche.

## 3. Recommendation: **Tauri 2 + Rust core + SvelteKit (or React) frontend**

Why:

1. **The device layer already exists in Rust.** [idevice](https://github.com/jkcoxson/idevice) (by jkcoxson, a core SideStore contributor) provides pure-Rust usbmuxd/lockdownd/installd interaction — no need to ship libimobiledevice C binaries at all for the core flows. Where gaps exist, Rust FFI to libimobiledevice is a fallback. This eliminates the #1 integration risk of every other stack.
2. **Security**: the app handles the user's Apple ID and session keys. Rust core + tiny Tauri surface + no Node runtime is the strongest defensible posture, and it's auditable — critical for an app the community must trust. Supply-chain story (cargo vet / cargo audit) is mature.
3. **UI ceiling**: full modern web frontend inside a small WebView2 shell (already installed on Windows 10/11 — tiny installer). Apple-class design is achievable with a well-crafted Svelte frontend; nothing about the stack constrains visual quality.
4. **Installer size**: ~8–15 MB vs 150+ MB for Electron. For a tool users download once to fix a problem, this matters.
5. **Auto-update**: Tauri's built-in signed updater with GitHub Releases backend is turnkey.
6. **Contributor ecosystem**: the exact community that maintains SideStore/idevice writes Rust. Alignment means PRs, not just stars.

**Architecture split** (important for trust & testability):

- **`sidecore`** (Rust library crate, headless, separately testable): pairing, signing (wrapping zsign-equivalent Rust signing — see [apple-codesign](https://github.com/indygreg/apple-platform-rs) crates, a mature Rust signing implementation used in production), provisioning via Apple's endpoints, anisette negotiation, install/refresh logic.
- **Tauri shell**: thin; exposes sidecore commands over Tauri's IPC with typed events (progress streaming).
- **Frontend**: SvelteKit-static + Tailwind (or a bespoke design system); zero business logic.
- **Anisette strategy**: adopt the SideStore approach — use Apple's own iCloud/iTunes libraries locally on Windows (user installs Apple iTunes or we load the needed DLLs the way SideStore docs describe), with a clearly-documented fallback of a user-hosted anisette server. This is the legally sensitive piece: never redistribute Apple binaries; load them from the user's own installation.

## 4. UX Benchmarking — "what Apple would ship"

Benchmarks for installer/device-companion UX excellence:

- **Apple's own**: iTunes-era device screens are the anti-goal (dense, modal). The modern reference is **macOS device onboarding** (AirPods pairing card, iPhone setup proximity flow): one object, one action, generous whitespace, SF-style type hierarchy, gentle motion. Also **Apple Configurator 2** — sparse, icon-forward device grid.
- **Best modern companion apps**:
  - [LocalSend](https://localsend.org) — open-source, cross-platform, radically simple.
  - **Linear** (desktop) — motion polish, command palette, keyboard-first.
  - **Raycast** — speed as a design value.
  - **1Password 8** — trust-signaling UI for credential entry: relevant since users will type their Apple ID into this app and be scared.
  - Windows-native reference: **Fluent design** done well (Windows 11 Settings) — but we should aim for a neutral, calm, cross-platform design language rather than copying either platform.
- The lesson across all of them: progressive disclosure. The happy path is *plug in phone → drag IPA in → done*. Everything else (signing options, app IDs, refresh timers, logs) lives one layer down.

Note: cannot copy Apple assets, SF fonts (license-restricted), or trademarks. Use [Inter](https://rsms.me/inter/) or system font stack — visually near-identical for this purpose and properly licensed.

## 5. Concrete UX Concept — working name placeholder: **"Sidecar"** (check trademarks before committing)

### Design language
- Calm, single-window app. macOS-grade spacing and typography on every platform. Light + perfect dark mode.
- Type scale: large title / headline / body — Inter, generous line-height.
- Motion: 120–200ms ease-out micro-animations; device connect animates in like the AirPods card.
- Color: neutral zinc/gray palette + one accent (suggest a warm indigo); green/amber/red reserved strictly for device/cert state.

### Core screens
1. **Empty state / hero**: centered composition — "Drop an .ipa here" drop zone, subtle device-connect hint below. Nothing else. No menu clutter.
2. **Device card**: when an iPhone connects over USB or Wi-Fi, a card slides up: device name, iOS version, battery, connection-type icon, trust state. Multiple devices = horizontal card strip.
3. **Install flow**: drag IPA → inline analysis sheet (app name, bundle id, version, min iOS, embedded extensions) → "Install to Praveet's iPhone" primary button. First run inserts the Apple ID step here, not before.
4. **Apple ID sheet**: trust-forward design — explicit copy explaining credentials go only to Apple (with a link to the audit doc/source), 2FA code field appears inline when needed. This sheet is the app's reputation; it must feel like 1Password, not a phishing form.
5. **Progress**: a single slim progress bar inside the device card with a plain-language phase label ("Signing… Installing… Verifying…"). No log spam by default; expandable details for power users.
6. **Library view** (v1): installed sideloaded apps with days-remaining-on-certificate ring indicators, one-click "Refresh all" (the 7-day re-sign is the core retention loop).
7. **Settings**: minimal — signing identity, refresh reminders, advanced (custom anisette, verbose logs).

### Trust UX (this is the differentiator)
- Open-source verification page linked in-app; reproducible-builds statement.
- Every network call documented in-app ("Network activity" transparency panel — a novelty feature nobody in this space has).
- No telemetry by default, opt-in only.

## 6. Architecture (text diagram)

```
┌────────────────────────────────────────────────────────────┐
│  Tauri shell (single binary, WebView2/WebKitGTK/Cocoa)     │
│  ┌──────────────────────────────────────────────────────┐  │
│  │  Frontend: SvelteKit-static + Tailwind               │  │
│  │  - screens, drag-drop, animations, zero logic        │  │
│  └───────────────▲──────────────────────────────────────┘  │
│                  │ typed IPC (commands + progress events)  │
│  ┌───────────────▼──────────────────────────────────────┐  │
│  │  sidecore (Rust)                                     │  │
│  │  ┌─────────────┐ ┌──────────────┐ ┌───────────────┐  │  │
│  │  │ device      │ │ signing      │ │ provisioning  │  │  │
│  │  │ (idevice /  │ │ (apple-      │ │ (Apple APIs,  │  │  │
│  │  │ libimobile- │ │ codesign +   │ │ apple-id auth,│  │  │
│  │  │ device ffi) │ │ zsign logic) │ │ 2FA, profiles)│  │  │
│  │  └─────────────┘ └──────────────┘ └───────────────┘  │  │
│  │  ┌─────────────┐ ┌──────────────┐ ┌───────────────┐  │  │
│  │  │ pairing/    │ │ anisette     │ │ store:        │  │  │
│  │  │ usbmuxd,    │ │ provider     │ │ keychain certs│  │  │
│  │  │ wifi sync   │ │ abstraction  │ │ pairing recs  │  │  │
│  │  └─────────────┘ └──────────────┘ └───────────────┘  │  │
│  └──────────────────────────────────────────────────────┘  │
└────────────────────────────────────────────────────────────┘
        │ USB (usbmuxd TCP 27015 / raw)      │ HTTPS
┌───────▼────────┐                  ┌─────────▼──────────┐
│ iPhone         │                  │ Apple servers      │
│ (lockdownd,    │                  │ (gsa auth,         │
│ installd, afc) │                  │ provisioning)      │
└────────────────┘                  └────────────────────┘
        ▲
  iTunes/iCloud Apple libs (user-installed, never redistributed)
  — only for anisette generation on Windows
```

Key design principles: sidecore is a standalone crate with a CLI — testable headlessly, lets power users script, makes the GUI genuinely thin. Signing must support: injecting extensions/frameworks, entitlements stripping for free accounts (10 App ID cap, 7-day expiry), and the AltStore-style "refresh before expiry" loop.

## 7. MVP → v1 Milestones

**M0 — Spike / de-risk (1–2 sessions)**
- Validate end-to-end on Windows: pair device via idevice crate, list installed apps, install a pre-signed dev IPA. This kills or validates the whole architecture cheaply.
- Validate signing pipeline with apple-codesign on a sample IPA; validate Apple ID auth + 2FA flow against Apple endpoints (port of AltStore/SideStore logic).
- Validate anisette on Windows using locally-installed Apple iCloud libs.
- Deliverable: CLI that installs one IPA on one real device on Windows. No UI.

**M1 — MVP (Windows-first)**
- Tauri shell, drag-drop install, Apple ID sign-in + 2FA, signing, USB install, progress events, basic error surfacing.
- Signed installer (needs a code-signing cert — plan procurement; OSS certs via e.g. [SignPath.io](https://signpath.io) free-for-OSS).
- GitHub Releases auto-update via Tauri updater.
- v0.1 public release + community feedback loop.

**M2 — Polish + the refresh loop**
- Library view, expiry indicators, one-click refresh, Wi-Fi install after pairing.
- macOS port (cheap on Tauri, huge goodwill), Linux experimental.
- Design-system pass, motion polish, dark mode perfection.

**M3 — v1.0**
- Multi-device, app-ID management (register/reuse), extension handling for complex IPAs, network transparency panel, reproducible builds, full docs site, localization-ready strings.
- Security audit (even informal, public) before calling it 1.0 — this app handles credentials.

**Ongoing**: new-iOS-version compatibility tracking (the libimobiledevice community does the heavy lifting), signing-endpoint drift.

## 8. Risks (honest list)

1. **Anisette is the crux.** Everything else is engineering; this is a moving target controlled by Apple. Mitigation: adopt SideStore's battle-tested approach verbatim, contribute fixes upstream.
2. **Apple endpoint drift**: auth/provisioning APIs are private. The community (AltStore/SideStore) tracks these; staying close to that ecosystem is essential — don't go it alone.
3. **Windows driver reality**: usbmuxd comm on Windows historically depends on Apple Mobile Device Support (bundled with iTunes). Decide early: require iTunes installed (simple, what AltServer does) vs. pure-Rust usbmuxd talking directly without Apple's drivers (recent idevice work — verify in M0).
4. **ToS/piracy surface**: keep the app strictly neutral — no pirated-IPA sources, no enterprise-cert abuse. Sideloadly survives partly by this discipline.
5. **Free-account signing limits** (7 days, 3 apps, 10 App IDs/week) are platform reality, not fixable — the UX must make refresh delightful instead of pretending the limits away.

## 9. Key links

- libimobiledevice: https://libimobiledevice.org / https://github.com/libimobiledevice
- idevice (Rust): https://github.com/jkcoxson/idevice
- go-ios (reference): https://github.com/danielpaulus/go-ios
- apple-codesign (Rust signing): https://github.com/indygreg/apple-platform-rs
- AltStore: https://github.com/altstoreio/AltStore
- SideStore: https://github.com/SideStore/SideStore (+ https://github.com/SideStore/anisette-server)
- zsign: https://github.com/zhlynn/zsign
- Tauri v2: https://v2.tauri.app
- Inter font: https://rsms.me/inter/
- SignPath (free OSS code signing): https://signpath.io
