import {
  Circle,
  CircleAlert,
  CircleCheck,
  CircleDashed,
  CircleX,
  LoaderCircle,
  type LucideIcon
} from 'lucide-react'

import type {
  InstallPhase,
  OutcomeTone,
  RunTarget,
  TargetKind
} from '@ui/features/install/run/types.ts'
import type { TranslationKey } from '@ui/i18n/setup/types.ts'
import type {
  RefreshKind,
  RunStatus,
  StepState
} from '@ui/state/active-run/types.ts'

/** Where a successful install can send its real-device validation result. */
export const VALIDATION_REPORT_URL =
  'https://github.com/praveetgupta/signet/issues/new?template=device-validation.yml'

/** The run's title for each kind of run and status. */
const runTitleKeys = {
  sidestore: {
    starting: 'install.run.title.running',
    running: 'install.run.title.running',
    waiting: 'install.run.title.running',
    answering: 'install.run.title.running',
    completed: 'install.run.title.completed',
    failed: 'install.run.title.failed',
    cancelled: 'install.run.title.cancelled'
  },
  apps: {
    starting: 'preload.run.title.running',
    running: 'preload.run.title.running',
    waiting: 'preload.run.title.running',
    answering: 'preload.run.title.running',
    completed: 'preload.run.title.completed',
    failed: 'preload.run.title.failed',
    cancelled: 'install.run.title.cancelled'
  },
  repair: {
    starting: 'repair.run.title.running',
    running: 'repair.run.title.running',
    waiting: 'repair.run.title.running',
    answering: 'repair.run.title.running',
    completed: 'repair.run.title.completed',
    failed: 'repair.run.title.failed',
    cancelled: 'install.run.title.cancelled'
  }
} as const satisfies Record<TargetKind, Record<RunStatus, TranslationKey>>

/** A finished run's words: its title and what to do on the device. */
const doneKeys = {
  sidestore: { title: 'install.done.title', open: 'install.done.open' },
  apps: { title: 'preload.done.title', open: 'preload.done.open' },
  repair: { title: 'repair.done.title', open: 'repair.done.open' }
} as const satisfies Record<
  TargetKind,
  { readonly title: TranslationKey; readonly open: TranslationKey }
>

const appsSaveRunTitleKeys = {
  none: {},
  some: {
    starting: 'preload.run.title.runningMixed',
    running: 'preload.run.title.runningMixed',
    waiting: 'preload.run.title.runningMixed',
    answering: 'preload.run.title.runningMixed',
    completed: 'preload.run.title.completedMixed',
    failed: 'preload.run.title.failedMixed'
  },
  all: {
    starting: 'preload.run.title.runningSaved',
    running: 'preload.run.title.runningSaved',
    waiting: 'preload.run.title.runningSaved',
    answering: 'preload.run.title.runningSaved',
    completed: 'preload.run.title.completedSaved',
    failed: 'preload.run.title.failedSaved'
  }
} as const satisfies Record<
  NonNullable<RunTarget['saveMode']>,
  Partial<Record<RunStatus, TranslationKey>>
>

/** The run title's key, exact for apps being installed, signed and saved, or both. */
export const runTitleKeyOf = (
  target: RunTarget,
  status: RunStatus
): TranslationKey => {
  if (target.kind !== 'apps') return runTitleKeys[target.kind][status]

  const saveTitles = appsSaveRunTitleKeys[target.saveMode ?? 'none'] as Partial<
    Record<RunStatus, TranslationKey>
  >

  return saveTitles[status] ?? runTitleKeys.apps[status]
}

/** A finished run's title key, exact when apps were saved instead of installed. */
export const doneTitleKeyOf = (target: RunTarget): TranslationKey => {
  if (target.kind !== 'apps') return doneKeys[target.kind].title
  if (target.saveMode === 'all') return 'preload.run.title.completedSaved'
  if (target.saveMode === 'some') return 'preload.run.title.completedMixed'

  return doneKeys.apps.title
}

/** What a finished run tells the user to do next, exact when files were saved instead of installed. */
export const doneOpenKeyOf = (target: RunTarget): TranslationKey => {
  if (target.kind !== 'apps') return doneKeys[target.kind].open
  if (target.saveMode === 'all') return 'preload.done.openSaved'
  if (target.saveMode === 'some') return 'preload.done.openMixed'

  return doneKeys.apps.open
}

