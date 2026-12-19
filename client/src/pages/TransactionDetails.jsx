import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import Alert from '../components/Alert'
import Button from '../components/Button'
import ComplaintStatusBadge from '../components/ComplaintStatusBadge'
import EmptyState from '../components/EmptyState'
import Modal from '../components/Modal'
import OtpVerificationModal from '../components/OtpVerificationModal'
import { SkeletonCard } from '../components/Skeleton'
import StatusBadge from '../components/StatusBadge'
import TransactionStatusAnimation from '../components/TransactionStatusAnimation'
import TrustBadge from '../components/TrustBadge'
import { useAuth } from '../context/useAuth'
import { create as createReview } from '../services/reviews'
import { create as createComplaint } from '../services/complaints'
import { getById } from '../services/transactions'
import { formatDate, formatMoney } from '../utils/format'

function getInitials(name) {
  return (name || 'User')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join('')
}

function getTimelineStatus(status) {
  const statuses = {
    completed: ['Payment completed', 'The Transaction is complete.'],
    approved: ['Payment completed', 'The Transaction is complete.'],
    awaiting_verification: ['Awaiting verification', 'The Sender needs to verify this payment.'],
    on_hold: ['Under review', 'The payment is waiting for admin review.'],
    blocked: ['Blocked for safety', 'No money was moved.'],
    rejected: ['Not completed', 'No money was moved.'],
    pending: ['Pending', 'The Transaction is awaiting its next step.'],
  }
  return statuses[status] || ['Payment status', 'Review the latest Transaction status.']
}

function PartyCard({ label, person }) {
  const personId = person?._id || person?.id

  return (
    <article className="party-card">
      <div>
        <span className="party-label">{label}</span>
        <div className="party-card-identity">
          <span className="person-avatar person-avatar-small" aria-hidden="true">
            {getInitials(person?.name)}
          </span>
          <div>
            <strong>
              {personId
                ? <Link to={`/users/${personId}`}>{person?.name || 'Unknown user'}</Link>
                : person?.name || 'Unknown user'}
            </strong>
          </div>
        </div>
      </div>
      <TrustBadge score={person?.trustScore ?? 0} />
    </article>
  )
}

