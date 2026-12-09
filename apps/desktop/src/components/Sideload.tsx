import { useEffect, useMemo, useState } from "react";
import { open as openFileDialog } from "@tauri-apps/plugin-dialog";
import { FileBox, FileUp, PackageOpen, Play, ScanSearch, ShieldAlert, X } from "lucide-react";
import { cancelEngineRequest, createEngineRequestId, engine, isDesktopRuntime, onFileDrop } from "../lib/engine";
import type { IpaInspection, ProgressItem } from "../lib/types";

interface SideloadProps {
  progress: ProgressItem[];
  onProgressClear: () => void;
}

export function Sideload({ progress, onProgressClear }: SideloadProps) {
  const [path, setPath] = useState("");
  const [manualPath, setManualPath] = useState("");
  const [inspection, setInspection] = useState<IpaInspection | null>(null);
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState<"inspect" | "install" | null>(null);
  const [installRequestId, setInstallRequestId] = useState<string>();
  const [error, setError] = useState("");
  const [bundleId, setBundleId] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [removeExtensions, setRemoveExtensions] = useState(true);
  const [fileSharing, setFileSharing] = useState(false);

  useEffect(() => {
    let unlisten: (() => void) | null = null;
    onFileDrop((paths, hovering) => {
      setDragging(hovering);
      const ipa = paths.find((item) => item.toLowerCase().endsWith(".ipa"));
      if (ipa) {
        choosePackage(ipa);
      }
    }).then((dispose) => {
      unlisten = dispose;
    });
    return () => unlisten?.();
  }, []);

  const effectivePath = path || manualPath.trim();
  const fileName = useMemo(() => effectivePath.split(/[\\/]/).pop() || effectivePath, [effectivePath]);

  function choosePackage(selectedPath: string) {
    setPath(selectedPath);
    setManualPath(selectedPath);
    setInspection(null);
    setError("");
  }

  async function chooseWithNativeDialog() {
    try {
      const selected = await openFileDialog({
        multiple: false,
        directory: false,
        filters: [{ name: "iOS app package", extensions: ["ipa"] }]
      });
      if (typeof selected === "string") choosePackage(selected);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    }
  }

  async function inspect() {
    if (!effectivePath) {
      setError("Choose or drop an .ipa first.");
      return;
    }
    setBusy("inspect");
    setError("");
    onProgressClear();
    try {
      const result = await engine<IpaInspection>(["inspect", effectivePath], undefined, { timeoutMs: 2 * 60_000 });
      setInspection(result);
      setBundleId(String(result.bundle_id || result.bundleId || ""));
      setDisplayName(String(result.name || result.display_name || ""));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(null);
    }
  }

  async function install() {
    if (!effectivePath) {
      setError("Choose or drop an .ipa first.");
      return;
    }
    setBusy("install");
    setError("");
    onProgressClear();
    try {
      const args = ["sideload", effectivePath];
      if (bundleId.trim()) args.push("--bundle-id", bundleId.trim());
      if (displayName.trim()) args.push("--name", displayName.trim());
      args.push(removeExtensions ? "--remove-extensions" : "--no-remove-extensions");
      if (fileSharing) args.push("--enable-file-sharing");
      const requestId = createEngineRequestId();
      setInstallRequestId(requestId);
      await engine(args, undefined, { requestId, timeoutMs: 30 * 60_000 });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(null);
      setInstallRequestId(undefined);
    }
  }

  async function cancelInstall() {
    if (!installRequestId) return;
    await cancelEngineRequest(installRequestId);
  }

  return (
    <div className="page">
      <header className="page-header">
        <div>
          <p className="eyebrow">Sideload</p>
          <h1>Drop an app. Know exactly what happens next.</h1>
          <p className="subtitle">
            Signet inspects the package first, explains what provisioning will cost, then signs and installs with live device-side progress.
          </p>
        </div>
      </header>

      <div className="grid two">
        <section
          className={`dropzone ${dragging ? "dragging" : ""}`}
          onClick={isDesktopRuntime() ? () => void chooseWithNativeDialog() : undefined}
          onKeyDown={isDesktopRuntime() ? (event) => {
            if (event.key === "Enter" || event.key === " ") void chooseWithNativeDialog();
          } : undefined}
          role={isDesktopRuntime() ? "button" : undefined}
          tabIndex={isDesktopRuntime() ? 0 : undefined}
        >
          {!isDesktopRuntime() && (
            <input
              aria-label="Choose an IPA"
              type="file"
              accept=".ipa,application/zip"
              onChange={(event) => {
                const file = event.currentTarget.files?.[0];
                if (!file) return;
                choosePackage(file.name);
              }}
            />
          )}
          <div>
            <div className="dropzone-icon"><FileUp size={30} /></div>
            <h2>Drop your .ipa here</h2>
            <p>or click anywhere in this panel to choose one. Nothing is uploaded; inspection starts locally on this computer.</p>
          </div>
        </section>

        <section className="card pad">
          <div className="card-title">
            <div>
              <h2>Package</h2>
              <p>Identity, version, extensions, and platform fit.</p>
            </div>
            <PackageOpen size={20} color="var(--accent)" />
          </div>

          {effectivePath ? (
            <div className="file-chip">
              <div className="file-icon"><FileBox size={22} /></div>
              <div className="file-meta">
                <strong>{fileName}</strong>
                <span>{effectivePath}</span>
              </div>
              <button className="icon-button" type="button" onClick={() => { setPath(""); setManualPath(""); setInspection(null); }} aria-label="Clear file">
                <X size={17} />
              </button>
            </div>
          ) : (
            <div className="empty-state">
              <div className="empty-state-icon"><FileBox size={28} /></div>
              <h2>No package selected</h2>
              <p>{isDesktopRuntime() ? "Drop a file or paste a path below." : "The browser demo cannot read local paths; paste one to test the interface."}</p>
            </div>
          )}

          <div className="field full" style={{ marginTop: 14 }}>
            <label htmlFor="ipa-path">IPA path</label>
            <input
              id="ipa-path"
              className="input"
              placeholder="/Users/you/Downloads/App.ipa"
              value={manualPath}
              onChange={(event) => {
                setManualPath(event.target.value);
                setPath("");
                setInspection(null);
              }}
            />
          </div>

          <div className="header-actions" style={{ marginTop: 16 }}>
            <button className="button secondary" type="button" disabled={!effectivePath || busy !== null} onClick={inspect}>
              <ScanSearch size={16} /> {busy === "inspect" ? "Inspecting…" : "Inspect"}
            </button>
            <button className="button" type="button" disabled={!effectivePath || busy !== null} onClick={install}>
              <Play size={16} /> {busy === "install" ? "Installing…" : "Sign & install"}
            </button>
            {busy === "install" && installRequestId && (
              <button className="button ghost" type="button" onClick={cancelInstall}>
                Cancel
              </button>
            )}
          </div>

          {error && (
            <div className="notice" style={{ marginTop: 16 }}>
              <ShieldAlert size={18} />
              <div><strong>Action needed.</strong><br />{error}</div>
            </div>
          )}
        </section>
      </div>

      <div className="grid two" style={{ marginTop: 18 }}>
        <section className="card pad">
          <div className="card-title">
            <div>
              <h2>Signing choices</h2>
              <p>Progressive disclosure, safe defaults.</p>
            </div>
          </div>
          <div className="form-grid">
            <div className="field">
              <label htmlFor="bundle-id">Bundle identifier</label>
              <input id="bundle-id" className="input" value={bundleId} onChange={(event) => setBundleId(event.target.value)} placeholder="com.example.app" />
            </div>
            <div className="field">
              <label htmlFor="display-name">Display name</label>
              <input id="display-name" className="input" value={displayName} onChange={(event) => setDisplayName(event.target.value)} placeholder="App" />
            </div>
          </div>
          <div className="settings-group" style={{ marginTop: 8 }}>
            <div className="setting-row">
              <div className="setting-copy">
                <strong>Remove extensions</strong>
                <span>Recommended for free Apple IDs because every extension can consume another App ID.</span>
              </div>
              <button className={`switch ${removeExtensions ? "on" : ""}`} type="button" onClick={() => setRemoveExtensions(!removeExtensions)} aria-label="Toggle extension removal" />
            </div>
            <div className="setting-row">
              <div className="setting-copy">
                <strong>Enable Files sharing</strong>
                <span>Lets the app expose documents through the Files app and device file sharing.</span>
              </div>
              <button className={`switch ${fileSharing ? "on" : ""}`} type="button" onClick={() => setFileSharing(!fileSharing)} aria-label="Toggle file sharing" />
            </div>
          </div>
        </section>

        <section className="card pad">
          <div className="card-title">
            <div>
              <h2>Inspection</h2>
              <p>What Signet knows before touching your Apple ID.</p>
            </div>
          </div>
          {inspection ? (
            <div className="metric-list">
              <div className="metric"><span className="metric-label">Name</span><span className="metric-value">{String(inspection.name || inspection.display_name || "—")}</span></div>
              <div className="metric"><span className="metric-label">Bundle ID</span><span className="metric-value">{String(inspection.bundle_id || inspection.bundleId || "—")}</span></div>
              <div className="metric"><span className="metric-label">Version</span><span className="metric-value">{String(inspection.version || "—")}</span></div>
              <div className="metric"><span className="metric-label">Minimum OS</span><span className="metric-value">{String(inspection.minimum_os || "—")}</span></div>
              <div className="metric"><span className="metric-label">Encrypted</span><span className="metric-value">{inspection.encrypted ? "Yes — cannot sign" : "No"}</span></div>
              <div className="metric"><span className="metric-label">Extensions</span><span className="metric-value">{Array.isArray(inspection.extensions) ? inspection.extensions.length : 0}</span></div>
            </div>
          ) : (
            <div className="empty-state">
              <div className="empty-state-icon"><ScanSearch size={28} /></div>
              <h2>Not inspected yet</h2>
              <p>Inspection reveals whether the package is encrypted, what identity it uses, and what provisioning may cost.</p>
            </div>
          )}
        </section>
      </div>

      {busy !== null || progress.length > 0 ? (
        <section className="card pad" style={{ marginTop: 18 }}>
          <div className="card-title">
            <div>
              <h2>Live operation</h2>
              <p>Provisioning, signing, upload, and device-side install messages.</p>
            </div>
          </div>
          <div className="progress-panel">
            {busy !== null && <div className="progress-track"><div className="progress-fill" /></div>}
            <div className="log-list">
              {progress.length ? progress.map((item) => <div key={`${item.time}-${item.line}`}>[{item.time}] {item.line}</div>) : "Waiting for engine output…"}
            </div>
          </div>
        </section>
      ) : null}
    </div>
  );
}
