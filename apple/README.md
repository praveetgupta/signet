# Signed Apple client configuration

`config.json` is the emergency compatibility channel for Apple-facing client identities and endpoints. Apple sometimes changes which client identities or developer-service protocol values it accepts; this file lets a corrected configuration reach installed Signet copies without waiting for a full app release.

The file is **not** trusted merely because it is hosted online. The Pages workflow signs the exact bytes with Sigstore keyless signing, publishes the signature beside it, and the desktop app verifies all of the following before use:

- the signature is valid in Sigstore's public transparency log;
- the signer identity is exactly this repository's `.github/workflows/pages.yml` running on `refs/heads/main`;
- the schema is known and every key/value is inside the strict allowlist;
- endpoint overrides stay on HTTPS `apple.com` hosts without credentials, non-default ports, query strings or fragments;
- the monotonic `version` is newer than the verified cache, or the bytes are identical for the same version.

Anisette servers and the anisette server list are deliberately **not** controlled by this file. A verified cache is reused offline. A slow refresh has a small startup budget and may finish in the background; once verified it is applied without waiting for the next launch. Running copies also re-check hourly. Future requests and natural retries use the replacement; an operation already past request construction may finish with the values it started with.

## Publishing an override

1. Edit `config.json` on `main`.
2. Increase `version` every time, including when removing an earlier override. Never reuse or decrease it.
3. Keep `overrides` empty in ordinary times. Put only the values that must differ from the app's built-in defaults in it.
4. Let the Pages workflow sign, verify and publish the file. Do not edit or commit the `.sigstore.json` bundle by hand.

Older Signet versions do not read this file; they still need an app update. The first version with reader support is the first version this mechanism can protect going forward.
