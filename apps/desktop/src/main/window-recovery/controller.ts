import type {
  RendererRecoveryDecision,
  RendererRecoveryDetails,
  RendererRecoveryHandlerDeps,
  RendererRecoveryRequest,
  RendererRecoverySnapshot,
  RendererRecoveryWindow,
  UnresponsiveRendererRecoveryDeps
} from '@desktop/main/window-recovery/types.ts'

/** Renderer stops Signet may recover from by loading the page again; clean exits and deliberate kills are left alone. */
export const RECOVERABLE_RENDERER_REASONS: ReadonlySet<
  RendererRecoveryDetails['reason']
> = new Set([
  'unresponsive',
  'abnormal-exit',
  'crashed',
  'integrity-failure',
  'launch-failed',
  'memory-eviction',
  'oom'
])
/** Two quick retries can ride out a transient crash; more is a loop, not recovery. */
export const RENDERER_RECOVERY_MAX_ATTEMPTS = 2
export const RENDERER_RECOVERY_WINDOW_MS = 10 * 60 * 1000

const INITIAL_STATE: RendererRecoverySnapshot = { attempts: 0, since: 0 }

/** The small crash-loop guard: two reloads inside ten minutes, then stop instead of hiding a repeated crash. */
export const decideRendererRecovery = ({
  reason,
  isQuitting,
  now,
  state
}: RendererRecoveryRequest): RendererRecoveryDecision => {
  if (isQuitting || !RECOVERABLE_RENDERER_REASONS.has(reason))
    return { action: 'ignore', state }
  const inWindow =
    state.attempts > 0 && now - state.since < RENDERER_RECOVERY_WINDOW_MS
  const attempts = inWindow ? state.attempts : 0
  if (attempts >= RENDERER_RECOVERY_MAX_ATTEMPTS)
    return { action: 'stop', state }

  return {
    action: 'reload',
    state: {
      attempts: attempts + 1,
      since: inWindow ? state.since : now
    }
  }
}

/**
 * Reloads the one renderer after a crash so automatic refresh does not silently stop while the window is hidden.
 * Reloading uses the existing per-load RPC/update channels; repeated crashes close the unusable window rather than loop.
 */
export const createRendererRecoveryHandler = ({
  logger,
  isQuitting,
  now = Date.now
}: RendererRecoveryHandlerDeps) => {
  let state = INITIAL_STATE

  return (
    window: RendererRecoveryWindow,
    details: RendererRecoveryDetails
  ): void => {
    const decision = decideRendererRecovery({
      reason: details.reason,
      isQuitting: isQuitting(),
      now: now(),
      state
    })
    if (decision.action === 'ignore') return
    if (window.isDestroyed() || window.webContents.isDestroyed()) return
    state = decision.state

    if (decision.action === 'stop') {
      logger.error('the renderer stopped repeatedly; closing its window', {
        reason: details.reason
      })
      window.destroy()
      return
    }

    logger.warn('reloading the renderer after it stopped', {
      reason: details.reason
    })
    try {
      window.webContents.reload()
    } catch (error) {
      logger.error('could not reload the stopped renderer', { error })
      window.destroy()
    }
  }
}

/**
 * Electron documents recovery from `unresponsive` as force-crashing the unusable renderer, then reloading so the
 * page starts in a new process. That forced end is reported as `render-process-gone` too; consume it once here so
 * it is neither ignored as a deliberate kill nor counted as a second crash.
 */
export const createUnresponsiveRendererRecovery = ({
  logger,
  isQuitting,
  recover
}: UnresponsiveRendererRecoveryDeps) => {
  let expectingForcedRendererGone = false

  return {
    gone(
      window: RendererRecoveryWindow,
      details: RendererRecoveryDetails
    ): void {
      if (!expectingForcedRendererGone) {
        recover(window, details)
        return
      }
      expectingForcedRendererGone = false
      logger.info('the unresponsive renderer process was restarted', {
        reason: details.reason
      })
    },
    unresponsive(window: RendererRecoveryWindow): void {
      if (isQuitting()) return
      expectingForcedRendererGone = true
      try {
        window.webContents.forcefullyCrashRenderer()
      } catch (error) {
        expectingForcedRendererGone = false
        logger.error('could not restart the unresponsive renderer process', {
          error
        })
      }
      recover(window, { reason: 'unresponsive', exitCode: 0 })
    }
  }
}
