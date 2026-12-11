# Security review notes

> Scope: the Signet desktop shell, IPC boundary, credential storage, network handling, catalog/downloads, update path, logging, packaging and release pipeline on current `main` (the latest tagged alpha may lag it). This is a maintainer review, not an independent audit. Report vulnerabilities privately through [SECURITY.md](SECURITY.md).

## Verified controls

### Desktop shell and IPC

- The renderer is sandboxed, uses context isolation, and has Node integration disabled.
- The packaged renderer has a restrictive Content Security Policy: no remote code, objects, frames, workers or form posts. Inline styles are allowed because the UI libraries use them for positioning.
- Packaged copies flip Electron's security fuses: they cannot be launched as plain Node.js, inherit `NODE_OPTIONS` or inspector arguments, or load application code from outside `app.asar`; supported macOS/Windows executables also carry the asar integrity data Electron checks at startup.
- Navigation away from the bundled UI and embedded webviews are blocked. Pop-ups are denied; only allowlisted Apple, Microsoft and Signet links open in the user's default browser.
- Permission requests are denied except sanitized clipboard writes.
- Engine calls cross a typed RPC boundary with zod validation; URLs, identifiers and batch sizes have conservative length/count limits before they can reach the Engine. IPA file picking and save-folder picking are mediated by the main process. The window receives only random per-app-session file ids for user-picked or user-dropped `.ipa` files; main keeps the real paths, revalidates them as absolute `.ipa` paths, and the resolver accepts only ids it issued. Save folders are likewise accepted only by an id main itself issued, so the renderer cannot use the resolver or save flow to open or write arbitrary paths.
- The only other preload-exposed desktop controls are close-to-background mode, opening at login, a no-input action that shows and focuses Signet, and fixed-kind attention notifications for an unattended automatic refresh. Background/login use boolean writes plus a four-state read, with no paths or process details. Main persists the background preference, creates the tray/menu-bar icon itself, refuses to hide the window unless that icon exists, and reveals a window before removing the tray when the mode is disabled, so the preference cannot silently strand an invisible app. Login registration is performed only by main, for Signet's own executable and a fixed hidden-launch argument; a hidden login launch also requires the background tray to be usable, so the renderer cannot use it as a covert persistence mechanism. Notification IPC accepts only two automatic-refresh kinds and short title/body strings; main strips unsafe control/format characters while preserving meaningful zero-width joiners, collapses whitespace, caps length, serializes requests so concurrent calls cannot race the limits, coalesces repeats, applies a small hourly budget, and binds activation to revealing Signet. Main waits briefly for the native `show` confirmation before reporting success, keeps only a bounded set of live notification objects, and uses a stable Windows toast identity plus the process activation hook so Action Center activation can still reveal Signet. A renderer failure, native failure/timeout or unsupported host falls back to the explicit window reveal. Automatic-refresh retry classification stays in the renderer and never sends failure details, paths, account identifiers or device identifiers across this IPC: it can only choose one of the fixed generic notification kinds.
- Direct IPA URLs and app-source URLs must be HTTPS and cannot embed a user name or password, so credentials are not kept in source/download state. An unchecksummed direct link inspected for installation is pinned to the SHA-256 of those exact bytes, preventing the file from changing between inspection and installation. URL query strings are used only for the requested download; once that download succeeds, query strings and fragments are dropped from run state, the remembered app origin and the installed app mark, because they can carry signed-download tokens. Redirects cannot downgrade to HTTP, are capped, and sensitive Apple/cookie headers are stripped when a redirect crosses hosts.

### Credentials, certificates and pairing material

- Apple IDs, sessions, certificates, private keys and pairing material are stored in encrypted local files whose key is protected by Electron `safeStorage` and the operating-system keychain where available.
- Secret writes are serialized and written through temporary-file replacement; secret files use owner-only permissions.
- Linux systems without a usable keyring fall back to memory-only secrets rather than writing unprotected secrets, and the UI reports that accounts cannot persist.
- Logs are memory-only in the app and are deeply redacted for passwords, tokens, cookies, private keys, Apple security codes, signed-URL query strings and device identifiers before display or copying.
- The Devices screen shows an abbreviated UDID rather than the full identifier; copying the whole UDID requires a deliberate button press.

### Catalog, IPA validation and installation

