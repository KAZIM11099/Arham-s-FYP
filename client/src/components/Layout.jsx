import { NavLink, Outlet, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/useAuth'
import { formatMoney } from '../utils/format'
import Button from './Button'
import NotificationBell from './NotificationBell'
import LiveIndicator from './LiveIndicator'

const navigation = [
  { to: '/dashboard', label: 'Dashboard', short: 'Home' },
  { to: '/send', label: 'Send Payment', short: 'Send' },
  { to: '/wallet', label: 'Wallet', short: 'Wallet' },
  { to: '/history', label: 'History', short: 'History' },
  { to: '/trust', label: 'Trust Score', short: 'Trust' },
  { to: '/complaints', label: 'Complaints', short: 'Complaints' },
  { to: '/profile', label: 'Profile', short: 'Profile' },
]

function Layout() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  function handleLogout() {
    logout()
    navigate('/login', { replace: true })
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <NavLink className="brand" to="/dashboard" aria-label="TrustPay dashboard">
          <span className="brand-mark">T</span>
          <span>TrustPay</span>
        </NavLink>
        <div className="topbar-account">
          <span className="balance-chip">{formatMoney(user?.walletBalance)}</span>
          <NotificationBell />
          <LiveIndicator />
          <span className="topbar-name">{user?.name}</span>
          <Button variant="secondary" className="logout-button" onClick={handleLogout}>Log out</Button>
        </div>
      </header>
      <div className="app-body">
        <aside className="side-nav" aria-label="Main navigation">
          <p className="nav-heading">MENU</p>
          {navigation.map((item) => (
            <NavLink
              key={item.to}
              className={({ isActive }) => `nav-link ${isActive ? 'nav-link-active' : ''}`}
              to={item.to}
            >
              <span className="nav-dot" aria-hidden="true" />
              {item.label}
            </NavLink>
          ))}
          <div className="nav-help">
            <span className="nav-help-mark" aria-hidden="true">✓</span>
            <p>Your trust matters.</p>
            <span>Every Transaction is protected.</span>
          </div>
        </aside>
        <main className="main-content">
          <Outlet />
        </main>
      </div>
      <nav className="mobile-nav" aria-label="Main navigation">
        {navigation.map((item) => (
          <NavLink
            key={item.to}
            className={({ isActive }) => `mobile-nav-link ${isActive ? 'mobile-nav-active' : ''}`}
            to={item.to}
          >
            <span className="mobile-nav-dot" aria-hidden="true" />
            {item.short}
          </NavLink>
        ))}
      </nav>
    </div>
  )
}

export default Layout
