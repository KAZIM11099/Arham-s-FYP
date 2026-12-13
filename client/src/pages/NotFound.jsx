import { Link } from 'react-router-dom'

function NotFound() {
  return (
    <main className="not-found-shell">
      <section className="not-found-card">
        <p className="not-found-code">404 · PAGE NOT FOUND</p>
        <h1>We can’t find that page</h1>
        <p>The address may be out of date, or the page may have moved.</p>
        <Link className="button button-primary" to="/dashboard">Back to dashboard</Link>
      </section>
    </main>
  )
}

export default NotFound
