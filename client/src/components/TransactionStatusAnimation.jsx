import AnimatedMoney from './AnimatedMoney'
import TransactionBlockedAnimation from './TransactionBlockedAnimation'
import TransactionHoldAnimation from './TransactionHoldAnimation'
import TransactionRejectedAnimation from './TransactionRejectedAnimation'
import TransactionSuccessAnimation from './TransactionSuccessAnimation'

const statusDetails = {
  completed: {
    className: 'completed',
    label: 'Payment completed',
  },
  otp: {
    className: 'otp',
    label: 'Verification required',
    icon: (
      <>
        <circle className="status-orbit status-orbit-dashed" cx="60" cy="60" r="43" />
        <path className="status-shield" d="M60 25 86 35v19c0 18-11 31-26 39C45 85 34 72 34 54V35Z" />
        <rect className="status-lock" x="48" y="51" width="24" height="20" rx="4" />
        <path className="status-lock" d="M53 51v-6a7 7 0 0 1 14 0v6" />
        <circle className="status-lock-dot" cx="60" cy="60" r="2" />
      </>
    ),
  },
  hold: {
    className: 'hold',
    label: 'Payment under review',
  },
  blocked: {
    className: 'blocked',
    label: 'Payment blocked for your safety',
  },
  rejected: {
    className: 'rejected',
    label: 'Payment not completed',
  },
  pending: { className: 'pending', label: 'Payment pending' },
}

function normalizeStatus(status) {
  if (status === 'completed' || status === 'approved') return 'completed'
  if (status === 'otp' || status === 'awaiting_verification') return 'otp'
  if (status === 'hold' || status === 'on_hold') return 'hold'
  if (status === 'blocked') return 'blocked'
  if (status === 'rejected' || status === 'cancelled') return 'rejected'
  return 'pending'
}

function TransactionStatusAnimation({
  status,
  amount,
  receiverName,
  transactionId,
  timestamp,
  balanceAfter,
  compact = false,
}) {
  const normalizedStatus = normalizeStatus(status)
  const detail = statusDetails[normalizedStatus]
  const hasReceipt = normalizedStatus === 'completed'
    && (amount !== undefined || receiverName || transactionId || timestamp || balanceAfter !== undefined)
  let visual

  if (normalizedStatus === 'completed') {
    visual = <TransactionSuccessAnimation amount={amount} />
  } else if (normalizedStatus === 'hold' || normalizedStatus === 'pending') {
    visual = <TransactionHoldAnimation />
  } else if (normalizedStatus === 'blocked') {
    visual = <TransactionBlockedAnimation />
  } else if (normalizedStatus === 'rejected') {
    visual = <TransactionRejectedAnimation />
  } else {
    visual = (
      <svg className="transaction-status-svg" viewBox="0 0 120 120" fill="none">
        {detail.icon}
      </svg>
    )
  }

  return (
    <div
      className={`transaction-status transaction-status-${detail.className}${compact ? ' transaction-status-compact' : ''}`}
      role="status"
      aria-live="polite"
    >
      <div className="transaction-status-visual" aria-hidden="true">
        {visual}
      </div>
      <div className="transaction-status-copy">
        <strong>{detail.label}</strong>
        {hasReceipt && (
          <div className="transaction-receipt">
            {amount !== undefined && (
              <span className="transaction-receipt-amount">
                <AnimatedMoney amount={amount} />
              </span>
            )}
            {receiverName && (
              <span className="transaction-receipt-receiver">
                To <strong>{receiverName}</strong>
              </span>
            )}
            {(transactionId || timestamp || balanceAfter !== undefined) && (
              <dl className="transaction-receipt-details">
                {transactionId && (
                  <div>
                    <dt>Transaction ID</dt>
                    <dd>{transactionId}</dd>
                  </div>
                )}
                {timestamp && (
                  <div>
                    <dt>Time</dt>
                    <dd>{timestamp}</dd>
                  </div>
                )}
                {balanceAfter !== undefined && (
                  <div>
                    <dt>Balance after</dt>
                    <dd><AnimatedMoney amount={balanceAfter} /></dd>
                  </div>
                )}
              </dl>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

export default TransactionStatusAnimation
