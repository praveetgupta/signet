# iOS Sideloading & Signing — Deep Research Report

Research for a cross-platform (Windows-first) open-source Sideloadly alternative that lets anyone install open-source IPAs on their iPhone with a free Apple ID, no Xcode, no paid developer account.

---

## 1. The fundamental constraint: Apple's code-signing chain

Non-macOS Apple platforms will not run unsigned third-party code. Every app must carry a signature that chains back to Apple, authorized through a **provisioning profile** that binds five things: who may sign (certificate), what may be signed (App ID), where it runs (device UDIDs), when (expiry), and how (entitlements) — see [TN3125: Inside Code Signing: Provisioning Profiles](https://developer.apple.com/documentation/technotes/tn3125-inside-code-signing-provisioning-profiles).

There is **no legitimate way around this**: no exploit-free technique installs arbitrary apps without Apple-issued credentials. Every legitimate sideloading tool (Xcode, AltStore, SideStore, Sideloadly) automates the same trick — use the user's own Apple ID as a free "Personal Team" developer account and mint real development certificates/profiles through Apple's own backend, exactly as Xcode does. The only other avenues are (a) paid $99/yr developer accounts, (b) EU alternative marketplaces under the DMA (AltStore PAL), or (c) illegitimate/abusable paths — leaked enterprise certs, TrollStore/CoreTrust exploits — which are unsafe, revoked constantly, or exploit-bound.

## 2. Free Personal Team vs. paid Apple Developer Program

Per Apple's official [developer account overview](https://developer.apple.com/help/account/basics/about-your-developer-account/) and [membership comparison](https://developer.apple.com/support/compare-memberships/):

| Resource | Free Personal Team | Paid ADP ($99/yr) |
|---|---|---|
| Provisioning profile lifetime | **7 days** | 1 year |
| Apps installed per device | **3** (some report 10 for iOS 16+ — in practice AltStore/SideStore still treat 3 as the safe ceiling; see open questions) | effectively unlimited for dev |
| Registered App IDs | **10, each expiring 7 days after creation; cannot be deleted** — hitting the 11th within a rolling week blocks signing ([explainer](https://borel.one/blog/maximum-app-id-limit-reached)) | effectively unlimited, deletable |
| Registered devices | 3 (expire after 7 days per Apple docs) | 100/device-type/year |
| Capabilities/entitlements | small subset only | nearly all |
| Distribution | device-only, wired/wifi install | TestFlight, App Store, ad-hoc |

**Entitlement reality for free teams** — Apple publishes a [supported-capabilities matrix](https://developer.apple.com/help/account/reference/supported-capabilities-ios/). Free accounts get only a small subset. Empirically (AltStore/SideStore community knowledge):

- **Work on free teams**: basic app execution, App Groups (AltStore itself relies on this), keychain sharing, data protection, most "non-server-mediated" capabilities.
- **Do NOT work on free teams**: Push notifications (aps-environment), iCloud/CloudKit, In-App Purchase, Apple Pay, Associated Domains, Sign in with Apple, HealthKit, HomeKit, NFC, Network Extensions, Personal VPN, Siri/Intents-app-extensions in practice, Hotspot/Wireless config, Carrier entitlements.
- Consequence: a sideloading tool must **strip or rewrite entitlements** when re-signing arbitrary IPAs. Entitlements in the signature must be a subset of what the provisioning profile grants, or installation fails with "invalid entitlements" ([zsign issue #303](https://github.com/zhlynn/zsign/issues/303)). Tools derive the final entitlements plist from the downloaded provisioning profile itself, preserving only compatible entries (e.g. `application-identifier`, `keychain-access-groups`, `get-task-allow`).

**App extensions & app groups**: Each embedded extension (`.appex` — share extensions, widgets, watch apps) needs its *own* App ID registered with a matching bundle ID. On a free account this multiplies consumption of the 10-App-ID budget and can break apps entirely (e.g. widgets using App Groups need the group registered too). AltStore handles this by registering App IDs for every nested bundle ID in the IPA; apps with paid-only extension types (NetworkExtension) simply cannot work.

## 3. How existing tools actually do it (the anatomy)

### 3.1 The private Apple endpoints (what Xcode uses)

There is **no public API** for Personal Team provisioning. Everything is reverse-engineered from Xcode's traffic. The canonical implementation is [rileytestut/AltSign](https://github.com/rileytestut/AltSign) ([DeepWiki analysis](https://deepwiki.com/rileytestut/AltSign/2.2-apple-api-services)):

**Auth**: `https://idmsa.apple.com/IDMSWebAuth/clientDAW.cgi` — Apple ID login (plist/XML protocol), including 2FA flows (trusted-device code or SMS). Success yields `myacinfo` session cookie; subsequent calls exchange it for a session token + dsid.

**Developer services**: `https://developerservices2.apple.com/services/QH65B2/ios/...` (older plist endpoints) plus newer JSON endpoints under `services/v1/`:

| Operation | Endpoint |
|---|---|
| List devices | `ios/listDevices.action` |
| Register device | `ios/addDevice.action` |
| List App IDs | `ios/listAppIds.action` |
| Add App ID | `ios/addAppId.action` |
| Submit CSR → dev certificate | `ios/submitDevelopmentCSR.action` |
| Download dev certificate | `ios/downloadDevelopmentCert.action` |
| Certificates (v1 JSON) | `services/v1/certificates` (GET/DELETE) |
| List/assign app groups | `ios/listApplicationGroups.action`, `ios/addApplicationGroup.action`, `ios/assignApplicationGroupToAppId.action` |
| Download provisioning profile | `ios/downloadTeamProvisioningProfile.action` |

All requests impersonate Xcode: `User-Agent: Xcode`, `X-Apple-I-Identity-Id` (dsid), `X-Apple-GS-Token` (auth token), plus **anisette headers**. The `clientId=XABBG36SBA` query param is Xcode's client identifier ([protocol analysis](https://www.chuxueyun.com/content/47/)).

### 3.2 Anisette data — the hardest problem

Apple's login endpoints demand **anisette data**: hardware-linked machine identifiers and a one-time password proving the request comes from real Apple software on real hardware ([AltStore DeepWiki](https://deepwiki.com/altstoreio/AltStore/4.3-mail-plugin-and-anisette-data)):

- `X-Apple-I-MD` — one-time password
- `X-Apple-I-MD-M` — machine ID
- `X-Apple-I-MD-LU`, `X-Apple-I-MD-RINFO` — local user ID / routing info
- device serial, `X-Apple-I-Client-Time`, locale/timezone headers

These are generated by Apple's private **AuthKit/AKDevice** frameworks. How each platform gets them:

- **macOS**: historically a **Mail.app plugin** (AltPlugin) — Mail has entitlements to load AuthKit despite SIP. AltServer injects the bundle into `/Library/Mail/Bundles/` (privileged install), then harvests headers via XPC. Newer macOS versions broke/changed this repeatedly; Sideloadly moved to "local anisette" and "fake anisette" alternatives.
- **Windows**: extracted from **iTunes + iCloud** desktop components (the non-Microsoft-Store versions). AltServer-Windows and Sideloadly load `iTunesCore.dll`/`Apple Mobile Device` libraries to generate anisette. [alt-anisette-server](https://github.com/NyaMisty/alt-anisette-server) wraps this as a network service ("Anisette-as-a-Service", exactly what Sideloadly does internally).
- **Server/headless**: [Dadoum/anisette-v3-server](https://github.com/dadoum/anisette-v3-server) and `omnisette-server` emulate the Apple client libraries in a Docker container, serving anisette over HTTP on port 6969; SideStore consumes this remotely.
- **Fake/spoofed anisette**: Sideloadly 0.71+ ships "Fake Anisette" — synthetic but well-formed values — which currently works but is a cat-and-mouse game; Apple periodically tightens validation and login breaks until tools adapt. This is the single most fragile component of every sideloading tool (see Sideloadly's [changelog](https://sideloadly.io/changelog.html), dominated by anisette fixes).

**2FA**: login must handle trusted-device and SMS 2FA interactively. Sideloadly/AltStore prompt the user for the 6-digit code mid-flow.

### 3.3 The signing pipeline (desktop side)

Once authenticated, installing an IPA on a device is:

1. **Device communication** via usbmuxd/`libimobiledevice` — USB or Wi-Fi sync. On Windows, drivers come from iTunes' Apple Mobile Device Support package. Handles pairing, reading the UDID, and installing/restoring apps through the AFC/installd services.
2. **Register the device** UDID with the Apple ID (addDevice) — idempotent.
3. **Certificate**: generate a private key + CSR locally, submit via `submitDevelopmentCSR`, download the development certificate. Free accounts are limited to **one active development certificate** — AltStore/SideStore **revoke and recreate** it when needed (this is normal and expected; revocation of a dev cert only breaks apps signed with it, hence refresh flows).
4. **Register App IDs** for the main bundle ID *and every embedded extension/framework bundle ID*, typically rewritten to `<original>.<random suffix or team-scoped>` to avoid collisions, since bundle IDs are globally unique per Apple ID namespace. AltStore rewrites the app's bundle identifier to a unique-per-user form.
5. **Download the provisioning profile** (`downloadTeamProvisioningProfile`) binding cert + App IDs + device UDID.
6. **Re-sign the IPA**: unzip, fix entitlements (subset of profile-granted), re-sign every binary inside-out (frameworks, extensions, then the main binary) using the cert + profile. AltStore uses AltSign's implementation of Apple's codesign format (CMS/SuperBlob, CodeResources); open-source alternatives: **[zsign](https://github.com/zhlynn/zsign)** (C++, cross-platform) or `ldid`. Insert the `.mobileprovision` into the bundle.
7. **Install** over usbmuxd via libimobiledevice's `ideviceinstaller`-equivalent flow. For iOS 16+/17+, enabling Developer Mode and (for JIT apps like emulators) mounting the **Developer Disk Image** matching the device iOS version.

### 3.4 The 7-day refresh problem — the central UX challenge

Because free-team profiles die after 7 days, apps must be **re-signed and re-installed weekly** or they stop launching. How existing tools solve it:

- **AltStore Classic**: requires the computer. The on-device AltStore app periodically wakes (using background refresh tricks, e.g. silent pushes don't exist on free accounts — it uses BGTaskScheduler opportunistically) and asks **AltServer** on the user's LAN (via Wi-Fi sync / mDNS discovery) to re-sign and push refreshed apps. No computer online = no refresh = apps expire. See [AltStore explainer](https://vectree.io/c/altstore) and [AltServer operations](https://deepwiki.com/altstoreio/AltStore/4.1-altserver-operations).
- **SideStore**: the **untethered** breakthrough. SideStore is a fork of AltStore that installs a WireGuard-based VPN ([LocalDevVPN / StosVPN](https://github.com/SideStore)) plus **[em_proxy](https://github.com/SideStore/em_proxy)** — a userspace WireGuard server (boringtun) that does packet source/destination rewriting to defeat iOS's loopback restrictions. The VPN makes the phone's own usbmuxd appear reachable at a non-loopback address, so **[minimuxer](https://github.com/SideStore/minimuxer)** — an in-process reimplementation of usbmuxd/lockdownd running inside the iOS sandbox — can pair with the device *itself* and install/refresh apps **on-device, with no computer at all**, after the initial pairing. Signing credentials (cert + key + Apple ID session) live on the phone; anisette comes from a remote anisette server. See [SideStore README](https://github.com/SideStore/SideStore/blob/develop/README.md).
- **Sideloadly**: desktop-only refresh; you replug/reconnect within 7 days (it does support Wi-Fi refresh). Its remote-anisette convenience service is a paid Patreon feature.

## 4. What is technically impossible, unsafe, or off-limits

1. **No sideloading without some Apple-issued credential chain.** Any architecture still needs a free Apple ID login (or paid account).
2. **No bypass of the 3-app / 7-day / 10-App-ID limits** on free accounts. They are server-enforced. (Worth verifying empirically: community reports suggest iOS 16+ raised active dev apps beyond 3 in some cases, but the App-ID and expiry limits stand.)
3. **Push notifications, iCloud, IAP and other server-mediated entitlements can never work** for free-team-signed apps — the tools must strip them and apps depending on them will degrade or crash.
4. **No auto-refresh without either (a) a computer/server online or (b) the SideStore VPN trick** — there is no legitimate background execution channel reliable enough otherwise.
5. **Enterprise certificate distribution is abuse**: buying/leaking enterprise certs or using services like ESign/Scarlet violates the ADEP agreement, certs get mass-revoked (users lose apps overnight), and shipping that in a product is a legal/ToS liability. Do not build on it.
6. **TrollStore** relies on the CoreTrust bug (fixed in iOS 16.7/17.0+); it is exploit-bound, not portable, and only permanent on vulnerable versions. Fine to link as an option for eligible devices, impossible as a general foundation.
7. **Storing/transmitting users' Apple ID credentials** is the biggest trust/security risk: a sideloading tool handles raw Apple ID passwords and session tokens. Everything must stay local (or on-device); a hosted signing service that touches user credentials would be a phishing magnet and almost certainly draws Apple's attention. Open-sourcing + reproducible builds is the only credible posture.
8. **Apple can change/break the private endpoints at any time** — they are undocumented, and the anisette war proves they actively police them. Expect ongoing maintenance; architect the Apple-API layer as a replaceable module.
9. **Windows specifics**: requires Apple's Windows iTunes/iCloud components for anisette and the Apple Mobile Device USB drivers; the Microsoft Store versions of iTunes/iCloud have historically been incompatible (tools instruct users to install the desktop versions). A pure-no-iTunes path would need a fake-anisette implementation — doable but fragile.

## 5. Recommended signing architecture for the new app

**Desktop companion (Windows/macOS/Linux), Rust or Go+Swift hybrid — but strongly consider leveraging existing OSS rather than reimplementing:**

```
┌─────────────────────────────────────────────┐
│ Desktop app (Tauri/Electron or native)      │
│                                             │
│  ├─ Auth module: idmsa login + 2FA UI       │
│  │     (credentials never leave device)     │
│  ├─ Anisette provider (pluggable):          │
│  │     local-iTunes | docker anisette-v3 |  │
│  │     fake-anisette fallback               │
│  ├─ Apple Developer API client              │
│  │     (port of AltSign: devices/appids/    │
│  │     certs/profiles — isolated module)    │
│  ├─ Signer: zsign core, entitlements        │
│  │     rewriter, bundle-ID rewriting,       │
│  │     inside-out signing                   │
│  ├─ Device layer: libimobiledevice          │
│  │     (usbmuxd, pairing, install, DDI      │
│  │     mounting for JIT)                    │
│  └─ Refresh daemon: Wi-Fi-sync discovery,   │
│        auto re-sign before expiry           │
└─────────────────────────────────────────────┘
          │ initial install + pairing
          ▼
┌─────────────────────────────────────────────┐
│ On-device store app (fork SideStore!)       │
│  minimuxer + em_proxy + VPN loopback trick  │
│  → untethered refresh, sources, JIT         │
└─────────────────────────────────────────────┘
```

Key strategic recommendation: **do not build the on-device half from scratch** — SideStore already solved untethered on-device refresh, is open source (GPL/licensed check needed), and the differentiator the user wants (Apple-quality UX) is overwhelmingly a **design/polish** problem, not a signing-research problem. The highest-leverage plan: fork/adopt SideStore's minimuxer+em_proxy+signing core, invest 90% of effort in the desktop app's UX (first-run pairing, 2FA flow, app library, refresh status) and the store app's design. Alternatively target AltStore/SideStore compatibility and contribute upstream.

**Languages/libs**: zsign or a Rust port for signing; `libimobiledevice`/`idevice` (C, or the Rust `idevice` crate which is modern and actively maintained) for device comms; anisette-v3-server protocol for anisette; plist/bplist handling libraries everywhere.

## 6. Open questions / things to verify before building

1. Exact current 3-app behavior on iOS 17/18/26 — is it enforced per provisioning profile or per device? Any change in recent iOS versions?
2. Which entitlements in practice survive free-team signing on current iOS (needs empirical testing matrix per entitlement).
3. Fake-anisette durability: how often does Apple invalidate it? Should we support pluggable anisette backends (local iTunes, remote server, fake)?
4. Windows without iTunes installed at all — can we bundle/redistribute the needed Apple DLLs? (Licensing question — Sideloadly downloads them on demand rather than bundling.)
5. Microsoft Store vs desktop iTunes compatibility today.
6. App Store risk for the on-device VPN component (SideStore distributes via sideloading itself — presumably ours too; no App Store distribution possible, since these apps violate review guidelines).
7. GPL/licensing implications of forking SideStore/AltStore components vs. clean-room reimplementation.
8. Whether newer iOS versions changed pairing requirements (iOS 17+ pairing flow changes affected libimobiledevice — verify against current `idevice` crate).
9. EU users: is it worth supporting AltStore PAL-style marketplace distribution as a separate path?

## 7. Key sources

- Apple — [Developer account overview (personal team limits)](https://developer.apple.com/help/account/basics/about-your-developer-account/)
- Apple — [Supported capabilities (iOS)](https://developer.apple.com/help/account/reference/supported-capabilities-ios/)
- Apple — [TN3125: Inside Code Signing: Provisioning Profiles](https://developer.apple.com/documentation/technotes/tn3125-inside-code-signing-provisioning-profiles)
- Apple — [Membership comparison](https://developer.apple.com/support/compare-memberships/)
- [rileytestut/AltSign](https://github.com/rileytestut/AltSign) + [DeepWiki: Apple API services](https://deepwiki.com/rileytestut/AltSign/2.2-apple-api-services)
- [AltStore DeepWiki: Mail plugin & anisette](https://deepwiki.com/altstoreio/AltStore/4.3-mail-plugin-and-anisette-data), [AltServer operations](https://deepwiki.com/altstoreio/AltStore/4.1-altserver-operations)
- [SideStore](https://github.com/SideStore/SideStore), [minimuxer](https://github.com/SideStore/minimuxer), [em_proxy](https://github.com/SideStore/em_proxy)
- [Dadoum/anisette-v3-server](https://github.com/dadoum/anisette-v3-server), [NyaMisty/alt-anisette-server](https://github.com/NyaMisty/alt-anisette-server)
- [Sideloadly changelog](https://sideloadly.io/changelog.html) (anisette battle history)
- [zhlynn/zsign](https://github.com/zhlynn/zsign)
- [AltStore, explained part by part — Vectree](https://vectree.io/c/altstore)
- [App ID limit explainer — Borel](https://borel.one/blog/maximum-app-id-limit-reached)
- [Private endpoints protocol analysis (Chinese)](https://www.chuxueyun.com/content/47/)
