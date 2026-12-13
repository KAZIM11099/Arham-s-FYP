import { useEffect, useRef, useState } from 'react'
import { isSocketConnected, onSocketEvent, onSocketStatus } from '../services/socket'

export function useSocket(event, handler) {
  const handlerRef = useRef(handler)

  useEffect(() => {
    handlerRef.current = handler
  }, [handler])

  useEffect(() => {
    if (!event) return undefined
    return onSocketEvent(event, (...args) => handlerRef.current?.(...args))
  }, [event])
}

export function useSocketStatus() {
  const [connected, setConnected] = useState(isSocketConnected)

  useEffect(() => onSocketStatus(setConnected), [])

  return connected
}
