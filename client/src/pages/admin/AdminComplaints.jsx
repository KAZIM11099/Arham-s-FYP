import { useEffect, useState } from 'react'
import Button from '../../components/Button'
import Modal from '../../components/Modal'
import Pagination from '../../components/Pagination'
import { decideComplaint, listComplaints } from '../../services/admin'
import { formatDate } from '../../utils/format'
import {
  AdminLoadState, AdminPageHeader, AdminPanel, AdminStatus, AdminTable,
} from './shared'

const reasons = {
  promise_not_kept: 'Promise not kept',
  fraud_scam: 'Fraud or scam',
  wrong_amount: 'Wrong amount',
  other: 'Other',
}

function AdminComplaints() {
  const [status, setStatus] = useState('pending')
  const [page, setPage] = useState(1)
  const [result, setResult] = useState(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [selected, setSelected] = useState(null)
  const [decision, setDecision] = useState('')
  const [adminNote, setAdminNote] = useState('')

  useEffect(() => {
    let active = true
    listComplaints({ status: status || undefined, page, limit: 10 })
      .then((response) => { if (active) setResult(response) })
      .catch((requestError) => { if (active) setError(requestError.message) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [status, page])

  function chooseAction(complaint, action) {
    setSelected(complaint)
    setDecision(action === 'uphold' ? 'resolved' : 'rejected')
    setAdminNote('')
  }

  async function submitDecision(event) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      await decideComplaint(selected._id, {
        status: decision,
        ...(adminNote.trim() ? { adminNote: adminNote.trim() } : {}),
      })
      setSelected(null)
      setLoading(true)
      const updated = await listComplaints({ status: status || undefined, page, limit: 10 })
      setResult(updated)
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setBusy(false)
      setLoading(false)
    }
  }

  return (
    <div className="admin-page">
      <AdminPageHeader
        eyebrow="Case management"
        title="Complaints"
        description="Upholding a complaint confirms the report and lowers the reported user's trust score."
      />
      <div className="admin-filter-form admin-filter-inline">
        <label className="filter-field">
          <span>Status</span>
          <select className="select" value={status} onChange={(event) => { setStatus(event.target.value); setPage(1); setLoading(true); setError('') }}>
            <option value="pending">Pending</option>
            <option value="resolved">Upheld</option>
            <option value="rejected">Dismissed</option>
            <option value="">All statuses</option>
          </select>
        </label>
      </div>
      <AdminPanel>
        <AdminLoadState loading={loading} error={error} empty={!result?.items.length} emptyTitle="No complaints found">
          {result && (
            <>
            <AdminTable
              rows={result.items}
              columns={[
                { key: 'createdAt', label: 'Date', render: (row) => formatDate(row.createdAt) },
                { key: 'complainant', label: 'Complainant', render: (row) => row.complainantId?.name || 'Unknown' },
                { key: 'against', label: 'Against user', render: (row) => row.againstUserId?.name || 'Unknown' },
                { key: 'reason', label: 'Reason', render: (row) => reasons[row.reason] || row.reason },
                { key: 'description', label: 'Description', render: (row) => <span className="admin-wrap-text">{row.description}</span> },
                {
                  key: 'status',
                  label: 'Status',
                  render: (row) => row.status === 'resolved'
                    ? <span className="status-badge complaint-status-resolved">Upheld</span>
                    : row.status === 'rejected'
                      ? <span className="status-badge complaint-status-rejected">Dismissed</span>
                      : <AdminStatus status={row.status} />,
                },
                {
                  key: 'actions',
                  label: 'Actions',
                  render: (row) => row.status !== 'pending'
                    ? (row.status === 'resolved' ? 'Upheld' : 'Dismissed')
                    : (
                      <div className="admin-row-actions">
                        <Button disabled={busy} onClick={() => chooseAction(row, 'uphold')}>Uphold</Button>
                        <Button variant="secondary" disabled={busy} onClick={() => chooseAction(row, 'dismiss')}>Dismiss</Button>
                      </div>
                    ),
                },
              ]}
            />
            <Pagination page={page} totalPages={result.pagination.totalPages} onPageChange={(next) => { setPage(next); setLoading(true) }} disabled={loading || busy} />
            </>
          )}
        </AdminLoadState>
      </AdminPanel>
      <Modal
        isOpen={Boolean(selected)}
        title={decision === 'resolved' ? 'Uphold this complaint?' : 'Dismiss this complaint?'}
        onClose={() => { if (!busy) setSelected(null) }}
        footer={(
          <>
            <Button variant="secondary" disabled={busy} onClick={() => setSelected(null)}>Cancel</Button>
            <Button disabled={busy} onClick={submitDecision}>{busy ? 'Saving…' : decision === 'resolved' ? 'Confirm uphold' : 'Confirm dismissal'}</Button>
          </>
        )}
      >
        <form onSubmit={submitDecision}>
          <p>{decision === 'resolved'
            ? 'An upheld complaint affects the reported user’s live Trust Score.'
            : 'A dismissed complaint is removed from the reported user’s complaint penalty.'}</p>
          <label className="field">
            <span className="field-label">Admin note (optional)</span>
            <textarea className="textarea" maxLength={500} value={adminNote} onChange={(event) => setAdminNote(event.target.value)} />
          </label>
        </form>
      </Modal>
    </div>
  )
}

export default AdminComplaints
