import { useEffect, useRef } from 'react'
import { translateAdminText } from '../lib/adminI18n'

export type AdminDialogVariant = 'success' | 'error' | 'confirm-delete'

export type AdminDialogContent = {
  variant: AdminDialogVariant
  title: string
  message: string
}

type AdminFeedbackLayerProps = {
  busy: boolean
  dialog: AdminDialogContent | null
  onConfirm: () => void
  onClose: () => void
}

export default function AdminFeedbackLayer({ busy, dialog, onConfirm, onClose }: AdminFeedbackLayerProps) {
  const primaryActionRef = useRef<HTMLButtonElement>(null)
  const visible = busy || Boolean(dialog)
  const isSaving = busy && !dialog
  const isDeleteConfirmation = dialog?.variant === 'confirm-delete'

  useEffect(() => {
    if (!visible) return
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = previousOverflow }
  }, [visible])

  useEffect(() => {
    if (!dialog) return

    const previousActiveElement = document.activeElement as HTMLElement | null
    const frame = window.requestAnimationFrame(() => primaryActionRef.current?.focus())
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        onClose()
      }
    }

    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('keydown', handleKeyDown)
      window.cancelAnimationFrame(frame)
      previousActiveElement?.focus()
    }
  }, [dialog, onClose])

  if (!visible) return null

  return (
    <div
      className="admin-feedback-backdrop"
      role={isSaving ? 'status' : undefined}
      aria-live={isSaving ? 'polite' : undefined}
      aria-label={isSaving ? 'Saving changes' : undefined}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && dialog && !isDeleteConfirmation) onClose()
      }}
    >
      {isSaving ? (
        <div key="saving" className="admin-saving-card">
          <span className="admin-saving-spinner" aria-hidden="true" />
          <p className="admin-saving-title">{translateAdminText("Saving changes")}</p>
          <p className="admin-saving-caption">{translateAdminText("Please wait")}</p>
        </div>
      ) : dialog ? (
        <section
          key={`dialog-${dialog.variant}-${dialog.title}`}
          role={isDeleteConfirmation ? 'alertdialog' : 'dialog'}
          aria-modal="true"
          aria-labelledby="admin-action-dialog-title"
          aria-describedby="admin-action-dialog-message"
          className="admin-dialog-card relative"
        >
          <button
            type="button"
            onClick={onClose}
            className="absolute right-4 top-4 inline-flex h-9 w-9 items-center justify-center rounded-full border border-[var(--line)] text-[var(--muted)] transition hover:border-[var(--accent)] hover:bg-[var(--accent)]/10 hover:text-[var(--text)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
            aria-label={translateAdminText("Close dialog")}
            title={translateAdminText("Close")}
          >
            <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="h-5 w-5">
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>
          <div className={`admin-dialog-icon admin-dialog-icon--${dialog.variant}`} aria-hidden="true">
            {dialog.variant === 'success' ? (
              <svg viewBox="0 0 64 64" fill="none">
                <circle cx="32" cy="32" r="25" />
                <path d="m19.5 32.5 8.2 8.2 17-18" />
              </svg>
            ) : dialog.variant === 'confirm-delete' ? (
              <svg viewBox="0 0 64 64" fill="none">
                <path d="M22 23h20l-1.8 25H23.8L22 23Z" />
                <path d="M19 19h26M27 19v-4h10v4M28 28v13M36 28v13" />
                <path d="M49 15.5a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0Z" />
              </svg>
            ) : (
              <svg viewBox="0 0 64 64" fill="none">
                <circle cx="32" cy="32" r="25" />
                <path d="M32 18v17M32 44h.02" />
              </svg>
            )}
          </div>
          <h2 id="admin-action-dialog-title" className="admin-dialog-title">{translateAdminText(dialog.title)}</h2>
          <p id="admin-action-dialog-message" className="admin-dialog-message">{translateAdminText(dialog.message)}</p>
          {isDeleteConfirmation ? (
            <div className="admin-dialog-actions">
              <button ref={primaryActionRef} type="button" className="admin-dialog-button admin-dialog-button--danger" onClick={onConfirm}>{translateAdminText("Yes")}</button>
              <button type="button" className="admin-dialog-button admin-dialog-button--secondary" onClick={onClose}>{translateAdminText("Cancel")}</button>
            </div>
          ) : (
            <div className="admin-dialog-actions admin-dialog-actions--single">
              <button ref={primaryActionRef} type="button" className="admin-dialog-button admin-dialog-button--primary" onClick={onClose}>{translateAdminText("OK")}</button>
            </div>
          )}
        </section>
      ) : null}
    </div>
  )
}
