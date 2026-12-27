import { useEffect, useRef } from 'react'
import { Cube3D } from '../view/Cube3D.ts'

/** Mounts the 3D cube and hands it over once it's ready. */
export function CubeView({ onReady, label }: { onReady: (cube: Cube3D | null) => void; label: string }) {
  const host = useRef<HTMLDivElement>(null)
  const ready = useRef(onReady)
  ready.current = onReady
  useEffect(() => {
    const cube = new Cube3D(host.current!)
    if (import.meta.env.DEV) Object.assign(window, { cube })
    ready.current(cube)
    return () => { ready.current(null); cube.dispose() }
  }, [])
  return <div className="cube" ref={host} role="img" aria-label={label} />
}
