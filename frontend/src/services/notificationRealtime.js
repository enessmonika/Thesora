import { API_BASE_URL, AUTH_EXPIRED_EVENT, getAuthToken } from './api.js'

export const NOTIFICATIONS_UPDATED_EVENT = 'thesora:notifications-updated'

let socket = null
let reconnectTimer = null
let reconnectAttempt = 0
let manualClose = false
let started = false
let lastToken = null

function wsBaseUrl() {
  const base = (API_BASE_URL || window.location.origin).replace(/\/+$/, '')
  if (base.startsWith('https://')) return `wss://${base.slice('https://'.length)}`
  if (base.startsWith('http://')) return `ws://${base.slice('http://'.length)}`
  // relative/unknown
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
  return `${proto}//${window.location.host}`
}

function emitUpdate(detail = {}) {
  try {
    window.dispatchEvent(new CustomEvent(NOTIFICATIONS_UPDATED_EVENT, { detail }))
  } catch {
    // ignore
  }
}

function clearReconnect() {
  if (reconnectTimer) {
    clearTimeout(reconnectTimer)
    reconnectTimer = null
  }
}

function scheduleReconnect() {
  if (!started) return
  const token = getAuthToken()
  if (!token) return
  clearReconnect()
  const delay = Math.min(1000 * (2 ** Math.min(reconnectAttempt, 4)), 15000) // 1s..15s
  reconnectAttempt += 1
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null
    connect()
  }, delay)
}

function closeSocket() {
  clearReconnect()
  if (socket) {
    try {
      socket.onopen = null
      socket.onmessage = null
      socket.onclose = null
      socket.onerror = null
      socket.close()
    } catch {
      // ignore
    }
    socket = null
  }
}

function connect() {
  if (!started) return
  const token = getAuthToken()
  if (!token) {
    closeSocket()
    return
  }
  // already connected/connecting for same token
  if (socket && (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING) && lastToken === token) {
    return
  }

  closeSocket()
  lastToken = token
  manualClose = false

  let url
  try {
    url = `${wsBaseUrl()}/api/notifications/ws?token=${encodeURIComponent(token)}`
  } catch {
    scheduleReconnect()
    return
  }

  let ws
  try {
    ws = new WebSocket(url)
  } catch {
    scheduleReconnect()
    return
  }
  socket = ws

  ws.onopen = () => {
    if (socket !== ws) return
    reconnectAttempt = 0
  }

  ws.onmessage = (event) => {
    if (socket !== ws) return
    let data = null
    try {
      data = JSON.parse(event.data)
    } catch {
      return
    }
    const type = data?.type
    if (type === 'notification.new' || type === 'notification.read' || type === 'notification.snapshot') {
      // Snapshot/new/read => minta UI refetch dari REST (source of truth, anti-duplikat).
      emitUpdate({ type, payload: data })
    }
  }

  ws.onerror = () => {
    // onclose akan menangani reconnect
  }

  ws.onclose = (evt) => {
    if (socket === ws) socket = null
    if (manualClose || !started) return
    // 4401 = auth invalid; biarkan mekanisme 401/expiry normal yang membersihkan sesi.
    if (evt && evt.code === 4401) return
    scheduleReconnect()
  }
}

export function startNotificationRealtime() {
  started = true
  connect()
}

export function stopNotificationRealtime() {
  started = false
  manualClose = true
  lastToken = null
  closeSocket()
}

export function restartNotificationRealtime() {
  if (!started) {
    startNotificationRealtime()
    return
  }
  connect()
}

// Sinkron saat tab kembali aktif / jaringan pulih.
function handleVisibilityOrFocus() {
  if (!started) return
  const token = getAuthToken()
  if (!token) return
  if (!socket || socket.readyState === WebSocket.CLOSED || socket.readyState === WebSocket.CLOSING) {
    connect()
    return
  }
  // Saat kembali aktif, paksa refetch agar tidak ada yang terlewat.
  emitUpdate({ type: 'visibility' })
}

function handleOnline() {
  if (!started) return
  if (!socket || socket.readyState !== WebSocket.OPEN) connect()
  else emitUpdate({ type: 'online' })
}

function handleAuthExpired() {
  stopNotificationRealtime()
}

let listenersBound = false
export function bindNotificationRealtimeLifecycle() {
  if (listenersBound || typeof window === 'undefined') return
  listenersBound = true
  window.addEventListener('focus', handleVisibilityOrFocus)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') handleVisibilityOrFocus()
  })
  window.addEventListener('online', handleOnline)
  window.addEventListener(AUTH_EXPIRED_EVENT, handleAuthExpired)
}
