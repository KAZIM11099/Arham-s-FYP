import { Link } from 'react-router-dom'
import { useToast } from '../context/useToast'
import Icon from './Icon'

function ToastStack() {
  const { toasts, dismissToast } = useToast()
  return (
    <div className="toast-stack" role="region" aria-label="Notifications" aria-live="polite" aria-relevant="additions">
      {toasts.map((toast) => (
        <article className="toast-card" key={toast.id}>
          {toast.href ? (
            <Link className="toast-content" to={toast.href} onClick={() => dismissToast(toast.id)}>
              <strong>{toast.title}</strong>
              <span>{toast.message}</span>
            </Link>
          ) : (
            <div className="toast-content">
              <strong>{toast.title}</strong>
              <span>{toast.message}</span>
            </div>
          )}
          <button
            className="toast-close"
            type="button"
            aria-label={`Dismiss ${toast.title}`}
            onClick={() => dismissToast(toast.id)}
          >
            <Icon name="close" size={17} />
          </button>
        </article>
      ))}
    </div>
  )
}

export default ToastStack
