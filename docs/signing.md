[← Architecture](architecture.md) · [Back to README](../README.md) · [Device →](device.md)

# Code Signing

An iPhone only runs code that carries a valid signature from a certificate Apple trusts, tied to a provisioning profile that lists the device. `@signet/signer` re-signs apps with **your** free development certificate. It is pure TypeScript and runs in Node and Electron. The byte-level reference is `docs/design/signer-spec.md`.

## How it works

```
 .ipa ──read (streamed, zip-slip safe)──▶ app tree
        └─ reconcile for sideloading: new bundle IDs, Info.plist keys, per-bundle profile + entitlements
        └─ additions: extra files and Info.plist keys from the caller (sealed like everything else)
        └─ sign bottom-up, for each nested framework / plug-in / loose dylib, then the app:
              embedded.mobileprovision → _CodeSignature/CodeResources (seal every file)
              → per Mach-O slice: patch LC_CODE_SIGNATURE + __LINKEDIT (codesign_allocate rules)
                → CodeDirectory (SHA-256, or SHA-1 + SHA-256 below iOS 11; 4 KB or 16 KB pages)
                → requirements + entitlements (XML + DER) → CMS (Apple cdhash attributes, WWDR chain)
                → SuperBlob; fat binaries reassembled
 app tree ──write (streamed, modes + symlinks kept)──▶ signed .ipa
```

Large archive members are not all held in memory: ordinary resources over 256 KiB stay archive-backed and
stream into the signed IPA, while large Mach-O executables are materialized one at a time because signing must
rewrite them.
On the desktop, signed executables over 256 KiB move into the private scratch store until the output archive
consumes them; their resource hashes stay cached so outer bundles can still be sealed. That uses extra scratch
I/O for medium-sized executables, but keeps bundles with many small cores from accumulating hundreds of
megabytes in memory. Universal-binary slices are signed directly into their final positions rather than copied
again during reassembly, but a very large executable still needs its input and output images at once, so it
remains the memory ceiling rather than the IPA's total uncompressed size.

## Using it

### Before any Apple call

`inspectIpa` reads the archive without changing it and fails early, before any App ID is spent:

- `signer.invalid_bundle` when there is no usable main app;
- `signer.encrypted_binary` when any Mach-O in the app is FairPlay-encrypted;
- `signer.extension_prefix` when an extension or watch app ID is not under the app's ID.

An Xcode-style export archive is accepted when it contains exactly one `.ipa`; dSYMs, build results and other export artifacts are ignored. An archive with no candidate, several candidates or nested wrapping is refused.

It also records what the app needs from a device: its effective minimum OS (`MinimumOSVersion`, or the main executable's iOS deployment target when that target is higher or the plist key is absent), its device families (`UIDeviceFamily`: 1 for iPhone and iPod touch, 2 for iPad, 3 for Apple TV, 7 for Apple Vision Pro; iPhone only when the key is absent, as on Apple's side) and the architectures of the main executable's slices (`arm64`, `arm64e`, `armv7`, …). Targets in nested extensions and frameworks are not folded in because they can belong to optional or conditionally loaded features; using their maximum would reject devices that can still run the main app. `checkCompatibility(inspection, device)` compares them with the target device and returns the first problem, or nothing; `assertCompatible` throws it:

| Check | Fails with | `data` |
|---|---|---|
| The device's OS is at least the effective minimum (dotted, numeric: `9.3.5` < `10.0` < `26.1`). An iPhone or iPad app on a Vision Pro is compared with the iOS release visionOS runs it as (visionOS 1 as iOS 17, 2 as 18, from 26 the same number) | `signer.unsupported_ios` | `minimumOSVersion`, `iosVersion` |
| The device runs one of the app's families: an iPhone or iPod touch needs family 1; an iPad takes 1 or 2, since it runs iPhone apps in compatibility mode; an Apple TV (`AppleTV`) only 3; a Vision Pro (`RealityDevice`) 1, 2 or 7. Other device classes are not checked | `signer.unsupported_device` | `deviceFamilies`, `deviceClass` |
| The main executable has an `arm64` or `arm64e` slice. Devices that run current iOS are 64-bit only, so a 32-bit-only (`armv7`) or simulator (`x86_64`) build fails. An executable that cannot be read is left to signing | `signer.no_arm64_build` | `architectures`, `supported` |

