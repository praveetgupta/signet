import { useState } from "react";
import { Archive, LibraryBig, RefreshCw, Trash2 } from "lucide-react";
import { engine } from "../lib/engine";
import type { InstallRecord } from "../lib/types";

interface LibraryProps {
  installs: InstallRecord[];
  onChanged: () => void;
}

function initials(name?: string, bundleId?: string): string {
  const source = name || bundleId || "?";
  return source.replace(/^com\.[^.]+\./, "").slice(0, 2).toUpperCase();
}

function expiryProgress(daysLeft?: number): number {
  if (daysLeft === undefined || Number.isNaN(daysLeft)) return 50;
  return Math.max(0, Math.min(100, (daysLeft / 7) * 100));
}

export function Library({ installs, onChanged }: LibraryProps) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");

  async function refreshAll() {
    setBusy("all");
    setError("");
    try {
      await engine(["refresh", "--all"]);
      onChanged();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(null);
    }
  }

  async function refreshOne(bundleId: string) {
    setBusy(bundleId);
    setError("");
    try {
      await engine(["refresh", "--bundle-id", bundleId]);
      onChanged();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(null);
    }
  }

  async function uninstall(bundleId: string) {
    setBusy(bundleId);
    setError("");
    try {
      await engine(["uninstall", bundleId]);
      onChanged();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="page">
      <header className="page-header">
        <div>
          <p className="eyebrow">Library</p>
          <h1>Your apps, their expiry, one calm place.</h1>
          <p className="subtitle">Renew development profiles before they expire, remove apps to free a slot, and keep bundle identifiers stable so app data survives.</p>
        </div>
        <div className="header-actions">
          <button className="button" type="button" disabled={!installs.length || busy !== null} onClick={refreshAll}>
            <RefreshCw size={16} /> {busy === "all" ? "Refreshing…" : "Refresh all"}
          </button>
        </div>
      </header>

      {error && <div className="notice" style={{ marginBottom: 18 }}><strong>Refresh issue.</strong>&nbsp;{error}</div>}

      <section className="card pad">
        {installs.length ? (
          <div className="app-list">
            {installs.map((app) => {
              const days = typeof app.days_left === "number" ? app.days_left : undefined;
              return (
                <div className="app-row" key={app.bundle_id}>
                  <div className="app-icon">{initials(app.name, app.bundle_id)}</div>
                  <div>
                    <h3>{app.name || app.bundle_id}</h3>
                    <p>{app.bundle_id} · version {String(app.version || "unknown")} · {days === undefined ? "expiry unknown" : days <= 1 ? "expires soon" : `${days} days left`}</p>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                    <div className="expiry-ring" style={{ "--progress": expiryProgress(days) } as React.CSSProperties}>
                      <span>{days ?? "—"}</span>
                    </div>
                    <button className="button secondary" type="button" disabled={busy !== null} onClick={() => refreshOne(app.bundle_id)}>
                      <RefreshCw size={15} /> {busy === app.bundle_id ? "Working…" : "Refresh"}
                    </button>
                    <button className="icon-button" type="button" disabled={busy !== null} onClick={() => uninstall(app.bundle_id)} aria-label={`Uninstall ${app.name || app.bundle_id}`}>
                      <Trash2 size={17} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="empty-state">
            <div className="empty-state-icon"><LibraryBig size={28} /></div>
            <h2>No sideloaded apps yet</h2>
            <p>Once Signet installs an app, it appears here with renewal state, signing account, original package, and recovery actions.</p>
          </div>
        )}
      </section>

      <section className="card pad" style={{ marginTop: 18 }}>
        <div className="card-title">
          <div>
            <h2>Renewal behavior</h2>
            <p>Why refresh is safe for app data.</p>
          </div>
          <Archive size={20} color="var(--accent)" />
        </div>
        <div className="notice info">
          Signet keeps the bundle identifier stable and installs a renewed build over the existing app. It does not delete the app first, so local documents and settings remain in place.
        </div>
      </section>
    </div>
  );
}
