import { useCallback, useMemo, useState } from 'react'
import ToastContext from './toastContextValue'

let nextToastId = 1

function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([])

  const dismissToast = useCallback((id) => {
    setToasts((current) => current.filter((toast) => toast.id !== id))
  }, [])

  const showToast = useCallback((toast) => {
    const id = nextToastId
    nextToastId += 1
    setToasts((current) => [...current, { ...toast, id }])
    window.setTimeout(() => dismissToast(id), 6000)
    return id
  }, [dismissToast])

  const value = useMemo(
    () => ({ showToast, toasts, dismissToast }),
    [showToast, toasts, dismissToast],
  )

  return (
    <ToastContext.Provider value={value}>
      {children}
    </ToastContext.Provider>
  )
}

export { ToastProvider }
