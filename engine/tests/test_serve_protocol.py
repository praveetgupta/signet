"""Protocol semantics that differ intentionally from shell exit codes."""

from signet_engine import __main__ as cli
from signet_engine import doctor


def test_doctor_failure_report_is_a_successful_serve_result(monkeypatch):
    monkeypatch.setattr(
        doctor,
        "run_doctor",
        lambda: {
            "overall": "fail",
            "checks": [
                {"id": "device_service", "name": "usbmuxd device service", "status": "fail", "detail": "socket missing"},
            ],
        },
    )
    frames = []

    cli._run_request({"id": "request-1", "args": ["doctor"], "env": {}}, frames.append)

    assert frames == [
        {
            "id": "request-1",
            "type": "result",
            "ok": True,
            "data": {
                "overall": "fail",
                "checks": [
                    {"id": "device_service", "name": "usbmuxd device service", "status": "fail", "detail": "socket missing"},
                ],
            },
            "error": None,
        }
    ]


def test_uninstall_removes_a_sideload_registry_entry(monkeypatch):
    calls = []
    monkeypatch.setattr(cli.apps, "uninstall", lambda bundle_id, udid=None: calls.append((bundle_id, udid)))
    monkeypatch.setattr(cli.refresh, "forget", lambda bundle_id: bundle_id == "com.example.app")
    frames = []

    cli._run_request({"id": "request-2", "args": ["uninstall", "com.example.app"], "env": {}}, frames.append)

    assert calls == [("com.example.app", None)]
    assert frames[0]["ok"] is True
    assert frames[0]["data"]["removed_from_registry"] is True
