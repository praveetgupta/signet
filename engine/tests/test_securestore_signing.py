import json

from signet_engine import gsa, paths, provision


def install_fake_signing_store(monkeypatch):
    store = {}
    monkeypatch.setattr(provision.securestore, "available", lambda: True)
    monkeypatch.setattr(provision.securestore, "write_signing_material", lambda slug, payload: store.__setitem__(slug, dict(payload)))
    monkeypatch.setattr(provision.securestore, "read_signing_material", lambda slug: store.get(slug))
    return store


def test_certificate_key_moves_to_os_store_and_reads_back(monkeypatch):
    store = install_fake_signing_store(monkeypatch)
    slug = "account-slug"

    provision._write_certificate_cache(slug, {"serial": "SER", "key_pem": "private-key", "cert_der": "der"})

    public = json.loads(provision._certificate_cache_path(slug).read_text())
    assert public["secret_store"] == "os-keychain"
    assert "key_pem" not in public
    assert store[slug]["key_pem"] == "private-key"
    assert store[slug]["p12_password"]
    assert provision._read_certificate_cache(slug)["key_pem"] == "private-key"


def test_certificate_write_preserves_existing_random_p12_password(monkeypatch):
    store = install_fake_signing_store(monkeypatch)
    slug = "account-slug"
    store[slug] = {"p12_password": "random-password"}

    provision._write_certificate_cache(slug, {"serial": "SER", "key_pem": "private-key", "cert_der": "der"})

    assert store[slug]["p12_password"] == "random-password"


def test_load_bundle_injects_keychain_p12_password_without_persisting_it(monkeypatch):
    store = install_fake_signing_store(monkeypatch)
    email = "person@example.com"
    slug = paths.account_slug(email)
    store[slug] = {"p12_password": "random-password"}
    monkeypatch.setattr(gsa, "load_session", lambda: {"email": email, "adsid": "a", "auth_token": "t"})
    bundle_path = paths.signing_dir(slug) / provision._BUNDLE_CACHE
    bundle_path.write_text(json.dumps({"team_id": "TEAM", "p12_protection": "os-keychain", "p12_path": "identity.p12"}))

    bundle = provision.load_bundle()

    assert bundle["p12_password"] == "random-password"
    persisted = json.loads(bundle_path.read_text())
    assert "p12_password" not in persisted


def test_keychain_backed_certificate_cache_migrates_plaintext_key(monkeypatch):
    store = install_fake_signing_store(monkeypatch)
    slug = "account-slug"
    provision._certificate_cache_path(slug).write_text(json.dumps({"serial": "SER", "key_pem": "private-key", "cert_der": "der"}))

    cached = provision._read_certificate_cache(slug)

    assert cached["key_pem"] == "private-key"
    public = json.loads(provision._certificate_cache_path(slug).read_text())
    assert "key_pem" not in public
    assert store[slug]["key_pem"] == "private-key"
