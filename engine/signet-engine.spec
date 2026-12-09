# PyInstaller specification for the standalone engine used by packaged desktop builds.

from pathlib import Path

ROOT = Path(SPECPATH).resolve()
PACKAGE = ROOT / "signet_engine"

block_cipher = None

a = Analysis(
    [str(ROOT / "signet_engine_entry.py")],
    pathex=[str(ROOT)],
    binaries=[],
    datas=[
        (str(PACKAGE / "certs" / "apple_gsa_ca.pem"), "signet_engine/certs"),
        (str(PACKAGE / "vendor"), "signet_engine/vendor"),
    ],
    hiddenimports=[
        "wsproto",
        "pymobiledevice3",
        "pymobiledevice3.services.installation_proxy",
        "pymobiledevice3.services.afc",
        "pymobiledevice3.services.springboard",
        # keyring discovers platform backends dynamically; frozen builds must carry them explicitly.
        "keyring.backends.SecretService",
        "keyring.backends.Windows",
        "keyring.backends.libsecret",
        "keyring.backends.macOS",
    ],
    hookspath=[],
    hooksconfig={},
    runtime_hooks=[],
    excludes=[],
    win_no_prefer_redirects=False,
    win_private_assemblies=False,
    cipher=block_cipher,
    noarchive=False,
)
pyz = PYZ(a.pure, a.zipped_data, cipher=block_cipher)

exe = EXE(
    pyz,
    a.scripts,
    a.binaries,
    a.zipfiles,
    a.datas,
    [],
    name="signet-engine",
    debug=False,
    bootloader_ignore_signals=False,
    strip=False,
    upx=False,
    console=True,
    disable_windowed_traceback=False,
    target_arch=None,
    codesign_identity=None,
    entitlements_file=None,
)
