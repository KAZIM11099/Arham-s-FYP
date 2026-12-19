import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import Alert from '../components/Alert'
import Button from '../components/Button'
import EmptyState from '../components/EmptyState'
import Input from '../components/Input'
import Modal from '../components/Modal'
import OtpVerificationModal from '../components/OtpVerificationModal'
import TransactionRejectedAnimation from '../components/TransactionRejectedAnimation'
import TransactionSuccessAnimation from '../components/TransactionSuccessAnimation'
import TransactionStatusAnimation from '../components/TransactionStatusAnimation'
import TrustBadge from '../components/TrustBadge'
import { useAuth } from '../context/useAuth'
import { useSocket } from '../hooks/useSocket'
import { create, getById } from '../services/transactions'
import { search as searchUsers } from '../services/users'
import { formatDate, formatMoney } from '../utils/format'

function getInitials(name) {
  return (name || 'User')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join('')
}

function SendPayment() {
  const { user, refreshUser } = useAuth()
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
  const [resultOpen, setResultOpen] = useState(false)
  const [adminRejected, setAdminRejected] = useState(false)
  const [otpOpen, setOtpOpen] = useState(false)
  const [demoOtp, setDemoOtp] = useState(null)
  const [balanceAfter, setBalanceAfter] = useState(null)
  const handledAdminDecision = useRef(null)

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

  useSocket('notification:new', async (notification) => {
    const transactionId = result?._id
    if (
      !resultOpen
      || result?.status !== 'on_hold'
      || !transactionId
      || String(notification.transactionId) !== String(transactionId)
      || !['Payment approved', 'Payment rejected'].includes(notification.title)
      || handledAdminDecision.current === String(transactionId)
    ) return

    handledAdminDecision.current = String(transactionId)
    try {
      const updatedTransaction = await getById(transactionId)
      if (['approved', 'completed'].includes(updatedTransaction.status)) {
        await showCompletedPayment({ ...updatedTransaction, status: 'completed' })
      } else if (updatedTransaction.status === 'rejected') {
        setResult(updatedTransaction)
        setAdminRejected(true)
        setDemoOtp(null)
        setAlert({
          type: 'error',
          title: 'Payment rejected by admin',
          message: updatedTransaction.adminDecision?.note
            ? `No money has been moved. Admin note: ${updatedTransaction.adminDecision.note}`
            : 'No money has been moved.',
        })
        setResultOpen(true)
        await refreshUserAfterRiskDecision()
      } else {
        handledAdminDecision.current = null
      }
    } catch (requestError) {
      handledAdminDecision.current = null
      setAlert((current) => current && ({
        ...current,
        type: 'warning',
        message: `${current.message} The final payment status could not be loaded: ${requestError.message}`,
      }))
    }
  })

  function chooseReceiver(match) {
    setReceiver(match)
    setSearchText('')
    setReceivers([])
    setSearchLoading(false)
    setErrors((current) => ({ ...current, receiver: '' }))
    setAlert(null)
    setResult(null)
    setResultOpen(false)
    setAdminRejected(false)
    setBalanceAfter(null)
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
    setResult(null)
    setResultOpen(false)
    setAdminRejected(false)
    handledAdminDecision.current = null
    setBalanceAfter(null)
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
        setResultOpen(true)
        await refreshUserAfterRiskDecision()
      } else if (response.transaction.status === 'blocked') {
        setAlert({
          type: 'error',
          title: 'Payment blocked for your safety',
          message: 'No money has been moved.',
        })
        setResultOpen(true)
        await refreshUserAfterRiskDecision()
      } else {
        setAlert({
          type: 'info',
          title: 'Payment status',
          message: `Transaction status: ${response.transaction.status.replaceAll('_', ' ')}.`,
        })
        setResultOpen(true)
      }
    } catch (error) {
      setConfirmOpen(false)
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
      setResultOpen(true)
    } finally {
      setSending(false)
    }
  }

  async function showCompletedPayment(transaction) {
    setResult(transaction)
    setAdminRejected(false)
    setDemoOtp(null)
    setAlert({ type: 'success', message: 'Your payment was sent successfully.' })
    setResultOpen(true)
    try {
      const currentUser = await refreshUser()
      setBalanceAfter(currentUser.walletBalance)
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
      setResultOpen(true)
      await refreshUserAfterRiskDecision()
    } else if (transaction.status === 'rejected') {
      setDemoOtp(null)
      setAlert({
        type: 'error',
        title: 'Payment was not completed',
        message: transaction.reasons?.[0] || 'No money has been moved.',
      })
      setResultOpen(true)
      await refreshUserAfterRiskDecision()
    } else {
      setDemoOtp(null)
      setAlert({
        type: 'info',
        title: 'Payment status',
        message: `Transaction status: ${transaction.status.replaceAll('_', ' ')}.`,
      })
      setResultOpen(true)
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
    setResultOpen(true)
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
    setResultOpen(false)
    setAdminRejected(false)
    handledAdminDecision.current = null
    setDemoOtp(null)
    setBalanceAfter(null)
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
                      <span className="person-avatar" aria-hidden="true">{getInitials(match.name)}</span>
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
                <span className="person-avatar" aria-hidden="true">{getInitials(receiver.name)}</span>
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
          <section className="send-summary" aria-label="Payment summary">
            <p className="send-summary-heading">Review summary</p>
            <strong className="send-summary-amount">{formatMoney(Number(amount) || 0)}</strong>
            <dl>
              <div>
                <dt>Receiver</dt>
                <dd>{receiver?.name || 'Choose a Receiver'}</dd>
              </div>
              <div>
                <dt>Description</dt>
                <dd>{description.trim() || 'Add a description'}</dd>
              </div>
              <div>
                <dt>From your wallet</dt>
                <dd>{formatMoney(user?.walletBalance)}</dd>
              </div>
            </dl>
          </section>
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

      <Modal
        isOpen={resultOpen}
        title={result?.status === 'completed' ? 'Payment completed' : (alert?.title || 'Payment result')}
        onClose={() => {
          if (result?.status === 'completed') resetForm()
          else setResultOpen(false)
        }}
        footer={(
          <>
            {result?._id && (
              <Link className="button button-secondary" to={`/transactions/${result._id}`}>
                View transaction
              </Link>
            )}
            {result?.status === 'completed' ? (
              <Button onClick={resetForm}>Send another</Button>
            ) : (
              <Button variant="secondary" onClick={() => setResultOpen(false)}>Close</Button>
            )}
          </>
        )}
      >
        <div className="payment-result-content">
          {result?.status === 'completed' ? (
            <>
              <TransactionSuccessAnimation amount={result.amount} />
              <div className="payment-result-receipt">
                {receiver?.name && (
                  <div className="payment-result-receiver">
                    <span>Sent to</span>
                    <strong>{receiver.name}</strong>
                  </div>
                )}
                <dl className="transaction-receipt-details">
                  {result._id && (
                    <div>
                      <dt>Transaction ID</dt>
                      <dd>{result._id}</dd>
                    </div>
                  )}
                  {result.createdAt && (
                    <div>
                      <dt>Time</dt>
                      <dd>{formatDate(result.createdAt)}</dd>
                    </div>
                  )}
                  {balanceAfter !== null && (
                    <div>
                      <dt>Balance after</dt>
                      <dd>{formatMoney(balanceAfter)}</dd>
                    </div>
                  )}
                </dl>
              </div>
            </>
          ) : result?.status === 'rejected' && adminRejected ? (
            <TransactionRejectedAnimation />
          ) : result ? (
            <TransactionStatusAnimation status={result.status} />
          ) : null}
          {alert && (
            <Alert className="payment-result-alert" type={alert.type} title={alert.title}>
              {alert.message}
              {result?.status !== 'completed' && result?.reasons?.length > 0 && (
                <ul className="reason-list">
                  {result.reasons.map((reason, index) => <li key={`${reason}-${index}`}>{reason}</li>)}
                </ul>
              )}
            </Alert>
          )}
        </div>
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
            setResultOpen(true)
          }}
          onFinished={finishOtpVerification}
          onCancelled={finishOtpCancellation}
        />
      )}
    </div>
  )
}

export default SendPayment
