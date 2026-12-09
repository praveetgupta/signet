from __future__ import annotations

import subprocess
import sys

import pytest

from signet_engine import autorefresh


def completed(returncode=0, stdout="", stderr=""):
    return subprocess.CompletedProcess(["test"], returncode, stdout, stderr)


def test_engine_command_uses_module_form_from_source():
    assert autorefresh.engine_command() == [sys.executable, "-m", "signet_engine"]
    assert autorefresh.refresh_command()[-3:] == ["refresh", "--within", "2"]


def test_frozen_engine_command_uses_the_sidecar(monkeypatch):
    monkeypatch.setattr(autorefresh.sys, "frozen", True, raising=False)
    monkeypatch.setattr(autorefresh.sys, "executable", "/opt/Signet/signet-engine")
    assert autorefresh.refresh_command() == ["/opt/Signet/signet-engine", "refresh", "--within", "2"]


def test_linux_install_writes_user_units_and_enables_timer(monkeypatch, tmp_path):
    monkeypatch.setenv("XDG_CONFIG_HOME", str(tmp_path))
    monkeypatch.setattr(autorefresh.shutil, "which", lambda name: "/bin/systemctl" if name == "systemctl" else None)
    calls = []

    def fake_run(command, timeout=15):
        calls.append(command)
        return completed()

    monkeypatch.setattr(autorefresh, "_run", fake_run)
    autorefresh._linux_install(["/opt/Signet/signet-engine", "refresh", "--within", "2"])

    service = tmp_path / "systemd" / "user" / autorefresh.LINUX_SERVICE
    timer = tmp_path / "systemd" / "user" / autorefresh.LINUX_TIMER
    assert service.exists()
    assert timer.exists()
    text = service.read_text()
    assert "Type=oneshot" in text
    assert "signet-engine" in text
    assert "refresh" in text
    assert "OnUnitActiveSec=6h" in timer.read_text()
    assert calls == [
        ["systemctl", "--user", "daemon-reload"],
        ["systemctl", "--user", "enable", "--now", autorefresh.LINUX_TIMER],
    ]


def test_linux_install_surfaces_systemd_failure(monkeypatch, tmp_path):
    monkeypatch.setenv("XDG_CONFIG_HOME", str(tmp_path))
    monkeypatch.setattr(autorefresh.shutil, "which", lambda name: "/bin/systemctl")
    monkeypatch.setattr(autorefresh, "_run", lambda command, timeout=15: completed(1, stderr="no user bus"))

    with pytest.raises(autorefresh.AutoRefreshError, match="no user bus"):
        autorefresh._linux_install(["/bin/signet-engine", "refresh"])


def test_linux_status_reports_installed_state(monkeypatch, tmp_path):
    monkeypatch.setattr(autorefresh.sys, "platform", "linux")
    monkeypatch.setattr(autorefresh.os, "name", "posix")
    monkeypatch.setenv("XDG_CONFIG_HOME", str(tmp_path))
    service, timer = autorefresh._linux_paths()
    assert autorefresh.status()["installed"] is False
    service.parent.mkdir(parents=True)
    service.write_text("service")
    timer.write_text("timer")
    monkeypatch.setattr(autorefresh.shutil, "which", lambda name: "/bin/systemctl")
    monkeypatch.setattr(autorefresh, "_run", lambda command, timeout=15: completed(0, stdout="enabled\n"))

    report = autorefresh.status()
    assert report["installed"] is True
    assert report["enabled"] is True
    assert report["platform"] == "linux"


def test_unsupported_platform_is_an_honest_error(monkeypatch):
    monkeypatch.setattr(autorefresh.sys, "platform", "freebsd")
    monkeypatch.setattr(autorefresh.os, "name", "posix")
    with pytest.raises(autorefresh.AutoRefreshError, match="supported per-user scheduler"):
        autorefresh.enable()


def test_windows_task_command_quotes_paths():
    rendered = autorefresh._windows_tr(["C:\\Program Files\\Signet\\signet-engine.exe", "refresh"])
    assert '"C:\\Program Files\\Signet\\signet-engine.exe"' in rendered
    assert rendered.endswith("refresh")
