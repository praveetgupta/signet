/**
 * Audits the third-party licenses in the desktop runtime closure and writes THIRD_PARTY_NOTICES.md.
 *
 * The closure starts at every workspace package's runtime dependencies, plus the Electron runtime pieces that the
 * desktop app bundles even though npm marks them as development dependencies in this monorepo. Workspace links are
 * followed structurally, not as npm packages. Peer variants of the same package version are one notice entry.
 *
 * Usage:
 *   pnpm licenses:generate  # write THIRD_PARTY_NOTICES.md
 *   pnpm check:licenses      # audit and fail when the committed notices are stale or a license is not allowlisted
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { parseAllDocuments } from 'yaml'

import type {
  InstalledPackage,
  LicenseAudit,
  LicensePackageInfo,
  Lockfile,
  NoticeEntry
} from './types.ts'

const OUTPUT_FILE = 'THIRD_PARTY_NOTICES.md'
const WORKSPACE_RUNTIME_IMPORTERS = [
  'packages/apple',
  'packages/catalog',
  'packages/device',
  'packages/installer',
  'packages/rpc',
  'packages/signer',
  'packages/ui'
] as const
const DESKTOP_RUNTIME_DEV_DEPENDENCIES = [
  'electron',
  'electron-updater',
  'ipaddr.js',
  'sigstore',
  'undici'
] as const

// Licenses accepted in the distributed runtime closure. Dual-licensed packages are acceptable when one side is
// permissive; the notices name the permissive side Signet uses.
const ALLOWED_LICENSES = new Set([
  '0BSD',
  'Apache-2.0',
  'BSD-2-Clause',
  'BSD-3-Clause',
  '(BSD-3-Clause OR GPL-2.0)',
  'BlueOak-1.0.0',
  'CC0-1.0',
  'ISC',
  'MIT',
  '(MIT OR CC0-1.0)',
  'Python-2.0',
  'Unlicense',
  'WTFPL',
  '(WTFPL OR MIT)',
  '(WTFPL OR ISC)'
])

// A few npm archives omit their license file. Their entries link the SPDX text instead of guessing at
// package-specific copyright text.
const SPDX_URLS: Readonly<Record<string, string>> = {
  'Apache-2.0': 'https://www.apache.org/licenses/LICENSE-2.0',
  'BSD-2-Clause': 'https://spdx.org/licenses/BSD-2-Clause.html',
  ISC: 'https://spdx.org/licenses/ISC.html',
  MIT: 'https://spdx.org/licenses/MIT.html'
}

const normalizeLicense = (value: unknown): string => {
  if (typeof value === 'string') return value.trim().replace(/\s+/g, ' ')
  if (Array.isArray(value)) return value.map(String).join(' OR ')
  if (value && typeof value === 'object' && 'type' in value)
    return String((value as { type: unknown }).type)
  return 'UNKNOWN'
}

const authorOf = (value: unknown): string | undefined => {
  if (typeof value === 'string') return value
  if (value && typeof value === 'object' && 'name' in value)
    return String((value as { name: unknown }).name)
  return undefined
}

/** Splits a pnpm snapshot key before its version; peer suffixes may contain further @ characters. */
const splitSnapshotKey = (key: string): readonly [string, string] => {
  const versionAt = key.startsWith('@')
    ? key.indexOf('@', key.indexOf('/') + 1)
    : key.indexOf('@')

  return [key.slice(0, versionAt), key.slice(versionAt + 1)]
}

const snapshotKey = (name: string, version: string): string =>
  `${name}@${version}`

const readLockfile = (root: string): Lockfile => {
  const documents = parseAllDocuments(
    readFileSync(join(root, 'pnpm-lock.yaml'), 'utf8')
  ).map((document) => document.toJS() as Partial<Lockfile>)
  const lockfile = documents.find(
    (document) => document.importers?.['packages/ui'] && document.snapshots
  )

  if (!lockfile) throw new Error('pnpm-lock.yaml has no workspace lock data')
  return lockfile as Lockfile
}

