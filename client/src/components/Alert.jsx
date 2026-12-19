import Icon from './Icon'

function Alert({ type = 'info', title, children, onDismiss, className = '' }) {
  const iconName = {
    success: 'check',
    warning: 'alert',
    error: 'alert',
    info: 'shield',
  }[type] || 'shield'

  return (
    <div className={`alert alert-${type} ${className}`.trim()} role={type === 'info' ? 'status' : 'alert'}>
      <span className="alert-icon" aria-hidden="true">
        <Icon name={iconName} size={19} />
      </span>
      <div>
        {title && <strong className="alert-title">{title}</strong>}
        <div>{children}</div>
      </div>
      {onDismiss && (
        <button className="alert-dismiss" type="button" onClick={onDismiss} aria-label="Dismiss message">
          <Icon name="close" size={18} />
        </button>
      )}
    </div>
  )
}

export default Alert
