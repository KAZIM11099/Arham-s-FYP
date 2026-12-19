import Alert from '../../components/Alert'
import EmptyState from '../../components/EmptyState'
import Loader from '../../components/Loader'
import { SkeletonCard, SkeletonTable } from '../../components/Skeleton'
import StatusBadge from '../../components/StatusBadge'

export function AdminPageHeader({ eyebrow, title, description, children }) {
  return (
    <header className="admin-page-header">
      <div>
        <p className="page-kicker">{eyebrow || 'Platform operations'}</p>
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      {children && <div className="admin-page-actions">{children}</div>}
    </header>
  )
}

export function AdminPanel({ title, children, className = '' }) {
  return (
    <section className={`admin-panel ${className}`.trim()}>
      {title && <div className="admin-panel-heading"><h2>{title}</h2></div>}
      {children}
    </section>
  )
}

export function AdminLoadState({
  loading,
  error,
  empty,
  emptyTitle = 'Nothing to show',
  emptyMessage,
  children,
}) {
  if (loading) {
    return (
      <div className="admin-loading-state" role="status" aria-label="Loading admin data">
        <Loader label="Loading admin data…" />
        <SkeletonTable rows={4} columns={5} />
        <SkeletonCard rows={2} />
      </div>
    )
  }
  if (error) return <Alert type="error">{error}</Alert>
  if (empty) return <EmptyState title={emptyTitle}>{emptyMessage}</EmptyState>
  return children
}

export function RiskMeter({ value = 0 }) {
  const score = Math.max(0, Math.min(1, Number(value) || 0))
  const tone = score >= 0.6 ? 'danger' : score >= 0.3 ? 'warning' : 'safe'
  return (
    <span className="admin-risk">
      <span className="admin-risk-track"><span className={`admin-risk-fill risk-${tone}`} style={{ '--risk-progress': score }} /></span>
      <strong>{score.toFixed(3)}</strong>
    </span>
  )
}

export function AdminTable({ columns, rows, rowKey = '_id', emptyMessage = 'No matching records.' }) {
  if (!rows.length) return <EmptyState title="No records found">{emptyMessage}</EmptyState>
  return (
    <div className="admin-table-wrap">
      <table className="admin-table">
        <thead><tr>{columns.map((column) => <th key={column.key}>{column.label}</th>)}</tr></thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row[rowKey]}>
              {columns.map((column) => (
                <td key={column.key} data-label={column.label}>
                  {column.render ? column.render(row) : row[column.key] ?? '—'}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export function PersonName({ person }) {
  return person?.name || 'Unknown'
}

export function AdminStatus({ status }) {
  return <StatusBadge status={status} />
}

