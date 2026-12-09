from urllib.parse import urlparse

from signet_engine import catalog


def test_catalog_entries_are_unique_and_official_https_links():
    entries = catalog.entries()
    assert len(entries) >= 3
    ids = {entry["id"] for entry in entries}
    assert len(ids) == len(entries)
    for entry in entries:
        assert urlparse(entry["url"]).scheme == "https"
        assert urlparse(entry["repository"]).scheme == "https"
        assert "github.com" in urlparse(entry["url"]).netloc
        assert entry["url"].endswith(".ipa")
        assert entry["name"] and entry["description"] and entry["caution"]


def test_catalog_entries_are_defensive_copies():
    first = catalog.entries()[0]
    first["name"] = "mutated"
    assert catalog.entries()[0]["name"] != "mutated"
