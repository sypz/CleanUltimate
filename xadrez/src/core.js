// Regras da partida (Leis do Xadrez da FIDE). Usado igual no servidor e no celular.
// chess.js cuida do movimento das peças; aqui ficam fim de jogo, empates e relógio.
import { Chess } from 'chess.js'

const LAN = /^[a-h][1-8][a-h][1-8][qrbn]?$/
export const other = c => (c === 'w' ? 'b' : 'w')
const keyOf = fen => fen.split(' ').slice(0, 4).join(' ')

// Linha de jogo em cache: evita refazer a partida inteira a cada consulta.
let line
function reset() {
  const chess = new Chess()
  const fen = chess.fen()
  line = { chess, moves: [], entries: [{ fen, check: false }], counts: new Map([[keyOf(fen), 1]]) }
}
reset()

/** Posição após `moves` (LAN: e2e4, e7e8q). Lança erro se algum lance for ilegal. */
export function at(moves) {
  if (line.moves.length > moves.length || line.moves.some((m, i) => m !== moves[i])) reset()
  for (let i = line.moves.length; i < moves.length; i++) {
    const lan = moves[i]
    if (typeof lan !== 'string' || !LAN.test(lan)) throw new Error('ilegal')
    const m = line.chess.move({ from: lan.slice(0, 2), to: lan.slice(2, 4), promotion: lan[4] })
    if (m.lan !== lan) {
      line.chess.undo()
      throw new Error('ilegal')
    }
    const fen = line.chess.fen()
    const key = keyOf(fen)
    line.counts.set(key, (line.counts.get(key) || 0) + 1)
    line.moves.push(lan)
    line.entries.push({
      fen, san: m.san, from: m.from, to: m.to, captured: m.captured, check: line.chess.inCheck(),
    })
  }
  return line
}

export const turnOf = moves => (moves.length % 2 ? 'b' : 'w')

/** `color` ainda poderia dar mate por alguma sequência legal? (art. 5.2.2 e 6.9) */
export function canMate(chess, color) {
  const own = [], opp = [], bishops = new Set()
  chess.board().forEach((row, r) => row.forEach((p, f) => {
    if (!p || p.type === 'k') return
    ;(p.color === color ? own : opp).push(p.type)
    if (p.type === 'b') bishops.add((r + f) % 2)
  }))
  if (!own.length) return false
  if (own.some(t => 'prq'.includes(t))) return true
  if (own.includes('n')) return own.length > 1 || opp.some(t => t !== 'q')
  return bishops.size > 1 || opp.some(t => t === 'p' || t === 'n')
}

/** Muralha de peões: só reis e peões, todos travados, e nenhum rei consegue capturar nada. */
function sealed(chess) {
  if (chess.fen().split(' ')[3] !== '-') return false
  const b = chess.board()
  const cell = (r, f) => b[r]?.[f]
  const attacked = { w: new Set(), b: new Set() }
  const kings = {}
  for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) {
    const p = b[r][f]
    if (!p) continue
    if (p.type === 'k') { kings[p.color] = [r, f]; continue }
    if (p.type !== 'p') return false
    const d = p.color === 'w' ? -1 : 1
    if (cell(r + d, f)?.type !== 'p') return false
    for (const s of [-1, 1]) {
      const t = cell(r + d, f + s)
      if (t?.type === 'p' && t.color !== p.color) return false
      attacked[p.color].add((r + d) * 8 + f + s)
    }
  }
  for (const c of ['w', 'b']) {
    const seen = new Set([kings[c][0] * 8 + kings[c][1]])
    const queue = [kings[c]]
    while (queue.length) {
      const [r, f] = queue.pop()
      for (let dr = -1; dr <= 1; dr++) for (let df = -1; df <= 1; df++) {
        const nr = r + dr, nf = f + df, id = nr * 8 + nf
        if (nr < 0 || nr > 7 || nf < 0 || nf > 7 || seen.has(id) || attacked[other(c)].has(id)) continue
        const p = b[nr][nf]
        if (p?.type === 'p') {
          if (p.color !== c) return false
          continue
        }
        seen.add(id)
        queue.push([nr, nf])
      }
    }
  }
  return true
}

export const isDead = chess =>
  (!canMate(chess, 'w') && !canMate(chess, 'b')) || sealed(chess)

const halfmoves = l => Number(l.entries.at(-1).fen.split(' ')[4])
const repeats = l => l.counts.get(keyOf(l.entries.at(-1).fen))

