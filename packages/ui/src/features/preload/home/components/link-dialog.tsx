import {
  Button,
  FieldError,
  Input,
  Label,
  Modal,
  TextField
} from '@heroui/react'
import { type FormEvent, useState } from 'react'
import { useTranslation } from 'react-i18next'

import {
  checksumProblem,
  linkProblem,
  normaliseSha256
} from '@ui/features/preload/home/utils/check-link.ts'

type LinkDialogProps = {
  onAdd: (url: string, sha256?: string) => void
  onClose: () => void
}

/** "Add from a link": a direct https link to an .ipa, which the Engine downloads and then reads like any app. */
export const LinkDialog = ({ onAdd, onClose }: LinkDialogProps) => {
  const { t } = useTranslation()
  const [url, setUrl] = useState('')
  const [sha256, setSha256] = useState('')
  const [problemKey, setProblemKey] = useState<ReturnType<typeof linkProblem>>()
  const [shaProblemKey, setShaProblemKey] =
    useState<ReturnType<typeof checksumProblem>>()
  const onOpenChange = (isOpen: boolean) => {
    if (!isOpen) onClose()
  }
  const onChange = (value: string) => {
    setUrl(value)
    setProblemKey(undefined)
  }
  const onChecksumChange = (value: string) => {
    setSha256(value)
    setShaProblemKey(undefined)
  }
  const onFormSubmit = (event: FormEvent) => {
    event.preventDefault()
    const problem = linkProblem(url)
    const shaProblem = checksumProblem(sha256)
    if (problem || shaProblem) {
      setProblemKey(problem)
      setShaProblemKey(shaProblem)
      return
    }
    const normalised = normaliseSha256(sha256)
    onAdd(url, normalised || undefined)
    onClose()
  }

  return (
    <Modal>
      <Modal.Backdrop isOpen onOpenChange={onOpenChange}>
        <Modal.Container placement="center">
          <Modal.Dialog>
            <form onSubmit={onFormSubmit}>
              <Modal.Header>
                <Modal.Heading>{t('preload.link.title')}</Modal.Heading>
              </Modal.Header>
              <Modal.Body className="flex flex-col gap-3">
                <p className="text-muted text-sm">{t('preload.link.body')}</p>
                <TextField
                  type="url"
                  value={url}
                  onChange={onChange}
                  isInvalid={problemKey !== undefined}
                  autoFocus
                >
                  <Label>{t('preload.link.label')}</Label>
                  <Input
                    inputMode="url"
                    placeholder={t('preload.link.placeholder')}
                  />
                  {problemKey ? <FieldError>{t(problemKey)}</FieldError> : null}
                </TextField>
                <TextField
                  value={sha256}
                  onChange={onChecksumChange}
                  isInvalid={shaProblemKey !== undefined}
                >
                  <Label>{t('preload.link.checksumLabel')}</Label>
                  <Input
                    autoComplete="off"
                    spellCheck={false}
                    placeholder={t('preload.link.checksumPlaceholder')}
                  />
                  {shaProblemKey ? (
                    <FieldError>{t(shaProblemKey)}</FieldError>
                  ) : null}
                </TextField>
                <p className="text-muted text-xs">
                  {t('preload.link.checksumHint')}
                </p>
                <p className="text-muted text-xs">
                  {t('preload.link.queryHint')}
                </p>
              </Modal.Body>
              <Modal.Footer className="flex justify-end gap-2">
                <Button variant="tertiary" onPress={onClose}>
                  {t('prompts.cancel')}
                </Button>
                <Button type="submit">{t('preload.link.add')}</Button>
              </Modal.Footer>
            </form>
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </Modal>
  )
}
