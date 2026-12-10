import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { PageHeader } from '@ui/components/page-header.tsx'
import { RunElsewhereNotice } from '@ui/components/run-elsewhere-notice.tsx'
import { ChecklistNotice } from '@ui/features/devices/checklist/components/checklist-notice.tsx'
import { BlockedNotice } from '@ui/features/install/home/components/blocked-notice.tsx'
import { DeviceInUseNotice } from '@ui/features/install/home/components/device-in-use-notice.tsx'
import { SignInNeededNotice } from '@ui/features/install/home/components/sign-in-needed-notice.tsx'
import { BrowseSection } from '@ui/features/preload/home/components/browse-section.tsx'
import { DropZone } from '@ui/features/preload/home/components/drop-zone.tsx'
import { LinkDialog } from '@ui/features/preload/home/components/link-dialog.tsx'
import { PreloadFooter } from '@ui/features/preload/home/components/preload-footer.tsx'
import { PreloadList } from '@ui/features/preload/home/components/preload-list.tsx'
import { PreloadSummary } from '@ui/features/preload/home/components/preload-summary.tsx'
import { PreloadTabs } from '@ui/features/preload/home/components/preload-tabs.tsx'
import { SourcesPanel } from '@ui/features/preload/home/components/sources-panel.tsx'
import { useAddApps } from '@ui/features/preload/home/hooks/use-add-apps.ts'
import { useFileDrop } from '@ui/features/preload/home/hooks/use-file-drop.ts'
import { usePlanTarget } from '@ui/features/preload/home/hooks/use-plan-target.ts'
import { usePreloadRows } from '@ui/features/preload/home/hooks/use-preload-rows.ts'
import type { PreloadTab } from '@ui/features/preload/home/types.ts'
import {
  type CopySuggestion,
  copySuggestion
} from '@ui/features/preload/home/utils/copy-suggestion.ts'
import { preloadReadiness } from '@ui/features/preload/home/utils/preload-readiness.ts'
import { preloadTotals } from '@ui/features/preload/home/utils/preload-totals.ts'
import { runAppsOf } from '@ui/features/preload/home/utils/run-apps-of.ts'
import { useEngine } from '@ui/hooks/use-engine.ts'
import { usePreloadList } from '@ui/hooks/use-preload-list.ts'
import { useRun } from '@ui/hooks/use-run.ts'
import { isRunActive } from '@ui/state/active-run/run-view.ts'

/**
 * The Preload page before a run: what to fix first (the device, the Apple ID), then two tabs. Add apps: the ways to
 * add apps, Browse apps (every source's apps), the list with what the Engine read of each app, what the whole list
 * uses, and Install. Sources: the app sources Browse apps reads.
 */
export const PreloadHome = () => {
  const { t } = useTranslation()
  const {
    items,
    copy: copyItem,
    remove,
    setSave,
    setCustomize,
    clear
  } = usePreloadList()
  const engine = useEngine()
  const { run, startApps } = useRun()
  const { target, deviceState, accountState, iosVersion } = usePlanTarget()
  const { addFiles, choose, isChoosing, addLink, addBrowsed } = useAddApps()
  const isOver = useFileDrop(addFiles)
  const [isLinkOpen, setLinkOpen] = useState(false)
  const [tab, setTab] = useState<PreloadTab>('apps')
  const [customizingId, setCustomizingId] = useState<string>()
  const [copyingId, setCopyingId] = useState<string>()
  const [copyDraft, setCopyDraft] = useState<CopySuggestion>()
  const rows = usePreloadRows(items, target)
  const totals = preloadTotals(rows)
  const readiness = preloadReadiness(
    isRunActive(run?.view),
    deviceState,
    accountState,
    rows,
    totals
  )
  const onLink = () => setLinkOpen(true)
  const onCloseLink = () => setLinkOpen(false)
  const onManageSources = () => setTab('sources')
  const onDuplicate = (id: string) => {
    const original = rows.find((row) => row.item.id === id)
    if (!original) return
    const copied = copyItem(id)
    if (!copied) return
    setCopyDraft(
      copySuggestion(original, rows, (name) =>
        t('preload.customize.copyName', { name })
      )
    )
    setCopyingId(copied)
    setCustomizingId(copied)
  }
  const onOpenCustomize = (id: string) => setCustomizingId(id)
  const onCloseCustomize = (id: string, saved: boolean) => {
    if (id === copyingId) {
      if (!saved) remove(id)
      setCopyingId(undefined)
      setCopyDraft(undefined)
    }
    setCustomizingId(undefined)
  }

  const onInstall = async () => {
    if (!target) return
    const apps = runAppsOf(rows)
    const saved = apps.flatMap((app, index) => (app.save ? [index] : []))
    // Saving asks where first, in the host's dialog; cancelling it starts nothing.
    const folder =
      saved.length > 0 ? await engine.chooseSaveFolder() : undefined
    if (saved.length > 0 && !folder) return
    startApps(
      {
        ...target,
        apps: apps.map((app) => app.source),
        ...(folder ? { save: { folderId: folder.id, apps: saved } } : {})
      },
      apps
    )
  }
  const onInstallPress = () => void onInstall()

  return (
    <div className="flex w-full flex-col gap-6">
      <PageHeader
        titleKey="preload.title"
        descriptionKey="preload.description"
      />
      <RunElsewhereNotice page="apps" />
      <DeviceInUseNotice />
      <BlockedNotice />
      <SignInNeededNotice />
      <ChecklistNotice />
      <PreloadTabs
        tab={tab}
        onTab={setTab}
        appsCount={items.length}
        apps={
          <>
            <DropZone
              isOver={isOver}
              isChoosing={isChoosing}
              onChoose={choose}
              onLink={onLink}
            />
            <BrowseSection
              items={items}
              deviceIosVersion={iosVersion}
              onAdd={addBrowsed}
              onManage={onManageSources}
            />
            <PreloadList
              rows={rows}
              onRemove={remove}
              onSave={setSave}
              onCustomize={setCustomize}
              onDuplicate={onDuplicate}
              customizingId={customizingId}
              copyId={copyingId}
              copyDraft={copyDraft}
              onOpenCustomize={onOpenCustomize}
              onCloseCustomize={onCloseCustomize}
            />
            {totals.apps > 0 ? <PreloadSummary totals={totals} /> : null}
            <PreloadFooter
              readiness={readiness}
              count={totals.apps}
              saving={runAppsOf(rows).filter((app) => app.save).length}
              hasItems={items.length > 0}
              onInstall={onInstallPress}
              onClear={clear}
            />
          </>
        }
        sources={<SourcesPanel />}
      />
      {isLinkOpen ? <LinkDialog onAdd={addLink} onClose={onCloseLink} /> : null}
    </div>
  )
}
