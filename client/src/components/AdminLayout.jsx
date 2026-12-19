import { useCallback, useEffect, useRef, useState } from 'react'
import { NavLink, Outlet, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/useAuth'
import { useDialogFocus } from '../hooks/useDialogFocus'
import { useSocket } from '../hooks/useSocket'
import { getAdminBadges } from '../services/admin'
import { useToast } from '../context/useToast'
import { formatMoney } from '../utils/format'
import Button from './Button'
import Icon from './Icon'
import LiveIndicator from './LiveIndicator'
import ThemeToggle from './ThemeToggle'
import { TrustPayLogo } from './TrustPayLogo'

const navigation = [
  { to: '/admin', label: 'Overview', icon: 'home', end: true },
  { to: '/admin/flagged', label: 'Flagged Transactions', icon: 'alert' },
  { to: '/admin/transactions', label: 'All Transactions', icon: 'receipt' },
  { to: '/admin/users', label: 'Users', icon: 'user' },
  { to: '/admin/complaints', label: 'Complaints', icon: 'alert' },
  { to: '/admin/reviews', label: 'Reviews', icon: 'check' },
  { to: '/admin/fraud', label: 'Fraud Engine', icon: 'chart' },
  { to: '/admin/model', label: 'AI Model', icon: 'shield' },
]

function getInitials(name) {
  return (name || 'Admin')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join('')
}

function AdminLayout() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const [badges, setBadges] = useState({ onHold: 0, pendingComplaints: 0 })
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [profileOpen, setProfileOpen] = useState(false)
  const { showToast } = useToast()
  const refreshTimer = useRef(null)
  const sidebarRef = useRef(null)
  const profileAreaRef = useRef(null)
  const profileTriggerRef = useRef(null)

  useDialogFocus(sidebarOpen, sidebarRef, () => setSidebarOpen(false))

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

  useEffect(() => {
    if (!profileOpen) return undefined

    function handlePointerDown(event) {
      if (!profileAreaRef.current?.contains(event.target)) setProfileOpen(false)
    }

    function handleKeyDown(event) {
      if (event.key === 'Escape') {
        setProfileOpen(false)
        profileTriggerRef.current?.focus()
      }
    }

    document.addEventListener('pointerdown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [profileOpen])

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

  function closeSidebar() {
    setSidebarOpen(false)
  }

  return (
    <div className="admin-shell">
      {sidebarOpen && (
        <button
          className="admin-drawer-backdrop"
          type="button"
          onClick={closeSidebar}
          aria-label="Close admin navigation"
        />
      )}
      <aside
        className={`admin-sidebar${sidebarOpen ? ' is-open' : ''}`}
        ref={sidebarRef}
        aria-label="Admin navigation"
        role={sidebarOpen ? 'dialog' : undefined}
        aria-modal={sidebarOpen ? 'true' : undefined}
        aria-labelledby={sidebarOpen ? 'admin-navigation-title' : undefined}
        tabIndex={sidebarOpen ? -1 : undefined}
      >
        <div className="admin-sidebar-heading">
          <NavLink className="admin-brand" to="/admin" onClick={closeSidebar}>
            <TrustPayLogo />
            <span className="admin-brand-meta"><small>CONTROL</small></span>
          </NavLink>
          <button
            className="admin-sidebar-close icon-button"
            type="button"
            onClick={closeSidebar}
            aria-label="Close navigation"
          >
            <Icon name="close" size={20} />
          </button>
        </div>
        <p className="admin-nav-heading" id="admin-navigation-title">ADMINISTRATION</p>
        <nav className="admin-nav" aria-label="Admin sections">
          {navigation.map((item) => (
            <NavLink
              key={item.to}
              end={item.end}
              className={({ isActive }) => `admin-nav-link ${isActive ? 'admin-nav-active' : ''}`}
              to={item.to}
              onClick={closeSidebar}
            >
              <Icon className="admin-nav-icon" name={item.icon} size={19} />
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
          <div className="admin-topbar-title">
            <button
              className="admin-menu-toggle icon-button"
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open admin navigation"
              aria-controls="admin-navigation-title"
              aria-expanded={sidebarOpen}
            >
              <Icon name="menu" size={21} />
            </button>
            <div>
              <span className="admin-top-kicker">TrustPay / Admin</span>
              <strong>Operations console</strong>
            </div>
          </div>
          <div className="admin-account">
            <LiveIndicator />
            <ThemeToggle />
            <div className="admin-profile" ref={profileAreaRef}>
              <button
                className="admin-avatar-trigger"
                type="button"
                ref={profileTriggerRef}
                onClick={() => setProfileOpen((current) => !current)}
                aria-haspopup="menu"
                aria-expanded={profileOpen}
                aria-label={`Admin menu for ${user?.name || 'Admin'}`}
              >
                <span className="admin-avatar" aria-hidden="true">{getInitials(user?.name)}</span>
                <span className="admin-account-name">{user?.name || 'Admin'}</span>
                <Icon name="chevron-down" size={16} />
              </button>
              {profileOpen && (
                <div className="admin-avatar-menu" role="menu" aria-label="Admin account">
                  <strong>{user?.name || 'Admin'}</strong>
                  <Button variant="ghost" onClick={handleLogout}>
                    <Icon name="logout" size={18} />
                    Log out
                  </Button>
                </div>
              )}
            </div>
          </div>
        </header>
        <main className="admin-content"><Outlet /></main>
      </div>
    </div>
  )
}

export default AdminLayout
