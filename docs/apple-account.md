[← Device](device.md) · [Back to README](../README.md) · [Install Flows →](install-flows.md)

# Apple Account

`@signet/apple` signs in to an Apple ID the way Apple's own apps do, so Signet can get a free development certificate and provisioning profiles. Your password is only ever sent to Apple. It never leaves the computer in readable form: the sign-in uses SRP, so Apple receives a proof that you know the password, not the password itself.

## How sign-in works

1. **Machine identity (anisette).** Apple only accepts sign-ins from machines it recognises. A public anisette server helps this computer register once with Apple and then produces the one-time headers each request needs.
   - The server never sees your Apple ID or password.
   - Signet keeps one identity per server and reuses it. Apple distrusts a new machine on every attempt.
   - If a server is down, the next one is used automatically.
   - **Automatic** (the default) tries the servers you added (newest first), then the one that worked last, then SideStore's list (`servers.sidestore.io/servers.json`, safe public HTTPS base addresses only, in its order), then Signet's built-in servers that list lacks, as a backup.
   - **Settings → Anisette servers** shows them in that order with where each comes from, and lets you test one or all (how fast each answers), update SideStore's list now, and add, edit or remove your own (name and address; plain `http://` is allowed only for a server you add, such as one on your own computer). **Choose a server** uses only the one you pick; a server you add while choosing is the one picked. Until you pick one, Signet still chooses by itself. The settings are kept in `anisette/settings`, next to the machine identity. Switching servers gives Apple a new machine identity, so the next sign-in may ask for a code.
   - A public-looking server name is never allowed to resolve to a private or local address (a DNS-rebinding guard). For a server on your own network whose public-looking name resolves locally, use its LAN IP address or a local/intranet name instead.
   - The community list is fetched when anisette is first needed and again once it is an hour old (on the next request, never polled); after a failed fetch it is tried again a minute later. The last list fetched is kept in the secret store, so an offline start or a failed fetch still uses it (`anisetteServerListMaxAgeMs`, `anisetteServerListRetryMs` in the config).
2. **Password check (SRP).** Apple checks a proof of your password and returns encrypted session data.
3. **Second factor.** If your account has trusted devices, Signet asks Apple to show a code on them straight away and opens the code step; you tap **Allow** on the device and type the code. **Didn't get a code?** offers **Send a new code** and, when the account has phone numbers, **Text** a number instead. When Apple refuses to send another (too many in a row), the step says so and stays open.
4. **Developer token.** Signet requests the token Xcode uses for developer services. It is valid for about a year.

Apple adds steps from time to time. Signet handles the ones known today:
- an anisette **resync** request (`hsc 434`);
- **"code already sent"** (`hsc 409` on its own); with `au = trustedDeviceSecondaryAuth` the same 409 does not mean a code went out: Apple sends nothing until asked, so Signet asks (seen October 2026; isideload does the same);
- session data without a plist wrapper.

## Self-hosted anisette servers

**Settings → Anisette servers → Add server** accepts a server you operate, but self-hosting is an expert option rather than the recommended setup today. In December 2026, Apple rejected fresh machine provisioning from the Android-compatibility ADI libraries used by the current Linux/Docker anisette images Signet validated (`ec -29003`, "possible environment mismatch"; one image reached `finishMachineProvisioning` before Apple returned HTTP 401). Such a server can answer `/v3/client_info` and look healthy while still being unable to provision a new machine. The tested server also rejected provisioning state produced by another server as not provisioned, so copying state is not a dependable workaround.

Signet therefore cannot offer a trustworthy one-command self-hosting recipe today, and it does not bundle Apple's proprietary platform components or recommend extracting them onto another operating system. If you already operate a server that works with current Apple services, add it in Settings; custom servers are tried before SideStore's list even in **Automatic**. Plain `http://` is appropriate only when the server is on this computer or another trusted local host. Do not expose an unauthenticated server to the LAN or internet: anyone who can reach it can use its Apple machine identity. An anisette server does not receive your Apple ID, password or two-factor code, but its operator can see provisioning/client metadata.

## Two-factor authentication

| Your account verifies with | Status |
|---|---|
| A code on a trusted iPhone, iPad or Mac | Works |
| SMS only | **Refused by Apple** (HTTP 403) for third-party clients since October 2026 (`apple.sms_unavailable`). Sign the Apple ID in on any Apple device once, so it can use device codes, or use another Apple ID. |
| Security keys only | Not supported (`apple.two_factor_unsupported`) |
| No 2FA | Works |

## Saved accounts

Several Apple IDs can be saved and switched with one click. This is also the fix when Apple blocks one ID's team for sideloading on a device (`device.profile_banned`): Signet marks that account and suggests another.
- Sessions are reused while Apple accepts them.
- Passwords are kept unless you choose otherwise ("Save my password in the system keychain" when signing in, ticked by default; `signIn({ appleId, rememberPassword: true })`), and only in the encrypted secret store whose key the OS keychain protects. With a saved password, an expired session is renewed without asking.
- Requests made with a session (app tokens, developer services) ask the anisette server the session was created with first, since Apple ties the session to that machine identity.
- **Signing out** (`engine.signOut(accountId)`, from Manage → Accounts) forgets the Apple ID, its session and its saved password. Its signing certificates stay in the secret store, so signing in again reuses them instead of using up the team's certificate slots.

