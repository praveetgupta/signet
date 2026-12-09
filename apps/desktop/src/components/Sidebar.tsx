import {
  Cable,
  Home,
  LibraryBig,
  Moon,
  PackagePlus,
  PenTool,
  Settings,
  Smartphone,
  Stethoscope,
  Sun,
  UserRound
} from "lucide-react";
import type { Page } from "../lib/types";

interface SidebarProps {
  page: Page;
  onNavigate: (page: Page) => void;
  deviceName?: string;
  connected: boolean;
  dark: boolean;
  onToggleTheme: () => void;
}

const items: Array<{ id: Page; label: string; icon: typeof Home }> = [
  { id: "home", label: "Home", icon: Home },
  { id: "sideload", label: "Sideload", icon: PackagePlus },
  { id: "library", label: "Library", icon: LibraryBig },
  { id: "account", label: "Apple ID", icon: UserRound },
  { id: "diagnostics", label: "Diagnostics", icon: Stethoscope },
  { id: "settings", label: "Settings", icon: Settings }
];

export function Sidebar({ page, onNavigate, deviceName, connected, dark, onToggleTheme }: SidebarProps) {
  return (
    <aside className="sidebar">
      <div className="brand">
        <div className="brand-mark" aria-hidden="true">
          <PenTool size={21} strokeWidth={2.2} />
        </div>
        <div className="brand-copy">
          <strong>Signet</strong>
          <span>iOS signing studio</span>
        </div>
      </div>

      <nav className="nav" aria-label="Primary">
        {items.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              className={`nav-button ${page === item.id ? "active" : ""}`}
              onClick={() => onNavigate(item.id)}
              type="button"
            >
              <Icon size={19} />
              <span className="nav-label">{item.label}</span>
            </button>
          );
        })}
      </nav>

      <div className="sidebar-spacer" />

      <div className="device-mini">
        <div className="device-mini-top">
          <div className="device-mini-icon">
            {connected ? <Smartphone size={18} /> : <Cable size={18} />}
          </div>
          <div>
            <strong>{connected ? deviceName || "iPhone connected" : "No iPhone"}</strong>
            <span>{connected ? "Ready over USB" : "Connect and trust"}</span>
          </div>
        </div>
      </div>

      <div className="sidebar-footer">
        <div className="runtime-pill">
          <i className={`status-dot ${connected ? "" : "warn"}`} />
          <span>{connected ? "Device link" : "Waiting"}</span>
        </div>
        <button className="icon-button" type="button" onClick={onToggleTheme} aria-label="Toggle theme">
          {dark ? <Sun size={18} /> : <Moon size={18} />}
        </button>
      </div>
    </aside>
  );
}
