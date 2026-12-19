import { useEffect, useId, useState } from 'react'
import { formatMoney } from '../utils/format'

function TransactionSuccessAnimation({ amount }) {
  const [phase, setPhase] = useState(() => (
    window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'complete' : 'processing'
  ))
  const gradientId = useId().replace(/[^a-zA-Z0-9_-]/g, '')

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined

    const rootStyles = getComputedStyle(document.documentElement)
    const verifyDelay = Number.parseFloat(rootStyles.getPropertyValue('--delay-payment-verify'))
    const completeDelay = Number.parseFloat(rootStyles.getPropertyValue('--delay-payment-complete'))
    const verifyTimer = window.setTimeout(() => setPhase('verifying'), verifyDelay)
    const completeTimer = window.setTimeout(() => setPhase('complete'), completeDelay)

    return () => {
      window.clearTimeout(verifyTimer)
      window.clearTimeout(completeTimer)
    }
  }, [])

  const particles = Array.from({ length: 12 }, (_, index) => {
    const angle = (index / 12) * Math.PI * 2
    const distance = 112 + (index % 3) * 24
    return {
      x: (Math.cos(angle) * distance).toFixed(1),
      y: (Math.sin(angle) * distance).toFixed(1),
      radius: index % 2 === 0 ? 4.5 : 3,
    }
  })

  return (
    <div
      className={`payment-success-animation is-${phase}`}
      role="status"
      aria-live="polite"
      aria-label={`Payment completed for ${formatMoney(amount)}`}
    >
      <svg className="payment-success-svg" viewBox="0 0 720 540" aria-hidden="true" focusable="false">
        <defs>
          <radialGradient id={`success-glow-${gradientId}`}>
            <stop offset="0%" stopColor="var(--primary)" stopOpacity="0.45" />
            <stop offset="100%" stopColor="var(--primary)" stopOpacity="0" />
          </radialGradient>
          <radialGradient id={`success-glow-final-${gradientId}`}>
            <stop offset="0%" stopColor="var(--success)" stopOpacity="0.5" />
            <stop offset="100%" stopColor="var(--success)" stopOpacity="0" />
          </radialGradient>
        </defs>
        <circle
          className="payment-success-glow"
          cx="360"
          cy="228"
          r="185"
          fill={`url(#success-glow-${gradientId})`}
        />
        <circle
          className="payment-success-glow-final"
          cx="360"
          cy="228"
          r="205"
          fill={`url(#success-glow-final-${gradientId})`}
        />
        <circle className="payment-success-orbit-track" cx="360" cy="228" r="114" />
        <g className="payment-success-orbit">
          <circle cx="360" cy="114" r="6" />
          <circle cx="474" cy="228" r="4.5" />
          <circle cx="360" cy="342" r="5" />
        </g>
        <circle className="payment-success-shockwave payment-success-shockwave-one" cx="360" cy="228" r="82" />
        <circle className="payment-success-shockwave payment-success-shockwave-two" cx="360" cy="228" r="82" />
        {particles.map((particle, index) => (
          <circle
            className="payment-success-particle"
            cx="360"
            cy="228"
            r={particle.radius}
            style={{ '--tx': `${particle.x}px`, '--ty': `${particle.y}px` }}
            key={index}
          />
        ))}
        <circle className="payment-success-ring" cx="360" cy="228" r="78" />
        <circle className="payment-success-arc" cx="360" cy="228" r="78" />
        <circle className="payment-success-disc" cx="360" cy="228" r="60" />
        <polyline className="payment-success-check" points="332,230 352,250 392,206" />
        <text className="payment-success-wordmark" x="360" y="388" textAnchor="middle">
          <tspan>Trust</tspan>
          <tspan>Pay</tspan>
        </text>
        <text className="payment-success-caption" x="360" y="423" textAnchor="middle">
          Payment sent securely
        </text>
        <text className="payment-success-amount" x="360" y="467" textAnchor="middle">
          {formatMoney(amount)}
        </text>
      </svg>
    </div>
  )
}

export default TransactionSuccessAnimation
