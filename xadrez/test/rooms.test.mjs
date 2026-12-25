import test from 'node:test'
import assert from 'node:assert/strict'
import { handle } from '../src/rooms.js'
import { memoryStore } from './store.mjs'

const A = 'a'.repeat(32), B = 'b'.repeat(32), C = 'c'.repeat(32)
const TC = { base: 60000, inc: 0 }
async function setup(tc = TC) {
  const store = memoryStore()
  let clock = 1000
  const call = async (token, op, extra = {}) => handle({ op, token, code: call.code, ...extra }, store, () => clock)
  const { body } = await call(A, 'create', { name: 'Ana', color: 'w', tc })
  call.code = body.code
  const act = (token, action, game = 1) => call(token, 'act', { action, game })
  const move = (token, ply, m, game) => act(token, { type: 'move', ply, move: m }, game)
  return { store, call, act, move, tick: ms => (clock += ms) }
}
async function started(tc) {
  const s = await setup(tc)
  await s.call(B, 'join', { name: 'Beto' })
  await s.act(A, { type: 'start' })
  return s
}

test('criar, entrar, começar; só o dono começa', async () => {
  const { call, act } = await setup()
  assert.match(call.code, /^[A-Z2-9]{6}$/)
  assert.equal((await act(A, { type: 'start' })).status, 409)
  const j = await call(B, 'join', { name: '  Beto\u202e  ' })
  assert.equal(j.body.you, 'b')
  assert.deepEqual(j.body.names, { w: 'Ana', b: 'Beto' })
  assert.equal((await act(B, { type: 'start' })).status, 409)
  assert.equal((await act(A, { type: 'start' })).body.status, 'playing')
  assert.ok(!JSON.stringify(j.body).includes(A), 'segredo do adversário não pode vazar')
})

test('duas pessoas entrando juntas: só uma ganha a cadeira', async () => {
  const { call } = await setup()
  const r = await Promise.all([call(B, 'join', { name: 'B' }), call(C, 'join', { name: 'C' })])
  assert.deepEqual(r.map(x => x.body.you).sort(), ['b', null])
  assert.equal((await call(B, 'join', { name: 'B' })).body.you, r[0].body.you)
})

test('espectador não joga e ninguém joga pelo outro', async () => {
  const { call, move } = await started()
  assert.equal((await call(C, 'join', { name: 'C' })).body.you, null)
  assert.equal((await move(C, 0, 'e2e4')).body.error, 'espectador')
  assert.equal((await move(B, 0, 'e2e4')).body.error, 'vez')
  assert.equal((await move(A, 0, 'e2e5')).status, 409)
})

test('reenvio do mesmo lance não duplica', async () => {
  const { move } = await started()
  const r = await Promise.all([move(A, 0, 'e2e4'), move(A, 0, 'e2e4'), move(A, 0, 'e2e4')])
  assert.ok(r.every(x => x.status === 200 && x.body.game.moves.length === 1))
  assert.equal((await move(A, 0, 'd2d4')).body.error, 'desatualizado')
  assert.equal((await move(B, 0, 'e2e4')).status, 409)
})

test('tempo acaba mesmo sem ninguém jogar; placar conta uma vez', async () => {
  const { call, tick } = await started()
  tick(60001)
  const r = await Promise.all([call(A, 'get'), call(B, 'get'), call(C, 'get')])
  for (const x of r) assert.deepEqual(x.body.game.result, { winner: 'b', reason: 'time' })
  assert.deepEqual((await call(A, 'get')).body.score, { w: 0, b: 1 })
})

test('revanche troca as cores e mantém o placar da pessoa', async () => {
  const { act, move } = await started(null)
  await act(A, { type: 'resign' })
  assert.equal((await act(A, { type: 'rematch' })).body.no, 1)
  const r = (await act(B, { type: 'rematch' })).body
  assert.equal(r.no, 2)
  assert.equal(r.you, 'w')
  assert.deepEqual(r.score, { w: 1, b: 0 })
  assert.equal(r.game.moves.length, 0)
  assert.equal((await act(A, { type: 'resign' }, 1)).body.error, 'desatualizado') // clique atrasado da partida anterior
  assert.equal((await move(B, 0, 'e2e4', 2)).status, 200)
})

test('pedidos malformados não derrubam o servidor', async () => {
  const { store, call } = await started(null)
  const bad = [null, 1, [], {}, { op: 'get' }, { op: 'x', token: A, code: call.code }, { op: 'get', token: A, code: {} },
    { op: 'create', token: A }, { op: 'create', token: A, tc: { base: 1e12, inc: 0 } }, { op: 'create', token: A, tc: { base: '60000', inc: 0 } },
    { op: 'act', token: A, code: call.code, game: 1 }, { op: 'act', token: A, code: call.code, game: 1, action: { type: 'move', ply: 0, move: { a: 1 } } },
    { op: 'act', token: A, code: call.code, game: 1, action: { type: '__proto__' } }, { op: 'get', token: A, code: 'ZZZZZZ' }]
  for (const b of bad) {
    const { status } = await handle(b, store)
    assert.ok(status >= 400 && status < 500, JSON.stringify(b))
  }
})
