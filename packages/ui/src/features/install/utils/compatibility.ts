import { errorBodyKey, errorTitleKey } from '@ui/i18n/required-keys.ts'
import type { TranslationKey } from '@ui/i18n/setup/types.ts'
import type { InstallPlan } from '@ui/services/engine/types.ts'

/** Why an app can't run on the device, ready for either an install plan or a Preload row. */
export type CompatibilityIssue =
  | { readonly kind: 'needs-ios'; readonly needs: string; readonly has: string }
  | {
      readonly kind: 'message'
      readonly key: TranslationKey
      readonly detailKey?: TranslationKey | undefined
    }

/** An app the device can't run: its exact iOS when that's the reason, else the error's own words. */
export const compatibilityIssue = (
  compatibility: NonNullable<InstallPlan['compatibility']>
): CompatibilityIssue => {
  const data = compatibility.data as Readonly<Record<string, unknown>>
  if (
    typeof data.minimumOSVersion === 'string' &&
    typeof data.iosVersion === 'string'
  )
    return {
      kind: 'needs-ios',
      needs: data.minimumOSVersion,
      has: data.iosVersion
    }
  return {
    kind: 'message',
    key: errorTitleKey(compatibility.code),
    detailKey: errorBodyKey(compatibility.code)
  }
}