`planSideloadIdentity` turns the inspection into the identities to register for a team.

```ts
import {
  checkCompatibility,
  inspectIpa,
  planSideloadIdentity
} from '@signet/signer'

const inspection = await inspectIpa(source, { signal })
// inspection.app: { path, identifier, name, version?, minimumOSVersion?, deviceFamilies, architectures }
// inspection.nested: every .appex (PlugIns/, Extensions/, Watch/*.app/PlugIns/) and watch app
// inspection.appGroups / keychainAccessGroups: from the main executable's entitlements
// inspection.altAppGroups: from the main app's Info.plist

checkCompatibility(inspection, { iosVersion: '18.0', deviceClass: 'iPhone' })
// undefined, or e.g. { code: "signer.unsupported_ios", data: { minimumOSVersion: "26.0", iosVersion: "18.0" } }

const plan = planSideloadIdentity(inspection, 'ABCDE12345')
// plan.newMainBundleId: "<original ID>.ABCDE12345"
// plan.bundles: [{ identifier, name, increasedMemoryLimit? }, …], main app first (the shape the developer services API provisions)
// plan.appGroup: "group.<newMainBundleId>" when the app declares any app group
// plan.appGroups: every declared group → plan.appGroup (pass as `sideload.appGroups`)
```

### Signing

```ts
import { bytesFileSource } from '@signet/kernel'
import { resolveChain, signIpa } from '@signet/signer'

// Bundled Apple intermediates first; unknown ones are downloaded from the certificate's issuer
// link and accepted only if they verifiably chain to a pinned Apple root.
const { chain } = await resolveChain(certificate, {
  fetchIssuer: (url) => http.getBytes(url)
})

const { ipa, summary } = await signIpa(
  bytesFileSource('SideStore.ipa', ipaBytes),
  {
    signing: {
      kind: 'identity',
      identity: { certificate, chain, privateKey }, // privateKey: CryptoKey
      teamId: 'ABCDE12345'
    },
    sideload: {
      teamId: 'ABCDE12345',
      newMainBundleId: 'com.SideStore.SideStore.ABCDE12345',
      certificate,
      profiles, // Map<new bundle ID, raw provisioning profile>
      deviceUdid,
      stripExtensions: true // optional: remove optional .appex plug-ins first
    },
    onProgress: (event) => console.log(event.stage),
    signal // AbortSignal
  }
)
// `ipa` is a ReadableStream<Uint8Array>; `summary.bundles` lists every signed bundle and its cdhash.
```

### Adding content before signing

`additions` puts files and Info.plist keys into bundles after reconciliation and before signing, so the
signature seals them. The callback receives the discovered bundles with their **original** bundle IDs (before
any sideload rewrite), so it can recognise an app by the ID it ships with:

```ts
await signIpa(source, {
  signing,
  sideload,
  additions: (bundles) => [
    {
      bundlePath: '', // CodeBundle.path; "" is the main app
      files: new Map([['Config.bin', bytes]]), // paths relative to that bundle
      infoPlist: createDict([['SomeKey', 'value']]) // keys to set
    }
  ]
})
```

A file path that would leave its bundle (`..`, absolute, backslashes, empty segments), or a `bundlePath` that is
not a code bundle, fails with `signer.invalid_bundle`. The installer uses this hook to give SideStore its
certificate (`sideStoreCertificateAdditions`, see below).

### Exporting a certificate as PKCS#12

`exportPkcs12({ certificate, privateKey, password, friendlyName? })` turns a DER certificate and its PKCS#8 DER
private key into a `.p12` that iOS can import. iOS only accepts the **legacy** profile, so both the key bag and the
certificate bag use `pbeWithSHAAnd3-KeyTripleDES-CBC`, the MAC is HMAC-SHA1, and the iteration count is 2048
(`infrastructure/pkcs12/constants.ts`). WebCrypto has no DES, so this one module uses node-forge; nothing else in
the signer does. Bad input fails with `signer.invalid_certificate`. The output is checked with `openssl pkcs12
-info -legacy`.

### Importing a PKCS#12

