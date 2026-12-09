import { useEffect } from "react";
import { Cable, KeyRound, PackageCheck, ShieldCheck, X } from "lucide-react";
import type { Page } from "../lib/types";

const steps = [
  {
    icon: Cable,
    title: "Connect and trust",
    copy: "Use a data cable, unlock the iPhone, and tap Trust. Signet verifies the platform device service before asking you to do more."
  },
  {
    icon: KeyRound,
    title: "Sign in once",
    copy: "A free Apple ID works. Authentication and provisioning go only to Apple-required endpoints; passwords are not stored by the interface."
  },
  {
    icon: PackageCheck,
    title: "Install with context",
    copy: "Inspect the package first, understand extension and weekly App ID costs, then sign and install with live progress."
  }
];

export function Onboarding({ onClose, onNavigate }: { onClose: () => void; onNavigate: (page: Page) => void }) {
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  function go(page: Page) {
    onClose();
    onNavigate(page);
  }

  return (
    <div className="onboarding-backdrop">
      <section className="onboarding" role="dialog" aria-modal="true" aria-labelledby="onboarding-title">
        <button className="icon-button onboarding-close" type="button" aria-label="Close setup guide" onClick={onClose}>
          <X size={18} />
        </button>
        <p className="eyebrow">Welcome to Signet</p>
        <h1 id="onboarding-title">A calmer way to put open apps on your iPhone.</h1>
        <p className="onboarding-intro">
          No Xcode project, no paid developer account requirement, no guessing what Apple's seven-day rules mean. Signet keeps the process visible from the first cable to the next renewal.
        </p>

        <div className="onboarding-steps">
          {steps.map((step, index) => {
            const Icon = step.icon;
            return (
              <div className="onboarding-step" key={step.title}>
                <div className="onboarding-step-number">{index + 1}</div>
                <div className="onboarding-icon"><Icon size={22} /></div>
                <h2>{step.title}</h2>
                <p>{step.copy}</p>
              </div>
            );
          })}
        </div>

        <div className="notice info onboarding-privacy">
          <ShieldCheck size={18} />
          <div>
            <strong>Private by design.</strong> Signing keys, pairing records, diagnostics, and Apple session state stay in your per-user data directory. Signet has no analytics and does not use enterprise certificates or account-limit bypasses.
          </div>
        </div>

        <div className="onboarding-actions">
          <button className="button secondary" type="button" onClick={() => go("home")}>Connect an iPhone</button>
          <button className="button" type="button" onClick={() => go("sideload")}>Choose an app</button>
        </div>
        <p className="quota-note">You can reopen this guide from Settings.</p>
      </section>
    </div>
  );
}
