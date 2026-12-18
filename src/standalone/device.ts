// File picker and consent are restricted to the extension's own account tab.
// Chrome runtime messages are JSON. A one-use handle passes via structured
// clone instead. The tab never receives a token or handles encryption.
import { deletePreference, preference, setPreference } from './database.ts'

export type LocalFile = FileSystemFileHandle & {
  requestPermission(options: { mode: 'readwrite' }): Promise<PermissionState>
  queryPermission(options: { mode: 'readwrite' }): Promise<PermissionState>
}
type Picker = (options: {
  id: string
  suggestedName: string
  excludeAcceptAllOption: boolean
  types: { description: string; accept: Record<string, string[]> }[]
}) => Promise<LocalFile>
export const handleName = 'session-file'
export const pendingName = (id: string) => 'session-selection-' + id
export const fileAccess = { mode: 'readwrite' } as const

export async function chooseSessionFile(save: (selection: string) => Promise<unknown>) {
  const pick = (window as Window & { showSaveFilePicker?: Picker }).showSaveFilePicker
  if (!pick) throw Error('This browser can only keep you signed in until Chrome closes.')
  const selection = crypto.randomUUID()
  let file: LocalFile
  try {
    file = await pick.call(window, {
      id: 'interastra-session',
      suggestedName: 'Interastra-' + selection.slice(0, 8) + '.iasession',
      excludeAcceptAllOption: true,
      types: [
        {
          description: 'Encrypted Interastra session',
          accept: { 'application/octet-stream': ['.iasession'] },
        },
      ],
    })
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') return
    throw Error('Chrome could not create the file. Choose a private folder on this device.')
  }
  if (!file.name.endsWith('.iasession')) throw Error('Choose a new .iasession file.')
  const key = pendingName(selection)
  try {
    await setPreference(key, file)
    return await save(selection)
  } finally {
    await deletePreference(key).catch(() => {})
  }
}
export async function allowSessionFile(profile: string) {
  const saved = (await preference(handleName)) as { profile: string; file: LocalFile } | undefined
  if (!saved || saved.profile !== profile)
    throw Error('This session has changed. Refresh the account page.')
  let allowed = false
  try {
    allowed = (await saved.file.requestPermission(fileAccess)) === 'granted'
  } catch {
    // Keep system paths, file names and platform details out of error text.
  }
  if (!allowed) throw Error('Allow Chrome to open your session file, or sign in again.')
}