const runtimeRoots = (
  lockfile: Lockfile
): readonly (readonly [string, string])[] => {
  const roots: [string, string][] = []

  for (const importerName of WORKSPACE_RUNTIME_IMPORTERS) {
    const dependencies = lockfile.importers[importerName]?.dependencies ?? {}
    for (const [name, dependency] of Object.entries(dependencies)) {
      if (!dependency.version.startsWith('link:'))
        roots.push([name, dependency.version])
    }
  }

  const desktop = lockfile.importers['apps/desktop']?.devDependencies ?? {}
  for (const name of DESKTOP_RUNTIME_DEV_DEPENDENCIES) {
    const dependency = desktop[name]
    if (!dependency) throw new Error(`apps/desktop has no dependency ${name}`)
    roots.push([name, dependency.version])
  }
  return roots
}

/** The runtime dependency closure, as pnpm snapshot keys. */
export const runtimeClosure = (lockfile: Lockfile): ReadonlySet<string> => {
  const seen = new Set<string>()
  const pending = runtimeRoots(lockfile).map(([name, version]) =>
    snapshotKey(name, version)
  )

  while (pending.length) {
    const key = pending.pop() as string
    if (seen.has(key)) continue
    seen.add(key)
    const snapshot = lockfile.snapshots[key]
    if (!snapshot) throw new Error(`pnpm-lock.yaml has no snapshot for ${key}`)

    for (const group of ['dependencies', 'optionalDependencies'] as const) {
      for (const [name, version] of Object.entries(snapshot[group] ?? {}))
        pending.push(snapshotKey(name, String(version)))
    }
  }
  return seen
}

const packageJsonAt = (path: string): Record<string, unknown> | undefined => {
  const file = join(path, 'package.json')
  if (!existsSync(file)) return undefined

  try {
    return JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>
  } catch {
    return undefined
  }
}

const packageCandidates = (
  modules: string,
  first: string
): readonly string[] => {
  if (!first.startsWith('@')) return [join(modules, first)]

  return readdirSync(join(modules, first), { withFileTypes: true }).map(
    (second) => join(modules, first, second.name)
  )
}

const addInstalledPackage = (
  packages: Map<string, InstalledPackage>,
  candidate: string
): void => {
  const data = packageJsonAt(candidate)
  if (!data?.name || !data.version) return

  const key = `${String(data.name)}@${String(data.version)}`
  if (!packages.has(key)) packages.set(key, { data, path: candidate })
}

/** Maps installed packages by name/version through pnpm's `.pnpm` store layout. */
const installedPackages = (
  root: string
): ReadonlyMap<string, InstalledPackage> => {
  const store = join(root, 'node_modules', '.pnpm')
  const packages = new Map<string, InstalledPackage>()

  for (const instance of readdirSync(store, { withFileTypes: true })) {
    if (!instance.isDirectory()) continue
    const modules = join(store, instance.name, 'node_modules')
    if (!existsSync(modules)) continue

    for (const first of readdirSync(modules, { withFileTypes: true })) {
      for (const candidate of packageCandidates(modules, first.name))
        addInstalledPackage(packages, candidate)
    }
  }
  return packages
}

/** Platform-specific optional binary packages are not all installed on one host; their parent package's license applies. */
const isPlatformVariant = (name: string): boolean =>
  /^@typescript\/typescript-/.test(name)

const licenseFiles = (packagePath: string): readonly string[] =>
  readdirSync(packagePath, { withFileTypes: true })
    .filter(
      (entry) =>
        entry.isFile() &&
        ['license', 'licence', 'copying', 'notice'].some((prefix) =>
          entry.name.toLowerCase().startsWith(prefix)
        )
    )
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((entry) =>
      readFileSync(join(packagePath, entry.name), 'utf8')
        // Notices are committed with LF line endings on every OS.
        .replace(/\r\n/g, '\n')
        .trim()
    )
    .filter(Boolean)