## Why an Apple ID needs signing in again

When a saved session is not accepted, the main process logs why at info level under `desktop.apple` (run with `LOG_LEVEL=debug` to see the debug lines too). No token, key or password is ever logged.

| Line | Meaning |
|---|---|
| `GSA complete status` with `ec`, `hsc`, `au` | How Apple finished the sign-in (`au` is a second-factor or `repair` step) |
| `app token request refused` with `gsaCode`, `hsc`, `anisetteServer`, `sessionAnisetteServer` | Apple refused the app token for the saved session; `hsc: 401` is reported as `apple.session_expired` |
| `app token request failed` with `code` | The app token request failed for another reason (network, anisette) |
| `developer services refused the app token` with `action`, `httpStatus: 401` | The token was issued but developer services refused it; reported as `apple.session_expired` |
| `developer request failed` with `action`, `resultCode` | Developer services answered with an error (`1100` is reported as `apple.session_expired`) |
| `no saved session` / `saved session not accepted` with `code`, `request`, `gsaCode`, `hsc` | What `resume` found |
| `signing in again with the saved password` / `no saved password; the password is needed` (debug) | What `resume` does next |

## Developer services

Cancellation is scoped to the sign-in, install, refresh or Developer Portal query that started the work. Sign-in, two-factor, token, anisette and developer-service reads stop in flight and are reported as cancellation, not as the network being offline. A developer-service write that has not started yet is not started after cancellation; one already in flight is allowed to finish within its ordinary timeout because closing the socket cannot undo a write Apple may already have applied. Certificate creation finishes its short follow-up read for the same reason, so Apple's certificate is not stranded without the private key Signet just generated.

After sign-in, Signet uses the same developer API Xcode uses, through `apple.developer(session)`:

| Task | What Signet does |
|---|---|
| **Team** | Lists your teams, marked free or paid. Your choice is remembered per Apple ID. |
| **Device** | Registers your iPhone, iPad, Apple TV or Vision Pro on the team if it isn't registered yet. |
| **Certificate** | Reuses the certificate Signet saved earlier while Apple still lists it, and creates one (RSA-2048) only when needed. At Apple's limit you get a picker that shows **which tool made each certificate** and when it expires. Revoking one stops every app signed with it, on every device. |
| **App IDs** | Free accounts get 10 every 7 days. Signet **budgets before creating anything**: it reuses existing App IDs, counts only new ones, and tells you when the next slot frees up. (LiveContainer + SideStore needs 5.) Names are cleaned to ASCII letters and digits. |
| **App groups, capabilities, profiles** | Registers and assigns the app group, then downloads one profile per app and extension. Before that, Signet asks Apple for capabilities the original executable validly declares. For every team this covers Apple's free-team-compatible HealthKit (including its access/background-delivery forms), HomeKit, Inter-App Audio, Wireless Accessory Configuration, and Data Protection at the declared protection level; paid teams also get evidence-backed developer-services v1 capability requests for push notifications, associated domains, Siri, multipath networking, NFC tag reading, hotspot configuration, Access WiFi Information, AutoFill Credential Provider, Game Center, Group Activities, Network Extensions, Personal VPN, ClassKit, Sign in with Apple, WiFi Aware, Low Latency HLS, Extended Virtual Addressing and user fonts. When an executable exactly boolean-declares Increased Memory Limit, Signet asks for that capability on that executable's own App ID through the developer-services v1 relationship PATCH (the legacy XML API cannot enable it); on paid teams exact boolean Increased Debugging Memory Limit and Sustained Execution declarations are included in the same relationship write rather than sent as ordinary capability creates. The debugging-memory catalog identifier follows fastlane, Sustained Execution follows AirBuild/apple-utils evidence, and both still require real-account validation. On reused App IDs Signet reads existing v1 capabilities first, skips matching ones, updates wrong settings, echoes them into the relationship write so they are not replaced, skips that relationship write if the state cannot be read, and never deletes unrelated capabilities. Free-team-compatible legacy fields and each paid-team v1 capability are separate writes, and if Apple refuses any capability—including WiFi Aware when Apple has not approved that managed capability for the team—the install continues: the downloaded profile—not the original IPA—decides what is actually signed, so the app runs with the reduced capability set it would otherwise receive. HealthKit background delivery has no separate portal capability: exactly boolean true is preserved only when the downloaded profile grants HealthKit itself. iCloud/Apple Pay and other configured or arbitrary private entitlement keys are not requested or preserved. |

`provisionApp` does all of this in one call and returns the profiles the signer needs. Memory and other capability writes are counted with the App ID requests in progress reporting.

**Apple TV** is registered, listed and put in profiles under the API's `tvos/` resources (`ProvisionRequest.device.platform: 'tvos'`); everything else goes to `ios/`. Apple lists an Apple TV only there, so a profile asked for under `ios/` would have no device in it (resultCode 8220). App IDs and app groups are the team's for every platform, so they stay under `ios/`, and one App ID serves both. A **Vision Pro** goes under `ios/`. Neither has been tried with a real device yet.

