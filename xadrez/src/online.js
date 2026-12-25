// Conversa com o servidor de salas. O canal em tempo real só avisa "mudou";
// o estado sempre vem do servidor. Se o canal cair, a consulta periódica assume.
import { API, KEY, REALTIME } from './config.js'

const hex = () => [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join('')
export const token = () => {
  let t = localStorage.getItem('xadrez.token')
  if (!t) localStorage.setItem('xadrez.token', (t = hex()))
  return t
}

export async function call(body) {
  let res
  try {
    res = await fetch(API, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(KEY && { apikey: KEY }) },
      body: JSON.stringify({ ...body, token: token() }),
      signal: AbortSignal.timeout(10000),
    })
  } catch {
    throw Object.assign(new Error('rede'), { retry: true })
  }
  const data = await res.json().catch(() => null)
  if (res.ok && data) return data
  throw Object.assign(new Error(data?.error || 'servidor'), { room: data?.room, retry: res.status >= 500 || !data })
}

/** Mantém `onRoom` atualizado. Devolve { refresh, stop }. */
export function watch(code, onRoom, onStatus) {
  let ws, beat, timer, stopped = false, live = false, running = false, again = false, backoff = 1000

  async function refresh() {
    if (stopped) return
    if (running) { again = true; return }
    running = true
    clearTimeout(timer)
    try {
      const room = await call({ op: 'get', code })
      if (!stopped) { onStatus(true); onRoom(room) }
    } catch (e) {
      if (!stopped && e.retry) onStatus(false)
    }
    running = false
    if (stopped) return
    if (again) { again = false; return refresh() }
    if (!document.hidden) timer = setTimeout(refresh, live ? 15000 : REALTIME ? 3000 : 700)
  }

  function connect() {
    if (stopped || !REALTIME || document.hidden) return
    const sock = (ws = new WebSocket(REALTIME))
    const topic = `realtime:sala-${code}`
    let ref = 0
    const send = (t, event, payload) =>
      sock.readyState === 1 && sock.send(JSON.stringify({ topic: t, event, payload, ref: String(++ref), join_ref: '1' }))
    sock.onopen = () => {
      send(topic, 'phx_join', { config: { broadcast: { self: false, ack: false }, presence: { key: '' }, postgres_changes: [], private: false } })
      beat = setInterval(() => send('phoenix', 'heartbeat', {}), 25000)
    }
    sock.onmessage = ({ data }) => {
      const m = JSON.parse(data)
      if (m.topic !== topic) return
      if (m.event === 'phx_reply' && m.payload.status === 'ok' && !live) { live = true; backoff = 1000; refresh() }
      if (m.event === 'broadcast') refresh()
      if (m.event === 'phx_error' || m.event === 'phx_close') sock.close()
    }
    sock.onclose = () => {
      if (sock !== ws) return
      ws = null
      live = false
      clearInterval(beat)
      if (!stopped) setTimeout(() => ws || connect(), (backoff = Math.min(backoff * 2, 30000)))
    }
  }

  // O iPhone congela o app em segundo plano: ao voltar, sincroniza na hora.
  function wake() {
    if (document.hidden) return clearTimeout(timer)
    refresh()
    if (!ws) connect()
  }
  document.addEventListener('visibilitychange', wake)
  addEventListener('online', wake)
  connect()
  refresh()
  return {
    refresh,
    stop() {
      stopped = true
      clearTimeout(timer)
      clearInterval(beat)
      document.removeEventListener('visibilitychange', wake)
      removeEventListener('online', wake)
      ws?.close()
    },
  }
}