const closurePackages = (
  root: string,
  closure: ReadonlySet<string>
): { packages: readonly LicensePackageInfo[]; missing: readonly string[] } => {
  const installed = installedPackages(root)
  const byVersion = new Map<string, LicensePackageInfo>()
  const missing: string[] = []

  for (const key of [...closure].sort()) {
    const [name, version] = splitSnapshotKey(key)
    const baseVersion = version.split('(')[0] ?? version
    const packageKey = `${name}@${baseVersion}`
    if (byVersion.has(packageKey)) continue

    // Platform binary variants of one package are covered by the parent package's notice, so the file is stable
    // across Linux, macOS and Windows checkouts.
    if (isPlatformVariant(name)) continue

    const installedPackage = installed.get(packageKey)
    if (!installedPackage) {
      missing.push(packageKey)
      continue
    }
    const { data, path } = installedPackage
    byVersion.set(packageKey, {
      name,
      version: baseVersion,
      license: normalizeLicense(data.license ?? data.licenses),
      author: authorOf(data.author),
      path
    })
  }
  return { packages: [...byVersion.values()], missing }
}

const noticeEntries = (
  packages: readonly LicensePackageInfo[]
): readonly NoticeEntry[] =>
  packages.map((pkg) => {
    const licenseTexts = licenseFiles(pkg.path)

    return { ...pkg, licenseTexts, fallback: licenseTexts.length === 0 }
  })

const formatAuthor = (pkg: LicensePackageInfo): string =>
  pkg.author ? `Copyright: ${pkg.author}` : 'Copyright: the package authors'

const renderNotices = (entries: readonly NoticeEntry[]): string => {
  const missingText = entries.filter((entry) => entry.fallback)
  const parts = [
    `# Third-Party Notices

Signet is distributed under AGPL-3.0-or-later and includes third-party open-source packages. This file is generated
by \`scripts/check-licenses.ts\` from \`pnpm-lock.yaml\`; do not edit it by hand.

The closure is conservative: it lists runtime dependencies of Signet's workspace packages plus the Electron runtime
pieces bundled with the desktop app. Peer variants of the same package version are listed once.
`
  ]

  for (const entry of entries) {
    parts.push(
      `\n## ${entry.name} ${entry.version}\n\nLicense: ${entry.license}\n${formatAuthor(entry)}\n`
    )
    if (entry.licenseTexts.length) {
      for (const text of entry.licenseTexts)
        parts.push(`\n\`\`\`text\n${text}\n\`\`\`\n`)
    } else {
      parts.push(
        `\nThe npm archive for this package does not include a license file. The package metadata declares ${entry.license}; see ${SPDX_URLS[entry.license] ?? 'the SPDX license text'}.\n`
      )
    }
  }

  if (missingText.length) {
    parts.push('\n## Packages whose archives omit license text\n\n')
    for (const entry of missingText)
      parts.push(`- ${entry.name} ${entry.version}: ${entry.license}\n`)
  }
  return `${parts.join('')}\n`
}

export const auditLicenses = (root: string): LicenseAudit => {
  const lockfile = readLockfile(root)
  const closure = runtimeClosure(lockfile)
  const { packages, missing } = closurePackages(root, closure)
  const entries = noticeEntries(packages)
  const disallowed = packages.filter(
    (pkg) => !ALLOWED_LICENSES.has(pkg.license)
  )

  return {
    notices: renderNotices(entries),
    packages,
    disallowed,
    missing
  }
}

const main = (): void => {
  const root = process.cwd()
  const check = process.argv.includes('--check')
  const audit = auditLicenses(root)
  const output = join(root, OUTPUT_FILE)
  const current = existsSync(output) ? readFileSync(output, 'utf8') : undefined
  const problems: string[] = []

  if (audit.disallowed.length)
    problems.push(
      `licenses outside the runtime allowlist: ${audit.disallowed
        .map((pkg) => `${pkg.name}@${pkg.version} (${pkg.license})`)
        .join(', ')}`
    )
  if (audit.missing.length)
    problems.push(
      `installed package data missing for: ${audit.missing.join(', ')}`
    )
  if (check && current !== audit.notices)
    problems.push(`${OUTPUT_FILE} is stale; run pnpm licenses:generate`)

  if (problems.length) {
    console.error(`[licenses] ${problems.join('\n[licenses] ')}`)
    process.exitCode = 1
    return
  }

  if (!check) writeFileSync(output, audit.notices)
  const result = check ? 'notices current' : `${OUTPUT_FILE} written`
  console.log(
    `[licenses] ${audit.packages.length} runtime packages audited, ${result}`
  )
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main()
