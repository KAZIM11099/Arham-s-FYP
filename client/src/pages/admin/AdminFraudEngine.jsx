import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts'
import { getFraudConfig } from '../../services/admin'
import { AdminLoadState, AdminPageHeader, AdminPanel } from './shared'

const moduleLabels = {
  ato: 'Account Takeover (ATO)',
  scam_receiver: 'Scam Receiver',
  collusion: 'Collusion',
}
const ruleLabels = {
  ato: 'Account Takeover (ATO)',
  scamReceiver: 'Scam Receiver',
  collusion: 'Collusion',
}

function readableKey(key) {
  return key
    .replace(/([A-Z])/g, ' $1')
    .replace(/^./, (letter) => letter.toUpperCase())
    .trim()
}

function RuleTable({ rules }) {
  return (
    <div className="admin-rule-table-wrap">
      <table className="admin-table admin-rule-table">
        <thead><tr><th>Rule</th><th>Trigger threshold</th><th>Points</th></tr></thead>
        <tbody>
          {Object.entries(rules).flatMap(([key, value]) => {
            if (key !== 'points') {
              return [(
                <tr key={`threshold-${key}`}>
                  <td>{readableKey(key)}</td>
                  <td>{String(value)}</td>
                  <td>—</td>
                </tr>
              )]
            }
            return Object.entries(value).map(([pointName, points]) => (
              <tr key={`point-${pointName}`}>
                <td>{readableKey(pointName)}</td>
                <td>Signal active</td>
                <td>{Number(points).toFixed(2)}</td>
              </tr>
            ))
          })}
        </tbody>
      </table>
    </div>
  )
}

function formatMetric(value) {
  return Number.isFinite(value) ? value.toFixed(3) : '—'
}

