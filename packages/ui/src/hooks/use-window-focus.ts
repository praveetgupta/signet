import { useEffect, useState } from 'react'

/** Whether this window has focus, updating when the user leaves it or comes back. */
export const useWindowFocus = (): boolean => {
  const [focused, setFocused] = useState(() => document.hasFocus())

  useEffect(() => {
    const update = () => setFocused(document.hasFocus())
    update()
    window.addEventListener('focus', update)
    window.addEventListener('blur', update)

    return () => {
      window.removeEventListener('focus', update)
      window.removeEventListener('blur', update)
    }
  }, [])

  return focused
}
