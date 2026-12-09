import { useEffect, useState } from "react";
import { Archive, LibraryBig, RefreshCw, Trash2, X } from "lucide-react";
import { engine, validateAppIcons, validateRefreshSummary } from "../lib/engine";
import type { AppIcons, InstallRecord, RefreshSummary } from "../lib/types";

interface LibraryProps {
  installs: InstallRecord[];
  onChanged: () => void;
}

type PendingRemoval = {
  bundleId: string;
  action: "uninstall" | "forget";
};

function initials(name?: string, bundleId?: string): string {
  const source = name || bundleId || "?";
  return source.replace(/^com\.[^.]+\./, "").slice(0, 2).toUpperCase();
}

function expiryProgress(daysLeft?: number): number {
  if (daysLeft === undefined || Number.isNaN(daysLeft)) return 50;
  return Math.max(0, Math.min(100, (daysLeft / 7) * 100));
}

function expiryLabel(days?: number): string {
  if (days === undefined) return "expiry unknown";
  if (days <= 0) return "expired";
  if (days < 1) return "expires today";
  if (days < 2) return "1 day left";
  return `${Math.ceil(days)} days left`;
}

function refreshErrors(summary: RefreshSummary): string[] {
  return summary.refreshed
    .filter((result) => result.status === "error")
    .map((result) => `${result.bundle_id}: ${result.error || "refresh failed"}`);
}

export function Library({ installs, onChanged }: LibraryProps) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [pendingRemoval, setPendingRemoval] = useState<PendingRemoval>();
  const [icons, setIcons] = useState<AppIcons>({});

  useEffect(() => {
    let cancelled = false;
    const bundleIds = installs.map((app) => app.bundle_id).filter(Boolean);
    if (!bundleIds.length) {
      setIcons({});
      return;
    }
    engine<AppIcons>(["app-icons", ...bundleIds], undefined, {
      timeoutMs: 2 * 60_000,
      validate: validateAppIcons
    })
      .then((found) => {
        if (!cancelled) setIcons(found);
      })
      .catch(() => {
        if (!cancelled) setIcons({});
      });
    return () => {
      cancelled = true;
    };
  }, [installs]);

  async function runRefresh(args: string[], label: string) {
    setBusy(label);
    setError("");
    setNotice("");
    try {
      const summary = await engine<RefreshSummary>(args, undefined, {
        timeoutMs: 30 * 60_000,
        validate: validateRefreshSummary
      });
      const failures = refreshErrors(summary);
      if (failures.length) {
        setError(failures.join(" "));
      } else if (summary.count === 0) {
        setNotice("Nothing is due for renewal yet.");
      } else {
        setNotice(summary.count === 1 ? "One app renewed." : `${summary.count} apps renewed.`);
      }
      onChanged();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(null);
    }
  }

  async function refreshAll() {
    await runRefresh(["refresh", "--all"], "all");
  }

  async function refreshOne(bundleId: string) {
    await runRefresh(["refresh", "--bundle-id", bundleId], bundleId);
  }

  async function removeApp(bundleId: string, action: "uninstall" | "forget", udid?: string) {
    setBusy(bundleId);
    setError("");
    setNotice("");
    try {
      if (action === "uninstall") {
        await engine(["uninstall", bundleId, ...(udid ? ["--udid", udid] : [])], undefined, { timeoutMs: 10 * 60_000 });
        setNotice("Uninstalled from the device and removed from Signet's renewal list.");
      } else {
        await engine(["forget", bundleId]);
        setNotice("Removed from Signet's renewal list. The app remains installed on the device until it expires or is deleted there.");
      }
      setPendingRemoval(undefined);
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

      {error && <div className="notice" style={{ marginBottom: 18 }}><strong>Library issue.</strong>&nbsp;{error}</div>}
      {notice && <div className="notice info" style={{ marginBottom: 18 }}>{notice}</div>}

      <section className="card pad">
        {installs.length ? (
          <div className="app-list">
            {installs.map((app) => {
              const days = typeof app.days_left === "number" ? app.days_left : undefined;
              const removing = pendingRemoval?.bundleId === app.bundle_id;
              return (
                <div className="app-row" key={app.bundle_id}>
                  {icons[app.bundle_id] ? (
                    <img className="app-icon app-icon-image" src={icons[app.bundle_id]} alt="" />
                  ) : (
                    <div className="app-icon">{initials(app.name, app.bundle_id)}</div>
                  )}
                  <div>
                    <h3>{app.name || app.bundle_id}</h3>
                    <p>{app.bundle_id} · version {String(app.version || "unknown")} · {expiryLabel(days)}</p>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", justifyContent: "flex-end" }}>
                    <div className="expiry-ring" style={{ "--progress": expiryProgress(days) } as React.CSSProperties}>
                      <span>{days === undefined ? "—" : Math.max(0, Math.ceil(days))}</span>
                    </div>
                    <button className="button secondary" type="button" disabled={busy !== null || removing} onClick={() => refreshOne(app.bundle_id)}>
                      <RefreshCw size={15} /> {busy === app.bundle_id ? "Working…" : "Refresh"}
                    </button>
                    {removing ? (
                      <>
                        <button
                          className="button danger"
                          type="button"
                          disabled={busy !== null}
                          onClick={() => removeApp(app.bundle_id, pendingRemoval.action, typeof app.udid === "string" ? app.udid : undefined)}
                        >
                          {pendingRemoval.action === "uninstall" ? "Confirm uninstall" : "Confirm remove"}
                        </button>
                        <button className="icon-button" type="button" disabled={busy !== null} onClick={() => setPendingRemoval(undefined)} aria-label="Cancel removal">
                          <X size={17} />
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          className="button secondary"
                          type="button"
                          disabled={busy !== null}
                          onClick={() => setPendingRemoval({ bundleId: app.bundle_id, action: "forget" })}
                        >
                          Stop tracking
                        </button>
                        <button
                          className="icon-button"
                          type="button"
                          disabled={busy !== null}
                          onClick={() => setPendingRemoval({ bundleId: app.bundle_id, action: "uninstall" })}
                          aria-label={`Uninstall ${app.name || app.bundle_id}`}
                        >
                          <Trash2 size={17} />
                        </button>
                      </>
                    )}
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
          Signet keeps the bundle identifier stable and installs a renewed build over the existing app. It does not delete the app first, so local documents and settings remain in place. Automatic renewal runs while Signet is open.
        </div>
      </section>
    </div>
  );
}
