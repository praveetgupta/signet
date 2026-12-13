# Catalog

`sources.json` lists what Signet can install and where each release comes from. The app downloads this file from `main`, so a change merged here reaches every user **without an app release**. That's how Signet keeps working when a release moves inside a project or a mirror disappears. A built-in copy (`packages/catalog/src/domain/default-manifest.ts`, which must stay identical; a test checks this) is used when the file cannot be fetched.

The remote copy is not trusted to expand the catalog by itself. It may repair tags, asset names, compatibility and mirrors inside repositories/URLs already built into the app, but it cannot add an app, move an app to another repository, change its reviewed name, bundle ID, install kind or release-channel set, or introduce a new direct-download URL. It also cannot change or remove the checksum of a channel that pins one file or alter a direct download's version metadata. A mirror is valid only when the primary release and that mirror pin the same file. Those changes require an app release. A remote manifest that crosses that boundary is ignored.

## Format

```jsonc
{
  "version": 1,
  "apps": [
    {
      "id": "sidestore",                       // lower-case, digits, dashes
      "name": "SideStore",
      "bundleId": "com.SideStore.SideStore",   // original bundle ID, before sideload renaming
      "kind": "sidestore",                     // "sidestore" | "livecontainer-sidestore" | "app"
      "license": "AGPL-3.0",                   // short review label shown in the app; upstream license text controls
      "minimumIos": "15.0",
      "channels": {
        "stable":  { "github": { "repo": "owner/name", "tag": "v1.2.3", "asset": "App.ipa" },
                     "sha256": "<64 hex characters>",
                     "mirrors": [{ "github": { "repo": "mirror-owner/name", "tag": "v1.2.3", "asset": "App.ipa" },
                                   "sha256": "<the same 64 hex characters>" }] },
        "nightly": { "github": { "repo": "owner/name", "tag": "nightly", "asset": "App.ipa" } }
      },
      "compatibility": [{ "iosFrom": "26.4", "channel": "nightly", "note": "stable cannot refresh on 26.4+" }]
    }
  ]
}
```

- **Locations:**
  - `github` resolves through the GitHub API: the latest release, or `tag`, or—with `tagPattern` such as `v*-bwa`—the newest release whose tag fits one `*` wildcard, paging up to four release-list pages when other product lines or nightly releases come first, for repositories publishing several product lines. The asset has exactly the given name, or, with one `*` in it, the first asset that fits (`StikDebug-*.ipa` for releases whose file name carries the version). No regular expressions: the manifest is fetched over the network. When the API is rate-limited or unavailable, Signet may use the same project's public GitHub release page as a narrow fallback, reading only the matching asset link, its displayed SHA-256 and its exact size; a repository rename is followed only through GitHub-generated release markup, and unusable markup keeps the original API error.
  - `{ "url": "https://…", "sha256": "…", "size": …, "version": … }` is a direct HTTPS download. `size` is optional metadata; the checksum and reviewed version are not.
- **Mirrors** are tried in order when the primary repository, release or asset is gone. A mirror is valid only when the primary release and mirror pin the same SHA-256; a rolling latest/nightly channel cannot have a mirror because an unreachable primary leaves no independent proof that the files are identical.
- **Checksums are mandatory (fail closed).**
  - Every download is verified against a SHA-256, either the one GitHub publishes for the release asset or a `sha256` in the manifest, which pins a specific file.
  - `url` entries must always include `sha256` and `version`; fixed non-nightly GitHub tags also pin `sha256`, because the tag names one reviewed file even though GitHub release assets remain mutable.
  - A release without any known checksum is refused (`catalog.checksum_missing`), never installed unverified.
- **`compatibility`** picks the recommended channel per iOS range (first match wins).

## Inclusion policy

The built-in catalog is curated. An app belongs in it only when all of these are true:

- its source code is publicly available under an OSI-approved license, or its author has explicitly authorized redistribution;
- the download is an official release published by the app's own project, or an availability mirror of the identical file;
- a SHA-256 checksum can be verified before installation;
- the app is not primarily for piracy, DRM circumvention, enterprise-certificate abuse, jailbreak exploitation, stalking, spam, fraud, or malware;
- the copy is not repacked with injected advertising, tracking, cryptocurrency mining, or unrelated payloads;
- the project appears maintained enough that a broken or withdrawn release can be corrected.

