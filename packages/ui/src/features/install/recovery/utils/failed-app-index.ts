const APP_STEP = /^(?:download|inspect|provision|sign|install)-(\d+)$/

/** Which app in an apps run a numbered per-app step belongs to; undefined for account/device-wide steps. */
export const failedAppIndex = (stepId: string): number | undefined => {
  const digits = APP_STEP.exec(stepId)?.[1]
  if (!digits) return undefined
  const index = Number(digits)

  return Number.isSafeInteger(index) ? index : undefined
}
