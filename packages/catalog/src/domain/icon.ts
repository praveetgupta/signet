// Decorative remote artwork is still network input. Icons use the same ordinary-public-HTTPS boundary as the
// downloads and sources the renderer can name.
import { isPublicHttpsUrl } from '@signet/kernel'

/** True when a source icon link is safe to carry: public TLS without embedded identity material. */
export const isIconUrl = (value: string): boolean => isPublicHttpsUrl(value)

/** Canonical form used when catalog/source metadata and a query are compared. */
export const normaliseIconUrl = (value: string): string | undefined => {
  try {
    const url = new URL(value)

    return isIconUrl(url.href) ? url.href : undefined
  } catch {
    return undefined
  }
}
