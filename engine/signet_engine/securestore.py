"""OS credential-store integration for authentication tokens.

The store is deliberately small and honest: when the platform provides a usable
keychain/credential manager, account tokens move there; when it does not, callers
fall back to Signet's owner-only data directory instead of pretending the secret
is protected.
"""

from __future__ import annotations

import json
import os
import sys
from typing import Any

from . import paths

_SERVICE = "Signet Apple account"
_BACKEND: Any | None = None
_BACKEND_CHECKED = False


def _backend() -> Any | None:
    global _BACKEND, _BACKEND_CHECKED
    if _BACKEND_CHECKED and _BACKEND is not None:
        return _BACKEND
    # Do not cache failure forever: a Linux keyring can be unlocked after Signet starts.
    _BACKEND_CHECKED = True
    if os.environ.get("SIGNET_DISABLE_KEYCHAIN") == "1":
        _BACKEND = None
        return None
    try:
        import keyring
        from keyring.errors import KeyringError

        backend = keyring.get_keyring()
        name = backend.__class__.__name__.lower()
        if "fail" in name or "null" in name or "chainerbackend" in name and not getattr(backend, "backends", None):
            _BACKEND = None
        else:
            # Probe cheaply enough to avoid treating a merely importable backend as usable.
            probe = f"signet-probe-{sys.platform}"
            try:
                backend.get_password(_SERVICE, probe)
                _BACKEND = backend
            except Exception:
                _BACKEND = None
    except Exception:
        _BACKEND = None
    return _BACKEND


def available() -> bool:
    """Whether a real OS credential store is usable right now."""
    return _backend() is not None


def backend_name() -> str:
    backend = _backend()
    if backend is None:
        return "unavailable"
    return backend.__class__.__name__


def _username(kind: str, email: str) -> str:
    return f"{kind}-{paths.account_slug(email)}"


def write_account_session(email: str, payload: dict[str, Any]) -> None:
    """Write one account's secret session fields to the OS credential store."""
    backend = _backend()
    if backend is None:
        raise RuntimeError("OS credential store is unavailable")
    backend.set_password(_SERVICE, _username("session", email), json.dumps(payload))


def read_account_session(email: str) -> dict[str, Any] | None:
    backend = _backend()
    if backend is None:
        return None
    try:
        raw = backend.get_password(_SERVICE, _username("session", email))
    except Exception:
        return None
    if not raw:
        return None
    try:
        payload = json.loads(raw)
    except ValueError:
        return None
    return payload if isinstance(payload, dict) else None


def delete_account_session(email: str) -> None:
    backend = _backend()
    if backend is None:
        return
    try:
        backend.delete_password(_SERVICE, _username("session", email))
    except Exception:
        # Deleting a nonexistent item is backend-specific; logout should still remove
        # the metadata file even when the platform store has already forgotten it.
        pass


def write_signing_material(account_slug: str, payload: dict[str, Any]) -> None:
    """Write signing secrets for one account to the OS credential store."""
    backend = _backend()
    if backend is None:
        raise RuntimeError("OS credential store is unavailable")
    backend.set_password(_SERVICE, _username("signing", account_slug), json.dumps(payload))


def read_signing_material(account_slug: str) -> dict[str, Any] | None:
    backend = _backend()
    if backend is None:
        return None
    try:
        raw = backend.get_password(_SERVICE, _username("signing", account_slug))
    except Exception:
        return None
    if not raw:
        return None
    try:
        payload = json.loads(raw)
    except ValueError:
        return None
    return payload if isinstance(payload, dict) else None


def delete_signing_material(account_slug: str) -> None:
    backend = _backend()
    if backend is None:
        return
    try:
        backend.delete_password(_SERVICE, _username("signing", account_slug))
    except Exception:
        pass
