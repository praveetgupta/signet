import { decodeUrlComponent } from '@signet/kernel'
import type { TranslationKey } from '@ui/i18n/setup/types.ts'

const HTTPS = 'https:'
const APP_ARCHIVE = /\.(ipa|zip)$/i

const parse = (value: string): URL | undefined => {
  try {
    return new URL(value.trim())
  } catch {
    return undefined
  }
}

/** Why a link can't be used: not a link, not https, or not to an app archive. Undefined when it can. */
export const linkProblem = (value: string): TranslationKey | undefined => {
  if (!value.trim()) return 'preload.link.required'
  const url = parse(value)
  if (!url) return 'preload.link.invalid'
  if (url.protocol !== HTTPS) return 'preload.link.httpsOnly'
  if (url.username || url.password) return 'preload.link.noCredentials'
  const path = decodeUrlComponent(url.pathname)
  if (path === undefined) return 'preload.link.invalid'
  if (!APP_ARCHIVE.test(path)) return 'preload.link.notIpa'
  return undefined
}

/** The last part of a link's path, for the list until the app is read ("MyApp.ipa"). */
export const linkLabel = (value: string): string => {
  const url = new URL(value.trim())
  const last = url.pathname.split('/').filter(Boolean).pop()

  return last ? (decodeUrlComponent(last) ?? last) : url.host
}

const SHA256 = /^[0-9a-f]{64}$/

/** A pasted SHA-256 without whitespace, in the lowercase form the protocol accepts. */
export const normaliseSha256 = (value: string): string =>
  value.replace(/\s+/g, '').toLowerCase()

/** Why a pasted optional checksum can't be used; undefined when empty or valid. */
export const checksumProblem = (value: string): TranslationKey | undefined => {
  if (!value.trim()) return undefined
  return SHA256.test(normaliseSha256(value))
    ? undefined
    : 'preload.link.checksumInvalid'
}
