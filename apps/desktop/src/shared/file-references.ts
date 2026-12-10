// The one tiny extra surface the preload exposes besides forwarding ports: turn a real dropped File into the opaque
// file id main issued for it. The page never receives an ipcRenderer or a file-system path.
export const FILE_REFERENCES_GLOBAL = 'signetFiles'

/** The preload↔main channel that registers a dropped file's path in main and returns its opaque id. */
export const IPA_FILE_REGISTRATION_CHANNEL = 'signet:register-ipa-file'

export type FileReferences = {
  /** The host-issued id of a `.ipa` file the user dropped (a `File` from a drop event); empty for any other file. */
  fileIdOf(file: unknown): Promise<string>
}
