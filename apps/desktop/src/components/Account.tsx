import { useState } from "react";
import { KeyRound, LogIn, LogOut, ShieldCheck, UserRound } from "lucide-react";
import { engine } from "../lib/engine";
import type { AccountOverview, AccountStatus, AccountsState } from "../lib/types";

interface AccountProps {
  status?: AccountStatus;
  accounts?: AccountsState;
  overview?: AccountOverview;
  onChanged: () => void;
}

export function Account({ status, accounts, overview, onChanged }: AccountProps) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [needsCode, setNeedsCode] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function signIn(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const args = ["login", "--email", email.trim()];
      if (code.trim()) args.push("--code", code.trim());
      const result = await engine<Record<string, unknown>>(args, { SIGNET_APPLE_PASSWORD: password });
      if (result.status === "2fa_required") {
        setNeedsCode(true);
        setMessage(result.method === "sms" ? "Apple sent a code to your trusted phone number." : "Apple sent a code to your trusted devices.");
      } else if (result.status === "error") {
        setError(String(result.error || "Apple rejected the sign-in."));
      } else {
        setNeedsCode(false);
        setPassword("");
        setCode("");
        setMessage("Signed in. Signet can now provision certificates and profiles when needed.");
        onChanged();
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(false);
    }
  }

  async function logout() {
    setBusy(true);
    setError("");
    try {
      await engine(["login", "--logout"]);
      setMessage("Signed out on this computer.");
      onChanged();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="page">
      <header className="page-header">
        <div>
          <p className="eyebrow">Apple ID</p>
          <h1>Your account. Your device. No middleman.</h1>
          <p className="subtitle">Signet uses Apple’s own developer provisioning flow. A free Apple ID works; a paid developer team simply unlocks longer profiles and fewer limits.</p>
        </div>
      </header>

      <div className="grid two">
        <section className="card pad">
          <div className="card-title">
            <div>
              <h2>{status?.authenticated ? "Signed in" : "Sign in"}</h2>
              <p>{status?.authenticated ? "Provisioning is available when you install." : "Credentials are used by the local engine only."}</p>
            </div>
            <UserRound size={20} color="var(--accent)" />
          </div>

          {status?.authenticated ? (
            <div>
              <div className="metric-list">
                <div className="metric"><span className="metric-label">Apple ID</span><span className="metric-value">{status.email || "Saved account"}</span></div>
                <div className="metric"><span className="metric-label">Saved accounts</span><span className="metric-value">{status.account_count || 1}</span></div>
                <div className="metric"><span className="metric-label">Session</span><span className="metric-value">Active locally</span></div>
              </div>
              <div className="header-actions" style={{ marginTop: 18 }}>
                <button className="button danger" type="button" onClick={logout} disabled={busy}><LogOut size={16} /> Sign out</button>
              </div>
            </div>
          ) : (
            <form onSubmit={signIn} className="form-grid">
              <div className="field full">
                <label htmlFor="apple-email">Apple ID email</label>
                <input id="apple-email" className="input" type="email" autoComplete="username" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" required />
              </div>
              <div className="field full">
                <label htmlFor="apple-password">Password</label>
                <input id="apple-password" className="input" type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Not written to disk by the UI" required />
              </div>
              {needsCode && (
                <div className="field full">
                  <label htmlFor="apple-code">Two-factor code</label>
                  <input id="apple-code" className="input" inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(event) => setCode(event.target.value)} placeholder="123456" />
                </div>
              )}
              <div className="field full">
                <button className="button" type="submit" disabled={busy}><LogIn size={16} /> {busy ? "Contacting Apple…" : needsCode ? "Verify code" : "Sign in securely"}</button>
              </div>
            </form>
          )}

          {message && <div className="notice info" style={{ marginTop: 16 }}><ShieldCheck size={18} /><div>{message}</div></div>}
          {error && <div className="notice" style={{ marginTop: 16 }}><strong>Sign-in issue.</strong>&nbsp;{error}</div>}
        </section>

        <div className="grid">
          <section className="card pad">
            <div className="card-title">
              <div>
                <h2>Saved accounts</h2>
                <p>Switching is useful when one account exhausts its weekly App IDs.</p>
              </div>
            </div>
            {accounts?.accounts?.length ? (
              <div className="metric-list">
                {accounts.accounts.map((item) => (
                  <div className="metric" key={item.email}>
                    <span className="metric-label">{item.email}</span>
                    <span className="metric-value">{item.active ? "Active" : item.team_id || "Saved"}</span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="empty-state">
                <div className="empty-state-icon"><KeyRound size={28} /></div>
                <h2>No saved accounts</h2>
                <p>Sign in once and Signet can reuse the local session until Apple asks for verification again.</p>
              </div>
            )}
          </section>

          <section className="card pad">
            <div className="card-title">
              <div>
                <h2>Developer capacity</h2>
                <p>What this Apple ID already uses before Signet spends more of it.</p>
              </div>
            </div>
            {overview ? (
              <div className="metric-list">
                <div className="metric"><span className="metric-label">Team</span><span className="metric-value">{overview.team?.name || overview.team?.id || "Unknown"}</span></div>
                <div className="metric"><span className="metric-label">Team type</span><span className="metric-value">{overview.team?.type || "Unknown"}</span></div>
                <div className="metric"><span className="metric-label">Certificates</span><span className="metric-value">{overview.certificates.length}</span></div>
                <div className="metric"><span className="metric-label">Registered App IDs</span><span className="metric-value">{overview.registered_app_ids}</span></div>
                <div className="metric"><span className="metric-label">Weekly new App IDs</span><span className="metric-value">about {overview.weekly_app_id_limit}</span></div>
                <div className="metric"><span className="metric-label">Registered devices</span><span className="metric-value">{overview.devices.length}</span></div>
                {overview.certificates.length > 0 && (
                  <div className="certificate-list">
                    {overview.certificates.slice(0, 4).map((certificate) => (
                      <div className="certificate-row" key={certificate.serial || certificate.machine || certificate.name}>
                        <strong>{certificate.ours ? "Signet certificate" : certificate.machine || certificate.name || "Certificate"}</strong>
                        <span>{certificate.in_use_here ? "Used on this computer" : certificate.ours ? "Created by Signet elsewhere" : "Created outside Signet"}</span>
                      </div>
                    ))}
                  </div>
                )}
                <p className="quota-note">Deleting an App ID frees its name, not one of this week's new registrations. Signet keeps those numbers separate because Apple does.</p>
              </div>
            ) : (
              <div className="empty-state compact">
                <h2>No account inventory yet</h2>
                <p>After sign-in, Signet can show certificates, App IDs, devices, and renewal cost before provisioning.</p>
              </div>
            )}
          </section>

          <section className="card pad">
            <div className="card-title"><h2>Trust transparency</h2></div>
            <div className="notice">
              <ShieldCheck size={18} />
              <div>
                <strong>What leaves this computer:</strong> authentication and provisioning requests required by Apple. Your password is passed through memory to the local engine for sign-in and is not stored by the interface. Signing keys, pairing records, and session data stay in the per-user data directory.
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
