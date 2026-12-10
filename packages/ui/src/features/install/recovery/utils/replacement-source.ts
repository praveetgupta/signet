import type {
  AppSource,
  InstallCustomization
} from '@ui/services/engine/types.ts'

export type ReplacementFacts = {
  readonly replaces?: string | undefined
  readonly customize?: InstallCustomization | undefined
  /** The exact version a refresh/update or already-approved install must remain. */
  readonly version?: string | undefined
}

/** The picked file as the failed app's source, keeping the install/update choices that belong to the app rather than the file. */
export const replacementSource = (
  fileId: string,
  previous: AppSource,
  facts: ReplacementFacts = {}
): Extract<AppSource, { readonly kind: 'file' }> => {
  const previousReplaces =
    'replaces' in previous ? previous.replaces : undefined
  const previousCustomize =
    'customize' in previous ? previous.customize : undefined
  const replaces = previousReplaces ?? facts.replaces
  const customize = previousCustomize ?? facts.customize

  return {
    kind: 'file',
    fileId,
    ...(replaces ? { replaces } : {}),
    ...(customize ? { customize } : {}),
    ...(facts.version ? { version: facts.version } : {})
  }
}
