import { useEffect, useState } from 'react'
import Button from '../../components/Button'
import Pagination from '../../components/Pagination'
import { hideReview, listReviews } from '../../services/admin'
import { formatDate } from '../../utils/format'
import { AdminLoadState, AdminPageHeader, AdminPanel, AdminTable } from './shared'

function AdminReviews() {
  const [flagged, setFlagged] = useState(true)
  const [page, setPage] = useState(1)
  const [result, setResult] = useState(null)
  const [loading, setLoading] = useState(true)
  const [busyId, setBusyId] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    listReviews({ flagged: String(flagged), page, limit: 10 })
      .then((response) => { if (active) setResult(response) })
      .catch((requestError) => { if (active) setError(requestError.message) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [flagged, page])

  async function handleHide(id) {
    setBusyId(id)
    setError('')
    try {
      await hideReview(id)
      const updated = await listReviews({ flagged: String(flagged), page, limit: 10 })
      setResult(updated)
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setBusyId('')
    }
  }

  return (
    <div className="admin-page">
      <AdminPageHeader eyebrow="Content integrity" title="Reviews" description="Inspect review quality signals and hide reviews that should not affect Trust Scores." />
      <label className="admin-checkbox-filter">
        <input
          type="checkbox"
          checked={flagged}
          onChange={(event) => { setFlagged(event.target.checked); setPage(1); setLoading(true); setError('') }}
        />
        Flagged only
      </label>
      <AdminPanel>
        <AdminLoadState loading={loading} error={error} empty={!result?.items.length} emptyTitle="No reviews found">
          {result && (
            <>
            <AdminTable
              rows={result.items}
              columns={[
                { key: 'createdAt', label: 'Date', render: (row) => formatDate(row.createdAt) },
                { key: 'rating', label: 'Rating', render: (row) => `${row.rating} / 5` },
                { key: 'reviewer', label: 'Reviewer', render: (row) => row.reviewerId?.name || 'Unknown' },
                { key: 'reviewee', label: 'Reviewee', render: (row) => row.revieweeId?.name || 'Unknown' },
                { key: 'comment', label: 'Comment', render: (row) => <span className="admin-wrap-text">{row.comment || '—'}</span> },
                { key: 'weight', label: 'Weight', render: (row) => row.weight },
                { key: 'flagReasons', label: 'Flag reasons', render: (row) => row.flagReasons?.join('; ') || '—' },
                {
                  key: 'actions',
                  label: 'Actions',
                  render: (row) => row.weight === 0
                    ? 'Hidden'
                    : <Button variant="danger" disabled={Boolean(busyId)} onClick={() => handleHide(row._id)}>{busyId === row._id ? 'Hiding…' : 'Hide review'}</Button>,
                },
              ]}
            />
            <Pagination page={page} totalPages={result.pagination.totalPages} onPageChange={(next) => { setPage(next); setLoading(true) }} disabled={loading || Boolean(busyId)} />
            </>
          )}
        </AdminLoadState>
      </AdminPanel>
    </div>
  )
}

export default AdminReviews
