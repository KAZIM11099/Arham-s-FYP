function Loader({ label = 'Loading…', page = false }) {
  return (
    <div className={`loader-wrap ${page ? 'loader-page' : ''}`} role="status" aria-live="polite">
      <span className="spinner" aria-hidden="true" />
      <span>{label}</span>
    </div>
  )
}

export default Loader
