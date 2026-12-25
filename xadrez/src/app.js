import { apply, at, autoEnd, canOffer, checkFlag, claimable, newGame, other, remaining, toPgn, turnOf } from './core.js'
import { names as pieceNames, svg, tile } from './pieces.js'
import { call, watch } from './online.js'

const $ = s => document.querySelector(s)
const el = (tag, props = {}, ...kids) => {
  const e = Object.assign(document.createElement(tag), props)
  e.append(...kids)
  return e
}
const store = {
  get: k => { try { return JSON.parse(localStorage.getItem('xadrez.' + k)) } catch { return null } },
  set: (k, v) => (v == null ? localStorage.removeItem('xadrez.' + k) : localStorage.setItem('xadrez.' + k, JSON.stringify(v))),
}

const REASONS = {
  checkmate: 'xeque-mate', stalemate: 'rei afogado', dead: 'posição sem mate possível',
  fivefold: 'posição repetida 5 vezes', seventyfive: '75 lances sem captura nem peão',
  threefold: 'posição repetida 3 vezes', fifty: '50 lances sem captura nem peão',
  agreement: 'comum acordo', resign: 'desistência', time: 'tempo esgotado',
  'time-nomate': 'tempo esgotado, mas o adversário não tem peças para dar mate',
  'resign-nomate': 'desistência, mas o adversário não tem peças para dar mate',
}
const ERRORS = {
  rede: 'Sem conexão. Tente de novo.', sala: 'Sala não encontrada. Confira o código.',
  ocupado: 'Servidor ocupado. Tente de novo.', servidor: 'O servidor falhou. Tente de novo.',
}
const explain = e => ERRORS[e.message] || 'A partida já mudou. Tela atualizada.'
const CLOCKS = [['Sem relógio', null], ['3 min + 2 s', [3, 2]], ['5 min + 3 s', [5, 3]], ['10 min', [10, 0]], ['15 min + 10 s', [15, 10]], ['30 min', [30, 0]]]
const COLORS = [['Brancas', 'w'], ['Sorteio', 'r'], ['Pretas', 'b']]
const LEVELS = [['Fácil', 'facil'], ['Médio', 'medio'], ['Difícil', 'dificil']]
const colorName = c => (c === 'w' ? 'brancas' : 'pretas')

// Sessão atual: { mode: 'online'|'ai'|'local', game, me, names, level, room, code, conn }
let S = null
let sel = null, view = null, flipped = false, sending = false, offset = 0, online = true, shown = null, asking = null
let muted = !!store.get('muted')
const now = () => Date.now() + (S?.mode === 'online' ? offset : 0)

// ---------- Telas e avisos ----------
function show(id) {
  for (const m of document.querySelectorAll('main')) m.hidden = m.id !== id
  scrollTo(0, 0)
}
let toastTimer
function toast(text) {
  const t = $('#toast')
  t.textContent = text
  t.hidden = false
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => (t.hidden = true), 3500)
}

function ask(title, text, options, promo) {
  const d = $('#ask')
  asking?.(null)
  return new Promise(resolve => {
    const done = v => { asking = null; d.close(); resolve(v) }
    asking = done
    d.querySelector('h2').textContent = title
    d.querySelector('p').textContent = text
    d.querySelector('p').hidden = !text
    d.querySelector('.choices').className = 'choices' + (promo ? ' promo' : '')
    d.querySelector('.choices').replaceChildren(...options.map(([label, value, cls]) => {
      const b = el('button', { className: 'btn ' + (cls || ''), onclick: () => done(value) })
      if (promo) { b.innerHTML = svg(value, promo); b.setAttribute('aria-label', label) } else b.textContent = label
      return b
    }))
    d.oncancel = e => { e.preventDefault(); done(null) }
    d.onclick = e => { if (e.target === d) done(null) }
    d.showModal()
  })
}

