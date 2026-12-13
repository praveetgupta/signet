import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { renderInApp } from '@ui/__tests__/hook-wrapper.tsx'
import { t } from '@ui/__tests__/test-i18n.ts'
import { CapabilitiesDialog } from '@ui/features/preload/home/components/capabilities-dialog.tsx'
import type { CapabilityFacts } from '@ui/features/preload/home/utils/capability-facts.ts'

const noop = () => {}

const emptyCapabilities: CapabilityFacts = {
  usageDescriptions: [],
  backgroundModes: [],
  requiredDeviceCapabilities: [],
  bonjourServices: [],
  externalAccessoryProtocols: [],
  applicationQuerySchemes: [],
  urlSchemes: [],
  transportSecurity: {
    allowsArbitraryLoads: false,
    allowsArbitraryLoadsForMedia: false,
    allowsArbitraryLoadsInWebContent: false,
    allowsLocalNetworking: false,
    exceptionDomains: [],
    insecureExceptionDomains: []
  },
  entitlementKeys: [],
  activeEntitlementKeys: [],
  fileSharingEnabled: false,
  openingDocumentsInPlace: false,
  nestedPrivacyManifests: []
}

const capabilities: CapabilityFacts = {
  ...emptyCapabilities,
  usageDescriptions: [
    {
      key: 'NSCameraUsageDescription',
      explanations: ['Scan example documents']
    },
    {
      key: 'NSLocalNetworkUsageDescription',
      explanations: []
    }
  ],
  backgroundModes: ['audio', 'fetch'],
  requiredDeviceCapabilities: ['arm64', 'metal'],
  bonjourServices: ['_example._tcp'],
  applicationQuerySchemes: ['other-app'],
  urlSchemes: ['example'],
  transportSecurity: {
    ...emptyCapabilities.transportSecurity,
    allowsArbitraryLoadsForMedia: true,
    allowsArbitraryLoadsInWebContent: true,
    exceptionDomains: ['example.test'],
    insecureExceptionDomains: ['example.test']
  },
  entitlementKeys: [
    'com.apple.developer.kernel.increased-memory-limit',
    'com.apple.developer.team-identifier',
    'get-task-allow'
  ],
  activeEntitlementKeys: [
    'com.apple.developer.kernel.increased-memory-limit',
    'com.apple.developer.team-identifier'
  ],
  fileSharingEnabled: true,
  openingDocumentsInPlace: true,
  privacyManifest: {
    valid: true,
    tracking: false,
    trackingDomains: [],
    collectedDataTypes: ['NSPrivacyCollectedDataTypeUserID'],
    accessedApiTypes: ['NSPrivacyAccessedAPICategoryFileTimestamp'],
    collectedData: [
      {
        type: 'NSPrivacyCollectedDataTypeUserID',
        linked: true,
        tracking: false,
        purposes: ['NSPrivacyCollectedDataTypePurposeAppFunctionality']
      },
      {
        type: 'NSPrivacyCollectedDataTypeName',
        linked: false,
        tracking: false,
        purposes: []
      }
    ],
    accessedApis: [
      {
        type: 'NSPrivacyAccessedAPICategoryFileTimestamp',
        reasons: ['C617.1']
      }
    ]
  }
}

