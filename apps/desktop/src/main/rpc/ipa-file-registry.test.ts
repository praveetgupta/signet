import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, describe, expect, it } from 'vitest'

import { createIpaFileRegistry } from '@desktop/main/rpc/ipa-file-registry.ts'

const dirs: string[] = []
const tempDir = async () => {
  const dir = await mkdtemp(join(tmpdir(), 'signet-ipa-files-'))
  dirs.push(dir)
  return dir
}

afterEach(async () => {
  for (const dir of dirs.splice(0))
    await rm(dir, { recursive: true, force: true })
})

describe('createIpaFileRegistry', () => {
  it('issues unguessable reusable ids only for absolute app-archive paths', async () => {
    const dir = await tempDir()
    const path = join(dir, 'Game.IPA')
    const registry = createIpaFileRegistry()

    const id = registry.register(path)
    expect(id).toBeDefined()
    expect(id).not.toBe(path)
    expect(registry.register(path)).toBe(id)
    expect(registry.pathOf(id as string)).toBe(path)
    expect(
      registry.pathOf('ffffffff-ffff-ffff-ffff-ffffffffffff')
    ).toBeUndefined()
  })

  it('refuses relative paths and other extensions', async () => {
    const dir = await tempDir()
    const registry = createIpaFileRegistry()

    expect(registry.register('Downloads/Game.ipa')).toBeUndefined()
    expect(registry.register(join(dir, 'Game.zip'))).toBeDefined()
    expect(registry.register(join(dir, 'secret.rar'))).toBeUndefined()
    expect(registry.register(join(dir, 'notes.txt'))).toBeUndefined()
  })
})
