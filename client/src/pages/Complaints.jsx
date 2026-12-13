import { useEffect, useState } from 'react'
import Alert from '../components/Alert'
import ComplaintStatusBadge from '../components/ComplaintStatusBadge'
import EmptyState from '../components/EmptyState'
import Loader from '../components/Loader'
import Pagination from '../components/Pagination'
import { mine } from '../services/complaints'
import { formatDate } from '../utils/format'

const reasonLabels = {
  promise_not_kept: 'Promise not kept',
  fraud_scam: 'Fraud or scam',
  wrong_amount: 'Wrong amount',
  other: 'Other',
}

function Complaints() {
  const [page, setPage] = useState(1)
  const [request, setRequest] = useState({
    page: null,
    items: [],
    pagination: null,
    error: '',
  })

  useEffect(() => {
    let active = true
    mine({ page, limit: 10 })
      .then((result) => {
        if (active) setRequest({ page, ...result, error: '' })
      })
      .catch((error) => {
        if (active) setRequest({ page, items: [], pagination: null, error: error.message })
      })

    return () => {
      active = false
    }
  }, [page])

  const loading = request.page !== page

  return (
    <div className="page">
      <header className="page-header">
        <div>
          <p className="page-kicker">Your reports</p>
          <h1>My Complaints</h1>
          <p>Follow the status of problems you reported about a completed payment.</p>
        </div>
      </header>

      <section className="card complaint-list-card">
        {request.error && <Alert type="error">{request.error}</Alert>}
        {loading ? (
          <Loader label="Loading your Complaints…" />
        ) : request.error ? null : request.items.length === 0 ? (
          <EmptyState title="No Complaints yet">
            Reports you submit about completed payments will appear here.
          </EmptyState>
        ) : (
          <>
            <div className="complaint-list">
              {request.items.map((complaint) => (
                <article className="complaint-card" key={complaint._id}>
                  <div className="complaint-card-heading">
                    <div>
                      <span className="complaint-label">Reported person</span>
                      <strong>{complaint.againstUserName}</strong>
                    </div>
                    <ComplaintStatusBadge status={complaint.status} />
                  </div>
                  <dl className="complaint-details">
                    <div>
                      <dt>Reported</dt>
                      <dd>{formatDate(complaint.createdAt)}</dd>
                    </div>
                    <div>
                      <dt>Reason</dt>
                      <dd>{reasonLabels[complaint.reason] || complaint.reason}</dd>
                    </div>
                  </dl>
                  {complaint.adminNote && (
                    <p className="complaint-admin-note">
                      <strong>Admin note:</strong> {complaint.adminNote}
                    </p>
                  )}
                </article>
              ))}
            </div>
            <Pagination
              page={page}
              totalPages={request.pagination.totalPages}
              onPageChange={setPage}
              disabled={loading}
            />
          </>
        )}
      </section>
    </div>
  )
}

export default Complaints
