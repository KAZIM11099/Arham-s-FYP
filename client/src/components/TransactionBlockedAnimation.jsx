import { useEffect, useId, useState } from 'react'

const sparks = Array.from({ length: 10 }, (_, index) => {
  const angle = (index / 10) * Math.PI * 2
  const distance = 108 + (index % 2) * 20

  return {
    x: (Math.cos(angle) * distance).toFixed(1),
    y: (Math.sin(angle) * distance).toFixed(1),
    radius: index % 2 === 0 ? 4 : 2.8,
  }
})

function TransactionBlockedAnimation() {
  const [phase, setPhase] = useState(() => (
    window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'blocked' : 'checking'
  ))
  const gradientId = useId().replace(/[^a-zA-Z0-9_-]/g, '')

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined

    const rootStyles = getComputedStyle(document.documentElement)
    const interceptDelay = Number.parseFloat(rootStyles.getPropertyValue('--delay-payment-verify'))
    const blockedDelay = Number.parseFloat(rootStyles.getPropertyValue('--delay-payment-complete'))
    const loopDelay = Number.parseFloat(rootStyles.getPropertyValue('--dur-blocked-loop'))
    let phaseTimer
    let loopTimer

    function play() {
      setPhase('checking')
      phaseTimer = window.setTimeout(() => {
        setPhase('intercept')
        phaseTimer = window.setTimeout(() => setPhase('blocked'), blockedDelay - interceptDelay)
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
    <div className={`blocked-animation blocked-animation-${phase}`} aria-hidden="true">
      <svg className="blocked-animation-svg" viewBox="0 0 720 540" focusable="false">
        <defs>
          <radialGradient id={`blocked-blue-glow-${gradientId}`}>
            <stop offset="0%" stopColor="var(--primary)" stopOpacity="0.5" />
            <stop offset="100%" stopColor="var(--primary)" stopOpacity="0" />
          </radialGradient>
          <radialGradient id={`blocked-red-glow-${gradientId}`}>
            <stop offset="0%" stopColor="var(--danger)" stopOpacity="0.55" />
            <stop offset="100%" stopColor="var(--danger)" stopOpacity="0" />
          </radialGradient>
          <linearGradient id={`blocked-shield-${gradientId}`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="var(--danger)" />
            <stop offset="100%" stopColor="var(--trust-red)" />
          </linearGradient>
        </defs>

        <circle className="blocked-animation-glow blocked-animation-glow-blue" cx="360" cy="230" r="185" fill={`url(#blocked-blue-glow-${gradientId})`} />
        <circle className="blocked-animation-glow blocked-animation-glow-red" cx="360" cy="230" r="205" fill={`url(#blocked-red-glow-${gradientId})`} />

        <path className="blocked-animation-wave blocked-animation-wave-one" d="M360 142 438 172v54c0 50-34 84-78 100-44-16-78-50-78-100v-54Z" />
        <path className="blocked-animation-wave blocked-animation-wave-two" d="M360 142 438 172v54c0 50-34 84-78 100-44-16-78-50-78-100v-54Z" />

        <g className="blocked-animation-shield">
          <path className="blocked-animation-frame" d="M360 142 438 172v54c0 50-34 84-78 100-44-16-78-50-78-100v-54Z" />
          <path className="blocked-animation-trace" pathLength="100" d="M360 142 438 172v54c0 50-34 84-78 100-44-16-78-50-78-100v-54Z" />
          <path className="blocked-animation-fill" d="M360 156 424 181v44c0 41-28 70-64 84-36-14-64-43-64-84v-44Z" fill={`url(#blocked-shield-${gradientId})`} />

          <g className="blocked-animation-payment">
            <circle className="blocked-animation-payment-circle" cx="360" cy="228" r="26" />
            <path className="blocked-animation-payment-mark" d="M360 214v28m6.5-22c0-3-3-4-6.5-4s-6.5 2-6.5 5 2.5 4.8 6.5 5.8 6.5 2.6 6.5 6-2.5 5.2-6.5 5.2-6.5-1.5-6.5-4.5" />
          </g>

          <circle className="blocked-animation-prohibit-ring" pathLength="100" cx="360" cy="228" r="26" />
          <line className="blocked-animation-prohibit-slash" pathLength="100" x1="342" y1="210" x2="378" y2="246" />
        </g>

        {sparks.map((spark, index) => (
          <circle
            className="blocked-animation-spark"
            cx="360"
            cy="230"
            r={spark.radius}
            fill={index % 2 ? 'var(--danger)' : 'var(--trust-red)'}
            style={{ '--blocked-tx': `${spark.x}px`, '--blocked-ty': `${spark.y}px` }}
            key={index}
          />
        ))}

        <text className="blocked-animation-wordmark" x="360" y="388" textAnchor="middle">
          <tspan>Trust</tspan>
          <tspan className="blocked-animation-wordmark-pay">Pay</tspan>
        </text>
      </svg>
    </div>
  )
}

export default TransactionBlockedAnimation
