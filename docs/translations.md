[← Contributing](contributing.md) · [Back to README](../README.md) · [User Interface →](ui.md)

# Translations

Signet is translated by pull request. The app's strings live in this repository as plain JSON files, so a translation is a change like any other.

**To help translate,** copy a language's file, translate the values, and open a pull request. Keep the keys, the `{placeholders}` and the ICU syntax as they are in English. Match the file's established voice; German addresses the user informally as `du`, not formally as `Sie`.

## What is translated

| What | Files | Repository |
|---|---|---|
| **App** | `packages/ui/src/locales/<lang>.json` (source `en.json`) | `praveetgupta/signet` |

The release notes stay in English.

## How a translation reaches users

1. A translator opens a pull request with the language's file.
2. CI checks it like any other change: `pnpm check:locales` fails on a key `en.json` doesn't have, broken ICU syntax, placeholders that differ from English or machine-translation placeholder artifacts. A string that isn't translated yet is fine: it shows in English.
3. A maintainer merges it, and the next app release ships it.

**A language ships when `status.json` lists it.** A language's file can sit in the repository half done: the app offers only the languages in `packages/ui/src/locales/status.json`, and `check:locales` lists the others as "not shipped". Add a language there once it is mostly translated (about 90 %), as `"draft"`; the language picker labels drafts. Set it to `"reviewed"` once a native speaker has read the whole of it.

Every currently shipped non-English language is a **draft**. They are useful machine-assisted starting points, but they must not be presented as native-reviewed until a native speaker has actually reviewed them. Native-speaker review is the highest-value translation contribution Signet needs right now.

## See Also

- [Contributing](contributing.md): pull requests and conventions
- [User Interface](ui.md#translations): how the app loads languages, right to left, and the pseudo-locale
