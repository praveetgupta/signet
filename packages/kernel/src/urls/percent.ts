/** `decodeURIComponent` without throwing: `undefined` means the percent encoding itself is malformed. */
export const decodeUrlComponent = (value: string): string | undefined => {
  try {
    return decodeURIComponent(value)
  } catch {
    return undefined
  }
}
