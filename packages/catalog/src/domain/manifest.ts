// What Signet can install, as data. Release locations change (repositories move or disappear), so they live in a
// manifest that is updated remotely without an app release; the built-in copy is the fallback.
import { z } from 'zod'

import { isIconUrl, normaliseIconUrl } from '@catalog/domain/icon.ts'
import type { CatalogApp, Channel } from '@catalog/domain/types.ts'

const sha256 = z
  .string()
  .regex(/^[0-9a-f]{64}$/i, 'SHA-256 as 64 hex characters')

/** A GitHub release asset. `tag` pins one release; `tagPattern` follows the newest release whose tag fits it, paging up to four release-list pages; neither means the latest release. */
const githubSchema = z
  .object({
    repo: z.string().regex(/^[\w.-]+\/[\w.-]+$/, 'owner/name'),
    tag: z.string().min(1).optional(),
    /** Release tag pattern for repositories publishing several products; one `*` stands for any text. */
    tagPattern: z
      .string()
      .min(1)
      .refine((tag) => tag.split('*').length <= 2, 'at most one *')
      .optional(),
    /** The asset's name, e.g. `SideStore.ipa`; one `*` stands for any text (`StikDebug-*.ipa`). */
    asset: z
      .string()
      .min(1)
      .refine((name) => name.split('*').length <= 2, 'at most one *')
  })
  .refine(
    (location) => !(location.tag && location.tagPattern),
    'tag and tagPattern are alternatives'
  )

export const githubLocationSchema = z.object({
  github: githubSchema,
  sha256: sha256.optional()
})

export const urlLocationSchema = z.object({
  url: z.url().startsWith('https://'),
  // A direct download has no other integrity source, so its checksum is mandatory.
  sha256,
  size: z.number().int().positive().optional(),
  /** The app version inside the pinned file. Direct downloads cannot discover it, so review must record it. */
  version: z.string().min(1).max(64)
})

export const locationSchema = z.union([githubLocationSchema, urlLocationSchema])

export const releaseSchema = z
  .intersection(
    locationSchema,
    z.object({ mirrors: z.array(locationSchema).optional() })
  )
  .superRefine((release, context) => {
    const mirrors = release.mirrors ?? []
    if (mirrors.length === 0) return
    if (!release.sha256) {
      context.addIssue({
        code: 'custom',
        message: 'mirrors require the primary file to pin a checksum',
        path: ['mirrors']
      })
      return
    }
    mirrors.forEach((mirror, index) => {
      if (mirror.sha256 !== release.sha256)
        context.addIssue({
          code: 'custom',
          message: 'a mirror must pin the identical file',
          path: ['mirrors', index, 'sha256']
        })
    })
  })

const compatibilitySchema = z.object({
  /** Inclusive lower bound, e.g. "26.4". */
  iosFrom: z
    .string()
    .regex(/^\d+(\.\d+){0,2}$/)
    .optional(),
  /** Exclusive upper bound. */
  iosBefore: z
    .string()
    .regex(/^\d+(\.\d+){0,2}$/)
    .optional(),
  channel: z.enum(['stable', 'nightly']),
  note: z.string().optional()
})

export const appKinds = ['sidestore', 'livecontainer-sidestore', 'app'] as const

export const appSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  name: z.string().min(1),
  /** Original bundle identifier (before sideload renaming). */
  bundleId: z.string().min(1),
  kind: z.enum(appKinds),
  /** Short upstream-license review label shown in app details; the upstream license text controls. */
  license: z.string().min(1).optional(),
  /** Removing optional extensions would break core app functionality, so advanced installs must keep them. */
  extensionsRequired: z.boolean().optional(),
  /** Reviewed upstream intent that the main executable use Increased Memory Limit, when the distributed IPA is unsigned and cannot carry that declaration. */
  increasedMemoryLimit: z.boolean().optional(),
  /** An official raster app icon, fetched by the Engine and validated before display. */
  iconUrl: z
    .url()
    .startsWith('https://')
    .max(2048)
    .refine(isIconUrl)
    .transform((value) => normaliseIconUrl(value) ?? value)
    .optional(),
  /** The icon's background as `#rrggbb`, used behind transparent official artwork and the letter fallback. */
  tint: z
    .string()
    .regex(/^#[\da-f]{6}$/i)
    .optional(),
  minimumIos: z
    .string()
    .regex(/^\d+(\.\d+){0,2}$/)
    .optional(),
  channels: z.object({
    stable: releaseSchema.optional(),
    nightly: releaseSchema.optional()
  }),
  /** Which channel to recommend per iOS range (first match wins). */
  compatibility: z.array(compatibilitySchema).optional()
})

export const manifestSchema = z.object({
  version: z.literal(1),
  apps: z.array(appSchema).min(1)
})

const compareVersions = (a: string, b: string): number => {
  const pa = a.split('.').map(Number)
  const pb = b.split('.').map(Number)
  for (let i = 0; i < 3; i++) {
    const diff = (pa[i] ?? 0) - (pb[i] ?? 0)
    if (diff !== 0) return diff
  }
  return 0
}

/** The channel to recommend for this iOS version; an unbounded rule also applies when the version is unknown. */
export const recommendedChannel = (
  app: CatalogApp,
  iosVersion?: string
): Channel => {
  for (const rule of app.compatibility ?? []) {
    const bounded = rule.iosFrom || rule.iosBefore
    if (!iosVersion && bounded) continue
    const fromOk =
      !rule.iosFrom ||
      (iosVersion !== undefined &&
        compareVersions(iosVersion, rule.iosFrom) >= 0)
    const beforeOk =
      !rule.iosBefore ||
      (iosVersion !== undefined &&
        compareVersions(iosVersion, rule.iosBefore) < 0)
    if (fromOk && beforeOk && app.channels[rule.channel]) return rule.channel
  }
  return app.channels.stable ? 'stable' : 'nightly'
}

/** True when the device's iOS meets the app's minimum. */
export const supportsIos = (app: CatalogApp, iosVersion: string): boolean =>
  !app.minimumIos || compareVersions(iosVersion, app.minimumIos) >= 0
