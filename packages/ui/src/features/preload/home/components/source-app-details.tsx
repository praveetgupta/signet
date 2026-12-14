import { Button, ListBox, Modal, Select } from '@heroui/react'
import { Check, QrCode, TriangleAlert } from 'lucide-react'
import type { Key } from 'react'
import { useTranslation } from 'react-i18next'

import { DetailFact } from '@ui/features/preload/home/components/detail-fact.tsx'
import type { BrowseEntry } from '@ui/features/preload/home/types.ts'
import { downloadSourceLabel } from '@ui/features/preload/home/utils/download-source-label.ts'
import { unmetMinimumOs } from '@ui/features/preload/home/utils/minimum-os.ts'
import { useFormat } from '@ui/hooks/use-format.ts'
import type { SourceAppVersion } from '@ui/services/engine/types.ts'

type SourceAppDetailsProps = {
  entry: BrowseEntry
  deviceIosVersion?: string | undefined
  versions: readonly SourceAppVersion[]
  version: SourceAppVersion | undefined
  isAdded: boolean
  onVersion: (key: Key | null) => void
  /** Install with SideStore is offered (not for SideStore itself or a zipped archive). */
  canShare: boolean
  onShare: () => void
  onAdd: () => void
  onClose: () => void
}

/**
 * An app's details: what it is, which version (the latest, or an older one), its size, iOS and source; then Install
 * with SideStore, Close, and Add to the list.
 */
export const SourceAppDetails = ({
  entry,
  deviceIosVersion,
  versions,
  version,
  isAdded,
  onVersion,
  canShare,
  onShare,
  onAdd,
  onClose
}: SourceAppDetailsProps) => {
  const { t } = useTranslation()
  const { fileSize } = useFormat()
  const selectedIndex = version ? versions.indexOf(version) : 0
  const unmetMinimum = unmetMinimumOs(version?.minOsVersion, deviceIosVersion)

  const labelFor = (candidate: SourceAppVersion, index: number): string => {
    const version =
      index === 0
        ? t('preload.detail.latest', { version: candidate.version })
        : candidate.version
    let channel: string | undefined
    if (candidate.channel === 'stable') channel = t('install.channel.stable')
    else if (candidate.channel === 'nightly')
      channel = t('install.channel.nightly')

    return channel ? `${channel} · ${version}` : version
  }

  return (
    <>
      <Modal.Body className="flex flex-col gap-4">
        {entry.sourceApp?.description ? (
          <div className="flex flex-col gap-3">
            {entry.sourceApp.description.split('\n\n').map((paragraph) => (
              <p className="whitespace-pre-line text-sm" key={paragraph}>
                {paragraph}
              </p>
            ))}
          </div>
        ) : null}
        <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="flex flex-col gap-1 sm:col-span-2">
            <dt className="text-muted text-xs">
              {t('preload.detail.version')}
            </dt>
            <dd>
              <Select
                aria-label={t('preload.detail.version')}
                value={
                  versions.length ? String(Math.max(0, selectedIndex)) : null
                }
                onChange={onVersion}
              >
                <Select.Trigger>
                  <Select.Value />
                  <Select.Indicator />
                </Select.Trigger>
                <Select.Popover>
                  <ListBox>
                    {versions.map((candidate, index) => {
                      const label = labelFor(candidate, index)

                      return (
                        <ListBox.Item
                          key={String(index)}
                          id={String(index)}
                          textValue={label}
                        >
                          {label}
                          <ListBox.ItemIndicator />
                        </ListBox.Item>
                      )
                    })}
                  </ListBox>
                </Select.Popover>
              </Select>
              {version?.date ? (
                <span className="mt-1 block text-muted text-xs">
                  {version.date}
                </span>
              ) : null}
            </dd>
          </div>
          {version?.size ? (
            <DetailFact
              label={t('preload.detail.size')}
              value={fileSize(version.size)}
            />
          ) : null}
          <DetailFact
            label={t('preload.detail.needs')}
            value={
              version?.minOsVersion
                ? t('preload.detail.needsIos', {
                    version: version.minOsVersion
                  })
                : t('preload.detail.anyIos')
            }
          />
          {entry.catalogApp?.license ? (
            <DetailFact
              label={t('preload.detail.license')}
              value={entry.catalogApp.license}
            />
          ) : null}
          <DetailFact
            label={t('preload.detail.from')}
            value={entry.sourceName}
            note={t(
              entry.builtin ? 'preload.detail.builtin' : 'preload.detail.added'
            )}
          />
          {version ? (
            <DetailFact
              label={t('preload.detail.downloadSource')}
              value={downloadSourceLabel(version.downloadUrl)}
              className="sm:col-span-2"
            />
          ) : null}
        </dl>
        {unmetMinimum && deviceIosVersion ? (
          <p className="flex items-center gap-2 rounded-xl bg-warning-soft px-3 py-2 text-warning-soft-foreground text-sm">
            <TriangleAlert aria-hidden="true" className="size-4 shrink-0" />
            {t('compatibility.needsIos', {
              needs: unmetMinimum,
              has: deviceIosVersion
            })}
          </p>
        ) : null}
        {entry.builtin ? null : (
          <p className="text-muted text-xs">{t('preload.detail.untrusted')}</p>
        )}
      </Modal.Body>
      <Modal.Footer className="flex flex-wrap items-center justify-end gap-2">
        {canShare ? (
          <Button variant="tertiary" onPress={onShare}>
            <QrCode aria-hidden="true" className="size-4" />
            {t('sidestore.install')}
          </Button>
        ) : null}
        <Button variant="tertiary" onPress={onClose}>
          {t('preload.detail.close')}
        </Button>
        {isAdded ? (
          <span className="inline-flex items-center gap-1 text-accent text-sm">
            <Check aria-hidden="true" className="size-4" />
            {t('preload.detail.inList')}
          </span>
        ) : (
          <Button onPress={onAdd}>{t('preload.detail.add')}</Button>
        )}
      </Modal.Footer>
    </>
  )
}
