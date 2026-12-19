import { useEffect, useState } from 'react'
import { TrustPayMark } from './TrustPayLogo'

const INTRO_STORAGE_KEY = 'trustpay-intro-seen'
const phases = ['orbit', 'snap', 'lock']

function IntroLoader() {
  const [shouldShow] = useState(() => {
    try {
      const alreadySeen = window.sessionStorage.getItem(INTRO_STORAGE_KEY) === 'true'
      if (!alreadySeen) window.sessionStorage.setItem(INTRO_STORAGE_KEY, 'true')
      return !alreadySeen
    } catch {
      return true
    }
  })
  const [visible, setVisible] = useState(shouldShow)
  const [leaving, setLeaving] = useState(false)
  const [phase, setPhase] = useState(() => (
    window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'lock' : 'orbit'
  ))

  useEffect(() => {
    if (!shouldShow) return undefined

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (reducedMotion) {
      const exitTimer = window.setTimeout(() => setLeaving(true), 120)
      const hideTimer = window.setTimeout(() => setVisible(false), 350)
      return () => {
        window.clearTimeout(exitTimer)
        window.clearTimeout(hideTimer)
      }
    }

    const snapTimer = window.setTimeout(() => setPhase('snap'), 1250)
    const lockTimer = window.setTimeout(() => setPhase('lock'), 2050)
    const exitTimer = window.setTimeout(() => setLeaving(true), 3250)
    const hideTimer = window.setTimeout(() => setVisible(false), 3700)

    return () => {
      window.clearTimeout(snapTimer)
      window.clearTimeout(lockTimer)
      window.clearTimeout(exitTimer)
      window.clearTimeout(hideTimer)
    }
  }, [shouldShow])

  if (!visible) return null

  const phaseIndex = phases.indexOf(phase)
  const stageClass = [
    'intro-loader-svg',
    phaseIndex >= 1 ? 'is-collapse' : '',
    phaseIndex >= 2 ? 'is-locked' : '',
  ].filter(Boolean).join(' ')

  return (
    <div
      className={`intro-loader${leaving ? ' is-leaving' : ''}`}
      role="status"
      aria-live="polite"
      aria-label="TrustPay is ready"
    >
      <div className="intro-loader-content">
        <svg className={stageClass} viewBox="0 0 720 540" aria-hidden="true" focusable="false">
          <g className="orbit-system">
            <circle className="orbit-ring" cx="360" cy="268" r="96" />
            <circle className="orbit-ring orbit-ring--inner" cx="360" cy="268" r="58" />
            <circle className="orbit-core" cx="360" cy="268" r="14" />
            <g className="token-orbit">
              <circle cx="360" cy="172" r="9" className="orbit-token orbit-token--bright" />
              <circle cx="360" cy="364" r="7" className="orbit-token orbit-token--blue" />
            </g>
            <g className="token-orbit token-orbit--reverse">
              <circle cx="418" cy="268" r="8" className="orbit-token orbit-token--light" />
              <circle cx="302" cy="268" r="6" className="orbit-token orbit-token--blue" />
            </g>
          </g>
          <circle className="snap-flash" cx="185" cy="268" r="84" />
          <TrustPayMark className="intro-loader-facets" />
          <g className="wordmark-group">
            <text x="298" y="296" className="intro-loader-wordmark">
              <tspan>Trust</tspan>
              <tspan className="intro-loader-wordmark-pay">Pay</tspan>
            </text>
          </g>
        </svg>
        <p className="intro-loader-tagline">Every Transaction is protected.</p>
        <div className="intro-loader-journey" aria-hidden="true">
          {phases.map((step, index) => (
            <span className={index === phaseIndex ? 'is-active' : ''} key={step}>
              <i />
              {step}
            </span>
          ))}
        </div>
        <div className="intro-loader-progress" aria-hidden="true" />
      </div>
    </div>
  )
}

export default IntroLoader
