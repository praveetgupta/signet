import type { AutomaticAttentionOptions } from '@ui/features/apps/utils/types.ts'

/**
 * Gets attention without stealing focus when the host can notify. False means the desktop window should have been
 * shown but could not be; without a hidden-window host there is nothing to fail.
 */
export const automaticAttention = async ({
  focused,
  input,
  notifications,
  backgroundMode,
  logger
}: AutomaticAttentionOptions): Promise<boolean> => {
  if (focused) return true
  if (notifications) {
    try {
      if (await notifications.showAttention(input)) return true
    } catch (error) {
      logger.warn('could not show an automatic-refresh notification', {
        error,
        kind: input.kind
      })
    }
  }
  if (backgroundMode?.reveal === undefined) return true

  try {
    await backgroundMode.reveal()
    return true
  } catch (error) {
    logger.warn('automatic refresh could not show the window; trying later', {
      error,
      kind: input.kind
    })
    return false
  }
}
