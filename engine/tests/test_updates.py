import requests

from signet_engine import updates


class Response:
    def __init__(self, status, payload):
        self.status_code = status
        self._payload = payload

    def json(self):
        return self._payload


def test_update_check_reports_a_newer_release(monkeypatch):
    monkeypatch.setattr(
        requests,
        "get",
        lambda *args, **kwargs: Response(200, {"tag_name": "v0.2.0", "html_url": "https://example.test/release", "name": "Signet 0.2.0"}),
    )

    result = updates.check_for_update("0.1.0")

    assert result["update_available"] is True
    assert result["latest"] == "0.2.0"


def test_update_check_treats_equal_versions_as_current(monkeypatch):
    monkeypatch.setattr(requests, "get", lambda *args, **kwargs: Response(200, {"tag_name": "v0.1.0"}))

    assert updates.check_for_update("0.1.0")["update_available"] is False


def test_update_check_reports_when_no_release_exists(monkeypatch):
    monkeypatch.setattr(requests, "get", lambda *args, **kwargs: Response(404, {}))

    result = updates.check_for_update("0.1.0")

    assert result["latest"] is None
    assert "No public release" in result["detail"]


def test_dotted_numeric_versions_compare_by_component():
    assert updates.newer_version("0.10.0", "0.9.9") is True
    assert updates.newer_version("1.0", "1.0.0") is False