describe('CapabilitiesDialog', () => {
  it('shows the IPA permission, privacy, network-security and capability facts', async () => {
    const user = userEvent.setup()
    await renderInApp(
      <CapabilitiesDialog
        name="Test app"
        capabilities={capabilities}
        onClose={noop}
      />
    )

    expect(
      screen.getByText(t('preload.access.permission.camera'))
    ).toBeDefined()
    await user.click(
      screen.getByRole('button', {
        name: t('preload.access.permission.camera')
      })
    )
    expect(screen.getByText('NSCameraUsageDescription')).toBeDefined()
    expect(screen.getByText('Scan example documents')).toBeDefined()
    expect(screen.getByText('audio')).toBeDefined()
    expect(screen.getByText(t('preload.access.requirements'))).toBeDefined()
    expect(screen.getByText(t('preload.access.requirementsBody'))).toBeDefined()
    expect(screen.getByText('UIRequiredDeviceCapabilities')).toBeDefined()
    expect(screen.getByText('arm64')).toBeDefined()
    expect(screen.getByText('metal')).toBeDefined()
    expect(screen.getByText('_example._tcp')).toBeDefined()
    expect(screen.getByText('other-app')).toBeDefined()
    expect(screen.getByText('example')).toBeDefined()
    expect(screen.getByText(t('preload.access.insecureSome'))).toBeDefined()
    expect(screen.getByText('NSAllowsArbitraryLoadsForMedia')).toBeDefined()
    expect(screen.getByText('NSAllowsArbitraryLoadsInWebContent')).toBeDefined()
    expect(screen.getByText('example.test')).toBeDefined()
    expect(screen.getByText('NSPrivacyCollectedDataTypeUserID')).toBeDefined()
    expect(screen.getByText(t('preload.access.linkedToUser'))).toBeDefined()
    expect(screen.getByText(t('preload.access.notLinkedToUser'))).toBeDefined()
    expect(screen.getByText(t('preload.access.purposes'))).toBeDefined()
    expect(
      screen.getByText('NSPrivacyCollectedDataTypePurposeAppFunctionality')
    ).toBeDefined()
    expect(screen.getByText(t('preload.access.reasons'))).toBeDefined()
    expect(screen.getByText('C617.1')).toBeDefined()
    expect(
      screen.getByText('com.apple.developer.kernel.increased-memory-limit')
    ).toBeDefined()
    expect(screen.queryByText('get-task-allow')).toBeNull()
    expect(
      screen.queryByText(t('preload.access.provisioningCapabilityLoss'))
    ).toBeNull()
  })

  it('does not warn for capabilities Signet now provisions', async () => {
    await renderInApp(
      <CapabilitiesDialog
        name="Test app"
        capabilities={{
          ...capabilities,
          activeEntitlementKeys: [
            'com.apple.developer.healthkit',
            'com.apple.developer.default-data-protection'
          ]
        }}
        onClose={noop}
      />
    )

    expect(
      screen.queryByText(t('preload.access.provisioningCapabilityLoss'))
    ).toBeNull()
  })

  it('warns that provisioning can drop declared capabilities', async () => {
    await renderInApp(
      <CapabilitiesDialog
        name="Test app"
        capabilities={{
          ...capabilities,
          activeEntitlementKeys: [
            'aps-environment',
            'com.apple.developer.kernel.increased-memory-limit'
          ]
        }}
        onClose={noop}
      />
    )

    expect(
      screen.getByText(t('preload.access.provisioningCapabilityLoss'))
    ).toBeDefined()
  })

  it('says plainly when no permission or network-security exception is declared', async () => {
    await renderInApp(
      <CapabilitiesDialog
        name="Test app"
        capabilities={emptyCapabilities}
        onClose={noop}
      />
    )

    expect(screen.getByText(t('preload.access.none'))).toBeDefined()
    expect(screen.queryByText(t('preload.access.requirements'))).toBeNull()
    expect(
      screen.getByText(t('preload.access.noPrivacyManifest'))
    ).toBeDefined()
    expect(screen.getByText(t('preload.access.noAtsExceptions'))).toBeDefined()
  })

  it('shows nested framework privacy detail when the main app has no manifest', async () => {
    await renderInApp(
      <CapabilitiesDialog
        name="Test app"
        capabilities={{
          ...emptyCapabilities,
          nestedPrivacyManifests: [
            {
              path: 'Frameworks/SQLite.framework',
              valid: true,
              tracking: false,
              trackingDomains: [],
              collectedDataTypes: [],
              accessedApiTypes: ['NSPrivacyAccessedAPICategoryUserDefaults'],
              collectedData: [],
              accessedApis: [
                {
                  type: 'NSPrivacyAccessedAPICategoryUserDefaults',
                  reasons: ['CA92.1']
                }
              ]
            }
          ]
        }}
        onClose={noop}
      />
    )

    expect(
      screen.getByText(t('preload.access.noMainPrivacyManifest'))
    ).toBeDefined()
    expect(screen.getByText(t('preload.access.nestedPrivacy'))).toBeDefined()
    expect(screen.getByText('Frameworks/SQLite.framework')).toBeDefined()
    expect(
      screen.getByText('NSPrivacyAccessedAPICategoryUserDefaults')
    ).toBeDefined()
    expect(screen.getByText('CA92.1')).toBeDefined()
  })

  it('shows an unreadable privacy manifest as a warning', async () => {
    await renderInApp(
      <CapabilitiesDialog
        name="Test app"
        capabilities={{
          ...emptyCapabilities,
          privacyManifest: {
            valid: false,
            tracking: false,
            trackingDomains: [],
            collectedDataTypes: [],
            accessedApiTypes: [],
            collectedData: [],
            accessedApis: []
          }
        }}
        onClose={noop}
      />
    )

    expect(screen.getByText(t('preload.access.invalid'))).toBeDefined()
  })

  it('explains global insecure HTTP, declared tracking and debugger access plainly', async () => {
    await renderInApp(
      <CapabilitiesDialog
        name="Test app"
        capabilities={{
          ...emptyCapabilities,
          transportSecurity: {
            ...emptyCapabilities.transportSecurity,
            allowsArbitraryLoads: true
          },
          activeEntitlementKeys: ['get-task-allow'],
          privacyManifest: {
            valid: true,
            tracking: true,
            trackingDomains: ['tracking.example'],
            collectedDataTypes: [],
            accessedApiTypes: [],
            collectedData: [],
            accessedApis: []
          }
        }}
        onClose={noop}
      />
    )

    expect(screen.getByText(t('preload.access.insecureAnywhere'))).toBeDefined()
    expect(screen.getByText(t('preload.access.trackingDeclared'))).toBeDefined()
    expect(screen.getByText(t('preload.access.debuggerAllowed'))).toBeDefined()
  })

  it('explains tracking domains even when tracking itself is not declared', async () => {
    await renderInApp(
      <CapabilitiesDialog
        name="Test app"
        capabilities={{
          ...emptyCapabilities,
          privacyManifest: {
            valid: true,
            tracking: false,
            trackingDomains: ['tracking.example'],
            collectedDataTypes: [],
            accessedApiTypes: [],
            collectedData: [],
            accessedApis: []
          }
        }}
        onClose={noop}
      />
    )

    expect(
      screen.getByText(t('preload.access.trackingDomainsDeclared'))
    ).toBeDefined()
  })

  it('treats per-entry tracking as declared tracking and explains empty manifests', async () => {
    await renderInApp(
      <CapabilitiesDialog
        name="Test app"
        capabilities={{
          ...emptyCapabilities,
          privacyManifest: {
            valid: true,
            tracking: false,
            trackingDomains: [],
            collectedDataTypes: ['NSPrivacyCollectedDataTypeUserID'],
            accessedApiTypes: [],
            collectedData: [
              {
                type: 'NSPrivacyCollectedDataTypeUserID',
                linked: null,
                tracking: true,
                purposes: []
              }
            ],
            accessedApis: []
          },
          nestedPrivacyManifests: [
            {
              path: 'Frameworks/Empty.framework',
              valid: true,
              tracking: false,
              trackingDomains: [],
              collectedDataTypes: [],
              accessedApiTypes: [],
              collectedData: [],
              accessedApis: []
            }
          ]
        }}
        onClose={noop}
      />
    )

    expect(screen.getByText(t('preload.access.trackingDeclared'))).toBeDefined()
    expect(screen.getByText(t('preload.access.usedForTracking'))).toBeDefined()
    expect(screen.queryByText(t('preload.access.notLinkedToUser'))).toBeNull()
    expect(
      screen.getByText(t('preload.access.emptyPrivacyManifest'))
    ).toBeDefined()
  })

  it('closes from its footer action', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    await renderInApp(
      <CapabilitiesDialog
        name="Test app"
        capabilities={capabilities}
        onClose={onClose}
      />
    )

    await user.click(
      screen.getByRole('button', { name: t('preload.detail.close') })
    )
    expect(onClose).toHaveBeenCalledOnce()
  })
})
