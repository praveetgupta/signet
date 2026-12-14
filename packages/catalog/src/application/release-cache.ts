// Last good release answers, saved outside memory so a release-host rate limit or an offline start does not empty the catalog.
// They are fallback metadata only: the SHA-256 they carry is still enforced before anything is installed.
import { z } from 'zod'

import type { CachedRelease } from '@catalog/application/types.ts'
import type { Channel } from '@catalog/domain/types.ts'
import type { CatalogDeps } from '@catalog/types.ts'
import { compact, utf8Decode, utf8Encode } from '@signet/kernel'

const keyFor = (
  appId: string,
  channel: Channel,
  version: string | undefined
): string =>
  `release/${encodeURIComponent(appId)}/${channel}/${encodeURIComponent(version ?? 'latest')}`

const cachedReleaseSchema = z.object({
  version: z.literal(1),
  fetchedAt: z.iso.datetime(),
  release: z.object({
    appId: z.string(),
    channel: z.enum(['stable', 'nightly']),
    version: z.string(),
    url: z.url().startsWith('https://'),
    fileName: z.string().min(1),
    size: z.number().int().nonnegative().optional(),
    sha256: z.string().regex(/^[0-9a-f]{64}$/),
    checksumSource: z
      .enum(['manifest', 'github-api', 'github-html'])
      .optional(),
    publishedAt: z.iso.datetime().optional(),
    from: z.enum(['primary', 'mirror'])
  })
})

export const readCachedRelease = async (
  deps: CatalogDeps,
  appId: string,
  channel: Channel,
  version?: string
): Promise<CachedRelease | undefined> => {
  const bytes = await deps.sourceStore.get(keyFor(appId, channel, version))
  if (!bytes) return undefined
  try {
    const parsed = cachedReleaseSchema.safeParse(JSON.parse(utf8Decode(bytes)))
    if (!parsed.success) return undefined
    const { fetchedAt, release } = parsed.data
    if (release.appId !== appId || release.channel !== channel) return undefined

    return {
      fetchedAt: new Date(fetchedAt),
      release: compact({
        ...release,
        publishedAt: release.publishedAt
          ? new Date(release.publishedAt)
          : undefined
      })
    }
  } catch {
    return undefined
  }
}

export const writeCachedRelease = async (
  deps: CatalogDeps,
  cached: CachedRelease,
  channel: Channel,
  version?: string
): Promise<void> => {
  const { release } = cached
  await deps.sourceStore.set(
    keyFor(release.appId, channel, version),
    utf8Encode(
      JSON.stringify({
        version: 1,
        fetchedAt: cached.fetchedAt.toISOString(),
        release: {
          ...release,
          ...(release.publishedAt
            ? { publishedAt: release.publishedAt.toISOString() }
            : {})
        }
      })
    )
  )
}
