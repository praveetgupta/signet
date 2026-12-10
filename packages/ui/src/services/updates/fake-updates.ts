// Development only: `?update=<phase>` shows the update screen in a browser, as the desktop app would on launch.
import type { UpdateSource, UpdateState } from '@signet/rpc'
import { createFixedUpdateSource } from '@ui/services/updates/fixed-update-source.ts'

const NEXT = '0.1.0-alpha.99'
const RELEASE = `https://github.com/praveetgupta/signet/releases/tag/v${NEXT}`

/** A sample state for each phase. */
const sampleStates: Readonly<Record<string, UpdateState>> = {
  checking: { phase: 'checking' },
  downloading: {
    phase: 'downloading',
    version: NEXT,
    transferred: 41_000_000,
    total: 102_000_000,
    bytesPerSecond: 6_400_000
  },
  installing: { phase: 'installing', version: NEXT },
  failed: {
    phase: 'failed',
    version: NEXT,
    reason: 'net::ERR_CONNECTION_RESET',
    url: RELEASE
  },
  manual: {
    phase: 'manual',
    version: NEXT,
    packageType: 'msi',
    fileName: `Signet-${NEXT}-win-x64.msi`,
    url: RELEASE
  },
  // The Intel build running under Rosetta on an Apple silicon Mac.
  rosetta: {
    phase: 'idle',
    nativeBuild: {
      url: 'https://github.com/praveetgupta/signet/releases/latest'
    }
  }
}

const SETTLED = new Set(['idle', 'failed', 'manual'])
const SCRIPTED_CHECK_MS = 700

/** The browser pretend-updater: idle until asked, then a short check finds the sample manual update. */
const createScriptedUpdates = (): UpdateSource => {
  let state: UpdateState = { phase: 'idle' }
  let timer: ReturnType<typeof setTimeout> | undefined
  const listeners = new Set<(state: UpdateState) => void>()
  const set = (next: UpdateState) => {
    state = next
    for (const listener of [...listeners]) listener(next)
  }

  return {
    current: () => state,
    subscribe: (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    retry: () => {
      if (!SETTLED.has(state.phase)) return
      if (timer) clearTimeout(timer)
      set({ phase: 'checking' })
      timer = setTimeout(() => {
        set(sampleStates.manual ?? { phase: 'idle' })
      }, SCRIPTED_CHECK_MS)
    }
  }
}

export const updatesFromSearch = (search: string): UpdateSource => {
  const sample = sampleStates[new URLSearchParams(search).get('update') ?? '']

  return sample ? createFixedUpdateSource(sample) : createScriptedUpdates()
}