function radios(id, options, checked) {
  const f = $(id)
  f.replaceChildren(f.querySelector('legend'), ...options.map(([label], i) =>
    el('label', {}, el('input', { type: 'radio', name: id, value: i, checked: i === checked }), label)))
}
function setup(mode) {
  const d = $('#setup')
  const last = store.get('setup.' + mode) || { tc: mode === 'online' ? 3 : 0, color: 1, level: 1 }
  $('#f-level').hidden = mode !== 'ai'
  $('#f-color').hidden = mode === 'local'
  radios('#f-level', LEVELS, last.level)
  radios('#f-color', COLORS, last.color)
  radios('#f-tc', CLOCKS, last.tc)
  d.returnValue = ''
  d.showModal()
  return new Promise(resolve => {
    d.onclose = () => {
      if (d.returnValue !== 'ok') return resolve(null)
      const pick = id => Number($(id + ' :checked').value)
      const p = { tc: pick('#f-tc'), color: pick('#f-color'), level: pick('#f-level') }
      store.set('setup.' + mode, p)
      const tc = CLOCKS[p.tc][1]
      resolve({ tc: tc && { base: tc[0] * 60e3, inc: tc[1] * 1e3 }, color: COLORS[p.color][1], level: LEVELS[p.level][1] })
    }
  })
}

// ---------- Início ----------
function leave() {
  S?.conn?.stop()
  S = null
  asking?.(null)
  document.title = 'Xadrez'
  if (location.search) history.replaceState(null, '', '/')
}
function home() {
  leave()
  const local = store.get('local'), room = store.get('room')
  const b = $('#resume')
  b.hidden = !local && !room
  if (room) {
    b.textContent = `Voltar à sala ${room}`
    b.onclick = () => openRoom(room)
  } else if (local) {
    b.textContent = local.mode === 'ai' ? 'Continuar contra o computador' : 'Continuar partida no celular'
    b.onclick = () => begin(local)
  }
  show('home')
}
function begin(session) {
  leave()
  S = session
  sel = view = shown = null
  sending = false
  flipped = false
  show('game')
  update(S.game)
  think()
}

$('#name').value = store.get('name') || ''
$('#name').onchange = e => store.set('name', e.target.value.trim())
const myName = () => $('#name').value.trim() || 'Jogador'

$('#vs-ai').onclick = async () => {
  const o = await setup('ai')
  if (!o) return
  const me = o.color === 'r' ? (Math.random() < 0.5 ? 'w' : 'b') : o.color
  begin({ mode: 'ai', me, level: o.level, names: { [me]: 'Você', [other(me)]: 'Computador' }, game: newGame(o.tc, Date.now()) })
}
$('#vs-local').onclick = async () => {
  const o = await setup('local')
  if (o) begin({ mode: 'local', me: null, names: { w: 'Brancas', b: 'Pretas' }, game: newGame(o.tc, Date.now()) })
}

// ---------- Online ----------
async function busy(button, f) {
  button.disabled = true
  try { return await f() } catch (e) { toast(explain(e)) } finally { button.disabled = false }
}
$('#create').onclick = async e => {
  const button = e.currentTarget
  const o = await setup('online')
  if (o) await busy(button, async () => enterRoom(await call({ op: 'create', name: myName(), color: o.color, tc: o.tc })))
}
$('#join').onsubmit = e => {
  e.preventDefault()
  const code = $('#code').value.trim().toUpperCase()
  if (code.length !== 6) return toast('O código tem 6 caracteres.')
  busy(e.submitter || $('#join button'), async () => enterRoom(await call({ op: 'join', code, name: myName() })))
}

/** Abre por link ou retomada: quem já tem cadeira volta direto; quem é novo vê o convite. */
async function openRoom(code) {
  let room
  try {
    room = await call({ op: 'get', code })
  } catch (e) {
    if (e.message === 'sala' && store.get('room') === code) store.set('room', null)
    home()
    return toast(explain(e))
  }
  if (room.you || room.status !== 'waiting') return enterRoom(room)
  leave()
  history.replaceState(null, '', '/?sala=' + code)
  $('#lobby-title').textContent = `${room.names[room.host]} chamou você para jogar`
  $('#lobby-info').textContent = `Você joga de ${colorName(other(room.host))}. ${clockText(room.tc)}`
  $('#lobby-code').hidden = $('#share').hidden = $('#copy').hidden = $('#start').hidden = true
  $('#lobby-status').textContent = ''
  $('#enter').hidden = false
  $('#enter').onclick = async e => {
    const button = e.currentTarget
    if (!store.get('name')) {
      const name = await askName()
      if (name === null) return
    }
    busy(button, async () => enterRoom(await call({ op: 'join', code, name: myName() })))
  }
  show('lobby')
}
function askName() {
  const input = el('input', { maxLength: 20, placeholder: 'Seu nome' })
  input.setAttribute('aria-label', 'Seu nome')
  const p = ask('Como te chamamos?', '', [['Continuar', 'ok', 'primary']])
  $('#ask .choices').prepend(input)
  input.onkeydown = e => { if (e.key === 'Enter') $('#ask .primary').click() }
  input.focus()
  return p.then(v => {
    if (!v) return null
    $('#name').value = input.value.trim()
    store.set('name', input.value.trim())
    return input.value
  })
}
const clockText = tc => (tc ? `Relógio: ${tc.base / 60e3} min${tc.inc ? ` + ${tc.inc / 1e3} s por lance` : ''}.` : 'Sem relógio.')

