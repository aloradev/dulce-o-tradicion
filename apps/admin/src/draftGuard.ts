import { createContext, useContext, useEffect, useState } from 'react'

export const DraftGuard = createContext<{ register: (warnOnUnload: boolean) => () => void; confirmDiscard: () => boolean } | null>(null)

export function useDraftGuard(hasChanges: boolean, warnOnUnload = true) {
  const register = useContext(DraftGuard)?.register

  useEffect(() => {
    if (hasChanges) return register?.(warnOnUnload)
  }, [hasChanges, register, warnOnUnload])
}

export function useConfirmDiscard() {
  return useContext(DraftGuard)?.confirmDiscard
}

export function useFormDraft() {
  const [changed, setChanged] = useState(false)
  useDraftGuard(changed)
  return { markChanged: () => setChanged(true), reset: () => setChanged(false) }
}
