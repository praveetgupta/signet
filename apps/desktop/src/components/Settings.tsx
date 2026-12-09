import { useEffect, useState } from "react";
import { ShieldAlert, ShieldCheck } from "lucide-react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { engine, isDesktopRuntime, validateAutoRefreshStatus, validateSettings, validateSignedStatus, validateUpdateCheck } from "../lib/engine";
import type { AutoRefreshStatus, SignedStatus, SignetSettings, UpdateCheck } from "../lib/types";

const labels: Array<{
  key: keyof SignetSettings;
  title: string;
  copy: string;
  group: "renewal" | "connection";
}> = [
  {
    key: "auto_refresh",
    title: "Automatic refresh",
    copy: "Renew apps near expiry while Signet is open and the device is reachable. Apple may still require verification; Signet asks rather than failing silently.",
    group: "renewal"
  },
  {
    key: "keep_signed",
    title: "Keep signed packages",
    copy: "Useful for reinstalling without signing again, at the cost of local disk space.",
    group: "renewal"
  },
  {
    key: "prefer_usb",
    title: "Prefer USB",
    copy: "Use the cable when available and fall back to previously paired Wi-Fi only when appropriate. Turn off to prefer Wi-Fi.",
    group: "connection"
  },
  {
    key: "redact_diagnostics",
    title: "Redact diagnostics",
    copy: "Remove account, device, key, token, and pairing identifiers from logs intended for sharing. Authentication secrets are always redacted.",
    group: "connection"
  }
];

async function openExternal(url: string) {
  if (isDesktopRuntime()) {
    await openUrl(url);
  } else {
    window.open(url, "_blank", "noopener,noreferrer");
  }
}

