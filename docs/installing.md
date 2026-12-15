[← Back to README](../README.md) · [Getting Started →](getting-started.md)

# Installing Signet

> **Signet is in alpha.** The first test builds are on the **[Releases page](https://github.com/praveetgupta/signet/releases)** as pre-releases. They pass automated packaging and test checks, but real-device validation is still expanding. Expect rough edges, and please [report](#problems) what breaks.

## Download

Get Signet from the **[Releases page](https://github.com/praveetgupta/signet/releases)**, and only from there. Each release lists its files' SHA-256 checksums in `SHA256SUMS.txt`.

| Your computer | File |
|---|---|
| **Mac with Apple silicon** (M1 and later) | `Signet-<version>-mac-arm64.dmg` |
| **Mac with Intel** | `Signet-<version>-mac-x64.dmg` |
| **Windows 10/11** (x64; also runs on Windows on Arm) | `Signet-<version>-win-x64.exe`, or `.msi` for managed installs |
| **Linux** (x64, arm64) | `Signet-<version>-linux-*.AppImage` runs anywhere; `.deb` and `.rpm` integrate with your package manager |

The `.zip`, `.blockmap` and `latest*.yml` files are for automatic updates; you don't need them.

### Checking a download

Every file has a signature next to it, `<file>.sigstore.json`, made by the release workflow with its GitHub identity: it proves the file was built by this repository's workflow from the release tag, and hasn't changed since. With [cosign](https://docs.sigstore.dev/cosign/system_config/installation/) v3.1 or later (the transparency log is Rekor v2, which older cosign releases cannot verify):

```sh
cosign verify-blob Signet-<version>-mac-arm64.dmg \
  --bundle Signet-<version>-mac-arm64.dmg.sigstore.json \
  --certificate-identity "https://github.com/praveetgupta/signet/.github/workflows/release.yml@refs/tags/v<version>" \
  --certificate-oidc-issuer https://token.actions.githubusercontent.com
```

The macOS app is signed with Signet's stable self-signed certificate, so versions have a consistent local code-signing identity. That is not Apple notarisation and does not prove the download came from this repository, so treat the Sigstore signature above as the release-authenticity check. The [code signing policy](code-signing-policy.md) explains exactly what each signature means.

Newer releases also carry GitHub build-provenance attestations. With a current GitHub CLI, this verifies that the file came from this repository's GitHub Actions build:

```bash
gh attestation verify Signet-<version>-mac-arm64.dmg --repo praveetgupta/signet
```

Neither check replaces Apple's notarisation, so your system still asks before the first open (below).

### Opening Signet the first time

Signet isn't notarised by Apple or signed with a Windows certificate yet, so your system asks once before it opens a new download.

**macOS**

1. Open the DMG and drag **Signet** into **Applications**.
2. Open Signet. macOS says *"Signet" Not Opened* because Apple can't check it. Click **Done** (not *Move to Bin*).
3. Open **System Settings › Privacy & Security** and scroll down to **Security**. Next to *"Signet" was blocked to protect your Mac*, click **Open Anyway**, then confirm with your password or Touch ID.
4. Signet opens, and from then on it opens normally. Each new version you download asks once again.

From Terminal, `xattr -dr com.apple.quarantine /Applications/Signet.app` skips steps 2 and 3.

**The keychain.** The first time you sign in, macOS may ask whether Signet may use *Signet Safe Storage*, the keychain item that protects your saved Apple IDs. Click **Always Allow** if you want Signet to keep accounts between launches. With **Deny**, Signet still works but keeps Apple IDs only until it quits, and **Accounts** says so.

**Windows.** SmartScreen says it protected your PC: click **More info › Run anyway**.

**Linux** doesn't check signatures; make the AppImage executable (below).

Signet checks for updates when it opens: see [Updating and uninstalling](#updating-and-uninstalling).

## Before you start

1. **An Apple ID.** A free account works. Use an account whose 2FA can show a code on an Apple device (iPhone, iPad or Mac). Apple currently refuses SMS-only verification for third-party apps.
2. **Your iPhone or iPad, on iOS 15 or later, with a passcode set**, and a USB cable that carries data.
3. **What your computer needs to talk to the device:**

| System | What you need |
|---|---|
| **Windows** | **Apple Devices** from the Microsoft Store (or iTunes from apple.com), which installs the Apple Mobile Device Service |
| **macOS** | Nothing extra |
| **Linux** | `usbmuxd`, e.g. `sudo apt install usbmuxd` / `sudo dnf install usbmuxd`; it starts when a device is plugged in |

**Wi-Fi:** once a device has been connected by cable, Signet can install to it over Wi-Fi on the same network, also without usbmuxd running. On macOS, allow **Signet** to find devices on your local network when asked (System Settings › Privacy & Security › Local Network). On Windows, allow Signet through the firewall if asked.

## Install

### Windows
1. Run `Signet-<version>-win-x64.exe` and follow the installer (the first time, **More info › Run anyway**).
2. Start Signet from the Start menu.

### macOS
1. Open `Signet-<version>-mac-<arch>.dmg` and drag **Signet** into **Applications**.
2. Start it from Applications (the first time, allow it as described above).

### Linux
- **AppImage:** `chmod +x Signet-<version>-linux-*.AppImage`, then run it.
- **Debian/Ubuntu:** `sudo apt install ./Signet-<version>-linux-amd64.deb`
- **Fedora/openSUSE:** `sudo dnf install ./Signet-<version>-linux-x86_64.rpm`

## First run

Start on **Install**. On a first run, the setup guide checks the same things one at a time:

1. **Connect your device** and tap **Trust** on it. Unlock it first.
2. **Developer Mode** (iOS 16 and later): Signet makes the switch appear in **Settings › Privacy & Security**. Turn it on, and the device restarts.
3. **Sign in with your Apple ID** and enter the code shown on your trusted device.
4. **Choose your team**, if your Apple ID has more than one.
5. **Choose what to install:** SideStore, LiveContainer + SideStore, or your own `.ipa`/zipped `.ipa` files.

After installing SideStore:
- **Trust the developer profile:** **Settings › General › VPN & Device Management**.
- **Install LocalDevVPN** from the App Store; SideStore uses it to refresh apps.
- Open SideStore and sign in.

Signet places the pairing file and certificate SideStore needs automatically.

## Updating and uninstalling

- **Updates:** Signet checks for a new version each time it opens.
  - **The macOS app, the Windows `.exe` and the AppImage update themselves.** While the new version downloads and installs, Signet shows how far along it is, then opens again by itself, and **What's new** says what changed. If it is offline it opens as it is and checks again next time. If the download fails you can **Try again**, open the release page, or use the version you have for now.
  - **The `.msi`, `.deb` and `.rpm` packages can't update themselves.** Signet says a new version is out and names the file to download. Install it over the one you have: your Apple IDs, apps and settings stay.
  - **Every update is checked before it installs.** Its file must carry the Sigstore signature Signet's release workflow made for that version. A file changed after the release, or not published by it, is refused.
  - **What's new** at the foot of the sidebar lists the changes in every version. The release notes are in English.
- **Company proxies and your own servers:** Signet trusts the certificates your system trusts, as well as its own. If your company inspects HTTPS, or you run an anisette server with your own certificate authority, add its certificate to the system's store (Keychain Access on macOS, the certificate manager on Windows, `/usr/local/share/ca-certificates` on Linux).
- **Uninstall:**
  - **Windows:** Settings › Apps;
  - **macOS:** drag Signet to the Bin;
  - **Linux:** remove the AppImage or the package.
- **Download cache:** Signet keeps completed downloads within a 4 GiB least-recently-used soft cap; active or recently used downloads can take it above that size. Settings → General shows how much space downloaded app files use. **Clear cache** removes those downloads and interrupted-download leftovers; apps download again when needed. It does not remove installed apps, Apple IDs, pairing files, or signed IPAs you explicitly saved.
- **Background refresh:** on macOS and Windows, **Apps → Refresh apps automatically → Run in the background** keeps Signet behind the menu-bar/system-tray icon when you close its window, so automatic app refresh can continue. It is off unless you choose it; use the icon's menu to quit completely. If an automatic refresh needs your answer, reaches a problem waiting cannot fix, or keeps failing after its bounded retries, Signet first uses a native notification where available; clicking it opens Signet at the Apps page. If notifications are unavailable or fail, Signet brings its window forward instead of waiting unseen. Notification delivery still depends on the operating system's permission/Focus settings and, on macOS, code-signing support. Linux closes normally because tray behavior varies too much by desktop.
- **Open at login:** on macOS and Windows, the same card can open Signet when you log in. If background mode is on, Signet starts hidden behind its icon; otherwise its window opens normally. macOS can require approval in **System Settings › General › Login Items**, and unsigned or unnotarized copies may not be allowed to register until Signet has a trusted Apple signature. Linux does not offer the option.
- **Your saved accounts** are kept in the system keychain. Sign them out in **Manage → Accounts** before uninstalling if you want them gone.

## Privacy

Signet has no analytics or tracking. Read [Privacy](privacy.md) for the local data it stores and the Apple, GitHub, Sigstore, anisette, catalog, and app-source services it contacts.

## Problems?

- [Device](device.md) explains device errors, and [Apple Account](apple-account.md) explains sign-in errors. Each error message names its code.
- Still stuck? [Open an issue](https://github.com/praveetgupta/signet/issues/new/choose) with the error code. **Never post** your Apple ID password, verification codes, pairing files, certificates or device UDID.
