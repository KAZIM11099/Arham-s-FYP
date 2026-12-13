function Input({ label, id, error, className = '', ...props }) {
  return (
    <div className={`field ${className}`.trim()}>
      {label && <label className="field-label" htmlFor={id}>{label}</label>}
      <input
        className={`input ${error ? 'input-error' : ''}`}
        id={id}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? `${id}-error` : undefined}
        {...props}
      />
      {error && <span className="field-error" id={`${id}-error`}>{error}</span>}
    </div>
  )
}

export default Input
