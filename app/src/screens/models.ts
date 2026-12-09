import { useEffect, useState } from 'react'
import { useStore } from '../store/context'

/** One model the computer offers (`GET /models`). */
export interface ModelOption {
  id: string
  name: string
  provider: string
  local?: boolean
  endpoint?: string
  supportsTools?: boolean
  billing?: { label: string; detail: string; paid: boolean }
  unavailable?: string
}

// One fetch per session, shared by the composer's readout and the model sheet; a failure is tried again next time.
const lists = new Map<string, Promise<ModelOption[]>>()

/** The session's model list, or null until it arrives; `error` if it couldn't be read. */
export function useModels(sessionKey: string): { models: ModelOption[] | null; error: string | null } {
  const store = useStore()
  const [state, setState] = useState<{ key: string; models: ModelOption[] | null; error: string | null }>({ key: sessionKey, models: null, error: null })
  useEffect(() => {
    let live = true
    let list = lists.get(sessionKey)
    if (!list) {
      list = store.callIn<{ models: ModelOption[] }>(sessionKey, 'GET', '/models').then((r) => r.models)
      list.catch(() => lists.delete(sessionKey))
      lists.set(sessionKey, list)
    }
    list.then(
      (models) => live && setState({ key: sessionKey, models, error: null }),
      (err: unknown) => live && setState({ key: sessionKey, models: null, error: err instanceof Error ? err.message : String(err) }),
    )
    return () => {
      live = false
    }
  }, [store, sessionKey])
  return state.key === sessionKey ? { models: state.models, error: state.error } : { models: null, error: null }
}
