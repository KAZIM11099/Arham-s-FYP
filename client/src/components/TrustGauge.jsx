import AnimatedValue from './AnimatedValue'

const GAUGE_CIRCUMFERENCE = 490

function TrustGauge({ score, level }) {
  const numericScore = Number.isFinite(Number(score)) ? Number(score) : 0
  const safeScore = Math.min(100, Math.max(0, numericScore))
  const targetOffset = GAUGE_CIRCUMFERENCE * (1 - safeScore / 100)
  const levelClass = (level || '').toLowerCase().replaceAll(' ', '-')

  return (
    <div
      className={`trust-gauge trust-gauge-${levelClass}`}
      role="meter"
      aria-label="Trust Score"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(safeScore)}
    >
      <svg viewBox="0 0 180 180" aria-hidden="true">
        <circle className="trust-gauge-track" cx="90" cy="90" r="78" />
        <circle
          className="trust-gauge-value"
          cx="90"
          cy="90"
          r="78"
          style={{ '--gauge-target-offset': targetOffset }}
        />
      </svg>
      <AnimatedValue
        className="trust-gauge-score"
        value={safeScore}
        formatter={(value) => Math.round(value)}
        ariaHidden
      />
    </div>
  )
}

export default TrustGauge
