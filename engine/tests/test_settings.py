import json

import pytest

from signet_engine import settings
from signet_engine.errors import EngineError
from signet_engine import __main__ as cli


def test_defaults_are_complete_without_a_file(tmp_path, monkeypatch):
    monkeypatch.setattr(settings, "settings_file", lambda: tmp_path / "settings.json")
    assert settings.load() == settings.DEFAULTS


def test_update_round_trips_a_boolean(tmp_path, monkeypatch):
    monkeypatch.setattr(settings, "settings_file", lambda: tmp_path / "settings.json")
    result = settings.update({"keep_signed": True})
    assert result["keep_signed"] is True
    assert json.loads((tmp_path / "settings.json").read_text())["keep_signed"] is True
    assert settings.load()["keep_signed"] is True


def test_unknown_settings_are_refused(tmp_path, monkeypatch):
    monkeypatch.setattr(settings, "settings_file", lambda: tmp_path / "settings.json")
    with pytest.raises(EngineError, match="Unknown setting"):
        settings.update({"telemetry": True})


def test_parse_assignment_accepts_hyphenated_cli_names():
    assert settings.parse_assignment("auto-refresh=false") == ("auto_refresh", False)


def test_cli_settings_json(tmp_path, monkeypatch, capsys):
    monkeypatch.setattr(settings, "settings_file", lambda: tmp_path / "settings.json")
    assert cli.main(["settings", "--set", "prefer-usb=false", "--json"]) == 0
    assert json.loads(capsys.readouterr().out)["prefer_usb"] is False


def test_settings_error_is_an_engine_error():
    assert issubclass(settings.SettingsError, EngineError)