function enterRoom(room) {
  leave()
  S = { mode: 'online', code: room.code, room: null, game: null, names: room.names, me: room.you }
  sel = view = shown = null
  sending = false
  flipped = false
  online = true
  if (room.you) store.set('room', room.code)
  history.replaceState(null, '', '/?sala=' + room.code)
  const session = S
  onRoom(room)
  S.conn = watch(room.code, r => S === session && onRoom(r), ok => {
    if (S !== session || online === ok) return
    online = ok
    refreshStatus()
  })
}

function onRoom(room, force) {
  offset = room.now - Date.now()
  if (S.room && room.version <= S.room.version && !force) return
  const before = S.room
  if (S.room && S.room.no !== room.no) { view = shown = sel = null; asking?.(null) }
  S.room = room
  S.names = { w: room.names.w || '…', b: room.names.b || '…' }
  S.me = room.you
  // O lance chegou ao servidor mesmo que a resposta tenha se perdido: libera a vez.
  if (sending && sending.type === 'move' && room.game?.moves[sending.ply] === sending.move) sending = false
  if (!room.game) return lobby()
  if (before && !before.game) beep(660)
  $('#lobby').hidden && !$('#game').hidden || show('game')
  update(room.game)
}

function lobby() {
  const { room, me } = S
  const host = me === room.host
  const rival = room.names[other(room.host)]
  $('#lobby-title').textContent = !rival ? 'Sala criada. Chame seu amigo' : host ? `${rival} entrou` : 'Você entrou'
  $('#lobby-info').textContent = (me ? `Você joga de ${colorName(me)}. ` : '') + clockText(room.tc)
  $('#lobby-code').hidden = $('#share').hidden = $('#copy').hidden = !!rival
  $('#lobby-code').value = room.code
  $('#enter').hidden = true
  $('#start').hidden = !(rival && host)
  $('#start').onclick = e => busy(e.currentTarget, () => send({ type: 'start' }))
  $('#lobby-status').textContent = !rival ? 'Esperando alguém entrar…' : host ? 'O relógio das brancas começa quando você tocar.' : `Esperando ${room.names[room.host]} começar…`
  show('lobby')
}

const link = () => `${location.origin}/?sala=${S.code}`
async function copy(text, ok) {
  try { await navigator.clipboard.writeText(text); toast(ok) } catch { await ask('Copie o texto', text, [['Fechar', null]]) }
}
$('#share').onclick = () => {
  if (!navigator.share) return copy(link(), 'Link copiado')
  navigator.share({ title: 'Xadrez', text: `Bora uma partida de xadrez? Sala ${S.code}`, url: link() })
    .catch(e => { if (e.name !== 'AbortError') copy(link(), 'Link copiado') })
}
$('#copy').onclick = () => copy(link(), 'Link copiado')

async function send(action) {
  const session = S
  const game = S.room.no
  const settled = () => S !== session || S.room.no !== game || (action.type === 'move' && sending !== action)
  for (;;) {
    try {
      const room = await call({ op: 'act', code: session.code, game, action })
      if (S === session) { online = true; onRoom(room) }
      return
    } catch (e) {
      if (settled()) return
      if (e.retry) {
        online = false
        refreshStatus()
        await new Promise(r => setTimeout(r, 1500))
        if (settled()) return
        continue
      }
      if (e.room) onRoom(e.room, true)
      throw e
    }
  }
}

// ---------- Jogar ----------
const ply = () => view ?? S.game.moves.length
const controls = () => (S.mode === 'local' ? turnOf(S.game.moves) : S.me)
const myTurn = () => S && S.game.status === 'playing' && view === null && !sending && controls() === turnOf(S.game.moves)

