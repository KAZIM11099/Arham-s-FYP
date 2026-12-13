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

  return <span className={`status-badge status-${statusClass}`}>{label}</span>
}

export default StatusBadge
