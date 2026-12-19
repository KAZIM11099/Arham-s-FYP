import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import Alert from './Alert'
import { list, markAllRead, markRead } from '../services/notifications'
import { formatDate } from '../utils/format'
import { useSocket, useSocketStatus } from '../hooks/useSocket'
import { useToast } from '../context/useToast'
import Icon from './Icon'

function NotificationBell() {
  const [open, setOpen] = useState(false)
  const [items, setItems] = useState([])
  const [unreadCount, setUnreadCount] = useState(0)
  const [error, setError] = useState('')
  const [markingAll, setMarkingAll] = useState(false)
  const [notificationPulse, setNotificationPulse] = useState(0)
  const navigate = useNavigate()
  const socketConnected = useSocketStatus()
  const { showToast } = useToast()

  useEffect(() => {
    let active = true
    async function refreshNotifications() {
      try {
        const result = await list({ page: 1, limit: 10 })
        if (active) {
          setItems(result.items)
          setUnreadCount(result.unreadCount)
          setError('')
        }
      } catch (requestError) {
        if (active) setError(requestError.message)
      }
    }

    refreshNotifications()
    const timer = window.setInterval(refreshNotifications, socketConnected ? 60000 : 30000)
    return () => {
      active = false
      window.clearInterval(timer)
    }
  }, [open, socketConnected])

  useSocket('notification:new', (notification) => {
    const item = {
      ...notification,
      _id: notification.id,
      read: false,
    }
    setItems((current) => [
      item,
      ...current.filter((existing) => existing._id !== item._id),
    ].slice(0, 10))
    setUnreadCount((current) => current + 1)
    setNotificationPulse((current) => current + 1)
    showToast({
      title: notification.title,
      message: notification.message,
      href: notification.transactionId
        ? `/transactions/${notification.transactionId}`
        : undefined,
    })
  })

  async function openNotification(notification) {
    try {
      if (!notification.read) {
        await markRead(notification._id)
        setItems((current) => current.map((item) => (
          item._id === notification._id ? { ...item, read: true } : item
        )))
        setUnreadCount((current) => Math.max(0, current - 1))
      }
      setOpen(false)
      if (notification.transactionId) {
        navigate(`/transactions/${notification.transactionId}`)
      }
    } catch (requestError) {
      setError(requestError.message)
    }
  }

  async function handleMarkAllRead() {
    setMarkingAll(true)
    try {
      await markAllRead()
      setItems((current) => current.map((item) => ({ ...item, read: true })))
      setUnreadCount(0)
      setError('')
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setMarkingAll(false)
    }
  }

  return (
    <div className="notification-area">
      <button
        className={[
          'notification-toggle',
          notificationPulse > 0 ? 'notification-bell-has-new' : '',
          notificationPulse % 2 === 0 ? 'notification-bell-pulse-a' : 'notification-bell-pulse-b',
        ].filter(Boolean).join(' ')}
        type="button"
        aria-label={`Notifications${unreadCount ? `, ${unreadCount} unread` : ''}`}
        aria-expanded={open}
        aria-controls={open ? 'notification-panel' : undefined}
        onClick={() => setOpen((current) => !current)}
      >
        <Icon name="bell" size={20} />
        {unreadCount > 0 && (
          <span
            className={`notification-count notification-count-pulse-${notificationPulse % 2}`}
          >
            {unreadCount}
          </span>
        )}
      </button>
      {open && (
        <section className="notification-panel" id="notification-panel" aria-label="Notifications">
          <div className="notification-panel-heading">
            <h2>Notifications</h2>
            {unreadCount > 0 && (
              <button
                type="button"
                className="notification-mark-all"
                disabled={markingAll}
                onClick={handleMarkAllRead}
              >
                {markingAll ? 'Saving…' : 'Mark all read'}
              </button>
            )}
          </div>
          {error && <Alert type="error">{error}</Alert>}
          {items.length === 0 ? (
            <p className="notification-empty">You’re all caught up.</p>
          ) : (
            <ul className="notification-list">
              {items.map((item) => (
                <li key={item._id}>
                  <button
                    className={`notification-item ${item.read ? '' : 'notification-unread'}`}
                    type="button"
                    onClick={() => openNotification(item)}
                  >
                    <strong>{item.title}</strong>
                    <span>{item.message}</span>
                    <time dateTime={item.createdAt}>{formatDate(item.createdAt)}</time>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  )
}

export default NotificationBell