export function Settings() {
  const [settings, setSettings] = useState<SignetSettings>();
  const [busyKey, setBusyKey] = useState<keyof SignetSettings | null>(null);
  const [error, setError] = useState("");
  const [background, setBackground] = useState<AutoRefreshStatus>();
  const [backgroundBusy, setBackgroundBusy] = useState(false);
  const [signedStorage, setSignedStorage] = useState<SignedStatus>();
  const [signedBusy, setSignedBusy] = useState(false);
  const [ipaCache, setIpaCache] = useState<SignedStatus>();
  const [ipaCacheBusy, setIpaCacheBusy] = useState(false);
  const [updateInfo, setUpdateInfo] = useState<UpdateCheck>();
  const [updateBusy, setUpdateBusy] = useState(false);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let cancelled = false;
    engine<SignetSettings>(["settings"], undefined, { validate: validateSettings })
      .then((value) => {
        if (!cancelled) setSettings(value);
      })
      .catch((cause) => setError(cause instanceof Error ? cause.message : String(cause)));
    engine<SignedStatus>(["signed"], undefined, { validate: validateSignedStatus })
      .then((value) => {
        if (!cancelled) setSignedStorage(value);
      })
      .catch(() => {});
    engine<SignedStatus>(["ipa-cache"], undefined, { validate: validateSignedStatus })
      .then((value) => {
        if (!cancelled) setIpaCache(value);
      })
      .catch(() => {});
    engine<AutoRefreshStatus>(["autorefresh"], undefined, { validate: validateAutoRefreshStatus })
      .then((value) => {
        if (!cancelled) setBackground(value);
      })
      .catch(() => {
        if (!cancelled) setBackground({ supported: false, enabled: false, detail: "Background renewal status is unavailable." });
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function toggle(key: keyof SignetSettings) {
    if (!settings) return;
    const next = !settings[key];
    setBusyKey(key);
    setError("");
    try {
      const updated = await engine<SignetSettings>(
        ["settings", "--set", `${key.replaceAll("_", "-")}=${next}`],
        undefined,
        { validate: validateSettings }
      );
      setSettings(updated);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusyKey(null);
    }
  }


  async function setBackgroundEnabled(enabled: boolean) {
    setBackgroundBusy(true);
    setError("");
    try {
      const updated = await engine<AutoRefreshStatus>(
        ["autorefresh", enabled ? "--enable" : "--disable"],
        undefined,
        { timeoutMs: 2 * 60_000, validate: validateAutoRefreshStatus }
      );
      setBackground(updated);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBackgroundBusy(false);
    }
  }

  async function checkForUpdates() {
    setUpdateBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await engine<UpdateCheck>(["update-check"], undefined, {
        timeoutMs: 30_000,
        validate: validateUpdateCheck
      });
      setUpdateInfo(result);
      if (!result.update_available) setNotice(result.detail);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setUpdateBusy(false);
    }
  }

  async function cleanSignedPackages() {
    setSignedBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await engine<{ removed?: number; bytes_freed?: number }>(["signed", "--clean"], undefined, { timeoutMs: 2 * 60_000 });
      const mb = typeof result.bytes_freed === "number" ? `, freeing ${(result.bytes_freed / 1024 / 1024).toFixed(1)} MB` : "";
      setNotice(`Removed ${result.removed ?? 0} signed package${result.removed === 1 ? "" : "s"}${mb}.`);
      const updated = await engine<SignedStatus>(["signed"], undefined, { validate: validateSignedStatus });
      setSignedStorage(updated);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setSignedBusy(false);
    }
  }

  async function cleanIpaCache() {
    setIpaCacheBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await engine<{ removed?: number; bytes_freed?: number }>(["ipa-cache", "--clean"], undefined, { timeoutMs: 2 * 60_000 });
      const mb = typeof result.bytes_freed === "number" ? `, freeing ${(result.bytes_freed / 1024 / 1024).toFixed(1)} MB` : "";
      setNotice(`Removed ${result.removed ?? 0} downloaded source package${result.removed === 1 ? "" : "s"}${mb}. Future renewals of URL installs may need network access.`);
      const updated = await engine<SignedStatus>(["ipa-cache"], undefined, { validate: validateSignedStatus });
      setIpaCache(updated);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setIpaCacheBusy(false);
    }
  }

  function row(key: keyof SignetSettings, title: string, copy: string) {
    const on = settings?.[key] ?? false;
    return (
      <div className="setting-row" key={key}>
        <div className="setting-copy">
          <strong>{title}</strong>
          <span>{copy}</span>
        </div>
        <button
          className={`switch ${on ? "on" : ""}`}
          type="button"
          disabled={!settings || busyKey !== null}
          onClick={() => toggle(key)}
          aria-label={`Toggle ${title}`}
          aria-pressed={on}
        />
      </div>
    );
  }

  return (
    <div className="page">
      <header className="page-header">
        <div>
          <p className="eyebrow">Settings</p>
          <h1>Quiet defaults. Explicit control.</h1>
          <p className="subtitle">The safest choice should also be the easiest one. Advanced behavior stays visible, reversible, and explained.</p>
        </div>
      </header>

      {notice && <div className="notice info" style={{ marginBottom: 18 }}>{notice}</div>}
      {error && <div className="notice" style={{ marginBottom: 18 }}><ShieldAlert size={18} /><div><strong>Settings issue.</strong><br />{error}</div></div>}

      <div className="grid two">
        <section className="card pad">
          <div className="card-title">
            <div>
              <h2>Renewal</h2>
              <p>How Signet keeps development-signed apps alive.</p>
            </div>
          </div>
          <div className="settings-group">
            {labels.filter((item) => item.group === "renewal").map((item) => row(item.key, item.title, item.copy))}
          </div>
          {signedStorage && signedStorage.count > 0 && (
            <div className="background-renewal">
              <div className="setting-copy">
                <strong>Signed packages using disk</strong>
                <span>{signedStorage.count} package{signedStorage.count === 1 ? "" : "s"} kept locally, about {(signedStorage.bytes / 1024 / 1024).toFixed(1)} MB.</span>
              </div>
              <div className="header-actions" style={{ marginTop: 10 }}>
                <button className="button secondary" type="button" disabled={signedBusy} onClick={() => void cleanSignedPackages()}>
                  {signedBusy ? "Cleaning…" : "Clean signed packages"}
                </button>
              </div>
            </div>
          )}
          {ipaCache && ipaCache.count > 0 && (
            <div className="background-renewal">
              <div className="setting-copy">
                <strong>Downloaded source packages</strong>
                <span>{ipaCache.count} direct-URL package{ipaCache.count === 1 ? "" : "s"} cached for renewal, about {(ipaCache.bytes / 1024 / 1024).toFixed(1)} MB.</span>
              </div>
              <div className="header-actions" style={{ marginTop: 10 }}>
                <button className="button secondary" type="button" disabled={ipaCacheBusy} onClick={() => void cleanIpaCache()}>
                  {ipaCacheBusy ? "Cleaning…" : "Clean downloaded packages"}
                </button>
              </div>
              <p className="quota-note">Cleaning is safe, but a URL-installed app may need network access to download its package again before its next renewal.</p>
            </div>
          )}
          <div className="background-renewal">
            <div className="setting-copy">
              <strong>Background renewal</strong>
              <span>{background?.detail || "Checking whether this platform supports a per-user renewal scheduler…"}</span>
            </div>
            <div className="header-actions" style={{ marginTop: 10 }}>
              {background?.enabled ? (
                <button className="button secondary" type="button" disabled={backgroundBusy || background.supported === false} onClick={() => void setBackgroundEnabled(false)}>
                  {backgroundBusy ? "Removing…" : "Turn background renewal off"}
                </button>
              ) : (
                <button className="button secondary" type="button" disabled={backgroundBusy || background?.supported === false} onClick={() => void setBackgroundEnabled(true)}>
                  {backgroundBusy ? "Installing…" : "Enable background renewal"}
                </button>
              )}
            </div>
            <p className="quota-note">Uses the operating system's per-user scheduler — no administrator access, no always-visible background app. The device still has to be reachable when a renewal runs.</p>
          </div>
        </section>

        <section className="card pad">
          <div className="card-title">
            <div>
              <h2>Connection</h2>
              <p>How Signet reaches your devices.</p>
            </div>
          </div>
          <div className="settings-group">
            {labels.filter((item) => item.group === "connection").map((item) => row(item.key, item.title, item.copy))}
          </div>
        </section>
      </div>

      <section className="card pad" style={{ marginTop: 18 }}>
        <div className="card-title">
          <div>
            <h2>Updates</h2>
            <p>Manual by design. Checking contacts GitHub once and does not download or install anything.</p>
          </div>
        </div>
        <div className="header-actions">
          <button className="button secondary" type="button" disabled={updateBusy} onClick={() => void checkForUpdates()}>
            {updateBusy ? "Checking…" : "Check for updates"}
          </button>
          {updateInfo?.update_available && updateInfo.url && (
            <button className="button" type="button" onClick={() => void openExternal(updateInfo.url || "")}>Download Signet {updateInfo.latest}</button>
          )}
        </div>
        {updateInfo && <p className="quota-note">{updateInfo.detail} Current version {updateInfo.current}{updateInfo.latest ? ` · latest ${updateInfo.latest}` : ""}.</p>}
      </section>

      <section className="card pad" style={{ marginTop: 18 }}>
        <div className="card-title">
          <div>
            <h2>Setup guide</h2>
            <p>Reopen the first-run walkthrough whenever you are setting up another device or helping someone else.</p>
          </div>
        </div>
        <button
          className="button secondary"
          type="button"
          onClick={() => window.dispatchEvent(new Event("signet:show-onboarding"))}
        >
          Show setup guide
        </button>
      </section>

      <section className="card pad" style={{ marginTop: 18 }}>
        <div className="card-title"><h2>Security commitment</h2></div>
        <div className="notice info">
          <ShieldCheck size={18} />
          <div>
            Preferences are stored locally in Signet's per-user data directory and shared by the CLI and desktop app. No telemetry, no hidden background authentication, no unverified updates, and no authentication secret is ever intentionally written to diagnostics.
          </div>
        </div>
      </section>

      <p className="footer-note">Signet is an independent open-source project and is not affiliated with Apple Inc.</p>
    </div>
  );
}
