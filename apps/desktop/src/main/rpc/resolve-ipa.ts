// Opens the app archives the UI names: a picked file is read where it is; a URL uses the desktop's direct downloader.
// Catalog apps never get here: the install flows download and verify them themselves.
import { createDirectDownloader } from '@desktop/main/adapters/direct-download.ts'
import { nodeFileSource } from '@desktop/main/adapters/file-source.ts'
import {
  type IpaFileRegistry,
  isIpaPath
} from '@desktop/main/rpc/ipa-file-registry.ts'
import { ErrorCode, type FileSource, SignetError } from '@signet/kernel'
import type { ResolveIpa } from '@signet/rpc'

type IpaResolverDeps = Parameters<typeof createDirectDownloader>[0] & {
  readonly files: IpaFileRegistry
}

const openFile = async (
  fileId: string,
  files: IpaFileRegistry
): Promise<FileSource> => {
  const path = files.pathOf(fileId)
  // The id is the capability: a path the renderer merely knows is never enough. Checking the registered path again
  // keeps the file dialog, drop registration and resolver honest even if one of them changes.
  if (path === undefined || !isIpaPath(path))
    throw new SignetError(ErrorCode.InvalidBundle, {
      message: 'only a picked or dropped app archive can be opened'
    })
  try {
    return await nodeFileSource(path)
  } catch (cause) {
    throw new SignetError(ErrorCode.InvalidBundle, {
      message: 'the picked app archive cannot be read',
      cause
    })
  }
}

export const createIpaResolver = (deps: IpaResolverDeps): ResolveIpa => {
  const directDownloads = createDirectDownloader(deps)

  return (ipa, signal) =>
    ipa.kind === 'file'
      ? openFile(ipa.fileId, deps.files)
      : directDownloads
          .download(ipa, { signal })
          .then((downloaded) => downloaded.file)
}
