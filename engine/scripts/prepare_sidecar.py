#!/usr/bin/env python3
"""Copy the frozen engine into Tauri's target-triple sidecar layout."""

from __future__ import annotations

import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
ENGINE_DIST = ROOT / "engine" / "dist"
BINARY_DIR = ROOT / "apps" / "desktop" / "src-tauri" / "binaries"


def target_triple() -> str:
    output = subprocess.check_output(["rustc", "-vV"], text=True)
    for line in output.splitlines():
        if line.startswith("host: "):
            return line.removeprefix("host: ").strip()
    raise RuntimeError("rustc -vV did not report a host triple")


def main() -> int:
    suffix = ".exe" if sys.platform == "win32" else ""
    source = ENGINE_DIST / f"signet-engine{suffix}"
    if not source.exists():
        raise SystemExit(f"standalone engine missing: {source}")
    triple = target_triple()
    BINARY_DIR.mkdir(parents=True, exist_ok=True)
    destination = BINARY_DIR / f"signet-engine-{triple}{suffix}"
    shutil.copy2(source, destination)
    print(f"prepared {destination}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
