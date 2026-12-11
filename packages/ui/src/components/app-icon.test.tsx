import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { AppIcon } from '@ui/components/app-icon.tsx'

const IMAGE = 'data:image/png;base64,aaaa'

/** The image must survive a name/colour change: React resets unchanged longhands when a shorthand is also styled. */
describe('AppIcon', () => {
  it('keeps its image when the tile colour changes on rerender', () => {
    const { container, rerender } = render(
      <AppIcon image={IMAGE} name="StikDebug" />
    )
    rerender(<AppIcon image={IMAGE} name="StikDebug copy" />)

    const tile = container.firstElementChild as HTMLElement
    expect(tile.style.getPropertyValue('background-image')).toContain(IMAGE)
    expect(tile.style.getPropertyValue('background-color')).not.toBe('')
  })
})