async function act(action) {
  if (S.mode === 'online') {
    if (sending) return
    action = { ...action, ply: S.game.moves.length }
    sending = action
    try {
      if (action.type === 'move') {
        update(apply(S.game, S.me, action, now())) // mostra na hora; o servidor confirma
      } else drawActions()
      await send(action)
    } catch (e) {
      if (sending === action) toast(explain(e))
    } finally {
      if (sending === action) { sending = false; update(S.room.game) }
    }
    return
  }
  try {
    update(apply(S.game, S.mode === 'local' ? turnOf(S.game.moves) : S.me, action, now()))
  } catch (e) {
    return toast(explain(e))
  }
  think()
}

let worker, job = 0
function think() {
  job++
  if (S?.mode !== 'ai' || S.game.status !== 'playing' || turnOf(S.game.moves) === S.me) return
  const session = S, id = job
  const started = Date.now()
  worker ??= new Worker('/worker.js')
  worker.onmessage = ({ data }) => {
    if (data.id !== job) return
    setTimeout(() => {
      if (S !== session || id !== job || S.game.status !== 'playing') return
      update(apply(S.game, other(S.me), { type: 'move', move: data.move }, now()))
    }, Math.max(0, 450 - (Date.now() - started)))
  }
  worker.postMessage({ id, moves: S.game.moves, level: S.level })
}

const targets = from => at(S.game.moves).chess.moves({ square: from, verbose: true })

async function tryMove(from, to, dragged) {
  const options = targets(from).filter(m => m.to === to)
  if (!options.length) return false
  const { game } = S
  const still = () => S && S.game.moves === game.moves && myTurn()
  let lan = options[0].lan
  sel = null
  if (options.length > 1) {
    draw()
    const color = turnOf(game.moves)
    const p = await ask('Promover para', '', ['q', 'r', 'b', 'n'].map(t => [pieceNames[t], t]), color)
    if (!p || !still()) return true
    lan = from + to + p
  }
  const next = [...game.moves, lan]
  // Regra: o empate é pedido antes de completar o lance que gera o direito.
  const right = !autoEnd(next) && claimable(next)
  if (right) {
    draw()
    const v = await ask('Você pode pedir empate', `Com este lance: ${REASONS[right]}.`, [['Pedir empate', 'claim'], ['Jogar e continuar', 'move', 'primary']])
    if (!v || !still()) return true
    if (v === 'claim') { act({ type: 'claim', move: lan }); return true }
  }
  if (dragged) shown = null // já está no lugar: sem animação
  act({ type: 'move', move: lan })
  return true
}

function pieceAt(square) {
  return at(S.game.moves).chess.get(square)
}
function tap(square) {
  if (view !== null) { view = null; return draw() }
  if (!myTurn()) return
  if (sel && sel !== square && targets(sel).some(m => m.to === square)) return void tryMove(sel, square)
  sel = sel !== square && pieceAt(square)?.color === turnOf(S.game.moves) ? square : null
  draw()
}

// ---------- Tabuleiro ----------
const board = $('#board')
const cells = {}
for (let r = 8; r >= 1; r--) for (const f of 'abcdefgh') {
  const b = el('button', { className: 'sq' + (('abcdefgh'.indexOf(f) + r) % 2 ? ' dark' : '') })
  b.dataset.sq = f + r
  b.append(el('img', { className: 'tile', alt: '', draggable: false }))
  cells[f + r] = b
}
const squareAt = (x, y) => document.elementFromPoint(x, y)?.closest('.sq')?.dataset.sq

let drag = null
board.onpointerdown = e => {
  const square = e.target.closest('.sq')?.dataset.sq
  if (!square || !e.isPrimary || e.button) return
  drag = { square, x: e.clientX, y: e.clientY, was: sel === square, moving: false }
  if (myTurn() && pieceAt(square)?.color === turnOf(S.game.moves)) {
    drag.own = true
    sel = square
    draw()
  }
  board.setPointerCapture(e.pointerId)
}
board.onpointermove = e => {
  if (!drag?.own || !e.isPrimary) return
  if (!drag.moving) {
    if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 6 || !myTurn()) return
    const size = cells[drag.square].getBoundingClientRect().width
    drag.moving = true
    drag.size = size * 1.35
    drag.ghost = cells[drag.square].querySelector('.piece').cloneNode(true)
    drag.ghost.classList.add('drag')
    drag.ghost.style.width = drag.ghost.style.height = drag.size + 'px'
    document.body.append(drag.ghost)
    cells[drag.square].querySelector('.piece').style.opacity = 0.25
  }
  drag.ghost.style.left = e.clientX - drag.size / 2 + 'px'
  drag.ghost.style.top = e.clientY - drag.size * 0.75 + 'px'
}
function endDrag() {
  const d = drag
  drag = null
  d?.ghost?.remove()
  return d
}
board.onpointerup = e => {
  if (!e.isPrimary || !drag) return
  const d = endDrag()
  const square = squareAt(e.clientX, e.clientY)
  if (d.moving) {
    if (square && square !== d.square && myTurn()) tryMove(d.square, square, true).then(ok => ok || draw())
    else draw()
  } else if (d.own) {
    if (d.was) { sel = null; draw() }
  } else if (square === d.square) tap(square)
}
board.onpointercancel = () => { if (endDrag()) draw() }
board.onclick = e => { // teclado e leitor de tela
  if (e.detail === 0) tap(e.target.closest('.sq').dataset.sq)
}

