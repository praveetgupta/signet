/** A download URL as a short provenance label: its repository on GitHub, otherwise only its host. */
export const downloadSourceLabel = (downloadUrl: string): string => {
  try {
    const url = new URL(downloadUrl)
    if (url.hostname === 'github.com') {
      const [owner, repo] = url.pathname.split('/').filter(Boolean)
      if (owner && repo) return `github.com/${owner}/${repo}`
    }
    return url.hostname
  } catch {
    return downloadUrl
  }
}
