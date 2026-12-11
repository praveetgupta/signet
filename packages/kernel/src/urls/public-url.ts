const LOCAL_HOST =
  /^(?:localhost|.*\.localhost|.*\.local|.*\.internal|.*\.lan|.*\.home\.arpa)\.?$/i
const IPV4_LITERAL = /^\d{1,3}(?:\.\d{1,3}){3}$/

/**
 * True for an ordinary public HTTPS link Signet may fetch for renderer-supplied content. IP literals, single-label
 * intranet names, obvious local suffixes, embedded credentials and non-default ports are refused before any request;
 * this is necessary input validation, not complete SSRF protection against DNS answers or open redirects.
 */
export const isPublicHttpsUrl = (value: string): boolean => {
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

/** The URL with any embedded user name or password removed. */
export const urlWithoutCredentials = (value: string): string => {
  const url = new URL(value)
  url.username = ''
  url.password = ''

  return url.href
}

/**
 * The part of an HTTPS URL Signet may keep with an installed app. Credentials, queries and fragments can carry
 * signed-download tokens, so they are used for the one download the user asked for and then dropped.
 */
export const urlWithoutSecrets = (value: string): string => {
  const url = new URL(urlWithoutCredentials(value))
  url.search = ''
  url.hash = ''

  return url.href
}
