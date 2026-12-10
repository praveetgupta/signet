import type { IpcMain } from 'electron'
import { describe, expect, it, vi } from 'vitest'

import { serveAttentionNotifications } from '@desktop/main/notifications/serve.ts'
import type { DesktopNotification } from '@desktop/main/notifications/types.ts'
import { ATTENTION_NOTIFICATION_CHANNEL } from '@desktop/shared/notifications.ts'
import { silentLogger } from '@signet/kernel'

type Handler = (event: unknown, input?: unknown) => Promise<boolean>

const setup = ({
  supported = true,
  emitShow = true,
  uniqueNotifications = false
}: {
  readonly supported?: boolean
  readonly emitShow?: boolean
  readonly uniqueNotifications?: boolean
} = {}) => {
  const handlers = new Map<string, Handler>()
  const ipc = {
    handle: vi.fn((channel: string, listener: Handler) =>
      handlers.set(channel, listener)
    )
  } as unknown as Pick<IpcMain, 'handle'>
  let at = 1_000
  let firstListeners: Map<string, () => void> | undefined
  const notifications: DesktopNotification[] = []
  const makeNotification = (record = true) => {
    const listeners = new Map<string, () => void>()
    firstListeners ??= listeners
    const item: DesktopNotification = {
      once: vi.fn((event: string, listener: () => void) => {
        listeners.set(event, listener)
      }),
      show: vi.fn(() => {
        if (emitShow) queueMicrotask(() => listeners.get('show')?.())
      }),
      close: vi.fn()
    }
    if (record) notifications.push(item)

    return item
  }
  const notification = makeNotification(false)
  const emit = (event: string) => firstListeners?.get(event)?.()
  const create = vi.fn((_input: { title: string; body: string }) =>
    uniqueNotifications ? makeNotification() : notification
  )
  const reveal = vi.fn()
  const handleActivation = vi.fn()
  const logger = {
    ...silentLogger,
    warn: vi.fn()
  }
  serveAttentionNotifications(ipc, {
    isSupported: () => supported,
    create,
    reveal,
    handleActivation,
    logger,
    now: () => at,
    showTimeoutMs: 5
  })

  return {
    handlers,
    notification,
    notifications,
    emit,
    create,
    reveal,
    handleActivation,
    logger,
    advance: (ms: number) => {
      at += ms
    }
  }
}

const input = {
  kind: 'automatic-refresh-question',
  title: ' Signet\nneeds attention ',
  body: ' Automatic\u0007refresh is\u202E waiting\u200Cnow\u200D.  '
}

