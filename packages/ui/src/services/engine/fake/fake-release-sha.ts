/** A deterministic hex checksum for a fake catalog asset; only its stability within a scenario matters. */
export const fakeReleaseSha256 = (
  appId: string,
  channel: 'stable' | 'nightly'
): string =>
  `${appId.length.toString(16)}${channel === 'stable' ? 'a' : 'b'}`.padEnd(
    64,
    '0'
  )
