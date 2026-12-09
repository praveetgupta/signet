"""Sensitive application data must not depend on a lucky umask."""

import os
import stat

import pytest

from signet_engine import paths


@pytest.mark.skipif(os.name == "nt", reason="POSIX mode bits do not model Windows ACLs")
def test_data_directories_are_owner_only(isolated_data):
    root = paths.data_dir()
    session = paths.session_dir()
    signing = paths.signing_dir()

    for path in (root, session, signing):
        mode = stat.S_IMODE(path.stat().st_mode)
        assert mode & 0o077 == 0
        assert mode & 0o700 == 0o700
