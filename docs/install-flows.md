[← Apple Account](apple-account.md) · [Back to README](../README.md) · [Engine RPC →](rpc.md)

# Install Flows

`@signet/installer` puts the other packages together. Each flow is a pipeline: an ordered list of steps over one shared state, with progress, cancellation, retries for read-only steps and resume from a checkpoint. The UI (and the `install-probe` maintainer tool) talk to it only through the Engine facade, `createEngine()` in `packages/installer/src/engine.ts`.

## The flows

### Install SideStore

Installs SideStore, or LiveContainer with SideStore inside, from the catalog. The steps:

| # | Step | What it does |
|---|---|---|
| 1 | `device` | Opens the device and stops at once if it is locked, Developer Mode is off, or it does not trust this computer |
| 2 | `resolve-0` | Picks the release: the channel you asked for, or the one recommended for your iOS version |
| 3 | `download-0` | Downloads it into the cache and checks its SHA-256 |
| 4 | `inspect-0` | Reads the IPA (structure, extensions, encryption) and checks the device can run it (minimum iOS, iPhone/iPad family, 64-bit slice) before anything is sent to Apple |
| 5 | `sign-in` | Opens the saved Apple account; asks for the password or a 2FA code only when Apple wants them |
| 6 | `team` | Uses the requested team, the one remembered for the account, or the only one; otherwise asks |
| 7 | `register-device` | Registers the device with the team if it is not registered yet; Apple answering `addDevice` with resultCode 35 (already on the team, though not listed) counts as registered |
| 8 | `certificate` | Reuses the stored certificate; otherwise creates one. When the team has no room, asks which certificate to revoke |
| 9 | `app-ids` | Plans the new bundle IDs and checks the App ID budget. If it does not fit, the flow stops with the date the next slot frees up |
| 10 | `free-apps-0` | Free teams only: makes room under the free-app limit (see below) |
| 11 | `provision-0` | Creates the App IDs and app group, and downloads the profiles |
| 12 | `sign-0` | Signs the app and puts the signing certificate into SideStore (`ALTCertificate.p12`) |
| 13 | `install-0` | Installs it with progress |
| 14 | `pairing` | Places this computer's pairing file into the installed app (for LiveContainer, into the SideStore inside it), and on iOS 17.4 and later its remote pairing file next to it (`detail.remote`). SideStore can fall back to its classic file; a remote-only or merged target that needs the missing remote pairing fails with `device.remote_pairing_unavailable` instead of reporting success without it. Silent device answers time out instead of spinning; a retry uses a fresh device connection |
| 15 | `remember` | Remembers the team for the account |

A new certificate is stored with its private key, per account and team, as soon as Apple issues it. The key never appears in the flow's state or checkpoint.

### Install apps

