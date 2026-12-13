function Alert({ type = 'info', title, children, onDismiss, className = '' }) {
  return (
    <div className={`alert alert-${type} ${className}`.trim()} role={type === 'info' ? 'status' : 'alert'}>
      <div>
        {title && <strong className="alert-title">{title}</strong>}
        <div>{children}</div>
      </div>
      {onDismiss && (
        <button className="alert-dismiss" type="button" onClick={onDismiss} aria-label="Dismiss message">
          ×
        </button>
      )}
    </div>
  )
}

export default Alert
