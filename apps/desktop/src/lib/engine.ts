import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import type { CatalogEntry, AccountOverview, AccountStatus, AutoRefreshStatus, AccountsState, SignedStatus, AppleInstallerDownload, AppleSupportStatus, DeviceInfo, AppIcons, DeviceSummary, DoctorReport, IpaInspection, PairingStatus, RefreshSummary, SignetSettings, InstallRecord, UpdateCheck } from "./types";

const inTauri = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

export interface EngineEventFrame {
  type: string;
  name?: string;
  data?: unknown;
  line?: string;
  id?: string;
}

function mockResponse(args: string[]): unknown {
  const command = args[0];
  if (command === "doctor") {
    return {
      overall: "warn",
      redacted: true,
      checks: [
        { id: "engine", name: "Engine", status: "ok", detail: "signet_engine 0.1.0" },
        { id: "device_service", name: "usbmuxd device service", status: "warn", detail: "usbmuxd is not running in the browser demo" },
        { id: "anisette", name: "Anisette provider", status: "ok", detail: "remote Mac service available" },
        { id: "devices", name: "Connected iOS devices", status: "warn", detail: "connect and trust an iPhone" }
      ]
    };
  }
  if (command === "devices") {
    return [
      {
        serial: "00008030-001A2B3C4D5E6F7A",
        connection_type: "usb",
        device_id: 1,
        name: "Avery’s iPhone",
        product_type: "iPhone17,2"
      },
      {
        serial: "00008110-000AA11BB22CC33D",
        connection_type: "wifi",
        device_id: 2,
        name: "Avery’s iPad",
        product_type: "iPad14,1"
      }
    ];
  }
  if (command === "catalog") {
    return [
      {
        id: "ish",
        name: "iSH",
        tagline: "A Linux shell for your iPhone or iPad.",
        description: "Run a lightweight Alpine Linux environment locally through iSH's user-space x86 emulator.",
        repository: "https://github.com/ish-app/ish",
        url: "https://github.com/ish-app/ish/releases/latest/download/iSH.ipa",
        caution: "Terminal emulation is intentionally slow compared with native code; that is normal."
      },
      {
        id: "utm",
        name: "UTM",
        tagline: "Virtual machines and system emulation.",
        description: "Run desktop operating systems or emulate other CPU architectures using the open-source UTM project.",
        repository: "https://github.com/utmapp/UTM",
        url: "https://github.com/utmapp/UTM/releases/latest/download/UTM.ipa",
        caution: "Large download. Some operating systems and acceleration features need additional device capabilities or setup."
      },
      {
        id: "sidestore",
        name: "SideStore",
        tagline: "An on-device companion for refreshing supported apps.",
        description: "SideStore can complement Signet for people who want an on-device refresh workflow after pairing material is configured.",
        repository: "https://github.com/SideStore/SideStore",
        url: "https://github.com/SideStore/SideStore/releases/latest/download/SideStore.ipa",
        caution: "On-device refresh has additional pairing and local-network setup. Signet's Diagnostics screen can create and place pairing material."
      }
    ];
  }
  if (command === "device-info") {
    const udidIndex = args.indexOf("--udid");
    if (udidIndex >= 0 && args[udidIndex + 1] === "00008110-000AA11BB22CC33D") {
      return {
        DeviceName: "Avery’s iPad",
        ProductType: "iPad14,1",
        ProductVersion: "26.5.1",
        UniqueDeviceID: "00008110-000AA11BB22CC33D"
      };
    }
    return {
      DeviceName: "Avery’s iPhone",
      ProductType: "iPhone17,2",
      ProductVersion: "26.5.1",
      UniqueDeviceID: "00008030-001A2B3C4D5E6F7A"
    };
  }
  if (command === "app-icons") {
    return {};
  }
  if (command === "settings") {
    return { auto_refresh: true, keep_signed: false, prefer_usb: true, redact_diagnostics: true };
  }
  if (command === "signed") {
    if (args.includes("--clean")) return { removed: 2, bytes_freed: 164_000_000 };
    return { directory: "/demo/Signet/signed", count: 2, bytes: 164_000_000, files: [] };
  }
  if (command === "ipa-cache") {
    if (args.includes("--clean")) return { removed: 1, bytes_freed: 92_000_000, partials_removed: 0 };
    return { directory: "/demo/Signet/downloads/ipa-cache", count: 1, bytes: 92_000_000, files: [] };
  }
  if (command === "update-check") {
    return { status: "none", current: "0.1.0", update_available: false, detail: "No public Signet release has been published yet." };
  }
  if (command === "apple-support") {
    return {
      state: "missing",
      service_name: "Apple Mobile Device Service",
      service_state: null,
      itunes_installed: false,
      itunes_version: null,
      detail: "Apple Mobile Device Service is not installed in this browser demo."
    };
  }
  if (command === "login" && args.includes("--status")) {
    return { authenticated: false, account_count: 0 };
  }
  if (command === "autorefresh") {
    return {
      supported: true,
      platform: "linux",
      installed: args.includes("--enable"),
      enabled: args.includes("--enable"),
      detail: args.includes("--enable") ? "Runs every 6 hours in the background." : "Not installed."
    };
  }

  if (command === "pairing") {
    return {
      udid: "demo-device",
      source: "lockdown",
      has_lockdown: true,
      has_rppairing: args.includes("--create"),
      imported: false,
      consumers: [{ bundle_id: "com.example.sidestore", placed: args.includes("--deliver") }],
      device_reachable: true,
      note: args.includes("--create") ? "USB and Remote Pairing keys are present." : "Remote Pairing keys are missing."
    };
  }

  if (command === "slots") {
    return {
      account: "avery@example.com",
      team: { id: "TEAM123456", name: "Avery Example (Personal Team)", type: "Individual" },
      certificates: [
        { serial: "ABC123", machine: "Signet", type: "Development", ours: true, in_use_here: true }
      ],
      app_ids: [
        { id: "1", identifier: "com.example.delta.TEAM123456", name: "Delta" },
        { id: "2", identifier: "com.example.sidestore.TEAM123456", name: "SideStore" }
      ],
      registered_app_ids: 2,
      weekly_app_id_limit: 10,
      devices: [{ id: "device", name: "Avery’s iPhone", platform: "iOS" }]
    };
  }
  if (command === "login" && args.includes("--accounts")) {
    return { accounts: [], active: null };
  }
  if (command === "inspect") {
    return {
      bundle_id: "com.example.delta",
      name: "Delta",
      version: "1.7.3",
      minimum_os: "15.0",
      encrypted: false,
      has_sc_info: false,
      extensions: ["PlugIns/Widget.appex"]
    };
  }
  if (command === "installs") {
    return [
      {
        bundle_id: "com.example.delta",
        name: "Delta",
        version: "1.7.3",
        days_left: 4,
        expires: new Date(Date.now() + 4 * 86400000).toISOString()
      },
      {
        bundle_id: "com.example.sidestore",
        name: "SideStore",
        version: "0.6.2",
        days_left: 1,
        expires: new Date(Date.now() + 86400000).toISOString()
      }
    ];
  }
  if (command === "apps") {
    return {
      "com.example.delta": { name: "Delta", version: "1.7.3" },
      "com.example.sidestore": { name: "SideStore", version: "0.6.2" }
    };
  }
  if (command === "version") {
    return { version: "0.1.0" };
  }
  return { ok: true, simulated: true, args };
}

