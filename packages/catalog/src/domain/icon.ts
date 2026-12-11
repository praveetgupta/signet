// Decorative remote artwork is still network input. Icons must be ordinary public HTTPS hosts: credentials, IP
// literals, non-default ports, single-label intranet names and obvious local suffixes are refused before any request is made.
const LOCAL_HOST =
  /^(?:localhost|.*\.localhost|.*\.local|.*\.internal|.*\.lan|.*\.home\.arpa)\.?$/i
const IPV4_LITERAL = /^\d{1,3}(?:\.\d{1,3}){3}$/

/** True when a source icon link is safe to carry: public TLS without embedded identity material. */
export const isIconUrl = (value: string): boolean => {
  try {
    const url = new URL(value)
    const host = url.hostname.toLowerCase()

    return (
      url.protocol === 'https:' &&
      !url.username &&
      !url.password &&
      url.port === '' &&
      !IPV4_LITERAL.test(host) &&
      !host.startsWith('[') &&
      host.includes('.') &&
      !LOCAL_HOST.test(host)
    )
  } catch {
    return false
  }
}

/** Canonical form used when catalog/source metadata and a query are compared. */
export const normaliseIconUrl = (value: string): string | undefined => {
  try {
    const url = new URL(value)

    return isIconUrl(url.href) ? url.href : undefined
  } catch {
    return undefined
  }
}
