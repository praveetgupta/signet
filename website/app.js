// Resolves the newest public release into direct installer links. The links all point at the releases page first,
// so the download section still works when JavaScript or the GitHub API is unavailable.
const RELEASES_API =
  'https://api.github.com/repos/praveetgupta/signet/releases?per_page=1'

const assetFor = (release, suffix) =>
  release.assets.find((asset) => asset.name.endsWith(suffix))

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