`importPkcs12(bytes, password)` reads a `.p12` from another computer, Keychain Access or SideStore: the legacy
encryptions (3DES, RC2), PBES2 with AES and PBKDF2 as OpenSSL 3 writes them, and a SHA-1 or SHA-2 MAC, all through
node-forge. It returns the private key (PKCS#8 DER) and the serial number of the certificate whose public key is the
key's, not the certificate itself: node-forge re-encodes a certificate it reads, so the exact DER is taken from
Apple, which lists it for the team, and `keyMatchesCertificate(privateKey, certificate)` checks the pair. A password
that doesn't open it fails with `signer.pkcs12_password`; a file that isn't a `.p12`, holds no key with its
certificate, or is over 256 KB fails with `signer.invalid_certificate`.

SideStore and AltStore Classic hold the certificate this way for their on-device signing and refresh flows. The
installer's `sideStoreCertificateAdditions({ certificate, privateKey, serialNumber, machineId })` returns an
`additions` callback that writes `ALTCertificate.p12` (password = the certificate's `machineId`) and sets
Info.plist `ALTCertificateID` = serial number in SideStore/AltStore's bundle, or in the SideStore framework
inside LiveContainer. Any other app gets nothing. Without a `machineId` it fails with
`installer.certificate_machine_id_missing`. Holding the certificate does not make AltStore Classic independent of
AltServer: upstream still uses AltServer for anisette data and provisioning-profile installation.

### Tuning

Nothing in the engine is hard-coded beyond what the file formats themselves fix. Every tunable has a
default that matches Apple `codesign` and can be overridden per call:

```ts
await signIpa(source, {
  signing,
  // Page size, hash algorithms and CMS reservation. "codesign" follows Apple's own choice.
  policy: {
    pageSize: 'codesign',
    hashAlgorithms: 'codesign',
    cmsReservation: 18_000
  },
  // Hostile-input limits; override any subset.
  limits: {
    plist: {
      maxDepth: 64,
      maxExpandedNodes: 1_000_000,
      maxExpandedBytes: 64 * 1024 * 1024
    },
    machO: { maxFatArches: 16 },
    ipa: { maxEntries: 200_000, maxUncompressedBytes: 4 * 1024 ** 3 }
  },
  // Output archive: compression level 0–9 (0 = store), plus the stored-extension pattern,
  // the members dropped on read and the entry timestamp.
  archive: { compressionLevel: 0 }
})
```

The defaults are exported as `DEFAULT_SIGNING_POLICY`, `DEFAULT_SIGNER_LIMITS`, `DEFAULT_DROPPED_MEMBERS`,
`DEFAULT_STORED_EXTENSIONS` and `DEFAULT_ENTRY_DATE`. `signBundle` and `signBinary` take the same `policy`
and `limits`. `createHasher({ batchSize })` controls how many pages WebCrypto hashes concurrently.

Format constants are not options: blob magics, slot numbers and flags are in `domain/blobs/constants.ts`,
OIDs are in `infrastructure/cms/oids.ts` and `infrastructure/pkcs12/constants.ts`, and bundle paths and file modes are in `domain/bundle/layout.ts`.

Lower-level building blocks are also exported: `signBundle`, `signBinary`, `reconcileForSideload`, `readIpa`/`writeIpa`, `parseProvisioningProfile`, and the plist API (`parsePlist`, `serializeXmlPlist`). `inspectIpa` takes the same `limits`.

## How we know it's right

| Evidence | Where |
|---|---|
| Every signature blob (CodeDirectory incl. SHA-1 dual and 16 KB pages, requirements, entitlements, wrapper) of 10 signed executables is **byte-identical to Apple `codesign`** | `domain/blobs/blobs.test.ts` |
| Mach-O allocation (`LC_CODE_SIGNATURE`, `__LINKEDIT`, reservation size) identical to `codesign_allocate`, including re-signing and fat binaries | `domain/macho/allocate.test.ts` |
| `CodeResources` identical for the app, framework and plug-in | `domain/code-resources/code-resources.test.ts` |
| A whole `.app` signed ad-hoc is **file-for-file identical** to Apple's | `application/sign-bundle.test.ts` |
| Certificate-signed binaries, bundles, sideload-reconciled apps and written IPAs pass `codesign --verify --deep --strict` | macOS tests |
| CMS verifies with pkijs and `openssl cms` | `infrastructure/cms/cms.test.ts` |
| PKCS#12 export round-trips (key matches certificate, wrong password fails) and uses 3DES bags + HMAC-SHA1 at 2048 iterations | `infrastructure/pkcs12/pkcs12.test.ts` |
| Added files are sealed in their bundle's and their parent's `CodeResources` | `application/bundle-additions.test.ts` |
| Plist writer matches `plutil` byte for byte (including `%.17g` reals) | `domain/plist.test.ts` |
| Real SideStore 0.7.0-alpha is sideload-signed in ~0.5 s and verifies | `application/sign-ipa.test.ts` (`SIGNET_E2E=1`) |

The golden inputs and Apple outputs live in `fixtures/signer/` ([README](../fixtures/signer/README.md)). Regenerate them on macOS with `fixtures/signer/generate.sh`; `--check` fails when an Xcode update changes Apple's behaviour. Checking the CMS against a **real** Apple Development certificate is a one-command maintainer step: [`fixtures/signer/REAL-CERT.md`](../fixtures/signer/REAL-CERT.md).

## Rules worth knowing

| Rule | Why |
|---|---|
| Sign innermost bundles first, and write profiles before sealing | A parent's `CodeResources` hashes its children's *final* bytes |
| Each extension gets its own profile and entitlements | Otherwise installd reports "invalid entitlements" or "no valid provisioning profile" |
| Extension IDs must start with the app's ID | installd rejects them otherwise (`signer.extension_prefix`) |
| The app's `ALTAppGroups` is written into every extension and watch app | Extensions look up the shared app group at runtime |
| An existing `ALTDeviceID` becomes the target device's UDID | AltKit apps use it for refresh/install/JIT operations; apps without the key do not gain it |
| A missing `ALTServerID` becomes an empty no-preference marker | It lets AltKit consumers such as UTM use their AltServer integration without inventing or preferring a server identity; an existing value is preserved, and no marker is added when there is no target device |
| Concrete keychain groups are kept under the new team | When a profile grants `<TEAMID>.*`, the executable's own `keychain-access-groups` are re-prefixed with the team and signed if the profile allows them; anything dropped is logged. The old team comes from the executable's team identifier or application-identifier, else from its groups' own prefix: an extension may declare its app's groups without naming a team (LiveContainer's LiveProcess does), and they move with the app's |
| Team ID is written into every binary | Mixed or missing team IDs crash the app at launch |
| Encrypted (App Store) binaries are refused | FairPlay-encrypted apps cannot be re-signed; you need a decrypted IPA |
| 16 KB code pages for iOS 16+, SHA-1 + SHA-256 below iOS 11 | Matches Apple `codesign` 26 |

The empty `ALTServerID` is deliberately not a UUID and does not identify Signet as an AltServer. It is written only together with a real target-device `ALTDeviceID`, and existing server values are left alone. AltKit therefore does not prefer a real server, so an app can fall back to any AltServer it discovers; UTM uses mere key presence to enable that upstream path and may then send the device UDID/process ID required by an AltJIT request to the discovered local server. Bonjour server IDs are public hints rather than authentication. iOS still mediates local-network access, and Signet neither runs nor impersonates that server.

## Error codes

| Code | Meaning |
|---|---|
| `signer.invalid_macho` / `signer.unsupported_arch` | Not a usable Mach-O binary |
| `signer.unsupported_ios` / `signer.unsupported_device` / `signer.no_arm64_build` | The target device cannot run the app: iOS too old, wrong device family, or no 64-bit slice |
| `signer.encrypted_binary` | App Store build; needs a decrypted IPA |
| `signer.no_header_space` | Binary has no room for a signature load command |
| `signer.zip_slip` / `signer.invalid_bundle` | Unsafe or malformed archive, missing `Payload/*.app`, size limits |
| `plist.invalid` / `signer.invalid_certificate` / `signer.invalid_profile` | Malformed inputs |
| `signer.unknown_issuer` | The certificate's issuer is neither bundled nor downloadable and verifiable to an Apple root |
| `signer.extension_prefix` | Extension ID not under the app's ID |
| `signer.profile_mismatch` / `signer.profile_expired` / `signer.cert_not_in_profile` / `signer.device_not_provisioned` | Profile doesn't fit this app, certificate or device |

## See Also

- [Architecture](architecture.md): where the signer sits
- [Contributing](contributing.md): fixtures, tests and conventions
