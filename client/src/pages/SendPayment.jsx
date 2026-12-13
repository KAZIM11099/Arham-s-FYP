import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import Alert from '../components/Alert'
import Button from '../components/Button'
import EmptyState from '../components/EmptyState'
import Input from '../components/Input'
import Modal from '../components/Modal'
import OtpVerificationModal from '../components/OtpVerificationModal'
import TrustBadge from '../components/TrustBadge'
import { useAuth } from '../context/useAuth'
import { create } from '../services/transactions'
import { search as searchUsers } from '../services/users'
import { formatMoney } from '../utils/format'

function SendPayment() {
  const { refreshUser } = useAuth()
  const [searchText, setSearchText] = useState('')
  const [receivers, setReceivers] = useState([])
  const [receiver, setReceiver] = useState(null)
  const [searchLoading, setSearchLoading] = useState(false)
  const [searchError, setSearchError] = useState('')
  const [amount, setAmount] = useState('')
  const [description, setDescription] = useState('')
  const [errors, setErrors] = useState({})
  const [alert, setAlert] = useState(null)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [sending, setSending] = useState(false)
  const [result, setResult] = useState(null)
  const [otpOpen, setOtpOpen] = useState(false)
  const [demoOtp, setDemoOtp] = useState(null)

  useEffect(() => {
    const query = searchText.trim()
    if (query.length < 2) return undefined

    let active = true
    const controller = new AbortController()
    const timer = setTimeout(() => {
      searchUsers(query, { signal: controller.signal })
        .then((matches) => {
          if (active) setReceivers(matches)
        })
        .catch((error) => {
          if (active && error.code !== 'ERR_CANCELED') setSearchError(error.message)
        })
        .finally(() => {
          if (active) setSearchLoading(false)
        })
    }, 400)

    return () => {
      active = false
      clearTimeout(timer)
      controller.abort()
    }
  }, [searchText])

  function chooseReceiver(match) {
    setReceiver(match)
    setSearchText('')
    setReceivers([])
    setSearchLoading(false)
    setErrors((current) => ({ ...current, receiver: '' }))
    setAlert(null)
    setResult(null)
  }

  function validatePayment() {
    const nextErrors = {}
    const numericAmount = Number(amount)
    if (!receiver) nextErrors.receiver = 'Choose a Receiver before continuing.'
    if (!Number.isFinite(numericAmount) || numericAmount < 1 || numericAmount > 50000) {
      nextErrors.amount = 'Enter an amount between 1 and 50,000.'
    } else if (Math.abs(numericAmount * 100 - Math.round(numericAmount * 100)) > 1e-8) {
      nextErrors.amount = 'Amount cannot have more than 2 decimal places.'
    }
    if (!description.trim() || description.trim().length > 200) {
      nextErrors.description = 'Description must be 1 to 200 characters.'
    }
    setErrors(nextErrors)
    return Object.keys(nextErrors).length === 0
  }

  function openConfirmation(event) {
    event.preventDefault()
    setAlert(null)
    if (validatePayment()) setConfirmOpen(true)
  }

  async function sendPayment() {
    if (!receiver) return
    setSending(true)
    setAlert(null)
    try {
      const response = await create({
        receiverId: receiver.id,
        amount: Number(amount),
        description: description.trim(),
      })
      setResult(response.transaction)
      setConfirmOpen(false)

      if (response.transaction.status === 'completed') {
        await showCompletedPayment(response.transaction)
      } else if (response.transaction.status === 'awaiting_verification') {
        setDemoOtp(response.demoOtp || null)
        setOtpOpen(true)
        setAlert(null)
      } else if (response.transaction.status === 'on_hold') {
        setAlert({
          type: 'warning',
          title: 'Your payment is under review by an admin',
          message: 'No money has been moved.',
        })
        await refreshUserAfterRiskDecision()
      } else if (response.transaction.status === 'blocked') {
        setAlert({
          type: 'error',
          title: 'Payment blocked for your safety',
          message: 'No money has been moved.',
        })
        await refreshUserAfterRiskDecision()
      } else {
        setAlert({
          type: 'info',
          title: 'Payment status',
          message: `Transaction status: ${response.transaction.status.replaceAll('_', ' ')}.`,
        })
      }
    } catch (error) {
      const failedTransaction = error.response?.data?.data?.transaction
      if (failedTransaction) {
        setResult(failedTransaction)
        setAlert({
          type: 'error',
          title: 'Payment was not completed',
          message: error.message,
        })
      } else {
        setAlert({ type: 'error', message: error.message })
      }
    } finally {
      setSending(false)
    }
  }

  async function showCompletedPayment(transaction) {
    setResult(transaction)
    setDemoOtp(null)
    setAlert({ type: 'success', message: 'Your payment was sent successfully.' })
    try {
      await refreshUser()
    } catch (error) {
      setAlert({
        type: 'warning',
        title: 'Payment completed',
        message: `Your balance could not be refreshed: ${error.message}`,
      })
    }
  }

  async function refreshUserAfterRiskDecision() {
    try {
      await refreshUser()
    } catch (error) {
      setAlert((current) => current && ({
        ...current,
        message: `${current.message} Your updated profile could not be loaded: ${error.message}`,
      }))
    }
  }

  async function finishOtpVerification(response) {
    setOtpOpen(false)
    const transaction = response.transaction
    setResult(transaction)
    if (transaction.status === 'completed') {
      await showCompletedPayment(transaction)
    } else if (transaction.status === 'blocked') {
      setDemoOtp(null)
      setAlert({
        type: 'error',
        title: 'Payment blocked for your safety',
        message: 'No money has been moved.',
      })
      await refreshUserAfterRiskDecision()
    } else if (transaction.status === 'rejected') {
      setDemoOtp(null)
      setAlert({
        type: 'error',
        title: 'Payment was not completed',
        message: transaction.reasons?.[0] || 'No money has been moved.',
      })
      await refreshUserAfterRiskDecision()
    }
  }

  async function finishOtpCancellation(response) {
    setOtpOpen(false)
    setDemoOtp(null)
    setResult(response.transaction)
    setAlert({
      type: 'info',
      title: 'Payment cancelled',
      message: 'This payment was cancelled. No money has been moved.',
    })
    await refreshUserAfterRiskDecision()
  }

  function resetForm() {
    setReceiver(null)
    setSearchText('')
    setAmount('')
    setDescription('')
    setErrors({})
    setAlert(null)
    setResult(null)
    setDemoOtp(null)
  }

  const lowTrust = receiver && ['Caution', 'Risky'].includes(receiver.trustLevel)
  const showResults = searchText.trim().length >= 2 && !receiver

  return (
    <div className="page">
      <header className="page-header">
        <div>
          <p className="page-kicker">Send money</p>
          <h1>Send a Payment</h1>
          <p>Find your Receiver and review the details before you send.</p>
        </div>
      </header>

      {alert && (
        <Alert type={alert.type} title={alert.title}>
          {alert.message}
          {result && result.status !== 'completed' && result.reasons?.length > 0 && (
            <ul className="reason-list">
              {result.reasons.map((reason, index) => <li key={`${reason}-${index}`}>{reason}</li>)}
            </ul>
          )}
          {result && result.status !== 'completed' && (
            <div className="send-result-actions">
              <Link className="button button-secondary" to={`/transactions/${result._id}`}>View transaction</Link>
            </div>
          )}
          {result?.status === 'completed' && (
            <div className="send-result-actions">
              <Link className="button button-secondary" to={`/transactions/${result._id}`}>View transaction</Link>
              <Button variant="ghost" onClick={resetForm}>Send another</Button>
            </div>
          )}
        </Alert>
      )}

      <section className="card send-card">
        <form className="send-form" onSubmit={openConfirmation} noValidate>
          {!receiver ? (
            <div className="search-wrap">
              <Input
                id="receiver-search"
                label="Find a Receiver"
                placeholder="Search by name or email"
                autoComplete="off"
                value={searchText}
                onChange={(event) => {
                  const nextSearch = event.target.value
                  setSearchText(nextSearch)
                  setReceivers([])
                  setSearchLoading(nextSearch.trim().length >= 2)
                  setSearchError('')
                }}
                aria-describedby="receiver-search-hint"
              />
              <p className="search-hint" id="receiver-search-hint">
                Enter at least 2 characters. Results appear after a short pause.
              </p>
              {errors.receiver && <span className="field-error">{errors.receiver}</span>}
              {searchLoading && (
                <div className="search-loading"><span className="spinner" /> Searching Receivers…</div>
              )}
              {searchError && <Alert type="error">{searchError}</Alert>}
              {showResults && !searchLoading && !searchError && receivers.length === 0 && (
                <EmptyState title="No Receivers found">Try another name or email address.</EmptyState>
              )}
              {receivers.length > 0 && (
                <div className="receiver-results" role="listbox" aria-label="Search results">
                  {receivers.map((match) => (
                    <button
                      className="receiver-option"
                      key={match.id}
                      type="button"
                      role="option"
                      aria-selected={false}
                      onClick={() => chooseReceiver(match)}
                    >
                      <span className="receiver-option-name">
                        <strong>{match.name}</strong>
                        <span>{match.maskedEmail}</span>
                      </span>
                      <TrustBadge score={match.trustScore} level={match.trustLevel} />
                    </button>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className="field">
              <span className="field-label">Receiver</span>
              <div className="selected-receiver">
                <div>
                  <strong><Link to={`/users/${receiver.id}`}>{receiver.name}</Link></strong>
                  <p>{receiver.maskedEmail}</p>
                </div>
                <TrustBadge score={receiver.trustScore} level={receiver.trustLevel} />
                <Button variant="ghost" onClick={() => setReceiver(null)}>Change</Button>
              </div>
            </div>
          )}

          {lowTrust && (
            <Alert className="warning-above-amount" type="warning" title="Review this Receiver">
              This Receiver has a {receiver.trustLevel.toLowerCase()} trust level. Check the details carefully before sending.
            </Alert>
          )}

          <Input
            id="amount"
            label="Amount (PKR)"
            type="number"
            min="1"
            max="50000"
            step="0.01"
            inputMode="decimal"
            placeholder="0.00"
            value={amount}
            onChange={(event) => {
              setAmount(event.target.value)
              setErrors((current) => ({ ...current, amount: '' }))
            }}
            error={errors.amount}
          />
          <div className="field">
            <label className="field-label" htmlFor="description">Description</label>
            <textarea
              className={`textarea ${errors.description ? 'input-error' : ''}`}
              id="description"
              maxLength={200}
              placeholder="What is this payment for?"
              value={description}
              onChange={(event) => {
                setDescription(event.target.value)
                setErrors((current) => ({ ...current, description: '' }))
              }}
            />
            {errors.description && <span className="field-error">{errors.description}</span>}
            <span className="search-hint">{description.length}/200 characters</span>
          </div>
          <div className="form-actions">
            <Button type="submit" disabled={sending}>Review payment</Button>
          </div>
        </form>
      </section>

      <Modal
        isOpen={confirmOpen}
        title="Confirm this Payment"
        onClose={() => {
          if (!sending) setConfirmOpen(false)
        }}
        footer={(
          <>
            <Button variant="secondary" disabled={sending} onClick={() => setConfirmOpen(false)}>Go back</Button>
            <Button disabled={sending} onClick={sendPayment}>
              {sending ? 'Sending…' : 'Confirm and send'}
            </Button>
          </>
        )}
      >
        <p className="muted">Please check these details. This action will move simulated money from your wallet.</p>
        <dl className="confirmation-list">
          <div className="confirmation-row"><dt>Receiver</dt><dd>{receiver?.name}</dd></div>
          <div className="confirmation-row"><dt>Amount</dt><dd>{formatMoney(amount)}</dd></div>
          <div className="confirmation-row"><dt>Description</dt><dd>{description.trim()}</dd></div>
        </dl>
      </Modal>

      {otpOpen && (
        <OtpVerificationModal
          isOpen={otpOpen}
          transactionId={result?._id}
          demoOtp={demoOtp}
          onClose={() => {
            setOtpOpen(false)
            setAlert({
              type: 'info',
              title: 'Payment awaits verification',
              message: 'You can verify it later from Transaction Details.',
            })
          }}
          onFinished={finishOtpVerification}
          onCancelled={finishOtpCancellation}
        />
      )}
    </div>
  )
}

export default SendPayment
