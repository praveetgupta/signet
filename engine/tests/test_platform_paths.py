import os

from signet_engine import paths


def test_macos_data_dir_uses_application_support(monkeypatch, tmp_path):
    monkeypatch.delenv("LOCALAPPDATA", raising=False)
    monkeypatch.setenv("HOME", str(tmp_path))

    base = paths._data_base("darwin", "posix")

    assert base == os.path.join(str(tmp_path), "Library", "Application Support")


def test_linux_data_dir_uses_xdg_when_present(monkeypatch, tmp_path):
    monkeypatch.delenv("LOCALAPPDATA", raising=False)
    monkeypatch.setenv("XDG_DATA_HOME", str(tmp_path / "xdg"))

    assert paths._data_base("linux", "posix") == str(tmp_path / "xdg")


def test_windows_data_dir_falls_back_to_appdata(monkeypatch, tmp_path):
    monkeypatch.delenv("LOCALAPPDATA", raising=False)
    monkeypatch.setenv("HOME", str(tmp_path))

    assert paths._data_base("win32", "nt") == os.path.join(str(tmp_path), "AppData", "Local")
