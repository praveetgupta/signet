# Signet

**A polished open-source studio for installing your own apps on your own iPhone — without Xcode, a Mac, or a paid Apple Developer Program membership.**

Signet is being built as the desktop companion Sideloadly users deserved: transparent about what Apple allows, careful with credentials, useful when things fail, and designed with the restraint of a first-party device companion.

> **Status:** active alpha foundation. The engine, desktop shell, local packaging path, and regression suite are in place. Real Apple-account and physical-device verification remains explicitly pending; Signet does not imply verification it has not performed.

## What Signet does

- Signs local `.ipa` files or direct HTTPS `.ipa` downloads with a free or paid Apple ID using Apple's developer provisioning flow.
- Offers a curated Open apps catalog linking only to official open-source release downloads; Signet never mirrors or redistributes those packages.
- Installs apps to a trusted iPhone or iPad over USB, with Wi-Fi device support where the platform allows it.
- Explains Apple's free-account limits instead of hiding them: 7-day profiles, 3 sideloaded apps per device, and about 10 App IDs per rolling week.
- Tracks expiry and supports refresh before apps stop opening, including optional OS-native background renewal. Direct-URL downloads are content-addressed so renewal uses the exact package bytes that were installed.
- Provides diagnostics for pairing, trust, Developer Mode, drivers, signing material, and install failures.
- Keeps credentials on the user's machine, using the operating system credential store when one is available.
- Checks for application updates only when the user explicitly asks; it never auto-downloads or auto-installs them.

## What Signet does not do

- It does not bypass Apple's account limits, jailbreak devices, use enterprise-certificate abuse, or install encrypted App Store apps.
- It does not redistribute Apple drivers, iTunes components, provisioning certificates, pairing files, or private keys.
- It cannot remove the need for an Apple ID. A free Apple ID is still an Apple Personal Team; Xcode is simply not required.

## Architecture

```text
┌─────────────────────────────────────┐
│ Signet Desktop                      │
│ Tauri shell + React interface       │
│ calm onboarding, library, recovery  │
└──────────────┬──────────────────────┘
               │ typed local commands / NDJSON progress
┌──────────────▼──────────────────────┐
│ Signet Engine                       │
│ Python service core                 │
│ Apple GSA auth + 2FA                │
│ developer provisioning              │
│ IPA inspection + code signing       │
│ device pairing/install/refresh      │
└──────────────┬──────────────────────┘
               │
┌──────────────▼──────────────────────┐
│ Open protocol implementations       │
│ pymobiledevice3 · Apple endpoints   │
│ local device services               │
└─────────────────────────────────────┘
```

The engine is intentionally isolated behind a small command protocol. That keeps credential handling auditable and makes a future Rust engine migration possible without rewriting the product UI.

## Platform notes

| Platform | Requirement |
|---|---|
| Windows 10/11 | Apple's **Apple Devices** app or iTunes, because Windows needs Apple's USB device service and driver |
| macOS | No additional device-service dependency |
| Linux | `usbmuxd` from the distribution |

## Development

Prerequisites: Python 3.10+, Node.js 22+, Rust stable, and the platform Tauri dependencies.

```bash
# engine
cd engine
python3 -m venv .venv
. .venv/bin/activate
pip install -r requirements.txt pytest
PYTHONPATH=. python -m signet_engine doctor --json
PYTHONPATH=. pytest tests

# desktop
cd apps/desktop
npm install
SIGNET_ENGINE_PYTHON=../../engine/.venv/bin/python npm run dev
```

On Windows, create the engine environment with `py -3 -m venv .venv` and point `SIGNET_ENGINE_PYTHON` at `.venv\Scripts\python.exe`.

## Research and documentation

- [Signing and provisioning research](docs/research/signing-provisioning.md)
- [Device communication research](docs/research/device-communication.md)
- [Open-source ecosystem audit](docs/research/open-source-audit.md)
- [Desktop architecture and UX research](docs/research/desktop-architecture-ux.md)
- [Product architecture](docs/architecture.md)
- [Windows device support](docs/windows.md)
- [Packaging and releases](docs/packaging.md)
- [Security model](docs/security.md)
- [Roadmap](docs/roadmap.md)

## Attribution

Signet's initial engine incorporates MIT-licensed code from [iPASide](https://github.com/pwnapplehat/iPASide), with substantial rebranding and continued modification. The original copyright and permission notice is retained in [`engine/UPSTREAM-IPASIDE-LICENSE`](engine/UPSTREAM-IPASIDE-LICENSE). Signet also builds on public protocol knowledge and open-source work from the libimobiledevice, pymobiledevice3, AltStore, SideStore, Impactor, and zsign communities.

## Legal

Signet installs apps onto **your own device** using **your own Apple ID**, the same provisioning mechanism Xcode uses for personal development. Only install software you are entitled to run. Signet is not affiliated with or endorsed by Apple Inc. Apple, iPhone, iPad, iOS, and Xcode are trademarks of Apple Inc.

## Contributing and security

Please read [CONTRIBUTING.md](CONTRIBUTING.md) before opening a pull request. Report vulnerabilities privately using the process in [SECURITY.md](SECURITY.md); never attach credentials, pairing files, certificates, private keys, or unredacted device identifiers.

## License

Signet is licensed under the [GNU General Public License v3.0 or later](LICENSE). Third-party components retain their own licenses.
