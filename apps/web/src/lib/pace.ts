import { useState } from 'react'

/**
 * Pace on Todo (src/pace/todo.ts): starting its conversation with what you
 * typed, for everything or one project, and going to its page. The desktop
 * app's alone: can is false elsewhere.
 */
export function usePaceStart() {
  const bridge = window.pacenoteDesktop?.sessions
  const [starting, setStarting] = useState(false)
  const [error, setError] = useState<string>()
  const start = async (said: string, area?: string) => {
    if (!bridge?.pace || !said.trim() || starting) return
    setStarting(true)
    setError(undefined)
    try {
      const result = await bridge.pace(said.trim(), area)
      if (result?.id)
        window.location.hash = `#/sessions/${encodeURIComponent(result.id)}`
      else setError(result?.error)
    } catch (thrown) {
      setError((thrown as Error).message)
    } finally {
      setStarting(false)
    }
  }
  return { can: Boolean(bridge?.pace), start, starting, error }
}
