import { useEffect, useId, useState } from 'react'

const particles = Array.from({ length: 8 }, (_, index) => {
  const angle = (index / 8) * Math.PI * 2 + Math.PI / 8
  const distance = 28 + (index % 2) * 5

  return {
    x: (Math.cos(angle) * distance).toFixed(1),
    y: (Math.sin(angle) * distance).toFixed(1),
    radius: index % 2 === 0 ? 2.5 : 2,
    color: ['var(--warning)', 'var(--warning)', 'var(--trust-yellow)', 'var(--text)'][index % 4],
  }
})

function TransactionHoldAnimation() {
  const [phase, setPhase] = useState(() => (
    window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'hold' : 'sending'
  ))
  const gradientId = useId().replace(/[^a-zA-Z0-9_-]/g, '')

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined

    const rootStyles = getComputedStyle(document.documentElement)
    const pauseDelay = Number.parseFloat(rootStyles.getPropertyValue('--delay-payment-verify'))
    const holdDelay = Number.parseFloat(rootStyles.getPropertyValue('--delay-payment-complete'))
    const loopDelay = Number.parseFloat(rootStyles.getPropertyValue('--dur-hold-loop'))
    let phaseTimer
    let loopTimer

    function play() {
      setPhase('sending')
      phaseTimer = window.setTimeout(() => {
        setPhase('pausing')
        phaseTimer = window.setTimeout(() => setPhase('hold'), holdDelay - pauseDelay)
      }, pauseDelay)
      loopTimer = window.setTimeout(play, loopDelay)
    }

    play()
    return () => {
      window.clearTimeout(phaseTimer)
      window.clearTimeout(loopTimer)
    }
  }, [])

  return (
    <div className={`hold-animation hold-animation-${phase}`} aria-hidden="true">
      <svg className="hold-animation-svg" viewBox="0 0 200 170" focusable="false">
        <defs>
          <radialGradient id={`hold-blue-glow-${gradientId}`}>
            <stop offset="0%" stopColor="var(--primary)" stopOpacity="0.5" />
            <stop offset="100%" stopColor="var(--primary)" stopOpacity="0" />
          </radialGradient>
          <radialGradient id={`hold-amber-glow-${gradientId}`}>
            <stop offset="0%" stopColor="var(--warning)" stopOpacity="0.48" />
            <stop offset="100%" stopColor="var(--warning)" stopOpacity="0" />
          </radialGradient>
          <linearGradient id={`hold-amber-disc-${gradientId}`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="var(--trust-yellow)" />
            <stop offset="100%" stopColor="var(--warning)" />
          </linearGradient>
        </defs>

        <circle className="hold-animation-glow hold-animation-glow-blue" cx="100" cy="72" r="67" fill={`url(#hold-blue-glow-${gradientId})`} />
        <circle className="hold-animation-glow hold-animation-glow-amber" cx="100" cy="72" r="70" fill={`url(#hold-amber-glow-${gradientId})`} />

        <circle className="hold-animation-orbit-track" cx="100" cy="72" r="51" />
        <g className="hold-animation-transfer-orbit">
          <circle cx="100" cy="21" r="3" fill="var(--primary)" />
          <circle cx="151" cy="72" r="2.5" fill="var(--accent-blue)" />
          <circle cx="100" cy="123" r="2.5" fill="var(--primary)" />
        </g>

        <circle className="hold-animation-pulse hold-animation-pulse-one" cx="100" cy="72" r="42" />
        <circle className="hold-animation-pulse hold-animation-pulse-two" cx="100" cy="72" r="42" />
        <g className="hold-animation-particles">
          {particles.map((particle, index) => (
            <circle
              className="hold-animation-particle"
              cx="100"
              cy="72"
              r={particle.radius}
              fill={particle.color}
              style={{ '--hold-tx': `${particle.x}px`, '--hold-ty': `${particle.y}px` }}
              key={index}
            />
          ))}
        </g>

        <circle className="hold-animation-ring" cx="100" cy="72" r="39" />
        <circle className="hold-animation-progress" cx="100" cy="72" r="39" />
        <circle className="hold-animation-disc" cx="100" cy="72" r="30" fill={`url(#hold-amber-disc-${gradientId})`} />

        <g className="hold-animation-clock">
          <circle className="hold-animation-clock-ring" cx="100" cy="72" r="17" />
          <line className="hold-animation-clock-tick" x1="100" y1="57" x2="100" y2="60" />
          <line className="hold-animation-clock-tick" x1="115" y1="72" x2="112" y2="72" />
          <line className="hold-animation-clock-tick" x1="100" y1="87" x2="100" y2="84" />
          <line className="hold-animation-clock-tick" x1="85" y1="72" x2="88" y2="72" />
          <line className="hold-animation-clock-hour" x1="100" y1="72" x2="100" y2="64" />
          <line className="hold-animation-clock-minute" x1="100" y1="72" x2="100" y2="59" />
          <circle className="hold-animation-clock-pivot" cx="100" cy="72" r="2" />
        </g>

        <text className="hold-animation-wordmark" x="100" y="151" textAnchor="middle">
          <tspan>Trust</tspan>
          <tspan className="hold-animation-wordmark-pay">Pay</tspan>
        </text>
      </svg>
    </div>
  )
}

export default TransactionHoldAnimation
