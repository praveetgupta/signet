import { describe, expect, it } from 'vitest'

import { ACCOUNT, UDID } from '@installer/__tests__/fakes.ts'
import { createHarness, scripted } from '@installer/__tests__/harness.ts'
import { PromptKind } from '@installer/domain/prompts.ts'
import type { RunEvent } from '@installer/engine/types.ts'
import type { PairingTarget } from '@signet/device'

const target = (
  bundleId: string,
  path: string,
  appName: string
): PairingTarget => ({ bundleId, path, appName })

const pairingTargets = [
  target(
    'com.SideStore.SideStore.TEAM000001',
    'Documents/PairingFile_Lockdown.plist',
    'SideStore'
  ),
  target(
    'com.SideStore.SideStore.TEAM000001',
    'Documents/Legacy.mobiledevicepairing',
    'SideStore'
  ),
  {
    ...target('com.stik.stikdebug', 'Documents/pairingFile.plist', 'StikDebug'),
    format: 'remote' as const
  }
]

describe('placePairing', () => {
  it('asks which apps get the pairing file and places it there', async () => {
    const h = createHarness({ device: { pairingTargets } })
    const prompts = scripted({
      [PromptKind.ChoosePairingApps]: () => ['com.stik.stikdebug']
    })
    const result = await h.engine.placePairing(
      { udid: UDID, accountId: ACCOUNT },
      { onPrompt: prompts }
    ).result
    expect(prompts.asked[0]?.data?.apps).toEqual([
      { bundleId: 'com.SideStore.SideStore.TEAM000001', appName: 'SideStore' },
      { bundleId: 'com.stik.stikdebug', appName: 'StikDebug' }
    ])
    expect(result.status === 'completed' && result.state.placed).toEqual([
      {
        bundleId: pairingTargets[2]?.bundleId,
        path: pairingTargets[2]?.path
      }
    ])
  })

  it('reports a remote-only app as placed when only its remote file lands', async () => {
    const playport: PairingTarget = {
      bundleId: 'dev.playport.app.TEAM000001',
      path: 'Documents/StikJIT/pairingFile.plist',
      format: 'remote',
      mode: 'container',
      appName: 'Playport'
    }
    const h = createHarness({
      device: { pairingTargets: [playport], remotePairing: true }
    })
    const events: RunEvent[] = []
    const run = h.engine.placePairing(
      { udid: UDID, accountId: ACCOUNT, bundleIds: [playport.bundleId] },
      { onPrompt: scripted() }
    )
    run.subscribe((event) => events.push(event))
    const result = await run.result

    expect(result.status === 'completed' && result.state.placed).toEqual([
      { bundleId: playport.bundleId, path: playport.path, mode: 'container' }
    ])
    expect(
      events.find(
        (event) => event.type === 'step-detail' && event.stepId === 'place'
      )
    ).toMatchObject({
      detail: { kind: 'pairing', apps: ['Playport'], remote: true }
    })
  })

  it('keeps existing files when asked to, without prompting for given apps', async () => {
    const h = createHarness({ device: { pairingTargets } })
    const prompts = scripted()
    await h.engine.placePairing(
      {
        udid: UDID,
        accountId: ACCOUNT,
        bundleIds: ['com.SideStore.SideStore.TEAM000001'],
        overwrite: 'keep-existing'
      },
      { onPrompt: prompts }
    ).result
    expect(prompts.asked).toEqual([])
    expect(h.devices.calls.placed).toEqual([
      [
        {
          bundleId: pairingTargets[0]?.bundleId,
          path: pairingTargets[0]?.path,
          appName: 'SideStore'
        }
      ]
    ])
  })

  it('does nothing when no pairing app is installed', async () => {
    const h = createHarness()
    const result = await h.engine.placePairing(
      { udid: UDID, accountId: ACCOUNT },
      { onPrompt: scripted() }
    ).result
    expect(result.status === 'completed' && result.state.placed).toEqual([])
    expect(h.devices.calls.placed).toEqual([])
  })
})
