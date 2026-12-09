"""Per-user background renewal scheduling.

Signet's in-app refresh is useful only while the window is open. This module installs
a small OS-native per-user scheduler entry that asks the engine to renew apps whose
profiles are close to expiry. It never needs administrator rights: systemd user units
on Linux, a LaunchAgent on macOS, and a per-user Scheduled Task on Windows.
"""

from __future__ import annotations

import os
import plistlib
import shutil
import subprocess
import sys
from pathlib import Path
from typing import Any, Callable

from . import paths

INTERVAL_HOURS = 6
TASK_NAME = "Signet Renewal"
LINUX_SERVICE = "signet-renewal.service"
LINUX_TIMER = "signet-renewal.timer"
MAC_LABEL = "com.signet.renewal"


class AutoRefreshError(Exception):
    """The OS scheduler could not be inspected or changed."""


Runner = Callable[..., subprocess.CompletedProcess[str]]


def _run(command: list[str], timeout: int = 15) -> subprocess.CompletedProcess[str]:
    try:
        return subprocess.run(command, capture_output=True, text=True, timeout=timeout, check=False)
    except (OSError, subprocess.SubprocessError) as exc:
        raise AutoRefreshError(f"Could not run {' '.join(command[:2])}: {exc}") from exc


def engine_command() -> list[str]:
    """The command line that invokes this same engine installation."""
    if getattr(sys, "frozen", False):
        return [sys.executable]
    return [sys.executable, "-m", "signet_engine"]


def refresh_command() -> list[str]:
    return engine_command() + ["refresh", "--within", "2"]


def _systemd_escape(argument: str) -> str:
    if argument and all(character not in argument for character in ' \t"\\'):
        return argument
    return '"' + argument.replace("\\", "\\\\").replace('"', '\\"') + '"'


def _systemd_exec(argv: list[str]) -> str:
    return " ".join(_systemd_escape(argument) for argument in argv)


def _windows_tr(argv: list[str]) -> str:
    return subprocess.list2cmdline(argv)


def _linux_unit_dir() -> Path:
    return Path(os.environ.get("XDG_CONFIG_HOME", Path.home() / ".config")) / "systemd" / "user"


def _linux_paths() -> tuple[Path, Path]:
    directory = _linux_unit_dir()
    return directory / LINUX_SERVICE, directory / LINUX_TIMER


def _mac_plist_path() -> Path:
    return Path.home() / "Library" / "LaunchAgents" / f"{MAC_LABEL}.plist"


def _linux_install(command: list[str]) -> None:
    if shutil.which("systemctl") is None:
        raise AutoRefreshError("systemd is not available on this Linux user session.")
    service_path, timer_path = _linux_paths()
    service_path.parent.mkdir(parents=True, exist_ok=True)
    environment = ""
    if not getattr(sys, "frozen", False):
        engine_root = str(Path(__file__).resolve().parent.parent)
        environment = f"Environment=PYTHONPATH={engine_root}\n"
    service_path.write_text(
        "[Unit]\n"
        "Description=Renew Signet sideloaded apps\n\n"
        "[Service]\n"
        "Type=oneshot\n"
        f"{environment}"
        f"ExecStart={_systemd_exec(command)}\n"
        f"StandardOutput=append:{paths.autorefresh_log()}\n"
        f"StandardError=append:{paths.autorefresh_log()}\n",
        encoding="utf-8",
    )
    timer_path.write_text(
        "[Unit]\n"
        "Description=Run Signet renewal periodically\n\n"
        "[Timer]\n"
        f"OnUnitActiveSec={INTERVAL_HOURS}h\n"
        f"OnBootSec={INTERVAL_HOURS}h\n"
        "Persistent=true\n\n"
        "[Install]\n"
        "WantedBy=timers.target\n",
        encoding="utf-8",
    )
    for invocation in (["systemctl", "--user", "daemon-reload"], ["systemctl", "--user", "enable", "--now", LINUX_TIMER]):
        result = _run(invocation)
        if result.returncode != 0:
            raise AutoRefreshError((result.stderr or result.stdout or "systemd refused the renewal timer.").strip())


def _linux_disable() -> None:
    service_path, timer_path = _linux_paths()
    if shutil.which("systemctl") is not None:
        _run(["systemctl", "--user", "disable", "--now", LINUX_TIMER])
    for path in (service_path, timer_path):
        try:
            path.unlink()
        except FileNotFoundError:
            pass
    if shutil.which("systemctl") is not None:
        _run(["systemctl", "--user", "daemon-reload"])