- Built-in catalog releases must resolve to a SHA-256 checksum before installation. Downloaded bytes are hashed and sizes are checked; mismatches are refused and not kept. Cached catalog downloads are hashed again before reuse, and corrupt cache entries are deleted and downloaded again. Interrupted catalog and direct downloads are held only as hidden partial files for bounded resumability, are never returned before final verification, and stale partials are removed.
- Catalog entries with neither a GitHub asset digest nor a manifest checksum are skipped rather than installed unverified. If the GitHub REST API is rate-limited, unreachable or times out, a narrow public-release-page fallback may read the same project's matching asset link and GitHub-displayed digest, following a repository rename only through GitHub-generated release markup; malformed fallback markup is not trusted. Fresh successful resolutions are persisted briefly across restarts, and a bounded stale answer may be used only when the network or GitHub cannot answer, never when the source is verifiably gone.
- The remotely updated catalog manifest may repair tags, asset names, compatibility and mirrors inside the built-in apps' trusted repositories/URLs. It is ignored if it adds an app, moves one to another repository, changes its bundle ID or install kind, introduces a new direct-download URL, or changes/removes the checksum of a channel that pins one file; those changes require an app release. Every mirror of a pinned channel must carry the same checksum.
- Direct user-supplied IPA URLs may carry a publisher-supplied SHA-256, which Signet verifies before keeping the download. Completed direct downloads are rehashed before reuse and reused only when they still match that checksum; corrupt entries are deleted and downloaded again. Without one, an install planned from Preload is pinned to the SHA-256 of the exact bytes inspected, so a mutable URL cannot change between inspection and installation; independent later installs still treat the URL as mutable. Signet validates the IPA structure, encryption state, bundle identifiers, device family, architecture and minimum OS before signing, but the user is still responsible for trusting the source.
- Direct IPA downloads share the catalog's 2 GiB size cap. Oversized or corrupt partial downloads are removed; ordinary interrupted partials remain hidden and resumable for a bounded time. Unverified and Range-resume state is keyed by the exact resource URL because query parameters can select different files, while completed reuse is keyed or found by SHA-256 and rehashed before use; small digest aliases let signed links change query strings or file names without copying the IPA. The desktop cache is also bounded by a least-recently-used soft cap that skips active, recent, hidden resumable and newly written entries. Settings can measure and clear the download cache; that operation is confined to Signet's fixed application-data download root and cannot be redirected by the renderer.
- Catalog update checks compare the checksum/version of the exact release recorded at install time, including moving Nightly tags and apps whose bundle numbering differs from release tags. Catalog updates are installed through the catalog path so checksum verification remains in force.
- Network-routed lockdown sessions are refused if the device answers that TLS is not wanted; Signet does not continue a Wi-Fi device session in plaintext. USB behavior is unchanged.
- Wi-Fi discovery treats mDNS as untrusted input: once a device has matched a cryptographically signed advert, a later unsigned advert with only its public MAC is treated as imitation, and invented instances, host names and follow-up queries are bounded so a hostile LAN cannot make the search grow or multicast without limit.
- Imported `.p12` files are size-capped and their plaintext key-derivation iteration counts are checked before node-forge derives keys, so a tiny hostile certificate bundle cannot make the app perform billions of pure-JavaScript hash rounds.
- Signet does not decrypt App Store apps, bypass DRM, use enterprise certificates, exploit the device, or bypass Apple's free-account quotas.

### Updates and release supply chain

- Automatic updates install only files signed by this repository's release workflow for the matching version tag. The Sigstore identity and issuer are pinned; upstream IPAForge releases are not accepted.
- Release files also carry `SHA256SUMS.txt`, individual Sigstore bundles, and GitHub build-provenance attestations for manual verification.
- The macOS self-signed certificate gives versions a stable local code-signing identity but is not Apple notarisation and is not treated as release-authenticity proof.
- Release actions are pinned by commit SHA. The release workflow verifies macOS code signatures before upload.
- Runtime dependency licenses are audited and shipped in `THIRD_PARTY_NOTICES.md`; `pnpm audit:security` runs in CI.
- Dependency overrides and pnpm patches are checked in, including the Sigstore patches needed for Electron's BoringSSL behavior.

## Residual risks and honest limits

1. **Apple private-service behavior can change.** Signet uses undocumented Apple developer-service behavior also used by the sideloading ecosystem. Apple can rate-limit, alter or disable it. Signet should fail clearly, not hide that risk.
2. **Anisette infrastructure is a trust boundary.** Signet sends required device/client metadata, not Apple passwords or verification codes, to the selected anisette provider. Users can choose servers, but third-party infrastructure remains an operational and privacy risk.
3. **User-added sources and IPAs are not made safe by validation.** Structural validation and checksums detect corruption/tampering when a trusted checksum exists; they cannot prove an app is benign.
4. **Built-in catalog apps are still third-party software.** Curation, official-release locations and checksums reduce supply-chain risk, but they cannot prove an upstream project or release is benign.
5. **No Apple notarisation or Windows publisher certificate yet.** first-launch warnings are expected. Sigstore verification is currently the strongest release-authenticity check.
6. **Build-only dependency alerts are triaged, not hidden.** `electron-builder`/`node-gyp` currently pull vulnerable `tar`/`glob` major versions that those tools do not support upgrading safely. They are not shipped in the app and are not exposed to attacker-supplied archives in normal use, but upstream fixes should be adopted when compatible.
7. **Real-device and desktop-platform coverage is incomplete.** The engine has extensive tests and real-hardware probe support, but the Signet fork still needs broader validation across iOS versions, Windows configurations and macOS versions. Native notification delivery and activation depend on OS permission, Focus/notification settings, Windows registration and macOS code signing; the fallback is tested, but real macOS/Windows notification behavior still needs manual validation.
8. **Renderer compromise is reduced, not impossible.** A hostile renderer cannot use the file resolver for paths main did not register, but renderer-supplied HTTPS URLs remain a network-use boundary that needs tighter limits.
9. **A compromised user computer is out of scope.** OS keychains and process isolation cannot protect secrets from an attacker who already controls the user's unlocked machine.

## Review routine

Before each stable release:

- run the full unit, browser, accessibility, typecheck, lint, boundary, locale, license and dependency-audit checks;
- run the live catalog probe and review skipped/unverifiable apps;
- verify release checksums and at least one Sigstore bundle identity;
- review new network endpoints, external links, secret storage keys and log fields;
- update this document when a control or residual risk changes.
