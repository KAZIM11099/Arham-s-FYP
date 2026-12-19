const statusLabels = {
  pending: 'Pending',
  resolved: 'Upheld',
  rejected: 'Dismissed',
}

function ComplaintStatusBadge({ status }) {
  return (
    <span className={`status-badge complaint-status-${status}`}>
      <span className="status-badge-dot" aria-hidden="true" />
      <span>{statusLabels[status] || status}</span>
    </span>
  )
}

export default ComplaintStatusBadge