/** Fim automático, sem ninguém pedir. */
export function autoEnd(moves) {
  const l = at(moves), { chess } = l
  if (chess.isCheckmate()) return { winner: other(chess.turn()), reason: 'checkmate' }
  if (chess.isStalemate()) return { winner: null, reason: 'stalemate' }
  if (isDead(chess)) return { winner: null, reason: 'dead' }
  if (repeats(l) >= 5) return { winner: null, reason: 'fivefold' }
  if (halfmoves(l) >= 150) return { winner: null, reason: 'seventyfive' }
  return null
}

/** Motivo pelo qual quem joga pode reivindicar empate na posição, ou null (art. 9.2 e 9.3). */
export function claimable(moves) {
  const l = at(moves)
  if (repeats(l) >= 3) return 'threefold'
  if (halfmoves(l) >= 100) return 'fifty'
  return null
}

/** tc: { base, inc } em ms, ou null para jogar sem relógio. */
export function newGame(tc, now) {
  return {
    moves: [], status: 'playing', result: null, tc,
    clock: tc && { w: tc.base, b: tc.base },
    turnAt: now, offer: null, offerPly: { w: -9, b: -9 },
  }
}

export function remaining(game, color, now) {
  const running = game.status === 'playing' && turnOf(game.moves) === color
  return Math.max(0, game.clock[color] - (running ? Math.max(0, now - game.turnAt) : 0))
}

function end(game, result, now) {
  const clock = game.tc && { w: remaining(game, 'w', now), b: remaining(game, 'b', now) }
  return { ...game, status: 'over', result, clock, offer: null }
}

/** Encerra a partida se a seta caiu; senão devolve o mesmo objeto. */
export function checkFlag(game, now) {
  if (game.status !== 'playing' || !game.tc) return game
  const loser = turnOf(game.moves)
  if (remaining(game, loser, now) > 0) return game
  const wins = canMate(at(game.moves).chess, other(loser))
  return end(game, wins
    ? { winner: other(loser), reason: 'time' }
    : { winner: null, reason: 'time-nomate' }, now)
}

export const canOffer = (game, color) =>
  game.status === 'playing' && !game.offer && game.moves.length - game.offerPly[color] >= 2

/** Aplica uma ação de `color`. Devolve a nova partida; lança Error(código) se não for permitida. */
export function apply(game, color, action, now) {
  game = checkFlag(game, now)
  if (game.status !== 'playing') {
    if (game.result.reason.startsWith('time')) return game
    throw new Error('encerrada')
  }
  const { moves } = game
  const mine = turnOf(moves) === color

  switch (action?.type) {
    case 'move': {
      if (!mine) throw new Error('vez')
      const next = [...moves, action.move]
      at(next)
      const result = autoEnd(next)
      const clock = game.tc && {
        ...game.clock,
        [color]: remaining(game, color, now) + (result ? 0 : game.tc.inc),
      }
      return {
        ...game, moves: next, clock, turnAt: now, result,
        status: result ? 'over' : 'playing',
        // Jogar recusa a oferta do adversário; a própria oferta continua valendo.
        offer: game.offer === color && !result ? color : null,
      }
    }
    case 'claim': {
      if (!mine) throw new Error('vez')
      const reason = claimable(action.move ? [...moves, action.move] : moves)
      if (!reason) throw new Error('sem-direito')
      return end(game, { winner: null, reason }, now)
    }
    case 'offer':
      if (game.offer === other(color)) return end(game, { winner: null, reason: 'agreement' }, now)
      if (!canOffer(game, color)) throw new Error('oferta')
      return { ...game, offer: color, offerPly: { ...game.offerPly, [color]: moves.length } }
    case 'accept':
      if (game.offer !== other(color)) throw new Error('oferta')
      return end(game, { winner: null, reason: 'agreement' }, now)
    case 'decline':
      if (game.offer !== other(color)) throw new Error('oferta')
      return { ...game, offer: null }
    case 'resign':
      return end(game, canMate(at(moves).chess, other(color))
        ? { winner: other(color), reason: 'resign' }
        : { winner: null, reason: 'resign-nomate' }, now)
    default:
      throw new Error('acao')
  }
}

export function toPgn(game, names, date) {
  const chess = new Chess()
  const result = !game.result ? '*' : game.result.winner === 'w' ? '1-0' : game.result.winner === 'b' ? '0-1' : '1/2-1/2'
  const head = {
    Event: 'Partida amistosa', Site: '?', Date: date, Round: '-',
    White: names.w, Black: names.b, Result: result,
  }
  if (game.tc) head.TimeControl = `${game.tc.base / 1000}+${game.tc.inc / 1000}`
  for (const [k, v] of Object.entries(head)) chess.setHeader(k, String(v).replace(/["\\\]\[{}]/g, ''))
  for (const m of game.moves) chess.move({ from: m.slice(0, 2), to: m.slice(2, 4), promotion: m[4] })
  return chess.pgn()
}
