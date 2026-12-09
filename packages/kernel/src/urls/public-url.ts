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
