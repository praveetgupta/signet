export type CheckStatus = "ok" | "warn" | "fail";

export interface DoctorCheck {
  id?: string;
  name: string;
  status: CheckStatus;
  detail: string;
}

export interface DoctorReport {
  overall: CheckStatus;
  redacted?: boolean;
  checks: DoctorCheck[];
}


export interface CatalogEntry {
  id: string;
  name: string;
  tagline: string;
  description: string;
  repository: string;
  url: string;
  caution?: string;
}

export interface DeviceSummary {
  serial?: string;
  udid?: string;
  device_id?: number;
  connection_type?: string;
  name?: string;
  product_type?: string;
  product_version?: string;
}

export interface DeviceInfo {
  DeviceName?: string;
  ProductType?: string;
  ProductVersion?: string;
  UniqueDeviceID?: string;
  SerialNumber?: string;
  [key: string]: unknown;
}




export interface RefreshResult {
  bundle_id: string;
  status: string;
  error?: string;
  expires_at?: string;
}

export interface RefreshSummary {
  status: string;
  count: number;
  refreshed: RefreshResult[];
}

export type AppIcons = Record<string, string>;


export interface AccountCertificate {
  serial?: string;
  name?: string;
  machine?: string;
  type?: string;
  expires?: string;
  status?: string;
  ours?: boolean;
  in_use_here?: boolean;
}

export interface AccountAppId {
  id?: string;
  identifier?: string;
  name?: string;
}

export interface AccountDevice {
  id?: string;
  name?: string;
  udid?: string;
  platform?: string;
}

export interface AccountOverview {
  account?: string;
  team?: { id?: string; name?: string; type?: string };
  certificates: AccountCertificate[];
  app_ids: AccountAppId[];
  registered_app_ids: number;
  weekly_app_id_limit: number;
  devices: AccountDevice[];
}

export interface PairingStatus {
  udid?: string;
  source?: string;
  has_lockdown?: boolean;
  has_rppairing?: boolean;
  imported?: boolean;
  bytes?: number;
  note?: string | null;
  error?: string | null;
  consumers?: Array<Record<string, unknown>>;
  device_reachable?: boolean;
  device_error?: string | null;
}


export interface UpdateCheck {
  checked: boolean;
  current: string;
  latest?: string | null;
  update_available: boolean;
  url: string;
  name?: string;
  published_at?: string;
  detail: string;
}

export interface SignedStatus {
  directory: string;
  count: number;
  bytes: number;
  files?: Array<{ name: string; bytes: number; modified?: string }>;
}

export interface AutoRefreshStatus {
  supported?: boolean;
  platform?: string;
  installed?: boolean;
  enabled?: boolean;
  detail?: string;
  command?: string[];
}

export interface SignetSettings {
  auto_refresh: boolean;
  keep_signed: boolean;
  prefer_usb: boolean;
  redact_diagnostics: boolean;
}

export interface AppleSupportStatus {
  state: "running" | "stopped" | "missing" | "unsupported";
  service_name?: string;
  service_state?: string | null;
  itunes_installed?: boolean;
  itunes_version?: string | null;
  detail: string;
}

export interface AppleInstallerDownload {
  path: string;
  bytes: number;
  sha256: string;
  url?: string;
  signer?: string;
  signature_status?: string;
}

export interface AccountStatus {
  authenticated: boolean;
  email?: string;
  adsid?: string;
  account_count?: number;
}

export interface AccountsState {
  active?: string;
  accounts: Array<{
    email: string;
    active: boolean;
    team_id?: string;
  }>;
}

export interface IpaInspection {
  bundle_id?: string;
  bundleId?: string;
  name?: string;
  display_name?: string;
  version?: string;
  minimum_os?: string;
  encrypted?: boolean;
  has_sc_info?: boolean;
  has_watch_app?: boolean;
  architectures?: string[];
  device_family?: number | number[];
  extensions?: string[];
  icon?: string;
  [key: string]: unknown;
}

export interface InstallRecord {
  bundle_id: string;
  name?: string;
  version?: string;
  expires?: string;
  days_left?: number;
  account?: string;
  original_ipa?: string;
  [key: string]: unknown;
}

export interface InstalledApps {
  [bundleId: string]: {
    name?: string;
    version?: string;
    [key: string]: unknown;
  };
}

export type Page = "home" | "sideload" | "catalog" | "library" | "account" | "diagnostics" | "settings";

export interface ProgressItem {
  time: string;
  line: string;
}
