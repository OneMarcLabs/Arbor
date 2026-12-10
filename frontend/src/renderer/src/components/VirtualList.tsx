import { useEffect, useRef, useState, type HTMLAttributes, type ReactNode } from 'react'

const OVERSCAN_ROWS = 8

interface VirtualListProps<T> {
  items: T[]
  rowHeight: number
  className: string
  itemKey: (item: T) => string
  renderItem: (item: T, index: number) => ReactNode
  style?: React.CSSProperties
  /** Row kept in view whenever it changes, for keyboard navigation. */
  focusIndex?: number
  /** Extra attributes for the scrolling element, such as role, tabIndex and key handlers. */
  hostProps?: HTMLAttributes<HTMLDivElement>
}

/** Renders only the rows near the viewport, so very long lists stay responsive. */
export function VirtualList<T>({ items, rowHeight, className, itemKey, renderItem, style, focusIndex, hostProps }: VirtualListProps<T>) {
  const host = useRef<HTMLDivElement>(null)
  const [scrollTop, setScrollTop] = useState(0)
  const [height, setHeight] = useState(600)

  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setHeight(entry.contentRect.height))
    observer.observe(host.current!)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    const element = host.current
    if (!element || focusIndex === undefined || focusIndex < 0) return
    const top = focusIndex * rowHeight
    if (top < element.scrollTop) element.scrollTop = top
    else if (top + rowHeight > element.scrollTop + element.clientHeight) element.scrollTop = top + rowHeight - element.clientHeight
  }, [focusIndex, rowHeight])

  const first = Math.max(0, Math.floor(scrollTop / rowHeight) - OVERSCAN_ROWS)
  const visible = items.slice(first, first + Math.ceil(height / rowHeight) + OVERSCAN_ROWS * 2)

  return (
    <div {...hostProps} ref={host} className={className} style={style} onScroll={(event) => setScrollTop(event.currentTarget.scrollTop)}>
      <div style={{ height: items.length * rowHeight, position: 'relative' }}>
        {visible.map((item, offset) => (
          <div key={itemKey(item)} style={{ position: 'absolute', top: (first + offset) * rowHeight, left: 0, right: 0, height: rowHeight }}>
            {renderItem(item, first + offset)}
          </div>
        ))}
      </div>
    </div>
  )
}