def _mac_install(command: list[str]) -> None:
    plist_path = _mac_plist_path()
    plist_path.parent.mkdir(parents=True, exist_ok=True)
    document = {
        "Label": MAC_LABEL,
        "ProgramArguments": command,
        "StartInterval": INTERVAL_HOURS * 60 * 60,
        "RunAtLoad": False,
        "StandardOutPath": str(paths.autorefresh_log()),
        "StandardErrorPath": str(paths.autorefresh_log()),
    }
    if not getattr(sys, "frozen", False):
        document["EnvironmentVariables"] = {"PYTHONPATH": str(Path(__file__).resolve().parent.parent)}
    plist_path.write_bytes(plistlib.dumps(document))
    _run(["launchctl", "unload", str(plist_path)])
    result = _run(["launchctl", "load", str(plist_path)])
    if result.returncode != 0:
        raise AutoRefreshError((result.stderr or result.stdout or "launchd refused the renewal agent.").strip())


def _mac_disable() -> None:
    plist_path = _mac_plist_path()
    if plist_path.exists():
        _run(["launchctl", "unload", str(plist_path)])
    try:
        plist_path.unlink()
    except FileNotFoundError:
        pass


def _windows_install(command: list[str]) -> None:
    result = _run([
        "schtasks",
        "/Create",
        "/TN",
        TASK_NAME,
        "/SC",
        "HOURLY",
        "/MO",
        str(INTERVAL_HOURS),
        "/TR",
        _windows_tr(command),
        "/F",
    ])
    if result.returncode != 0:
        raise AutoRefreshError((result.stderr or result.stdout or "Windows refused the renewal task.").strip())


def _windows_disable() -> None:
    result = _run(["schtasks", "/Delete", "/TN", TASK_NAME, "/F"])
    if result.returncode != 0 and "cannot find" not in (result.stderr + result.stdout).lower():
        raise AutoRefreshError((result.stderr or result.stdout or "Windows refused to remove the renewal task.").strip())


def _platform() -> str:
    if os.name == "nt":
        return "windows"
    if sys.platform == "darwin":
        return "macos"
    if sys.platform.startswith("linux"):
        return "linux"
    return "unsupported"


def enable() -> dict[str, Any]:
    platform = _platform()
    command = refresh_command()
    if platform == "linux":
        _linux_install(command)
    elif platform == "macos":
        _mac_install(command)
    elif platform == "windows":
        _windows_install(command)
    else:
        raise AutoRefreshError("This platform does not have a supported per-user scheduler yet.")
    return {"enabled": True, "platform": platform, "command": command, "detail": f"Runs every {INTERVAL_HOURS} hours in the background."}


def disable() -> dict[str, Any]:
    platform = _platform()
    if platform == "linux":
        _linux_disable()
    elif platform == "macos":
        _mac_disable()
    elif platform == "windows":
        _windows_disable()
    return {"enabled": False, "platform": platform, "detail": "Background renewal is off."}


def status() -> dict[str, Any]:
    platform = _platform()
    if platform == "linux":
        service_path, timer_path = _linux_paths()
        installed = service_path.exists() and timer_path.exists()
        enabled = False
        detail = "Not installed."
        if installed and shutil.which("systemctl") is not None:
            result = _run(["systemctl", "--user", "is-enabled", LINUX_TIMER])
            enabled = result.returncode == 0 and result.stdout.strip() == "enabled"
            detail = "systemd user timer is installed." if enabled else "systemd user unit exists but is not enabled."
        return {"supported": True, "platform": platform, "installed": installed, "enabled": enabled, "detail": detail}
    if platform == "macos":
        installed = _mac_plist_path().exists()
        return {"supported": True, "platform": platform, "installed": installed, "enabled": installed, "detail": "launchd agent is installed." if installed else "Not installed."}
    if platform == "windows":
        if shutil.which("schtasks") is None:
            return {"supported": False, "platform": platform, "installed": False, "enabled": False, "detail": "Windows Task Scheduler is unavailable."}
        result = _run(["schtasks", "/Query", "/TN", TASK_NAME])
        installed = result.returncode == 0
        return {"supported": True, "platform": platform, "installed": installed, "enabled": installed, "detail": "Scheduled task is installed." if installed else "Not installed."}
    return {"supported": False, "platform": platform, "installed": False, "enabled": False, "detail": "Unsupported platform."}
