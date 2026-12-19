import { useState } from 'react'
import Alert from '../components/Alert'
import Button from '../components/Button'
import Input from '../components/Input'
import TrustBadge from '../components/TrustBadge'
import { useAuth } from '../context/useAuth'
import { changePassword, updateMe } from '../services/users'

function getInitials(name) {
  return (name || 'User')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join('')
}

function validPassword(password) {
  return password.length >= 8 && /[A-Za-z]/.test(password) && /\d/.test(password)
}

function Profile() {
  const { user, refreshUser } = useAuth()
  const [profile, setProfile] = useState({
    name: user?.name || '',
    phone: user?.phone || '',
  })
  const [profileAlert, setProfileAlert] = useState(null)
  const [profileError, setProfileError] = useState('')
  const [savingProfile, setSavingProfile] = useState(false)
  const [password, setPassword] = useState({
    currentPassword: '',
    newPassword: '',
    confirmPassword: '',
  })
  const [passwordErrors, setPasswordErrors] = useState({})
  const [passwordAlert, setPasswordAlert] = useState(null)
  const [savingPassword, setSavingPassword] = useState(false)

  function updateProfileField(event) {
    setProfile((current) => ({ ...current, [event.target.name]: event.target.value }))
    setProfileError('')
    setProfileAlert(null)
  }

  function updatePasswordField(event) {
    setPassword((current) => ({ ...current, [event.target.name]: event.target.value }))
    setPasswordErrors((current) => ({ ...current, [event.target.name]: '' }))
    setPasswordAlert(null)
  }

  async function saveProfile(event) {
    event.preventDefault()
    const name = profile.name.trim()
    if (name.length < 2 || name.length > 50) {
      setProfileError('Name must be 2 to 50 characters.')
      return
    }
    if (profile.phone.trim().length > 30) {
      setProfileError('Phone must be 30 characters or fewer.')
      return
    }

    setSavingProfile(true)
    setProfileError('')
    setProfileAlert(null)
    try {
      await updateMe({ name, phone: profile.phone.trim() })
      setProfileAlert({ type: 'success', message: 'Your profile was updated.' })
      try {
        await refreshUser()
      } catch (error) {
        setProfileAlert({
          type: 'warning',
          message: `Profile saved, but account details could not be refreshed: ${error.message}`,
        })
      }
    } catch (error) {
      setProfileError(error.message)
    } finally {
      setSavingProfile(false)
    }
  }

  async function savePassword(event) {
    event.preventDefault()
    const nextErrors = {}
    if (!password.currentPassword) nextErrors.currentPassword = 'Enter your current password.'
    if (!validPassword(password.newPassword)) {
      nextErrors.newPassword = 'Use at least 8 characters with a letter and a number.'
    }
    if (password.confirmPassword !== password.newPassword) {
      nextErrors.confirmPassword = 'Passwords do not match.'
    }
    setPasswordErrors(nextErrors)
    if (Object.keys(nextErrors).length > 0) return

    setSavingPassword(true)
    setPasswordAlert(null)
    try {
      await changePassword({
        currentPassword: password.currentPassword,
        newPassword: password.newPassword,
      })
      setPassword({ currentPassword: '', newPassword: '', confirmPassword: '' })
      setPasswordAlert({ type: 'success', message: 'Your password was changed.' })
    } catch (error) {
      setPasswordAlert({ type: 'error', message: error.message })
    } finally {
      setSavingPassword(false)
    }
  }

  return (
    <div className="page profile-page">
      <header className="page-header">
        <div>
          <p className="page-kicker">Account settings</p>
          <h1>Your Profile</h1>
          <p>Keep your account details up to date and secure.</p>
        </div>
      </header>

      <div className="profile-layout">
        <aside className="card profile-summary" aria-label="Sender profile overview">
          <div className="profile-summary-person">
            <span className="person-avatar person-avatar-large" aria-hidden="true">
              {getInitials(user?.name)}
            </span>
            <div className="profile-summary-identity">
              <span className="profile-summary-label">Sender account</span>
              <strong>{user?.name || 'Your profile'}</strong>
            </div>
          </div>
          <TrustBadge score={user?.trustScore ?? 0} size="large" />
          <dl className="profile-summary-details">
            <div>
              <dt>Email address</dt>
              <dd>{user?.email || '—'}</dd>
            </div>
            <div>
              <dt>Phone</dt>
              <dd>{user?.phone || 'Not added'}</dd>
            </div>
          </dl>
        </aside>

        <div className="profile-stack">
          <section className="card">
            <div className="card-heading">
              <div>
                <h2>Personal details</h2>
                <p>Update your name and contact number.</p>
              </div>
            </div>
            {profileError && <Alert type="error">{profileError}</Alert>}
            {profileAlert && <Alert type={profileAlert.type}>{profileAlert.message}</Alert>}
            <form className="form-grid profile-form" onSubmit={saveProfile} noValidate>
              <Input
                id="profile-name"
                name="name"
                label="Full name"
                autoComplete="name"
                maxLength={50}
                value={profile.name}
                onChange={updateProfileField}
                required
              />
              <Input
                id="profile-email"
                label="Email address"
                type="email"
                value={user?.email || ''}
                readOnly
              />
              <Input
                id="profile-phone"
                name="phone"
                label="Phone (optional)"
                type="tel"
                autoComplete="tel"
                maxLength={30}
                value={profile.phone}
                onChange={updateProfileField}
              />
              <div className="form-actions">
                <Button type="submit" disabled={savingProfile}>
                  {savingProfile ? 'Saving…' : 'Save changes'}
                </Button>
              </div>
            </form>
          </section>

          <section className="card">
            <div className="card-heading">
              <div>
                <h2>Change password</h2>
                <p>Use at least 8 characters with a letter and a number.</p>
              </div>
            </div>
            {passwordAlert && <Alert type={passwordAlert.type}>{passwordAlert.message}</Alert>}
            <form className="form-grid profile-form" onSubmit={savePassword} noValidate>
              <Input
                id="current-password"
                name="currentPassword"
                label="Current password"
                type="password"
                autoComplete="current-password"
                value={password.currentPassword}
                onChange={updatePasswordField}
                error={passwordErrors.currentPassword}
                required
              />
              <Input
                id="new-password"
                name="newPassword"
                label="New password"
                type="password"
                autoComplete="new-password"
                value={password.newPassword}
                onChange={updatePasswordField}
                error={passwordErrors.newPassword}
                required
              />
              <Input
                id="confirm-password"
                name="confirmPassword"
                label="Confirm new password"
                type="password"
                autoComplete="new-password"
                value={password.confirmPassword}
                onChange={updatePasswordField}
                error={passwordErrors.confirmPassword}
                required
              />
              <div className="form-actions">
                <Button type="submit" disabled={savingPassword}>
                  {savingPassword ? 'Updating…' : 'Update password'}
                </Button>
              </div>
            </form>
          </section>
        </div>
      </div>
    </div>
  )
}

export default Profile
