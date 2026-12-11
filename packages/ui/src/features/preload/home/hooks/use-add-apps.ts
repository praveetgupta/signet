import { useCallback, useState } from 'react'

import type { BrowseEntry } from '@ui/features/preload/home/types.ts'
import { linkLabel } from '@ui/features/preload/home/utils/check-link.ts'
import { itemFromFile } from '@ui/features/preload/home/utils/item-from-file.ts'
import { useEngine } from '@ui/hooks/use-engine.ts'
import { usePreloadList } from '@ui/hooks/use-preload-list.ts'
import { useUiServices } from '@ui/hooks/use-ui-services.ts'
import type { Channel, SourceAppVersion } from '@ui/services/engine/types.ts'

/** The four ways to add apps: dropped files, the host's file dialog, a link, and Browse apps. */
export const useAddApps = () => {
  const engine = useEngine()
  const { droppedFileId, logger } = useUiServices()
  const { add } = usePreloadList()
  const [isChoosing, setChoosing] = useState(false)

  const addFiles = useCallback(
    (files: readonly File[]) => {
      void Promise.all(
        files.map(async (file) =>
          itemFromFile(file, await droppedFileId(file).catch(() => undefined))
        )
      ).then(add)
    },
    [add, droppedFileId]
  )

  const choose = () => {
    setChoosing(true)
    engine
      .chooseIpas()
      .then((chosen) =>
        add(
          chosen.map(({ id, name, size }) => ({
            label: name,
            size,
            source: { kind: 'file' as const, fileId: id }
          }))
        )
      )
      .catch(() => logger.warn('could not open the file dialog'))
      .finally(() => setChoosing(false))
  }

  const addLink = (url: string, sha256?: string) =>
    add([
      {
        label: linkLabel(url),
        source: {
          kind: 'url',
          url: url.trim(),
          ...(sha256 ? { sha256 } : {})
        }
      }
    ])

  /** An app from Browse apps: a catalog app by id (on the channel picked in its details), a source's version by link. */
  const addBrowsed = (
    entry: BrowseEntry,
    version?: SourceAppVersion,
    channel?: Channel
  ) => {
    if (entry.catalogApp) {
      const { id, name } = entry.catalogApp

      add([
        {
          label: name,
          appId: id,
          iconUrl: entry.iconUrl,
          tint: entry.tint,
          source: channel
            ? { kind: 'catalog', appId: id, channel }
            : { kind: 'catalog', appId: id }
        }
      ])
      return
    }
    const picked = version ?? entry.sourceApp?.versions[0]

    if (!picked) return
    add([
      {
        label: entry.name,
        appId: entry.bundleId,
        origin: entry.sourceName,
        iconUrl: entry.iconUrl,
        tint: entry.tint,
        source: { kind: 'url', url: picked.downloadUrl }
      }
    ])
  }

  return { addFiles, choose, isChoosing, addLink, addBrowsed }
}
