// Adversário: busca alfa-beta com aprofundamento e busca de capturas.
// Usa os lances internos do chess.js (versão fixada no package.json) por velocidade.
import { Chess } from 'chess.js'

const VAL = { p: 100, n: 320, b: 335, r: 500, q: 950, k: 0 }
const MATE = 1e6
const center = [0, 1, 2, 3, 3, 2, 1, 0]

function placement(type, rank, file, endgame) { // rank: 0 = própria base
  const c = center[file] + center[rank]
  switch (type) {
    case 'p': return rank * rank * (endgame ? 3 : 1) + (rank >= 2 ? center[file] * 5 : 0) - (rank === 1 && center[file] === 3 ? 18 : 0)
    case 'n': return c * 9 - 25
    case 'b': return c * 5 - (rank === 0 ? 12 : 0)
    case 'r': return rank === 6 ? 20 : center[file] * 2
    case 'q': return c * 2
    default: return endgame ? c * 8 : (rank === 0 && (file === 6 || file === 2 || file === 1) ? 30 : 0) - rank * 15
  }
}

function evaluate(chess) {
  const board = chess._board
  let score = 0, material = 0
  for (let i = 0; i < 120; i++) {
    if (i & 0x88) { i += 7; continue }
    const p = board[i]
    if (p && p.type !== 'p') material += VAL[p.type]
  }
  const endgame = material < 2600
  for (let i = 0; i < 120; i++) {
    if (i & 0x88) { i += 7; continue }
    const p = board[i]
    if (!p) continue
    const rank = p.color === 'w' ? 7 - (i >> 4) : i >> 4
    const v = VAL[p.type] + placement(p.type, rank, i & 7, endgame)
    score += p.color === 'w' ? v : -v
  }
  return chess._turn === 'w' ? score : -score
}

const order = m => (m.captured ? 10 * VAL[m.captured] - VAL[m.piece] / 10 + 1000 : 0) + (m.promotion ? VAL[m.promotion] * 5 : 0)
const sorted = moves => moves.sort((a, b) => order(b) - order(a))
class Timeout extends Error {}

function quiesce(s, alpha, beta, depth) {
  tick(s)
  const stand = evaluate(s.chess)
  if (stand >= beta) return stand
  if (depth === 0) return stand
  alpha = Math.max(alpha, stand)
  let best = stand
  for (const m of sorted(s.chess._moves({ legal: false }).filter(m => m.captured || m.promotion === 'q'))) {
    const us = s.chess._turn
    s.chess._makeMove(m)
    const v = s.chess._isKingAttacked(us) ? null : -quiesce(s, -beta, -alpha, depth - 1)
    s.chess._undoMove()
    if (v === null) continue
    best = Math.max(best, v)
    alpha = Math.max(alpha, v)
    if (alpha >= beta) break
  }
  return best
}

function tick(s) {
  if ((++s.nodes & 255) === 0 && performance.now() > s.deadline) throw new Timeout()
}

function search(s, depth, alpha, beta, ply) {
  if (s.chess._halfMoves >= 100) return 0
  if (depth <= 0) return quiesce(s, alpha, beta, 6)
  tick(s)
  let best = -Infinity
  for (const m of sorted(s.chess._moves({ legal: false }))) {
    const us = s.chess._turn
    s.chess._makeMove(m)
    let v = null
    if (!s.chess._isKingAttacked(us)) {
      const check = s.chess._isKingAttacked(s.chess._turn)
      v = -search(s, depth - 1 + (check && ply < 6 ? 1 : 0), -beta, -alpha, ply + 1)
    }
    s.chess._undoMove()
    if (v === null) continue
    best = Math.max(best, v)
    alpha = Math.max(alpha, v)
    if (alpha >= beta) break
  }
  if (best === -Infinity) return s.chess.isCheck() ? -MATE + ply : 0
  return best
}

const sq = i => 'abcdefgh'[i & 7] + (8 - (i >> 4))
const lan = m => sq(m.from) + sq(m.to) + (m.promotion || '')

const LEVELS = {
  facil: { depth: 1, time: 300, noise: 160 },
  medio: { depth: 2, time: 800, noise: 35 },
  dificil: { depth: 12, time: 1500, noise: 0 },
}

export function bestMove(moves, level, random = Math.random) {
  const { depth, time, noise } = LEVELS[level]
  const chess = new Chess()
  const seen = new Map()
  const key = () => chess.fen().split(' ').slice(0, 4).join(' ')
  for (const m of moves) {
    chess.move({ from: m.slice(0, 2), to: m.slice(2, 4), promotion: m[4] })
    seen.set(key(), (seen.get(key()) || 0) + 1)
  }
  const s = { chess, nodes: 0, deadline: performance.now() + time }
  // Embaralha para variar entre lances iguais.
  let root = chess._moves().map(m => ({ m, r: random() })).sort((a, b) => a.r - b.r)
    .map(({ m }) => ({ m, noise: noise * (random() * 2 - 1), v: 0 }))
  root.sort((a, b) => order(b.m) - order(a.m))
  let best = root[0]
  try {
    for (let d = 1; d <= depth; d++) {
      let alpha = -Infinity, top = null
      for (const r of root) {
        chess._makeMove(r.m)
        try {
          r.v = seen.get(key()) >= 2 ? 0 : -search(s, d - 1, -Infinity, noise ? Infinity : -alpha, 1)
        } finally {
          chess._undoMove()
        }
        if (Math.abs(r.v) < MATE / 2) r.v += r.noise
        if (r.v > alpha) { alpha = r.v; top = r }
      }
      best = top
      root = [top, ...root.filter(r => r !== top)]
      if (alpha > MATE / 2) break
    }
  } catch (e) {
    if (!(e instanceof Timeout)) throw e
  }
  return lan(best.m)
}
