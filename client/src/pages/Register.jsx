import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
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
      <section className="auth-card">
        <Link className="auth-brand" to="/register">
          <span className="brand-mark">T</span>
          TrustPay
        </Link>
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
    </main>
  )
}

export default Register
