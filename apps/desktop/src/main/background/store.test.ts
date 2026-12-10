import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, describe, expect, it } from 'vitest'

import { createBackgroundPreferenceStore } from '@desktop/main/background/store.ts'

const dirs: string[] = []

const storePath = () => {
  const dir = mkdtempSync(join(tmpdir(), 'signet-background-'))
  dirs.push(dir)

  return join(dir, 'background-mode.json')
}

afterEach(() => {
  for (const dir of dirs.splice(0))
    rmSync(dir, { recursive: true, force: true })
})

describe('the background-mode preference store', () => {
  it('is off when there is no file or the file is malformed', () => {
    const missing = createBackgroundPreferenceStore(storePath())
    expect(missing.isEnabled()).toBe(false)

    const file = storePath()
    writeFileSync(file, '{not json', 'utf8')
    expect(createBackgroundPreferenceStore(file).isEnabled()).toBe(false)
  })

  it('persists the preference atomically enough for a fresh read to see it', () => {
    const file = storePath()
    const store = createBackgroundPreferenceStore(file)

    store.setEnabled(true)

    expect(store.isEnabled()).toBe(true)
    expect(createBackgroundPreferenceStore(file).isEnabled()).toBe(true)
    expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual({ enabled: true })

    store.setEnabled(false)
    expect(createBackgroundPreferenceStore(file).isEnabled()).toBe(false)
  })
})
