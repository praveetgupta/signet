import { useEffect, useState } from "react";
import { ShieldAlert, ShieldCheck } from "lucide-react";
import { engine, validateSettings } from "../lib/engine";
import type { SignetSettings } from "../lib/types";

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

export function Settings() {
  const [settings, setSettings] = useState<SignetSettings>();
  const [busyKey, setBusyKey] = useState<keyof SignetSettings | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    engine<SignetSettings>(["settings"], undefined, { validate: validateSettings })
      .then((value) => {
        if (!cancelled) setSettings(value);
      })
      .catch((cause) => setError(cause instanceof Error ? cause.message : String(cause)));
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
