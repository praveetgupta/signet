// Keeps the signed no-release Apple configuration inside the same strict rules the app applies before trusting it.
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

import {
  REMOTE_APPLE_CONFIG_MAX_BYTES,
  validateRemoteAppleConfig
} from '../packages/apple/src/domain/remote-config.ts'

const path = new URL('../apple/config.json', import.meta.url)
const bytes = readFileSync(path)
if (bytes.byteLength > REMOTE_APPLE_CONFIG_MAX_BYTES)
  throw new Error(
    `apple/config.json is ${bytes.byteLength} bytes, over ${REMOTE_APPLE_CONFIG_MAX_BYTES}`
  )
const validation = validateRemoteAppleConfig(
  JSON.parse(bytes.toString('utf8')) as unknown
)
if (!validation.ok) throw new Error(validation.reason)

const previousText = (): string | undefined => {
  if (!process.argv.includes('--git')) return undefined
  try {
    execFileSync('git', ['rev-parse', '--verify', 'HEAD^'], {
      stdio: 'ignore'
    })
  } catch {
    throw new Error(
      'git HEAD parent is unavailable; checkout with fetch-depth 2'
    )
  }
  try {
    execFileSync('git', ['cat-file', '-e', 'HEAD^:apple/config.json'], {
      stdio: 'ignore'
    })
  } catch {
    return undefined
  }

  return execFileSync('git', ['show', 'HEAD^:apple/config.json'], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore']
  })
}

const previous = previousText()
if (previous !== undefined && previous !== bytes.toString('utf8')) {
  const previousValidation = validateRemoteAppleConfig(
    JSON.parse(previous) as unknown
  )
  if (!previousValidation.ok)
    throw new Error(
      `previous apple config is invalid: ${previousValidation.reason}`
    )
  if (validation.config.version <= previousValidation.config.version)
    throw new Error(
      `apple config changed without increasing version ${previousValidation.config.version}`
    )
}
console.log(`apple config ${validation.config.version} is valid`)
