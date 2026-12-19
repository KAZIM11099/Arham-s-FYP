import { useId } from 'react'

function TrustPayMark({ className = '' }) {
  const gradientId = useId().replace(/[^a-zA-Z0-9_-]/g, '')
  const columnId = `trustpay-logo-column-${gradientId}`
  const wingId = `trustpay-logo-wing-${gradientId}`
  const shadowId = `trustpay-logo-shadow-${gradientId}`

  return (
    <g className={`trustpay-mark ${className}`}>
      <defs>
        <linearGradient id={columnId} x1="0%" y1="0%" x2="0%" y2="100%">
          <stop className="trustpay-logo-column-start" offset="0%" />
          <stop className="trustpay-logo-column-end" offset="100%" />
        </linearGradient>
        <linearGradient id={wingId} x1="0%" y1="100%" x2="100%" y2="0%">
          <stop className="trustpay-logo-wing-start" offset="0%" />
          <stop className="trustpay-logo-wing-end" offset="100%" />
        </linearGradient>
        <linearGradient id={shadowId} x1="0%" y1="100%" x2="100%" y2="0%">
          <stop className="trustpay-logo-shadow-start" offset="0%" />
          <stop className="trustpay-logo-shadow-end" offset="100%" />
        </linearGradient>
      </defs>
      <polygon className="trustpay-facet trustpay-facet--1" fill="var(--logo-blue-dark)" points="96,240 130,212 128,240" />
      <polygon className="trustpay-facet trustpay-facet--2" fill={`url(#${columnId})`} points="130,212 152,238 152,286 128,294 128,240" />
      <polygon className="trustpay-facet trustpay-facet--3" fill="var(--logo-blue)" points="128,294 152,286 182,344" />
      <polygon className="trustpay-facet trustpay-facet--4" fill="var(--logo-cobalt)" points="152,286 176,266 186,304" />
      <polygon className="trustpay-facet trustpay-facet--5" fill={`url(#${wingId})`} points="152,286 274,194 186,304" />
      <polygon className="trustpay-facet trustpay-facet--6" fill={`url(#${shadowId})`} points="182,344 186,304 274,194" />
    </g>
  )
}

function TrustPayLogo({ className = '' }) {
  return (
    <svg
      className={`trustpay-logo ${className}`.trim()}
      viewBox="90 188 610 168"
      role="img"
      aria-label="TrustPay"
      focusable="false"
    >
      <TrustPayMark />
      <text x="298" y="296" className="trustpay-logo-wordmark">
        <tspan>Trust</tspan>
        <tspan className="trustpay-logo-pay">Pay</tspan>
      </text>
    </svg>
  )
}

export { TrustPayLogo, TrustPayMark }
