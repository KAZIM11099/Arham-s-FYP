import { Fragment, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import Alert from '../components/Alert'
import Button from '../components/Button'
import EmptyState from '../components/EmptyState'
import Pagination from '../components/Pagination'
import { SkeletonTable } from '../components/Skeleton'
import StatusBadge from '../components/StatusBadge'
import TrustBadge from '../components/TrustBadge'
import { list } from '../services/transactions'
import { formatDate, formatMoney } from '../utils/format'

const statuses = [
  ['pending', 'Pending'],
  ['awaiting_verification', 'Awaiting verification'],
  ['on_hold', 'On hold'],
  ['approved', 'Approved'],
  ['completed', 'Completed'],
  ['rejected', 'Rejected'],
  ['blocked', 'Blocked'],
]

function groupByDate(transactions) {
  const groups = new Map()

  transactions.forEach((transaction) => {
    const date = new Date(transaction.createdAt)
    const label = Number.isNaN(date.getTime())
      ? 'Date unavailable'
      : new Intl.DateTimeFormat(undefined, { dateStyle: 'long' }).format(date)
    if (!groups.has(label)) groups.set(label, [])
    groups.get(label).push(transaction)
  })

  return Array.from(groups, ([label, items]) => ({ label, items }))
}

function getInitials(name) {
  return (name || 'User')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join('')
}

function History() {
  const [filters, setFilters] = useState({ type: 'all', status: '', from: '', to: '' })
  const [activeFilters, setActiveFilters] = useState({ type: 'all' })
  const [page, setPage] = useState(1)
  const [transactions, setTransactions] = useState([])
  const [totalPages, setTotalPages] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    list({ ...activeFilters, page, limit: 10 })
      .then((result) => {
        if (!active) return
        setTransactions(result.items)
        setTotalPages(result.pagination.totalPages)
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
  }, [activeFilters, page])

  function updateFilter(event) {
    setFilters((current) => ({ ...current, [event.target.name]: event.target.value }))
  }

  function applyFilters(event) {
    event.preventDefault()
    const nextFilters = { type: filters.type }
    if (filters.status) nextFilters.status = filters.status
    if (filters.from) nextFilters.from = new Date(`${filters.from}T00:00:00`).toISOString()
    if (filters.to) nextFilters.to = new Date(`${filters.to}T23:59:59.999`).toISOString()
    setLoading(true)
    setError('')
    setPage(1)
    setActiveFilters(nextFilters)
  }

  function resetFilters() {
    const reset = { type: 'all', status: '', from: '', to: '' }
    setFilters(reset)
    setLoading(true)
    setError('')
    setActiveFilters({ type: 'all' })
    setPage(1)
  }

  function changePage(nextPage) {
    setLoading(true)
    setError('')
    setPage(nextPage)
  }

  function getOtherPerson(transaction) {
    return transaction.direction === 'sent' ? transaction.receiverId : transaction.senderId
  }

  const dateGroups = groupByDate(transactions)

  return (
    <div className="page">
      <header className="page-header">
        <div>
          <p className="page-kicker">Your activity</p>
          <h1>Transaction History</h1>
          <p>Filter and review the Transfers you’ve sent and received.</p>
        </div>
      </header>

      <form className="card filter-bar" onSubmit={applyFilters}>
        <div className="filter-field">
          <span className="filter-label">Direction</span>
          <div className="history-type-filters" role="group" aria-label="Transaction direction">
            {[['all', 'All activity'], ['sent', 'Sent'], ['received', 'Received']].map(([value, label]) => (
              <button
                className="history-type-filter"
                key={value}
                type="button"
                aria-pressed={filters.type === value}
                onClick={() => setFilters((current) => ({ ...current, type: value }))}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <div className="filter-field">
          <label htmlFor="status">Status</label>
          <select className="select" id="status" name="status" value={filters.status} onChange={updateFilter}>
            <option value="">All statuses</option>
            {statuses.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </div>
        <div className="filter-field">
          <label htmlFor="from">From</label>
          <input className="input" type="date" id="from" name="from" value={filters.from} onChange={updateFilter} />
        </div>
        <div className="filter-field">
          <label htmlFor="to">To</label>
          <input className="input" type="date" id="to" name="to" value={filters.to} onChange={updateFilter} />
        </div>
        <div className="form-actions filter-actions">
          <Button type="submit" disabled={loading}>Apply filters</Button>
          <Button variant="secondary" disabled={loading} onClick={resetFilters}>Reset</Button>
        </div>
      </form>

      <section className="card">
        {error && <Alert type="error">{error}</Alert>}
        {loading ? (
          <div role="status" aria-label="Loading Transaction history">
            <SkeletonTable rows={5} columns={6} />
          </div>
        ) : error ? null : transactions.length === 0 ? (
          <EmptyState title="No Transactions found">
            Try changing the filters or make your first payment.
          </EmptyState>
        ) : (
          <>
            <div className="table-wrap">
              <table className="transaction-table">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Direction</th>
                    <th>Other person</th>
                    <th>Amount</th>
                    <th>Status</th>
                    <th>Details</th>
                  </tr>
                </thead>
                <tbody>
                  {dateGroups.map((group) => (
                    <Fragment key={group.label}>
                      <tr className="history-date-heading">
                        <th colSpan="6" scope="rowgroup">{group.label}</th>
                      </tr>
                      {group.items.map((transaction) => {
                        const otherPerson = getOtherPerson(transaction)
                        const otherPersonId = otherPerson?._id || otherPerson?.id
                        const isSent = transaction.direction === 'sent'
                        return (
                          <tr key={transaction._id}>
                            <td data-label="Date">{formatDate(transaction.createdAt)}</td>
                            <td data-label="Direction">{isSent ? 'Sent' : 'Received'}</td>
                            <td data-label="Other person">
                              <div className="transaction-person">
                                <span className="person-avatar person-avatar-small" aria-hidden="true">
                                  {getInitials(otherPerson?.name)}
                                </span>
                                <div className="transaction-person-copy">
                                  <strong>
                                    {otherPersonId
                                      ? <Link to={`/users/${otherPersonId}`}>{otherPerson?.name || 'Unknown user'}</Link>
                                      : otherPerson?.name || 'Unknown user'}
                                  </strong>
                                  <TrustBadge score={otherPerson?.trustScore ?? 0} />
                                </div>
                              </div>
                            </td>
                            <td data-label="Amount">
                              <span className={`transaction-amount ${isSent ? 'amount-negative' : 'amount-positive'}`}>
                                <span className="amount-sign" aria-hidden="true">{isSent ? '−' : '+'}</span>
                                {formatMoney(transaction.amount)}
                              </span>
                            </td>
                            <td data-label="Status"><StatusBadge status={transaction.status} /></td>
                            <td data-label="Details">
                              <Link className="details-link" to={`/transactions/${transaction._id}`}>View details</Link>
                            </td>
                          </tr>
                        )
                      })}
                    </Fragment>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination page={page} totalPages={totalPages} onPageChange={changePage} disabled={loading} />
          </>
        )}
      </section>
    </div>
  )
}

export default History
