"""Manual release update checks.

Signet does not auto-update or phone home. This module exists only for an explicit
user action, returns release metadata, and never downloads or installs anything by
itself.
"""

from __future__ import annotations

import re
from typing import Any

import requests

from . import __version__
from .errors import EngineError

RELEASES_API = "https://api.github.com/repos/praveetgupta/signet/releases/latest"
_RELEASE_PAGE = "https://github.com/praveetgupta/signet/releases"


def _version_parts(version: str) -> tuple[int, ...]:
    match = re.match(r"^v?(\d+(?:\.\d+){0,3})", version.strip())
    if not match:
        return (0,)
    return tuple(int(part) for part in match.group(1).split("."))


def newer_version(latest: str, current: str) -> bool:
    """Whether ``latest`` is a newer dotted numeric release than ``current``."""
    left = list(_version_parts(latest))
    right = list(_version_parts(current))
    size = max(len(left), len(right))
    left.extend([0] * (size - len(left)))
    right.extend([0] * (size - len(right)))
    return tuple(left) > tuple(right)


def check_for_update(current: str = __version__) -> dict[str, Any]:
    """Ask GitHub for the latest public Signet release.

    Explicitly manual: calling this is the only time Signet contacts GitHub for
    update metadata. Network or API failures are surfaced as honest errors rather
    than pretending the user is current.
    """
    try:
        response = requests.get(
            RELEASES_API,
            timeout=15,
            headers={"Accept": "application/vnd.github+json", "User-Agent": "Signet update check"},
        )
    except requests.RequestException as exc:
        raise EngineError(f"Could not reach GitHub to check for updates: {exc}") from exc

    if response.status_code == 404:
        return {
            "checked": True,
            "current": current,
            "latest": None,
            "update_available": False,
            "url": _RELEASE_PAGE,
            "detail": "No public release has been published yet.",
        }
    if response.status_code != 200:
        raise EngineError(f"GitHub returned HTTP {response.status_code} while checking for updates.")

    try:
        release = response.json()
        latest = str(release.get("tag_name") or "").lstrip("v")
    except (TypeError, ValueError) as exc:
        raise EngineError("GitHub returned an unreadable update response.") from exc
    if not latest:
        raise EngineError("GitHub returned an update response without a release version.")

    available = newer_version(latest, current)
    return {
        "checked": True,
        "current": current,
        "latest": latest,
        "update_available": available,
        "url": release.get("html_url") or _RELEASE_PAGE,
        "name": release.get("name") or f"Signet {latest}",
        "published_at": release.get("published_at"),
        "detail": "A new Signet release is available." if available else "Signet is up to date.",
    }
