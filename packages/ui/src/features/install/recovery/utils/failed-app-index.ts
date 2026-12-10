const APP_STEP = /^(?:resolve|download|inspect|provision|sign|install)-(\d+)$/

/** Which app in an apps run a failure belongs to; input failures carry `sourceIndex` because they precede the steps. */
export const failedAppIndex = (
  stepId: string,
  data?: Readonly<Record<string, unknown>> | undefined
): number | undefined => {
  const digits = APP_STEP.exec(stepId)?.[1]
  if (!digits) {
    const index = data?.sourceIndex

    return typeof index === 'number' &&
      Number.isSafeInteger(index) &&
      index >= 0
      ? index
      : undefined
  }
  const index = Number(digits)

  return Number.isSafeInteger(index) ? index : undefined
}
