/** SideStore's on-device install link expects an IPA itself, not a zipped Xcode export. */
export const isZippedDownload = (downloadUrl: string): boolean => {
  try {
    return new URL(downloadUrl).pathname.toLowerCase().endsWith('.zip')
  } catch {
    return false
  }
}
