import { useCallback, useEffect, useState } from 'react'
import Alert from '../../components/Alert'
import Button from '../../components/Button'
import Modal from '../../components/Modal'
import {
  getAiLabels,
  getAiModelEvents,
  getAiModels,
  getAiRetrainStatus,
  promoteAiModel,
  rollbackAiModel,
  startAiRetrain,
} from '../../services/admin'
import { formatDate } from '../../utils/format'
import { AdminLoadState, AdminPageHeader, AdminPanel } from './shared'

const modules = [
  ['ato', 'Account Takeover (ATO)'],
  ['scam_receiver', 'Scam Receiver'],
  ['collusion', 'Collusion'],
]

function metric(value) {
  return Number.isFinite(value) ? value.toFixed(3) : '—'
}

function rate(value) {
  return Number.isFinite(value) ? `${(value * 100).toFixed(2)}%` : '—'
}

function pair(active, candidate, formatter = metric) {
  if (!Number.isFinite(active) && !Number.isFinite(candidate)) return '—'
  return `${formatter(active)} / ${formatter(candidate)}`
}

function ModuleComparison({ label, comparison }) {
  const active = comparison?.active || {}
  const candidate = comparison?.candidate || {}
  const activeOriginal = active.original_test
  const candidateOriginal = candidate.original_test
  const activeShifted = active.shifted
  const candidateShifted = candidate.shifted
  const activeHoldout = active.admin_holdout
  const candidateHoldout = candidate.admin_holdout
  const holdoutRows = comparison?.admin_holdout_rows
  const holdoutNote = comparison?.admin_holdout_note
    || ((activeHoldout || candidateHoldout) && !Number.isInteger(holdoutRows)
      ? 'Sample count unavailable; treat as indicative only.'
      : null)

  return (
    <tr>
      <td>{label}{comparison?.retrained === false && <small className="admin-model-subtext">Copied from active · not enough labels</small>}</td>
      <td>{pair(activeOriginal?.pr_auc, candidateOriginal?.pr_auc)}</td>
      <td>{pair(activeShifted?.pr_auc, candidateShifted?.pr_auc)}</td>
      <td>{pair(
        activeOriginal?.threshold_metrics?.['0.30']?.false_positive_rate,
        candidateOriginal?.threshold_metrics?.['0.30']?.false_positive_rate,
        rate,
      )}<small className="admin-model-subtext">Shift: {pair(
        activeShifted?.threshold_metrics?.['0.30']?.false_positive_rate,
        candidateShifted?.threshold_metrics?.['0.30']?.false_positive_rate,
        rate,
      )}</small></td>
      <td>{pair(
        activeOriginal?.threshold_metrics?.['0.60']?.false_positive_rate,
        candidateOriginal?.threshold_metrics?.['0.60']?.false_positive_rate,
        rate,
      )}<small className="admin-model-subtext">Shift: {pair(
        activeShifted?.threshold_metrics?.['0.60']?.false_positive_rate,
        candidateShifted?.threshold_metrics?.['0.60']?.false_positive_rate,
        rate,
      )}</small></td>
      <td>
        {pair(activeHoldout?.pr_auc, candidateHoldout?.pr_auc)}
        {Number.isInteger(holdoutRows) && holdoutRows > 0 && (
          <small className="admin-model-subtext">n={holdoutRows}</small>
        )}
        {holdoutNote && <small className="admin-model-subtext">{holdoutNote}</small>}
      </td>
    </tr>
  )
}

function TrainingLabelCard({ label, data, includeSimulated, minimum, perClassMinimum }) {
  const admin = data?.admin || { fraud: 0, genuine: 0, total: 0 }
  const simulated = data?.simulated_demo || { fraud: 0, genuine: 0, total: 0 }
  const fraud = admin.fraud + (includeSimulated ? simulated.fraud : 0)
  const genuine = admin.genuine + (includeSimulated ? simulated.genuine : 0)
  const total = fraud + genuine
  const missingTotal = Math.max(0, minimum - total)
  const missingFraud = Math.max(0, perClassMinimum - fraud)
  const missingGenuine = Math.max(0, perClassMinimum - genuine)
  const progress = Math.min(100, Math.round((total / minimum) * 100))

  return (
    <section className="admin-model-label-card">
      <div className="admin-model-label-heading">
        <h3>{label}</h3>
        <strong>{total} / {minimum} labels</strong>
      </div>
      <div
        className="admin-model-progress"
        role="progressbar"
        aria-label={`${label} labels toward retraining minimum`}
        aria-valuemin="0"
        aria-valuemax="100"
        aria-valuenow={progress}
      >
        <span style={{ '--model-progress': progress / 100 }} />
      </div>
      <div className="admin-model-counts">
        <div>
          <strong>From admin decisions</strong>
          <span>{admin.genuine} genuine · {admin.fraud} fraud</span>
        </div>
        <div>
          <strong>Simulated demo labels</strong>
          <span>{simulated.genuine} genuine · {simulated.fraud} fraud</span>
        </div>
      </div>
      {(missingTotal > 0 || missingFraud > 0 || missingGenuine > 0) ? (
        <p className="admin-model-warning">
          More labels needed: {missingTotal} total, {missingFraud} fraud, {missingGenuine} genuine.
        </p>
      ) : (
        <p className="admin-model-ready">This module meets the current label minimum.</p>
      )}
    </section>
  )
}

