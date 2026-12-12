import { mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { describe, expect, it, vi } from 'vitest'

import { createIpaChooser } from '@desktop/main/rpc/choose-ipas.ts'
import { createIpaFileRegistry } from '@desktop/main/rpc/ipa-file-registry.ts'

describe('createIpaChooser', () => {
  it('opens the dialog for several .ipa files and answers with ids, names and sizes', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'signet-choose-'))
    const path = join(dir, 'Game.ipa')
    await writeFile(path, new Uint8Array(42))
    const showOpenDialog = vi.fn(async () => ({
      canceled: false,
      filePaths: [path]
    }))

    const files = createIpaFileRegistry()
    const chosen = await createIpaChooser({ showOpenDialog, files })()
    expect(chosen).toEqual([
      { id: expect.any(String), name: 'Game.ipa', size: 42 }
    ])
    expect(chosen[0]?.id).not.toBe(path)
    expect(files.pathOf(chosen[0]?.id ?? '')).toBe(path)
    expect(showOpenDialog).toHaveBeenCalledWith({
      properties: ['openFile', 'multiSelections'],
      filters: [{ name: 'IPA / Xcode export', extensions: ['ipa', 'zip'] }]
    })
  })

  it('opens the dialog for one replacement .ipa with the title the recovery gives', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'signet-choose-'))
    const path = join(dir, 'Game.ipa')
    await writeFile(path, new Uint8Array(42))
    const showOpenDialog = vi.fn(async () => ({
      canceled: false,
      filePaths: [path]
    }))

    const files = createIpaFileRegistry()
    const chosen = await createIpaChooser({ showOpenDialog, files })({
      multiple: false,
      title: 'Choose another IPA'
    })
    expect(chosen).toEqual([
      { id: expect.any(String), name: 'Game.ipa', size: 42 }
    ])
    expect(files.pathOf(chosen[0]?.id ?? '')).toBe(path)
    expect(showOpenDialog).toHaveBeenCalledWith({
      properties: ['openFile'],
      filters: [{ name: 'IPA / Xcode export', extensions: ['ipa', 'zip'] }],
      title: 'Choose another IPA'
    })
  })

  it('does not expose another archive type even if a dialog answers with one', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'signet-choose-'))
    const path = join(dir, 'secret.rar')
    await writeFile(path, 'secret')
    const showOpenDialog = vi.fn(async () => ({
      canceled: false,
      filePaths: [path]
    }))

    expect(
      await createIpaChooser({
        showOpenDialog,
        files: createIpaFileRegistry()
      })()
    ).toEqual([])
  })

  it('answers with nothing when the user cancels', async () => {
    const showOpenDialog = async () => ({ canceled: true, filePaths: [] })

    expect(
      await createIpaChooser({
        showOpenDialog,
        files: createIpaFileRegistry()
      })()
    ).toEqual([])
  })
})
