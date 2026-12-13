import { alignUp } from '@signer/domain/macho/align.ts'
import {
  FAT_ARCH_SIZE,
  FAT_HEADER_SIZE,
  FAT_MAGIC
} from '@signer/domain/macho/constants.ts'
import type { FatArch } from '@signer/domain/macho/types.ts'
import { ByteWriter } from '@signet/kernel'

/**
 * Allocate a universal binary image with its final header and aligned slice locations.
 * The returned slice views let signing write each architecture once, without a second copy.
 */
export const createFatImage = (
  arches: readonly FatArch[],
  sliceSizes: readonly number[]
) => {
  let offset = FAT_HEADER_SIZE + FAT_ARCH_SIZE * arches.length
  const placed = arches.map((arch, i) => {
    offset = alignUp(offset, 2 ** arch.align)
    const start = offset
    const size = sliceSizes[i] as number
    offset += size
    return { arch, start, size }
  })

  const image = new Uint8Array(offset)
  const header = new ByteWriter(FAT_HEADER_SIZE + FAT_ARCH_SIZE * arches.length)
    .u32be(FAT_MAGIC)
    .u32be(arches.length)
  for (const { arch, start, size } of placed) {
    header
      .u32be(arch.cputype)
      .u32be(arch.cpusubtype)
      .u32be(start)
      .u32be(size)
      .u32be(arch.align)
  }
  image.set(header.toBytes(), 0)

  return {
    image,
    slices: placed.map(({ start, size }) => image.subarray(start, start + size))
  }
}

/**
 * Reassemble a universal binary from independently signed slices, keeping each arch's
 * cputype/cpusubtype/align and order (gaps are zero-filled).
 */
export const assembleFat = (
  arches: readonly FatArch[],
  slices: readonly Uint8Array[]
): Uint8Array => {
  const fat = createFatImage(
    arches,
    slices.map((slice) => slice.byteLength)
  )
  fat.slices.forEach((target, i) => {
    target.set(slices[i] as Uint8Array)
  })

  return fat.image
}
