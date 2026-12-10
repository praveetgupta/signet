import {
  mkdirSync,
  readFileSync,
  renameSync,
  unlinkSync,
  writeFileSync
} from 'node:fs'
import { dirname } from 'node:path'

import type { BackgroundPreferenceStore } from '@desktop/main/background/types.ts'

const readEnabled = (file: string): boolean => {
  try {
    const parsed: unknown = JSON.parse(readFileSync(file, 'utf8'))

    return (
      typeof parsed === 'object' &&
      parsed !== null &&
      (parsed as { enabled?: unknown }).enabled === true
    )
  } catch {
    return false
  }
}

/** The background-mode preference as one tiny JSON file, written atomically so a crash cannot leave half of it. */
export const createBackgroundPreferenceStore = (
  file: string
): BackgroundPreferenceStore => {
  let enabled = readEnabled(file)

  return {
    isEnabled: () => enabled,
    setEnabled: (next) => {
      if (next === enabled) return
      mkdirSync(dirname(file), { recursive: true })
      const temporary = `${file}.${process.pid}.tmp`
      try {
        writeFileSync(
          temporary,
          `${JSON.stringify({ enabled: next })}\n`,
          'utf8'
        )
        renameSync(temporary, file)
      } catch (error) {
        try {
          unlinkSync(temporary)
        } catch {
          // Nothing useful to do with a cleanup failure here; the write error below is the one that matters.
        }
        throw error
      }
      enabled = next
    }
  }
}
