import { create } from 'zustand'

const INFO_TOAST_MS = 4000
// A toast that offers something to do stays long enough to be read and used.
const ACTION_TOAST_MS = 12000
const MAX_INFO_TOASTS = 3

export interface DialogField {
  name: string
  label: string
  initial?: string
  type?: 'text' | 'password'
  hint?: string
}

export interface DialogRequest {
  /** Unique per request, so every dialog starts from its own initial values. */
  id: number
  title: string
  message?: string
  fields: DialogField[]
  confirmLabel: string
  danger?: boolean
  resolve: (values: Record<string, string> | null) => void
}

export interface MenuItem {
  label: string
  danger?: boolean
  disabled?: boolean
  /** Draws a separator line above the item. */
  separated?: boolean
  run?: () => void
  /** Items shown in a submenu on hover; long lists scroll and can be filtered. */
  submenu?: MenuItem[]
}

export interface MenuRequest {
  x: number
  y: number
  items: MenuItem[]
}

export interface ToastAction {
  label: string
  run: () => void
  /** The step most people take next, drawn as the primary button. */
  primary?: boolean
}

export interface Toast {
  id: number
  kind: 'error' | 'info'
  message: string
  actions?: ToastAction[]
}

interface UiState {
  dialog: DialogRequest | null
  menu: MenuRequest | null
  toasts: Toast[]
  ask: (request: Omit<DialogRequest, 'id' | 'resolve'>) => Promise<Record<string, string> | null>
  confirm: (title: string, message: string, confirmLabel: string) => Promise<boolean>
  /** Shows an error until dismissed. Passing null clears the current errors. */
  showError: (error: string | null) => void
  /** Shows a message for a few seconds; actions become buttons that also dismiss it. */
  notify: (message: string, actions?: ToastAction[]) => void
  dismissToast: (id: number) => void
  showMenu: (menu: MenuRequest | null) => void
  closeDialog: (values: Record<string, string> | null) => void
}

let nextToastId = 1
let nextDialogId = 1

export const useUi = create<UiState>((set, get) => ({
  dialog: null,
  menu: null,
  toasts: [],
  ask: (request) => new Promise((resolve) => set({ dialog: { ...request, id: nextDialogId++, resolve } })),
  confirm: async (title, message, confirmLabel) => (await get().ask({ title, message, fields: [], confirmLabel, danger: true })) !== null,
  showError: (error) => {
    const others = get().toasts.filter((toast) => toast.kind !== 'error' || (error !== null && toast.message !== error))
    set({ toasts: error === null ? others : [...others, { id: nextToastId++, kind: 'error', message: error }] })
  },
  notify: (message, actions) => {
    const id = nextToastId++
    const toasts = get().toasts
    const olderInfo = toasts.filter((toast) => toast.kind === 'info').slice(0, -(MAX_INFO_TOASTS - 1))
    set({ toasts: [...toasts.filter((toast) => !olderInfo.includes(toast)), { id, kind: 'info', message, actions }] })
    setTimeout(() => get().dismissToast(id), actions?.length ? ACTION_TOAST_MS : INFO_TOAST_MS)
  },
  dismissToast: (id) => set({ toasts: get().toasts.filter((toast) => toast.id !== id) }),
  showMenu: (menu) => set({ menu }),
  closeDialog: (values) => {
    get().dialog?.resolve(values)
    set({ dialog: null })
  }
}))
