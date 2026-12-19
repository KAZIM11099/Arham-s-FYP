import { useRef } from 'react'
import { createPortal } from 'react-dom'
import Button from './Button'
import Icon from './Icon'
import { useDialogFocus } from '../hooks/useDialogFocus'

function Modal({ isOpen, title, onClose, children, footer }) {
  const dialogRef = useRef(null)
  useDialogFocus(isOpen, dialogRef, onClose)

  if (!isOpen) return null

  return createPortal(
    <div
      className="modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <section
        className="modal-card"
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="modal-title"
        tabIndex={-1}
      >
        <header className="modal-header">
          <h2 id="modal-title">{title}</h2>
          <Button variant="icon" onClick={onClose} aria-label="Close dialog">
            <Icon name="close" size={20} />
          </Button>
        </header>
        <div className="modal-content">{children}</div>
        {footer && <footer className="modal-footer">{footer}</footer>}
      </section>
    </div>,
    document.body,
  )
}

export default Modal
