import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import Alert from '../components/Alert'
import EmptyState from '../components/EmptyState'
import Loader from '../components/Loader'
import StatusBadge from '../components/StatusBadge'
import TrustBadge from '../components/TrustBadge'
import { useAuth } from '../context/useAuth'
import { list } from '../services/transactions'
import { formatDate, formatMoney, getTrustLevel } from '../utils/format'

function Dashboard() {
  const { user } = useAuth()
  const [transactions, setTransactions] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    list({ type: 'all', page: 1, limit: 5 })
      .then((result) => {
        if (active) setTransactions(result.items)
      })
      .catch((requestError) => {
        if (active) setError(requestError.message)
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
    }
  }, [])

  function getOtherPerson(transaction) {
    return transaction.direction === 'sent' ? transaction.receiverId : transaction.senderId
  }

  return (
    <div className="page">
      <header className="page-header">
        <div>
          <p className="page-kicker">Your overview</p>
          <h1>Good to see you, {user?.name?.split(' ')[0]}</h1>
          <p>Here’s what’s happening with your wallet today.</p>
        </div>
      </header>

      <section className="dashboard-grid" aria-label="Account overview">
        <article className="card balance-card">
          <p className="eyebrow">Available wallet balance</p>
          <h2>{formatMoney(user?.walletBalance)}</h2>
          <p className="balance-subtitle">Your simulated money, ready when you are.</p>
          <div className="balance-actions">
            <Link className="button button-secondary" to="/send">Send payment</Link>
            <Link className="button button-secondary" to="/wallet">Top up wallet</Link>
          </div>
        </article>
        <Link className="card trust-card trust-card-link" to="/trust">
          <div>
            <p className="eyebrow">Your trust profile</p>
            <h2>Trust score</h2>
            <p className="muted">A clear view of your account standing.</p>
          </div>
          <TrustBadge score={user?.trustScore ?? 0} size="large" />
          <p className="trust-card-level">
            {getTrustLevel(user?.trustScore ?? 0)} · View how it is calculated
          </p>
        </Link>
      </section>

      <section className="card dashboard-bottom">
        <div className="card-heading">
          <div>
            <h2>Recent Transactions</h2>
            <p>Your latest activity at a glance.</p>
          </div>
          <Link className="section-link" to="/history">View history</Link>
        </div>
        {error && <Alert type="error">{error}</Alert>}
        {loading ? (
          <Loader label="Loading recent Transactions…" />
        ) : error ? null : transactions.length === 0 ? (
          <EmptyState title="No Transactions yet">
            Your completed and pending activity will show here.
          </EmptyState>
        ) : (
          <div className="recent-list">
            {transactions.map((transaction) => {
              const otherPerson = getOtherPerson(transaction)
              const isSent = transaction.direction === 'sent'
              return (
                <Link
                  className="recent-row"
                  key={transaction._id}
                  to={`/transactions/${transaction._id}`}
                >
                  <div className="transaction-person">
                    <strong>{otherPerson?.name || 'Unknown user'}</strong>
                    <span>{formatDate(transaction.createdAt)}</span>
                  </div>
                  <TrustBadge score={otherPerson?.trustScore ?? 0} size="small" />
                  <StatusBadge status={transaction.status} />
                  <span className={`transaction-amount ${isSent ? 'amount-negative' : 'amount-positive'}`}>
                    <span className="amount-sign" aria-hidden="true">{isSent ? '−' : '+'}</span>
                    {formatMoney(transaction.amount)}
                  </span>
                </Link>
              )
            })}
          </div>
        )}
      </section>

      <section className="card dashboard-bottom">
        <div className="card-heading">
          <div>
            <h2>Quick actions</h2>
            <p>Move money or check your wallet.</p>
          </div>
        </div>
        <div className="quick-actions">
          <Link className="button button-primary" to="/send">Send Payment</Link>
          <Link className="button button-secondary" to="/wallet">Manage Wallet</Link>
          <Link className="button button-secondary" to="/profile">Edit Profile</Link>
        </div>
      </section>
    </div>
  )
}

export default Dashboard
