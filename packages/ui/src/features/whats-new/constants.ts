import { LINK_CLASSES } from '@ui/components/shell/constants.ts'
import type { NoteKind, ReleaseNotes } from '@ui/features/whats-new/types.ts'
import type { TranslationKey } from '@ui/i18n/setup/types.ts'

/** Signet's releases on GitHub, each version's under `tag/v<version>`. */
export const RELEASES_URL = 'https://github.com/praveetgupta/signet/releases'

/** The changelog page. */
export const WHATS_NEW_PATH = '/whats-new'

/** The last version whose What's new was shown (or skipped, on a first launch). */
export const WHATS_NEW_SEEN_KEY = 'whatsNew.seen'

/** Each kind's tag. */
export const noteKindKeys = {
  new: 'whatsNew.kind.new',
  changed: 'whatsNew.kind.changed',
  fixed: 'whatsNew.kind.fixed',
  removed: 'whatsNew.kind.removed'
} as const satisfies Record<NoteKind, TranslationKey>

/** The sections a version's notes are shown in, in this order. */
export const NOTE_KINDS: readonly NoteKind[] = [
  'new',
  'changed',
  'fixed',
  'removed'
]

/** Each section's dot beside its heading. */
export const noteKindDots = {
  new: 'bg-success',
  changed: 'bg-accent',
  fixed: 'bg-warning',
  removed: 'bg-danger'
} as const satisfies Record<NoteKind, string>

/**
 * Every version's notes, newest first, in plain words: what a user notices, not how it was built. English only.
 * Add the new version's notes here with its release (docs/releases/<version>.md has the longer ones).
 */
