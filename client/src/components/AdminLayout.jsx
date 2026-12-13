import { useCallback, useEffect, useRef, useState } from 'react'
import { NavLink, Outlet, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/useAuth'
import { useSocket } from '../hooks/useSocket'
import { getAdminBadges } from '../services/admin'
import { useToast } from '../context/useToast'
import { formatMoney } from '../utils/format'
import Button from './Button'
import LiveIndicator from './LiveIndicator'

const navigation = [
  { to: '/admin', label: 'Overview', end: true },
  { to: '/admin/flagged', label: 'Flagged Transactions' },
  { to: '/admin/transactions', label: 'All Transactions' },
  { to: '/admin/users', label: 'Users' },
  { to: '/admin/complaints', label: 'Complaints' },
  { to: '/admin/reviews', label: 'Reviews' },
  { to: '/admin/fraud', label: 'Fraud Engine' },
  { to: '/admin/model', label: 'AI Model' },
]

function AdminLayout() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const [badges, setBadges] = useState({ onHold: 0, pendingComplaints: 0 })
  const { showToast } = useToast()
  const refreshTimer = useRef(null)

  const refreshBadges = useCallback(async () => {
    try {
      setBadges(await getAdminBadges())
    } catch {
      // Badges are supplementary; polling and page data remain available.
    }
  }, [])

  const scheduleBadgeRefresh = useCallback(() => {
    window.clearTimeout(refreshTimer.current)
    refreshTimer.current = window.setTimeout(refreshBadges, 1000)
  }, [refreshBadges])

  useEffect(() => {
    const initialTimer = window.setTimeout(refreshBadges, 0)
    const timer = window.setInterval(refreshBadges, 30000)
    return () => {
      window.clearTimeout(initialTimer)
      window.clearTimeout(refreshTimer.current)
      window.clearInterval(timer)
    }
  }, [refreshBadges])

  useSocket('admin:flagged', (event) => {
    const statusText = event.status === 'blocked' ? 'Payment blocked' : 'Payment on hold'
    showToast({
      title: statusText,
      message: `${formatMoney(event.amount)} from ${event.senderName} to ${event.receiverName}`,
      href: `/admin/transactions/${event.transactionId}`,
    })
    scheduleBadgeRefresh()
  })
  useSocket('admin:complaint', (event) => {
    showToast({
      title: 'New complaint',
      message: `Complaint about ${event.againstName}: ${event.reason}`,
      href: '/admin/complaints',
    })
    scheduleBadgeRefresh()
  })
  useSocket('admin:transaction-updated', scheduleBadgeRefresh)

  function handleLogout() {
    logout()
    navigate('/login', { replace: true })
  }

  return (
    <div className="admin-shell">
      <aside className="admin-sidebar">
        <NavLink className="admin-brand" to="/admin">
          <span className="admin-brand-mark">T</span>
          <span>TrustPay <small>CONTROL</small></span>
        </NavLink>
        <p className="admin-nav-heading">ADMINISTRATION</p>
        <nav className="admin-nav" aria-label="Admin navigation">
          {navigation.map((item) => (
            <NavLink
              key={item.to}
              end={item.end}
              className={({ isActive }) => `admin-nav-link ${isActive ? 'admin-nav-active' : ''}`}
              to={item.to}
            >
              <span className="admin-nav-mark" aria-hidden="true" />
              <span>{item.label}</span>
              {item.to === '/admin/flagged' && badges.onHold > 0 && (
                <span className="admin-nav-badge">{badges.onHold}</span>
              )}
              {item.to === '/admin/complaints' && badges.pendingComplaints > 0 && (
                <span className="admin-nav-badge">{badges.pendingComplaints}</span>
              )}
            </NavLink>
          ))}
        </nav>
        <div className="admin-sidebar-foot">
          <span>Platform administration</span>
          <strong>Trust &amp; Safety</strong>
        </div>
      </aside>
      <div className="admin-main">
        <header className="admin-topbar">
          <div>
            <span className="admin-top-kicker">TrustPay / Admin</span>
            <strong>Operations console</strong>
          </div>
          <div className="admin-account">
            <LiveIndicator />
            <span className="admin-avatar">{user?.name?.slice(0, 1).toUpperCase() || 'A'}</span>
            <span className="admin-account-name">{user?.name}</span>
            <Button variant="secondary" onClick={handleLogout}>Log out</Button>
          </div>
        </header>
        <main className="admin-content"><Outlet /></main>
      </div>
    </div>
  )
}

export default AdminLayout
