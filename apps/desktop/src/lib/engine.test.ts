import { describe, expect, it } from "vitest";
import {
  createEngineRequestId,
  validateAppIcons,
  validateDoctorReport,
  validateInspection,
  validateInstalls,
  validatePairingStatus,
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


it("accepts a truthful IPA inspection with an embedded PNG icon", () => {
  expect(validateInspection({
    bundle_id: "com.example.app",
    display_name: "Example",
    minimum_os: "16.0",
    has_sc_info: false,
    extensions: [],
    icon: "data:image/png;base64,AAAA"
  }).bundle_id).toBe("com.example.app");
});

it("rejects a non-image IPA icon payload", () => {
  expect(() => validateInspection({ icon: "javascript:alert(1)" })).toThrow("invalid IPA icon");
});


it("rejects malformed pairing booleans", () => {
  expect(() => validatePairingStatus({ has_lockdown: "yes" })).toThrow("pairing lockdown");
  expect(validatePairingStatus({ has_lockdown: true, has_rppairing: false }).has_lockdown).toBe(true);
});
