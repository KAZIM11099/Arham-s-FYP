import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import Alert from '../../components/Alert'
import Button from '../../components/Button'
import Modal from '../../components/Modal'
import StatusBadge from '../../components/StatusBadge'
import TrustBadge from '../../components/TrustBadge'
import { useAuth } from '../../context/useAuth'
import { getUser, updateUserStatus } from '../../services/admin'
import { formatDate, formatMoney } from '../../utils/format'
import {
  AdminLoadState, AdminPageHeader, AdminPanel, AdminStatus, AdminTable,
} from './shared'

function AdminUserDetail() {
  const { id } = useParams()
  const { user: admin } = useAuth()
  const [detail, setDetail] = useState(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState(null)
  const [modalOpen, setModalOpen] = useState(false)
  const [reason, setReason] = useState('')

  async function load() {
    setLoading(true)
    setError('')
    try {
      setDetail(await getUser(id))
      setError('')
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    let active = true
    getUser(id)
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

  async function changeStatus(event) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      const status = detail.user.status === 'active' ? 'suspended' : 'active'
      await updateUserStatus(id, {
        status,
        ...(status === 'suspended' ? { reason: reason.trim() } : {}),
      })
      setNotice({ type: 'success', message: `User ${status === 'active' ? 'reactivated' : 'suspended'} successfully.` })
      setModalOpen(false)
      setReason('')
      setLoading(true)
      await load()
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setBusy(false)
    }
  }

  const profile = detail?.user

  return (
    <div className="admin-page">
      <AdminPageHeader eyebrow="Account details" title={profile?.name || 'User profile'} description={profile?.email}>
        {profile && <AdminStatus status={profile.status} />}
      </AdminPageHeader>
      {notice && <Alert type={notice.type}>{notice.message}</Alert>}
      <AdminLoadState loading={loading} error={error} empty={!detail} emptyTitle="User not found">
        {detail && (
          <>
          <div className="admin-detail-grid">
            <AdminPanel title="Profile" className="admin-detail-wide">
              <div className="admin-profile-summary">
                <TrustBadge score={profile.trustScore} level={profile.trustLevel} size="large" />
                <div><span>Wallet balance</span><strong>{formatMoney(profile.walletBalance)}</strong></div>
                <div><span>Role</span><strong>{profile.role}</strong></div>
                <div><span>Member since</span><strong>{formatDate(profile.createdAt)}</strong></div>
                {profile.suspendedReason && <div><span>Suspension reason</span><strong>{profile.suspendedReason}</strong></div>}
              </div>
              <div className="admin-count-grid">
                {Object.entries({
                  'Transactions sent': detail.counts.sent,
                  'Transactions received': detail.counts.received,
                  'Flagged Transactions': detail.counts.flaggedTransactions,
                  'Complaints against': detail.counts.complaintsAgainst,
                  'Reviews received': detail.counts.reviewsReceived,
                }).map(([label, count]) => (
                  <div className="admin-count-card" key={label}><strong>{count}</strong><span>{label}</span></div>
                ))}
              </div>
              {profile.role !== 'admin' && String(profile._id) !== String(admin?._id) && (
                <div className="form-actions">
                  <Button
                    variant={profile.status === 'active' ? 'danger' : 'primary'}
                    disabled={busy}
                    onClick={() => { setReason(''); setModalOpen(true) }}
                  >
                    {profile.status === 'active' ? 'Suspend user' : 'Reactivate user'}
                  </Button>
                </div>
              )}
            </AdminPanel>
            <AdminPanel title="Live Trust Score breakdown">
              <div className="admin-trust-factors">
                {detail.trust.factors.map((factor) => (
                  <article key={factor.key}>
                    <div><strong>{factor.label}</strong><span>{factor.points} pts</span></div>
                    <p>{factor.detail}</p>
                  </article>
                ))}
              </div>
            </AdminPanel>
            <AdminPanel title="Recent Transactions" className="admin-detail-wide">
              <AdminTable
                rows={detail.transactions}
                columns={[
                  { key: 'createdAt', label: 'Date', render: (row) => formatDate(row.createdAt) },
                  { key: 'sender', label: 'Sender', render: (row) => row.senderId?.name || 'Unknown' },
                  { key: 'receiver', label: 'Receiver', render: (row) => row.receiverId?.name || 'Unknown' },
                  { key: 'amount', label: 'Amount', render: (row) => formatMoney(row.amount) },
                  { key: 'status', label: 'Status', render: (row) => <StatusBadge status={row.status} /> },
                ]}
                emptyMessage="No Transaction activity yet."
              />
            </AdminPanel>
            <AdminPanel title="Recent login attempts" className="admin-detail-wide">
              <AdminTable
                rows={detail.loginAttempts}
                columns={[
                  { key: 'createdAt', label: 'Date', render: (row) => formatDate(row.createdAt) },
                  { key: 'success', label: 'Result', render: (row) => <span className={row.success ? '' : 'admin-failed-login'}>{row.success ? 'Successful' : 'Failed'}</span> },
                  { key: 'ip', label: 'IP', render: (row) => row.ip || '—' },
                  { key: 'deviceId', label: 'Device', render: (row) => row.deviceId },
                  { key: 'isNewDevice', label: 'New device', render: (row) => row.isNewDevice ? 'Yes' : 'No' },
                ]}
                emptyMessage="No login records found."
              />
            </AdminPanel>
          </div>
          <p className="admin-back-link"><Link to="/admin/users">← Back to users</Link></p>
          </>
        )}
      </AdminLoadState>
      <Modal
        isOpen={modalOpen}
        title={profile?.status === 'active' ? 'Suspend this user?' : 'Reactivate this user?'}
        onClose={() => { if (!busy) setModalOpen(false) }}
        footer={(
          <>
            <Button variant="secondary" disabled={busy} onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button variant={profile?.status === 'active' ? 'danger' : 'primary'} disabled={busy || (profile?.status === 'active' && reason.trim().length === 0)} onClick={changeStatus}>
              {busy ? 'Saving…' : profile?.status === 'active' ? 'Confirm suspension' : 'Reactivate'}
            </Button>
          </>
        )}
      >
        {profile?.status === 'active'
          ? (
            <form onSubmit={changeStatus}>
              <p>Suspended users cannot sign in until reactivated.</p>
              <label className="field">
                <span className="field-label">Reason (required, up to 200 characters)</span>
                <textarea className="textarea" maxLength={200} required value={reason} onChange={(event) => setReason(event.target.value)} />
              </label>
            </form>
          )
          : <p>This will restore access to the account.</p>}
      </Modal>
    </div>
  )
}

export default AdminUserDetail
