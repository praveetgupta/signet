# Contributing to Signet

Signet is a trust-sensitive tool. Contributions are judged not only by whether they work, but by whether a user can understand what happened when something fails.

## Ground rules

- Do not commit credentials, private keys, pairing files, session tokens, Apple IDs, or device UDIDs.
- Do not bypass Apple provisioning limits, abuse enterprise certificates, decrypt App Store DRM, or redistribute Apple proprietary binaries.
- Prefer small, focused pull requests that preserve the engine/UI separation.
- User-facing errors should say what can be fixed, not merely what failed.
- Keep licenses and attribution intact. Signet is GPL-3.0-or-later; copied third-party code must be license-compatible and attributed.

## Development setup

```bash
cd engine
python3 -m venv .venv
. .venv/bin/activate
pip install -r requirements.txt pytest

cd ../apps/desktop
npm install
SIGNET_ENGINE_PYTHON=../../engine/.venv/bin/python npm run dev
```

On Windows use `py -3 -m venv .venv` and point `SIGNET_ENGINE_PYTHON` at `.venv\Scripts\python.exe`.

## Checks expected before review

```bash
cd engine
PYTHONPATH=. python -m pytest -q tests

cd ../apps/desktop
npm run build

cd src-tauri
cargo fmt --check
cargo check
cargo clippy -- -D warnings
```

UI changes should include a screenshot or short recording. Device-flow changes should state exactly what was verified and what was not; never imply a physical-device test that did not happen.

## Architecture expectations

- The desktop shell must not implement Apple or device protocol logic directly.
- The engine must stay scriptable through its CLI/JSON protocol.
- Credentials belong in the engine boundary and the per-user data directory, never in renderer state beyond the lifetime of the sign-in form.
- Every asynchronous operation needs cancellation or an honest explanation of why cancellation is unsafe.
