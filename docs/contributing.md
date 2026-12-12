[← Roadmap](roadmap.md) · [Back to README](../README.md)

# Contributing

Thanks for helping. Signet is an open-source desktop app (Windows, macOS, Linux) that installs SideStore and other apps on iPhone and iPad.

## How changes get in

1. **Open an issue first** for anything bigger than a small fix, so we can agree on the approach.
2. **Fork** the repository and create a branch: `feat/…`, `fix/…`, `docs/…` or `chore/…`.
3. Make the change. Run the checks locally (CI runs the same):
   ```bash
   pnpm install
   pnpm run verify   # lint, typecheck, boundaries, locales, tests
   pnpm lint:fix     # format, sort imports and fix what lint can
   ```
4. **Open a pull request into `main`.** Fill in the template: what changed, why, and how you verified it.
5. CI must pass on Linux, Windows and macOS. The maintainer reviews it.
6. **Only the maintainer merges** (squash merge, one commit per PR). External contributors never need write access.

## What we look for

- **Small, focused PRs.** One topic per PR.
- **Tests** for new behaviour: `domain/` and `application/` code always gets unit tests.
- **Conventions** (enforced by lint and `pnpm check:boundaries`):
  - TypeScript strict, ESM only;
  - arrow functions only;
  - absolute `@<package>/…` imports;
  - `packages/*` stay platform-free (no `node:*`, no `electron`).
- **Errors are catalogued.** User-facing failures use an `ErrorCode` with a documented meaning and fix.
- **No secrets** in code, tests, logs, issues or screenshots: no Apple ID passwords, tokens, pairing files, `.p12` files or device UDIDs.

## Scope

Signet helps people install apps they already have, on their own devices, within Apple's free and paid developer account rules. Changes that decrypt App Store apps, circumvent Apple's limits or security measures, or target other people's devices are out of scope and will be closed.

## Licence

By contributing, you agree that your contribution is licensed under the [GNU Affero General Public License v3.0 or later](../LICENSE) (AGPL-3.0-or-later) of this project.

## Code of conduct

This project follows the [Code of Conduct](CODE_OF_CONDUCT.md). Security issues go through [SECURITY.md](SECURITY.md), never public issues.

## Pull requests and `main`

- **`main` is the integration branch.** External changes come through pull requests. During the alpha the maintainer may push small fixes and release preparation directly; force pushes and deletions are not part of the workflow.
- **Before a PR can merge:**
  - CI passes on Linux, Windows and macOS, including macOS codesign parity;
  - the branch is up to date with `main`;
  - review threads are resolved;
  - the code owner (`.github/CODEOWNERS`) approves.
- **Merging:** squash merge only, so `main` keeps a linear history with one commit per PR. Only the maintainer merges.
- **Contributors' own forks:** contributors work in forks and do not need write access. CI on pull requests from first-time contributors waits for the maintainer's approval, and runs with a read-only token and no secrets.

## Editor setup

The repository ships VS Code settings in `.vscode/`. Install the two recommended extensions when VS Code offers them:

- **Biome** (`biomejs.biome`) formats and lints;
- **ESLint** (`dbaeumer.vscode-eslint`) adds the blank lines between statements and shows SonarSource findings and the file-structure rules.

Formatting happens on save: Biome formats the file and sorts its imports, and ESLint adds the blank lines. Outside VS Code (or to fix the whole repository at once), run:

```bash
pnpm lint:fix
```

