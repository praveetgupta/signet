import json

from signet_engine import gsa, paths


def install_fake_store(monkeypatch):
    store = {}
    monkeypatch.setattr(gsa.securestore, "available", lambda: True)
    monkeypatch.setattr(gsa.securestore, "write_account_session", lambda email, payload: store.__setitem__(email, dict(payload)))
    monkeypatch.setattr(gsa.securestore, "read_account_session", lambda email: store.get(email))
    monkeypatch.setattr(gsa.securestore, "delete_account_session", lambda email: store.pop(email, None))
    return store


def test_account_tokens_move_to_os_store_when_available(monkeypatch, tmp_path):
    monkeypatch.setenv("LOCALAPPDATA", str(tmp_path))
    store = install_fake_store(monkeypatch)

    gsa._save_account("person@example.com", {"adsid": "secret-adsid", "GsIdmsToken": "secret-idms"}, {"token": "secret-token", "expiry": "later"})

    public = json.loads(paths.account_file("person@example.com").read_text())
    assert public["secret_store"] == "os-keychain"
    assert "secret-adsid" not in public.values()
    assert "secret-idms" not in public.values()
    assert "secret-token" not in public.values()
    assert store["person@example.com"]["auth_token"] == "secret-token"
    assert gsa.load_session("person@example.com")["auth_token"] == "secret-token"


def test_plaintext_session_is_migrated_without_losing_tokens(monkeypatch, tmp_path):
    monkeypatch.setenv("LOCALAPPDATA", str(tmp_path))
    store = install_fake_store(monkeypatch)
    email = "legacy@example.com"
    path = paths.account_file(email)
    path.write_text(json.dumps({"email": email, "adsid": "legacy-secret", "auth_token": "legacy-token"}))

    session = gsa.load_session(email)

    assert session["auth_token"] == "legacy-token"
    public = json.loads(path.read_text())
    assert public["secret_store"] == "os-keychain"
    assert store[email]["adsid"] == "legacy-secret"


def test_remember_team_preserves_keychain_backed_session(monkeypatch, tmp_path):
    monkeypatch.setenv("LOCALAPPDATA", str(tmp_path))
    store = install_fake_store(monkeypatch)
    email = "team@example.com"
    gsa._save_account(email, {"adsid": "secret-adsid", "GsIdmsToken": "idms"}, {"token": "secret-token", "expiry": "later"})

    gsa.remember_team(email, "TEAM123")

    public = json.loads(paths.account_file(email).read_text())
    assert public["team_id"] == "TEAM123"
    assert public["secret_store"] == "os-keychain"
    assert gsa.load_session(email)["auth_token"] == "secret-token"
    assert store[email]["auth_token"] == "secret-token"


def test_public_status_and_account_listing_do_not_expose_adsid(monkeypatch, tmp_path):
    monkeypatch.setenv("LOCALAPPDATA", str(tmp_path))
    install_fake_store(monkeypatch)
    gsa._save_account("private@example.com", {"adsid": "never-public", "GsIdmsToken": "idms"}, {"token": "token", "expiry": "later"})

    assert "never-public" not in json.dumps(gsa.status())
    assert "never-public" not in json.dumps(gsa.accounts())
