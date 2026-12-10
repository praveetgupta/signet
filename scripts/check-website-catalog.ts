// Keeps the public website's catalog claim honest: the count and every curated app card come from catalog/sources.json.
import { readFileSync } from 'node:fs'

type CatalogSources = {
  readonly apps?: readonly { readonly name?: unknown }[]
}

const read = (path: string) =>
  readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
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
if (!html.includes('href="guide/"'))
  problems.push('home page does not link the setup guide')
if (!html.includes('href="verify/"'))
  problems.push('home page does not link download verification')
if (!guide.includes('id="first-run"') || !guide.includes('Apple Devices'))
  problems.push(
    'setup guide is missing first-run or Windows device-service guidance'
  )
if (
  !verify.includes('cosign verify-blob') ||
  !verify.includes('gh attestation verify')
)
  problems.push('verification guide is missing Sigstore or provenance commands')

if (problems.length > 0) {
  for (const problem of problems) console.error(`[website-catalog] ${problem}`)
  process.exitCode = 1
} else {
  console.log(`[website-catalog] ${apps.length} catalog apps match the website`)
}
