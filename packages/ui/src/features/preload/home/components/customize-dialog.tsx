import {
  Button,
  Checkbox,
  Description,
  FieldError,
  Input,
  Label,
  Modal,
  TextField
} from '@heroui/react'
import { TriangleAlert } from 'lucide-react'
import { type FormEvent, useState } from 'react'
import { useTranslation } from 'react-i18next'

import type { PreloadRow } from '@ui/features/preload/home/types.ts'
import type { CopySuggestion } from '@ui/features/preload/home/utils/copy-suggestion.ts'
import {
  type BundleProblem,
  bundleProblemKey,
  customizationOf,
  customizationProblems,
  duplicateBundleId,
  normalizeCustomization
} from '@ui/features/preload/home/utils/customization.ts'
import { useCatalogApps } from '@ui/hooks/queries/use-catalog-apps.ts'
import type { InstallCustomization } from '@ui/services/engine/types.ts'

type CustomizeDialogProps = {
  row: PreloadRow
  rows: readonly PreloadRow[]
  onCustomize: (id: string, customize: InstallCustomization | undefined) => void
  /** `saved` distinguishes Save from every dismissal, so a just-created copy can be cancelled away. */
  onClose: (saved: boolean) => void
  copyMode?: boolean | undefined
  suggestion?: CopySuggestion | undefined
}

