// Resolves the newest public release into direct installer links. The links all point at the releases page first,
// so the download section still works when JavaScript or the GitHub API is unavailable.
const RELEASES_API =
  'https://api.github.com/repos/praveetgupta/signet/releases?per_page=1'

const PLATFORMS = {
  windows: {
    suffix: '-win-x64.exe',
    label: 'Download for Windows'
  },
  macArm: {
    suffix: '-mac-arm64.dmg',
    label: 'Download for macOS'
  },
  macIntel: {
    suffix: '-mac-x64.dmg',
    label: 'Download for macOS'
  },
  linux: {
    suffix: '-linux-x86_64.AppImage',
    label: 'Download for Linux'
  }
}

const assetFor = (release, suffix) =>
  release.assets.find((asset) => asset.name.endsWith(suffix))

const macKey = async () => {
  try {
    if (!navigator.userAgentData?.getHighEntropyValues) return null
    const data = await navigator.userAgentData.getHighEntropyValues([
      'architecture'
    ])
    if (data?.architecture === 'x86') return 'macIntel'
    if (data?.architecture === 'arm') return 'macArm'
  } catch {
    // Safari does not expose the architecture; leave macOS visitors with the two explicit choices.
  }
  return null
}

const platformKey = async () => {
  const agent = navigator.userAgent
  if (agent.includes('Windows')) return 'windows'
  if (agent.includes('Macintosh') || agent.includes('Mac OS X')) return macKey()
  if (agent.includes('Linux') && !agent.includes('Android')) return 'linux'
  return null
}

const updatePrimaryDownload = async (release) => {
  const button = document.querySelector('[data-primary-download]')
  const key = await platformKey()
  if (!button || !key) return

  const platform = PLATFORMS[key]
  const asset = assetFor(release, platform.suffix)
  if (!asset) return

  button.href = asset.browser_download_url
  button.textContent = platform.label
  button.setAttribute('aria-label', `${platform.label} — ${asset.name}`)
}

const updateDownloadLinks = (release) => {
  for (const link of document.querySelectorAll('[data-asset-suffix]')) {
    const asset = assetFor(release, link.dataset.assetSuffix)
    if (!asset) continue
    link.href = asset.browser_download_url
    link.setAttribute(
      'aria-label',
      `${link.textContent.trim()} — ${asset.name}`
    )
  }

  const version = release.tag_name.replace(/^v/, '')
  for (const element of document.querySelectorAll('[data-release-version]'))
    element.textContent = version

  const checksums = assetFor(release, 'SHA256SUMS.txt')
  const checksumsLink = document.querySelector('[data-checksums-link]')
  if (checksums && checksumsLink)
    checksumsLink.href = checksums.browser_download_url

  updatePrimaryDownload(release)
}

fetch(RELEASES_API, {
  headers: { Accept: 'application/vnd.github+json' }
})
  .then((response) => (response.ok ? response.json() : Promise.reject()))
  .then((releases) => {
    if (releases[0]) updateDownloadLinks(releases[0])
  })
  .catch(() => {
    // The plain release-page links are already correct; an API failure only means no direct file links.
  })
