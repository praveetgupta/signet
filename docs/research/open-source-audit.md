# Open-Source iOS Sideloading/Signing — Audit Report

*Research deliverable for a planned open-source "Apple-quality" sideloading app (Windows + iPhone, no Xcode, no paid developer account).*

## Executive summary

Sideloading with a free Apple ID ("7-day signing") is a solved problem, but every existing solution ships it as a fragmented stack of aging C/C++ tools. The strongest technical foundation is **SideStore** (fork of AltStore that removed the hard dependency on a companion computer for refreshes) combined with **libimobiledevice** (the only viable Windows-capable device-communication layer) and **zsign** for the actual code signing. A new app should be an **original implementation that embeds/forks these libraries** rather than a fork of AltStore/SideStore — their app code is iOS-side Swift entangled with legacy design decisions, while the valuable parts are the C libraries and protocols.

Key legal/security reality: any app in this space must handle the user's Apple ID credentials and talk to undocumented Apple private APIs (Anisette, provisioning endpoints). AltServer's approach — never storing the password, sending it only to Apple over TLS — is the benchmark. **Never** reuse ESign or random "signing service" code paths that embed enterprise certificates; they are piracy-adjacent and frequently revoked.

---

## Project-by-project audit

### 1. AltStore / AltServer / AltSign
- **Repos:** [rileytestut/AltStore](https://github.com/rileytestut/AltStore), [rileytestut/AltServer](https://github.com/rileytestut/AltServer), [rileytestut/AltSign](https://github.com/rileytestut/AltSign)
- **License:** AGPL-3.0 (AltStore, AltServer); AltSign license varies — **verify per-repo; AGPL is a hard constraint** (any network-facing fork must open-source).
- **Platform:** AltServer is macOS/Windows; AltStore app is iOS (Swift). AltSign is the C/Objective-C signing/provisioning core — it re-implements the Xcode signing flow against Apple's private developer-services endpoints.
- **Architecture:** AltServer on desktop ↔ talks to device over USB/Wi-Fi; authenticates Apple ID against `gsa.apple.com`, generates anisette data, signs the IPA with a free or paid cert, installs via lockdown services. On Windows it leans on iTunes/iCloud (non-Microsoft-Store versions) for Apple Mobile Device drivers and anisette. The AltStore on-device app refreshes the 7-day cert while on the same Wi-Fi network.
- **Reusable:** AltSign is the **reference implementation for provisioning** (creating App IDs, certs, profiles with a free account). Anisette generation (the machine-identity headers Apple requires) is the hardest, least documented piece — the crown jewel of the whole stack.
- **Maintenance:** Riley Testut maintains it but slowly; focus shifted to AltStore PAL (the EU DMA marketplace version). AltServer is notoriously flaky on Windows.
- **Limitations:** Requires iTunes/iCloud installed on Windows; clunky UI; classic AltStore refresh requires the desktop on the same network.
- **Security:** Good model — credentials go only to Apple. AGPL means derivatives must also be AGPL — acceptable for an open-source app, but rules out a closed-source future.

### 2. SideStore
- **Repo:** [SideStore/SideStore](https://github.com/SideStore/SideStore)
- **License:** AGPL-3.0 (inherited).
- **Platform:** iOS app; uses an **embedded WireGuard VPN trick** so the device can talk to "itself" as if a computer were present — refresh no longer needs a PC.
- **Architecture:** AltStore fork + [minimuxer](https://github.com/SideStore/minimuxer) — a Rust rewrite of the muxer/anisette/install logic wrapping libimobiledevice — plus emulated anisette (via Dadoum's Provision) or a local anisette server.
- **Reusable:** **minimuxer is arguably the most valuable modern component** — Rust, cross-platform-minded, implements pairing-file handling, anisette, installation. Closest existing thing to what a fresh cross-platform implementation would look like.
- **Maintenance:** Active community project, frequent releases, responsive Discord; code quality mixed (fork evolution, patch layers).
- **Limitations:** Initial install still needs a computer or workarounds; the VPN hack is fragile across iOS updates; UI inherited from AltStore.
- **Security:** Community-run anisette servers historically — a privacy concern since anisette data identifies the machine; prefer local generation.

### 3. libimobiledevice / ideviceinstaller
- **Repos:** [libimobiledevice/libimobiledevice](https://github.com/libimobiledevice/libimobiledevice), [libimobiledevice/ideviceinstaller](https://github.com/libimobiledevice/ideviceinstaller), plus libusbmuxd, libplist, usbmuxd, libimobiledevice-glue.
- **License:** LGPL-2.1 (libraries) / GPL (tools) — LGPL permits dynamic linking from non-GPL code.
- **Platform:** True cross-platform C — Linux, macOS, **Windows**.
- **Architecture:** Re-implements Apple's usbmuxd protocol, lockdown services, AFC, installation proxy (`com.apple.mobile.installation_proxy`), house arrest, pairing.
- **Reusable:** **This is the device-communication layer, full stop.** The only mature non-Apple implementation working on Windows without iTunes drivers. `ideviceinstaller` demonstrates app install/uninstall end-to-end.
- **Maintenance:** Slow but steady; historically lags new iOS versions — iOS 17+ introduced the CoreDevice/RemoteXPC tunnel for developer operations, and libimobiledevice support is partial/recent (see pymobiledevice3 below).
- **Limitations:** No signing, no provisioning — purely transport. Modern developer-mode disk image (DDI) mounting needed for some features.
- **Security:** Solid, battle-tested; standard pairing-record trust model.

### 4. pymobiledevice3 (bonus — important)
- **Repo:** [doronz88/pymobiledevice3](https://github.com/doronz88/pymobiledevice3)
- **License:** GPL-3.0.
- **Platform:** Python, cross-platform incl. Windows.
- **Why it matters:** Most actively maintained implementation of the **iOS 17+ RemoteXPC/CoreDevice tunnel** required to talk to developer services on modern iPhones. Essential reference material even if you don't ship Python.
- **Limitations:** GPL; painful to distribute Python on Windows; it's a reference, not an embeddable core.

### 5. zsign / ldid
- **Repos:** [zhlynn/zsign](https://github.com/zhlynn/zsign), ldid (saurik; mirrors e.g. [ProcursusTeam/ldid](https://github.com/ProcursusTeam/ldid))
- **License:** zsign MIT; ldid licensing murky (saurik).
- **Platform:** zsign is C++ cross-platform incl. Windows — **this is what most modern IPA signers use.**
- **What it does:** Re-signs an IPA with a given cert+profile: rewrites entitlements, embedded.mobileprovision, CodeResources, Mach-O code-signature blob (SHA-256 slots, DER entitlements, iOS 15+ requirements).
- **Reusable:** zsign as a library is the standard signing backend. AltSign by contrast only provisions.
- **Maintenance:** Lightly maintained but stable; several active forks fix newer edge cases.
- **Security:** Neutral tool — the concern is which cert it signs with, not the tool.

### 6. Feather
- **Repo:** [khcrysalis/Feather](https://github.com/khcrysalis/Feather)
- **License:** GPL-3.0.
- **Platform:** **On-device iOS signer** — signs IPAs on the iPhone itself using embedded zsign; cert import, localhost install tricks.
- **Reusable:** Excellent UX reference for certificate management and on-device signing flow; proves zsign runs fine on-device. Its modern Swift structure is worth studying for the companion-app portion.
- **Maintenance:** Active, popular.
- **Limitations:** Requires already having a certificate — doesn't solve provisioning with free Apple IDs.

### 7. ESign
- **License:** **Closed-source.** On-device signer distributed as an IPA.
- **Verdict:** Cannot be reused or audited; distribution often involves leaked enterprise certificates. **Exclude entirely.**

### 8. Other relevant projects
- **[Dadoum/Provision](https://github.com/Dadoum/Provision)** — D-language cross-platform reimplementation of Apple provisioning + anisette generation (reverse-engineered CoreADI/AppleTrHM logic), used by SideStore. **Critical upstream** for Windows without iTunes dependencies. License: verify before shipping.
- **[Dadoum/anisette-v3-server](https://github.com/Dadoum/anisette-v3-server)** — anisette server companion.
- **[SignTools/SignTools](https://github.com/SignTools/SignTools)** — web-service signer using AltSign in CI; Apache-2.0; useful service-architecture reference.
- **Sideloadly** — closed-source freeware; relevant only as the feature checklist to beat (drag-drop IPA, bundle-ID editing, JIT, app-specific passwords, auto-refresh).
- **SideJITServer / pymobiledevice3 JIT** — enabling JIT is a frequently requested side feature.

---

## Comparison table

| Project | License | Windows core? | Lang | Reuse value | Maintenance | Key limitation |
|---|---|---|---|---|---|---|
| AltStore/AltServer | AGPL-3.0 | Partial (needs iTunes) | Swift/C# | Provisioning reference, feature checklist | Slow, PAL-focused | Flaky on Windows, dated UI |
| AltSign | verify/MIT-ish | Yes | Obj-C/C | Apple ID auth + provisioning API | Stale | Undocumented Apple APIs drift |
| SideStore | AGPL-3.0 | n/a (on-device) | Swift | VPN refresh trick, UX precedent | Active | Fork baggage |
| minimuxer | AGPL-3.0 | Yes | Rust | Modern pairing/install/anisette core | Active | iOS-oriented embedding |
| libimobiledevice | LGPL-2.1 | **Yes** | C | Device comm layer — essential | Slow but alive | iOS 17+ tunnel partial |
| pymobiledevice3 | GPL-3.0 | Yes | Python | iOS 17+ CoreDevice reference | Very active | Not embeddable |
| zsign | MIT | **Yes** | C++ | Signing backend — essential | Stable | None major |
| Dadoum/Provision | verify | Yes | D | Anisette + provisioning, cross-platform | Moderate | D-language interop |
| Feather | GPL-3.0 | n/a | Swift | Cert-management UX reference | Active | Doesn't provision free certs |
| ESign | Closed | — | — | None | — | Unauditable, cert-piracy risk |
| SignTools | Apache-2.0 | Yes (server) | Go | Service architecture reference | Low activity | CI-hacky |

---

## Recommendation

**Build an original implementation; do not fork AltStore/SideStore.** Forking inherits AGPL obligations plus years of Swift/iOS-centric debt, and the valuable parts (provisioning, signing, transport) are separable libraries anyway.

Recommended architecture:

1. **Desktop app (Windows-first, cross-platform):** Tauri or native-shell UI for the "Apple-class" polish, with a Rust (or Go/C++) core embedding:
   - **libimobiledevice** (LGPL — dynamic linking keeps licensing clean) for USB/Wi-Fi device communication;
   - **zsign** (MIT) for IPA re-signing;
   - **Provisioning/anisette:** port or FFI-bind **Dadoum/Provision**, or reimplement AltSign's provisioning flow in Rust, using pymobiledevice3 as the up-to-date reference for iOS 17+ CoreDevice tunnels.
2. **On-device companion app** (signed by the same free cert) for the 7-day refresh — fork SideStore's refresh machinery only (AGPL compliance is fine since the whole project is open-source).
3. **License:** AGPL-3.0, consistent with the ecosystem being borrowed from.
4. **Security posture (non-negotiable for a trust-sensitive app):** Apple ID credentials in memory only, sent solely to Apple endpoints; local anisette generation rather than third-party anisette servers; reproducible builds; no analytics; no enterprise-cert support.

**Key risks for the parent session:** (a) Apple's private provisioning APIs are undocumented and drift — expect ongoing maintenance burden; (b) the iOS 17+ CoreDevice/RemoteXPC stack is the hardest technical nut on Windows — budget serious time or fall back to USB pairing; (c) the on-device companion itself needs sideloading — the bootstrap loop (desktop installs companion) mirrors Sideloadly and works; (d) Windows historically depends on Apple drivers — minimizing/eliminating that dependency (via libimobiledevice + WinUSB) would itself be a headline feature.
