import { useCallback, useEffect, useMemo, useState } from "react";
import { Account } from "./components/Account";
import { Catalog } from "./components/Catalog";
import { Diagnostics } from "./components/Diagnostics";
import { Home } from "./components/Home";
import { Library } from "./components/Library";
import { Onboarding } from "./components/Onboarding";
import { Settings } from "./components/Settings";
import { Sidebar } from "./components/Sidebar";
import { Sideload } from "./components/Sideload";
import { engine, isDesktopRuntime, onEngineEvent, onEngineProgress, validateAccountStatus, validateAccountsState, validateAccountOverview, validateAppleSupportStatus, validateSettings, validateDeviceInfo, validateDevices, validateDoctorReport, validateInstalls } from "./lib/engine";
import type { AccountOverview, AccountStatus, AccountsState, AppleSupportStatus, DeviceInfo, SignetSettings, DeviceSummary, DoctorReport, InstallRecord, Page, ProgressItem } from "./lib/types";

async function optional<T>(operation: () => Promise<T>): Promise<T | undefined> {
  try {
    return await operation();
  } catch {
    return undefined;
  }
}

export default function App() {
  const [page, setPage] = useState<Page>("home");
  const [dark, setDark] = useState(() => {
    const stored = window.localStorage.getItem("signet-theme");
    if (stored === "dark") return true;
    if (stored === "light") return false;
    return window.matchMedia?.("(prefers-color-scheme: dark)").matches ?? true;
  });
  const [doctor, setDoctor] = useState<DoctorReport>();
  const [appleSupport, setAppleSupport] = useState<AppleSupportStatus>();
  const [settings, setSettings] = useState<SignetSettings>();
  const [devices, setDevices] = useState<DeviceSummary[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>();
  const [deviceInfo, setDeviceInfo] = useState<DeviceInfo>();
  const [account, setAccount] = useState<AccountStatus>();
  const [accounts, setAccounts] = useState<AccountsState>();
  const [accountOverview, setAccountOverview] = useState<AccountOverview>();
  const [installs, setInstalls] = useState<InstallRecord[]>([]);
  const [progress, setProgress] = useState<ProgressItem[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [bridgeError, setBridgeError] = useState("");
  const [requestedIpaSource, setRequestedIpaSource] = useState("");
  const [showOnboarding, setShowOnboarding] = useState(() => window.localStorage.getItem("signet-onboarded") !== "yes");

  const closeOnboarding = useCallback(() => {
    window.localStorage.setItem("signet-onboarded", "yes");
    setShowOnboarding(false);
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = dark ? "dark" : "light";
  }, [dark]);

  const toggleTheme = useCallback(() => {
    setDark((value) => {
      const next = !value;
      window.localStorage.setItem("signet-theme", next ? "dark" : "light");
      return next;
    });
  }, []);

  useEffect(() => {
    function showGuide() {
      setShowOnboarding(true);
    }
    window.addEventListener("signet:show-onboarding", showGuide);
    return () => window.removeEventListener("signet:show-onboarding", showGuide);
  }, []);

  const addProgress = useCallback((line: string) => {
    const time = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
    setProgress((items) => [...items.slice(-120), { time, line }]);
  }, []);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    try {
      try {
        await engine(["version"], undefined, { timeoutMs: 15_000 });
        setBridgeError("");
      } catch (cause) {
        setBridgeError(cause instanceof Error ? cause.message : String(cause));
      }

      const [doctorReport, devices, accountStatus, accountList, installList, support, preferenceState, overview] = await Promise.all([
        optional(() => engine<DoctorReport>(["doctor"], undefined, { validate: validateDoctorReport })),
        optional(() => engine<DeviceSummary[]>(["devices"], undefined, { validate: validateDevices })),
        optional(() => engine<AccountStatus>(["login", "--status"], undefined, { validate: validateAccountStatus })),
        optional(() => engine<AccountsState>(["login", "--accounts"], undefined, { validate: validateAccountsState })),
        optional(() => engine<InstallRecord[]>(["installs"], undefined, { validate: validateInstalls })),
        optional(() => engine<AppleSupportStatus>(["apple-support"], undefined, { validate: validateAppleSupportStatus })),
        optional(() => engine<SignetSettings>(["settings"], undefined, { validate: validateSettings })),
        optional(() => engine<AccountOverview>(["slots"], undefined, { timeoutMs: 60_000, validate: validateAccountOverview }))
      ]);

      if (doctorReport) setDoctor(doctorReport);
      if (support) setAppleSupport(support);
      if (preferenceState) setSettings(preferenceState);
      if (accountStatus) setAccount(accountStatus);
      if (accountList) setAccounts(accountList);
      setAccountOverview(overview);
      if (Array.isArray(installList)) setInstalls(installList);

      if (Array.isArray(devices) && devices.length > 0) {
        setDevices(devices);
        const ids = devices.map((device) => device.serial || device.udid).filter((value): value is string => Boolean(value));
        const serial = selectedDeviceId && ids.includes(selectedDeviceId) ? selectedDeviceId : ids[0];
        if (serial && serial !== selectedDeviceId) setSelectedDeviceId(serial);
        const info = await optional(() => engine<DeviceInfo>(["device-info", ...(serial ? ["--udid", serial] : [])], undefined, { validate: validateDeviceInfo }));
        setDeviceInfo(info);
      } else {
        setDevices([]);
        setSelectedDeviceId(undefined);
        setDeviceInfo(undefined);
      }
    } finally {
      setRefreshing(false);
    }
  }, [selectedDeviceId]);

  useEffect(() => {
    refresh();
    let active = true;
    let disposeProgress: (() => void) | null = null;
    let disposeEvents: (() => void) | null = null;
    onEngineProgress(addProgress).then((dispose) => {
      if (active) disposeProgress = dispose;
      else dispose?.();
    });
    onEngineEvent((frame) => {
      if (frame.name === "devices") void refresh();
    }).then((dispose) => {
      if (active) disposeEvents = dispose;
      else dispose?.();
    });
    return () => {
      active = false;
      disposeProgress?.();
      disposeEvents?.();
    };
  }, [addProgress, refresh]);

  useEffect(() => {
    if (!settings?.auto_refresh) return;
    let running = false;
    let disposed = false;

    async function refreshDueApps() {
      if (running || disposed) return;
      running = true;
      try {
        const result = await engine<{ count?: number }>(["refresh"], undefined, { timeoutMs: 30 * 60_000 });
        if ((result.count || 0) > 0) await refresh();
      } catch (cause) {
        addProgress(`Automatic refresh could not run: ${cause instanceof Error ? cause.message : String(cause)}`);
      } finally {
        running = false;
      }
    }

    const firstRun = window.setTimeout(() => void refreshDueApps(), 30_000);
    const interval = window.setInterval(() => void refreshDueApps(), 6 * 60 * 60_000);
    return () => {
      disposed = true;
      window.clearTimeout(firstRun);
      window.clearInterval(interval);
    };
  }, [addProgress, refresh, settings?.auto_refresh]);

  const consumeRequestedIpaSource = useCallback(() => {
    setRequestedIpaSource("");
  }, []);

  const installFromCatalog = useCallback((url: string) => {
    setRequestedIpaSource(url);
    setPage("sideload");
  }, []);

  const deviceName = useMemo(() => {
    const name = deviceInfo?.DeviceName;
    return typeof name === "string" ? name : undefined;
  }, [deviceInfo]);

  const connected = Boolean(deviceInfo?.UniqueDeviceID || deviceInfo?.DeviceName || deviceInfo?.SerialNumber);

  return (
    <div className="app-shell">
      <Sidebar
        page={page}
        onNavigate={setPage}
        deviceName={deviceName}
        devices={devices}
        selectedDeviceId={selectedDeviceId}
        onSelectDevice={setSelectedDeviceId}
        connected={connected}
        dark={dark}
        onToggleTheme={toggleTheme}
      />
      <main className="main">
        {!isDesktopRuntime() && (
          <div className="demo-banner" role="note">
            Browser demo — device, account, diagnostics, and library entries below are simulated so the interface can be reviewed without an iPhone.
          </div>
        )}
        {bridgeError && (
          <div className="bridge-error" role="alert">
            <div>
              <strong>Signet engine unavailable.</strong> Live state below may be stale. {bridgeError}
            </div>
            <button className="button secondary" type="button" onClick={() => void refresh()}>Retry</button>
          </div>
        )}
        {page === "home" && <Home doctor={doctor} deviceInfo={deviceInfo} account={account} installs={installs} onNavigate={setPage} onRefresh={refresh} />}
        {page === "sideload" && <Sideload progress={progress} deviceInfo={deviceInfo} targetUdid={selectedDeviceId} requestedSource={requestedIpaSource} onRequestedSourceConsumed={consumeRequestedIpaSource} onProgressClear={() => setProgress([])} />}
        {page === "catalog" && <Catalog onInstall={installFromCatalog} />}
        {page === "library" && <Library installs={installs} onChanged={refresh} />}
        {page === "account" && <Account status={account} accounts={accounts} overview={accountOverview} onChanged={refresh} />}
        {page === "diagnostics" && <Diagnostics doctor={doctor} appleSupport={appleSupport} deviceInfo={deviceInfo} onRun={refresh} />}
        {page === "settings" && <Settings />}
        {refreshing && <div style={{ position: "fixed", right: 22, bottom: 18, color: "var(--text-tertiary)", fontSize: 12 }}>Refreshing…</div>}
      </main>
      {showOnboarding && <Onboarding onClose={closeOnboarding} onNavigate={setPage} />}
    </div>
  );
}