const san = s => s.replace(/[KQRBN]/g, c => ({ K: 'R', Q: 'D', R: 'T', B: 'B', N: 'C' })[c])

function draw() {
  if (!S?.game) return
  const { entries } = at(S.game.moves)
  const p = ply(), entry = entries[p]
  const [rows, turn] = entry.fen.split(' ')
  const pieces = {}
  rows.split('/').forEach((row, i) => {
    let f = 0
    for (const ch of row) {
      if (ch > '0' && ch < '9') f += +ch
      else pieces['abcdefgh'[f++] + (8 - i)] = [ch.toLowerCase(), ch < 'a' ? 'w' : 'b']
    }
  })
  const bottom = flipped ? other(S.me || 'w') : S.me || 'w'
  const to = sel && myTurn() ? new Set(targets(sel).map(m => m.to)) : new Set()
  const list = Object.values(cells)
  const wanted = bottom === 'w' ? list : [...list].reverse()
  if (board.firstChild !== wanted[0]) board.replaceChildren(...wanted)

  for (const cell of list) {
    const s = cell.dataset.sq, pc = pieces[s], id = pc ? pc.join('') : ''
    const old = cell.querySelector('.piece')
    if (cell.dataset.piece !== id) {
      cell.dataset.piece = id
      old?.remove()
      if (pc) cell.insertAdjacentHTML('afterbegin', svg(...pc))
    } else if (old) old.style.opacity = ''
    cell.classList.toggle('last', s === entry.from || s === entry.to)
    cell.classList.toggle('sel', s === sel)
    cell.classList.toggle('to', to.has(s))
    cell.classList.toggle('full', to.has(s) && !!pc)
    cell.classList.toggle('check', entry.check && id === 'k' + turn)
    cell.setAttribute('aria-label', s + (pc ? `, ${pieceNames[pc[0]]} ${pc[1] === 'w' ? 'branco' : 'preto'}` : '') + (to.has(s) ? ', lance possível' : ''))
    cell.querySelectorAll('i').forEach(i => i.remove())
    if (s[1] === (bottom === 'w' ? '1' : '8')) cell.append(el('i', { className: 'f', textContent: s[0] }))
    if (s[0] === (bottom === 'w' ? 'a' : 'h')) cell.append(el('i', { className: 'r', textContent: s[1] }))
  }

  if (shown !== null && p === shown + 1) slide(entry.from, entry.to)
  shown = p

  for (const [id, c] of [['#top', other(bottom)], ['#bottom', bottom]]) {
    const box = $(id)
    box.dataset.color = c
    box.querySelector('b').textContent = S.names[c]
    box.classList.toggle('turn', S.game.status === 'playing' && turnOf(S.game.moves) === c)
    const taken = entries.slice(1, p + 1).filter((e, i) => e.captured && (i % 2 ? 'b' : 'w') === c).map(e => e.captured)
      .sort((a, b) => 'pnbrq'.indexOf(a) - 'pnbrq'.indexOf(b))
    const worth = k => Object.values(pieces).reduce((n, [t, col]) => n + (col === k ? { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 }[t] : 0), 0)
    const lead = worth(c) - worth(other(c))
    box.querySelector('.taken').innerHTML = taken.map(t => svg(t, other(c))).join('') + (lead > 0 ? `<em>+${lead}</em>` : '')
  }

  const ol = $('#list')
  const items = []
  for (let i = 1; i < entries.length; i += 2) {
    const li = el('li', {}, `${(i + 1) / 2}.`)
    for (const n of [i, i + 1]) if (entries[n]) {
      const b = el('button', { textContent: san(entries[n].san), onclick: () => go(n) })
      if (n === p) b.setAttribute('aria-current', 'true')
      li.append(b)
    }
    items.push(li)
  }
  ol.replaceChildren(...items)
  const cur = ol.querySelector('[aria-current]')
  ol.scrollLeft = cur ? cur.offsetLeft - ol.offsetLeft - ol.clientWidth / 2 : 0
  $('#prev').disabled = p === 0
  $('#next').disabled = p === entries.length - 1

  $('#score').textContent = S.room && (S.room.score.w || S.room.score.b)
    ? [bottom, other(bottom)].map(c => String(S.room.score[c]).replace('.5', '½').replace(/^0½/, '½')).join(' : ') : ''
  drawActions()
  refreshStatus()
  tickClock()
}

