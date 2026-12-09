import { useState } from "react";
import { CheckCircle2, ClipboardCopy, Download, ExternalLink, Play, RefreshCw, ShieldAlert, TriangleAlert } from "lucide-react";
import { engine, openVerifiedInstaller, validateAppleInstallerDownload, validateDoctorReport, validatePairingStatus } from "../lib/engine";
import type { AppleInstallerDownload, AppleSupportStatus, DeviceInfo, DoctorReport, PairingStatus } from "../lib/types";

interface DiagnosticsProps {
  doctor?: DoctorReport;
  appleSupport?: AppleSupportStatus;
  deviceInfo?: DeviceInfo;
  onRun: () => Promise<void> | void;
}

const icons = {
  ok: CheckCircle2,
  warn: TriangleAlert,
  fail: ShieldAlert
};

function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024 * 1024)).toFixed(1)} GB`;
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(0)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export function Diagnostics({ doctor, appleSupport, deviceInfo, onRun }: DiagnosticsProps) {
  const [busy, setBusy] = useState<"download" | "start" | "open" | null>(null);
  const [download, setDownload] = useState<AppleInstallerDownload>();
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const [pairing, setPairing] = useState<PairingStatus>();
  const [pairingBusy, setPairingBusy] = useState<"status" | "create" | "deliver" | null>(null);
  const [pairingMessage, setPairingMessage] = useState("");

  async function downloadInstaller() {
    setBusy("download");
    setError("");
    try {
      const result = await engine<AppleInstallerDownload>(
        ["apple-support", "--download"],
        undefined,
        { timeoutMs: 15 * 60_000, validate: validateAppleInstallerDownload }
      );
      setDownload(result);
      await onRun();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(null);
    }
  }

  async function startService() {
    setBusy("start");
    setError("");
    try {
      await engine(["apple-support", "--start-service"], undefined, { timeoutMs: 4 * 60_000 });
      await onRun();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(null);
    }
  }

  async function openInstaller() {
    if (!download) return;
    setBusy("open");
    setError("");
    try {
      await openVerifiedInstaller(download.path, download.sha256);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(null);
    }
  }



  async function runPairing(action: "status" | "create" | "deliver") {
    const udid = typeof deviceInfo?.UniqueDeviceID === "string" ? deviceInfo.UniqueDeviceID : "";
    if (!udid) return;
    setPairingBusy(action);
    setPairingMessage("");
    setError("");
    try {
      const args = ["pairing", "--udid", udid];
      if (action === "create") args.push("--create");
      if (action === "deliver") args.push("--deliver");
      const result = await engine<PairingStatus>(args, undefined, {
        timeoutMs: 5 * 60_000,
        validate: validatePairingStatus
      });
      setPairing(result);
      if (action === "create") setPairingMessage("Remote Pairing keys were created over USB.");
      if (action === "deliver") setPairingMessage("Pairing material was offered to supported apps on the device.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setPairingBusy(null);
    }
  }

  async function copyReport() {
    if (!doctor) return;
    setError("");
    try {
      const safeDoctor = await engine<DoctorReport>(["doctor", "--redacted"], undefined, {
        timeoutMs: 60_000,
        validate: validateDoctorReport
      });
      const lines = [
        `Signet diagnostics: ${safeDoctor.overall}`,
        "",
        ...safeDoctor.checks.map((check) => `${check.status.toUpperCase()}  ${check.name}: ${check.detail}`),
        "",
        "Sensitive device identifiers were redacted before this report was copied."
      ];
      await navigator.clipboard.writeText(lines.join("\n"));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    }
  }

  const state = appleSupport?.state;

  return (
    <div className="page">
      <header className="page-header">
        <div>
          <p className="eyebrow">Diagnostics</p>
          <h1>No mystery errors. Only states and fixes.</h1>
          <p className="subtitle">Sideloading depends on drivers, pairing, signing material, Apple services, and the phone itself. Signet checks each dependency separately.</p>
        </div>
        <div className="header-actions">
          <button className="button" type="button" onClick={() => void onRun()}><RefreshCw size={16} /> Run checks</button>
          <button className="button secondary" type="button" disabled={!doctor} onClick={copyReport}><ClipboardCopy size={16} /> {copied ? "Copied" : "Copy safe report"}</button>
        </div>
      </header>

      <section className="card pad">
        <div className="card-title">
          <div>
            <h2>System report</h2>
            <p>Current status is {doctor?.overall || "unknown"}.</p>
          </div>
        </div>
        {doctor?.checks?.length ? (
          <div>
            {doctor.checks.map((check) => {
              const Icon = icons[check.status] || TriangleAlert;
              return (
                <div className="diagnostic-row" key={check.name}>
                  <div className={`diagnostic-status ${check.status}`}><Icon size={18} /></div>
                  <div>
                    <h3>{check.name}</h3>
                    <p>{check.detail}</p>
                  </div>
                  <span className={`pill ${check.status}`}>{check.status}</span>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="empty-state">
            <div className="empty-state-icon"><RefreshCw size={28} /></div>
            <h2>No report yet</h2>
            <p>Run checks to inspect the engine, device service, signing prerequisites, network-facing providers, and connected devices.</p>
          </div>
        )}
      </section>

      <div className="grid two" style={{ marginTop: 18 }}>
        <section className="card pad">
          <div className="card-title">
            <div>
              <h2>Device service recovery</h2>
              <p>{appleSupport?.detail || "Apple's device stack has not been inspected yet."}</p>
            </div>
            <span className={`pill ${state === "running" ? "ok" : state === "unsupported" ? "warn" : "fail"}`}>{state || "unknown"}</span>
          </div>

          {state === "missing" && (
            <div className="notice" style={{ marginTop: 14 }}>
              <ShieldAlert size={18} />
              <div>
                <strong>Windows needs Apple's device driver.</strong><br />
                Install Apple's <strong>Apple Devices</strong> app from the Microsoft Store, or let Signet download Apple's current iTunes installer and verify its Authenticode signature before opening it.
              </div>
            </div>
          )}
          {state === "stopped" && (
            <div className="notice" style={{ marginTop: 14 }}>
              <TriangleAlert size={18} />
              <div><strong>The service is installed but not running.</strong><br />Starting Apple Mobile Device Service requires administrator approval from Windows.</div>
            </div>
          )}
          {state === "unsupported" && (
            <div className="notice" style={{ marginTop: 14 }}>
              <TriangleAlert size={18} />
              <div><strong>This is not a Windows host.</strong><br />On Linux, install and start your distribution's <code>usbmuxd</code>. On macOS, Apple's device services are normally already present.</div>
            </div>
          )}
          {state === "running" && (
            <div className="notice" style={{ marginTop: 14 }}>
              <CheckCircle2 size={18} />
              <div><strong>Device service ready.</strong><br />Apple Mobile Device Service is running, so USB device I/O is available.</div>
            </div>
          )}

          <div className="header-actions" style={{ marginTop: 16 }}>
            {state === "missing" && (
              <button className="button" type="button" disabled={busy !== null} onClick={downloadInstaller}>
                <Download size={16} /> {busy === "download" ? "Downloading…" : "Download verified iTunes"}
              </button>
            )}
            {state === "stopped" && (
              <button className="button" type="button" disabled={busy !== null} onClick={startService}>
                <Play size={16} /> {busy === "start" ? "Requesting start…" : "Start Apple service"}
              </button>
            )}
            {download && (
              <button className="button secondary" type="button" disabled={busy !== null} onClick={openInstaller}>
                <ExternalLink size={16} /> {busy === "open" ? "Opening…" : "Open verified installer"}
              </button>
            )}
          </div>

          {download && (
            <p className="footnote" style={{ marginTop: 12 }}>
              Verified {formatBytes(download.bytes)} installer signed by {download.signer || "Apple Inc."}; SHA-256 <code>{download.sha256.slice(0, 20)}…</code>
            </p>
          )}
          {error && (
            <div className="notice" style={{ marginTop: 16 }}>
              <ShieldAlert size={18} />
              <div><strong>Action needed.</strong><br />{error}</div>
            </div>
          )}
        </section>

        <section className="card pad">
          <div className="card-title">
            <div>
              <h2>Pairing health</h2>
              <p>USB trust enables installs; Remote Pairing keys enable newer on-device refresh tools.</p>
            </div>
            <span className={`pill ${pairing?.has_rppairing ? "ok" : pairing?.has_lockdown ? "warn" : "fail"}`}>{pairing?.has_rppairing ? "complete" : pairing?.has_lockdown ? "partial" : "unknown"}</span>
          </div>
          {deviceInfo?.UniqueDeviceID ? (
            <div className="metric-list">
              <div className="metric"><span className="metric-label">USB pairing</span><span className="metric-value">{pairing?.has_lockdown ? "Present" : pairing ? "Missing" : "Not checked"}</span></div>
              <div className="metric"><span className="metric-label">Remote Pairing keys</span><span className="metric-value">{pairing?.has_rppairing ? "Present" : pairing ? "Missing" : "Not checked"}</span></div>
              <div className="metric"><span className="metric-label">Source</span><span className="metric-value">{pairing?.source || "—"}</span></div>
              {pairing?.note && <p className="quota-note">{pairing.note}</p>}
              {pairing?.error && <div className="notice"><ShieldAlert size={18} /><div>{pairing.error}</div></div>}
              {pairingMessage && <div className="notice info">{pairingMessage}</div>}
              <div className="header-actions" style={{ marginTop: 12 }}>
                <button className="button secondary" type="button" disabled={pairingBusy !== null} onClick={() => void runPairing("status")}>
                  <RefreshCw size={15} /> {pairingBusy === "status" ? "Checking…" : "Check pairing"}
                </button>
                <button className="button secondary" type="button" disabled={pairingBusy !== null} onClick={() => void runPairing("create")}>
                  {pairingBusy === "create" ? "Creating…" : "Create keys"}
                </button>
                <button className="button secondary" type="button" disabled={pairingBusy !== null} onClick={() => void runPairing("deliver")}>
                  {pairingBusy === "deliver" ? "Placing…" : "Place in apps"}
                </button>
              </div>
              <p className="quota-note">Pairing files are sensitive. Signet can create and place them locally, but this screen deliberately does not export them for sharing.</p>
            </div>
          ) : (
            <div className="empty-state compact">
              <h2>No device connected</h2>
              <p>Connect and trust an iPhone to inspect USB pairing and create Remote Pairing keys.</p>
            </div>
          )}
        </section>

        <section className="card pad">
          <div className="card-title"><h2>Safe diagnostics</h2></div>
          <div className="notice">
            Reports must redact Apple IDs, device identifiers, pairing material, session tokens, certificates, and private keys before sharing. Signet makes failure understandable without making your private data public.
          </div>
          <div className="notice" style={{ marginTop: 12 }}>
            Apple proprietary drivers and iTunes components are never bundled with Signet. Downloads come directly from Apple and must pass signature verification before the app will open them.
          </div>
        </section>
      </div>
    </div>
  );
}
