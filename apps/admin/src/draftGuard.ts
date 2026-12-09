import { createContext, useContext, useEffect, useState } from 'react'

export const DraftGuard = createContext<{ register: () => () => void; confirmDiscard: () => boolean } | null>(null)

export function useDraftGuard(hasChanges: boolean) {
  const register = useContext(DraftGuard)?.register

  useEffect(() => {
    if (hasChanges) return register?.()
  }, [hasChanges, register])
}

export function useConfirmDiscard() {
  return useContext(DraftGuard)?.confirmDiscard
}

export function useFormDraft() {
  const [changed, setChanged] = useState(false)
  useDraftGuard(changed)
  return { markChanged: () => setChanged(true), reset: () => setChanged(false) }
}
