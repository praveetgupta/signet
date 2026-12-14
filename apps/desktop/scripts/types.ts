import type { Channel } from '@signet/catalog'

export type JsonValue =
  | string
  | number
  | boolean
  | null
  | readonly JsonValue[]
  | { readonly [key: string]: JsonValue }

export type JsonObject = { readonly [key: string]: JsonValue }

export type CapabilityBaselineEntry = {
  readonly reviewedAt: string
  readonly reviewedVersion?: string
  readonly reviewedSha256?: string
  readonly facts: JsonValue
}

export type CapabilityBaselineFile = {
  readonly version: 1
  readonly apps: Record<
    string,
    Partial<Record<Channel, CapabilityBaselineEntry>>
  >
}
