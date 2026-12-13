import { useState } from 'react'
import Alert from './Alert'
import Button from './Button'
import Input from './Input'
import Modal from './Modal'
import { cancelTransaction, verifyOtp } from '../services/transactions'

function OtpVerificationModal({
  isOpen,
  transactionId,
  demoOtp,
  onClose,
  onFinished,
  onCancelled,
}) {
  const [code, setCode] = useState('')
  const [error, setError] = useState('')
  const [attemptsLeft, setAttemptsLeft] = useState(3)
  const [submitting, setSubmitting] = useState(false)

  async function handleVerify() {
    if (!/^\d{6}$/.test(code)) {
      setError('Enter the 6-digit verification code.')
      return
    }

    setSubmitting(true)
    setError('')
    try {
      const result = await verifyOtp(transactionId, code)
      onFinished(result)
    } catch (requestError) {
      const updatedTransaction = requestError.response?.data?.data?.transaction
      if (updatedTransaction && updatedTransaction.status !== 'awaiting_verification') {
        onFinished({ transaction: updatedTransaction })
        return
      }
      const remaining = requestError.response?.data?.data?.attemptsLeft
      if (Number.isInteger(remaining)) {
        setAttemptsLeft(remaining)
        setError(`${requestError.message}. ${remaining} attempts left.`)
      } else {
        setError(requestError.message)
      }
    } finally {
      setSubmitting(false)
    }
  }

  async function handleCancel() {
    setSubmitting(true)
    setError('')
    try {
      const result = await cancelTransaction(transactionId)
      onCancelled(result)
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Modal
      isOpen={isOpen}
      title="Verify this payment"
      onClose={() => {
        if (!submitting) onClose()
      }}
      footer={(
        <>
          <Button
            variant="secondary"
            disabled={submitting}
            onClick={handleCancel}
          >
            {submitting ? 'Please wait…' : 'Cancel payment'}
          </Button>
          <Button
            disabled={submitting || code.length !== 6}
            onClick={handleVerify}
          >
            {submitting ? 'Checking…' : 'Verify code'}
          </Button>
        </>
      )}
    >
      <div className="otp-form">
        <p className="muted">Enter the 6-digit code to complete this payment.</p>
        {demoOtp && (
          <div className="otp-demo-box" role="status">
            <strong>Demo mode</strong>
            <span>This code stands in for an SMS: <b>{demoOtp}</b></span>
          </div>
        )}
        {error && <Alert type="error">{error}</Alert>}
        <Input
          id="transaction-otp"
          label="Verification code"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={6}
          value={code}
          onChange={(event) => {
            setCode(event.target.value.replace(/\D/g, '').slice(0, 6))
            setError('')
          }}
          error={code.length > 0 && code.length < 6 ? 'Enter all 6 digits.' : ''}
        />
        <p className="otp-attempts">Attempts remaining: {attemptsLeft}</p>
      </div>
    </Modal>
  )
}

export default OtpVerificationModal
