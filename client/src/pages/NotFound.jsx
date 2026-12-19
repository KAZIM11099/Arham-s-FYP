import { Link } from 'react-router-dom'
import Icon from '../components/Icon'

function NotFound() {
  return (
    <main className="not-found-shell">
      <section className="not-found-card">
        <div className="not-found-illustration" aria-hidden="true">
          <svg viewBox="0 0 160 120" fill="none">
            <path d="M37 24h60l25 25v47H37z" />
            <path d="M97 24v25h25M54 66h49M54 79h31" />
            <circle cx="115" cy="88" r="20" />
            <path d="m108 81 14 14m0-14-14 14" />
          </svg>
        </div>
        <p className="not-found-code">404 · PAGE NOT FOUND</p>
        <h1>We can’t find that page</h1>
        <p>The address may be out of date, or the page may have moved.</p>
        <Link className="button button-primary" to="/dashboard">
          <Icon name="arrow-left" size={18} />
          Back to dashboard
        </Link>
      </section>
    </main>
  )
}

export default NotFound