Installs one or more IPAs, from the catalog, from files or from links (an app source's apps are added by their download link), one after another (the Preload page). A direct link stays a link until its run starts, so it is downloaded in that app's ordinary `download` step with cancellation, byte progress and resume instead of during an indeterminate starting state. It may carry a publisher-supplied SHA-256; the desktop verifies it before the downloaded IPA is kept, and may reuse a completed cache entry only after rehashing it to the same checksum. When a link has none, the install plan pins the run to the SHA-256 of the exact bytes it inspected, so a mutable link cannot silently change between inspection and installation. A link's query string is used only for that download; once the download step succeeds, query strings and fragments are dropped from the run state, the remembered origin and the app mark, because they can carry signed-download tokens. All apps are downloaded and inspected first, each checked against the device (minimum OS version, device family, architecture), so an app the device cannot run stops the run before any Apple call. The same inspection extracts factual permission (including app-written explanations), background, detailed main/nested privacy-manifest, file-sharing, URL-scheme, App Transport Security and entitlement declarations, which Preload shows through its **Access** dialog before the install starts. Values are bounded and stripped of hostile control characters, with concise plain-language warnings for insecure HTTP, declared tracking and debugger access beside the exact technical values. An Apple TV takes only tvOS apps and is registered and provisioned under `tvos/`; a Vision Pro takes visionOS, iPhone and iPad apps. The account steps then run once (sign-in, team, device, certificate) and check the App ID budget for all apps together. After that, each app goes through `free-apps`, `provision`, `sign` and `install`. When the list holds a catalog app registered for pairing (SideStore on its own or in LiveContainer, StikDebug or another pairing-aware helper), the run ends with the `pairing` step for those apps, as Install SideStore does. SideStore receives the classic pairing file and, on iOS 17.4 and later, its remote pairing file beside it. A catalog app registered for remote-only pairing instead receives only its remote-pairing file; Signet never writes a classic pairing into a remote-only path. When that required remote pairing cannot be made or reused on a remote-capable device, the pairing step fails recoverably rather than completing the install as though pairing succeeded. Each app's steps carry its place in the list (`inspect-0`, `install-1`), which the UI groups them by.

**Save signed .ipa instead.** `installApps` takes `save: { folder, apps }`: the apps at those positions are provisioned and signed like the others, then written to `folder` (`save-N`, through the host's `SignedIpaFolder`; desktop: never over a file already there, `App (2).ipa` instead) and not installed. They take no free-app slot and get no pairing file. A saved IPA never carries the signing certificate's private key, whatever the app, and is always compressed. The folder comes from the host's folder dialog: the RPC server keeps its path and the page names it only by an id, so a run can only write where the user chose.

The signing certificate goes only into an app Signet has a reason to trust:

- a catalog release whose download matched the SHA-256 published by GitHub or curated in Signet's catalog;
- a file you picked, only after you agree. If the IPA really contains SideStore (checked from its bundles, never from the bundle ID alone), Signet asks before sharing the certificate and its private key. If you decline, the app is installed without it.

### Installed apps and Refresh

After each app is installed, the Engine remembers it (`InstalledStore`, desktop: `<dataDir>/installed.json`): its installed and original bundle ids, name and version, where it came from (a catalog app, a link or a file) and the certificate trust it had. It keeps the app's original IPA too (`KeptIpaStore`, desktop: `<dataDir>/kept`), one per app and device.

- `installedApps({ udid, teamIds })` reads the device: each profile signed by one of the teams names its app and expiry, installation_proxy says which of those apps are installed, and a record whose app is gone is forgotten with its IPA. Apps without a record were installed by another tool.
- **The Signet mark.** Signing adds an `Signet` dictionary to the app's `Info.plist`: `Version`, `OriginalBundleID`, the final `BundleID` and `TeamID`, any custom `DisplayName` or `StripExtensions`, `Origin` (catalog app, link or file name) and `CertificateSerial`, the certificate that signed it. installation_proxy returns it with the app, so another computer signed in with the same Apple ID recognises the app as Signet's, knows where to install it again from, and which certificate it depends on.
- **`refreshPlan({ udid, accountId, teamId?, bundleIds })`** decides, per app, how Refresh treats it. While the certificate in the app's mark is still valid for the team (listed, not revoked, not expired), the app only needs a new profile (`profile`). Otherwise it's installed again: `reinstall` with `reason: "certificate"` (revoked or replaced) or `"unmarked"` (no mark: installed before marks, or by another tool). SideStore (alone or inside LiveContainer, from the catalog) is `reinstall` with `reason: "sidestore"`, installed over itself with its data kept, whenever the version on the device can be had: this computer's kept copy of that version, or that version's release (the recorded release tag is used when it differs from the bundle version; otherwise stable releases are found by their version tag, `catalog.resolve(appId, channel, signal, version)`). SideStore shows the expiry of the profile inside its own files (read each time it opens), which a new profile on the device doesn't change, and nothing outside SideStore can update the date it keeps itself. When the version can't be had (an older Nightly, whose single tag has moved on), it gets a new profile only.
- **A refresh never changes an app's version.** An app installed again goes from the kept copy only when it is the version on the device (the app may have updated itself since); otherwise the source carries `version` (catalog, link or an AltStore source's entry for that version), and the inspect step refuses any other version with `installer.version_unavailable`. A newer version is **Update**'s job.
- **Custom identity.** A source may choose a Home Screen display name, a complete replacement main bundle identifier and removal of optional app extensions before signing. Signet derives nested bundle IDs and the app group from that replacement, writes the custom name into the main Info.plist, and records the final bundle ID, team and choices in both its local installed record and the app's embedded `Signet` marker. Refresh therefore signs the same identity and extension set again, including on another computer; a refresh or update never silently returns to the original name, bundle ID or extensions. Before any App ID write, Signet refuses final bundle identifiers that collide across apps, including their extensions. Distinct custom identifiers can install several copies of the same original app side by side; each copy has its own App IDs, container and installed record.
- **`refreshApps({ udid, accountId, teamId?, profiles, apps })`** is Refresh, in one run and for one signing team. A batch spanning several teams must be split by the caller into separate runs; putting another team's app in one run would change its signing identity and lose its data. The apps in `apps` are signed and installed again, as in installApps (steps numbered from 0). Each bundle id in `profiles` gets a `profiles-N` step (numbered after them): a new profile from Apple for the app and its extensions, installed on the device, and the old ones removed. This is how SideStore refreshes: nothing is installed again, and it works for an app whose IPA this computer never had. With only profiles, the run skips the certificate and App ID steps.
- A Refresh or Update from a link names the app it replaces (`replaces`, its original bundle id). The inspect step refuses any other app (`installer.wrong_app`) before any Apple call, so a link in an app's mark, or in a source, can't put another app in its place with its data.
- An app installed again from its kept IPA is `{ kind: "installed", bundleId }`: the rpc server asks the Engine for the app's kept IPA and record (`installedSource`); the flow checks it again and keeps its certificate trust (no question), and SideStore gets its pairing file as on its first install. The same bundle id and team make it an upgrade: the app keeps its data. An app without a kept IPA fails with `installer.kept_ipa_missing`.
- `removeApp({ udid, bundleId })` uninstalls the app and forgets it.

### Repair SideStore

- **`checkSideStore({ udid, accountId, teamId? })`** reads, without changing anything:
  - the device: locked (then nothing else is read: an app's container stays closed) and Developer Mode;
  - SideStore among the user apps: its stock final identity (`com.SideStore.SideStore` or `com.SideStore.SideStore.<TEAMID>`), or a customized final identity recognized by the original bundle ID in Signet's marker/record. Its version and custom identity choices are read with it, and `signedBy` comes from the team on its profile or marker/record rather than being parsed from a customized final bundle ID: the team in use, another of the Apple ID's teams, or another Apple ID;
  - its expiry, from its profile, and the latest catalog version on its channel (none when the catalog can't be reached);
  - `signing`: the certificate in its Signet mark against the signing team's valid certificates (listed, not revoked, not expired), or `unknown` without a mark;
  - `ownCertificate`: `ALTCertificateID` in its Info.plist (the serial of the certificate it refreshes with) against the same list: `valid`, `missing`, or `other` (it may have replaced it with one of its own);
  - `pairing`: the `HostID` in its pairing file against this computer's pair record: `this-computer`, `other-computer` or `missing`.
  - `remotePairing` (iOS 17.4 and later): its `PairingFile_RemoteRP.plist` against the remote pairing this computer saved, checked with the device (pair-verify): `accepted`, `rejected`, `other-computer` or `missing`; `not-needed` below iOS 17.4.
- **`repairSideStore({ udid, accountId, teamId?, channel?, bundleId, customize?, reinstall, profile, pairing })`** runs the fixes in one run. `bundleId` is the actual final bundle ID found on the device, including a customized one, and `customize` is the identity recorded in Signet's marker/record. With `reinstall`, the SideStore install's steps (pipeline `repairSideStore`) keep those identity choices and the exact final `bundleId` being repaired, even if the rest of the record is incomplete—so the repaired app replaces the same installation and keeps its data; they bring a certificate, a profile and the pairing file. Otherwise, a new profile (`profiles-0`, as Refresh does) and/or this computer's pairing file (`pairing`), replacing what's there.

### Place pairing file

Opens the device and the account, finds the pairing apps on the device (SideStore, LiveContainer, StikDebug, StikStore, Playport), asks which ones should get this computer's pairing file, and writes it in the format each app reads. Sideloaded copies count only when one of the account's teams signed them. With `keep-existing`, files that are already there are left alone.

## The run in the log

Every run also writes its story to the log, under `installer.run` with the flow's id: started, each step done (with what it did) or failed with its code, automatic retries, the questions it waited on, and how it ended. Progress ticks are left out. **Show logs** in the recovery box opens Logs on exactly that run.

## Step details

Each step tells the UI what it did, with `context.detail(detail)` (a `step-detail` event). The UI shows it under the step once the step is done:

| Step | Detail |
|---|---|
| `device` | the model, the iOS version, and the connection (USB or Wi-Fi) |
| `resolve-N` | the release version and channel |
| `download-N` | the size, and whether it came from the download cache |
| `inspect-N` | the app's name, version and number of extensions |
| `sign-in` | the saved session reused, renewed with the saved password, or signed in with a typed password |
| `team` | the team, and whether it is free |
| `register-device` | registered now, or already registered |
| `certificate` | reused, created, or replaced after a revoke |
| `app-ids` | how many are created and reused, and how many are left this week |
| `free-apps-N` | the free apps on the device and the limit, and the app removed to make room |
| `provision-N` | the number of profiles |
| `sign-N` | the number of bundles signed, and whether the IPA was compressed (over Wi-Fi) |
| `install-N` | uploading, then installing |
| `save-N` | where the signed IPA was saved |

While they run, steps also report how far they are (`step-progress` with a detail):

| Step | Progress detail |
|---|---|
| `download-N` | `received`, `total` and `elapsedMs` |
| `provision-N` | `phase: "provisioning"`, the `task` (`team`, `app-ids`, `app-group`, `profiles`), its requests `done` of `total`, and `elapsedMs`; reported after each request to Apple. App ID creation and any Increased Memory Limit capability writes both count under `app-ids` |
| `install-N`, uploading | `phase: "uploading"`, its own `percent`, `received` (bytes sent), `total` and `elapsedMs` |
| `install-N`, installing | `phase: "installing"`, installd's own `percent` and `status` (`VerifyingApplication`, `InstallingApplication`…) and `elapsedMs` |

The UI turns them into a bar with the bytes, the speed and the time left, the provisioning task with its count ("Getting profiles · 2 of 5"), or iOS's percent and phase.

**USB or Wi-Fi.** A device on both is used over USB (usbmuxd lists it twice; the cable is several times faster). Over Wi-Fi the signed IPA is written compressed (`wifiCompressionLevel`, deflate 6), usually less than half the bytes to send; over USB it stays stored (uncompressed), which is quicker to write.
| `pairing` / `place` | the apps that got the pairing file |
| `certificate-sharing-N` | whether the certificate was shared |

## Free-app limit

A free team can have 3 apps on one device, and iOS counts expired ones too. Before installing, Signet works out which installed apps hold a slot:

- it reads the provisioning profiles on the device;
- a profile is a free one when it belongs to the account's free team, or when it lives at most a week (free profiles last 7 days, paid ones a year);
- the apps those profiles name are looked up on the device; only installed apps count;
- the app being reinstalled or upgraded does not count, because it keeps its own slot.

When there is no room, Signet asks which app to remove, then uninstalls it and removes its profiles (and its extensions' profiles). If iOS still refuses the install for the free-app limit, Signet offers the apps named in the refusal and tries once more. The limit is `freeAppLimit` in `packages/installer/src/domain/config.ts`.

## Prompts

A flow pauses on a prompt until it gets an answer. The UI answers by `kind`:

| Kind | Asked when | Answer |
|---|---|---|
| `apple.password` | The saved session expired and no password is stored | The password |
| `apple.two_factor_method` | Apple offers several ways to get a code | A method |
| `apple.two_factor_code` | Apple asks for a second factor (asked again after a wrong code) | The code |
| `apple.choose_team` | Several teams, none requested or remembered | A team ID |
| `apple.revoke_certificate` | The team has no room for another certificate | A serial number |
| `device.choose_app_to_remove` | Installing would go over the free-app limit | A bundle ID |
| `installer.share_certificate` | An imported IPA contains SideStore | Yes or no |
| `device.choose_pairing_apps` | Placing the pairing file | Bundle IDs |

Declining a prompt ends the run with `installer.prompt_cancelled`.

## Failures and recovery

`engine.classify(error)` turns any failure into an `ErrorCode` and a list of recovery actions, such as `switch-account`, `revoke-certificate`, `enable-developer-mode`, `unlock-device`, `choose-app-to-remove`, `change-anisette-server` or `retry`. The catalogue is data (`packages/installer/src/diagnostics/catalogue.ts`), built from [the failure catalogue](design/failure-catalogue.md), and covers every code. Errors from outside Signet still get a code (`internal.unexpected`). When Apple bans the account's profiles on a device (`device.profile_banned`), the account is marked as banned there and the only recovery offered is another Apple ID.

**Another team.** When the failure belongs to the team in use—its agreement is not accepted or it has reached Apple's device limit—the recovery offers **Choose a team**. The picker lists the Apple ID's teams, disables the team the failed run used where that is known, and the chosen team starts the run again and is remembered for the account after it succeeds.

**Another IPA.** When an app's own download, inspection or signing step fails because the IPA cannot be used, the recovery offers **Choose an .ipa…**. The host file dialog opens for one file; only that numbered app's source changes to the picked file, while its replacement target, custom identity, save choice and refresh kind stay with the app. Its old version label is dropped until the replacement is inspected. The action is hidden for SideStore and when the failed step cannot be tied back to one app.

**Importing an IPA.** When Signet cannot get the IPA it needs itself — the release or its checksum is unavailable, a kept copy is missing, or the file it got is the wrong app or version — the recovery offers **Import an .ipa…**. It uses the same replacement mechanism, but the exact version the refresh/update or already-approved install must remain is written into the replacement source, so inspection refuses another version again instead of silently changing the installed app. A failure while an installed source is resolved before the run starts carries its app position (`sourceIndex`), so even a run without a failed numbered step can be tied back to the right app. It is likewise hidden for SideStore and when no app can be identified.

**Editing the app list.** When duplicate final bundle identities make a Preload run impossible, the recovery offers **Edit the app list**. Pressing it dismisses the ended run and returns to the queued apps, keeping every row available to change or remove; App IDs and certificates the failed run already registered are reused by the next run.

**Updating Signet.** When a failure can mean this copy is too old—for example Apple no longer accepts an App ID name Signet writes, or a catalog source has changed—the recovery offers **Update Signet**. Pressing it explicitly asks the host updater to check again through the same update channel used on launch. The check is started only from a settled state (idle, failed, or a manual-download note), never while another check, download or installation is already running; when an update exists, the ordinary update screen or manual-download dialog takes over.

**Missing device support.** When the install cannot reach usbmuxd or Apple Mobile Device Service, the recovery explains the missing system support. On Windows it also links directly to Apple Devices in the Microsoft Store with **Open** and **Copy**; the Store link is hidden on macOS and Linux, where it cannot apply. **Done, try again** resumes the run once the service is installed or restarted.

**No App IDs left, but Apple's count was negative.** Apple sometimes reports a negative number of App IDs left. Signet counts that as none (the quota is `isUnreliable`), and `apple.app_id_quota` says `unreliable: true`. Its recovery then offers **Try anyway** first: the run starts again with `tryAnyway`, and both checks (the run's budget and the provisioning) let the App IDs through to Apple, which creates them or refuses with the real limit.

A failed or cancelled run returns a checkpoint. Passing it back as `resume` skips the finished steps. The device and the Apple session are opened again as needed.

## Watching devices

`engine.watchDevices(listener, { signal })` streams connected devices from usbmuxd's `Listen` instead of polling. It reads the list once, then sends each attach and detach with the list after it. One usbmuxd connection serves every listener, and a late listener gets the current list at once. If the connection drops (the usbmuxd service restarted, the computer slept), it reconnects with backoff (1 s doubling to 30 s) and sends one full list after reconnecting. Only when usbmuxd refuses `Listen` outright does it fall back to reading the list every 30 s. It stops when the last listener unsubscribes or its signal aborts. The timings are `deviceReconnectBaseMs`, `deviceReconnectMaxMs` and `devicePollIntervalMs` in `packages/installer/src/domain/config.ts`.

## For contributors

`install-probe` runs the real flows against a real iPhone and Apple account. Sign in first with `apple-probe signin`, and pair the device with `device-probe pair`.

```bash
pnpm --filter @signet/desktop install-probe plan <file.ipa|sidestore>   # READ-ONLY preview
pnpm --filter @signet/desktop install-probe sidestore --yes            # --livecontainer, --channel stable|nightly
pnpm --filter @signet/desktop install-probe ipa <file.ipa…> --yes
pnpm --filter @signet/desktop install-probe pairing --yes              # --keep-existing
```

- `plan` writes nothing to Apple or the device. It prints the IPA inspection, whether the device can run the app (`InstallPlan.compatibility`: the code and data the install would stop with, reported without failing the plan), the version already on the device (`installedVersion`, when it is there), the new identity, the App ID budget against what is needed, the free-app slots and the certificate status.
- The other commands refuse to run without `--yes`. Every command takes `--account <id>` and `--udid <udid>`; `plan`, `sidestore` and `ipa` also take `--team <id>`.
- Prompts are answered in the terminal; an empty answer declines. On failure the probe prints the `classify()` result.
- It shares `apple-probe`'s saved data under `~/.signet/dev`. Each team's certificate and key are kept in the encrypted store, IPAs in `downloads/` and signed IPAs in `scratch/` until they are installed.

## See Also

- [Code Signing](signing.md)
- [Device](device.md)
- [Apple Account](apple-account.md)
