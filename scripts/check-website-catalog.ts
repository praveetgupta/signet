// Keeps the public website's catalog claim honest: the count and every curated app card come from catalog/sources.json.
import { existsSync, readFileSync } from 'node:fs'

type CatalogSources = {
  readonly apps?: readonly {
    readonly id?: unknown
    readonly name?: unknown
    readonly iconUrl?: unknown
  }[]
}

const read = (path: string) =>
  readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const exists = (path: string) =>
  existsSync(new URL(`../${path}`, import.meta.url))
const catalog = JSON.parse(read('catalog/sources.json')) as CatalogSources
if (!Array.isArray(catalog.apps))
  throw new Error('catalog/sources.json has no apps array')
const names = catalog.apps.map((app) => app.name)
if (names.some((name) => typeof name !== 'string' || name.length === 0))
  throw new Error('every catalog app needs a display name')
const apps = names as string[]
const html = read('website/index.html')
const escaped = (name: string) =>
  name.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const missing = apps.filter(
  (name) => !html.includes(`<span>${escaped(name)}</span>`)
)
const problems: string[] = []
if (!html.includes(`<strong>${apps.length} curated apps</strong>`))
  problems.push(`website does not say "${apps.length} curated apps"`)
if (missing.length > 0)
  problems.push(`website app grid is missing: ${missing.join(', ')}`)

const guide = read('website/guide/index.html')
const verify = read('website/verify/index.html')
const demo = read('website/demo/index.html')
if (!html.includes('href="guide/"'))
  problems.push('home page does not link the setup guide')
if (!html.includes('href="verify/"'))
  problems.push('home page does not link download verification')
if (!html.includes('href="demo/"'))
  problems.push('home page does not link the interactive demo')
if (!demo.includes('<iframe') || !demo.includes('src="app/"'))
  problems.push('interactive demo page does not embed the browser app')
if (!demo.includes('scripted demo device'))
  problems.push('interactive demo page does not explain its simulated data')
if (
  !demo.includes('app/?scenario=two-factor') ||
  !demo.includes('app/?scenario=retry')
)
  problems.push('interactive demo page does not link its curated scenarios')
if (!demo.includes('src="demo.js"') || !exists('website/demo/demo.js'))
  problems.push('interactive demo page is missing its scenario script')
if (!guide.includes('href="../demo/"') || !verify.includes('href="../demo/"'))
  problems.push('guide or verification page does not link the interactive demo')
if (!guide.includes('id="first-run"') || !guide.includes('Apple Devices'))
  problems.push(
    'setup guide is missing first-run or Windows device-service guidance'
  )
if (
  !verify.includes('cosign verify-blob') ||
  !verify.includes('gh attestation verify')
)
  problems.push('verification guide is missing Sigstore or provenance commands')

// The download section must work without JavaScript or a spare unauthenticated GitHub API request. Its direct
// fallback links therefore name the same release as the visible fallback version; app.js may replace them with a newer one.
const releaseVersion = html.match(/data-release-version>([^<]+)</)?.[1]
const desktopVersion = (
  JSON.parse(read('apps/desktop/package.json')) as {
    readonly version?: unknown
  }
).version
if (typeof desktopVersion !== 'string')
  problems.push('desktop package is missing its version')
if (!releaseVersion) {
  problems.push('home page is missing its fallback release version')
} else {
  if (releaseVersion !== desktopVersion) {
    problems.push(
      `download fallback is ${releaseVersion}, not desktop package ${String(desktopVersion)}`
    )
  }
  const releaseBase = `https://github.com/praveetgupta/signet/releases/download/v${releaseVersion}`
  for (const suffix of [
    '-win-x64.exe',
    '-mac-arm64.dmg',
    '-mac-x64.dmg',
    '-linux-x86_64.AppImage'
  ]) {
    const direct = `href="${releaseBase}/Signet-${releaseVersion}${suffix}" data-asset-suffix="${suffix}"`
    if (!html.includes(direct))
      problems.push(`download fallback for ${suffix} is not ${releaseVersion}`)
  }
  const checksums = `href="${releaseBase}/SHA256SUMS.txt" data-checksums-link`
  if (!html.includes(checksums))
    problems.push(`checksum fallback is not ${releaseVersion}`)
}

// Release-reviewed supplemental artwork is not in catalog/sources.json: putting it there would make older clients
// reject the whole remote manifest. Read the same constant so the demo and website cannot drift from production.
const supplementaryArtwork = read(
  'packages/catalog/src/domain/supplementary-artwork.ts'
)
const artworkConstants = new Map(
  [...supplementaryArtwork.matchAll(/export const (\w+) =\s*'([^']+)'/g)].map(
    (match) => [match[1], match[2]] as const
  )
)
const supplementalIcons = new Map<string, string>()
for (const match of supplementaryArtwork.matchAll(
  /id: '([^']+)',[\s\S]*?iconUrl: (\w+)[,\s]/g
)) {
  const [, id, constant] = match
  if (!id || !constant) continue
  const url = artworkConstants.get(constant)
  if (url) supplementalIcons.set(id, url)
}

// The browser fake is a demo of the real catalog: its artwork links must not drift into placeholders or stale copies.
const fakeCatalog = read('packages/ui/src/services/engine/fake/fake-data.ts')
for (const app of catalog.apps) {
  if (typeof app.id !== 'string') {
    problems.push('every catalog app needs an id')
    continue
  }
  const block = fakeCatalog.match(
    new RegExp(`id: '${app.id}',[\\s\\S]*?\\n    channels:`, 'm')
  )?.[0]
  const icon = block?.match(/iconUrl:\s*'([^']+)'/)?.[1]
  const expected =
    typeof app.iconUrl === 'string'
      ? app.iconUrl
      : supplementalIcons.get(app.id)
  if (!block) problems.push(`browser fake catalog is missing ${app.id}`)
  else if (icon !== expected)
    problems.push(`browser fake catalog icon for ${app.id} does not match`)
}

// Website catalog chips use small local WebP copies rather than hotlinking every upstream repository on each visit.
const iconFiles = new Map<string, string>()
for (const app of catalog.apps) {
  if (typeof app.id !== 'string') continue
  const iconUrl =
    typeof app.iconUrl === 'string'
      ? app.iconUrl
      : supplementalIcons.get(app.id)
  if (!iconUrl) continue
  if (!iconFiles.has(iconUrl)) iconFiles.set(iconUrl, app.id)
  const file = `assets/catalog-icons/${iconFiles.get(iconUrl)}.webp`
  if (!html.includes(`src="${file}"`))
    problems.push(`website app grid does not use ${file} for ${app.id}`)
  if (!exists(`website/${file}`))
    problems.push(`website catalog icon is missing: ${file}`)
}

if (problems.length > 0) {
  for (const problem of problems) console.error(`[website-catalog] ${problem}`)
  process.exitCode = 1
} else {
  console.log(`[website-catalog] ${apps.length} catalog apps match the website`)
}
