// The fake installApps: the Engine's steps for a list of apps, with their real ids (`inspect-0`, `install-1`):
// each app found and checked, the Apple account once, then each app provisioned, signed and installed, and
// each pairing-aware catalog app given its pairing file when it is in the list. A manually added store asks before certificate sharing.
// The fake refreshApps adds the apps that only get new profiles after them (`profiles-2`), and skips the
// certificate and App IDs when nothing is signed again.
import { PromptKind, StepLabel } from '@signet/rpc'
import {
  certificate,
  checkDevice,
  chooseTeam,
  download,
  freeApps,
  installing,
  provisioning,
  quick,
  reporting,
  signIn,
  signing,
  step
} from '@ui/services/engine/fake/fake-install-steps.ts'
import type { FakeWorld } from '@ui/services/engine/fake/fake-world.ts'
import type {
  FakeApp,
  FakeInstallState,
  ScriptedStep,
  StepBody
} from '@ui/services/engine/fake/types.ts'

const certificateSharing =
  (app: FakeApp): StepBody =>
  async (_state, context) => {
    const bundleId = app.name.includes('AltStore')
      ? 'com.rileytestut.AltStore'
      : 'com.SideStore.SideStore'
    const approved = await context.prompt<boolean>({
      kind: PromptKind.ShareCertificate,
      data: { appName: app.name, bundleId }
    })
    context.detail({ kind: 'certificate-shared', isShared: approved })
    return undefined
  }

const isManualCertificateStore = (app: FakeApp) =>
  !app.isCatalog &&
  !app.isInstalled &&
  (app.name.includes('AltStore') || app.name.includes('SideStore'))

const prepareSteps = (
  world: FakeWorld,
  app: FakeApp,
  index: number
): ScriptedStep<FakeInstallState>[] => [
  ...(app.isCatalog
    ? [
        step(
          world,
          `resolve-${index}`,
          StepLabel.resolve,
          1,
          reporting({
            kind: 'release',
            version: app.releaseVersion ?? app.version,
            channel: 'stable'
          })
        )
      ]
    : []),
  ...(app.isCatalog || app.isDirect
    ? [
        step(
          world,
          `download-${index}`,
          StepLabel.download,
          6,
          download(world, app.isDirect ? app.checksumVerified : undefined)
        )
      ]
    : []),
  step(
    world,
    `inspect-${index}`,
    StepLabel.inspect,
    1,
    reporting({
      kind: 'app',
      name: app.name,
      version: app.version,
      extensions: app.extensions
    })
  ),
  ...(isManualCertificateStore(app)
    ? [
        step(
          world,
          `certificate-sharing-${index}`,
          StepLabel.certificateSharing,
          1,
          certificateSharing(app)
        )
      ]
    : [])
]

const installSteps = (
  world: FakeWorld,
  app: FakeApp,
  index: number
): ScriptedStep<FakeInstallState>[] => [
  step(
    world,
    `free-apps-${index}`,
    StepLabel.freeApps,
    1,
    freeApps(world),
    (state) => state.isFreeTeam === false || app.installedVersion !== undefined
  ),
  step(
    world,
    `provision-${index}`,
    StepLabel.provision,
    2,
    provisioning(app.extensions + 1)
  ),
  step(
    world,
    `sign-${index}`,
    StepLabel.sign,
    4,
    signing(world, app.extensions + 1)
  ),
  step(world, `install-${index}`, StepLabel.install, 6, installing(world))
]

/** Save signed .ipa instead: provisioned and signed like an install, then written to the folder picked. */
const saveSteps = (
  world: FakeWorld,
  app: FakeApp,
  index: number,
  folder: string
): ScriptedStep<FakeInstallState>[] => [
  step(
    world,
    `provision-${index}`,
    StepLabel.provision,
    2,
    provisioning(app.extensions + 1)
  ),
  step(
    world,
    `sign-${index}`,
    StepLabel.sign,
    4,
    signing(world, app.extensions + 1)
  ),
  step(
    world,
    `save-${index}`,
    StepLabel.save,
    1,
    reporting({
      kind: 'saved',
      path: `${folder}/${app.name} ${app.version}.ipa`
    })
  )
]

const signingSteps = (
  world: FakeWorld,
  apps: readonly FakeApp[]
): ScriptedStep<FakeInstallState>[] => {
  const newIds = apps.reduce((total, app) => total + app.extensions + 1, 0)

  return apps.length === 0
    ? []
    : [
        step(
          world,
          'certificate',
          StepLabel.certificate,
          1,
          certificate(world)
        ),
        step(
          world,
          'app-ids',
          StepLabel.appIds,
          1,
          reporting({
            kind: 'app-ids',
            created: newIds,
            reused: 0,
            left: 8 - newIds
          })
        )
      ]
}

export const fakeAppsSteps = (
  world: FakeWorld,
  apps: readonly FakeApp[],
  /** Refresh: how many apps get new profiles only, numbered after `apps`. */
  profiles = 0,
  /** Save signed .ipa instead: the apps (by position) saved in `folder`. */
  save?: { readonly folder: string; readonly apps: readonly number[] }
): ScriptedStep<FakeInstallState>[] => {
  const isSaved = (index: number) => save?.apps.includes(index) ?? false
  const profileSteps = Array.from({ length: profiles }, (_, offset) =>
    step(
      world,
      `profiles-${apps.length + offset}`,
      StepLabel.refreshProfiles,
      2,
      reporting({ kind: 'profiles', count: 1 })
    )
  )

  const steps = [
    step(world, 'device', StepLabel.device, 1, checkDevice(world)),
    ...apps.flatMap((app, index) => prepareSteps(world, app, index)),
    step(world, 'sign-in', StepLabel.signIn, 1, signIn(world)),
    step(world, 'team', StepLabel.team, 1, chooseTeam(world)),
    step(
      world,
      'register-device',
      StepLabel.registerDevice,
      1,
      reporting({ kind: 'device-registration', isNew: false })
    ),
    ...signingSteps(world, apps),
    ...apps.flatMap((app, index) =>
      save && isSaved(index)
        ? saveSteps(world, app, index, save.folder)
        : installSteps(world, app, index)
    ),
    ...profileSteps,
    ...apps.flatMap((app, index) =>
      app.pairing !== undefined && !isSaved(index)
        ? [
            step(
              world,
              `pairing-${index}`,
              StepLabel.pairing,
              1,
              reporting({ kind: 'pairing', apps: [app.name], remote: true })
            )
          ]
        : []
    ),
    step(world, 'remember', StepLabel.remember, 1, quick)
  ]

  // Orchestration tests prove grouping, queueing and recovery, not progress reporting. Hundreds of zero-timeout
  // progress turns otherwise make those integration tests depend on how heavily the parallel test machine is loaded.
  if (world.condensedRuns)
    return steps.map((scripted) => ({
      ...scripted,
      run: async () => undefined
    }))

  return steps
}
