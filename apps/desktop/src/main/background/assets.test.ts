import { readFileSync } from 'node:fs'

import { describe, expect, it } from 'vitest'

const asset = (name: string) =>
  readFileSync(new URL(`../../../build/${name}`, import.meta.url))

const pngSize = (bytes: Buffer) => ({
  width: bytes.readUInt32BE(16),
  height: bytes.readUInt32BE(20)
})

describe('the packaged tray assets', () => {
  it('uses Electron’s recommended macOS template sizes', () => {
    expect(pngSize(asset('trayTemplate.png'))).toEqual({
      width: 16,
      height: 16
    })
    expect(pngSize(asset('trayTemplate@2x.png'))).toEqual({
      width: 32,
      height: 32
    })
  })

  it('ships a real multi-size Windows icon', () => {
    const bytes = asset('tray.ico')

    expect(bytes.subarray(0, 4)).toEqual(Buffer.from([0, 0, 1, 0]))
    expect(bytes.readUInt16LE(4)).toBeGreaterThanOrEqual(4)
  })
})
