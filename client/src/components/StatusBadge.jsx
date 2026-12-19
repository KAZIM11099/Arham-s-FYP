const statusLabels = {
  pending: 'Pending',
  awaiting_verification: 'Awaiting verification',
  on_hold: 'On hold',
  approved: 'Approved',
  completed: 'Completed',
  rejected: 'Rejected',
  blocked: 'Blocked',
}

function StatusBadge({ status }) {
  const label = statusLabels[status] || status || 'Unknown'
  const statusClass = (status || 'unknown').toLowerCase().replaceAll('_', '-')

  return (
    <span className={`status-badge status-${statusClass}`}>
      <span className="status-badge-dot" aria-hidden="true" />
      <span>{label}</span>
    </span>
  )
}

export default StatusBadge
