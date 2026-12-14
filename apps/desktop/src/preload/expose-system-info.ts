// Exposes one static, read-only operating-system detail for user-initiated reports. The page receives no process,
// environment or architecture information; an emulated app's process architecture is not necessarily the host's.
import type { SystemInfoBridgeDeps } from '@desktop/preload/types.ts'
import {
  SYSTEM_INFO_GLOBAL,
  type SystemInfoBridge
} from '@desktop/shared/system-info.ts'

const MAX_DETAIL_CHARS = 80

const systemNames: Readonly<Record<string, string>> = {
  darwin: 'macOS',
  linux: 'Linux',
  win32: 'Windows'
}

const cleanVersion = (version: string): string =>
  version
    .replaceAll(/[\p{Cc}\p{Cf}]+/gu, ' ')
    .replaceAll(/\s+/g, ' ')
    .trim()

/** A short OS family and version, without architecture guesses or host-specific paths. */
export const systemDetailOf = ({
  platform,
  version
}: {
  readonly platform: string
  readonly version?: string | undefined
}): string => {
  const system = systemNames[platform] ?? platform
  const clean = cleanVersion(version ?? '')
  if (!clean) return system

  return `${system} ${clean}`.slice(0, MAX_DETAIL_CHARS)
}

export const exposeSystemInfo = ({
  contextBridge,
  systemProcess
}: SystemInfoBridgeDeps): void => {
  const detail = systemDetailOf({
    platform: systemProcess.platform,
    version: systemProcess.getSystemVersion?.()
  })
  const systemInfo: SystemInfoBridge = { detail }

  contextBridge.exposeInMainWorld(SYSTEM_INFO_GLOBAL, systemInfo)
}
