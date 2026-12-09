# Security policy

## Reporting a vulnerability

Please do not open a public issue for a security vulnerability. Use GitHub private vulnerability reporting for `praveetgupta/signet` when available, or contact the repository owner privately through GitHub.

Never include Apple ID passwords, two-factor codes, session tokens, pairing files, certificates, private keys, or unredacted device identifiers in a report. Redact values before attaching logs or screenshots.

## Scope

Signet handles Apple authentication, signing keys, provisioning profiles, pairing material, and device installation. Vulnerabilities in credential handling, TLS verification, update verification, IPA processing, command execution, local privilege boundaries, or sensitive-data redaction are especially important.

## Response expectations

Reports will be acknowledged as soon as practical. Please allow reasonable time for investigation and a coordinated fix before public disclosure.
