import { describe, expect, it } from 'vitest'

import { downloadSourceLabel } from '@ui/features/preload/home/utils/download-source-label.ts'

describe('downloadSourceLabel', () => {
  it('names the GitHub repository a release asset comes from', () => {
    expect(
      downloadSourceLabel(
        'https://github.com/SideStore/SideStore/releases/download/0.6.2/SideStore.ipa'
      )
    ).toBe('github.com/SideStore/SideStore')
  })

  it('names only the host for a direct download', () => {
    expect(downloadSourceLabel('https://cdn.example.org/apps/tool.ipa')).toBe(
      'cdn.example.org'
    )
  })

  it('leaves an invalid URL visible rather than hiding it', () => {
    expect(downloadSourceLabel('not a url')).toBe('not a url')
  })
})
