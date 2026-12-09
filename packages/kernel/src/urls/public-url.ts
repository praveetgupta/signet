/**
 * The part of an HTTPS URL Signet may keep with an installed app. Queries and fragments often carry signed-download
 * tokens, so they are used for the one download the user asked for and then dropped.
 */
export const urlWithoutSecrets = (value: string): string => {
  const url = new URL(value)
  url.search = ''
  url.hash = ''

  return url.href
}
