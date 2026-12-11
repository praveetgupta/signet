import { describe, expect, it } from 'vitest'

import { createPreloadStore } from '@ui/state/preload/preload-store.ts'

const stik = {
  label: 'StikDebug',
  iconUrl: 'https://icons.example.com/stikdebug.png',
  tint: '#19202c',
  source: { kind: 'catalog' as const, appId: 'stikdebug' }
}
const game = {
  label: 'MyGame.ipa',
  size: 48,
  source: { kind: 'file' as const, fileId: '/Users/me/MyGame.ipa' }
}

describe('createPreloadStore', () => {
  it('adds apps once each, and removes and clears them', () => {
    const store = createPreloadStore()
    const seen: number[] = []
    store.subscribe(() => seen.push(store.getState().length))

    store.add([stik, game])
    store.add([{ ...game, label: 'again.ipa' }, stik])
    expect(store.getState().map((item) => item.label)).toEqual([
      'StikDebug',
      'MyGame.ipa'
    ])
    const [first] = store.getState()
    store.remove(first?.id ?? '')
    expect(store.getState().map((item) => item.label)).toEqual(['MyGame.ipa'])
    store.clear()
    expect(store.getState()).toEqual([])
    expect(seen).toEqual([2, 1, 0])
  })

  it('copies an app source as a separate row without sharing later choices', () => {
    const store = createPreloadStore()
    store.add([stik])
    const original = store.getState()[0]
    if (!original) throw new Error('no original')

    const copied = store.copy(original.id)
    expect(copied).toBeDefined()
    expect(copied).not.toBe(original.id)
    expect(store.getState()).toHaveLength(2)
    expect(store.getState()[1]?.source).toEqual(original.source)
    expect(store.getState()[1]?.iconUrl).toBe(original.iconUrl)
    expect(store.getState()[1]?.tint).toBe(original.tint)

    store.setCustomize(copied ?? '', { bundleId: 'dev.signet.copy' })
    expect(store.getState()[0]?.source).toEqual(stik.source)
    expect(store.getState()[1]?.source).toMatchObject({
      customize: { bundleId: 'dev.signet.copy' }
    })
    expect(store.copy('missing')).toBeUndefined()
  })

  it('sets, replaces and clears advanced identity choices on an app source', () => {
    const store = createPreloadStore()
    store.add([stik])
    const id = store.getState()[0]?.id ?? ''

    store.setCustomize(id, {
      displayName: 'Custom App',
      bundleId: 'dev.signet.custom'
    })
    expect(store.getState()[0]?.source).toMatchObject({
      customize: { displayName: 'Custom App', bundleId: 'dev.signet.custom' }
    })
    store.setCustomize(id, { displayName: 'Only Name' })
    expect(store.getState()[0]?.source).toMatchObject({
      customize: { displayName: 'Only Name' }
    })
    const source = store.getState()[0]?.source
    if (!source || source.kind === 'installed') throw new Error('no source')
    expect(source.customize?.bundleId).toBeUndefined()
    store.setCustomize(id, undefined)
    expect(store.getState()[0]?.source).toEqual(stik.source)
  })

  it('keeps a refused file by its name', () => {
    const store = createPreloadStore()
    store.add([{ label: 'notes.txt', refused: 'not-ipa' }])
    store.add([{ label: 'notes.txt', refused: 'not-ipa' }])
    expect(store.getState()).toHaveLength(1)
  })
})
