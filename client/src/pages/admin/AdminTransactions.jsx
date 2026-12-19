import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import Button from '../../components/Button'
import Pagination from '../../components/Pagination'
import { listTransactions } from '../../services/admin'
import { formatDate, formatMoney } from '../../utils/format'
import {
  AdminLoadState, AdminPageHeader, AdminPanel, AdminStatus, AdminTable,
  PersonName, RiskMeter,
} from './shared'
import { useSocket } from '../../hooks/useSocket'

const statusOptions = [
  ['pending', 'Pending'],
  ['awaiting_verification', 'Awaiting verification'],
  ['on_hold', 'On hold'],
  ['approved', 'Approved'],
  ['completed', 'Completed'],
  ['rejected', 'Rejected'],
  ['blocked', 'Blocked'],
]

const decisionOptions = [
  ['approve', 'Approve'],
  ['otp', 'OTP'],
  ['hold', 'Hold'],
  ['block', 'Block'],
]

function AdminTransactions({ flagged = false }) {
  const defaultFilters = {
    status: flagged ? 'on_hold' : '',
    decision: '',
    q: '',
  }
  const [filters, setFilters] = useState(defaultFilters)
  const [activeFilters, setActiveFilters] = useState(
    Object.fromEntries(Object.entries(defaultFilters).filter(([, value]) => value)),
  )
  const [page, setPage] = useState(1)
  const [result, setResult] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const refreshTimer = useRef(null)
  const highlightTimer = useRef(null)
  const [highlightQueue, setHighlightQueue] = useState(false)

  const refreshTransactions = useCallback(async () => {
    try {
      const response = await listTransactions({ ...activeFilters, page, limit: 10 })
      setResult(response)
      setError('')
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setLoading(false)
    }
  }, [activeFilters, page])

  const scheduleRefresh = useCallback(() => {
    window.clearTimeout(refreshTimer.current)
    refreshTimer.current = window.setTimeout(refreshTransactions, 1000)
  }, [refreshTransactions])

  const highlightNewFlag = useCallback(() => {
    setHighlightQueue(true)
    window.clearTimeout(highlightTimer.current)
    highlightTimer.current = window.setTimeout(() => setHighlightQueue(false), 1000)
    scheduleRefresh()
  }, [scheduleRefresh])

  useEffect(() => {
    const initialTimer = window.setTimeout(refreshTransactions, 0)
    const timer = flagged
      ? window.setInterval(refreshTransactions, 30000)
      : null
    return () => {
      window.clearTimeout(initialTimer)
      window.clearTimeout(refreshTimer.current)
      window.clearTimeout(highlightTimer.current)
      if (timer) window.clearInterval(timer)
    }
  }, [flagged, refreshTransactions])

  useSocket(flagged ? 'admin:flagged' : null, highlightNewFlag)
  useSocket(flagged ? 'admin:complaint' : null, scheduleRefresh)
  useSocket(flagged ? 'admin:transaction-updated' : null, scheduleRefresh)

  function applyFilters(event) {
    event.preventDefault()
    setError('')
    setLoading(true)
    setPage(1)
    setActiveFilters(Object.fromEntries(
      Object.entries(filters).filter(([, value]) => value),
    ))
  }

  function selectFlagTab(status) {
    setFilters((current) => ({ ...current, status }))
    setError('')
    setLoading(true)
    setPage(1)
    setActiveFilters((current) => ({ ...current, status }))
  }

  const columns = [
    { key: 'createdAt', label: 'Date', render: (row) => formatDate(row.createdAt) },
    { key: 'sender', label: 'Sender', render: (row) => <PersonName person={row.senderId} /> },
    { key: 'receiver', label: 'Receiver', render: (row) => <PersonName person={row.receiverId} /> },
    { key: 'amount', label: 'Amount', render: (row) => formatMoney(row.amount) },
    { key: 'status', label: 'Status', render: (row) => <AdminStatus status={row.status} /> },
    { key: 'decision', label: 'Decision', render: (row) => row.decision || '—' },
    { key: 'riskScore', label: 'Risk', render: (row) => <RiskMeter value={row.riskScore} /> },
    { key: 'reason', label: 'Top reason', render: (row) => row.reasons?.[0] || '—' },
    {
      key: 'details',
      label: 'Details',
      render: (row) => <Link className="details-link" to={`/admin/transactions/${row._id}`}>Review</Link>,
    },
  ]

  return (
    <div className="admin-page">
      <AdminPageHeader
        eyebrow={flagged ? 'Risk queue' : 'Payment activity'}
        title={flagged ? 'Flagged Transactions' : 'All Transactions'}
        description={flagged
          ? 'Review payments held or blocked by the fraud pipeline.'
          : 'Search and filter the full Transaction history.'}
      />
      {flagged && (
        <div className="admin-tabs" role="tablist" aria-label="Flagged Transaction status">
          {[
            ['on_hold', 'On hold'],
            ['blocked', 'Blocked'],
            ['awaiting_verification', 'Awaiting verification'],
          ].map(([status, label]) => (
            <button
              className={`admin-tab ${filters.status === status ? 'admin-tab-active' : ''}`}
              key={status}
              onClick={() => selectFlagTab(status)}
              role="tab"
              type="button"
              aria-selected={filters.status === status}
            >
              {label}
            </button>
          ))}
        </div>
      )}
      {!flagged && (
        <form className="admin-filter-form" onSubmit={applyFilters}>
          <label className="filter-field">
            <span>Status</span>
            <select className="select" value={filters.status} onChange={(event) => setFilters({ ...filters, status: event.target.value })}>
              <option value="">All statuses</option>
              {statusOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
          <label className="filter-field">
            <span>Decision</span>
            <select className="select" value={filters.decision} onChange={(event) => setFilters({ ...filters, decision: event.target.value })}>
              <option value="">All decisions</option>
              {decisionOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
          <label className="filter-field admin-search-field">
            <span>Search by name</span>
            <input className="input" value={filters.q} onChange={(event) => setFilters({ ...filters, q: event.target.value })} placeholder="Sender or Receiver" />
          </label>
          <Button type="submit" disabled={loading}>Apply filters</Button>
        </form>
      )}
      <AdminPanel className={flagged && highlightQueue ? 'admin-flagged-panel is-highlighted' : flagged ? 'admin-flagged-panel' : ''}>
        <AdminLoadState
          loading={loading}
          error={error}
          empty={!result?.items.length}
          emptyTitle="No Transactions found"
          emptyMessage="Try a different status, decision, or name."
        >
          {result && (
            <>
            <AdminTable columns={columns} rows={result.items} />
            <Pagination
              page={page}
              totalPages={result.pagination.totalPages}
              onPageChange={(nextPage) => { setLoading(true); setPage(nextPage) }}
              disabled={loading}
            />
            </>
          )}
        </AdminLoadState>
      </AdminPanel>
    </div>
  )
}

export default AdminTransactions
