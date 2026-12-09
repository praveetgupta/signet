## Summary

<!-- What changed, and why does a user or contributor care? -->

## Verification

<!-- Paste the exact commands you ran and their results. Mark anything not verified. -->

- [ ] `PYTHONPATH=. python -m pytest -q tests` in `engine`
- [ ] `npm run build` in `apps/desktop`
- [ ] `cargo check` in `apps/desktop/src-tauri`

## Sensitive-data review

- [ ] No credentials, private keys, pairing files, session tokens, Apple IDs, or unredacted UDIDs are included.
- [ ] User-facing failure text says what the user can do next.

## Screenshots or recording

<!-- Required for UI changes. -->
