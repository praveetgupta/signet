// What's saved about app sources: the ones the user added (in order) and the ones turned off, plus each source's last
// good copy. A file that can't be read is treated as empty rather than failing Preload.
import { z } from 'zod'

import { isIconUrl } from '@catalog/domain/icon.ts'
import type { SourceStore } from '@catalog/domain/ports/source-store.ts'
import type { SourceContent } from '@catalog/domain/types.ts'
import { urlWithoutCredentials, utf8Decode, utf8Encode } from '@signet/kernel'

const STATE_KEY = 'sources'
const copyKey = (id: string) => `source/${id}`

const stateSchema = z.object({
  added: z.array(z.object({ url: z.string() })),
  disabled: z.array(z.string())
})

export type SourceState = z.infer<typeof stateSchema>

const versionSchema = z.object({
  version: z.string(),
  date: z.string().optional(),
  downloadUrl: z.string(),
  size: z.number().optional(),
  minOsVersion: z.string().optional()
})

const copySchema = z.object({
  fetchedAt: z.iso.datetime(),
  content: z.object({
    name: z.string(),
    subtitle: z.string().optional(),
    website: z.string().optional(),
    skipped: z.number(),
    apps: z.array(
      z.object({
        bundleId: z.string(),
        name: z.string(),
        developer: z.string().optional(),
        subtitle: z.string().optional(),
        description: z.string().optional(),
        tint: z.string().optional(),
        iconUrl: z
          .url()
          .startsWith('https://')
          .max(2048)
          .refine(isIconUrl)
          .optional(),
        versions: z.array(versionSchema)
      })
    )
  })
})

const hasCredentials = (value: string): boolean => {
  try {
    const url = new URL(value)

    return Boolean(url.username || url.password)
  } catch {
    return false
  }
}

const withoutCredentials = (value: string): string => {
  try {
    const url = new URL(value)

    return url.username || url.password ? urlWithoutCredentials(value) : value
  } catch {
    return value
  }
}

const cleanState = (
  state: SourceState
): {
  state: SourceState
  moves: ReadonlyMap<string, string>
  changed: boolean
} => {
  let changed = false
  const moves = new Map<string, string>()
  const seen = new Set<string>()
  const added: SourceState['added'] = []
  for (const entry of state.added) {
    const url = withoutCredentials(entry.url)
    if (url !== entry.url) {
      changed = true
      moves.set(entry.url, url)
    }
    if (seen.has(url)) {
      changed = true
      continue
    }
    seen.add(url)
    added.push({ url })
  }
  const disabledSeen = new Set<string>()
  const disabled: string[] = []
  for (const id of state.disabled) {
    const clean = withoutCredentials(id)
    if (clean !== id || disabledSeen.has(clean)) changed = true
    if (disabledSeen.has(clean)) continue
    disabledSeen.add(clean)
    disabled.push(clean)
  }

  return { state: { added, disabled }, moves, changed }
}

/** Saved copies can predate credential rejection: drop versions whose download needs them, as a fresh fetch would. */
const cleanCopy = (
  content: SourceContent
): { content: SourceContent; changed: boolean } => {
  let changed = false
  let skipped = content.skipped
  const apps = content.apps.flatMap((app) => {
    const versions = app.versions.filter((version) => {
      const refused = hasCredentials(version.downloadUrl)
      if (refused) changed = true

      return !refused
    })
    if (versions.length === app.versions.length) return [app]
    if (versions.length === 0) {
      skipped += 1

      return []
    }

    return [{ ...app, versions }]
  })

  return changed
    ? { content: { ...content, apps, skipped }, changed }
    : { content, changed }
}

const EMPTY: SourceState = { added: [], disabled: [] }

const readJson = async <T>(
  store: SourceStore,
  key: string,
  schema: z.ZodType<T>
): Promise<T | undefined> => {
  const bytes = await store.get(key)

  if (!bytes) return
  try {
    const parsed = schema.safeParse(JSON.parse(utf8Decode(bytes)))

    return parsed.success ? parsed.data : undefined
  } catch {
    return undefined
  }
}

const writeJson = (store: SourceStore, key: string, value: unknown) =>
  store.set(key, utf8Encode(JSON.stringify(value)))

export const readState = async (store: SourceStore): Promise<SourceState> => {
  const state = (await readJson(store, STATE_KEY, stateSchema)) ?? EMPTY
  const migration = cleanState(state)

  if (!migration.changed) return state
  for (const [from, to] of migration.moves) {
    try {
      const copy = await readCopy(store, from)
      if (copy && !(await readCopy(store, to)))
        await writeCopy(store, to, copy.fetchedAt, copy.content)
      await deleteCopy(store, from)
    } catch {
      // A source list must not fail because a one-time migration could not move a copy.
    }
  }
  try {
    await writeState(store, migration.state)
  } catch {
    // The cleaned in-memory state still protects this run when the write fails.
  }

  return migration.state
}

export const writeState = (store: SourceStore, state: SourceState) =>
  writeJson(store, STATE_KEY, state)

/** A source's last good copy, with when it was read. */
export const readCopy = async (
  store: SourceStore,
  id: string
): Promise<{ fetchedAt: Date; content: SourceContent } | undefined> => {
  const copy = await readJson(store, copyKey(id), copySchema)

  if (!copy) return undefined

  const fetchedAt = new Date(copy.fetchedAt)
  const cleaned = cleanCopy(copy.content as SourceContent)
  if (cleaned.changed) {
    try {
      await writeCopy(store, id, fetchedAt, cleaned.content)
    } catch {
      // A read must not fail because the one-time migration could not be written.
    }
  }

  return { fetchedAt, content: cleaned.content }
}

export const writeCopy = (
  store: SourceStore,
  id: string,
  fetchedAt: Date,
  content: SourceContent
) =>
  writeJson(store, copyKey(id), { fetchedAt: fetchedAt.toISOString(), content })

export const deleteCopy = (store: SourceStore, id: string) =>
  store.delete(copyKey(id))