`pnpm lint` (part of `pnpm verify` and CI) fails on unformatted code, unsorted imports, missing blank lines, SonarSource findings (`eslint-plugin-sonarjs`: backtracking regexes, overly complex functions, tests without assertions and similar) and the file-structure rules (`@signet/structure`: no `switch`, one component per `.tsx` file with nothing else at top level, at most one type per file outside the folder's `types.ts`). The rules that are off, and how to justify an exception, are in [conventions](design/conventions.md#formatting-and-lint).

## Conventions (summary)

- TypeScript strict, ESM only. Files are `kebab-case.ts`.
- Single quotes, no semicolons, no trailing commas, 80 columns, 2-space indent; `type` rather than `interface`. Biome and ESLint enforce it (see [conventions](design/conventions.md#formatting-and-lint)).
- Arrow functions only (`const name = () => …`). `function` declarations fail lint through a Biome GritQL plugin.
- Absolute imports only: `@signer/domain/…` inside a package, `@signet/kernel` across packages. Relative imports fail `pnpm check:boundaries`.
- `packages/*` are platform-free: no `node:*`, `electron` or DOM-only APIs. `pnpm check:boundaries` enforces this.
- Errors are `SignetError` with an `ErrorCode`. External input is validated with zod.
- No magic values: format constants go in named constants modules, and tunables go in `domain/config.ts` with overridable defaults.
- Binary code always states its endianness: Mach-O is little-endian, signature blobs are big-endian.
- UI uses HeroUI components and Tailwind utilities only. No CSS files, and every string goes through i18next (a Biome plugin rejects text in JSX).
- Log through the `Logger` port. Secrets are redacted by default.

The full rules are in [design/conventions.md](design/conventions.md).

## Translating

Translations are pull requests: the app, the website and the install guide, in any language. [Translations](translations.md) explains the whole flow.

- **Change English:** edit `packages/ui/src/locales/en.json` (the source of truth) in your pull request as usual. The other languages' copies of that string fall back to English until they are updated.
- **Ship a language:** add it to `packages/ui/src/locales/status.json` as `"draft"` once it is mostly translated; set it to `"reviewed"` once a native speaker has read all of it. Languages not listed there aren't offered.
- **Fix a translation:** edit that language's file (`packages/ui/src/locales/<lang>.json`) in a pull request, changing only the strings you mean to.

`pnpm check:locales` checks keys English doesn't have, ICU syntax and placeholders, and prints each language's completion (a missing string shows in English). See [ui.md](ui.md#translations) for how the app loads languages.

## Boundary checker

`pnpm check:boundaries` (`scripts/check-boundaries.ts`) scans `packages/*/src` and fails on:

| Rule | Example | Fix |
|---|---|---|
| `node-builtin` | `import { readFile } from "node:fs"` | Use a port (`FileSource`), implement it in `apps/*` |
| `platform-module` | `import { app } from "electron"` | Move it to `apps/desktop` |
| `deep-import` | `@signet/kernel/src/bytes` | Import `@signet/kernel` |
| `forbidden-edge` | `signer` importing `@signet/device` | Orchestrate in `installer` |
| `unknown-package` | a new package missing from the edge table | Add it to `scripts/boundaries.config.ts` |
| `escape` | `../../other-package/src/x.ts` | Import the package by name |
| `relative-import` | `./sibling.ts` | Use the package alias: `@signer/domain/sibling.ts` |
| `foreign-subpath` | `@kernel/bytes/index.ts` inside `signer` | Import `@signet/kernel` |

Biome's `noRestrictedImports` also flags Node built-ins inside `packages/**` while you edit.

## Adding a package

1. Create `packages/<name>/` with:
   - `package.json`: `"name": "@signet/<name>"`, `"type": "module"`, `"exports": { ".": "./src/index.ts" }`, and a `typecheck` script;
   - `tsconfig.src.json`: extends `../../tsconfig.base.json` with `"lib": ["ES2023", "WebWorker"]` and `"types": []` (the platform-free baseline), and excludes the tests;
   - `tsconfig.json`: extends `tsconfig.src.json` with `"types": ["node"]` and includes the tests (the editor's project);
   - the `typecheck` script runs `tsc -p tsconfig.src.json && tsc -p tsconfig.json`, so the source is checked without Node types.
2. Add the package and its allowed dependencies to `scripts/boundaries.config.ts`, add its `@<name>/*` alias to `tsconfig.base.json` `paths`, and add a `vitest.config.ts` that uses `workspaceAliases` (copy one from `packages/kernel`).
3. Export the public API from `src/index.ts` only. Put tests next to the source as `*.test.ts`.

Workspace packages are **source-only**: there is no build step. The apps' bundlers (Vite, electron-vite) compile them directly.

## Releases

A release is a version tag; CI does the rest (`.github/workflows/release.yml`):

1. Set the version in `apps/desktop/package.json` (`0.1.0-alpha.2`, `0.1.0-beta.1`, `1.0.0`): it is the version the app shows and the installers carry.
2. Write the release notes in `docs/releases/<version>.md`: what's new, what to download, known limitations.
3. Add the version's notes in plain words to `RELEASE_NOTES` in `packages/ui/src/features/whats-new/constants.ts` (English): What's new shows them after the update, and the changelog page lists them.
4. Merge them to `main`, then tag that commit and push the tag: `git tag v0.1.0-alpha.2 && git push origin v0.1.0-alpha.2`. Publishing a release with a new tag from GitHub's web page works too: the workflow then only adds the installers to it, keeping its title and notes.

The workflow checks that the tag matches the version, builds the installers on macOS, Windows and Linux, and publishes a GitHub release with them, `LICENSE`, `NOTICE`, `THIRD_PARTY_NOTICES.md`, `SHA256SUMS.txt`, a GitHub build-provenance attestation, a Sigstore signature for every file (`<file>.sigstore.json`, keyless, from the workflow's identity), the update metadata (`latest*.yml`, `.blockmap`, the macOS `.zip`) and the notes. Installed copies find the release on their next launch and update themselves; each one checks the file's Sigstore signature first, so a release must be published by this workflow on its own tag. A pull request that changes the packaging runs all of it except publishing. A maintainer can validate the same packaging from **Actions → Release → Run workflow** on `main`; a manual run uploads the installers as workflow artifacts but never publishes a release.

The macOS app is signed with Signet's self-signed certificate (secrets `MAC_CODESIGN_P12` and `MAC_CODESIGN_PASSWORD`; `apps/desktop/build/after-sign.mjs`). Keep using the same certificate: its SHA-1 is pinned in the workflow, and a new one would make every user's keychain ask again. If it ever has to be regenerated, export the `.p12` with the traditional SHA-1/3DES PKCS#12 algorithms (`-keypbe PBE-SHA1-3DES -certpbe PBE-SHA1-3DES`); macOS `security import` rejects OpenSSL 3's default PBES2/AES PKCS#12 as a wrong password. Local builds and forks stay ad-hoc signed. A version with a pre-release part (`-alpha`, `-beta`, `-rc`) is published as a pre-release. To try the installers locally: `pnpm --filter @signet/desktop dist` (this system only; output in `apps/desktop/release/`).

Trusted Apple signing is prepared but inactive until the maintainer adds five repository secrets: `APPLE_DEVELOPER_ID_P12` (base64 Developer ID Application `.p12`), `APPLE_DEVELOPER_ID_PASSWORD`, `APPLE_NOTARY_KEY_P8` (base64 App Store Connect API `.p8`), `APPLE_NOTARY_KEY_ID`, and `APPLE_NOTARY_ISSUER`. On a tag or manual release build, the workflow then signs with Developer ID, notarises and staples the app, and verifies the stapled installer. Pull-request packaging always uses the unsigned-trust alpha path even if those secrets exist.

## Clean-room policy

Signet is an AGPL-3.0-or-later derivative of IPAForge; preserve upstream attribution and license notices. Use public specs and other projects as **references**, but do not copy code unless its license is compatible with AGPL-3.0-or-later and the required attribution is added. Never copy proprietary-licensed code.

When dependencies change, run `pnpm licenses:generate` and commit the regenerated `THIRD_PARTY_NOTICES.md`. CI runs `pnpm check:licenses`: the runtime dependency closure must stay within the allowlisted licenses and the committed notices must be current. CI also runs `pnpm audit:security` across production and development dependencies, so newly disclosed moderate-or-higher dependency vulnerabilities block the build until they are fixed or deliberately triaged. One build-time glob advisory is explicitly ignored because it requires a checkout path containing braces.

## See Also

- [Architecture](architecture.md): dependency rules in detail
- [Roadmap](roadmap.md): pick up a phase