function AdminModel() {
  const [pageData, setPageData] = useState(null)
  const [job, setJob] = useState({ state: 'idle' })
  const [includeSimulated, setIncludeSimulated] = useState(false)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [modalAction, setModalAction] = useState('')

  const fetchPageData = useCallback(() => Promise.all([
    getAiLabels(),
    getAiModels(),
    getAiRetrainStatus(),
    getAiModelEvents(),
  ]), [])

  const refreshPage = useCallback(async () => {
    try {
      const [labels, models, status, events] = await fetchPageData()
      setPageData({ labels, models, events: events.items || [] })
      setJob(status)
      setError('')
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setLoading(false)
    }
  }, [fetchPageData])

  useEffect(() => {
    let active = true
    fetchPageData()
      .then(([labels, models, status, events]) => {
        if (!active) return
        setPageData({ labels, models, events: events.items || [] })
        setJob(status)
      })
      .catch((requestError) => {
        if (active) setError(requestError.message)
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [fetchPageData])

  useEffect(() => {
    if (job.state !== 'running') return undefined
    const timer = window.setInterval(async () => {
      try {
        const status = await getAiRetrainStatus()
        setJob(status)
        if (status.state !== 'running') {
          const [models, events] = await Promise.all([getAiModels(), getAiModelEvents()])
          setPageData((current) => current && ({
            ...current,
            models,
            events: events.items || [],
          }))
        }
      } catch (requestError) {
        setError(requestError.message)
      }
    }, 3000)
    return () => window.clearInterval(timer)
  }, [job.state])

  const versions = pageData?.models?.versions || []
  const activeVersion = pageData?.models?.active
  const active = versions.find((version) => version.version === activeVersion)
  const candidate = [...versions]
    .filter((version) => version.status === 'candidate')
    .sort((left, right) => new Date(right.created_at) - new Date(left.created_at))[0]
  const comparison = job.version === candidate?.version
    ? job.metrics
    : candidate?.metrics
  const gate = job.version === candidate?.version ? job.gate : candidate?.gate
  const labels = pageData?.labels
  const threshold = labels?.thresholds || {}

  async function handleRetrain() {
    setBusy('retrain')
    setError('')
    try {
      const result = await startAiRetrain({ includeSimulated })
      setJob({ state: 'running', job_id: result.job_id })
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setBusy('')
    }
  }

  async function confirmVersionAction() {
    setBusy(modalAction)
    setError('')
    try {
      if (modalAction === 'promote') await promoteAiModel(candidate.version)
      else await rollbackAiModel()
      setModalAction('')
      await refreshPage()
    } catch (requestError) {
      setError(requestError.message)
      setModalAction('')
    } finally {
      setBusy('')
    }
  }

  return (
    <div className="admin-page">
      <AdminPageHeader
        eyebrow="Model lifecycle"
        title="AI Model"
        description="Review training labels, compare a candidate with the active model, and control model versions."
      />
      {error && <Alert type="error">{error}</Alert>}
      <AdminLoadState loading={loading} error="" empty={!pageData} emptyTitle="Model information unavailable">
        {pageData && (
          <>
            <AdminPanel title="Active model">
              <div className="admin-model-active">
                <div>
                  <span>Version</span>
                  <strong>{activeVersion || 'Unavailable'}</strong>
                </div>
                <div>
                  <span>Trained</span>
                  <strong>{active?.created_at ? formatDate(active.created_at) : 'Unavailable'}</strong>
                </div>
                <span className="admin-model-status admin-model-status-active">Active</span>
              </div>
            </AdminPanel>

            <AdminPanel title="Training labels">
              <div className="admin-model-label-grid">
                {modules.map(([module, label]) => (
                  <TrainingLabelCard
                    key={module}
                    label={label}
                    data={labels?.modules?.[module]}
                    includeSimulated={includeSimulated}
                    minimum={threshold.minimum || 20}
                    perClassMinimum={threshold.perClassMinimum || 5}
                  />
                ))}
              </div>
              <label className="admin-model-checkbox">
                <input
                  type="checkbox"
                  checked={includeSimulated}
                  onChange={(event) => setIncludeSimulated(event.target.checked)}
                />
                <span>Include simulated demo labels (demo only)</span>
              </label>
              <p className="admin-model-note">
                Admin decisions are the human-reviewed labels. Simulated demo labels are separate and included only when this box is selected.
              </p>
              <div className="admin-model-actions">
                <Button
                  disabled={job.state === 'running' || busy !== ''}
                  onClick={handleRetrain}
                >
                  {job.state === 'running' ? 'Training candidate…' : 'Retrain candidate model'}
                </Button>
                {job.state === 'running' && <span>Job {job.job_id} is running; the active model remains in service.</span>}
              </div>
            </AdminPanel>

            {job.state !== 'idle' && (
              <AdminPanel title="Retraining job">
                <p className={`admin-model-job admin-model-job-${job.state}`}>
                  Status: <strong>{job.state}</strong>
                  {job.version && ` · Candidate ${job.version}`}
                  {job.report_path && ` · Report ${job.report_path}`}
                </p>
                {job.error && <p className="admin-model-warning">{job.error}</p>}
              </AdminPanel>
            )}

            <AdminPanel title="Candidate versus active">
              {candidate ? (
                <>
                  <p className="admin-model-note">
                    Candidate {candidate.version} compared with active {activeVersion}. Paired values are shown as active / candidate.
                  </p>
                  <div className="admin-table-wrap admin-model-comparison-wrap">
                    <table className="admin-table admin-model-comparison">
                      <thead>
                        <tr>
                          <th>Fraud type</th>
                          <th>Test PR-AUC</th>
                          <th>Shift PR-AUC</th>
                          <th>FPR @ 0.30</th>
                          <th>FPR @ 0.60</th>
                          <th>Admin holdout PR-AUC</th>
                        </tr>
                      </thead>
                      <tbody>
                        {modules.map(([module, label]) => (
                          <ModuleComparison
                            key={module}
                            label={label}
                            comparison={comparison?.[module] || candidate.metrics?.[module]}
                          />
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <div className={`admin-model-gate ${gate?.eligible ? 'admin-model-gate-eligible' : 'admin-model-gate-ineligible'}`}>
                    <strong>{gate?.eligible ? 'Eligible to promote' : 'Not eligible'}</strong>
                    {!gate && <span>Gate details are not available.</span>}
                    {!!gate?.reasons?.length && (
                      <ul>{gate.reasons.map((reason) => <li key={reason}>{reason}</li>)}</ul>
                    )}
                    {!!gate?.improvements?.length && (
                      <ul>{gate.improvements.map((improvement) => <li key={improvement}>{improvement}</li>)}</ul>
                    )}
                  </div>
                  {candidate.status === 'candidate' && gate?.eligible && (
                    <Button disabled={busy !== '' || job.state === 'running'} onClick={() => setModalAction('promote')}>
                      Promote candidate
                    </Button>
                  )}
                </>
              ) : (
                <p className="admin-panel-empty">No candidate model is available. Start a retraining job after reviewing the labels.</p>
              )}
            </AdminPanel>

            {active?.parent && (
              <AdminPanel title="Rollback">
                <p className="admin-model-note">Previous version {active.parent} is available.</p>
                <Button
                  variant="secondary"
                  disabled={busy !== ''}
                  onClick={() => setModalAction('rollback')}
                >
                  Rollback to previous version
                </Button>
              </AdminPanel>
            )}

            <AdminPanel title="Version history">
              <div className="admin-model-history">
                {[...versions].reverse().map((version) => (
                  <div className="admin-model-history-row" key={version.version}>
                    <strong>{version.version}</strong>
                    <span className={`admin-model-status admin-model-status-${version.status}`}>{version.status}</span>
                    <span>{version.created_at ? formatDate(version.created_at) : 'Date unavailable'}</span>
                    {version.parent && <span>Parent {version.parent}</span>}
                  </div>
                ))}
              </div>
            </AdminPanel>

            <AdminPanel title="Recent model audit events">
              {pageData.events.length ? (
                <div className="admin-model-history">
                  {pageData.events.map((event, index) => (
                    <div className="admin-model-history-row" key={`${event.action}-${event.createdAt}-${index}`}>
                      <strong>{event.action}</strong>
                      <span>{event.adminName}</span>
                      <span>{event.version || event.details?.jobId || 'Version pending'}</span>
                      <span>{formatDate(event.createdAt)}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="admin-panel-empty">No model lifecycle actions have been recorded.</p>
              )}
            </AdminPanel>

            <p className="admin-model-permanent-note">
              AI is trained on simulated data plus admin decisions. Results show the learning loop works, not real-world accuracy.
            </p>
          </>
        )}
      </AdminLoadState>

      <Modal
        isOpen={Boolean(modalAction)}
        title={modalAction === 'promote' ? 'Promote this candidate model?' : 'Roll back the active model?'}
        onClose={() => { if (!busy) setModalAction('') }}
        footer={(
          <>
            <Button variant="secondary" disabled={busy !== ''} onClick={() => setModalAction('')}>Cancel</Button>
            <Button disabled={busy !== ''} onClick={confirmVersionAction}>
              {busy ? 'Saving…' : modalAction === 'promote' ? 'Confirm promotion' : 'Confirm rollback'}
            </Button>
          </>
        )}
      >
        <p>
          {modalAction === 'promote'
            ? 'This changes how every new payment is scored. You can roll back.'
            : 'This restores the previous model version. New payments will use that version.'}
        </p>
      </Modal>
    </div>
  )
}

export default AdminModel
