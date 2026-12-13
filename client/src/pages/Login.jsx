import { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import Alert from '../components/Alert'
import Button from '../components/Button'
import Input from '../components/Input'
import { useAuth } from '../context/useAuth'

function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
}

function isValidPassword(password) {
  return password.length >= 8 && /[A-Za-z]/.test(password) && /\d/.test(password)
}

function Login() {
  const { login } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [values, setValues] = useState({ email: '', password: '' })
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
    const nextErrors = {}
    if (!isValidEmail(values.email.trim())) nextErrors.email = 'Enter a valid email address.'
    if (!isValidPassword(values.password)) {
      nextErrors.password = 'Use at least 8 characters with a letter and a number.'
    }

    setErrors(nextErrors)
    if (Object.keys(nextErrors).length > 0) return

    setSubmitting(true)
    setServerError('')
    try {
      const currentUser = await login({ email: values.email.trim(), password: values.password })
      navigate(
        currentUser.role === 'admin'
          ? '/admin'
          : (location.state?.from?.pathname || '/dashboard'),
        { replace: true },
      )
    } catch (error) {
      setServerError(error.message)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <main className="auth-shell">
      <section className="auth-card">
        <Link className="auth-brand" to="/login">
          <span className="brand-mark">T</span>
          TrustPay
        </Link>
        <p className="page-kicker">Welcome back</p>
        <h1>Sign in to your account</h1>
        <p className="auth-subtitle">A safer, simpler way to send money to people you trust.</p>
        {serverError && <Alert type="error">{serverError}</Alert>}
        <form className="auth-form" onSubmit={handleSubmit} noValidate>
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
            autoComplete="current-password"
            value={values.password}
            onChange={updateField}
            error={errors.password}
            required
          />
          <Button type="submit" disabled={submitting}>
            {submitting ? 'Signing in…' : 'Sign in'}
          </Button>
        </form>
        <p className="auth-footer">
          New to TrustPay? <Link to="/register">Create an account</Link>
        </p>
      </section>
    </main>
  )
}

export default Login
