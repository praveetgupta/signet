// Engine inputs as they cross the channel. An IPA cannot (a FileSource is a handle on the Engine's side), so the UI
// names it: a host-issued file id, a URL, or a catalog app; the server resolves the file id and carries a URL into the run.

import { z } from 'zod'

import { idSchema, textSchema } from '@rpc/domain/protocol/common.ts'
import { isPublicHttpsUrl } from '@signet/kernel'

const channelSchema = z.enum(['stable', 'nightly'])

// Conservative wire-size limits: far beyond real Apple ids and batch sizes, but never an unbounded message.
const udid = textSchema.max(128)
const accountId = textSchema.max(128)
const teamIdValue = textSchema.max(64)
const teamId = teamIdValue.optional()
const bundleId = textSchema.max(256)
const catalogAppId = textSchema.max(128)
const bundleIdBatchSchema = z.array(bundleId).max(200)
const MAX_URL_LENGTH = 4096

/** Refresh or Update: the original bundle id of the installed app the IPA must be (anything else is refused). */
const replaces = bundleId.optional()

/** Refresh or Update: the exact version this IPA must be, when changing versions would violate the run. */
const version = textSchema.max(128).optional()

/** Advanced install choices: identity, and whether optional extensions are removed before signing. */
const customizeSchema = z.object({
  displayName: z
    .string()
    .trim()
    .min(1)
    .max(100)
    .regex(/^[^\p{Cc}]+$/u)
    .optional(),
  bundleId: z
    .string()
    .trim()
    .min(1)
    .max(155)
    .regex(
      /^[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?)+$/
    )
    .optional(),
  stripExtensions: z.boolean().optional()
})

const fileIpaSchema = z.object({
  kind: z.literal('file'),
  fileId: idSchema,
  replaces,
  version,
  customize: customizeSchema.optional()
})

/** A public HTTPS URL; local-network targets and embedded credentials must never be reachable through the renderer. */
export const publicHttpsUrlSchema = z
  .url({ protocol: /^https$/ })
  .max(MAX_URL_LENGTH)
  .refine(isPublicHttpsUrl, {
    message:
      'links must be public HTTPS without credentials, IP literals, local names or non-default ports'
  })

// Downloads go over HTTPS only, like the catalog's.
const urlIpaSchema = z.object({
  kind: z.literal('url'),
  url: publicHttpsUrlSchema,
  /** Optional SHA-256, lowercase hex, the download must match before it is kept or reused. */
  sha256: z
    .string()
    .regex(/^[0-9a-f]{64}$/)
    .optional(),
  replaces,
  version,
  customize: customizeSchema.optional()
})

const catalogIpaSchema = z.object({
  kind: z.literal('catalog'),
  appId: catalogAppId,
  channel: channelSchema.optional(),
  version,
  /** Refresh: the release/tag to fetch when it is not the bundle's own version numbering. */
  releaseVersion: version,
  customize: customizeSchema.optional()
})

export const externalIpaSchema = z.discriminatedUnion('kind', [
  fileIpaSchema,
  urlIpaSchema
])

/** An app Signet installed before, signed again from its kept IPA (Refresh). */
const installedIpaSchema = z.object({
  kind: z.literal('installed'),
  bundleId
})

export const ipaSourceSchema = z.discriminatedUnion('kind', [
  fileIpaSchema,
  urlIpaSchema,
  catalogIpaSchema,
  installedIpaSchema
])

export const installedAppsQuerySchema = z.object({
  udid,
  teamIds: z.array(teamIdValue).max(100)
})

export const pairingTargetQuerySchema = installedAppsQuerySchema.extend({
  bundleId
})

/** The Engine checks the path again (Documents or Library, a pairing file's name). */
export const placeAppPairingInputSchema = pairingTargetQuerySchema.extend({
  path: textSchema.max(200).optional()
})

export const removeAppInputSchema = z.object({
  udid,
  bundleId
})

/** Try anyway: create App IDs though Apple's (negative) count says none are left. */
const tryAnyway = z.boolean().optional()

const accountSchema = { udid, accountId }

export const teamQuerySchema = z.object({ accountId, teamId })

export const planInstallInputSchema = z.object({
  ...accountSchema,
  teamId,
  source: ipaSourceSchema
})

export const installSideStoreInputSchema = z.object({
  ...accountSchema,
  teamId,
  channel: channelSchema.optional(),
  variant: z.enum(['sidestore', 'livecontainer']),
  tryAnyway
})

export const installAppsInputSchema = z.object({
  ...accountSchema,
  teamId,
  apps: z.array(ipaSourceSchema).max(100),
  tryAnyway,
  /** Save signed .ipa instead: the apps (by position) to save in a folder the host's dialog gave an id to. */
  save: z
    .object({
      folderId: textSchema.max(64),
      apps: z.array(z.number().int().nonnegative().max(999)).max(100)
    })
    .optional()
})

export const refreshPlanQuerySchema = z.object({
  ...accountSchema,
  teamId,
  bundleIds: bundleIdBatchSchema
})

export const checkSideStoreQuerySchema = z.object({ ...accountSchema, teamId })

/** Repair SideStore: the fixes the check called for. */
export const repairSideStoreInputSchema = z.object({
  ...accountSchema,
  teamId,
  channel: channelSchema.optional(),
  bundleId,
  customize: customizeSchema.optional(),
  reinstall: z.boolean(),
  profile: z.boolean(),
  pairing: z.boolean(),
  tryAnyway
})

/** Refresh: new profiles for the apps in `profiles`, `apps` signed and installed again. */
export const refreshAppsInputSchema = z.object({
  ...accountSchema,
  teamId,
  profiles: bundleIdBatchSchema,
  apps: z.array(ipaSourceSchema).max(100),
  tryAnyway
})

export const placePairingInputSchema = z.object({
  ...accountSchema,
  bundleIds: bundleIdBatchSchema.optional(),
  overwrite: z.enum(['replace', 'keep-existing']).optional()
})

const MAX_SERVER_NAME_LENGTH = 80

/** An anisette server's address: http allowed, for a server the user runs themselves. */
export const anisetteAddressSchema = z.url({ protocol: /^https?$/ }).max(2048)

const anisetteServerSchema = z.object({
  name: textSchema.max(MAX_SERVER_NAME_LENGTH),
  address: anisetteAddressSchema
})

/** A server the user adds or edits; the Engine checks the name and address again. */
export const anisetteServerInputSchema = z.object({
  name: z.string().max(MAX_SERVER_NAME_LENGTH),
  address: z.string().max(2048)
})

export const anisetteChoiceSchema = z.discriminatedUnion('mode', [
  z.object({ mode: z.literal('automatic') }),
  z.object({
    mode: z.literal('chosen'),
    server: anisetteServerSchema.optional()
  })
])

/** An Apple TV or Vision Pro showing its pairing screen, as the search found it. */
export const pairableDeviceSchema = z.object({
  id: textSchema.max(512),
  name: textSchema.max(256),
  model: textSchema.max(128).optional(),
  address: textSchema.max(64),
  port: z.number().int().min(1).max(65_535)
})

/** The code comes later, as a prompt answer, once the device shows it. */
export const pairByCodeInputSchema = z.object({ target: pairableDeviceSchema })

/** The password and any second factor come later, as prompt answers, so they never sit in the run's input. */
export const signInInputSchema = z.object({
  appleId: textSchema.max(320),
  rememberPassword: z.boolean().optional(),
  accountId: accountId.optional()
})
