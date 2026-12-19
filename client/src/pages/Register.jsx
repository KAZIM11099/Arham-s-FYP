import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import Alert from '../components/Alert'
import Button from '../components/Button'
import Icon from '../components/Icon'
import Input from '../components/Input'
import ThemeToggle from '../components/ThemeToggle'
import { TrustPayLogo } from '../components/TrustPayLogo'
import { useAuth } from '../context/useAuth'

function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
}

function isValidPassword(password) {
  return password.length >= 8 && /[A-Za-z]/.test(password) && /\d/.test(password)
}

function Register() {
  const { register } = useAuth()
  const navigate = useNavigate()
  const [values, setValues] = useState({ name: '', email: '', password: '' })
  const [errors, setErrors] = useState({})
  const [serverError, setServerError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  function updateField(event) {
    setValues((current) => ({ ...current, [event.target.name]: event.target.value }))
    setErrors((current) => ({ ...current, [event.target.name]: '' }))
    setServerError('')
  }

  async function handleSubmit(event) {
    event.preventDefault()
    const name = values.name.trim()
    const nextErrors = {}
    if (name.length < 2 || name.length > 50) nextErrors.name = 'Name must be 2 to 50 characters.'
    if (!isValidEmail(values.email.trim())) nextErrors.email = 'Enter a valid email address.'
    if (!isValidPassword(values.password)) {
      nextErrors.password = 'Use at least 8 characters with a letter and a number.'
    }

    setErrors(nextErrors)
    if (Object.keys(nextErrors).length > 0) return

    setSubmitting(true)
    setServerError('')
    try {
      await register({
        name,
        email: values.email.trim(),
        password: values.password,
      })
      navigate('/dashboard', { replace: true })
    } catch (error) {
      setServerError(error.message)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <main className="auth-shell">
      <div className="auth-layout">
        <section className="auth-brand-panel" aria-label="TrustPay">
          <Link className="auth-brand" to="/register">
            <TrustPayLogo />
          </Link>
          <div className="auth-brand-copy">
            <p className="page-kicker">A thoughtful way to pay</p>
            <h2>Good money habits start with clarity.</h2>
            <p>See who you are paying, review each Transaction, and build trust over time.</p>
            <div className="auth-brand-visual" aria-hidden="true">
              <span className="auth-orbit auth-orbit-one" />
              <span className="auth-orbit auth-orbit-two" />
              <span className="auth-visual-mark">
                <Icon name="shield" size={40} />
                <Icon name="check" size={18} />
              </span>
            </div>
          </div>
          <div className="auth-brand-footer">
            <Icon name="shield" size={18} />
            <span>Every Transaction is protected.</span>
          </div>
        </section>
        <div className="auth-form-column">
          <div className="auth-theme-toggle"><ThemeToggle /></div>
          <section className="auth-card">
            <p className="page-kicker">Get started</p>
            <h1>Create your account</h1>
            <p className="auth-subtitle">Set up your wallet and start sending with confidence.</p>
            {serverError && <Alert type="error">{serverError}</Alert>}
            <form className="auth-form" onSubmit={handleSubmit} noValidate>
              <Input
                id="name"
                name="name"
                label="Full name"
                autoComplete="name"
                maxLength={50}
                value={values.name}
                onChange={updateField}
                error={errors.name}
                required
              />
              <Input
                id="email"
                name="email"
                label="Email address"
                type="email"
                autoComplete="email"
                value={values.email}
                onChange={updateField}
                error={errors.email}
                required
              />
              <Input
                id="password"
                name="password"
                label="Password"
                type="password"
                autoComplete="new-password"
                value={values.password}
                onChange={updateField}
                error={errors.password}
                required
              />
              <Button type="submit" disabled={submitting}>
                {submitting ? 'Creating account…' : 'Create account'}
              </Button>
            </form>
            <p className="auth-footer">
              Already have an account? <Link to="/login">Sign in</Link>
            </p>
          </section>
        </div>
      </div>
    </main>
  )
}

export default Register
