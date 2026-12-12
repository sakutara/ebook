import { useEffect, useState } from 'preact/hooks'
import type { HqController, HqSnapshot } from '../../tts/hq-controller'

/** Subscribes a component to the high-quality voice controller; runs `init` once. */
export function useHqVoice(c: HqController): HqSnapshot {
  const [snap, setSnap] = useState(c.getSnapshot())
  useEffect(() => {
    const off = c.subscribe(() => setSnap(c.getSnapshot()))
    setSnap(c.getSnapshot())
    void c.init()
    return off
  }, [c])
  return snap
}
