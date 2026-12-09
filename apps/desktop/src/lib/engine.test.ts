import { describe, expect, it } from "vitest";
import {
  createEngineRequestId,
  validateAppIcons,
  validateDoctorReport,
  validateInstalls,
  validateRefreshSummary,
  validateSettings
} from "./engine";

describe("engine protocol validators", () => {
  it("accepts a truthful failing doctor report", () => {
    const report = validateDoctorReport({
      overall: "fail",
      checks: [
        { id: "device_service", name: "usbmuxd device service", status: "fail", detail: "socket missing" }
      ]
    });

    expect(report.checks[0].id).toBe("device_service");
  });

  it("rejects malformed doctor checks instead of rendering them", () => {
    expect(() => validateDoctorReport({ overall: "ok", checks: [{ name: "Bad" }] })).toThrow(/invalid/);
  });

  it("requires every persisted setting to be boolean", () => {
    expect(() => validateSettings({
      auto_refresh: true,
      keep_signed: false,
      prefer_usb: true,
      redact_diagnostics: "yes"
    })).toThrow(/redact_diagnostics/);
  });

  it("accepts refresh summaries and exposes per-app failures", () => {
    const summary = validateRefreshSummary({
      status: "done",
      count: 1,
      refreshed: [{ bundle_id: "com.example.app", status: "error", error: "missing source" }]
    });

    expect(summary.refreshed[0].error).toBe("missing source");
  });

  it("rejects icon payloads that are not image data URIs", () => {
    expect(() => validateAppIcons({ "com.example.app": "https://example.invalid/icon.png" })).toThrow(/icon/);
  });

  it("requires install records to carry a bundle identifier", () => {
    expect(() => validateInstalls([{ name: "Example" }])).toThrow(/bundle identifier/);
  });
});

describe("request identity", () => {
  it("creates unique cancellation ids", () => {
    expect(createEngineRequestId()).not.toBe(createEngineRequestId());
  });
});
