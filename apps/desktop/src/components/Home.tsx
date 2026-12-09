import { ArrowRight, CheckCircle2, CircleDashed, Clock3, KeyRound, RefreshCw, ShieldCheck, Smartphone, TriangleAlert } from "lucide-react";
import type { AccountStatus, DeviceInfo, DoctorReport, InstallRecord, Page } from "../lib/types";

interface HomeProps {
  doctor?: DoctorReport;
  deviceInfo?: DeviceInfo;
  account?: AccountStatus;
  installs: InstallRecord[];
  onNavigate: (page: Page) => void;
  onRefresh: () => void;
}

function productName(deviceInfo?: DeviceInfo): string {
  return String(deviceInfo?.DeviceName || "Your iPhone");
}

function iosVersion(deviceInfo?: DeviceInfo): string {
  return deviceInfo?.ProductVersion ? `iOS ${deviceInfo.ProductVersion}` : "Not connected";
}
function nearestRenewal(installs: InstallRecord[]): string {
  if (!installs.length) return "—";
  const days = Math.min(...installs.map((item) => item.days_left ?? 7));
  if (days <= 0) return "Expired";
  if (days < 1) return "Today";
  if (days < 2) return "1 day";
  return `${Math.ceil(days)} days`;
}


export function Home({ doctor, deviceInfo, account, installs, onNavigate, onRefresh }: HomeProps) {
  const deviceUdid = typeof deviceInfo?.UniqueDeviceID === "string" ? deviceInfo.UniqueDeviceID : "";
  const deviceInstalls = deviceUdid
    ? installs.filter((item) => typeof item.udid !== "string" || item.udid === deviceUdid)
    : installs;
  const expiringSoon = deviceInstalls.filter((item) => (item.days_left ?? 99) <= 2).length;
  const connected = Boolean(deviceInfo?.UniqueDeviceID || deviceInfo?.SerialNumber || deviceInfo?.DeviceName);
  const doctorWarn = doctor?.overall !== "ok";
  const deviceServiceReady = doctor?.checks.some((check) => (check.id === "device_service" || check.name === "Apple Mobile Device Service" || check.name === "usbmuxd device service") && check.status === "ok") ?? false;

  return (
    <div className="page">
      <header className="page-header">
        <div>
          <p className="eyebrow">Device companion</p>
          <h1>Everything your iPhone needs. Nothing it doesn’t.</h1>
          <p className="subtitle">
            Sign open apps with your own Apple ID, install them without Xcode, and understand every limit before it surprises you.
          </p>
        </div>
        <div className="header-actions">
          <button className="button secondary" type="button" onClick={onRefresh}>
            <RefreshCw size={16} /> Refresh state
          </button>
          <button className="button" type="button" onClick={() => onNavigate("sideload")}>
            Sideload an app <ArrowRight size={16} />
          </button>
        </div>
      </header>

      <div className="home-layout">
        <section className="card hero-card">
          <div className="hero-device">
            <div className="hero-copy">
              <h2>{connected ? productName(deviceInfo) : "Connect your iPhone"}</h2>
              <p>
                {connected
                  ? `${iosVersion(deviceInfo)} · ${String(deviceInfo?.ProductType || "iPhone")} · ready when pairing and trust are complete.`
                  : "Plug in with a data cable, unlock the phone, and tap Trust when iOS asks."}
              </p>
              <div className="pill-row">
                <span className={`pill ${connected ? "ok" : "warn"}`}>
                  <Smartphone size={13} /> {connected ? "Device visible" : "Waiting for USB"}
                </span>
                <span className={`pill ${account?.authenticated ? "ok" : "warn"}`}>
                  <KeyRound size={13} /> {account?.authenticated ? "Apple ID signed in" : "Apple ID needed"}
                </span>
                <span className={`pill ${doctorWarn ? "warn" : "ok"}`}>
                  <ShieldCheck size={13} /> {doctorWarn ? "Setup needs attention" : "System ready"}
                </span>
              </div>
            </div>
            <div className="device-visual" aria-hidden="true" />
          </div>
        </section>

        <div className="grid">
          <section className="card pad">
            <div className="card-title">
              <div>
                <h2>Setup checklist</h2>
                <p>The happy path, verified in order.</p>
              </div>
            </div>
            <div className="checklist">
              <div className={`check-item ${connected ? "done" : ""}`}>
                {connected ? <CheckCircle2 className="check-icon" size={18} /> : <CircleDashed className="check-icon pending" size={18} />}
                Connect the iPhone and trust this computer.
              </div>
              <div className={`check-item ${deviceServiceReady ? "done" : ""}`}>
                {deviceServiceReady ? <CheckCircle2 className="check-icon" size={18} /> : <CircleDashed className="check-icon pending" size={18} />}
                Confirm the platform device service is available.
              </div>
              <div className={`check-item ${account?.authenticated ? "done" : ""}`}>
                {account?.authenticated ? <CheckCircle2 className="check-icon" size={18} /> : <CircleDashed className="check-icon pending" size={18} />}
                Sign in with an Apple ID using two-factor authentication.
              </div>
              <div className={`check-item ${deviceInstalls.length ? "done" : ""}`}>
                {deviceInstalls.length ? <CheckCircle2 className="check-icon" size={18} /> : <CircleDashed className="check-icon pending" size={18} />}
                Install once, then let Signet track the seven-day renewal window.
              </div>
            </div>
          </section>

          <section className="card pad">
            <div className="card-title">
              <div>
                <h2>Expiring soon</h2>
                <p>Free profiles last seven days.</p>
              </div>
              <Clock3 size={20} color="var(--accent)" />
            </div>
            {expiringSoon ? (
              <div className="notice info">
                <TriangleAlert size={18} />
                <div>
                  <strong>{expiringSoon} app{expiringSoon === 1 ? "" : "s"} {expiringSoon === 1 ? "needs" : "need"} renewal.</strong>
                  <br />Refresh before expiry so app data stays exactly where it is.
                </div>
              </div>
            ) : (
              <div className="notice">
                <ShieldCheck size={18} />
                <div>
                  <strong>No urgent renewals.</strong>
                  <br />Signet will surface expiry here as your library grows.
                </div>
              </div>
            )}
          </section>
        </div>
      </div>

      <div className="grid three" style={{ marginTop: 18 }}>
        <section className="card pad">
          <div className="metric-list">
            <div className="metric"><span className="metric-label">Sideloaded apps</span><span className="metric-value">{deviceInstalls.length}</span></div>
            <div className="metric"><span className="metric-label">Free app slots</span><span className="metric-value">{Math.max(0, 3 - deviceInstalls.length)} of 3</span></div>
            <div className="metric"><span className="metric-label">Nearest renewal</span><span className="metric-value">{nearestRenewal(deviceInstalls)}</span></div>
          </div>
        </section>
        <section className="card pad">
          <div className="card-title"><h3>Apple’s real limits</h3></div>
          <div className="metric-list">
            <div className="metric"><span className="metric-label">Profile lifetime</span><span className="metric-value">7 days</span></div>
            <div className="metric"><span className="metric-label">Apps per device</span><span className="metric-value">3</span></div>
            <div className="metric"><span className="metric-label">App IDs weekly</span><span className="metric-value">10</span></div>
          </div>
        </section>
        <section className="card pad">
          <div className="card-title"><h3>Privacy posture</h3></div>
          <div className="notice">
            <ShieldCheck size={18} />
            <div>No analytics. No certificate abuse. Credentials stay in the local engine and go only to Apple-required endpoints.</div>
          </div>
        </section>
      </div>
    </div>
  );
}
