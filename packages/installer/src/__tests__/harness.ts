// Builds an Engine over the fakes and answers prompts from a script.
import {
  type FakeAppleOptions,
  type FakeDeviceOptions,
  fakeApple,
  fakeCatalog,
  fakeDevices,
  fakeSigner,
  ipaFile,
  memoryScratch,
  memorySecrets
} from '@installer/__tests__/fakes.ts'
import type { DirectDownloads } from '@installer/domain/ports/types.ts'
import { createEngine } from '@installer/engine.ts'
import { createMemoryInstalledStore } from '@installer/infrastructure/memory-installed-store.ts'
import { createMemoryKeptIpaStore } from '@installer/infrastructure/memory-kept-ipa-store.ts'
import type { PromptHandler, PromptRequest } from '@installer/pipeline/types.ts'
import { ErrorCode, SignetError } from '@signet/kernel'

export type HarnessOptions = {
  readonly device?: FakeDeviceOptions
  readonly apple?: FakeAppleOptions
  readonly signerIds?: Readonly<Record<string, string>>
  readonly directDownloads?: DirectDownloads
}

export const createHarness = (options: HarnessOptions = {}) => {
  const devices = fakeDevices(options.device)
  const apple = fakeApple(options.apple)
  const catalog = fakeCatalog()
  const signer = fakeSigner(options.signerIds)
  const installed = createMemoryInstalledStore()
  const kept = createMemoryKeptIpaStore()
  const secrets = memorySecrets()
  const scratch = memoryScratch()
  // Save signed .ipa instead: what was written, by folder and name.
  const saved: { folder: string; name: string; bytes: Uint8Array }[] = []
  const signedIpaFolder = {
    save: async (
      folder: string,
      name: string,
      stream: ReadableStream<Uint8Array>
    ) => {
      saved.push({ folder, name, bytes: await new Response(stream).bytes() })
      return `${folder}/${name}`
    }
  }
  const directCalls: {
    request: Parameters<DirectDownloads['download']>[0]
    options: Parameters<DirectDownloads['download']>[1]
  }[] = []
  const directDownloads: DirectDownloads = options.directDownloads ?? {
    download: async (request, downloadOptions) => {
      directCalls.push({ request, options: downloadOptions })
      const name =
        new URL(request.url).pathname.split('/').at(-1) ?? 'direct.ipa'

      return {
        file: ipaFile(name),
        sha256:
          'fcab7fcc2b4cffd9bb45003bfc2e468a04ef6f77ca8200a7341f027631584d25',
        cached: false
      }
    }
  }
  const engine = createEngine({
    devices: devices.manager,
    apple: apple.apple,
    catalog: catalog.catalog,
    secrets,
    scratch,
    installed,
    kept,
    signer: signer.signer,
    signedIpaFolder,
    directDownloads
  })

  return {
    engine,
    devices,
    apple,
    catalog,
    signer,
    secrets,
    scratch,
    installed,
    kept,
    saved,
    directCalls
  }
}

export type Answers = Readonly<
  Record<string, (request: PromptRequest) => unknown>
>

/** Answers each prompt by kind and records it; an unexpected prompt is declined. */
export const scripted = (
  answers: Answers = {}
): PromptHandler & { readonly asked: PromptRequest[] } => {
  const asked: PromptRequest[] = []
  const handler = async (request: PromptRequest) => {
    asked.push(request)
    const answer = answers[request.kind]
    if (!answer)
      throw new SignetError(ErrorCode.PromptCancelled, {
        message: `unexpected ${request.kind}`
      })
    return answer(request)
  }

  return Object.assign(handler, { asked })
}