/** Advanced per-app identity choices; empty fields keep Signet's default name and `<original>.<TEAMID>` identifier. */
export const CustomizeDialog = ({
  row,
  rows,
  onCustomize,
  onClose,
  copyMode = false,
  suggestion
}: CustomizeDialogProps) => {
  const { t } = useTranslation()
  const catalogApps = useCatalogApps().data ?? []
  const current = customizationOf(row.item.source)
  const [displayName, setDisplayName] = useState(
    copyMode ? (suggestion?.displayName ?? '') : (current?.displayName ?? '')
  )
  const [bundleId, setBundleId] = useState(
    copyMode ? (suggestion?.bundleId ?? '') : (current?.bundleId ?? '')
  )
  const [stripExtensions, setStripExtensions] = useState(
    current?.stripExtensions === true
  )
  const catalogAppId =
    row.item.source?.kind === 'catalog' ? row.item.source.appId : undefined
  const extensionsRequired = catalogApps.some(
    (app) => app.id === catalogAppId && app.extensionsRequired === true
  )
  const effectiveStripExtensions = extensionsRequired ? false : stripExtensions
  const [nameProblem, setNameProblem] = useState(false)
  const [bundleProblem, setBundleProblem] = useState<BundleProblem>()
  const originalName = row.plan?.inspection.app.name ?? row.item.label
  const defaultBundleId = row.plan
    ? `${row.plan.inspection.app.identifier}.${row.plan.team.id}`
    : t('preload.customize.bundlePending')
  const onOpenChange = (isOpen: boolean) => {
    if (!isOpen) onClose(false)
  }
  const onCancel = () => onClose(false)
  const onDisplayNameChange = (value: string) => {
    setDisplayName(value)
    setNameProblem(false)
  }
  const onBundleIdChange = (value: string) => {
    setBundleId(value)
    setBundleProblem(undefined)
  }
  const onReset = () => {
    setDisplayName('')
    setBundleId('')
    setStripExtensions(false)
    setNameProblem(false)
    setBundleProblem(undefined)
  }
  const onFormSubmit = (event: FormEvent) => {
    event.preventDefault()
    const problems = customizationProblems(displayName, bundleId)
    const required = copyMode && !bundleId.trim()
    const duplicate =
      !required &&
      !problems.bundleId &&
      duplicateBundleId(rows, row.item.id, bundleId)
    if (problems.displayName || problems.bundleId || required || duplicate) {
      setNameProblem(problems.displayName !== undefined)
      let nextBundleProblem: BundleProblem | undefined
      if (required) nextBundleProblem = 'required'
      else if (problems.bundleId) nextBundleProblem = 'invalid'
      else if (duplicate) nextBundleProblem = 'duplicate'
      setBundleProblem(nextBundleProblem)
      return
    }

    onCustomize(
      row.item.id,
      normalizeCustomization(displayName, bundleId, effectiveStripExtensions)
    )
    onClose(true)
  }

  return (
    <Modal.Backdrop isOpen onOpenChange={onOpenChange}>
      <Modal.Container placement="center">
        <Modal.Dialog>
          <form
            className="flex min-h-0 flex-1 flex-col"
            onSubmit={onFormSubmit}
          >
            <Modal.Header>
              <Modal.Heading>
                {t(
                  copyMode
                    ? 'preload.duplicate.title'
                    : 'preload.customize.title',
                  { name: originalName }
                )}
              </Modal.Heading>
            </Modal.Header>
            <Modal.Body className="flex flex-col gap-3">
              <p className="text-muted text-sm">
                {t(
                  copyMode
                    ? 'preload.customize.copyBody'
                    : 'preload.customize.body'
                )}
              </p>
              <TextField
                value={displayName}
                onChange={onDisplayNameChange}
                isInvalid={nameProblem}
                autoFocus
              >
                <Label>{t('preload.customize.nameLabel')}</Label>
                <Input
                  autoComplete="off"
                  maxLength={120}
                  placeholder={originalName}
                />
                {nameProblem ? (
                  <FieldError>{t('preload.customize.invalidName')}</FieldError>
                ) : null}
              </TextField>
              <p className="-mt-2 text-muted text-xs">
                {t('preload.customize.nameHint')}
              </p>
              <TextField
                value={bundleId}
                onChange={onBundleIdChange}
                isInvalid={bundleProblem !== undefined}
              >
                <Label>{t('preload.customize.bundleLabel')}</Label>
                <Input
                  autoComplete="off"
                  spellCheck={false}
                  placeholder={defaultBundleId}
                />
                {bundleProblem ? (
                  <FieldError>{t(bundleProblemKey(bundleProblem))}</FieldError>
                ) : null}
              </TextField>
              <p className="-mt-2 break-all text-muted text-xs">
                {t('preload.customize.bundleHint')}
              </p>
              {extensionsRequired ? (
                <div
                  className="rounded-xl bg-surface-secondary px-3 py-2 text-muted text-xs"
                  data-testid="required-extensions"
                >
                  {t('preload.customize.stripRequiredHint')}
                </div>
              ) : (
                <Checkbox
                  isSelected={effectiveStripExtensions}
                  onChange={setStripExtensions}
                  className="w-full"
                >
                  <Checkbox.Content>
                    <Checkbox.Control>
                      <Checkbox.Indicator />
                    </Checkbox.Control>
                    <Label className="text-sm">
                      {t('preload.customize.stripLabel')}
                    </Label>
                  </Checkbox.Content>
                  <Description>{t('preload.customize.stripHint')}</Description>
                </Checkbox>
              )}
              <p className="flex gap-2 rounded-xl bg-warning-soft px-3 py-2 text-warning-soft-foreground text-xs">
                <TriangleAlert
                  aria-hidden="true"
                  className="mt-0.5 size-3.5 shrink-0"
                />
                <span>{t('preload.customize.warning')}</span>
              </p>
            </Modal.Body>
            <Modal.Footer className="flex flex-wrap justify-end gap-2">
              {!copyMode ? (
                <Button
                  variant="ghost"
                  className="mr-auto shrink-0"
                  onPress={onReset}
                >
                  {t('preload.customize.reset')}
                </Button>
              ) : null}
              <Button
                variant="tertiary"
                className="shrink-0"
                onPress={onCancel}
              >
                {t('prompts.cancel')}
              </Button>
              <Button type="submit" className="shrink-0">
                {t('preload.customize.save')}
              </Button>
            </Modal.Footer>
          </form>
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  )
}
