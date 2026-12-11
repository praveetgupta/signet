import { describe, expect, it } from 'vitest'

import {
  doneOpenKeyOf,
  doneTitleKeyOf,
  runTitleKeyOf
} from '@ui/features/install/run/constants.ts'
import type { RunTarget } from '@ui/features/install/run/types.ts'

const target = (saveMode: RunTarget['saveMode']): RunTarget => ({
  kind: 'apps',
  app: 'MyGame',
  count: 1,
  channel: undefined,
  saveMode,
  deviceName: 'iPhone',
  appleId: 'apple@example.com'
})

describe('save-aware run copy', () => {
  it('uses save-only copy while running, after completion, and after failure', () => {
    const saveOnly = target('all')

    expect(runTitleKeyOf(saveOnly, 'running')).toBe(
      'preload.run.title.runningSaved'
    )
    expect(runTitleKeyOf(saveOnly, 'completed')).toBe(
      'preload.run.title.completedSaved'
    )
    expect(runTitleKeyOf(saveOnly, 'failed')).toBe(
      'preload.run.title.failedSaved'
    )
    expect(doneTitleKeyOf(saveOnly)).toBe('preload.run.title.completedSaved')
    expect(doneOpenKeyOf(saveOnly)).toBe('preload.done.openSaved')
  })

  it('uses mixed copy while running, after completion, and after failure', () => {
    const mixed = target('some')

    expect(runTitleKeyOf(mixed, 'waiting')).toBe(
      'preload.run.title.runningMixed'
    )
    expect(runTitleKeyOf(mixed, 'completed')).toBe(
      'preload.run.title.completedMixed'
    )
    expect(runTitleKeyOf(mixed, 'failed')).toBe('preload.run.title.failedMixed')
    expect(doneTitleKeyOf(mixed)).toBe('preload.run.title.completedMixed')
    expect(doneOpenKeyOf(mixed)).toBe('preload.done.openMixed')
  })

  it('keeps install and cancellation copy unchanged', () => {
    const installed = target('none')
    const saveOnly = target('all')

    expect(runTitleKeyOf(installed, 'running')).toBe(
      'preload.run.title.running'
    )
    expect(runTitleKeyOf(installed, 'completed')).toBe(
      'preload.run.title.completed'
    )
    expect(runTitleKeyOf(saveOnly, 'cancelled')).toBe(
      'install.run.title.cancelled'
    )
    expect(doneTitleKeyOf(installed)).toBe('preload.done.title')
    expect(doneOpenKeyOf(installed)).toBe('preload.done.open')
  })
})
