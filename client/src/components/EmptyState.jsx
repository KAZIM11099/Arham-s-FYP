function EmptyState({ title, children, action }) {
  return (
    <div className="empty-state">
      <span className="empty-illustration" aria-hidden="true">
        <svg viewBox="0 0 96 76" fill="none">
          <path d="M20 19h37l15 15v31H20z" />
          <path d="M57 19v15h15M31 43h28M31 52h18" />
          <circle cx="69" cy="56" r="13" />
          <path d="m64 56 3.5 3.5L74 52" />
        </svg>
      </span>
      <h3>{title}</h3>
      {children && <p>{children}</p>}
      {action ? <div className="empty-state-action">{action}</div> : null}
    </div>
  )
}

export default EmptyState
