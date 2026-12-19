import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import Alert from '../components/Alert'
import EmptyState from '../components/EmptyState'
import { SkeletonCard } from '../components/Skeleton'
import TrustBadge from '../components/TrustBadge'
import TrustGauge from '../components/TrustGauge'
import { history, levels, me } from '../services/trust'
import { formatDate } from '../utils/format'

const levelDescriptions = {
  'Highly Trusted': 'Your activity shows a strong record of reliable Transactions.',
  Trusted: 'Your account is building a positive record on the platform.',
  Caution: 'A few careful steps can help strengthen your account standing.',
  Risky: 'Review your recent activity and resolve any open issues.',
}

const colorClasses = {
  green: 'trust-legend-green',
  'yellow-green': 'trust-legend-yellow-green',
  orange: 'trust-legend-orange',
  red: 'trust-legend-red',
}

function Trust() {
  const [trust, setTrust] = useState(null)
  const [historyItems, setHistoryItems] = useState([])
  const [levelItems, setLevelItems] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const chartColors = {
    grid: 'var(--border)',
    text: 'var(--text-muted)',
    primary: 'var(--primary)',
    surface: 'var(--surface)',
    surfaceText: 'var(--text)',
    primarySoft: 'var(--primary-soft)',
    shadow: 'var(--shadow-raised)',
  }

  useEffect(() => {
    let active = true
    Promise.all([me(), history(), levels()])
      .then(([trustResult, historyResult, levelsResult]) => {
        if (!active) return
        setTrust(trustResult)
        setHistoryItems(historyResult)
        setLevelItems(levelsResult)
      })
      .catch((requestError) => {
        if (active) setError(requestError.message)
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
    }
  }, [])

  if (loading) {
    return (
      <div className="page trust-loading" role="status" aria-label="Loading your Trust Score">
        <SkeletonCard rows={3} />
        <SkeletonCard rows={4} />
      </div>
    )
  }

  return (
    <div className="page trust-page">
      <header className="page-header">
        <div>
          <p className="page-kicker">Your account standing</p>
          <h1>Trust Score</h1>
          <p>Understand how your activity contributes to your score.</p>
        </div>
      </header>

      {error && <Alert type="error">{error}</Alert>}
      {!error && trust && (
        <>
          <section className="card trust-overview">
            <div className="trust-overview-copy">
              <p className="eyebrow">Your current level</p>
              <TrustBadge score={trust.score} level={trust.level} size="small" />
              <p className="trust-explanation">
                {levelDescriptions[trust.level] || 'Your Trust Score reflects your activity on the platform.'}
              </p>
            </div>
            <TrustGauge score={trust.score} level={trust.level} />
            <div className="trust-reliability">
              <strong>Score reliability: {Math.round(trust.confidence * 100)}%</strong>
              <p>The score becomes more reliable as you use the platform and build activity history.</p>
              <span>Last updated {formatDate(trust.updatedAt)}</span>
            </div>
          </section>

          <section className="card trust-factors">
            <div className="card-heading">
              <div>
                <h2>How your score is made</h2>
                <p>Each factor contributes points toward your score.</p>
              </div>
            </div>
            <div className="trust-factor-list">
              {trust.factors.map((factor, index) => (
                <article className="trust-factor" key={factor.key}>
                  <div className="trust-factor-heading">
                    <strong>{factor.label}</strong>
                    <span>{factor.points.toFixed(1)} / {factor.weight}</span>
                  </div>
                  <div
                    className="trust-progress"
                    role="progressbar"
                    aria-label={`${factor.label} contribution`}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={Math.round(factor.value * 100)}
                  >
                    <span
                      style={{
                        '--factor-progress': Math.min(1, Math.max(0, factor.value)),
                        '--factor-index': index,
                      }}
                    />
                  </div>
                  <p>{factor.detail}</p>
                </article>
              ))}
            </div>
          </section>

          <section className="card trust-history">
            <div className="card-heading">
              <div>
                <h2>Score history</h2>
                <p>See how your Trust Score changes over time.</p>
              </div>
            </div>
            {historyItems.length <= 1 ? (
              <EmptyState title="Your score history starts here">
                As your score is recalculated through platform activity, changes will appear on this chart.
              </EmptyState>
            ) : (
              <div className="trust-chart">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={historyItems} margin={{ top: 12, right: 12, bottom: 8, left: 0 }}>
                    <CartesianGrid stroke={chartColors.grid} strokeDasharray="4 4" />
                    <XAxis
                      dataKey="createdAt"
                      tickFormatter={(value) => new Date(value).toLocaleDateString()}
                      tick={{ fill: chartColors.text, fontSize: 12 }}
                      minTickGap={24}
                    />
                    <YAxis
                      domain={[0, 100]}
                      ticks={[0, 20, 40, 60, 80, 100]}
                      tick={{ fill: chartColors.text, fontSize: 12 }}
                      width={36}
                    />
                    <Tooltip
                      labelFormatter={(value) => formatDate(value)}
                      formatter={(value) => [`${value} / 100`, 'Trust Score']}
                      cursor={{ fill: chartColors.primarySoft }}
                      contentStyle={{
                        borderColor: chartColors.grid,
                        borderRadius: 'var(--radius-control)',
                        color: chartColors.surfaceText,
                        backgroundColor: chartColors.surface,
                        boxShadow: chartColors.shadow,
                      }}
                      labelStyle={{ color: chartColors.text }}
                      itemStyle={{ color: chartColors.primary }}
                    />
                    <Line
                      type="monotone"
                      dataKey="score"
                      stroke={chartColors.primary}
                      strokeWidth={3}
                      dot={{ fill: chartColors.primary, r: 4, stroke: chartColors.surface }}
                      activeDot={{ r: 6 }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}
          </section>

          <section className="trust-bottom-grid">
            <article className="card trust-tips">
              <h2>How to improve your score</h2>
              <ul>
                <li>Complete your Transactions successfully.</li>
                <li><Link to="/profile">Add your phone number</Link> to your profile.</li>
                <li>Resolve disputes through the platform.</li>
                <li>Avoid payments that may be flagged for review.</li>
              </ul>
            </article>
            <article className="card trust-legend">
              <h2>Trust levels</h2>
              <div className="trust-legend-list">
                {levelItems.map((level) => (
                  <div className="trust-legend-row" key={level.name}>
                    <span className={`trust-legend-dot ${colorClasses[level.color] || ''}`} />
                    <strong>{level.name}</strong>
                    <span>{level.min}–{level.max}</span>
                  </div>
                ))}
              </div>
            </article>
          </section>
        </>
      )}
    </div>
  )
}

export default Trust