function TransactionDetails() {
  const { id } = useParams()
  const { user, refreshUser } = useAuth()
  const [request, setRequest] = useState({ id: null, transaction: null, error: '' })
  const [actionAlert, setActionAlert] = useState(null)
  const [reviewOpen, setReviewOpen] = useState(false)
  const [complaintOpen, setComplaintOpen] = useState(false)
  const [reviewRating, setReviewRating] = useState(0)
  const [reviewComment, setReviewComment] = useState('')
  const [reviewError, setReviewError] = useState('')
  const [reviewSubmitting, setReviewSubmitting] = useState(false)
  const [complaintReason, setComplaintReason] = useState('')
  const [complaintDescription, setComplaintDescription] = useState('')
  const [complaintErrors, setComplaintErrors] = useState({})
  const [complaintServerError, setComplaintServerError] = useState('')
  const [complaintSubmitting, setComplaintSubmitting] = useState(false)
  const [otpOpen, setOtpOpen] = useState(false)

  useEffect(() => {
    let active = true
    getById(id)
      .then((result) => {
        if (active) setRequest({ id, transaction: result, error: '' })
      })
      .catch((requestError) => {
        if (active) setRequest({ id, transaction: null, error: requestError.message })
      })

    return () => {
      active = false
    }
  }, [id])

  const loading = request.id !== id
  const transaction = loading ? null : request.transaction
  const error = loading ? '' : request.error

  function updateTransaction(fields) {
    setRequest((current) => ({
      ...current,
      transaction: { ...current.transaction, ...fields },
    }))
  }

  async function submitReview() {
    if (!reviewRating) {
      setReviewError('Choose a star rating before submitting.')
      return
    }

    setReviewSubmitting(true)
    setReviewError('')
    try {
      const review = await createReview({
        transactionId: transaction._id,
        rating: reviewRating,
        comment: reviewComment.trim() || undefined,
      })
      updateTransaction({ myReview: review })
      setReviewOpen(false)
      setReviewRating(0)
      setReviewComment('')
      setActionAlert({ type: 'success', message: 'Your review was saved.' })
    } catch (requestError) {
      setReviewError(requestError.message)
    } finally {
      setReviewSubmitting(false)
    }
  }

  async function submitComplaint() {
    const nextErrors = {}
    if (!complaintReason) nextErrors.reason = 'Choose a reason for the report.'
    if (complaintDescription.trim().length < 10 || complaintDescription.trim().length > 500) {
      nextErrors.description = 'Description must be 10 to 500 characters.'
    }
    setComplaintErrors(nextErrors)
    if (Object.keys(nextErrors).length > 0) return

    setComplaintSubmitting(true)
    setComplaintServerError('')
    try {
      const complaint = await createComplaint({
        transactionId: transaction._id,
        reason: complaintReason,
        description: complaintDescription.trim(),
      })
      updateTransaction({ myComplaint: complaint })
      setComplaintOpen(false)
      setComplaintReason('')
      setComplaintDescription('')
      setActionAlert({ type: 'success', message: 'Your report was submitted.' })
    } catch (requestError) {
      setComplaintServerError(requestError.message)
    } finally {
      setComplaintSubmitting(false)
    }
  }

  async function finishOtpVerification(response) {
    const updatedTransaction = response.transaction
    updateTransaction({
      ...updatedTransaction,
      senderId: transaction.senderId,
      receiverId: transaction.receiverId,
    })
    setOtpOpen(false)
    if (updatedTransaction.status === 'completed') {
      setActionAlert({ type: 'success', message: 'Payment verified and completed.' })
      try {
        await refreshUser()
      } catch (requestError) {
        setActionAlert({
          type: 'warning',
          message: `Payment completed, but your balance could not be refreshed: ${requestError.message}`,
        })
      }
    } else if (updatedTransaction.status === 'blocked') {
      setActionAlert({
        type: 'error',
        message: 'Payment blocked for your safety. No money has been moved.',
      })
      try {
        await refreshUser()
      } catch (requestError) {
        setActionAlert({
          type: 'warning',
          message: `Payment was blocked, but your updated trust score could not be loaded: ${requestError.message}`,
        })
      }
    } else if (updatedTransaction.status === 'rejected') {
      setActionAlert({
        type: 'error',
        message: updatedTransaction.reasons?.[0] || 'Payment could not be completed.',
      })
      try {
        await refreshUser()
      } catch (requestError) {
        setActionAlert({
          type: 'warning',
          message: `Payment was not completed, but your updated profile could not be loaded: ${requestError.message}`,
        })
      }
    }
  }

  async function finishOtpCancellation(response) {
    updateTransaction({
      ...response.transaction,
      senderId: transaction.senderId,
      receiverId: transaction.receiverId,
    })
    setOtpOpen(false)
    setActionAlert({ type: 'info', message: 'Payment cancelled. No money has been moved.' })
    try {
      await refreshUser()
    } catch (requestError) {
      setActionAlert({
        type: 'warning',
        message: `Payment was cancelled, but your updated profile could not be loaded: ${requestError.message}`,
      })
    }
  }

  return (
    <div className="page">
      <header className="page-header">
        <div>
          <p className="page-kicker">Transaction record</p>
          <h1>Transaction Details</h1>
          <p>Review the participants, status and risk information for this payment.</p>
        </div>
        <Link className="button button-secondary" to="/history">Back to history</Link>
      </header>

      {actionAlert && <Alert type={actionAlert.type}>{actionAlert.message}</Alert>}

      {loading ? (
        <div className="transaction-loading" role="status" aria-label="Loading Transaction details">
          <SkeletonCard rows={4} />
        </div>
      ) : error ? (
        <section className="card">
          <Alert type="error">{error}</Alert>
          <div className="form-actions"><Link className="button button-secondary" to="/history">Return to history</Link></div>
        </section>
      ) : !transaction ? (
        <section className="card">
          <EmptyState title="Transaction not found">This record may no longer be available.</EmptyState>
        </section>
      ) : (
        <div className="profile-stack">
          <section className="card">
            <div className="transaction-record-heading">
              <div className="card-heading">
                <div>
                  <p className="eyebrow">Transaction ID</p>
                  <h2 className="transaction-id">{transaction._id}</h2>
                </div>
              </div>
              <div className="transaction-status-header">
                <TransactionStatusAnimation
                  status={transaction.status}
                  amount={transaction.amount}
                  receiverName={transaction.receiverId?.name}
                  transactionId={transaction._id}
                  timestamp={formatDate(transaction.createdAt)}
                  compact
                />
                <StatusBadge status={transaction.status} />
              </div>
            </div>
            <div className="detail-grid">
              <div className="detail-item"><span>Amount</span><strong>{formatMoney(transaction.amount)}</strong></div>
              <div className="detail-item"><span>Description</span><strong>{transaction.description || '—'}</strong></div>
              <div className="detail-item"><span>Created</span><strong>{formatDate(transaction.createdAt)}</strong></div>
              <div className="detail-item"><span>Last updated</span><strong>{formatDate(transaction.updatedAt)}</strong></div>
            </div>
            <ol className="status-timeline" aria-label="Transaction timeline">
              <li className="status-timeline-item status-timeline-complete">
                <span className="status-timeline-mark" aria-hidden="true"><span /></span>
                <span className="status-timeline-copy">
                  <strong>Transaction created</strong>
                  <span>Payment details were recorded.</span>
                </span>
                <time dateTime={transaction.createdAt}>{formatDate(transaction.createdAt)}</time>
              </li>
              <li className="status-timeline-item status-timeline-complete">
                <span className="status-timeline-mark" aria-hidden="true"><span /></span>
                <span className="status-timeline-copy">
                  <strong>Automated safety check</strong>
                  <span>The Transaction was risk-checked.</span>
                </span>
              </li>
              <li className="status-timeline-item status-timeline-current">
                <span className="status-timeline-mark" aria-hidden="true"><span /></span>
                <span className="status-timeline-copy">
                  <strong>{getTimelineStatus(transaction.status)[0]}</strong>
                  <span>{getTimelineStatus(transaction.status)[1]}</span>
                </span>
                <time dateTime={transaction.updatedAt}>{formatDate(transaction.updatedAt)}</time>
              </li>
            </ol>
          </section>

          {(Number.isFinite(transaction.riskScore)
            || transaction.decision
            || transaction.reasons?.length > 0) && (
            <section className="card transaction-risk">
              <div className="card-heading">
                <div>
                  <h2>Risk check</h2>
                  <p>Automated safety checks for this payment.</p>
                </div>
                {transaction.status === 'awaiting_verification'
                  && String(transaction.senderId?._id || transaction.senderId) === String(user?._id || user?.id)
                  && (
                    <Button onClick={() => setOtpOpen(true)}>Verify now</Button>
                  )}
              </div>
              <div className="detail-grid">
                {Number.isFinite(transaction.riskScore) && (
                  <div className="risk-meter-wrap">
                    <div className="risk-meter-label">
                      <span>Risk score</span>
                      <strong>{Math.round(transaction.riskScore * 100)}%</strong>
                    </div>
                    <div
                      className={`risk-meter risk-meter-${transaction.riskScore >= 0.85
                        ? 'high'
                        : transaction.riskScore >= 0.6
                          ? 'elevated'
                          : transaction.riskScore >= 0.3
                            ? 'medium'
                            : 'low'}`}
                      role="meter"
                      aria-label="Transaction risk score"
                      aria-valuemin={0}
                      aria-valuemax={1}
                      aria-valuenow={transaction.riskScore}
                    >
                      <span style={{ width: `${Math.min(1, Math.max(0, transaction.riskScore)) * 100}%` }} />
                    </div>
                  </div>
                )}
                {transaction.decision && (
                  <div className="detail-item">
                    <span>Decision</span>
                    <strong>{({
                      approve: 'Approved',
                      otp: 'OTP verification',
                      hold: 'Admin review',
                      block: 'Blocked',
                    })[transaction.decision] || transaction.decision}</strong>
                  </div>
                )}
              </div>
              {transaction.reasons?.length > 0 && (
                <ul className="reason-list">
                  {transaction.reasons.map((reason, index) => <li key={`${reason}-${index}`}>{reason}</li>)}
                </ul>
              )}
            </section>
          )}

          <section className="card">
            <div className="card-heading">
              <div>
                <h2>Transaction participants</h2>
                <p>Trust scores are shown for both accounts.</p>
              </div>
            </div>
            <div className="two-column">
              <PartyCard label="Sender" person={transaction.senderId} />
              <PartyCard label="Receiver" person={transaction.receiverId} />
            </div>
          </section>

          {transaction.status === 'completed' && (
            <section className="card transaction-feedback">
              <div className="card-heading">
                <div>
                  <h2>Share your experience</h2>
                  <p>Your feedback is about the other person in this payment.</p>
                </div>
              </div>
              <div className="transaction-feedback-actions">
                {transaction.myReview ? (
                  <p className="feedback-existing">
                    Your review: <strong>{transaction.myReview.rating} stars</strong>
                  </p>
                ) : (
                  <Button onClick={() => {
                    setReviewError('')
                    setReviewOpen(true)
                  }}>
                    Leave a review
                  </Button>
                )}
                {transaction.myComplaint ? (
                  <div className="feedback-existing">
                    <span>Your report: </span>
                    <ComplaintStatusBadge status={transaction.myComplaint.status} />
                  </div>
                ) : (
                  <Button
                    variant="secondary"
                    onClick={() => {
                      setComplaintErrors({})
                      setComplaintServerError('')
                      setComplaintOpen(true)
                    }}
                  >
                    Report a problem
                  </Button>
                )}
              </div>
            </section>
          )}

          {transaction.features && Object.keys(transaction.features).length > 0 && (
            <section className="card">
              <div className="card-heading"><h2>Risk-check features</h2></div>
              <pre className="feature-json">{JSON.stringify(transaction.features, null, 2)}</pre>
            </section>
          )}

          <Modal
            isOpen={reviewOpen}
            title="Leave a review"
            onClose={() => {
              if (!reviewSubmitting) setReviewOpen(false)
            }}
            footer={(
              <>
                <Button
                  variant="secondary"
                  disabled={reviewSubmitting}
                  onClick={() => setReviewOpen(false)}
                >
                  Cancel
                </Button>
                <Button disabled={reviewSubmitting} onClick={submitReview}>
                  {reviewSubmitting ? 'Submitting…' : 'Submit review'}
                </Button>
              </>
            )}
          >
            <div className="feedback-form">
              <p className="muted">Rate your experience with this person.</p>
              <div className="star-selector" role="group" aria-label="Choose a star rating">
                {[1, 2, 3, 4, 5].map((stars) => (
                  <button
                    className={`star-choice ${reviewRating >= stars ? 'star-choice-active' : ''}`}
                    key={stars}
                    type="button"
                    aria-label={`${stars} ${stars === 1 ? 'star' : 'stars'}`}
                    aria-pressed={reviewRating === stars}
                    onClick={() => setReviewRating(stars)}
                  >
                    ★
                  </button>
                ))}
              </div>
              {reviewError && <Alert type="error">{reviewError}</Alert>}
              <label className="field">
                <span className="field-label">Comment (optional)</span>
                <textarea
                  className="textarea"
                  maxLength={300}
                  value={reviewComment}
                  onChange={(event) => setReviewComment(event.target.value)}
                  placeholder="Share a few details about your experience"
                />
                <span className="search-hint">{reviewComment.length}/300 characters</span>
              </label>
            </div>
          </Modal>

          <Modal
            isOpen={complaintOpen}
            title="Report a problem"
            onClose={() => {
              if (!complaintSubmitting) setComplaintOpen(false)
            }}
            footer={(
              <>
                <Button
                  variant="secondary"
                  disabled={complaintSubmitting}
                  onClick={() => setComplaintOpen(false)}
                >
                  Cancel
                </Button>
                <Button disabled={complaintSubmitting} onClick={submitComplaint}>
                  {complaintSubmitting ? 'Submitting…' : 'Submit report'}
                </Button>
              </>
            )}
          >
            <div className="feedback-form">
              <p className="muted">False reports can hurt another person's trust.</p>
              {complaintServerError && <Alert type="error">{complaintServerError}</Alert>}
              <label className="field" htmlFor="complaint-reason">
                <span className="field-label">Reason</span>
                <select
                  className={`select ${complaintErrors.reason ? 'input-error' : ''}`}
                  id="complaint-reason"
                  value={complaintReason}
                  onChange={(event) => {
                    setComplaintReason(event.target.value)
                    setComplaintErrors((current) => ({ ...current, reason: '' }))
                  }}
                >
                  <option value="">Choose a reason</option>
                  <option value="promise_not_kept">Promise not kept</option>
                  <option value="fraud_scam">Fraud or scam</option>
                  <option value="wrong_amount">Wrong amount</option>
                  <option value="other">Other</option>
                </select>
                {complaintErrors.reason && <span className="field-error">{complaintErrors.reason}</span>}
              </label>
              <label className="field">
                <span className="field-label">Description</span>
                <textarea
                  className={`textarea ${complaintErrors.description ? 'input-error' : ''}`}
                  maxLength={500}
                  value={complaintDescription}
                  onChange={(event) => {
                    setComplaintDescription(event.target.value)
                    setComplaintErrors((current) => ({ ...current, description: '' }))
                  }}
                  placeholder="Describe what happened"
                />
                {complaintErrors.description && (
                  <span className="field-error">{complaintErrors.description}</span>
                )}
                <span className="search-hint">{complaintDescription.length}/500 characters</span>
              </label>
            </div>
          </Modal>

          {otpOpen && (
            <OtpVerificationModal
              isOpen={otpOpen}
              transactionId={transaction._id}
              onClose={() => setOtpOpen(false)}
              onFinished={finishOtpVerification}
              onCancelled={finishOtpCancellation}
            />
          )}
        </div>
      )}
    </div>
  )
}

export default TransactionDetails
