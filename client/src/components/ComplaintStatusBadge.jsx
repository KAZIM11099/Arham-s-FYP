const statusLabels = {
  pending: 'Pending',
  resolved: 'Upheld',
  rejected: 'Dismissed',
}

function ComplaintStatusBadge({ status }) {
  return (
    <span className={`status-badge complaint-status-${status}`}>
      {statusLabels[status] || status}
    </span>
  )
}

export default ComplaintStatusBadge