export const RELEASE_NOTES: readonly ReleaseNotes[] = [
  {
    version: '0.1.0-alpha.12',
    date: '2026-12-15',
    lead: 'A catalog-truthfulness alpha: the biggest emulator entries re-reviewed from the bytes up.',
    items: [
      {
        kind: 'changed',
        title: 'RetroArch reviewed accurately',
        text: 'Two App IDs unless the widget is stripped, core downloads that cannot run, unencrypted updater and netplay traffic — the card now warns before Add.'
      },
      {
        kind: 'changed',
        title: 'Provenance corrected',
        text: 'Four App IDs unstripped, the integrated JITStreamer path, the unencrypted web server, and the exact Sentry/Firebase telemetry picture.'
      },
      {
        kind: 'new',
        title: 'JIT explained',
        text: 'The website FAQ now says in plain words why emulators need JIT and how the companion tools enable it.'
      }
    ]
  },
  {
    version: '0.1.0-alpha.11',
    date: '2026-12-15',
    lead: 'A bundled catalog-review, pairing-integration and trust-infrastructure alpha.',
    items: [
      {
        kind: 'new',
        title: 'Automatic pairing for JIT apps',
        text: 'StikDebug, Feather, Reynard and LinuxRunner receive the right pairing file on install or update, and failures are honest instead of silently succeeding.'
      },
      {
        kind: 'new',
        title: 'Evidence-backed catalog reviews',
        text: 'Every curated review was deepened in all thirty-seven languages, covering JIT helper tricks, plain-HTTP exposure, analytics, privacy and licensing exactly as the bytes show them.'
      },
      {
        kind: 'new',
        title: 'Risk warnings on browse cards',
        text: 'Central risks such as swarm visibility or no-opt-out analytics now appear on the card before you press Add.'
      },
      {
        kind: 'changed',
        title: 'Required extensions are protected',
        text: 'Apps whose embedded extensions are architecturally required no longer offer removal, so installs cannot silently lose what they need.'
      },
      {
        kind: 'fixed',
        title: 'Catalog trust gates and honest floors',
        text: "Rolling releases are gated on reviewed capability baselines, Reynard's real iOS 17.4 floor is enforced, and corrupted translations are repaired and prevented."
      },
      {
        kind: 'removed',
        title: 'ManicEMU',
        text: 'Removed over undocumented system-font redistribution; the audit and decisions are documented in the catalog review.'
      }
    ]
  },
  {
    version: '0.1.0-alpha.10',
    date: '2026-12-14',
    lead: 'A bundled signing-capability, catalog, memory and trust-hardening alpha.',
    items: [
      {
        kind: 'new',
        title: 'AltStore Classic and Play!',
        text: 'The reviewed open-app catalog reaches thirty-one entries, including the maintained AltStore Classic and the official Play! PS2 emulator.'
      },
      {
        kind: 'new',
        title: 'More faithful capability provisioning',
        text: 'Signet asks Apple for declared capabilities, reconciles existing App ID state and keeps profile-granted values least-privilege instead of silently dropping supported features.'
      },
      {
        kind: 'new',
        title: 'Correct AltKit device identity',
        text: 'Apps that use AltKit receive the target device UDID, and verified AltStore Classic installs can receive the encrypted signing certificate they need.'
      },
      {
        kind: 'changed',
        title: 'Large IPAs use less memory',
        text: 'The real 1.08 GB emulator test now peaks around 1.15 GB, with less memory retained after signing.'
      },
      {
        kind: 'changed',
        title: 'Delta is current',
        text: 'The catalog now uses the official Delta 2.0.1 IPA with a fuller privacy, legal, network and provisioning review.'
      },
      {
        kind: 'fixed',
        title: 'Stronger catalog and download trust',
        text: 'Artwork is pinned immutably or release-reviewed, and website downloads work even without JavaScript or the GitHub API.'
      }
    ]
  },
  {
    version: '0.1.0-alpha.9',
    date: '2026-12-13',
    lead: 'A bundled catalog, capability, pairing, memory and legal-hardening alpha.',
    items: [
      {
        kind: 'new',
        title: 'Four more curated apps',
        text: 'XeniOS, ARMSX2, Tsumiru and Andarium bring the reviewed open-app catalog to twenty-nine apps.'
      },
      {
        kind: 'new',
        title: 'Clearer device requirements',
        text: 'Access separates required hardware and system features from optional permissions, and increased-memory apps can request the matching Apple capability.'
      },
      {
        kind: 'new',
        title: 'Remote-only pairing files',
        text: 'Newer pairing files can be placed without pretending they contain older USB pairing keys.'
      },
      {
        kind: 'changed',
        title: 'Very large IPAs use less memory',
        text: 'Large archive members stream instead of loading together, while signed executables use private scratch storage.'
      },
      {
        kind: 'changed',
        title: 'Compatibility fixes without a release',
        text: 'A signed Apple configuration can refresh hourly and apply endpoint fixes while Signet stays running.'
      },
      {
        kind: 'fixed',
        title: 'Conservative catalog artwork',
        text: 'Apps without clearly usable artwork now use neutral letter tiles, while RetroArch and ScummVM use openly licensed branding with attribution.'
      }
    ]
  },
  {
    version: '0.1.0-alpha.8',
    date: '2026-12-12',
    lead: 'A bundled catalog, compatibility, reliability and release-hardening alpha.',
    items: [
      {
        kind: 'new',
        title: 'Six more curated apps',
        text: 'RetroArch, Provenance, DolphiniOS, ScummVM, VCMI and Bitwarden Authenticator bring the reviewed open-app catalog to twenty-five apps.'
      },
      {
        kind: 'new',
        title: 'Xcode exports work directly',
        text: 'Zipped exports containing exactly one .ipa can be chosen, dropped, linked or loaded from app sources without manually unzipping them.'
      },
      {
        kind: 'changed',
        title: 'More accurate compatibility',
        text: "When an app's plist omits its minimum iOS version, Signet reads the executable's deployment target instead of treating it as universally compatible."
      },
      {
        kind: 'changed',
        title: 'More reliable cancellation and renewal',
        text: 'Catalog and source reads cancel cleanly, automatic-refresh backoff survives restarts, and interrupted IPA downloads resume more reliably.'
      },
      {
        kind: 'changed',
        title: 'A hardened release toolchain',
        text: 'Electron, its packaging tools, Vite and Sigstore are current, with dependency findings fixed or explicitly triaged.'
      }
    ]
  },
  {
    version: '0.1.0-alpha.7',
    date: '2026-12-12',
    lead: 'A bundled privacy-transparency and catalog alpha.',
    items: [
      {
        kind: 'new',
        title: 'See app access before installing',
        text: 'Access explains permission prompts, background modes, file and link sharing, network exceptions, tracking declarations, and required-reason APIs beside their exact plist values.'
      },
      {
        kind: 'new',
        title: 'Privacy manifests in detail',
        text: 'Collected data now shows linkage, tracking and purposes; required-reason APIs show reasons; nested framework and extension manifests are included with their paths.'
      },
      {
        kind: 'new',
        title: 'Four more curated apps',
        text: 'iTorrent, TwinDesk, Open Screen Sharing and LinuxRunner bring the reviewed open-app catalog to nineteen apps with fuller privacy and capability details.'
      },
      {
        kind: 'changed',
        title: 'Safer public downloads',
        text: 'Catalog, source, icon and direct-IPA traffic cannot DNS-rebind into private or special-use network addresses.'
      },
      {
        kind: 'fixed',
        title: 'Clearer compatibility recovery',
        text: 'An IPA that excludes the exact device model now says it is not made for that device instead of failing generically.'
      }
    ]
  },
  {
    version: '0.1.0-alpha.6',
    date: '2026-12-11',
    lead: 'A bundled catalog-artwork and polish alpha.',
    items: [
      {
        kind: 'new',
        title: 'Official artwork across the app',
        text: 'Browse, app details, Preload, install runs and the Apps page now show validated official artwork for every curated app, with a letter tile only when no safe image exists.'
      },
      {
        kind: 'new',
        title: 'UTM SE joins the catalog',
        text: 'The simpler no-JIT UTM build is now separate from the faster JIT-capable UTM build, so the trade-off is clear before installing.'
      },
      {
        kind: 'changed',
        title: 'Artwork survives restarts',
        text: 'Validated icons are cached locally, checked again before use, refreshed weekly, and reused offline when the network cannot answer.'
      },
      {
        kind: 'changed',
        title: 'Automatic renewal is easier to find',
        text: 'A completed install can open its automatic-refresh card directly, and the public website explains renewal more clearly.'
      },
      {
        kind: 'fixed',
        title: 'Clearer and safer finishing details',
        text: 'Completion copy is truthful for saved and installed files, renderer network links are limited to public HTTPS destinations, and file-close failures are reported correctly.'
      }
    ]
  },
  {
    version: '0.1.0-alpha.5',
    date: '2026-12-11',
    lead: 'A consolidated validation alpha focused on reliable devices, resilient downloads and background refresh.',
    items: [
      {
        kind: 'new',
        title: 'Custom app copies and leaner installs',
        text: 'Rename apps, choose complete bundle identifiers, strip unneeded extensions to conserve App IDs, and install multiple independently signed copies.'
      },
      {
        kind: 'new',
        title: 'Optional background refresh',
        text: 'Signet can stay available from the tray or menu bar, open at login, retry temporary refresh failures, and ask for attention when a refresh needs you.'
      },
      {
        kind: 'changed',
        title: 'Downloads that survive real networks',
        text: 'Catalog and direct .ipa downloads show byte progress, resume after interruption, reuse checksum-verified files, and stay inside a cache you control.'
      },
      {
        kind: 'fixed',
        title: 'Locked devices stop spinning',
        text: 'Silent pairing, service, lockdown, TLS and transfer responses now fail safely and close the affected connection instead of waiting forever.'
      },
      {
        kind: 'changed',
        title: 'Stronger privacy and recovery',
        text: 'Logs redact more personal paths and account identifiers, renderer file access is more isolated, and recovery can replace IPAs, choose teams and check for updates.'
      }
    ]
  },
  {
    version: '0.1.0-alpha.4',
    date: '2026-12-09',
    lead: 'A catalog expansion release with three more official open-source apps.',
    items: [
      {
        kind: 'new',
        title: 'Code, Reynard and Fladder',
        text: 'The curated catalog now includes a desktop-like code editor, a Gecko-based browser and a Jellyfin client, all resolved from official upstream releases.'
      },
      {
        kind: 'changed',
        title: 'A clearer public catalog story',
        text: 'The website, catalog screenshot and engineering roadmap now describe the current catalog and inherited upstream history more accurately.'
      }
    ]
  },
  {
    version: '0.1.0-alpha.3',
    date: '2026-12-09',
    lead: 'A catalog-trust and transparency release for the public alpha.',
    items: [
      {
        kind: 'changed',
        title: 'A safer catalog update boundary',
        text: 'Remote catalog metadata can repair existing trusted release locations, but it cannot add apps, move them elsewhere, change their identity or introduce new download locations without an app release.'
      },
      {
        kind: 'changed',
        title: 'Clearer LiveContainer wording',
        text: "LiveContainer is described as running multiple apps inside one installed container, not as a way around Apple's free-app limit."
      },
      {
        kind: 'new',
        title: 'About Signet in Settings',
        text: 'The running version, license, IPAForge attribution, privacy notice, security review and code-signing policy are now linked inside the app.'
      },
      {
        kind: 'new',
        title: 'A public validation matrix',
        text: 'Signet now separates automated verification from real-hardware results and tracks exactly what still needs physical device validation.'
      },
      {
        kind: 'changed',
        title: 'Honest translation labels',
        text: 'Machine-assisted languages are marked as drafts until a native speaker reviews them.'
      }
    ]
  },
  {
    version: '0.1.0-alpha.2',
    date: '2026-12-09',
    lead: 'A trust and transparency release for the first public alpha foundation.',
    items: [
      {
        kind: 'new',
        title: 'A public product website',
        text: 'The Signet website explains the app, platform requirements, privacy posture, release verification and download choices before you install.'
      },
      {
        kind: 'new',
        title: 'Privacy in plain words',
        text: 'A full privacy notice documents what Signet stores locally, which network services it contacts, and what it never collects.'
      },
      {
        kind: 'changed',
        title: 'Clearer catalog versions',
        text: 'Version choices now label stable and nightly channels when the same app offers both.'
      },
      {
        kind: 'changed',
        title: 'Stronger release supply chain',
        text: 'Installers and release downloads now include license and third-party notices, while dependency security checks run in CI.'
      },
      {
        kind: 'changed',
        title: 'Safer direct downloads',
        text: 'Direct .ipa links now stop at the same size limit as catalog downloads, and interrupted downloads do not leave partial cache files.'
      }
    ]
  },
  {
    version: '0.1.0-alpha.1',
    date: '2026-12-09',
    lead: 'The first public Signet alpha: a polished, open-source sideloading foundation for Windows, macOS and Linux.',
    items: [
      {
        kind: 'new',
        title: 'Guided first setup',
        text: 'A step-by-step guide checks this computer, your device and your Apple ID, then helps install SideStore and explains what remains on the device.'
      },
      {
        kind: 'new',
        title: 'Open apps and your own IPAs',
        text: 'Install SideStore, LiveContainer, Delta, PPSSPP, Aidoku, iSH, UTM and apps from AltStore-format sources, or choose local .ipa files and direct download links.'
      },
      {
        kind: 'new',
        title: 'A complete signing and device engine',
        text: 'Apple ID sign-in with two-factor authentication, certificates, App IDs, provisioning profiles, USB and Wi-Fi device pairing, installation progress, refresh and repair are built in.'
      },
      {
        kind: 'new',
        title: 'Recovery you can understand',
        text: 'Failures explain what happened, what to try next, and which logs are safe to share without exposing passwords, tokens or device identifiers.'
      },
      {
        kind: 'new',
        title: 'A calmer Signet design',
        text: 'A roomier desktop layout, Signet’s visual identity, accessibility checks and dozens of community languages.'
      }
    ]
  }
]

/** A sidebar link with less room inside it, so the name and the whole version fit on one line. */
export const WHATS_NEW_LINK_CLASSES = LINK_CLASSES.replace(
  'gap-3',
  'gap-2'
).replace('px-3', 'px-2.5')
