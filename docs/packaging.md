# Packaging and releases

Signet's desktop app must not require users to install Python or understand the engine. Release builds therefore carry a frozen engine beside the Tauri executable.

## Layout

```text
engine/signet-engine.spec             PyInstaller build specification
engine/signet_engine_entry.py         frozen executable entrypoint
engine/scripts/prepare_sidecar.py     copies the frozen engine into Tauri's sidecar layout
apps/desktop/src-tauri/binaries/      generated target-triple sidecars (never committed)
```

At runtime the shell resolves the engine in this order:

1. `SIGNET_ENGINE_BIN` — explicit development/debug override;
2. `SIGNET_ENGINE_PYTHON` plus the source checkout — explicit development interpreter;
3. `python`/`python3` plus the source checkout when that source tree exists — normal development build;
4. `signet-engine` beside the desktop executable — normal packaged build;
5. `python`/`python3` as a last-resort fallback.

## Local Linux verification

```bash
cd engine
python -m pip install -r requirements.txt pyinstaller
PYTHONPATH=. python -m PyInstaller --clean --noconfirm signet-engine.spec
./dist/signet-engine version --json

cd ..
python engine/scripts/prepare_sidecar.py
cd apps/desktop
npm ci
npm run dist
```

The Debian package should contain both `usr/bin/signet-desktop` and `usr/bin/signet-engine`. The engine binary is large because it carries Python and the protocol dependencies; that is preferable to asking users to assemble a runtime themselves.

## Release workflow

A tag matching `v*` builds the frozen engine and desktop bundles on Linux, Windows, and macOS, uploads the artifacts, and creates a GitHub release. Releases are not yet signed or notarized; that is explicit roadmap work rather than a hidden assumption.

## Safety requirements

- Do not commit generated binaries, installer artifacts, signing certificates, or update keys.
- Do not redistribute Apple proprietary components in any bundle.
- Installer download and execution must remain verification-first, as documented in `docs/windows.md`.
- Release notes must distinguish unit-tested, simulated, and real-device-verified behavior.
