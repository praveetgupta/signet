// The fake Engine normally stays offline and answers every icon with one flat raster tile. Website screenshot
// generation is the one exception: it fetches the catalog's official upstream icons so the public pictures show
// what a real install shows. Ordinary tests never take that branch.
import { toBase64 } from '@signet/kernel'

const PLACEHOLDER_ICON =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNsaGj4DwAFhAJ/2e5MiAAAAABJRU5ErkJggg=='

const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
const starts = (bytes: Uint8Array, prefix: readonly number[]): boolean =>
  prefix.every((byte, index) => bytes[index] === byte)

const mimeType = (
  bytes: Uint8Array
): 'image/png' | 'image/jpeg' | 'image/webp' | undefined => {
  if (starts(bytes, PNG)) return 'image/png'
  if (starts(bytes, [0xff, 0xd8, 0xff])) return 'image/jpeg'
  if (
    starts(bytes, [0x52, 0x49, 0x46, 0x46]) &&
    starts(bytes.subarray(8), [0x57, 0x45, 0x42, 0x50])
  )
    return 'image/webp'
  return undefined
}

const fetchUpstreamIcon = async (url: string): Promise<string | undefined> => {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(10_000) })
    if (!response.ok) return undefined
    const bytes = new Uint8Array(await response.arrayBuffer())
    const mime = mimeType(bytes)

    return mime ? `data:${mime};base64,${toBase64(bytes)}` : undefined
  } catch {
    return undefined
  }
}

/** The fake icon answer; only the website-screenshot run is allowed to touch the network. */
export const fakeAppIcon = async (url: string): Promise<string | undefined> => {
  if (import.meta.env.VITE_WEBSITE_SCREENSHOTS === '1')
    return fetchUpstreamIcon(url)

  return PLACEHOLDER_ICON
}