// ---------- Efeitos ----------
const calm = matchMedia('(prefers-reduced-motion: reduce)')
const SLIDE = 200
function slide(from, to) {
  if (calm.matches) return
  const a = cells[from].getBoundingClientRect(), b = cells[to].getBoundingClientRect()
  const piece = cells[to].querySelector('.piece')
  if (!piece || !a.width) return
  const x = a.x - b.x, y = a.y - b.y
  cells[to].style.zIndex = 2
  piece.animate([
    { transform: `translate(${x}px,${y}px) scale(1)` },
    { transform: `translate(${x / 2}px,${y / 2}px) scale(1.18)` },
    { transform: 'none' },
  ], { duration: SLIDE, easing: 'ease-in-out' }).finished.catch(() => {}).then(() => (cells[to].style.zIndex = ''))
}
function spark(style, frames, options) {
  const e = el('div', { className: 'spark' })
  Object.assign(e.style, style)
  document.body.append(e)
  e.animate(frames, { fill: 'both', ...options }).finished.catch(() => {}).then(() => e.remove())
}
/** Peça pousando: onda; captura: a peça se desfaz em estilhaços. */
function impact(square, captured, delay) {
  if (calm.matches) return
  const r = cells[square].getBoundingClientRect(), n = r.width
  if (!n) return
  spark({ left: r.x + 'px', top: r.y + 'px', width: n + 'px', height: n + 'px', borderRadius: '50%', border: '2px solid #fff' },
    [{ transform: 'scale(.6)', opacity: 0.9 }, { transform: `scale(${captured ? 2.4 : 1.6})`, opacity: 0 }], { duration: captured ? 480 : 320, delay, easing: 'ease-out' })
  if (!captured) return
  for (let i = 0; i < 20; i++) {
    const s = 5 + Math.random() * n * 0.2, a = Math.random() * 7, d = n * (0.6 + Math.random() * 1.1)
    spark({ left: r.x + n / 2 + 'px', top: r.y + n / 2 + 'px', width: s + 'px', height: s + 'px', background: i % 2 ? '#fff' : '#000', outline: '1px solid ' + (i % 2 ? '#000' : '#fff') },
      [{ transform: 'none', opacity: 1 }, { transform: `translate(${Math.cos(a) * d}px,${Math.sin(a) * d + n * 0.4}px) rotate(${a * 90}deg) scale(.3)`, opacity: 0 }],
      { duration: 420 + Math.random() * 280, delay, easing: 'cubic-bezier(.1,.7,.4,1)' })
  }
}
/** Onda que percorre o tabuleiro a partir de uma casa. */
function wave(origin, frames, step, duration) {
  if (calm.matches) return
  const xy = s => ['abcdefgh'.indexOf(s[0]), +s[1]]
  const [x, y] = xy(origin)
  for (const [s, cell] of Object.entries(cells)) {
    const [cx, cy] = xy(s)
    cell.animate(frames, { duration, delay: Math.hypot(cx - x, cy - y) * step, easing: 'ease-out', fill: 'backwards' })
  }
}

function go(n) {
  const last = S.game.moves.length
  n = Math.max(0, Math.min(last, n))
  view = n === last ? null : n
  sel = null
  draw()
}
$('#prev').onclick = () => go(ply() - 1)
$('#next').onclick = () => go(ply() + 1)
$('#flip').onclick = () => { flipped = !flipped; shown = null; draw() }

