import type { NewPreloadItem } from '@ui/state/preload/types.ts'

const APP_ARCHIVE = /\.(ipa|zip)$/i

/** A dropped file as a list item: an app archive with its file id, or turned away (not one, or no id to read). */
export const itemFromFile = (
  file: { readonly name: string; readonly size: number },
  fileId: string | undefined
): NewPreloadItem => {
  const base = { label: file.name, size: file.size }
  if (!APP_ARCHIVE.test(file.name)) return { ...base, refused: 'not-ipa' }
  if (!fileId) return { ...base, refused: 'unreadable' }
  return { ...base, source: { kind: 'file', fileId } }
}
