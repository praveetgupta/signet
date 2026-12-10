// The only API the preload gives the page: the opaque id of a .ipa file the user dropped on the window. webUtils can
// name the file here, but the path never crosses into the page; main registers it and only the id goes back.
import type { FileReferenceBridge } from '@desktop/preload/types.ts'
import {
  FILE_REFERENCES_GLOBAL,
  type FileReferences,
  IPA_FILE_REGISTRATION_CHANNEL
} from '@desktop/shared/file-references.ts'

export const exposeFileReferences = ({
  contextBridge,
  ipcRenderer,
  webUtils
}: FileReferenceBridge) => {
  const references: FileReferences = {
    fileIdOf: async (file) => {
      const path = webUtils.getPathForFile(file as never)
      if (!/\.ipa$/i.test(path)) return ''
      const id: unknown = await ipcRenderer.invoke(
        IPA_FILE_REGISTRATION_CHANNEL,
        path
      )

      return typeof id === 'string' ? id : ''
    }
  }
  contextBridge.exposeInMainWorld(FILE_REFERENCES_GLOBAL, references)
}
