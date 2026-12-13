import { io } from 'socket.io-client'

let socket = null
let currentToken = null
let connected = false
const statusListeners = new Set()
const eventListeners = new Map()

function publishStatus(nextStatus) {
  connected = nextStatus
  statusListeners.forEach((listener) => listener(connected))
}

function attachEventListeners(target) {
  eventListeners.forEach((listeners, event) => {
    listeners.forEach((listener) => target.on(event, listener))
  })
}

export function connectSocket(token) {
  if (!token) {
    disconnectSocket()
    return null
  }
  if (socket && currentToken === token) {
    if (!socket.connected) socket.connect()
    return socket
  }

  if (socket) socket.disconnect()
  currentToken = token
  socket = io(window.location.origin, {
    path: '/socket.io',
    autoConnect: false,
    auth: { token },
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 5000,
  })
  socket.on('connect', () => publishStatus(true))
  socket.on('disconnect', () => publishStatus(false))
  socket.on('connect_error', () => publishStatus(false))
  attachEventListeners(socket)
  socket.connect()
  return socket
}

export function disconnectSocket() {
  if (socket) socket.disconnect()
  socket = null
  currentToken = null
  publishStatus(false)
}

export function onSocketStatus(listener) {
  statusListeners.add(listener)
  listener(connected)
  return () => statusListeners.delete(listener)
}

export function onSocketEvent(event, listener) {
  if (!eventListeners.has(event)) eventListeners.set(event, new Set())
  const listeners = eventListeners.get(event)
  listeners.add(listener)
  if (socket) socket.on(event, listener)

  return () => {
    listeners.delete(listener)
    if (socket) socket.off(event, listener)
    if (!listeners.size) eventListeners.delete(event)
  }
}

export function isSocketConnected() {
  return connected
}
