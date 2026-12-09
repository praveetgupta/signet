[← Contributing](contributing.md) · [Back to README](../README.md) · [User Interface →](ui.md)

# Translations

Signet is translated by pull request. The app's strings live in this repository, the website's strings and the install guide in the website's, as plain JSON files and one Markdown guide, so a translation is a change like any other.

**To help translate,** copy a language's file, translate the values, and open a pull request. Keep the keys, the `{placeholders}` and the ICU syntax as they are in English.

## What is translated

| What | Files | Repository |
|---|---|---|
| **App** | `packages/ui/src/locales/<lang>.json` (source `en.json`) | Signet/ipaforge |
| **Website** | `src/i18n/<lang>.json` (source `en.json`) | Signet/ipaforge.github.io |
| **Install guide** | `src/guides/<lang>/installing.md` (source `docs/installing.md` in Signet/ipaforge) | Signet/ipaforge.github.io |

The release notes stay in English: github.com/praveetgupta/signet shows them in English on every language's Release notes page, with a note saying so. The website's Troubleshooting page is made from the app's error texts, so it needs nothing of its own.

## How a translation reaches users

1. A translator opens a pull request with the language's file.
2. CI checks it like any other change: `pnpm check:locales` fails on a key `en.json` doesn't have, broken ICU syntax or placeholders that differ from English. A string that isn't translated yet is fine: it shows in English.
3. A maintainer merges it. The website rebuilds when its own repository changes, and by itself when the English install guide, the release notes or a locale file of the app changes on `main` (`.github/workflows/website.yml`).

**A language ships when `status.json` lists it.** A language's file can sit in the repository half done: the app offers only the languages in `packages/ui/src/locales/status.json`, and `check:locales` lists the others as "not shipped". Add a language there once it is mostly translated (about 90 %), as `"draft"`; the language picker labels drafts. Set it to `"reviewed"` once a native speaker has read the whole of it. The website offers every language that has its `src/i18n/<lang>.json`.

A translated install guide is written as if it sat in `docs/i18n/<lang>/` of this repository, so its links to other docs read `../../device.md` and `../../../README.md`; github.com/praveetgupta/signet resolves them from there, and the headings keep their English anchors there (by their order), so a link to `#opening-ipaforge-the-first-time` works in every language.

## See Also

- [Contributing](contributing.md): pull requests and conventions
- [User Interface](ui.md#translations): how the app loads languages, right to left, and the pseudo-locale
