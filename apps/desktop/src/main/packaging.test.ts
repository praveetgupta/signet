import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'
import { parse } from 'yaml'

const builderConfig = (): Record<string, unknown> =>
  parse(
    readFileSync(
      fileURLToPath(new URL('../../electron-builder.yml', import.meta.url)),
      'utf8'
    )
  ) as Record<string, unknown>

describe('packaged Electron hardening', () => {
  it('keeps application code inside the asar and disables Node escape hatches', () => {
    const config = builderConfig()

    expect(config.asar).toBe(true)
    expect(config.electronFuses).toEqual({
      runAsNode: false,
      enableCookieEncryption: true,
      enableNodeOptionsEnvironmentVariable: false,
      enableNodeCliInspectArguments: false,
      enableEmbeddedAsarIntegrityValidation: true,
      onlyLoadAppFromAsar: true
    })
  })
})