function refreshStatus() {
  if (!S?.game || $('#game').hidden) return
  const { game } = S, turn = turnOf(game.moves)
  let text
  if (S.mode === 'online' && !online) text = 'Sem conexão. Reconectando…'
  else if (game.status === 'over') {
    const { winner, reason } = game.result
    text = `${!winner ? 'Empate' : S.me ? (winner === S.me ? 'Você venceu' : 'Você perdeu') : `${winner === 'w' ? 'Brancas' : 'Pretas'} vencem`}: ${REASONS[reason]}`
  } else if (view !== null) text = 'Revendo a partida. Toque no tabuleiro para voltar'
  else {
    const check = at(game.moves).entries.at(-1).check ? 'Xeque! ' : ''
    const c = S.mode === 'local' && !S.me
    text = check + (S.me === turn ? 'Sua vez' : c ? `Vez das ${colorName(turn)}` : `Vez de ${S.names[turn]}`)
    if (S.mode === 'online' && S.me && game.offer === S.me) text += '. Empate oferecido'
  }
  $('#status').textContent = text
  document.title = S.mode === 'online' && game.status === 'playing' && S.me === turn ? '● Sua vez no xadrez' : 'Xadrez'
}

function drawActions() {
  const { game, mode, me } = S
  const out = []
  const add = (label, onclick, cls = '', disabled = false) => out.push(el('button', { className: 'btn ' + cls, textContent: label, onclick, disabled }))
  if (game.status === 'over') {
    if (mode !== 'online') add('Jogar de novo', again, 'primary')
    else if (me) {
      const r = S.room.rematch
      if (r[me]) add('Esperando o adversário…', null, 'primary', true)
      else add(r[other(me)] ? 'Aceitar revanche' : 'Revanche', () => act({ type: 'rematch' }), 'primary', sending)
    }
    add('Copiar partida (PGN)', () => {
      const names = mode === 'online' ? S.names : mode === 'ai' ? { [me]: myName(), [other(me)]: 'Computador' } : S.names
      const d = new Date()
      copy(toPgn(game, names, [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(n => String(n).padStart(2, '0')).join('.')), 'Partida copiada')
    })
  } else if (mode === 'local' || me) {
    const c = controls()
    if (mode === 'online' && game.offer === other(me)) {
      add('Aceitar empate', () => act({ type: 'accept' }), 'primary', sending)
      add('Recusar', () => act({ type: 'decline' }), '', sending)
    } else {
      if (myTurn() && claimable(game.moves)) add('Pedir empate por regra', () => act({ type: 'claim' }), 'primary')
      if (mode === 'online') add('Oferecer empate', async () => {
        if (await ask('Oferecer empate?', 'A oferta vale até o adversário responder ou jogar.', [['Oferecer', true, 'primary'], ['Cancelar', null, 'quiet']]) && S?.game === game) act({ type: 'offer' })
      }, '', sending || !canOffer(game, me))
      if (mode === 'local') add('Combinar empate', async () => {
        if (await ask('Empate de comum acordo?', 'Os dois jogadores precisam concordar.', [['Empatar', true, 'primary'], ['Cancelar', null, 'quiet']]) && S?.game === game) {
          const o = { ...game, offer: other(c) }
          update(apply(o, c, { type: 'accept' }, now()))
        }
      })
      if (mode !== 'online' && !game.tc) add('Voltar lance', undo, '', !game.moves.length || (mode === 'ai' && game.moves.length < (me === 'w' ? 1 : 2)))
      add('Desistir', async () => {
        const s = S, no = S.room?.no
        if (await ask('Desistir da partida?', mode === 'local' ? `As ${colorName(c)} perdem a partida.` : 'Você perde a partida.', [['Desistir', true, 'danger'], ['Continuar jogando', null, 'quiet']]) && S === s && S.room?.no === no && S.game.status === 'playing') act({ type: 'resign' })
      }, 'danger', sending)
    }
  }
  $('#actions').replaceChildren(...out)
}

function undo() {
  const { game } = S
  const n = S.mode === 'ai' && turnOf(game.moves) === S.me ? 2 : 1
  sel = view = shown = null
  update({ ...game, moves: game.moves.slice(0, -n), turnAt: now() })
  think()
}
function again() {
  const { mode, level, game, me } = S
  const next = me && other(me)
  begin({ mode, level, me: next, names: me ? { [next]: 'Você', [me]: 'Computador' } : S.names, game: newGame(game.tc, Date.now()) })
}

function update(game) {
  const old = S.game
  const news = old && game.moves.length === old.moves.length + 1
  const ended = old && old.status === 'playing' && game.status === 'over'
  S.game = game
  if (!old || old.moves.length !== game.moves.length || ended) { view = null; sel = null; if (drag?.moving) endDrag() }
  if (ended) asking?.(null)
  if (S.mode !== 'online') store.set('local', game.status === 'over' ? null : { mode: S.mode, me: S.me, level: S.level, names: S.names, game })
  const landed = shown === null // arrastada: já está na casa
  draw()
  const last = at(game.moves).entries.at(-1)
  if (!old && !game.moves.length) wave('a1', [{ opacity: 0, transform: 'scale(.7)' }, { opacity: 1, transform: 'none' }], 32, 260)
  if (news) impact(last.to, last.captured, landed ? 0 : SLIDE - 40)
  if (ended) {
    const loser = 'k' + (game.result.winner ? other(game.result.winner) : 'w')
    const king = Object.values(cells).find(c => c.dataset.piece === loser)
    wave(king.dataset.sq, [{ filter: 'invert(0)' }, { filter: 'invert(1)', offset: 0.1 }, { filter: 'invert(1)', offset: 0.7 }, { filter: 'invert(0)' }], 80, 480)
  }
  if (ended) beep(330, 0.35)
  else if (news) beep(at(game.moves).entries.at(-1).captured ? 220 : 180)
}

// ---------- Relógio ----------
let flagAsked = 0
function tickClock() {
  if (!S?.game) return
  const { game } = S
  for (const box of document.querySelectorAll('.player')) {
    const t = box.querySelector('time')
    if (!game.tc) { t.textContent = ''; continue }
    const ms = remaining(game, box.dataset.color, now())
    const sec = Math.ceil(ms / 1000)
    t.textContent = ms < 20000 && ms > 0 ? (Math.ceil(ms / 100) / 10).toFixed(1).replace('.', ',') : `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`
    t.classList.toggle('low', ms < 20000)
  }
  const checked = checkFlag(game, now())
  if (checked === game) return
  if (S.mode !== 'online') update(checked)
  else if (Date.now() - flagAsked > 1000) { flagAsked = Date.now(); S.conn?.refresh() } // quem decide é o servidor
}
setInterval(tickClock, 100)

// ---------- Som ----------
let audio
addEventListener('pointerdown', () => { audio ??= new AudioContext(); if (audio.state !== 'running') audio.resume().catch(() => {}) }, { passive: true })
function beep(freq, len = 0.09) {
  if (muted || audio?.state !== 'running') return
  const o = audio.createOscillator(), g = audio.createGain()
  o.type = 'triangle'
  o.frequency.value = freq
  g.gain.setValueAtTime(0.35, audio.currentTime)
  g.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + len)
  o.connect(g).connect(audio.destination)
  o.start()
  o.stop(audio.currentTime + len)
}
const soundLabel = () => ($('#sound').textContent = muted ? 'Sem som' : 'Com som')
$('#sound').onclick = () => { muted = !muted; store.set('muted', muted); soundLabel() }
soundLabel()

