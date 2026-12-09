# Windows device support

Windows is a first-class Signet platform, but Windows cannot communicate with an iPhone until Apple's USB driver and `Apple Mobile Device Service` are present. Those components are proprietary to Apple; Signet must detect and use them, never copy or redistribute them.

## What Signet checks

`python -m signet_engine apple-support --json` reports one of four states:

| State | Meaning | Correct remedy |
|---|---|---|
| `running` | Apple Mobile Device Service is running | No setup action needed |
| `stopped` | Apple's service is installed but stopped | Start the service; Windows asks for administrator approval |
| `missing` | Apple's service is not installed | Install Apple Devices or iTunes from Apple/Microsoft |
| `unsupported` | The host is not Windows | Use the host platform's normal device service (`usbmuxd` on Linux) |

The same probe feeds `doctor`, so Home, Sideload, and Diagnostics cannot disagree about whether the device service is ready.

## Installing Apple's components

The safest consumer path is Apple's **Apple Devices** app from the Microsoft Store. iTunes remains supported because some Windows installations and management environments still use it.

When Signet downloads iTunes itself, it uses Apple's current download redirect, streams the installer to Signet's own downloads folder, verifies the Authenticode signature belongs to Apple Inc., records a SHA-256 digest, and only then exposes an **Open verified installer** action. The shell re-checks that digest immediately before launching the file, so a file replaced after verification is refused.

## Trust and pairing still apply

A working driver is only the first step. The iPhone must be unlocked, connected with a data-capable cable, and trusted. Signing and installation still require an Apple ID and a provisioning profile. Developer Mode may be required for the installed app to launch on current iOS versions.

## Wi-Fi devices

Wireless discovery additionally depends on Apple's Bonjour service and prior pairing/trust. USB remains the recovery path when wireless discovery is uncertain.
