import { useEffect, useState } from "react";
import { ArrowDownToLine, ExternalLink, ShieldAlert, Store } from "lucide-react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { engine, isDesktopRuntime, validateCatalogEntries } from "../lib/engine";
import type { CatalogEntry } from "../lib/types";

async function openExternal(url: string) {
  if (isDesktopRuntime()) {
    await openUrl(url);
  } else {
    window.open(url, "_blank", "noopener,noreferrer");
  }
}

function initials(name: string): string {
  return name.slice(0, 2).toUpperCase();
}

export function Catalog({ onInstall }: { onInstall: (url: string) => void }) {
  const [entries, setEntries] = useState<CatalogEntry[]>([]);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    engine<CatalogEntry[]>(["catalog"], undefined, { validate: validateCatalogEntries })
      .then((result) => {
        if (!cancelled) setEntries(result);
      })
      .catch((cause) => {
        if (!cancelled) setError(cause instanceof Error ? cause.message : String(cause));
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="page">
      <header className="page-header">
        <div>
          <p className="eyebrow">Open apps</p>
          <h1>Start with software that wants to be shared.</h1>
          <p className="subtitle">
            A small curated starting point, linked directly to each project's official release. Nothing is mirrored or redistributed by Signet.
          </p>
        </div>
      </header>

      {error && <div className="notice" style={{ marginBottom: 18 }}><ShieldAlert size={18} /><div><strong>Catalog issue.</strong><br />{error}</div></div>}

      <div className="catalog-grid">
        {entries.map((item) => (
          <section className="card pad catalog-card" key={item.id}>
            <div className="catalog-topline">
              <div className="catalog-icon">{initials(item.name)}</div>
              <button className="icon-button" type="button" aria-label={`Open ${item.name} source repository`} onClick={() => void openExternal(item.repository)}>
                <ExternalLink size={17} />
              </button>
            </div>
            <h2>{item.name}</h2>
            <p className="catalog-tagline">{item.tagline}</p>
            <p className="catalog-description">{item.description}</p>
            {item.caution && <p className="quota-note">{item.caution}</p>}
            <div className="catalog-actions">
              <button className="button" type="button" onClick={() => onInstall(item.url)}>
                <ArrowDownToLine size={16} /> Install latest release
              </button>
            </div>
          </section>
        ))}
      </div>

      <section className="card pad" style={{ marginTop: 18 }}>
        <div className="card-title">
          <div>
            <h2>Curation principles</h2>
            <p>Helpful, open, and direct from the source.</p>
          </div>
          <Store size={20} color="var(--accent)" />
        </div>
        <div className="notice info">
          Signet only links to official project releases, inspects the package locally before provisioning, and keeps exact downloaded bytes content-addressed for renewal. A catalog entry is not a guarantee that every feature works on every device or iOS version.
        </div>
      </section>
    </div>
  );
}
