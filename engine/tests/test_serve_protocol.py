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
