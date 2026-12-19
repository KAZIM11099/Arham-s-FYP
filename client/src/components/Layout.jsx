import { useEffect, useRef, useState } from 'react'
import { NavLink, Outlet, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/useAuth'
import { useDialogFocus } from '../hooks/useDialogFocus'
import { formatMoney } from '../utils/format'
import Button from './Button'
import Icon from './Icon'
import LiveIndicator from './LiveIndicator'
import NotificationBell from './NotificationBell'
import ThemeToggle from './ThemeToggle'
import { TrustPayLogo } from './TrustPayLogo'

const navigation = [
  { to: '/dashboard', label: 'Dashboard', short: 'Home', icon: 'home', mobile: true },
  { to: '/send', label: 'Send Payment', short: 'Send', icon: 'send' },
  { to: '/wallet', label: 'Wallet', short: 'Wallet', icon: 'wallet', mobile: true },
  { to: '/history', label: 'History', short: 'History', icon: 'clock', mobile: true },
  { to: '/trust', label: 'Trust Score', short: 'Trust', icon: 'shield', mobile: true },
  { to: '/complaints', label: 'Complaints', short: 'Complaints', icon: 'alert' },
  { to: '/profile', label: 'Profile', short: 'Profile', icon: 'user' },
]

function getInitials(name) {
  return (name || 'User')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join('')
}

function Layout() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const [profileOpen, setProfileOpen] = useState(false)
  const [moreOpen, setMoreOpen] = useState(false)
  const profileAreaRef = useRef(null)
  const profileMenuRef = useRef(null)
  const profileTriggerRef = useRef(null)
  const moreSheetRef = useRef(null)
  const moreTriggerRef = useRef(null)

  useDialogFocus(moreOpen, moreSheetRef, () => setMoreOpen(false))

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

  function handleLogout() {
    logout()
    navigate('/login', { replace: true })
  }

  function closeMore() {
    setMoreOpen(false)
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <NavLink className="brand" to="/dashboard" aria-label="TrustPay dashboard">
          <TrustPayLogo />
        </NavLink>
        <div className="topbar-account">
          <span className="balance-chip">
            <span className="balance-chip-label">Wallet</span>
            <strong>{formatMoney(user?.walletBalance)}</strong>
          </span>
          <NotificationBell />
          <LiveIndicator />
          <ThemeToggle />
          <div className="topbar-profile" ref={profileAreaRef}>
            <button
              className="avatar-trigger"
              type="button"
              ref={profileTriggerRef}
              onClick={() => setProfileOpen((current) => !current)}
              aria-haspopup="menu"
              aria-expanded={profileOpen}
              aria-label={`Account menu for ${user?.name || 'user'}`}
            >
              <span className="avatar-circle" aria-hidden="true">{getInitials(user?.name)}</span>
              <span className="topbar-name">{user?.name}</span>
              <Icon name="chevron-down" size={16} />
            </button>
            {profileOpen && (
              <div className="avatar-menu" ref={profileMenuRef} role="menu" aria-label="Account">
                <div className="avatar-menu-user">
                  <span className="avatar-circle" aria-hidden="true">{getInitials(user?.name)}</span>
                  <span>
                    <strong>{user?.name}</strong>
                    <small>Sender account</small>
                  </span>
                </div>
                <NavLink role="menuitem" to="/profile" onClick={() => setProfileOpen(false)}>
                  <Icon name="user" size={18} />
                  Profile
                </NavLink>
                <button role="menuitem" type="button" onClick={handleLogout}>
                  <Icon name="logout" size={18} />
                  Log out
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      <div className="app-body">
        <aside className="side-nav" aria-label="Main navigation">
          <p className="nav-heading">YOUR SPACE</p>
          {navigation.map((item) => (
            <NavLink
              key={item.to}
              className={({ isActive }) => `nav-link ${isActive ? 'nav-link-active' : ''}`}
              to={item.to}
            >
              <Icon className="nav-icon" name={item.icon} size={19} />
              <span>{item.label}</span>
              <span className="nav-active-indicator" aria-hidden="true" />
            </NavLink>
          ))}
          <div className="nav-help">
            <span className="nav-help-mark" aria-hidden="true">
              <Icon name="shield" size={18} />
            </span>
            <p>Your trust matters.</p>
            <span>Every Transaction is protected.</span>
          </div>
        </aside>

        <main className="main-content">
          <Outlet />
        </main>
      </div>

      <nav className="mobile-nav" aria-label="Main navigation">
        {navigation.filter((item) => item.mobile).map((item) => (
          <NavLink
            key={item.to}
            className={({ isActive }) => `mobile-nav-link ${isActive ? 'mobile-nav-active' : ''}`}
            to={item.to}
          >
            <Icon name={item.icon} size={19} />
            <span>{item.short}</span>
          </NavLink>
        ))}
        <NavLink
          className={({ isActive }) => `mobile-send-action ${isActive ? 'mobile-send-active' : ''}`}
          to="/send"
          aria-label="Send payment"
        >
          <Icon name="send" size={20} />
          <span>Send</span>
        </NavLink>
        <button
          className={`mobile-nav-link mobile-more-trigger${moreOpen ? ' mobile-nav-active' : ''}`}
          type="button"
          ref={moreTriggerRef}
          onClick={() => setMoreOpen(true)}
          aria-expanded={moreOpen}
          aria-haspopup="dialog"
        >
          <Icon name="more" size={19} />
          <span>More</span>
        </button>
      </nav>

      {moreOpen && (
        <div className="more-sheet-backdrop" onMouseDown={(event) => {
          if (event.target === event.currentTarget) closeMore()
        }}>
          <section
            className="more-sheet"
            ref={moreSheetRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="more-sheet-title"
            tabIndex={-1}
          >
            <div className="more-sheet-heading">
              <div>
                <p className="eyebrow">YOUR ACCOUNT</p>
                <h2 id="more-sheet-title">More</h2>
              </div>
              <button className="icon-button" type="button" onClick={closeMore} aria-label="Close menu">
                <Icon name="close" size={20} />
              </button>
            </div>
            <NavLink className="more-sheet-link" to="/complaints" onClick={closeMore}>
              <Icon name="alert" size={19} />
              Complaints
            </NavLink>
            <NavLink className="more-sheet-link" to="/profile" onClick={closeMore}>
              <Icon name="user" size={19} />
              Profile
            </NavLink>
            <div className="more-sheet-theme">
              <span>Display theme</span>
              <ThemeToggle />
            </div>
            <Button variant="secondary" className="more-sheet-logout" onClick={handleLogout}>
              <Icon name="logout" size={18} />
              Log out
            </Button>
          </section>
        </div>
      )}
    </div>
  )
}

export default Layout