The **Developer Portal** page shows what the team holds: its certificates (who made each, which apps on your device each signs, and **Revoke**), its App IDs (which app uses each, **Delete** for unused ones, and the weekly limit on a free team), the provisioning profiles on your device (**Remove** for expired or unused ones), its app groups and its registered devices. Registered devices include the team's Apple TVs, from `tvos/`. On a free team, deleting an App ID doesn't give its slot back before it expires. **Export .p12** saves the certificate this computer signs with, and its private key, under a password, for SideStore or another computer; anyone with the file and the password can sign as your team. **Import .p12…** does the reverse: Signet checks that Apple still lists the certificate for the team, then signs with it here, with no new certificate and no slot used. A certificate Apple no longer lists (`apple.certificate_not_on_team`) or a wrong password (`signer.pkcs12_password`) is refused. Removing a registered device is done on Apple's developer site, once a year, for paid teams only.

## Errors you may see

| Code | Meaning | What to do |
|---|---|---|
| `apple.anisette_unavailable` | No anisette server answered (with a chosen server, `chosen` names it) | Check the connection; **Choose another anisette server** opens Settings at the servers |
| `apple.anisette_server_invalid` | A server you added has no name, an address that isn't `http(s)://`, or a placeholder address | Correct the name or address |
| `apple.anisette_server_exists` | A server you added is in the list already | Choose it from the list instead |
| `apple.client_rejected` (`-80045`, `-90010`) | Apple is rejecting this sign-in method right now | Update Signet; it usually needs a config update |
| `apple.invalid_credentials` (`-22406`, `-20970`) | Wrong Apple ID or password | Check them. Signet never retries a wrong password, so your account cannot be locked by repeated attempts |
| `apple.account_locked` | Apple locked the account | Unlock it at iforgot.apple.com |
| `apple.account_refused` (`-22411`, `-22421`) | Apple refused this account right now | Wait, sign in on an Apple device once, or use another Apple ID |
| `apple.two_factor_invalid_code` | Wrong verification code | Enter the code again |
| `apple.sms_unavailable` | Apple refused or could not send the SMS | Use a trusted device or another Apple ID |
| `apple.clock_skew` | The computer's clock is wrong | Turn on automatic date and time |
| `apple.rate_limited` / `apple.service_unavailable` | Apple is busy (429/503) | Signet retries automatically; try again later |
| `apple.not_eligible` (1102, HTTP 403) | This Apple ID cannot be used for development (age, region, terms) | Use another Apple ID |
| `apple.email_unverified` (2160) | The Apple ID's email is not verified | Verify it at account.apple.com |
| `apple.team_agreement` (4550) | The chosen team needs the latest agreement accepted | Pick your personal team, or accept it at developer.apple.com |
| `apple.certificate_limit` (7460) | Too many development certificates | Pick one to revoke in the list (it shows which tool made each) |
| `apple.certificate_not_revocable` (7252, 7475) | That certificate cannot be revoked here | Leave it; it does not count for Signet |
| `apple.app_id_quota` | Not enough free App IDs this week | Wait for the date shown, or remove optional extensions |
| `apple.app_id_unavailable` (9401) | Another team owns this bundle ID | Change the bundle ID |
| `apple.invalid_app_id_name` (35) | Apple rejected the App ID name | Signet normalises names; report it if you see this |

## For contributors

```bash
pnpm --filter @signet/desktop apple-probe preflight   # Apple reachable, clock, anisette health
pnpm --filter @signet/desktop apple-probe anisette    # which server works (header names only)
pnpm --filter @signet/desktop apple-config-probe      # fetch/verify the live signed client configuration
pnpm --filter @signet/desktop apple-probe signin      # sign in (2FA); the session is saved (macOS Keychain)
pnpm --filter @signet/desktop apple-probe developer   # READ-ONLY: teams, devices, certificates, App IDs + quota
pnpm --filter @signet/desktop apple-probe accounts    # check saved sessions
pnpm --filter @signet/desktop apple-probe forget      # delete saved accounts
```

- Everything Apple-facing is in `packages/apple/src/domain/config.ts` and a composition root can override it: endpoints, client identity, the URL-bag identity, the `cpd` header list, the Xcode version and the anisette server list. A strict subset (Apple endpoints, URL-bag/default client identity, Xcode identity and developer-service identity) can also be corrected without an app release through the signed `apple/config.json`; running copies re-check it hourly and apply a newer verified version without restarting, while anisette servers and their list are deliberately never remote-controlled there.
- `LOG_LEVEL=debug` logs the shape of every GrandSlam request and the status Apple returns, never secrets.
- What Apple requires today, and what changed and why, is recorded in `docs/design/failure-catalogue.md`.

## See Also

- [Install Flows](install-flows.md): how sign-in, team, certificate and App IDs are used to install
- [Device](device.md): installing what gets signed
- [Code Signing](signing.md)
