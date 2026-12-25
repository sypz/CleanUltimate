// Salas online. O servidor é a autoridade: valida cada lance e controla o relógio.
// store: { create(code, room) -> bool, load(code) -> {room, version} | null, save(code, room, version) -> bool }
import { apply, checkFlag, newGame, other } from './core.js'

const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
const fail = (status, error) => ({ status, body: { error } })
const cleanName = n => (typeof n === 'string' ? n : '').replace(/[\p{Cc}\p{Cf}]/gu, '').trim().slice(0, 20) || 'Jogador'
const validToken = t => typeof t === 'string' && /^[a-f0-9]{32}$/.test(t)

function randomBytes(n) {
  return crypto.getRandomValues(new Uint8Array(n))
}
function makeCode() {
  let s = ''
  while (s.length < 6) for (const b of randomBytes(8)) if (b < 248 && s.length < 6) s += ALPHABET[b % 31]
  return s
}

function parseTc(tc) {
  if (tc === null) return null
  const { base, inc } = tc || {}
  if (!Number.isInteger(base) || !Number.isInteger(inc) || base < 60e3 || base > 180 * 60e3 || inc < 0 || inc > 60e3) {
    throw new Error('relogio')
  }
  return { base, inc }
}

const seat = (room, token) => ['w', 'b'].find(c => room.players[c]?.token === token) || null

function view(room, version, token, now) {
  const { players, ...rest } = room
  const names = { w: players.w?.name ?? null, b: players.b?.name ?? null }
  return { ...rest, names, you: seat(room, token), version, now }
}

function joinRoom(room, { token, name }) {
  if (seat(room, token)) return room
  if (room.status !== 'waiting') return room // sala cheia: entra como espectador
  return { ...room, status: 'ready', players: { ...room.players, [other(room.host)]: { token, name: cleanName(name) } } }
}

function act(room, { token, action, game: gameNo }, now) {
  const you = seat(room, token)
  if (!you) throw new Error('espectador')
  if (action?.type === 'start') {
    if (room.status === 'playing') return room
    if (room.status !== 'ready' || you !== room.host) throw new Error('acao')
    return { ...room, status: 'playing', game: newGame(room.tc, now) }
  }
  if (!room.game) throw new Error('acao')
  if (gameNo !== room.no) throw new Error('desatualizado')

  if (action?.type === 'rematch') {
    if (room.game.status !== 'over') throw new Error('acao')
    const rematch = { ...room.rematch, [you]: true }
    if (!rematch.w || !rematch.b) return { ...room, rematch }
    return {
      ...room,
      no: room.no + 1,
      host: other(room.host),
      players: { w: room.players.b, b: room.players.w },
      score: { w: room.score.b, b: room.score.w },
      rematch: { w: false, b: false },
      game: newGame(room.tc, now),
    }
  }
  if (action?.type === 'move') {
    // Reenvio do mesmo lance depois de queda de conexão: já está feito.
    if (room.game.moves[action.ply] === action.move && action.ply % 2 === (you === 'w' ? 0 : 1)) return room
    if (action.ply !== room.game.moves.length) throw new Error('desatualizado')
  }
  return withGame(room, apply(room.game, you, action, now))
}

function withGame(room, game) {
  if (game === room.game) return room
  const next = { ...room, game }
  if (game.status === 'over' && room.game.status !== 'over') {
    const w = game.result.winner
    next.score = {
      w: room.score.w + (w === 'w' ? 1 : w ? 0 : 0.5),
      b: room.score.b + (w === 'b' ? 1 : w ? 0 : 0.5),
    }
  }
  return next
}

export async function handle(req, store, now = Date.now) {
  if (!req || typeof req !== 'object') return fail(400, 'pedido')
  const { op, token } = req
  if (!validToken(token)) return fail(400, 'pedido')

  if (op === 'create') {
    let tc
    try { tc = parseTc(req.tc) } catch { return fail(400, 'relogio') }
    const host = ['w', 'b'].includes(req.color) ? req.color : randomBytes(1)[0] & 1 ? 'w' : 'b'
    const room = {
      host, tc, no: 1, status: 'waiting', game: null,
      players: { w: null, b: null, [host]: { token, name: cleanName(req.name) } },
      score: { w: 0, b: 0 }, rematch: { w: false, b: false },
    }
    for (let i = 0; i < 5; i++) {
      const code = makeCode()
      if (await store.create(code, { ...room, code })) return { status: 200, body: view({ ...room, code }, 1, token, now()) }
    }
    return fail(503, 'ocupado')
  }

  const code = typeof req.code === 'string' ? req.code.toUpperCase() : ''
  if (!/^[A-Z2-9]{6}$/.test(code)) return fail(404, 'sala')

  // Gravação condicionada à versão: dois pedidos ao mesmo tempo nunca se atropelam.
  for (let i = 0; i < 6; i++) {
    const row = await store.load(code)
    if (!row) return fail(404, 'sala')
    const t = now()
    let room = row.room
    let error = null
    try {
      if (op === 'join') room = joinRoom(room, req)
      else if (op === 'act') room = act(room, req, t)
      else if (op !== 'get') return fail(400, 'pedido')
    } catch (e) {
      error = e.message
    }
    if (!error && room.game) room = withGame(room, checkFlag(room.game, t))
    if (error) return { status: 409, body: { error, room: view(row.room, row.version, token, t) } }
    if (room === row.room) return { status: 200, body: view(room, row.version, token, t) }
    if (await store.save(code, room, row.version)) {
      return { status: 200, changed: true, body: view(room, row.version + 1, token, t) }
    }
  }
  return fail(503, 'ocupado')
}
