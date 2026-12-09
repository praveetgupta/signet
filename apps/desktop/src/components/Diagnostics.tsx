import { CheckCircle2, RefreshCw, ShieldAlert, TriangleAlert } from "lucide-react";
import type { DoctorReport } from "../lib/types";

interface DiagnosticsProps {
  doctor?: DoctorReport;
  onRun: () => void;
}

const icons = {
  ok: CheckCircle2,
  warn: TriangleAlert,
  fail: ShieldAlert
};

export function Diagnostics({ doctor, onRun }: DiagnosticsProps) {
  return (
    <div className="page">
      <header className="page-header">
        <div>
          <p className="eyebrow">Diagnostics</p>
          <h1>No mystery errors. Only states and fixes.</h1>
          <p className="subtitle">Sideloading depends on drivers, pairing, signing material, Apple services, and the phone itself. Signet checks each dependency separately.</p>
        </div>
        <div className="header-actions">
          <button className="button" type="button" onClick={onRun}><RefreshCw size={16} /> Run checks</button>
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
          <div className="card-title"><h2>Windows requirement</h2></div>
          <div className="notice">
            Windows cannot talk to an iPhone’s development services until Apple’s USB driver and Apple Mobile Device Service are present. Install Apple’s <strong>Apple Devices</strong> app or iTunes; Signet must detect and use Apple’s driver rather than replacing it.
          </div>
        </section>
        <section className="card pad">
          <div className="card-title"><h2>Safe diagnostics</h2></div>
          <div className="notice">
            Reports must redact Apple IDs, device identifiers, pairing material, session tokens, certificates, and private keys before sharing. This product should make failure understandable without making your private data public.
          </div>
        </section>
      </div>
    </div>
  );
}
