"""User preferences shared by the CLI and desktop shell.

Settings are deliberately small, typed, and local. They live in Signet's per-user
data directory rather than the renderer so the CLI, background refresh, and desktop
app cannot drift into different behavior.
"""

from __future__ import annotations

import json
from typing import Any

from . import paths
from .errors import EngineError

DEFAULTS: dict[str, bool] = {
    "auto_refresh": True,
    "keep_signed": False,
    "prefer_usb": True,
    "redact_diagnostics": True,
}


class SettingsError(EngineError):
    """A preference name or value is not one Signet supports."""


def settings_file() -> paths.Path:
    """The JSON file holding user preferences."""
    return paths.data_dir() / "settings.json"


def _coerce_bool(key: str, value: Any) -> bool:
    if isinstance(value, bool):
        return value
    if isinstance(value, str):
        lowered = value.strip().lower()
        if lowered in {"1", "true", "yes", "on"}:
            return True
        if lowered in {"0", "false", "no", "off"}:
            return False
    raise SettingsError(f"Setting '{key}' must be true or false.")


def load() -> dict[str, bool]:
    """All preferences, with defaults filled and unknown keys ignored."""
    path = settings_file()
    values = dict(DEFAULTS)
    try:
        raw = json.loads(path.read_text(encoding="utf-8")) if path.exists() else {}
    except (OSError, ValueError):
        raw = {}
    if isinstance(raw, dict):
        for key in DEFAULTS:
            if key in raw:
                try:
                    values[key] = _coerce_bool(key, raw[key])
                except SettingsError:
                    pass
    return values


def save(values: dict[str, bool]) -> dict[str, bool]:
    """Persist a complete preference mapping atomically enough for local use."""
    clean = {key: bool(values.get(key, DEFAULTS[key])) for key in DEFAULTS}
    path = settings_file()
    temporary = path.with_suffix(".tmp")
    temporary.write_text(json.dumps(clean, indent=2) + "\n", encoding="utf-8")
    temporary.replace(path)
    return clean


def update(changes: dict[str, Any]) -> dict[str, bool]:
    """Update known boolean preferences and return the complete mapping."""
    unknown = sorted(set(changes) - set(DEFAULTS))
    if unknown:
        raise SettingsError(f"Unknown setting(s): {', '.join(unknown)}.")
    values = load()
    for key, value in changes.items():
        values[key] = _coerce_bool(key, value)
    return save(values)


def parse_assignment(text: str) -> tuple[str, bool]:
    """Parse one ``key=value`` CLI assignment."""
    key, separator, value = text.partition("=")
    if not separator or not key.strip():
        raise SettingsError("Settings must be written as name=true or name=false.")
    key = key.strip().replace("-", "_")
    if key not in DEFAULTS:
        raise SettingsError(f"Unknown setting '{key}'.")
    return key, _coerce_bool(key, value)
