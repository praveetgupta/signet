import { useCallback, useEffect, useMemo, useState } from "react";
import { Account } from "./components/Account";
import { Diagnostics } from "./components/Diagnostics";
import { Home } from "./components/Home";
import { Library } from "./components/Library";
import { Settings } from "./components/Settings";
import { Sidebar } from "./components/Sidebar";
import { Sideload } from "./components/Sideload";
import { engine, onEngineEvent, onEngineProgress, validateAccountStatus, validateAccountsState, validateAppleSupportStatus, validateDeviceInfo, validateDevices, validateDoctorReport, validateInstalls } from "./lib/engine";
import type { AccountStatus, AccountsState, AppleSupportStatus, DeviceInfo, DeviceSummary, DoctorReport, InstallRecord, Page, ProgressItem } from "./lib/types";

async function optional<T>(operation: () => Promise<T>): Promise<T | undefined> {
  try {
    return await operation();
  } catch {
    return undefined;
  }
}

export default function App() {
  const [page, setPage] = useState<Page>("home");
  const [dark, setDark] = useState(true);
  const [doctor, setDoctor] = useState<DoctorReport>();
  const [appleSupport, setAppleSupport] = useState<AppleSupportStatus>();
  const [deviceInfo, setDeviceInfo] = useState<DeviceInfo>();
  const [account, setAccount] = useState<AccountStatus>();
  const [accounts, setAccounts] = useState<AccountsState>();
  const [installs, setInstalls] = useState<InstallRecord[]>([]);
  const [progress, setProgress] = useState<ProgressItem[]>([]);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    document.documentElement.dataset.theme = dark ? "dark" : "light";
  }, [dark]);

  const addProgress = useCallback((line: string) => {
    const time = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
    setProgress((items) => [...items.slice(-120), { time, line }]);
  }, []);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    try {
      const [doctorReport, devices, accountStatus, accountList, installList, support] = await Promise.all([
        optional(() => engine<DoctorReport>(["doctor"], undefined, { validate: validateDoctorReport })),
        optional(() => engine<DeviceSummary[]>(["devices"], undefined, { validate: validateDevices })),
        optional(() => engine<AccountStatus>(["login", "--status"], undefined, { validate: validateAccountStatus })),
        optional(() => engine<AccountsState>(["login", "--accounts"], undefined, { validate: validateAccountsState })),
        optional(() => engine<InstallRecord[]>(["installs"], undefined, { validate: validateInstalls })),
        optional(() => engine<AppleSupportStatus>(["apple-support"], undefined, { validate: validateAppleSupportStatus }))
      ]);

      if (doctorReport) setDoctor(doctorReport);
      if (support) setAppleSupport(support);
      if (accountStatus) setAccount(accountStatus);
      if (accountList) setAccounts(accountList);
      if (Array.isArray(installList)) setInstalls(installList);

      if (Array.isArray(devices) && devices.length > 0) {
        const serial = devices[0].serial || devices[0].udid;
        const info = await optional(() => engine<DeviceInfo>(["device-info", ...(serial ? ["--udid", serial] : [])], undefined, { validate: validateDeviceInfo }));
        setDeviceInfo(info);
      } else {
        setDeviceInfo(undefined);
      }
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    refresh();
    let disposeProgress: (() => void) | null = null;
    let disposeEvents: (() => void) | null = null;
    onEngineProgress(addProgress).then((dispose) => {
      disposeProgress = dispose;
    });
    onEngineEvent((frame) => {
      if (frame.name === "devices") void refresh();
    }).then((dispose) => {
      disposeEvents = dispose;
    });
    return () => {
      disposeProgress?.();
      disposeEvents?.();
    };
  }, [addProgress, refresh]);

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
        connected={connected}
        dark={dark}
        onToggleTheme={() => setDark((value) => !value)}
      />
      <main className="main">
        {page === "home" && <Home doctor={doctor} deviceInfo={deviceInfo} account={account} installs={installs} onNavigate={setPage} onRefresh={refresh} />}
        {page === "sideload" && <Sideload progress={progress} onProgressClear={() => setProgress([])} />}
        {page === "library" && <Library installs={installs} onChanged={refresh} />}
        {page === "account" && <Account status={account} accounts={accounts} onChanged={refresh} />}
        {page === "diagnostics" && <Diagnostics doctor={doctor} appleSupport={appleSupport} onRun={refresh} />}
        {page === "settings" && <Settings />}
        {refreshing && <div style={{ position: "fixed", right: 22, bottom: 18, color: "var(--text-tertiary)", fontSize: 12 }}>Refreshing…</div>}
      </main>
    </div>
  );
}
