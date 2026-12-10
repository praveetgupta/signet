import type { NewPreloadItem } from '@ui/state/preload/types.ts'

const IPA = /\.ipa$/i

/** A dropped file as a list item: an .ipa with its file id, or turned away (not an app, or no id to read). */
export const itemFromFile = (
  file: { readonly name: string; readonly size: number },
  fileId: string | undefined
): NewPreloadItem => {
  const base = { label: file.name, size: file.size }
  if (!IPA.test(file.name)) return { ...base, refused: 'not-ipa' }
  if (!fileId) return { ...base, refused: 'unreadable' }
  return { ...base, source: { kind: 'file', fileId } }
}
