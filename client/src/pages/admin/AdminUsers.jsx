import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import Button from '../../components/Button'
import Pagination from '../../components/Pagination'
import { listUsers } from '../../services/admin'
import { formatDate, formatMoney } from '../../utils/format'
import {
  AdminLoadState, AdminPageHeader, AdminPanel, AdminStatus, AdminTable,
} from './shared'

function AdminUsers() {
  const [filters, setFilters] = useState({ q: '', status: '' })
  const [activeFilters, setActiveFilters] = useState({})
  const [page, setPage] = useState(1)
  const [result, setResult] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    listUsers({ ...activeFilters, page, limit: 10 })
      .then((response) => { if (active) setResult(response) })
      .catch((requestError) => { if (active) setError(requestError.message) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [activeFilters, page])

  function apply(event) {
    event.preventDefault()
    setError('')
    setLoading(true)
    setPage(1)
    setActiveFilters(Object.fromEntries(
      Object.entries(filters).filter(([, value]) => value),
    ))
  }

  return (
    <div className="admin-page">
      <AdminPageHeader eyebrow="Accounts" title="Users" description="Search profiles, account status, and trust levels." />
      <form className="admin-filter-form" onSubmit={apply}>
        <label className="filter-field admin-search-field">
          <span>Name or email</span>
          <input className="input" value={filters.q} onChange={(event) => setFilters({ ...filters, q: event.target.value })} placeholder="Search users" />
        </label>
        <label className="filter-field">
          <span>Status</span>
          <select className="select" value={filters.status} onChange={(event) => setFilters({ ...filters, status: event.target.value })}>
            <option value="">All statuses</option>
            <option value="active">Active</option>
            <option value="suspended">Suspended</option>
          </select>
        </label>
        <Button type="submit" disabled={loading}>Apply filters</Button>
      </form>
      <AdminPanel>
        <AdminLoadState loading={loading} error={error} empty={!result?.items.length} emptyTitle="No users found" emptyMessage="Try another search or status.">
          {result && (
            <>
            <AdminTable
              rows={result.items}
              columns={[
                { key: 'name', label: 'Name', render: (row) => <Link to={`/admin/users/${row._id}`}>{row.name}</Link> },
                { key: 'email', label: 'Email' },
                { key: 'role', label: 'Role', render: (row) => row.role === 'admin' ? 'Admin' : 'User' },
                { key: 'status', label: 'Status', render: (row) => <AdminStatus status={row.status} /> },
                { key: 'trustScore', label: 'Trust', render: (row) => `${row.trustScore} · ${row.trustLevel}` },
                { key: 'walletBalance', label: 'Wallet', render: (row) => formatMoney(row.walletBalance) },
                { key: 'createdAt', label: 'Joined', render: (row) => formatDate(row.createdAt) },
              ]}
            />
            <Pagination page={page} totalPages={result.pagination.totalPages} onPageChange={(next) => { setLoading(true); setPage(next) }} disabled={loading} />
            </>
          )}
        </AdminLoadState>
      </AdminPanel>
    </div>
  )
}

export default AdminUsers
