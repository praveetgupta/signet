# Windows distribution decision

Last reviewed: 9 December 2026

## Decision

Direct `.exe` and `.msi` downloads remain Signet's primary Windows distribution channel. Signet should be Authenticode-signed with a consistent public publisher certificate before the stable release.

The Microsoft Store is not the primary channel. It is attractive because individual developer registration is free and Store-distributed MSIX packages avoid SmartScreen download warnings, but Signet's Windows device connection depends on the unpackaged Apple Mobile Device Service listening on localhost. Microsoft documents that loopback connections from packaged applications to unpackaged applications and services cannot be declared in `LoopbackAccessRules`; `CheckNetIsolation.exe` applies only to sideloading/debugging scenarios with local administrator access. A Store MSIX build can therefore not be relied on for the core USB device feature.

Microsoft Store distribution of an MSI/EXE does not remove the signing requirement in the same way as Store-signed MSIX distribution, so it does not solve the trust problem either.

## Public signing options

| Option | Cost and publisher | Fit for Signet |
|---|---|---|
| SignPath Foundation | Free for eligible open-source projects; certificate publisher is SignPath Foundation | Best first attempt: no cost, HSM-held key, verifiable build provenance. Eligibility is uncertain because Signet is an AGPL fork of IPAForge and the policy has strict fork and no-security-circumvention clauses. |
| SSL.com individual-validated certificate | Published entry price $129/year; publisher is the maintainer's verified legal name | Best paid fallback: available to individuals without a business registration, cloud signing is offered, and the publisher identity can build SmartScreen reputation across releases. |
| Azure Artifact Signing | $9.99/month Basic | Microsoft's recommended non-Store route, but public-trust individual identity validation is currently limited to developers in the United States and Canada. Not available to an individual outside those countries. |
| Traditional organization certificate | Commonly several hundred dollars per year | Not appropriate before there is a legal organization/brand entity. |
| EV certificate | Commonly $400+/year | Not worth buying for SmartScreen: Microsoft says EV no longer receives instant SmartScreen bypass; reputation still has to accumulate. |

## Recommended path

1. Apply to SignPath Foundation once the project has a stable public release and the code signing policy is established.
2. If SignPath declines the application, buy an individual-validated certificate with cloud signing and use the same certificate consistently across releases.
3. Keep Sigstore verification even after Authenticode signing is added. Authenticode identifies the publisher; Sigstore ties the exact file to this repository's release workflow.
4. Reconsider Microsoft Store distribution only if the localhost constraint is removed, a supported unpackaged-service IPC path is documented, or Signet's Windows architecture changes so the Store package does not need loopback access to Apple Mobile Device Service.

## Sources checked

- [Microsoft: SmartScreen reputation for Windows app developers](https://learn.microsoft.com/en-us/windows/apps/package-and-deploy/smartscreen-reputation)
- [Microsoft: Code signing options for Windows app developers](https://learn.microsoft.com/en-us/windows/apps/package-and-deploy/code-signing-options)
- [Microsoft: Interprocess communication — Loopback](https://learn.microsoft.com/en-us/windows/apps/develop/communication/interprocess-communication#loopback)
- [Microsoft: Free developer registration for individual developers](https://learn.microsoft.com/en-us/windows/apps/publish/whats-new-individual-developer)
- [SignPath Foundation open-source conditions](https://signpath.org/terms.html)
- [SignPath for open-source projects](https://about.signpath.io/product/open-source)
- [Microsoft Azure Artifact Signing quickstart](https://learn.microsoft.com/en-us/azure/artifact-signing/quickstart)
- [SSL.com individual-validated code signing](https://www.ssl.com/products/software-integrity/code-signing/iv/)