// ---------- Partida ----------
document.querySelectorAll('[data-home]').forEach(b => (b.onclick = () => {
  if (S?.mode === 'online' && S.game?.status === 'over') store.set('room', null)
  home()
}))
const paintBoard = name => {
  const [light, dark] = name === 'verde' ? ['#dfe6d3', '#55896f'] : ['#c8c8c8', '#808080']
  for (const c of Object.values(cells)) c.querySelector('.tile').src = tile(c.classList.contains('dark') ? dark : light)
}
$('.hero-pieces').innerHTML = svg('n', 'w')
function theme(name) {
  document.documentElement.dataset.theme = name
  paintBoard(name)
  $('#theme').textContent = name === 'verde' ? 'Tema: verde' : 'Tema: preto e branco'
  $('meta[name=theme-color]').content = name === 'verde' ? '#16302b' : '#000000'
}
theme(store.get('theme') || 'pb')
$('#theme').onclick = () => {
  const name = document.documentElement.dataset.theme === 'verde' ? 'pb' : 'verde'
  store.set('theme', name)
  theme(name)
}
$('#install').hidden = !/iPhone|iPad/.test(navigator.userAgent) || navigator.standalone === true
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {})
const invite = new URLSearchParams(location.search).get('sala')
if (invite && /^[a-z0-9]{6}$/i.test(invite)) openRoom(invite.toUpperCase())
else home()
