import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import Alert from '../../components/Alert'
import Button from '../../components/Button'
import Modal from '../../components/Modal'
import StatusBadge from '../../components/StatusBadge'
import TrustBadge from '../../components/TrustBadge'
import { decideTransaction, getTransaction } from '../../services/admin'
import { formatDate, formatMoney } from '../../utils/format'
import {
  AdminLoadState, AdminPageHeader, AdminPanel, AdminTable, RiskMeter,
} from './shared'

const moduleLabels = {
  ato: 'Account Takeover (ATO)',
  scam_receiver: 'Scam Receiver',
  collusion: 'Collusion',
}

function sourceLabel(source) {
  if (source === 'rules+ai') return 'Rules + AI'
  if (source === 'rules (ai unavailable)') return 'AI unavailable'
  return 'Rules only'
}

function RiskBar({ label, value }) {
  const score = Math.max(0, Math.min(1, Number(value) || 0))
  return (
    <div className="admin-risk-compare-item">
      <span>{label}</span>
      <div className="admin-risk-track">
        <span className="admin-risk-fill risk-neutral" style={{ width: `${score * 100}%` }} />
      </div>
      <strong>{score.toFixed(3)}</strong>
    </div>
  )
}

function AdminTransactionDetail() {
  const { id } = useParams()
  const [detail, setDetail] = useState(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState(null)
  const [action, setAction] = useState('')
  const [note, setNote] = useState('')
  const [fraudType, setFraudType] = useState('')

  async function load() {
    setLoading(true)
    setError('')
    try {
      setDetail(await getTransaction(id))
      setError('')
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    let active = true
    getTransaction(id)
      .then((response) => {
        if (active) {
          setDetail(response)
          setError('')
        }
      })
      .catch((requestError) => {
        if (active) setError(requestError.message)
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [id])

  async function submitDecision(event) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      await decideTransaction(id, {
        action,
        ...(action === 'reject' && fraudType ? { fraudType } : {}),
        ...(note.trim() ? { note: note.trim() } : {}),
      })
      setNotice({
        type: 'success',
        message: `Transaction ${action === 'approve' ? 'approved' : 'rejected'} successfully.`,
      })
      setAction('')
      setNote('')
      setFraudType('')
      await load()
    } catch (requestError) {
      setNotice({ type: 'error', message: requestError.message })
      setAction('')
      setLoading(true)
      await load()
    } finally {
      setBusy(false)
    }
  }

  const transaction = detail?.transaction
  const moduleRisks = detail?.features?.moduleRisks || {}

  return (
    <div className="admin-page">
      <AdminPageHeader
        eyebrow="Transaction review"
        title="Transaction details"
        description={transaction ? `Reference ${transaction._id}` : 'Inspect risk context and payment history.'}
      >
        {transaction && <StatusBadge status={transaction.status} />}
      </AdminPageHeader>
      {notice && <Alert type={notice.type}>{notice.message}</Alert>}
      <AdminLoadState loading={loading} error={error} empty={!detail} emptyTitle="Transaction unavailable">
        {detail && (
          <div className="admin-detail-grid">
          <AdminPanel title="Payment summary" className="admin-detail-wide">
            <div className="admin-summary-grid">
              <div><span>Amount</span><strong>{formatMoney(transaction.amount)}</strong></div>
              <div><span>Created</span><strong>{formatDate(transaction.createdAt)}</strong></div>
              <div><span>Status</span><strong><StatusBadge status={transaction.status} /></strong></div>
              <div><span>Decision</span><strong>{transaction.decision || '—'}</strong></div>
              <div><span>Risk score</span><RiskMeter value={transaction.riskScore} /></div>
              <div>
                <span>Source</span>
                <strong><span className="admin-source-badge">{sourceLabel(detail.features?.source)}</span></strong>
              </div>
              {detail.features?.context && (
                <p className="admin-amount-context">
                  <strong>Amount context:</strong>{' '}
                  {Number.isFinite(detail.features.context.avgAmount)
                    ? `usual amount ${formatMoney(detail.features.context.avgAmount)}; `
                      + `payment is about ${Number(detail.features.context.amountRatio).toFixed(1)}x usual`
                    : 'limited completed payment history'}
                  {` (${detail.features.context.historyCount} completed sent Transactions)`}
                </p>
              )}
            </div>
            {!!detail.reasons?.length && (
              <div className="admin-reasons">
                <h3>Risk reasons</h3>
                <ul>
                  {detail.reasons.map((reason, index) => (
                    <li key={`${reason}-${index}`}>
                      {reason.startsWith('AI model (') && <span className="admin-ai-reason-tag">AI</span>}
                      {reason}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </AdminPanel>
          <AdminPanel title="Module risk breakdown">
            {detail.features?.aiRisks ? (
              <div className="admin-risk-comparison">
                {Object.entries(moduleLabels).map(([key, label]) => (
                  <section className="admin-risk-compare-module" key={key}>
                    <h3>{label}</h3>
                    {detail.features.aiCapped?.includes(key) && (
                      <span className="admin-ai-cap-badge">
                        AI strong, rules not confirmed: sent for review
                      </span>
                    )}
                    <RiskBar label="Rules risk" value={detail.features.ruleRisks?.[key]} />
                    <RiskBar label="AI risk" value={detail.features.aiRisks[key]} />
                    <RiskBar label="Final" value={moduleRisks[key]} />
                  </section>
                ))}
              </div>
            ) : (
              <div className="admin-module-risks">
                {Object.entries(moduleLabels).map(([key, label]) => {
                  const value = Number(moduleRisks[key]) || 0
                  return (
                    <div className="admin-module-risk" key={key}>
                      <div><span>{label}</span><strong>{value.toFixed(3)}</strong></div>
                      <div className="admin-risk-track"><span className="admin-risk-fill risk-neutral" style={{ width: `${Math.min(value, 1) * 100}%` }} /></div>
                    </div>
                  )
                })}
              </div>
            )}
          </AdminPanel>
          {[['Sender', detail.sender], ['Receiver', detail.receiver]].map(([label, person]) => (
            <AdminPanel key={label} title={label}>
              <div className="admin-person-card">
                <Link to={`/admin/users/${person._id}`}><strong>{person.name}</strong></Link>
                <TrustBadge score={person.trustScore} level={person.trustLevel} />
                <span>Member since {formatDate(person.createdAt)}</span>
                <StatusBadge status={person.status} />
              </div>
            </AdminPanel>
          ))}
          <AdminPanel title="Sender login activity" className="admin-detail-wide">
            <AdminTable
              rows={detail.loginAttempts}
              columns={[
                { key: 'createdAt', label: 'Date', render: (row) => formatDate(row.createdAt) },
                {
                  key: 'success',
                  label: 'Result',
                  render: (row) => <span className={row.success ? '' : 'admin-failed-login'}>{row.success ? 'Successful' : 'Failed'}</span>,
                },
                { key: 'ip', label: 'IP', render: (row) => row.ip || '—' },
                { key: 'deviceId', label: 'Device', render: (row) => <span className="admin-mono">{row.deviceId}</span> },
                { key: 'isNewDevice', label: 'Device status', render: (row) => row.isNewDevice ? <span className="admin-tag">New device</span> : 'Known' },
              ]}
              emptyMessage="No login records were found for the Sender."
            />
          </AdminPanel>
          <AdminPanel title="Recent payments between these accounts" className="admin-detail-wide">
            <AdminTable
              rows={detail.pairHistory}
              columns={[
                { key: 'createdAt', label: 'Date', render: (row) => formatDate(row.createdAt) },
                { key: 'sender', label: 'Sender', render: (row) => row.senderId?.name || 'Unknown' },
                { key: 'receiver', label: 'Receiver', render: (row) => row.receiverId?.name || 'Unknown' },
                { key: 'amount', label: 'Amount', render: (row) => formatMoney(row.amount) },
                { key: 'status', label: 'Status', render: (row) => <StatusBadge status={row.status} /> },
              ]}
              emptyMessage="No other Transactions exist between these accounts."
            />
          </AdminPanel>
          {detail.adminDecision && (
            <AdminPanel title="Admin decision" className="admin-detail-wide">
              <p>
                <strong>{detail.adminDecision.action}</strong>
                {detail.adminDecision.fraudType && ` · ${moduleLabels[detail.adminDecision.fraudType] || 'Not sure'}`}
                {' · '}{formatDate(detail.adminDecision.decidedAt)}
              </p>
              {detail.adminDecision.note && <p>{detail.adminDecision.note}</p>}
            </AdminPanel>
          )}
          {transaction.status === 'on_hold' && (
            <AdminPanel title="Review action" className="admin-detail-wide">
              <p>Approving completes the payment if the Sender still has sufficient balance. Rejecting does not move funds.</p>
              <div className="form-actions">
                <Button disabled={busy} onClick={() => { setAction('approve'); setNote(''); setFraudType('') }}>Approve</Button>
                <Button variant="danger" disabled={busy} onClick={() => { setAction('reject'); setNote(''); setFraudType('') }}>Reject</Button>
              </div>
            </AdminPanel>
          )}
          </div>
        )}
      </AdminLoadState>
      <Modal
        isOpen={Boolean(action)}
        title={`${action === 'approve' ? 'Approve' : 'Reject'} this Transaction?`}
        onClose={() => { if (!busy) setAction('') }}
        footer={(
          <>
            <Button variant="secondary" disabled={busy} onClick={() => setAction('')}>Cancel</Button>
            <Button variant={action === 'reject' ? 'danger' : 'primary'} disabled={busy} onClick={submitDecision}>
              {busy ? 'Saving…' : `Confirm ${action}`}
            </Button>
          </>
        )}
      >
        <form onSubmit={submitDecision}>
          <p>{action === 'approve'
            ? 'Approving marks this payment as genuine for future AI training. The transfer will be processed with an atomic balance check.'
            : 'This payment will be rejected and no money will move.'}</p>
          {action === 'reject' && (
            <label className="field">
              <span className="field-label">What kind of fraud was it? <span className="admin-model-required-mark" aria-hidden="true">*</span></span>
              <select className="select" value={fraudType} onChange={(event) => setFraudType(event.target.value)}>
                <option value="">Skip this question</option>
                <option value="ato">Account Takeover</option>
                <option value="scam_receiver">Scam Receiver</option>
                <option value="collusion">Collusion</option>
                <option value="unsure">Not sure</option>
              </select>
              <small className="admin-model-note">Your answer teaches the AI. Choose Not sure if you are unsure.</small>
            </label>
          )}
          <label className="field">
            <span className="field-label">Optional note (up to 300 characters)</span>
            <textarea className="textarea" maxLength={300} value={note} onChange={(event) => setNote(event.target.value)} />
          </label>
        </form>
      </Modal>
    </div>
  )
}

export default AdminTransactionDetail