export interface EngineOptions<T> {
  requestId?: string;
  timeoutMs?: number;
  validate?: (value: unknown) => T;
}

export function createEngineRequestId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `signet-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export async function engine<T = unknown>(
  args: string[],
  env?: Record<string, string>,
  options: EngineOptions<T> = {}
): Promise<T> {
  let value: unknown;
  if (!inTauri) {
    await new Promise((resolve) => setTimeout(resolve, 180));
    value = mockResponse(args);
  } else {
    value = await invoke<unknown>("engine_request", {
      args,
      env,
      requestId: options.requestId,
      timeoutMs: options.timeoutMs
    });
  }
  return options.validate ? options.validate(value) : (value as T);
}

export async function cancelEngineRequest(requestId: string): Promise<boolean> {
  if (!inTauri) return true;
  return invoke<boolean>("engine_cancel", { requestId });
}

export async function restartEngine(): Promise<void> {
  if (!inTauri) return;
  return invoke<void>("engine_restart");
}

export async function openVerifiedInstaller(path: string, sha256: string): Promise<void> {
  if (!inTauri) return;
  return invoke<void>("open_verified_installer", { path, sha256 });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function requireRecord(value: unknown, name: string): Record<string, unknown> {
  if (!isRecord(value)) throw new Error(`Signet engine returned an invalid ${name} payload`);
  return value;
}

function requireArray(value: unknown, name: string): unknown[] {
  if (!Array.isArray(value)) throw new Error(`Signet engine returned an invalid ${name} payload`);
  return value;
}

function requireString(value: unknown, name: string): string {
  if (typeof value !== "string") throw new Error(`Signet engine returned an invalid ${name} field`);
  return value;
}

function requireStatus(value: unknown, name: string): void {
  if (value !== "ok" && value !== "warn" && value !== "fail") {
    throw new Error(`Signet engine returned an invalid ${name} status`);
  }
}





export function validateInspection(value: unknown): IpaInspection {
  const inspection = requireRecord(value, "IPA inspection");
  if (inspection.extensions !== undefined && !Array.isArray(inspection.extensions)) {
    throw new Error("Signet engine returned invalid IPA extension data");
  }
  if (inspection.icon !== undefined && inspection.icon !== null && (typeof inspection.icon !== "string" || !inspection.icon.startsWith("data:image/"))) {
    throw new Error("Signet engine returned an invalid IPA icon");
  }
  return inspection as unknown as IpaInspection;
}





export function validateUpdateCheck(value: unknown): UpdateCheck {
  const result = requireRecord(value, "update check");
  if (typeof result.detail !== "string" || typeof result.url !== "string" || typeof result.update_available !== "boolean") {
    throw new Error("Signet engine returned an invalid update check.");
  }
  return result as unknown as UpdateCheck;
}

export function validateSignedStatus(value: unknown): SignedStatus {
  const report = requireRecord(value, "signed package report");
  const bytes = Number(report.bytes);
  if (typeof report.directory !== "string" || !Number.isFinite(bytes)) {
    throw new Error("The engine returned an invalid signed package report.");
  }
  return value as unknown as SignedStatus;
}

export function validateAutoRefreshStatus(value: unknown): AutoRefreshStatus {
  const status = requireRecord(value, "background renewal status");
  for (const key of ["supported", "installed", "enabled"] as const) {
    if (status[key] !== undefined && typeof status[key] !== "boolean") {
      throw new Error(`Signet engine returned invalid background renewal ${key}`);
    }
  }
  return status as unknown as AutoRefreshStatus;
}

export function validatePairingStatus(value: unknown): PairingStatus {
  const status = requireRecord(value, "pairing status");
  if (status.has_lockdown !== undefined && typeof status.has_lockdown !== "boolean") {
    throw new Error("Signet engine returned invalid pairing lockdown state");
  }
  if (status.has_rppairing !== undefined && typeof status.has_rppairing !== "boolean") {
    throw new Error("Signet engine returned invalid remote pairing state");
  }
  return status as unknown as PairingStatus;
}

export function validateRefreshSummary(value: unknown): RefreshSummary {
  const summary = requireRecord(value, "refresh summary");
  if (typeof summary.count !== "number" || !Array.isArray(summary.refreshed)) {
    throw new Error("Signet engine returned an invalid refresh summary");
  }
  return summary as unknown as RefreshSummary;
}

export function validateAppIcons(value: unknown): AppIcons {
  const icons = requireRecord(value, "app icons");
  for (const icon of Object.values(icons)) {
    if (typeof icon !== "string" || !icon.startsWith("data:image/")) {
      throw new Error("Signet engine returned an invalid app icon");
    }
  }
  return icons as AppIcons;
}

export function validateSettings(value: unknown): SignetSettings {
  const settings = requireRecord(value, "settings");
  for (const key of ["auto_refresh", "keep_signed", "prefer_usb", "redact_diagnostics"]) {
    if (typeof settings[key] !== "boolean") {
      throw new Error(`Signet engine returned an invalid ${key} setting`);
    }
  }
  return settings as unknown as SignetSettings;
}

export function validateAppleSupportStatus(value: unknown): AppleSupportStatus {
  const status = requireRecord(value, "Apple support status");
  requireString(status.detail, "Apple support detail");
  if (!["running", "stopped", "missing", "unsupported"].includes(String(status.state))) {
    throw new Error("Signet engine returned an invalid Apple support state");
  }
  return status as unknown as AppleSupportStatus;
}

export function validateAppleInstallerDownload(value: unknown): AppleInstallerDownload {
  const download = requireRecord(value, "installer download");
  requireString(download.path, "installer path");
  requireString(download.sha256, "installer digest");
  if (typeof download.bytes !== "number") {
    throw new Error("Signet engine returned an invalid installer size");
  }
  return download as unknown as AppleInstallerDownload;
}

export function validateDoctorReport(value: unknown): DoctorReport {
  const report = requireRecord(value, "doctor report");
  requireStatus(report.overall, "overall");
  requireArray(report.checks, "doctor checks").forEach((check, index) => {
    const item = requireRecord(check, `doctor check ${index + 1}`);
    requireString(item.name, "check name");
    requireStatus(item.status, "check");
    requireString(item.detail, "check detail");
  });
  return report as unknown as DoctorReport;
}

export function validateDevices(value: unknown): DeviceSummary[] {
  requireArray(value, "device list").forEach((item, index) => requireRecord(item, `device ${index + 1}`));
  return value as DeviceSummary[];
}


export function validateCatalogEntries(value: unknown): CatalogEntry[] {
  const entries = requireArray(value, "catalog entries");
  entries.forEach((entry, index) => {
    const item = requireRecord(entry, `catalog entry ${index + 1}`);
    for (const key of ["id", "name", "tagline", "description", "repository", "url"]) {
      if (typeof item[key] !== "string" || !item[key]) throw new Error(`Signet engine returned invalid catalog ${key}`);
    }
  });
  return entries as unknown as CatalogEntry[];
}

export function validateDeviceInfo(value: unknown): DeviceInfo {
  return requireRecord(value, "device info") as DeviceInfo;
}

export function validateAccountStatus(value: unknown): AccountStatus {
  const account = requireRecord(value, "account status");
  if (typeof account.authenticated !== "boolean") {
    throw new Error("Signet engine returned an invalid authentication state");
  }
  return account as unknown as AccountStatus;
}


export function validateAccountOverview(value: unknown): AccountOverview {
  const overview = requireRecord(value, "account overview");
  requireArray(overview.certificates, "certificates");
  requireArray(overview.app_ids, "app identifiers");
  requireArray(overview.devices, "registered devices");
  if (typeof overview.registered_app_ids !== "number" || typeof overview.weekly_app_id_limit !== "number") {
    throw new Error("Signet engine returned invalid account quota fields");
  }
  return overview as unknown as AccountOverview;
}

export function validateAccountsState(value: unknown): AccountsState {
  const state = requireRecord(value, "account list");
  requireArray(state.accounts, "accounts").forEach((item, index) => requireRecord(item, `account ${index + 1}`));
  return state as unknown as AccountsState;
}

export function validateInstalls(value: unknown): InstallRecord[] {
  requireArray(value, "install list").forEach((item, index) => {
    const install = requireRecord(item, `install ${index + 1}`);
    requireString(install.bundle_id, "bundle identifier");
  });
  return value as InstallRecord[];
}

export function isDesktopRuntime(): boolean {
  return inTauri;
}

export async function onEngineProgress(callback: (line: string) => void): Promise<UnlistenFn | null> {
  if (!inTauri) return null;
  return listen<EngineEventFrame>("engine-progress", (event) => {
    const line = event.payload.line;
    if (line) callback(line);
  });
}

export async function onEngineEvent(callback: (frame: EngineEventFrame) => void): Promise<UnlistenFn | null> {
  if (!inTauri) return null;
  return listen<EngineEventFrame>("engine-event", (event) => callback(event.payload));
}

export async function onFileDrop(
  callback: (paths: string[], hovering: boolean) => void
): Promise<UnlistenFn | null> {
  if (!inTauri) return null;
  return getCurrentWindow().onDragDropEvent((event) => {
    if (event.payload.type === "drop") {
      callback(event.payload.paths, false);
    } else if (event.payload.type === "over") {
      callback([], true);
    } else if (event.payload.type === "leave") {
      callback([], false);
    }
  });
}
