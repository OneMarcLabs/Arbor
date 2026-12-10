import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent } from 'react'
import { Icon } from './Icon'
import { useUi, type DialogRequest, type MenuItem } from '../stores/ui'

export function openMenu(event: MouseEvent, items: MenuItem[]): void {
  event.preventDefault()
  event.stopPropagation()
  useUi.getState().showMenu({ x: event.clientX, y: event.clientY, items })
}

export function DialogHost() {
  const dialog = useUi((s) => s.dialog)
  return dialog ? <DialogForm key={dialog.id} dialog={dialog} /> : null
}

// Keyed by request id: the initial values are set before the first paint,
// so nothing typed into a freshly opened dialog can be overwritten.
function DialogForm({ dialog }: { dialog: DialogRequest }) {
  const close = useUi((s) => s.closeDialog)
  const [values, setValues] = useState<Record<string, string>>(() => Object.fromEntries(dialog.fields.map((field) => [field.name, field.initial ?? ''])))

  return (
    <div className="overlay">
      <form
        className="dialog"
        onSubmit={(event) => {
          event.preventDefault()
          close(values)
        }}
      >
        <h2>{dialog.title}</h2>
        {dialog.message && <p>{dialog.message}</p>}
        {dialog.fields.map((field, index) => (
          <label key={field.name}>
            {field.label}
            <input autoFocus={index === 0} type={field.type ?? 'text'} autoComplete="off" value={values[field.name] ?? ''} onChange={(event) => {
              const value = event.target.value
              setValues((current) => ({ ...current, [field.name]: value }))
            }} />
            {field.hint && <small>{field.hint}</small>}
          </label>
        ))}
        <div className="actions">
          <button type="button" onClick={() => close(null)}>Cancel</button>
          <button type="submit" className={dialog.danger ? 'danger' : 'primary'}>{dialog.confirmLabel}</button>
        </div>
      </form>
    </div>
  )
}

export function MenuHost() {
  const menu = useUi((s) => s.menu)
  const showMenu = useUi((s) => s.showMenu)

  useEffect(() => {
    if (!menu) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.stopPropagation()
      showMenu(null)
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [menu, showMenu])

  if (!menu) return null
  const close = () => showMenu(null)

  return (
    <div
      className="overlay clear"
      onClick={close}
      onContextMenu={(event) => {
        event.preventDefault()
        close()
      }}
    >
      <MenuList items={menu.items} x={menu.x} y={menu.y} onDone={close} />
    </div>
  )
}

/** Submenus with more items than this get a filter box. */
const FILTER_THRESHOLD = 8

function MenuList({ items, x, y, onDone, filterable = false, alignRight }: { items: MenuItem[]; x: number; y: number; onDone: () => void; filterable?: boolean; alignRight?: number }) {
  const ref = useRef<HTMLUListElement>(null)
  const [position, setPosition] = useState({ left: x, top: y, visible: false })
  const [open, setOpen] = useState<{ index: number; rect: DOMRect } | null>(null)
  const [filter, setFilter] = useState('')
  const shown = filter ? items.filter((item) => item.label.toLowerCase().includes(filter.toLowerCase())) : items

  // Measured after the first paint: the menu flips to stay inside the window.
  useLayoutEffect(() => {
    const box = ref.current?.getBoundingClientRect()
    if (!box) return
    let left = x
    if (left + box.width > window.innerWidth - 4) left = alignRight !== undefined ? alignRight - box.width : window.innerWidth - box.width - 4
    const top = Math.max(4, Math.min(y, window.innerHeight - box.height - 4))
    setPosition({ left: Math.max(4, left), top, visible: true })
  }, [x, y, alignRight])

  const child = open ? shown[open.index]?.submenu : undefined

  return (
    <>
    <ul
      ref={ref}
      className={`menu ${filterable ? 'menu-scroll' : ''}`}
      role="menu"
      style={{ left: position.left, top: position.top, visibility: position.visible ? 'visible' : 'hidden' }}
      onClick={(event) => event.stopPropagation()}
    >
      {filterable && (
        <li className="menu-filter" role="none">
          <input autoFocus placeholder="Filter" aria-label="Filter" value={filter} onChange={(event) => setFilter(event.target.value)} onKeyDown={(event) => {
            if (event.key === 'Enter' && shown.length === 1 && !shown[0].disabled) {
              shown[0].run?.()
              onDone()
            }
          }} />
        </li>
      )}
      {shown.map((item, index) => (
        <li
          key={`${item.label}-${index}`}
          role="menuitem"
          aria-disabled={item.disabled || undefined}
          aria-haspopup={item.submenu ? 'menu' : undefined}
          className={[item.danger ? 'danger' : '', item.disabled ? 'disabled' : '', item.separated ? 'separated' : '', item.submenu ? 'has-submenu' : '', open?.index === index ? 'open' : ''].join(' ')}
          onMouseEnter={(event) => setOpen(item.submenu && !item.disabled ? { index, rect: event.currentTarget.getBoundingClientRect() } : null)}
          onClick={() => {
            if (item.disabled || item.submenu) return
            item.run?.()
            onDone()
          }}
        >
          <span className="menu-label">{item.label}</span>
          {item.submenu && <Icon name="chevron" size={12} />}
        </li>
      ))}
      {filterable && shown.length === 0 && <li className="menu-empty" role="none">No match</li>}
    </ul>
    {open && child && (
      <MenuList key={open.index} items={child} x={open.rect.right - 2} y={open.rect.top - 5} alignRight={open.rect.left + 2} filterable={child.length > FILTER_THRESHOLD} onDone={onDone} />
    )}
    </>
  )
}

export function ToastHost() {
  const toasts = useUi((s) => s.toasts)
  const dismiss = useUi((s) => s.dismissToast)

  return (
    <div className="toasts">
      {toasts.map((toast) => (
        <div key={toast.id} className={`toast ${toast.kind}`} role={toast.kind === 'error' ? 'alert' : 'status'}>
          <div className="toast-body">
            <pre>{toast.message}</pre>
            {toast.actions?.length ? (
              <div className="toast-actions">
                {toast.actions.map((action) => (
                  <button
                    key={action.label}
                    className={action.primary ? 'primary' : undefined}
                    onClick={() => {
                      dismiss(toast.id)
                      action.run()
                    }}
                  >
                    {action.label}
                  </button>
                ))}
              </div>
            ) : null}
          </div>
          <button className="toast-close" aria-label="Dismiss" onClick={() => dismiss(toast.id)}>
            <Icon name="close" size={12} />
          </button>
        </div>
      ))}
    </div>
  )
}
