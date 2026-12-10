import { useCallback, useRef, useState, type PointerEvent } from 'react'

function readStored(key: string): number | null {
  try {
    const value = Number(localStorage.getItem(key))
    return value > 0 ? value : null
  } catch {
    return null
  }
}

/** A size remembered between sessions and kept within limits. */
export function usePersistedSize(key: string, initial: number, min: number, max: number): [number, (update: (current: number) => number) => void] {
  const [size, setSize] = useState(() => Math.min(max, Math.max(min, readStored(key) ?? initial)))

  const update = useCallback(
    (change: (current: number) => number) => {
      setSize((current) => {
        const next = Math.min(max, Math.max(min, change(current)))
        try {
          localStorage.setItem(key, String(next))
        } catch {
          // The size simply will not persist.
        }
        return next
      })
    },
    [key, min, max]
  )

  return [size, update]
}

export function Splitter({ axis, onDelta }: { axis: 'x' | 'y'; onDelta: (delta: number) => void }) {
  const last = useRef<number | null>(null)
  const position = (event: PointerEvent) => (axis === 'x' ? event.clientX : event.clientY)

  return (
    <div
      className={`splitter splitter-${axis}`}
      role="separator"
      aria-orientation={axis === 'x' ? 'vertical' : 'horizontal'}
      onPointerDown={(event) => {
        event.currentTarget.setPointerCapture(event.pointerId)
        last.current = position(event)
      }}
      onPointerMove={(event) => {
        if (last.current === null) return
        onDelta(position(event) - last.current)
        last.current = position(event)
      }}
      onPointerUp={() => (last.current = null)}
    />
  )
}
