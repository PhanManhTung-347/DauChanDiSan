import { useEffect, useId, useRef, type ReactNode } from 'react'
import { X } from 'lucide-react'

type Props = {
  open: boolean
  title: string
  confirmLabel: string
  cancelLabel?: string
  danger?: boolean
  busy?: boolean
  onCancel: () => void
  onConfirm: () => void
  children: ReactNode
}

export function TripConfirmDialog({
  open,
  title,
  confirmLabel,
  cancelLabel = 'Quay lại',
  danger = false,
  busy = false,
  onCancel,
  onConfirm,
  children,
}: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const titleId = useId()

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (open) {
      if (!dialog.open) dialog.showModal()
    } else if (dialog.open) {
      dialog.close()
    }
  }, [open])

  if (!open) return null

  return (
    <dialog
      ref={dialogRef}
      className="tp-confirm-dialog"
      aria-labelledby={titleId}
      onCancel={event => {
        event.preventDefault()
        if (!busy) onCancel()
      }}
      onClick={event => {
        if (!busy && event.target === dialogRef.current) onCancel()
      }}
    >
      <div className="tp-confirm-head">
        <h2 id={titleId}>{title}</h2>
        <button
          type="button"
          className="tp-icon-btn"
          aria-label="Đóng hộp thoại"
          disabled={busy}
          onClick={onCancel}
        >
          <X size={17} />
        </button>
      </div>
      <div className="tp-confirm-body">{children}</div>
      <div className="tp-confirm-actions">
        <button type="button" className="tp-outline-btn" disabled={busy} onClick={onCancel}>
          {cancelLabel}
        </button>
        <button
          type="button"
          className={danger ? 'tp-primary-btn tp-danger-btn' : 'tp-primary-btn'}
          disabled={busy}
          onClick={onConfirm}
        >
          {busy ? 'Đang xử lý…' : confirmLabel}
        </button>
      </div>
    </dialog>
  )
}
