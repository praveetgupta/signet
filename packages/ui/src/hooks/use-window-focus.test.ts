import { fireEvent, renderHook } from '@testing-library/react'
import { describe, expect, it, onTestFinished, vi } from 'vitest'

import { useWindowFocus } from '@ui/hooks/use-window-focus.ts'

describe('useWindowFocus', () => {
  it('follows window focus and blur events', () => {
    const hasFocus = vi.spyOn(document, 'hasFocus').mockReturnValue(true)
    onTestFinished(() => hasFocus.mockRestore())
    const { result, unmount } = renderHook(() => useWindowFocus())
    expect(result.current).toBe(true)

    hasFocus.mockReturnValue(false)
    fireEvent.blur(window)
    expect(result.current).toBe(false)

    hasFocus.mockReturnValue(true)
    fireEvent.focus(window)
    expect(result.current).toBe(true)

    unmount()
  })
})