/** The tints of an outcome box: the box itself and its title. */
export const outcomeToneClasses = {
  success: { box: 'bg-success-soft', title: 'text-success' },
  warning: { box: 'bg-warning-soft', title: 'text-warning-soft-foreground' },
  danger: { box: 'bg-danger-soft', title: 'text-danger-soft-foreground' }
} as const satisfies Record<
  OutcomeTone,
  { readonly box: string; readonly title: string }
>

export const stepIcons = {
  pending: { icon: Circle, className: 'text-muted' },
  active: {
    icon: LoaderCircle,
    className: 'text-accent motion-safe:animate-spin'
  },
  waiting: { icon: CircleAlert, className: 'text-warning-soft-foreground' },
  done: { icon: CircleCheck, className: 'text-success' },
  skipped: { icon: CircleDashed, className: 'text-muted' },
  failed: { icon: CircleX, className: 'text-danger-soft-foreground' }
} as const satisfies Record<StepState, { icon: LucideIcon; className: string }>

export const stepRowClasses = {
  pending: 'text-muted',
  active: 'bg-surface-secondary font-medium',
  waiting: 'bg-surface-secondary font-medium',
  done: '',
  skipped: 'text-muted',
  failed: 'font-medium text-danger-soft-foreground'
} as const satisfies Record<StepState, string>

/** The state said in words where the icon alone would not say it. */
export const stepStateKeys: Partial<Record<StepState, TranslationKey>> = {
  waiting: 'install.run.stepState.waiting',
  skipped: 'install.run.stepState.skipped',
  failed: 'install.run.stepState.failed'
}

/** How a group of an apps run's steps is going, in words and colour. */
export const groupStateText = {
  failed: {
    key: 'preload.run.group.failed',
    className: 'text-danger-soft-foreground'
  },
  done: { key: 'preload.run.group.done', className: 'text-success' },
  active: { key: 'preload.run.group.active', className: 'text-foreground' },
  pending: { key: 'preload.run.group.pending', className: 'text-muted' }
} as const satisfies Record<
  string,
  { readonly key: TranslationKey; readonly className: string }
>

/** installd's phase names, as the three things the user sees; an unknown one counts as installing. */
export const installdPhases: Readonly<Record<string, InstallPhase>> = {
  CreatingStagingDirectory: 'unpacking',
  ExtractingPackage: 'unpacking',
  TakingInstallLock: 'unpacking',
  InspectingPackage: 'checking',
  PreflightingApplication: 'checking',
  VerifyingApplication: 'checking',
  InstallingEmbeddedProfile: 'installing',
  CreatingContainer: 'installing',
  InstallingApplication: 'installing',
  PostflightingApplication: 'installing',
  SandboxingApplication: 'installing',
  GeneratingApplicationMap: 'installing'
}

/** What each install phase is called. */
export const installPhaseKeys = {
  unpacking: 'install.run.live.phase.unpacking',
  checking: 'install.run.live.phase.checking',
  installing: 'install.run.live.phase.installing'
} as const satisfies Record<InstallPhase, TranslationKey>

/** How the device is reached, in words. */
export const connectionKeys = {
  usb: 'install.run.connection.usb',
  network: 'install.run.connection.network'
} as const satisfies Record<'usb' | 'network', TranslationKey>

/** What each provisioning task is called while it runs; an unknown one shows its count only. */
export const provisionTaskKeys: Readonly<Record<string, TranslationKey>> = {
  team: 'install.run.live.task.team',
  'app-ids': 'install.run.live.task.appIds',
  'app-group': 'install.run.live.task.appGroup',
  profiles: 'install.run.live.task.profiles'
}

/** What a refresh does to an app, under its name in the run. */
export const refreshNoteKeys = {
  profile: 'preload.run.refresh.profile',
  certificate: 'preload.run.refresh.certificate',
  unmarked: 'preload.run.refresh.unmarked',
  'app-id': 'preload.run.refresh.appId',
  sidestore: 'preload.run.refresh.sidestore'
} as const satisfies Record<RefreshKind, TranslationKey>
