import type { ArchiveFileData, FileData } from '@signer/domain/bundle/types.ts'
import type { HashAlgorithm, Hasher } from '@signer/domain/ports/types.ts'

export const isArchiveFileData = (data: FileData): data is ArchiveFileData =>
  !(data instanceof Uint8Array)

export const fileDataSize = (data: FileData): number => data.byteLength

/** A fresh byte stream for the file, whether it is resident or archive-backed. */
export const streamFileData = (data: FileData): ReadableStream<Uint8Array> => {
  if (isArchiveFileData(data)) return data.open()

  return new ReadableStream<Uint8Array>({
    start: (controller) => {
      controller.enqueue(data)
      controller.close()
    }
  })
}

/** Resident bytes, failing loudly if a future caller unexpectedly passes archive-backed data. */
export const requireResidentFileData = (data: FileData): Uint8Array => {
  if (isArchiveFileData(data))
    throw new Error('archive-backed file data needs streaming access')

  return data
}

/** Reads archive-backed bytes only when a caller truly needs the whole file. */
export const readFileData = async (data: FileData): Promise<Uint8Array> => {
  if (!isArchiveFileData(data)) return data

  const bytes = new Uint8Array(data.byteLength)
  let offset = 0
  await streamFileData(data).pipeTo(
    new WritableStream<Uint8Array>({
      write: (chunk) => {
        bytes.set(chunk, offset)
        offset += chunk.byteLength
      }
    })
  )
  if (offset !== data.byteLength) {
    throw new Error(
      `streamed file size changed: expected ${data.byteLength}, got ${offset}`
    )
  }

  return bytes
}

/** Hash a file without inflating archive-backed resources; archive reads cache both digests. */
export const digestFileData = async (
  data: FileData,
  algorithm: HashAlgorithm,
  hasher: Hasher
): Promise<Uint8Array> => {
  if (isArchiveFileData(data)) {
    const cached = algorithm === 'sha1' ? data.sha1 : data.sha256
    if (cached) return cached
    return hasher.digest(algorithm, await readFileData(data))
  }

  return hasher.digest(algorithm, data)
}
