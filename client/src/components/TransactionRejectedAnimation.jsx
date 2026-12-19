import { useEffect, useId, useState } from 'react'

const sparks = Array.from({ length: 10 }, (_, index) => {
  const angle = (index / 10) * Math.PI * 2
  const distance = 28 + (index % 2) * 5

  return {
    x: (Math.cos(angle) * distance).toFixed(1),
    y: (Math.sin(angle) * distance).toFixed(1),
    radius: index % 2 === 0 ? 2.5 : 1.8,
    color: ['var(--danger)', 'var(--trust-red)', 'var(--danger-soft)', 'var(--text)'][index % 4],
  }
})

function TransactionRejectedAnimation() {
  const [phase, setPhase] = useState(() => (
    window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'rejected' : 'sending'
  ))
  const gradientId = useId().replace(/[^a-zA-Z0-9_-]/g, '')

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined

    const rootStyles = getComputedStyle(document.documentElement)
    const interceptDelay = Number.parseFloat(rootStyles.getPropertyValue('--delay-payment-verify'))
    const rejectDelay = Number.parseFloat(rootStyles.getPropertyValue('--delay-payment-complete'))
    const loopDelay = Number.parseFloat(rootStyles.getPropertyValue('--dur-reject-loop'))
    let phaseTimer
    let loopTimer

    function play() {
      setPhase('sending')
      phaseTimer = window.setTimeout(() => {
        setPhase('intercept')
        phaseTimer = window.setTimeout(() => setPhase('rejected'), rejectDelay - interceptDelay)
      }, interceptDelay)
      loopTimer = window.setTimeout(play, loopDelay)
    }

    play()
    return () => {
      window.clearTimeout(phaseTimer)
      window.clearTimeout(loopTimer)
    }
  }, [])

  return (
    <div
      className={`rejected-animation rejected-animation-${phase}`}
      role="status"
      aria-live="polite"
      aria-label="Payment rejected by an admin"
    >
      <svg className="rejected-animation-svg" viewBox="0 0 200 170" aria-hidden="true" focusable="false">
        <defs>
          <radialGradient id={`reject-blue-glow-${gradientId}`}>
            <stop offset="0%" stopColor="var(--primary)" stopOpacity="0.5" />
            <stop offset="100%" stopColor="var(--primary)" stopOpacity="0" />
          </radialGradient>
          <radialGradient id={`reject-red-glow-${gradientId}`}>
            <stop offset="0%" stopColor="var(--danger)" stopOpacity="0.5" />
            <stop offset="100%" stopColor="var(--danger)" stopOpacity="0" />
          </radialGradient>
          <linearGradient id={`reject-disc-${gradientId}`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="var(--danger)" />
            <stop offset="100%" stopColor="var(--trust-red)" />
          </linearGradient>
        </defs>

        <circle className="rejected-animation-glow rejected-animation-glow-blue" cx="100" cy="72" r="67" fill={`url(#reject-blue-glow-${gradientId})`} />
        <circle className="rejected-animation-glow rejected-animation-glow-red" cx="100" cy="72" r="70" fill={`url(#reject-red-glow-${gradientId})`} />

        <circle className="rejected-animation-orbit-track" cx="100" cy="72" r="51" />
        <g className="rejected-animation-transfer-orbit">
          <circle cx="100" cy="21" r="3" fill="var(--primary)" />
          <circle cx="151" cy="72" r="2.5" fill="var(--accent-blue)" />
          <circle cx="100" cy="123" r="2.5" fill="var(--primary)" />
        </g>

        <circle className="rejected-animation-shockwave rejected-animation-shockwave-one" cx="100" cy="72" r="42" />
        <circle className="rejected-animation-shockwave rejected-animation-shockwave-two" cx="100" cy="72" r="42" />
        <g className="rejected-animation-sparks">
          {sparks.map((spark, index) => (
            <circle
              className="rejected-animation-spark"
              cx="100"
              cy="72"
              r={spark.radius}
              fill={spark.color}
              style={{ '--reject-tx': `${spark.x}px`, '--reject-ty': `${spark.y}px` }}
              key={index}
            />
          ))}
        </g>

        <g className="rejected-animation-seal">
          <circle className="rejected-animation-ring" cx="100" cy="72" r="39" />
          <circle className="rejected-animation-progress" cx="100" cy="72" r="39" />
          <circle className="rejected-animation-disc" cx="100" cy="72" r="30" fill={`url(#reject-disc-${gradientId})`} />
          <line className="rejected-animation-cross rejected-animation-cross-one" x1="88" y1="60" x2="112" y2="84" />
          <line className="rejected-animation-cross rejected-animation-cross-two" x1="112" y1="60" x2="88" y2="84" />
        </g>

        <text className="rejected-animation-wordmark" x="100" y="151" textAnchor="middle">
          <tspan>Trust</tspan>
          <tspan className="rejected-animation-wordmark-pay">Pay</tspan>
        </text>
      </svg>
    </div>
  )
}

export default TransactionRejectedAnimation
