// Picked IPA/zipped-IPA files as capabilities: main keeps the real paths, while the window receives only random
// ids. A renderer cannot turn a path it merely knows into a file main will open.
import { randomUUID } from 'node:crypto'
import { extname, isAbsolute } from 'node:path'

export type IpaFileRegistry = {
  /** Registers an absolute `.ipa` or `.zip` path the user picked or dropped; undefined for anything else. */
  register(path: string): string | undefined
  /** The real path of a registered id; undefined for one this registry did not issue. */
  pathOf(id: string): string | undefined
}

/** Defense in depth under the capability check: even a registered path must still look like an app archive. */
export const isIpaPath = (path: string): boolean =>
  isAbsolute(path) && ['.ipa', '.zip'].includes(extname(path).toLowerCase())

export const createIpaFileRegistry = (): IpaFileRegistry => {
  const idsByPath = new Map<string, string>()
  const pathsById = new Map<string, string>()

  return {
    register: (path) => {
      if (!isIpaPath(path)) return undefined
      const existing = idsByPath.get(path)
      if (existing) return existing
      const id = randomUUID()
      idsByPath.set(path, id)
      pathsById.set(id, path)

      return id
    },
    pathOf: (id) => pathsById.get(id)
  }
}
