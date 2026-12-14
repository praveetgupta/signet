import { describe, expect, it } from 'vitest'

import {
  demoScenarioFromSearch,
  scenarioFromSearch
} from '@ui/services/engine/fake/fake-scenarios.ts'

describe('scenarioFromSearch', () => {
  it('accepts every fake scenario in development', () => {
    expect(scenarioFromSearch('?scenario=no-accounts')).toBe('no-accounts')
    expect(scenarioFromSearch('?scenario=device-locked')).toBe('device-locked')
    expect(scenarioFromSearch('?scenario=remote-pairing-fails')).toBe(
      'remote-pairing-fails'
    )
  })

  it('uses the happy path without a known scenario', () => {
    expect(scenarioFromSearch('')).toBe('happy')
    expect(scenarioFromSearch('?scenario=unknown')).toBe('happy')
  })
})

describe('demoScenarioFromSearch', () => {
  it('accepts the website demo paths', () => {
    expect(demoScenarioFromSearch('?scenario=two-factor')).toBe('two-factor')
    expect(demoScenarioFromSearch('?scenario=retry')).toBe('retry')
  })

  it('keeps test-only scenarios out of the production demo', () => {
    expect(demoScenarioFromSearch('?scenario=no-accounts')).toBe('happy')
    expect(demoScenarioFromSearch('?scenario=device-locked')).toBe('happy')
    expect(demoScenarioFromSearch('?scenario=remote-pairing-fails')).toBe(
      'happy'
    )
    expect(demoScenarioFromSearch('?scenario=unknown')).toBe('happy')
    expect(demoScenarioFromSearch('')).toBe('happy')
  })
})
