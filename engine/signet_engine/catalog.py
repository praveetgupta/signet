"""Curated open-source apps with official direct IPA downloads.

The catalog never mirrors or redistributes packages. Entries point at the project's
own GitHub release asset, and installation still goes through Signet's normal HTTPS
download, inspection, quota explanation, signing, and device-install pipeline.
"""

from __future__ import annotations

from typing import Any

_ENTRIES: list[dict[str, Any]] = [
    {
        "id": "ish",
        "name": "iSH",
        "tagline": "A Linux shell for your iPhone or iPad.",
        "description": "Run a lightweight Alpine Linux environment locally through iSH's user-space x86 emulator.",
        "repository": "https://github.com/ish-app/ish",
        "url": "https://github.com/ish-app/ish/releases/latest/download/iSH.ipa",
        "caution": "Terminal emulation is intentionally slow compared with native code; that is normal.",
    },
    {
        "id": "utm",
        "name": "UTM",
        "tagline": "Virtual machines and system emulation.",
        "description": "Run desktop operating systems or emulate other CPU architectures using the open-source UTM project.",
        "repository": "https://github.com/utmapp/UTM",
        "url": "https://github.com/utmapp/UTM/releases/latest/download/UTM.ipa",
        "caution": "Large download. Some operating systems and acceleration features need additional device capabilities or setup.",
    },
    {
        "id": "sidestore",
        "name": "SideStore",
        "tagline": "An on-device companion for refreshing supported apps.",
        "description": "SideStore can complement Signet for people who want an on-device refresh workflow after pairing material is configured.",
        "repository": "https://github.com/SideStore/SideStore",
        "url": "https://github.com/SideStore/SideStore/releases/latest/download/SideStore.ipa",
        "caution": "On-device refresh has additional pairing and local-network setup. Signet's Diagnostics screen can create and place pairing material.",
    },
]


def entries() -> list[dict[str, Any]]:
    """Return a defensive copy of the curated catalog."""
    return [dict(item) for item in _ENTRIES]
