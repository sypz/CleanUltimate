import test from 'node:test'
import assert from 'node:assert/strict'
import { Chess } from 'chess.js'
import { apply, at, autoEnd, canMate, canOffer, checkFlag, claimable, isDead, newGame, remaining, toPgn } from '../src/core.js'

const play = (moves, tc = null) =>
  moves.split(' ').filter(Boolean).reduce((g, move, i) => apply(g, i % 2 ? 'b' : 'w', { type: 'move', move }, 0), newGame(tc, 0))
const err = (f, m) => assert.throws(f, e => e.message === m || (m === 'ilegal' && /ilegal|Invalid/.test(e.message)))
const TC = { base: 60000, inc: 2000 }
const SHUFFLE = 'g1f3 g8f6 f3g1 f6g8 '

test('perft: gerador de lances bate com os números conhecidos', () => {
  const cases = [
    ['rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 4, 197281],
    ['r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1', 3, 97862],
    ['8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1', 4, 43238],
    ['r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1', 3, 9467],
    ['rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8', 3, 62379],
    ['r4rk1/1pp1qppp/p1np1n2/2b1p1B1/2B1P1b1/P1NP1N2/1PP1QPPP/R4RK1 w - - 0 10', 3, 89890],
  ]
  for (const [fen, depth, nodes] of cases) assert.equal(new Chess(fen).perft(depth), nodes, fen)
})

test('mate do louco e mate do pastor', () => {
  assert.deepEqual(play('f2f3 e7e5 g2g4 d8h4').result, { winner: 'b', reason: 'checkmate' })
  assert.deepEqual(play('e2e4 e7e5 f1c4 b8c6 d1h5 g8f6 h5f7').result, { winner: 'w', reason: 'checkmate' })
})

test('afogamento', () => {
  const g = play('e2e3 a7a5 d1h5 a8a6 h5a5 h7h5 h2h4 a6h6 a5c7 f7f6 c7d7 e8f7 d7b7 d8d3 b7b8 d3h7 b8c8 f7g6 c8e6')
  assert.deepEqual(g.result, { winner: null, reason: 'stalemate' })
})

test('roque, en passant e promoção', () => {
  assert.equal(at(play('e2e4 e7e5 g1f3 b8c6 f1c4 f8c5 e1g1').moves).entries.at(-1).san, 'O-O')
  const ep = at(play('e2e4 a7a6 e4e5 d7d5 e5d6').moves).entries.at(-1)
  assert.equal(ep.san, 'exd6')
  err(() => play('e2e4 a7a6 e4e5 d7d5 b1c3 a6a5 e5d6'), 'ilegal') // en passant só no lance seguinte
  const pre = 'a2a4 b7b5 a4b5 a7a6 b5a6 c8b7 a6b7 h7h6 '
  for (const p of 'qrbn') assert.match(at(play(pre + 'b7a8' + p).moves).entries.at(-1).san, new RegExp('=' + p.toUpperCase()))
  err(() => play(pre + 'b7a8'), 'ilegal') // promoção exige escolher a peça
  err(() => play('e2e4q'), 'ilegal')
})

test('lances inválidos não mudam nada', () => {
  const g = play('e2e4')
  for (const move of ['e4e5', 'e7e4', 'zz', '', null, undefined, '--', 'e7e5x', 'e1e1']) err(() => apply(g, 'b', { type: 'move', move }, 0), 'ilegal')
  err(() => apply(g, 'w', { type: 'move', move: 'd2d4' }, 0), 'vez')
  assert.equal(at(g.moves).chess.fen(), new Chess(at(g.moves).chess.fen()).fen())
  assert.equal(apply(g, 'b', { type: 'move', move: 'e7e5' }, 0).moves.length, 2)
})

test('repetição: 3x só com reivindicação, 5x automática', () => {
  const g = play(SHUFFLE.repeat(2))
  assert.equal(g.status, 'playing')
  assert.equal(claimable(g.moves), 'threefold')
  assert.deepEqual(apply(g, 'w', { type: 'claim' }, 0).result, { winner: null, reason: 'threefold' })
  err(() => apply(g, 'b', { type: 'claim' }, 0), 'vez')
  // Reivindicar com o lance que vai causar a repetição
  const before = play(SHUFFLE.repeat(2).trim().split(' ').slice(0, -1).join(' '))
  err(() => apply(before, 'b', { type: 'claim' }, 0), 'sem-direito')
  assert.equal(apply(before, 'b', { type: 'claim', move: 'f6g8' }, 0).result.reason, 'threefold')
  assert.equal(before.moves.length, 7)
  assert.deepEqual(play(SHUFFLE.repeat(4)).result, { winner: null, reason: 'fivefold' })
})

test('repetição exige os mesmos direitos de roque', () => {
  const g = play('e2e4 e7e5 e1e2 e8e7 e2e1 e7e8 e1e2 e8e7 e2e1 e7e8')
  assert.equal(claimable(g.moves), null) // a 1ª vez ainda tinha roque
  assert.equal(claimable([...g.moves, 'e1e2', 'e8e7', 'e2e1', 'e7e8']), 'threefold')
})

test('50 lances por reivindicação, 75 automático', () => {
  // Cavalos passeiam sem repetir posição 5 vezes
  const moves = []
  let seed = 7
  const rnd = n => (seed = (seed * 1103515245 + 12345) % 2147483648) % n
  while (moves.length < 150) {
    const c = at(moves).chess
    const legal = c.moves({ verbose: true }).filter(m => m.piece !== 'p' && !m.captured && !m.san.includes('+'))
      .map(m => m.lan).filter(m => { const e = autoEnd([...moves, m]); return !e || e.reason === 'seventyfive' })
    moves.push(legal[rnd(legal.length)])
    if (moves.length === 99) assert.notEqual(claimable(moves), 'fifty')
    if (moves.length === 100) assert.ok(claimable(moves))
    if (moves.length === 149) assert.equal(autoEnd(moves), null)
  }
  assert.equal(autoEnd(moves).reason, 'seventyfive')
})

test('posição morta e material para mate', () => {
  const dead = f => isDead(new Chess(f))
  assert.ok(dead('8/8/4k3/8/8/3K4/8/8 w - - 0 1'))
  assert.ok(dead('8/8/4k3/8/8/3KN3/8/8 w - - 0 1'))
  assert.ok(dead('8/8/4k3/8/8/3KB3/8/8 w - - 0 1'))
  assert.ok(dead('5b2/8/4k3/8/8/3KB3/8/8 w - - 0 1')) // bispos da mesma cor
  assert.ok(!dead('2b5/8/4k3/8/8/3KB3/8/8 w - - 0 1')) // cores opostas: mate possível
  assert.ok(!dead('8/8/4k3/8/8/3KNN2/8/8 w - - 0 1'))
  assert.ok(!dead('5n2/8/4k3/8/8/3KN3/8/8 w - - 0 1'))
  assert.ok(!dead('8/8/4k3/8/8/3KP3/8/8 w - - 0 1'))
  assert.ok(dead('4k3/8/p1p1p1p1/PpPpPpPp/1P1P1P1P/8/8/4K3 w - - 0 1')) // muralha fechada
  assert.ok(!dead('4k3/8/p1p1p3/PpPpPp2/1P1P1P2/8/8/4K3 w - - 0 1')) // aberta na ala do rei
  const can = (f, c) => canMate(new Chess(f), c)
  assert.equal(can('8/8/4k3/8/8/3KN3/8/q7 w - - 0 1', 'w'), false)
  assert.equal(can('8/8/4k3/8/8/3KN3/8/r7 w - - 0 1', 'w'), true)
  assert.equal(can('8/8/4k3/8/8/3KB3/8/r7 w - - 0 1', 'w'), false)
})

test('relógio: incremento, queda da seta e empate sem material', () => {
  let g = newGame(TC, 1000)
  g = apply(g, 'w', { type: 'move', move: 'e2e4' }, 11000)
  assert.deepEqual(g.clock, { w: 52000, b: 60000 })
  assert.equal(remaining(g, 'b', 21000), 50000)
  assert.equal(checkFlag(g, 70999), g)
  assert.deepEqual(checkFlag(g, 71000).result, { winner: 'w', reason: 'time' })
  const late = apply(g, 'b', { type: 'move', move: 'e7e5' }, 80000) // lance depois da seta não conta
  assert.equal(late.moves.length, 1)
  assert.equal(late.result.reason, 'time')
  assert.equal(late.clock.b, 0)
  assert.equal(checkFlag(newGame(null, 0), 1e12).status, 'playing')
})

test('oferta de empate e abandono', () => {
  let g = play('e2e4 e7e5')
  g = apply(g, 'w', { type: 'offer' }, 0)
  err(() => apply(g, 'w', { type: 'accept' }, 0), 'oferta')
  err(() => apply(g, 'w', { type: 'offer' }, 0), 'oferta')
  assert.equal(apply(g, 'b', { type: 'accept' }, 0).result.reason, 'agreement')
  assert.equal(apply(g, 'b', { type: 'offer' }, 0).result.reason, 'agreement')
  const declined = apply(g, 'b', { type: 'decline' }, 0)
  assert.equal(canOffer(declined, 'w'), false) // não pode ficar insistindo no mesmo lance
  let m = apply(g, 'w', { type: 'move', move: 'g1f3' }, 0)
  assert.equal(m.offer, 'w')
  m = apply(m, 'b', { type: 'move', move: 'b8c6' }, 0)
  assert.equal(m.offer, null)
  assert.equal(canOffer(m, 'w'), true)
  assert.deepEqual(apply(g, 'w', { type: 'resign' }, 0).result, { winner: 'b', reason: 'resign' })
  err(() => apply(play('f2f3 e7e5 g2g4 d8h4'), 'w', { type: 'resign' }, 0), 'encerrada')
})

test('PGN', () => {
  const pgn = toPgn(play('f2f3 e7e5 g2g4 d8h4'), { w: 'A"]', b: 'B' }, '2026.01.01')
  assert.match(pgn, /\[White "A"\]/)
  assert.match(pgn, /1\. f3 e5 2\. g4 Qh4# 0-1/)
  new Chess().loadPgn(pgn)
})