describe('the attention-notification IPC service', () => {
  it('shows cleaned fixed-kind text and reveals Signet when clicked', async () => {
    const { handlers, create, notification, emit, reveal, handleActivation } =
      setup()

    expect(handleActivation).toHaveBeenCalledWith(reveal)

    await expect(
      handlers.get(ATTENTION_NOTIFICATION_CHANNEL)?.({}, input)
    ).resolves.toBe(true)
    expect(create).toHaveBeenCalledWith({
      title: 'Signet needs attention',
      body: 'Automatic refresh is waiting\u200Cnow\u200D.'
    })
    expect(notification.show).toHaveBeenCalledOnce()
    emit('click')
    expect(reveal).toHaveBeenCalledOnce()
  })

  it('caps renderer text at whole Unicode code points', async () => {
    const { handlers, create } = setup()

    await expect(
      handlers.get(ATTENTION_NOTIFICATION_CHANNEL)?.(
        {},
        {
          ...input,
          title: '🔒'.repeat(90),
          body: 'x'.repeat(200)
        }
      )
    ).resolves.toBe(true)
    const created = create.mock.calls[0]?.[0]
    expect(created).toBeDefined()
    expect([...(created?.title ?? '')]).toHaveLength(80)
    expect([...(created?.body ?? '')]).toHaveLength(180)
  })

  it('refuses unsupported notifications and malformed input', async () => {
    const unsupported = setup({ supported: false })
    await expect(
      unsupported.handlers.get(ATTENTION_NOTIFICATION_CHANNEL)?.({}, input)
    ).resolves.toBe(false)
    expect(unsupported.create).not.toHaveBeenCalled()

    const malformed = setup()
    for (const bad of [
      undefined,
      null,
      'x',
      { ...input, kind: 'other' },
      { ...input, title: 4 },
      { ...input, body: ' \n\t ' }
    ])
      await expect(
        malformed.handlers.get(ATTENTION_NOTIFICATION_CHANNEL)?.({}, bad)
      ).resolves.toBe(false)
    expect(malformed.create).not.toHaveBeenCalled()
  })

  it('coalesces repeats but rate-limits different attention', async () => {
    const { handlers, create, advance } = setup()
    const send = (kind: string) =>
      handlers.get(ATTENTION_NOTIFICATION_CHANNEL)?.({}, { ...input, kind })

    await expect(send(input.kind)).resolves.toBe(true)
    await expect(send(input.kind)).resolves.toBe(true)
    expect(create).toHaveBeenCalledOnce()
    await expect(send('automatic-refresh-failed')).resolves.toBe(false)
    advance(10_001)
    await expect(send('automatic-refresh-failed')).resolves.toBe(true)
    expect(create).toHaveBeenCalledTimes(2)
  })

  it('serializes concurrent requests so duplicates cannot race the limits', async () => {
    const { handlers, create } = setup()
    const send = () => handlers.get(ATTENTION_NOTIFICATION_CHANNEL)?.({}, input)

    const first = send()
    const second = send()
    await expect(first).resolves.toBe(true)
    await expect(second).resolves.toBe(true)
    expect(create).toHaveBeenCalledOnce()
  })

  it('stops even distinct notifications after a small hourly budget', async () => {
    const { handlers, create, advance } = setup()
    const send = (kind: string) =>
      handlers.get(ATTENTION_NOTIFICATION_CHANNEL)?.({}, { ...input, kind })

    for (let count = 0; count < 2; count += 1) {
      await expect(send(input.kind)).resolves.toBe(true)
      advance(10_001)
      await expect(send('automatic-refresh-failed')).resolves.toBe(true)
      // Let the same-kind coalescing window pass before the next pair; these still count toward the hourly budget.
      advance(50_001)
    }
    expect(create).toHaveBeenCalledTimes(4)
    await expect(send(input.kind)).resolves.toBe(false)

    advance(3_600_000)
    await expect(send(input.kind)).resolves.toBe(true)
  })

  it('closes the oldest notification when bounding live objects', async () => {
    const { handlers, create, notifications, advance } = setup({
      uniqueNotifications: true
    })
    const send = (kind: string) =>
      handlers.get(ATTENTION_NOTIFICATION_CHANNEL)?.({}, { ...input, kind })

    for (let count = 0; count < 17; count += 1) {
      await expect(
        send(count % 2 === 0 ? input.kind : 'automatic-refresh-failed')
      ).resolves.toBe(true)
      advance(3_600_000)
    }

    expect(create).toHaveBeenCalledTimes(17)
    expect(notifications).toHaveLength(17)
    expect(notifications[0]?.close).toHaveBeenCalledOnce()
    for (const notification of notifications.slice(1))
      expect(notification.close).not.toHaveBeenCalled()
  })

  it('answers false when the native notification fails or never confirms', async () => {
    const failed = setup({ emitShow: false })
    const failureAnswer = failed.handlers.get(ATTENTION_NOTIFICATION_CHANNEL)?.(
      {},
      input
    )
    failed.emit('failed')
    await expect(failureAnswer).resolves.toBe(false)
    expect(failed.notification.close).toHaveBeenCalledOnce()

    const silent = setup({ emitShow: false })
    await expect(
      silent.handlers.get(ATTENTION_NOTIFICATION_CHANNEL)?.({}, input)
    ).resolves.toBe(false)
    expect(silent.notification.close).toHaveBeenCalledOnce()
  })

  it('answers false instead of throwing when the host notification cannot be created', async () => {
    const { handlers, create, logger } = setup()
    create.mockImplementation(() => {
      throw new Error('no notification server')
    })

    await expect(
      handlers.get(ATTENTION_NOTIFICATION_CHANNEL)?.({}, input)
    ).resolves.toBe(false)
    expect(logger.warn).toHaveBeenCalledOnce()
  })
})
