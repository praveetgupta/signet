import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, describe, expect, it, vi } from 'vitest'

import { createIpaFileRegistry } from '@desktop/main/rpc/ipa-file-registry.ts'
import { serveIpaFileRegistration } from '@desktop/main/rpc/register-ipa-files.ts'
import { IPA_FILE_REGISTRATION_CHANNEL } from '@desktop/shared/file-references.ts'

const dirs: string[] = []

afterEach(async () => {
  for (const dir of dirs.splice(0))
    await rm(dir, { recursive: true, force: true })
})

describe('serveIpaFileRegistration', () => {
  it('registers only app-archive paths the preload sends, and never answers with the path', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'signet-register-ipa-'))
    dirs.push(dir)
    const path = join(dir, 'Game.ipa')
    const handlers = new Map<
      string,
      (event: unknown, path: unknown) => unknown
    >()
    serveIpaFileRegistration(
      {
        handle: vi.fn((channel, listener) => handlers.set(channel, listener))
      },
      createIpaFileRegistry()
    )
    const register = handlers.get(IPA_FILE_REGISTRATION_CHANNEL)

    expect(register).toBeDefined()
    const id = register?.({}, path) as string
    expect(id).toBeDefined()
    expect(id).not.toBe(path)
    expect(register?.({}, join(dir, 'Game.zip'))).toBeDefined()
    expect(register?.({}, join(dir, 'secret.rar'))).toBeNull()
    expect(register?.({}, 42)).toBeNull()
  })
})
