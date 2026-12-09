import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";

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
      checks: [
        { name: "Engine", status: "ok", detail: "signet_engine 1.2.18" },
        { name: "Device service", status: "warn", detail: "usbmuxd is not running in the browser demo" },
        { name: "Anisette provider", status: "ok", detail: "remote Mac service available" },
        { name: "Connected iOS devices", status: "warn", detail: "connect and trust an iPhone" }
      ]
    };
  }
  if (command === "devices") {
    return [
      {
        serial: "00008030-001A2B3C4D5E6F7A",
        connection_type: "usb",
        device_id: 1
      }
    ];
  }
  if (command === "device-info") {
    return {
      DeviceName: "Avery’s iPhone",
      ProductType: "iPhone17,2",
      ProductVersion: "26.5.1",
      UniqueDeviceID: "00008030-001A2B3C4D5E6F7A"
    };
  }
  if (command === "login" && args.includes("--status")) {
    return { authenticated: false, account_count: 0 };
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
    return { version: "1.2.18" };
  }
  return { ok: true, simulated: true, args };
}

export async function engine<T = unknown>(args: string[], env?: Record<string, string>): Promise<T> {
  if (!inTauri) {
    await new Promise((resolve) => setTimeout(resolve, 180));
    return mockResponse(args) as T;
  }
  return invoke<T>("engine_request", { args, env });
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
