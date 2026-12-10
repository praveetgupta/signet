// Opens the IPAs the UI names: a picked file is read where it is; a URL uses the desktop's direct downloader.
// Catalog apps never get here: the install flows download and verify them themselves.
import { createDirectDownloader } from '@desktop/main/adapters/direct-download.ts'
import { nodeFileSource } from '@desktop/main/adapters/file-source.ts'
import { ErrorCode, type FileSource, SignetError } from '@signet/kernel'
import type { ResolveIpa } from '@signet/rpc'

type IpaResolverDeps = Parameters<typeof createDirectDownloader>[0]

const openFile = async (path: string): Promise<FileSource> => {
  try {
    return await nodeFileSource(path)
  } catch (cause) {
    throw new SignetError(ErrorCode.InvalidBundle, {
      message: 'the picked IPA cannot be read',
      cause
    })
  }
}

export const createIpaResolver = (deps: IpaResolverDeps): ResolveIpa => {
  const directDownloads = createDirectDownloader(deps)

  return (ipa, signal) =>
    ipa.kind === 'file'
      ? openFile(ipa.path)
      : directDownloads
          .download(ipa, { signal })
          .then((downloaded) => downloaded.file)
}
