function Loader({ label = 'Loading…', page = false }) {
  return (
    <div className={`loader-wrap ${page ? 'loader-page' : ''}`} role="status" aria-live="polite">
      <span className="loader-spinner" aria-hidden="true" />
      <span className="loader-label">{label}</span>
    </div>
  )
}

export default Loader
