# Windows distribution decision

Last reviewed: 9 December 2026

## Decision

Direct `.exe` and `.msi` downloads remain Signet's primary Windows distribution channel. Signet should be Authenticode-signed with a consistent public publisher certificate before the stable release.

The Microsoft Store is not the primary channel. It is attractive because individual developer registration is free and Store-distributed MSIX packages avoid SmartScreen download warnings, but Signet's Windows device connection depends on the unpackaged Apple Mobile Device Service listening on localhost. Microsoft documents that loopback connections from packaged applications to unpackaged applications and services cannot be declared in `LoopbackAccessRules`; `CheckNetIsolation.exe` applies only to sideloading/debugging scenarios with local administrator access. A Store MSIX build can therefore not be relied on for the core USB device feature.

Microsoft Store distribution of an MSI/EXE does not remove the signing requirement in the same way as Store-signed MSIX distribution, so it does not solve the trust problem either.

## Public signing options

| Option | Cost and publisher | Fit for Signet |
|---|---|---|
| Certum Standard Code Signing in the Cloud | From €209/year; publisher can be a verified natural person or organization | Best paid path for a commercial distribution plan: individuals are supported, commercial signing is within the product's purpose, the key stays in Certum's SimplySign cloud, and Microsoft SmartScreen reputation can accumulate under one publisher. Certum limits cloud code-signing products to 5,000 signatures/month. Geographic availability and unattended CI use still need verification before purchase. |
| SSL.com individual-validated certificate | $129/year for the certificate, plus eSigner cloud signing after the first 30 days; the lowest annual eSigner tier is $180/year, making the first full-year cloud total about $309 | Viable individual route with the maintainer's verified legal name, but materially more expensive than Certum Standard when CI cloud signing is included. |
| Certum Open Source Code Signing in the Cloud | €49/year; certificate subject is `Open Source Developer` plus the individual | Not suitable for Signet's planned paid distribution. Certum says it will revoke the certificate if it determines that it is being used to sign commercially distributed software. Using it first and then upgrading would also discard accumulated publisher reputation. |
| SignPath Foundation | Free for eligible open-source projects; certificate publisher is SignPath Foundation | Possible free route, but approval is uncertain because Signet is an AGPL fork of IPAForge and the policy has strict fork and no-security-circumvention clauses. It should not be the primary plan while paid distribution is intended. |
| Azure Artifact Signing | $9.99/month Basic | Microsoft's recommended non-Store route, but public-trust individual identity validation is currently limited to developers in the United States and Canada. Not available to an individual outside those countries. |
| Traditional organization certificate | Commonly several hundred dollars per year | Not appropriate before there is a legal organization/brand entity. |
| EV certificate | Commonly $400+/year | Not worth buying for SmartScreen: Microsoft says EV no longer receives instant SmartScreen bypass; reputation still has to accumulate. |

## Recommended path

1. Keep unsigned installers with Sigstore verification during the alpha period, while the product is still being validated on real hardware.
2. Before the first paid or stable release, buy Certum Standard Code Signing in the Cloud after confirming individual eligibility from the maintainer's country and a reliable unattended CI flow. Do not use the cheaper Certum Open Source certificate for a product intended to become commercial.
3. Use one certificate and publisher identity consistently across releases; changing publisher certificates throws away SmartScreen reputation.
4. Consider SignPath only if Signet remains a strictly free community open-source project and the foundation approves the fork.
5. Keep Sigstore verification even after Authenticode signing is added. Authenticode identifies the publisher; Sigstore ties the exact file to this repository's release workflow.
6. Reconsider Microsoft Store distribution only if the localhost constraint is removed, a supported unpackaged-service IPC path is documented, or Signet's Windows architecture changes so the Store package does not need loopback access to Apple Mobile Device Service.

## Sources checked

- [Microsoft: SmartScreen reputation for Windows app developers](https://learn.microsoft.com/en-us/windows/apps/package-and-deploy/smartscreen-reputation)
- [Microsoft: Code signing options for Windows app developers](https://learn.microsoft.com/en-us/windows/apps/package-and-deploy/code-signing-options)
- [Microsoft: Interprocess communication — Loopback](https://learn.microsoft.com/en-us/windows/apps/develop/communication/interprocess-communication#loopback)
- [Microsoft: Free developer registration for individual developers](https://learn.microsoft.com/en-us/windows/apps/publish/whats-new-individual-developer)
- [Certum Standard Code Signing in the Cloud](https://shop.certum.eu/standard-code-signing-in-the-cloud.html)
- [Certum code-signing verification requirements](https://support.certum.eu/en/code-signing-required-documents/)
- [SignPath Foundation open-source conditions](https://signpath.org/terms.html)
- [SignPath for open-source projects](https://about.signpath.io/product/open-source)
- [Microsoft Azure Artifact Signing quickstart](https://learn.microsoft.com/en-us/azure/artifact-signing/quickstart)
- [SSL.com individual-validated code signing](https://www.ssl.com/products/software-integrity/code-signing/iv/)
- [SSL.com eSigner pricing](https://www.ssl.com/guide/esigner-pricing-for-code-signing/)
