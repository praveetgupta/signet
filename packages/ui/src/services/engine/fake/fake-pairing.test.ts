import { describe, expect, it } from 'vitest'

import { createFakePairing } from '@ui/services/engine/fake/fake-pairing.ts'

describe('createFakePairing', () => {
  it('gives Feather both key families when a new remote pairing is placed', async () => {
    const pairing = createFakePairing(async () => {})

    await pairing.newRemotePairing({ udid: 'udid', teamIds: [] })
    const feather = (
      await pairing.pairingFiles({ udid: 'udid', teamIds: [] })
    ).find((app) => app.bundleId.startsWith('thewonderofyou.Feather.'))

    expect(feather?.classic).toBe('this-computer')
    expect(feather?.remote).toBe('accepted')
  })

  it('keeps Reynard remote-only when a new remote pairing is placed', async () => {
    const pairing = createFakePairing(async () => {})

    await pairing.newRemotePairing({ udid: 'udid', teamIds: [] })
    const reynard = (
      await pairing.pairingFiles({ udid: 'udid', teamIds: [] })
    ).find((app) => app.bundleId.startsWith('com.minh-ton.Reynard.'))

    expect(reynard?.classic).toBeUndefined()
    expect(reynard?.remote).toBe('accepted')
  })
})
