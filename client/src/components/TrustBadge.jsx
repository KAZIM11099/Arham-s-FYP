import { getTrustLevel } from '../utils/format'

function TrustBadge({ score, level = getTrustLevel(Number(score)), size = 'small' }) {
  const levelClass = level.toLowerCase().replaceAll(' ', '-')

  return (
    <span className={`trust-badge trust-${levelClass} trust-${size}`}>
      <span className="trust-score">{score}</span>
      <span className="trust-copy">
        <span className="trust-level">{level}</span>
        {size === 'large' && <span className="trust-caption">Trust score</span>}
      </span>
    </span>
  )
}

export default TrustBadge
