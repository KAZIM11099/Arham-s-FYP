import { useSocketStatus } from '../hooks/useSocket'

function LiveIndicator() {
  const connected = useSocketStatus()
  return (
    <span
      className={`live-indicator ${connected ? 'live-indicator-online' : ''}`}
      title={connected ? 'Live updates connected' : 'Updates will refresh automatically'}
      aria-label={connected ? 'Live' : 'Offline, updates will refresh automatically'}
      role="status"
    >
      <span className="live-indicator-dot" aria-hidden="true" />
      {connected ? 'Live' : 'Offline'}
    </span>
  )
}

export default LiveIndicator