Mirrors are for availability, not for substituting a different build. They are accepted only for pinned files: the primary location and every mirror must carry the same reviewed SHA-256, and installation fails closed if the bytes differ.

Signet's catalog infrastructure provides downloads; it does not mean the maintainer endorses every use of an app. Users remain responsible for having the right to install the apps they choose. To report a catalog entry that violates this policy, open a GitHub issue. To suggest an app, use the [catalog app suggestion](https://github.com/praveetgupta/signet/issues/new?template=catalog-app.yml) form; inclusion is a review decision, not a promise. To report a security problem privately, use [SECURITY.md](../docs/SECURITY.md).

### Current review baseline

License summaries are review aids, not legal advice; the upstream license text controls. Entries are reviewed before inclusion and rechecked when upstream release metadata or packaging changes. Every entry below is distributed from the project's own official release location—GitHub Releases or the project's official download site—and is checked against a SHA-256 before installation.

| Catalog entry | License review | Principal use |
|---|---|---|
| [SideStore](https://github.com/SideStore/SideStore) | AGPLv3 | On-device app store and refresh |
| [LiveContainer + SideStore](https://github.com/LiveContainer/LiveContainer) | AGPLv3 | SideStore inside one container app |
| [LiveContainer](https://github.com/LiveContainer/LiveContainer) | AGPLv3 | Runs multiple apps inside one installed container |
| [Delta](https://github.com/rileytestut/Delta) | AGPLv3 | Classic-console emulator; users supply content they are entitled to use |
| [PPSSPP](https://github.com/hrydgard/ppsspp) | GPLv2 or later, with BSD-licensed components | PSP emulator; users supply content they are entitled to use |
| [ARMSX2](https://github.com/ARMSX2/ARMSX2) | GPLv3 or later | PlayStation 2 emulator built from PCSX2 with native ARM64 JIT recompilers; users supply a BIOS dumped from a legitimately owned PS2 and games they are entitled to use. Upstream explicitly maintains an iOS AltStore/SideStore/Feather source and checksum ledger. The official iOS release line requires iOS/iPadOS 17.4+, falls back to a slow interpreter without JIT, has no extensions, uses strict transport security, declares local-network access for DEV9 online play and motion access for gyroscope camera controls, and has no Apple privacy manifest. Imported games can automatically download cover art and controller-skin matches; optional shader, patch, texture and RetroAchievements services use additional network services |
| [Manic EMU](https://github.com/Manic-EMU/ManicEMU) | AGPLv3, with emulator cores under their own open-source licenses | Multi-system retro emulator; users supply content they are entitled to use |
| [Aidoku](https://github.com/Aidoku/Aidoku) | GPLv3 | Manga reader; users choose and supply sources |
| [Tsumiru](https://github.com/Suwayomi/Suwayomi-Tsumiru) | MPL-2.0 | Manga and webtoon reader for a Suwayomi server the user runs or trusts; users and server owners choose extensions/sources and are responsible for content they are entitled to access. Upstream explicitly publishes an unsigned IPA plus AltStore/SideStore/Feather source. The official 1.7.0 IPA is small, iOS 15+, extension-free and correctly versioned; it declares local-network discovery and photo-library access for saving pages, strict internet transport security with only local-network HTTP allowed, no background modes or significant entitlements, and no main Apple privacy manifest. Bundled plugin privacy manifests declare no tracking/collected data. The app checks GitHub for updates on launch by default unless disabled. Suggestions are also enabled by default: opening a manga can send its title, linked tracker ID or source link directly to AniList, MyAnimeList, MangaUpdates, Comick, SimilarManga and MangaDex, with covers from those services' image hosts, until Show recommendations is disabled; cover search can contact AniList, MyAnimeList, Kitsu or MangaUpdates when used |
| [iTorrent](https://github.com/XITRIX/iTorrent) | MIT | Torrent client for content the user is entitled to download; upstream states that the app includes Firebase analytics and crash reporting |
| [Code](https://github.com/thebaselab/codeapp) | MIT | Code editor |
| [Bitwarden Authenticator](https://github.com/bitwarden/ios) | GPLv3 | Two-factor authenticator with local, exportable and optionally account-synced TOTP vaults. Signet follows upstream's official `-bwa` release line because the repository alternates Password Manager and Authenticator releases. The app has no extensions, uses one App ID, asks for camera/Face ID only when those features are used, uses strict transport security, declares app/keychain groups and remote-notification background work, has no main privacy manifest, and bundles Firebase components whose privacy manifests declare non-linked crash/diagnostic data for app functionality/analytics, not tracking |
| [TwinDesk](https://github.com/InukaAsith/TwinDesk) | GPLv3 | Local-first screen, file, clipboard and control sharing between the user's own devices; uses local networking/Bluetooth and optional rough-location/audio background modes, while upstream states that it has no telemetry or cloud service |
| [Open Screen Sharing](https://github.com/nekohasekai/open-screen-sharing) | GPLv3 or later, with an upstream naming restriction | Remote desktop client for the user's own computers over macOS Screen Sharing, VNC or RDP; upstream explicitly offers the release IPA/source for sideloading; uses local networking, optional microphone/background audio, and its Apple privacy manifest states no tracking or collected data |
| [Reynard](https://github.com/minh-ton/reynard-browser) | GPLv3, with Firefox/Gecko components under MPLv2 | Web browser |
| [Fladder](https://github.com/DonutWare/Fladder) | GPLv3 | Client for a user's own Jellyfin server |
| [iSH](https://github.com/ish-app/ish) | GPLv3/GPLv2 with an App Store distribution exception | Alpine Linux shell |
| [LinuxRunner](https://github.com/mxhm11cr/LinuxRunner) | GPLv3/GPLv2 with upstream licensing notices | ARM64 Linux programs and optional desktops; upstream explicitly offers the release IPA for sideloading and provides matching source; user-installed Linux systems/modes can use substantial storage and expose network services, while the app declares optional local-network, Bluetooth, camera, location and background-location access, automatically checks GitHub for updates unless disabled, and has no Apple privacy manifest |
| [RetroArch](https://github.com/libretro/RetroArch) | GPLv3, with emulator/game-engine cores under their own licenses | Multi-system emulator and game-engine frontend; users supply content they are entitled to use. The pinned official buildbot IPA is large because it includes many cores; sideloading can enable JIT/extra cores compared with the App Store build. It declares local-network, Bluetooth, camera, microphone and location access for cores/features; its App Store privacy label says no data is collected, but the sideload release has no Apple privacy manifest |
| [ScummVM](https://github.com/scummvm/scummvm) | GPLv3 | Classic graphic adventures, text adventures and RPGs; users supply game data they are entitled to use. The pinned official IPA is large because it bundles many engines, supports iPhone/iPad file sharing, declares no permissions or background modes, uses strict transport security, and its Apple privacy manifest states no tracking or collected data |
| [Provenance](https://github.com/Provenance-Emu/Provenance) | BSD-like license permitting redistribution, with an upstream commercial branding restriction; emulator cores under their own licenses | Multi-system retro emulator; upstream explicitly offers the release IPA and an AltStore source for sideloading. The download is about 1.1 GB and includes three optional extensions, broad hardware/network permission declarations, iCloud/push/background entitlements, insecure-HTTP exceptions, and crash/diagnostic/purchase-analytics components; users supply content they are entitled to use |
| [DolphiniOS](https://github.com/OatmealDome/dolphin-ios) | GPLv3 aggregate, with substantial GPLv2-or-later code | Focused GameCube and Wii emulator; upstream explicitly offers the non-jailbroken beta IPA and an AltStore/SideStore source because the old stable release is outdated. JIT is practically required for playable speed. The beta declares local-network access for AltServer, broad unencrypted-HTTP support, file sharing, debugging/increased-memory entitlements, optional opt-in Firebase/Dolphin analytics and crash reporting, and no Apple privacy manifest; users supply content they are entitled to use |
| [VCMI](https://github.com/vcmi/vcmi) | GPLv2 or later | Heroes of Might and Magic III engine; users supply game data they are entitled to use. Upstream explicitly documents sideloading and its own AltStore source. The GPL’d official release supports iOS 12+, can extract the Windows GOG installer or copy game folders through Files, declares no special permissions/background modes/entitlements, allows unencrypted HTTP, and has no Apple privacy manifest; multiplayer data stays with the chosen host under upstream privacy documentation |
| [XeniOS](https://github.com/xenios-jp/XeniOS) | BSD-3-Clause / LGPL-2.1 | Experimental Xbox 360 emulator; users supply games they are entitled to use. Upstream explicitly documents manual IPA sideloading through SideStore. The pinned official release requires iOS/iPadOS 26 and JIT before games start, recommends A16-class or newer hardware, declares local-network/microphone/camera/Face ID/motion access for multiplayer/account/spatial-audio features plus background fetch, and has no extensions or Apple privacy manifest. A first-launch notice gates online features; choosing Continue can use update/compatibility/cover-art services, public compatibility reports and internet System Link where players see the device IP/profile ID, with optional account/device linking and separately declinable anonymous diagnostics |
| [UTM](https://github.com/utmapp/UTM) | Apache-2.0 | Faster virtual machines when JIT is enabled |
| [UTM SE](https://github.com/utmapp/UTM) | Apache-2.0 | Slower system emulation that works without JIT |
| [StikDebug](https://github.com/StikDebug/StikDebug) | AGPLv3 | On-device debugger/JIT enabler |
| [Feather](https://github.com/khcrysalis/Feather) | GPLv3 | On-device app signer and installer |

### Reviewed but not included

These review notes are not criticism of the projects; they record why a candidate does not currently meet the inclusion policy.

| Candidate | Review outcome |
|---|---|
| [Bitwarden Password Manager](https://github.com/bitwarden/ios) | The official release is maintained, GPL’d and checksum-verifiable, but it is not included. It embeds six nested apps/extensions, so the complete IPA can consume seven App IDs on a free Apple ID. Apple’s supported-capability table also does not make its central AutoFill credential-provider capability—or its associated-domain, push, iCloud and NFC capabilities—available to free personal teams. Removing those entitlements leaves the password manager’s important system integrations absent or partially functional, which the curated catalog should not present as a polished default. Users who accept those limits can still install the official IPA themselves through Add from a link or a local file. |
| [DevilutionX](https://github.com/diasurgical/devilutionX) | The official 1.5.5 iOS release is maintained and checksum-verifiable, and the real IPA is unusually small and capability-clean. It is nevertheless distributed under the Sustainable Use License, which is not OSI-approved and limits use/distribution to internal, personal or non-commercial purposes. Because Signet may be commercially distributed, catalog inclusion needs broader written redistribution authorization from the authors. Users can still install the official IPA themselves through Add from a link or a local file. |
| [Madeira](https://github.com/willfaust/Madeira) | The official 0.2.0 iOS release is active, checksum-verifiable and structurally valid, and the GPL’d project explicitly supports normal sideloading. It is deferred rather than rejected: upstream’s own licensing working document says it “must be reviewed by an open-source licensing lawyer before any public release” and still lists lawyer review plus a clean-machine rebuild/relink/install verification as open items for its proprietary Metal Shader Converter and statically linked LGPL components. Because Signet curates downloads for a product that may be commercially distributed, the catalog should wait until upstream closes or clarifies those items. The release also requires iOS 26+, JIT and two extensions; users who accept that early research status can install the official IPA themselves through Add from a link or a local file. |
| [MAME4iOS](https://github.com/yoshisuga/MAME4iOS) | The source is publicly available under GPLv2, the project still receives source fixes, and the official 2022.5 IPA is checksum-verifiable and structurally valid. It is deferred rather than rejected because that IPA dates from December 2022 while the source tree has moved years beyond it; there is no current official IPA containing those fixes. The release also uses the generic bundle ID `com.example.mame4ios`, publishes separate incompatible MAME 0.139/0.250 variants, enables broad unencrypted HTTP for its transfer/web-server features, and has no Apple privacy manifest. Users who accept the stale release can still install the official IPA themselves through Add from a link or a local file; the catalog should wait for a current upstream release. |
| [Monal](https://github.com/monal-im/Monal) | The official 6.4.24 iOS release is active, BSD-2-Clause licensed and checksum-verifiable, and the real IPA is structurally valid with detailed privacy manifests. It is not included because the complete IPA embeds two extensions and therefore consumes three App IDs—more than a free Apple ID can keep active alongside SideStore or LiveContainer. Stripping them removes the share sheet and notification service, while upstream explains that the notification service needs Apple’s separately approved `com.apple.developer.usernotifications.filtering` entitlement for core behavior such as silencing redundant pushes, dismissing messages read elsewhere, muted threads and several advanced XMPP features. Ordinary personal or paid accounts cannot provision that approval-only entitlement, so a sideloaded install would not be the polished messaging experience the catalog presents. Users who accept those limits can still install the official IPA themselves through Add from a link or a local file. |
| [PojavLauncher](https://github.com/PojavLauncherTeam/PojavLauncher_iOS) / [Amethyst](https://github.com/AngelAuraMC/Amethyst-iOS) | PojavLauncher is GPL’d and its official 2.2 IPA was a popular sideloading target, but upstream now says it is discontinued and unsupported; the repository is archived and the stable release dates from May 2023. Its successor Amethyst is active and explicitly documents sideloading, but as reviewed on 13 December 2026 it still has no GitHub release or finished trusted source: its own README says those are “available soon,” while current builds are beta Jenkins/CI artifacts. The inspected current beta IPA has no extensions, strict transport security and only local-network/microphone prompts, but it embeds private entitlements such as `com.apple.private.memorystatus` and `com.apple.private.security.container-required` that ordinary Apple provisioning cannot grant, so Signet would have to strip them and validate altered memory/sandbox behavior on real devices. Upstream also still lists the LWJGLX compatibility layer as having an unknown license, leaving redistribution rights unclear. Neither the discontinued original nor the successor’s current beta distribution meets the catalog policy yet; users who accept that status can install upstream’s artifacts manually. |
| [Spotube](https://github.com/team-spotube/spotube) | The active AGPL-3.0-or-later project publishes an official checksum-verifiable unsigned iOS IPA, and the inspected 6.2.0 build is technically attractive: no extensions, one App ID, iOS 15+, strict transport security, only local-network and background-audio declarations, and no Apple privacy manifest. It is nevertheless not included. The app is not merely a neutral local music player: its built-in NewPipe/YouTube source resolves commercial-music metadata by searching YouTube and extracting audio stream URLs, while the product advertises and implements single/bulk “freely downloadable tracks.” Whether one use is lawful depends on the content and jurisdiction, but copyright-holder or platform authorization is not clear enough for a commercially distributed catalog whose policy excludes piracy and legal gray areas. The IPA also still reports the constant bundle version 1.0/build 1 rather than the release version, making imported copies’ update state ambiguous. Users who accept those risks can install upstream’s official IPA themselves through Add from a link or a local file. |

## Changing it

Open a pull request that edits **both** `sources.json` and the built-in copy. CI validates the schema and checks that the two match. Check a change locally with:

```bash
pnpm --filter @signet/desktop catalog-probe                      # resolve every app and channel in this checkout
pnpm --filter @signet/desktop catalog-probe download sidestore stable
pnpm --filter @signet/desktop catalog-audit                      # download and inspect every stable IPA, including privacy/capability declarations
```

The probe uses the checkout's built-in manifest, not the older copy already published on `main`. It can use the public release-page fallback when the unauthenticated GitHub API rate limit is exhausted; `GITHUB_TOKEN` remains useful for repeated maintainer probes. The audit normally uses a fresh temporary cache; set `SIGNET_CATALOG_AUDIT_CACHE` to a local directory to reuse checksum-verified downloads instead of fetching multi-gigabyte releases again.
