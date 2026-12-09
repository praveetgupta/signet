// Checks the exact installer set before a release is published: every expected file is present and non-empty,
// no unexpected file is mixed in, and each electron-updater metadata file names the app's version.
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

const [directory, version] = process.argv.slice(2)
if (!directory || !version) {
  console.error(
    'usage: node scripts/check-release-files.mjs <directory> <version>'
  )
  process.exit(2)
}

const app = `Signet-${version}`
const expected = [
  'LICENSE',
  'NOTICE',
  'THIRD_PARTY_NOTICES.md',
  'latest.yml',
  'latest-mac.yml',
  'latest-linux.yml',
  'latest-linux-arm64.yml',
  `${app}-win-x64.exe`,
  `${app}-win-x64.exe.blockmap`,
  `${app}-win-x64.msi`,
  ...['arm64', 'x64'].flatMap((arch) => [
    `${app}-mac-${arch}.dmg`,
    `${app}-mac-${arch}.dmg.blockmap`,
    `${app}-mac-${arch}.zip`,
    `${app}-mac-${arch}.zip.blockmap`
  ]),
  `${app}-linux-x86_64.AppImage`,
  `${app}-linux-arm64.AppImage`,
  `${app}-linux-amd64.deb`,
  `${app}-linux-arm64.deb`,
  `${app}-linux-x86_64.rpm`,
  `${app}-linux-aarch64.rpm`
].sort()

const actual = readdirSync(directory).sort()
const missing = expected.filter((name) => !actual.includes(name))
const unexpected = actual.filter((name) => !expected.includes(name))
const empty = expected.filter(
  (name) => actual.includes(name) && statSync(join(directory, name)).size === 0
)

for (const metadata of [
  'latest.yml',
  'latest-mac.yml',
  'latest-linux.yml',
  'latest-linux-arm64.yml'
]) {
  if (!actual.includes(metadata)) continue
  const text = readFileSync(join(directory, metadata), 'utf8')
  if (!text.includes(`version: ${version}`))
    unexpected.push(`${metadata} names a different version`)
}

if (missing.length || unexpected.length || empty.length) {
  if (missing.length) console.error(`missing:\n${missing.join('\n')}`)
  if (unexpected.length) console.error(`unexpected:\n${unexpected.join('\n')}`)
  if (empty.length) console.error(`empty:\n${empty.join('\n')}`)
  process.exit(1)
}

console.log(
  `${expected.length} release files present, non-empty and matching ${version}`
)
