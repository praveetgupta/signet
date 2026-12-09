/** A UDID safe to leave on screen: enough to tell devices apart, not the whole identifier. */
export const maskUdid = (udid: string): string => {
  if (udid.length <= 8) return '••••'
  return `${udid.slice(0, 4)}…${udid.slice(-4)}`
}
