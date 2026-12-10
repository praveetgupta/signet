import { describe, expect, it, vi } from 'vitest'

import { createFakeEngine } from '@rpc/__tests__/fake-engine.ts'
import { createEngineClient } from '@rpc/application/client.ts'
import { createRpcServer } from '@rpc/application/server.ts'
import type { ChooseIpas } from '@rpc/domain/ports/choose-ipas.ts'
import { createMemoryTransportPair } from '@rpc/infrastructure/memory-transport.ts'
import { bytesFileSource } from '@signet/kernel'

const setup = (chooseIpas?: ChooseIpas) => {
  const [serverEnd, clientEnd] = createMemoryTransportPair()
  createRpcServer({
    engine: createFakeEngine().engine,
    transport: serverEnd,
    resolveIpa: async () => bytesFileSource('app.ipa', new Uint8Array()),
    ...(chooseIpas ? { chooseIpas } : {})
  })

  return createEngineClient(clientEnd)
}

describe('engine.chooseIpas', () => {
  it("answers with the files the host's dialog picked, with the dialog's options", async () => {
    const picked = [{ path: '/Users/me/Game.ipa', name: 'Game.ipa', size: 42 }]
    const chooseIpas = vi.fn(async () => picked)
    const client = setup(chooseIpas)
    const options = { multiple: false, title: 'Choose another IPA' }

    expect(await client.chooseIpas(options)).toEqual(picked)
    expect(chooseIpas).toHaveBeenCalledWith(options)
  })

  it('answers with none when the host has no dialog', async () => {
    expect(await setup().chooseIpas()).toEqual([])
  })
})