function FeatureImportance({ importances }) {
  const rows = Object.entries(importances || {})
    .map(([feature, importance]) => ({
      feature: feature.replaceAll('_', ' '),
      importance,
    }))
    .sort((left, right) => left.importance - right.importance)

  if (!rows.length) {
    return <p className="admin-panel-empty">Feature importance is unavailable.</p>
  }

  return (
    <div className="admin-chart admin-chart-importance">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={rows} layout="vertical" margin={{ left: 8, right: 12 }}>
          <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" horizontal={false} />
          <XAxis type="number" domain={[0, 1]} tick={{ fill: 'var(--text-muted)', fontSize: 10 }} tickLine={false} axisLine={{ stroke: 'var(--border)' }} />
          <YAxis type="category" dataKey="feature" width={142} tick={{ fill: 'var(--text-muted)', fontSize: 10 }} tickLine={false} axisLine={false} />
          <Tooltip formatter={(value) => Number(value).toFixed(3)} contentStyle={{ color: 'var(--text)', background: 'var(--surface)', borderColor: 'var(--border)', borderRadius: '12px' }} labelStyle={{ color: 'var(--text)' }} />
          <Bar dataKey="importance" name="Importance" fill="var(--info)" radius={[0, 5, 5, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}

function AdminFraudEngine() {
  const [config, setConfig] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const modelMetrics = config?.modelMetrics
  const aiStatus = !config?.ai?.enabled
    ? 'Disabled'
    : config.ai.reachable
      ? 'Connected'
      : 'Not connected'

  useEffect(() => {
    let active = true
    getFraudConfig()
      .then((response) => { if (active) setConfig(response) })
      .catch((requestError) => { if (active) setError(requestError.message) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [])

  return (
    <div className="admin-page">
      <AdminPageHeader eyebrow="Risk configuration" title="Fraud Engine" description="Read-only view of the current rule thresholds, signal points, and AI integration status." />
      <AdminLoadState loading={loading} error={error} empty={!config} emptyTitle="Fraud configuration unavailable">
        {config && (
          <>
          <AdminPanel title="Decision thresholds">
            <div className="admin-threshold-labels">
              <span>Approve · &lt; {(config.thresholds.otp * 100).toFixed(0)}%</span>
              <span>OTP · {(config.thresholds.otp * 100).toFixed(0)}–&lt;{(config.thresholds.hold * 100).toFixed(0)}%</span>
              <span>Hold · {(config.thresholds.hold * 100).toFixed(0)}–{(config.thresholds.block * 100).toFixed(0)}%</span>
              <span>Block · &gt; {(config.thresholds.block * 100).toFixed(0)}%</span>
            </div>
            <div className="admin-threshold-scale" aria-label="Fraud decision risk scale">
              <span className="threshold-band threshold-approve" />
              <span className="threshold-band threshold-otp" />
              <span className="threshold-band threshold-hold" />
              <span className="threshold-band threshold-block" />
              <i style={{ left: `${config.thresholds.otp * 100}%` }} />
              <i style={{ left: `${config.thresholds.hold * 100}%` }} />
              <i style={{ left: `${config.thresholds.block * 100}%` }} />
            </div>
            <div className="admin-scale-markers"><span>0</span><span>0.30</span><span>0.60</span><span>0.85</span><span>1.00</span></div>
          </AdminPanel>
          <AdminPanel title="How the final risk is decided">
            <p className="admin-fraud-policy-description">
              {config.fraudPolicy?.description}
            </p>
            <div className="admin-policy-grid">
              {Object.entries(moduleLabels).map(([key, label]) => (
                <div className="admin-policy-row" key={key}>
                  <strong>{label}</strong>
                  <span><b>Final</b> = max(<i>rules risk</i>, <i>AI risk</i>)</span>
                </div>
              ))}
            </div>
            <dl className="admin-config-list admin-policy-values">
              <div><dt>AI-alone cap</dt><dd>{Number(config.fraudPolicy?.aiAloneCap).toFixed(2)}</dd></div>
              <div><dt>Rule agreement for a block</dt><dd>{Number(config.fraudPolicy?.ruleAgreementRisk).toFixed(2)}</dd></div>
            </dl>
            <p className="admin-simulated-note">
              AI alone can send a payment to admin review (hold) but never block; a block needs the rules to agree (rules risk at least 0.60).
            </p>
          </AdminPanel>
          <div className="admin-rule-grid">
            {Object.entries(config.rules).map(([key, rules]) => (
              <AdminPanel title={ruleLabels[key] || key} key={key}>
                <RuleTable rules={rules} />
              </AdminPanel>
            ))}
          </div>
          <div className="admin-detail-grid">
            <AdminPanel title="AI service status">
              <div className={`admin-ai-status ${config.ai.reachable && config.ai.enabled ? 'admin-ai-connected' : ''}`}>
                <span className="admin-status-light" />
                <div>
                  <strong>AI service: {aiStatus}</strong>
                  <span>{config.ai.enabled
                    ? (config.ai.reachable ? 'The calibrated models are available to score Transactions.' : 'Rule-based risk scoring remains active.')
                    : 'AI scoring is disabled; rule-based risk scoring remains active.'}</span>
                </div>
              </div>
              <dl className="admin-config-list">
                <div><dt>Integration enabled</dt><dd>{config.ai.enabled ? 'Yes' : 'No'}</dd></div>
                <div><dt>Model version</dt><dd>{config.ai.modelVersion || 'Unavailable'}</dd></div>
                <div><dt>Trained</dt><dd>{config.ai.trainedAt ? new Date(config.ai.trainedAt).toLocaleString() : 'Unavailable'}</dd></div>
              </dl>
              <Link className="admin-model-link" to="/admin/model">Review training labels and model versions</Link>
            </AdminPanel>
            <AdminPanel title="Model evaluation" className="admin-detail-wide">
              {modelMetrics?.metrics ? (
                <div className="admin-table-wrap admin-model-metrics-wrap">
                  <table className="admin-table admin-model-metrics">
                    <thead>
                      <tr>
                        <th>Fraud type</th>
                        <th>Test PR-AUC</th>
                        <th>Test F1</th>
                        <th>Shift PR-AUC</th>
                        <th>Shift F1</th>
                        <th>FPR @ 0.30</th>
                        <th>FPR @ 0.60</th>
                      </tr>
                    </thead>
                    <tbody>
                      {Object.entries(moduleLabels).map(([key, label]) => {
                        const rf = modelMetrics.metrics[key]?.calibrated_rf
                        const operational = modelMetrics.operational_impact?.by_module?.[key]
                        return (
                          <tr key={key}>
                            <td>{label}</td>
                            <td>{formatMetric(rf?.test?.pr_auc)}</td>
                            <td>{formatMetric(rf?.test?.f1_at_0_5)}</td>
                            <td>{formatMetric(rf?.shifted?.pr_auc)}</td>
                            <td>{formatMetric(rf?.shifted?.f1_at_0_5)}</td>
                            <td>{operational ? `${(operational['fpr_at_0.30'] * 100).toFixed(2)}%` : '—'}</td>
                            <td>{operational ? `${(operational['fpr_at_0.60'] * 100).toFixed(2)}%` : '—'}</td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="admin-panel-empty">Model metrics are unavailable while the AI service is not connected.</p>
              )}
              <p className="admin-simulated-note">
                Trained on simulated data: results show the pipeline works, not real-world accuracy.
              </p>
            </AdminPanel>
          </div>
          {modelMetrics?.importances && (
            <div className="admin-rule-grid">
              {Object.entries(moduleLabels).map(([key, label]) => (
                <AdminPanel title={`${label} feature importance`} key={key}>
                  <FeatureImportance
                    importances={modelMetrics.importances[key]}
                  />
                </AdminPanel>
              ))}
            </div>
          )}
          </>
        )}
      </AdminLoadState>
    </div>
  )
}

export default AdminFraudEngine
