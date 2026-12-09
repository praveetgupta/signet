"""Filesystem locations for Signet's cached state.

All mutable, machine-specific data (anisette provisioning, Apple session, signing
material) lives under a single per-user data directory so it is easy to find,
back up, or wipe. Nothing here is ever committed to source control.
"""

from __future__ import annotations

import hashlib
import os
import sys
from pathlib import Path

APP_NAME = "Signet"


def _chmod_private(path: Path) -> None:
    """Restrict a Signet data directory to its owner on POSIX platforms.

    The data root contains Apple sessions, signing keys, pairing material, and the
    sideload registry. Depending on the user's umask is not good enough for that
    material; a multi-user machine must not expose it to other local users.
    """
    if os.name == "nt":
        return
    try:
        path.chmod(0o700)
    except OSError:
        pass


def resource_dir() -> Path:
    """Directory of bundled package resources (certs, vendored zsign).

    Works both from source and from the shipped portable-Python build, and still
    honours ``sys._MEIPASS`` so a frozen build would resolve too.
    """
    if getattr(sys, "frozen", False):
        base = getattr(sys, "_MEIPASS", None)
        if base:
            return Path(base) / "signet_engine"
    return Path(__file__).parent


def _data_base(platform: str, os_name: str) -> str:
    """The platform's per-user data root, before the Signet folder is appended."""
    override = os.environ.get("LOCALAPPDATA")
    if override:
        return override
    home = os.path.expanduser("~")
    if platform == "darwin":
        return os.path.join(home, "Library", "Application Support")
    if os_name == "nt":
        return os.path.join(home, "AppData", "Local")
    return os.environ.get("XDG_DATA_HOME") or os.path.join(home, ".local", "share")


def data_dir() -> Path:
    """Per-user application data directory (created if missing).

    ``LOCALAPPDATA`` remains an escape hatch and is what the test-suite uses. Real
    macOS users get Application Support, Windows users get AppData/Local, and Linux
    users get XDG data rather than a macOS or Windows convention leaking across.
    """
    path = Path(_data_base(sys.platform, os.name)) / APP_NAME
    path.mkdir(parents=True, exist_ok=True)
    _chmod_private(path)
    return path


def anisette_dir() -> Path:
    """Directory holding the cached anisette libraries + provisioning state."""
    path = data_dir() / "anisette"
    path.mkdir(parents=True, exist_ok=True)
    _chmod_private(path)
    return path


def anisette_state_file() -> Path:
    """Combined anisette state (portable libs + provisioning) as one file."""
    return anisette_dir() / "anisette.bin"


def session_dir() -> Path:
    """Directory holding the Apple account session + pending 2FA state."""
    path = data_dir() / "session"
    path.mkdir(parents=True, exist_ok=True)
    _chmod_private(path)
    return path


def pending_2fa_file() -> Path:
    """Transient state between triggering and submitting a 2FA code."""
    return session_dir() / "pending.json"


def accounts_dir() -> Path:
    """One file per signed-in Apple ID. Never committed."""
    path = session_dir() / "accounts"
    path.mkdir(parents=True, exist_ok=True)
    _chmod_private(path)
    return path


def account_slug(email: str) -> str:
    """A stable, filesystem-safe name for an account's file.

    Hashed rather than sanitised so no address can collide with another, and so an
    email never appears in a filename — the directory listing of someone's profile
    is not a good place to publish which Apple IDs they use.
    """
    return hashlib.sha256(email.strip().lower().encode("utf-8")).hexdigest()[:16]


def account_file(email: str) -> Path:
    """Authenticated GSA session for one Apple ID (adsid + tokens)."""
    return accounts_dir() / f"{account_slug(email)}.json"


def active_account_file() -> Path:
    """Which of the signed-in accounts commands act on by default."""
    return session_dir() / "active.json"


def legacy_account_file() -> Path:
    """Where the single-account builds kept their one session.

    Read once and migrated; upgrading must not sign anybody out.
    """
    return session_dir() / "account.json"


def signing_dir(account_slug_: str | None = None) -> Path:
    """Signing material (private key, cert, profile, p12).

    Kept per account once one is known, because the material is meaningless
    outside the team that issued it. Sharing one directory between accounts let a
    cached bundle from one Apple ID be read while another was signed in — pointing
    at an App ID on a team the current session cannot even see.
    """
    path = data_dir() / "signing"
    if account_slug_:
        path = path / account_slug_
    path.mkdir(parents=True, exist_ok=True)
    _chmod_private(path)
    return path


def signed_dir() -> Path:
    """Directory holding signed IPAs the user asked to keep (plus sign-time scratch)."""
    path = data_dir() / "signed"
    path.mkdir(parents=True, exist_ok=True)
    _chmod_private(path)
    return path


def installs_file() -> Path:
    """Registry of apps this machine has sideloaded (for expiry + auto-refresh)."""
    return data_dir() / "sideloads.json"


def tweaks_dir() -> Path:
    """Cache of dylibs extracted from .deb tweak packages, ready to inject."""
    path = data_dir() / "tweaks"
    path.mkdir(parents=True, exist_ok=True)
    _chmod_private(path)
    return path


def downloads_dir() -> Path:
    """Directory holding third-party installers the engine fetches for the user.

    Currently only Apple's iTunes installer, which is ~200MB and is downloaded at
    most once. Kept out of the folders above so a user clearing space can tell the
    difference between a redistributable and Signet's own state.
    """
    path = data_dir() / "downloads"
    path.mkdir(parents=True, exist_ok=True)
    _chmod_private(path)
    return path


def autorefresh_log() -> Path:
    """Log written by the scheduled background auto-refresh runs."""
    return data_dir() / "autorefresh.log"
