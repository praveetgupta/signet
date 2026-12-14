// Cheap pull-request gate for the reviewed baseline file itself: shape, canonical form, coverage and readability.
// The expensive byte-level comparison stays in catalog-audit, which does not download untrusted pull-request artifacts.
import { readFile } from 'node:fs/promises'

import { type Channel, DEFAULT_MANIFEST } from '@signet/catalog'

import {
  baselineCatalogProblems,
  baselineCoverageProblems,
  capabilityBaselinePath,
  containsUnreadableFacts,
  mutableBaselineChannels,
  readCapabilityBaselines,
  serializeCapabilityBaselines
} from './catalog-capability-baseline.ts'

const path = capabilityBaselinePath()
const baselines = await readCapabilityBaselines(path)
const problems = [...baselineCoverageProblems(DEFAULT_MANIFEST, baselines)]
const mutableCount = DEFAULT_MANIFEST.apps.flatMap((app) =>
  mutableBaselineChannels(app)
).length

const appsById = new Map(DEFAULT_MANIFEST.apps.map((app) => [app.id, app]))
for (const [appId, channels] of Object.entries(baselines.apps))
  for (const [channel, entry] of Object.entries(channels)) {
    if (entry && containsUnreadableFacts(entry.facts))
      problems.push(`${appId} ${channel}: contains unreadable capability facts`)
    const app = appsById.get(appId)
    if (
      entry &&
      app &&
      mutableBaselineChannels(app).includes(channel as Channel)
    )
      for (const problem of baselineCatalogProblems(app, entry))
        problems.push(`${appId} ${channel}: ${problem}`)
  }

const serialized = serializeCapabilityBaselines(baselines)
if ((await readFile(path, 'utf8')) !== serialized)
  problems.push('capability-baselines.json is not in canonical serialized form')

for (const problem of problems) console.log(`baseline ${problem}`)
if (problems.length > 0) {
  console.log(`baseline check failed with ${problems.length} problems`)
  process.exitCode = 1
} else {
  console.log(`baseline check passed for ${mutableCount} mutable channels`)
}
