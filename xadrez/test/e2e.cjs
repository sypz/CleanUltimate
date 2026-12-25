// Dois navegadores jogando de verdade contra o servidor local.
// BASE=http://xadrez.test:5188 usa o servidor de produção (o app só usa o local em "localhost").
const { chromium } = require('playwright')
const { spawn } = require('node:child_process')
const assert = require('node:assert/strict')
const PORT = 5188, BASE = process.env.BASE || `http://localhost:${PORT}`
const only = process.argv[2]
const phone = { viewport: { width: 402, height: 780 }, hasTouch: true, isMobile: true }

const boardOf = p => p.$$eval('.sq', c => c.map(x => x.dataset.sq + (x.dataset.piece || '')).sort().join(' '))
const status = (p, re) => p.waitForFunction(s => new RegExp(s).test(document.querySelector('#status').textContent), re, { timeout: 25000 })
  .catch(async () => { throw new Error(`esperava "${re}", estava "${await p.textContent('#status')}"`) })
const plies = (p, n) => p.waitForFunction(k => document.querySelectorAll('#list button').length === k, n, { timeout: 25000 })
async function tap(p, lan) {
  await p.click(`[data-sq=${lan.slice(0, 2)}]`)
  await p.click(`[data-sq=${lan.slice(2, 4)}]`)
  if (lan[4]) await p.click(`#ask [aria-label=${{ q: 'dama', r: 'torre', b: 'bispo', n: 'cavalo' }[lan[4]]}]`)
}
async function play(w, b, moves, from = 0) {
  for (const [i, m] of moves.split(' ').entries()) {
    const n = from + i
    await status(n % 2 ? b : w, 'Sua vez')
    await tap(n % 2 ? b : w, m)
    await Promise.all([plies(w, n + 1), plies(b, n + 1)])
  }
}
const act = (p, t) => p.click(`#actions >> text="${t}"`)
const choose = (p, t) => p.click(`#ask >> text="${t}"`)

async function room(browser, errors, clock = 'Sem relógio') {
  const people = []
  for (const name of ['Ana', 'Beto']) {
    const p = await (await browser.newContext(phone)).newPage()
    p.setDefaultTimeout(25000)
    p.on('pageerror', e => errors.push(e))
    people.push(p)
    if (name === 'Ana') {
      await p.goto(BASE)
      await p.fill('#name', name)
      await p.click('#create')
      await p.click('#setup >> text=Brancas')
      await p.click(`#setup >> text="${clock}"`)
      await p.click('#setup .primary')
      await p.waitForSelector('#lobby-code:visible')
    } else {
      await p.goto(people[0].url())
      await p.click('#enter')
      await p.fill('#ask input', name)
      await p.click('#ask .primary')
    }
  }
  await people[0].click('#start')
  await Promise.all(people.map(p => p.waitForSelector('#game:visible')))
  return people
}

const tests = {
  async 'mate, placar e revanche com cores trocadas'(b, e) {
    const [w, k] = await room(b, e)
    assert.equal(await w.textContent('#top b'), 'Beto')
    assert.equal(await k.$eval('.sq', x => x.dataset.sq), 'h1')
    await play(w, k, 'f2f3 e7e5 g2g4 d8h4')
    await status(w, 'Você perdeu: xeque-mate'); await status(k, 'Você venceu: xeque-mate')
    await act(k, 'Revanche'); await act(w, 'Aceitar revanche')
    await status(k, 'Sua vez')
    assert.equal(await k.textContent('#score'), '1 : 0')
    await play(k, w, 'e2e4 e7e5')
  },
  async 'roque, en passant, promoção e arrastar'(b, e) {
    const [w, k] = await room(b, e)
    await play(w, k, 'e2e4 a7a6 e4e5 d7d5 e5d6 b8c6 g1f3 g8f6 f1c4 h7h6 e1g1 h6h5 d6c7 h5h4 c7d8n e8d8')
    assert.match(await w.$eval('#list', x => x.textContent), /exd6.*O-O.*cxd8=C/)
    assert.equal(await w.getAttribute('[data-sq=f1]', 'data-piece'), 'rw')
    const c = async s => { const r = await w.locator(`[data-sq=${s}]`).boundingBox(); return [r.x + r.width / 2, r.y + r.height / 2] }
    await status(w, 'Sua vez')
    await w.mouse.move(...await c('d2')); await w.mouse.down(); await w.mouse.move(...await c('d3')); await w.mouse.move(...await c('d5')); await w.mouse.up()
    assert.equal(await w.locator('.drag').count(), 0) // solto em casa ilegal: volta
    assert.equal(await w.getAttribute('[data-sq=d2]', 'data-piece'), 'pw')
    await w.mouse.move(...await c('d2')); await w.mouse.down(); await w.mouse.move(...await c('d3')); await w.mouse.move(...await c('d4')); await w.mouse.up()
    await plies(k, 17)
    assert.equal(await boardOf(w), await boardOf(k))
  },
  async 'fora da vez, recarregar e revisar'(b, e) {
    const [w, k] = await room(b, e)
    await k.click('[data-sq=e7]'); await k.click('[data-sq=e5]')
    assert.equal(await k.getAttribute('[data-sq=e7]', 'data-piece'), 'pb')
    await play(w, k, 'e2e4 e7e5')
    await w.reload(); await k.reload()
    await status(w, 'Sua vez'); await play(w, k, 'g1f3', 2)
    await w.click('#prev'); await w.click('#prev'); await status(w, 'Revendo')
    assert.equal(await w.getAttribute('[data-sq=e7]', 'data-piece'), 'pb')
    await status(k, 'Sua vez'); await tap(k, 'b8c6'); await status(w, 'Sua vez')
    await w.click('#game [data-home]'); await w.click('#resume'); await status(w, 'Sua vez')
    const c = await (await b.newContext(phone)).newPage() // terceiro: só assiste
    await c.goto(k.url()); await status(c, 'Vez de Ana')
    assert.equal(await c.locator('#actions button').count(), 0)
  },
  async 'internet cai no meio do lance'(b, e) {
    const [w, k] = await room(b, e)
    let drop = 2 // o servidor recebe, mas a resposta se perde
    await w.route('**/room', async r => {
      if (r.request().postData().includes('"move"') && drop-- > 0) { await r.fetch(); return r.abort() }
      return r.continue()
    })
    await tap(w, 'e2e4')
    await status(k, 'Sua vez'); await tap(k, 'e7e5')
    await status(w, 'Sua vez'); await plies(w, 2)
    await play(w, k, 'g1f3 b8c6', 2)
    await status(w, 'Sua vez'); await w.context().setOffline(true) // sem internet nenhuma
    await tap(w, 'f1c4'); await status(w, 'Reconectando'); await w.context().setOffline(false)
    await status(k, 'Sua vez'); await play(w, k, 'g8f6', 5)
    assert.equal(await boardOf(w), await boardOf(k))
  },
  async 'empate oferecido, recusado, aceito; e repetição'(b, e) {
    const [w, k] = await room(b, e)
    await play(w, k, 'e2e4 e7e5')
    await act(w, 'Oferecer empate'); await choose(w, 'Oferecer')
    await act(k, 'Recusar')
    await w.waitForFunction(() => !document.querySelector('#status').textContent.includes('oferecido'))
    assert.ok(await w.isDisabled('#actions >> text="Oferecer empate"'))
    await play(w, k, 'g1f3 g8f6 f3g1 f6g8 g1f3 g8f6 f3g1', 2)
    await status(k, 'Sua vez'); await tap(k, 'f6g8'); await choose(k, 'Jogar e continuar')
    await status(w, 'Sua vez'); await act(w, 'Pedir empate por regra')
    await status(k, 'Empate: posição repetida 3 vezes'); await status(w, 'Empate')
    await act(w, 'Revanche'); await act(k, 'Aceitar revanche'); await status(k, 'Sua vez')
    await act(k, 'Oferecer empate'); await choose(k, 'Oferecer'); await act(w, 'Aceitar empate')
    await status(k, 'Empate: comum acordo')
    assert.equal(await w.textContent('#score'), '1 : 1')
    await act(k, 'Revanche'); await act(w, 'Aceitar revanche'); await status(w, 'Sua vez')
    await act(k, 'Desistir'); await choose(k, 'Desistir'); await status(w, 'Você venceu: desistência')
  },
  async 'partidas aleatórias: as duas telas sempre iguais'(b, e) {
    const [w, k] = await room(b, e)
    let seed = 11
    const rnd = n => (seed = (seed * 48271) % 2147483647) % n
    for (let n = 0; n < (process.env.BASE ? 14 : 70); n++) {
      const me = n % 2 ? k : w
      await status(me, 'Sua vez|Empate|Você')
      if (/Empate|venceu|perdeu/.test(await me.textContent('#status'))) break
      const own = await me.$$eval(`.sq[data-piece$=${n % 2 ? 'b' : 'w'}]`, x => x.map(c => c.dataset.sq))
      for (;;) {
        await me.click(`[data-sq=${own.splice(rnd(own.length), 1)[0]}]`)
        const to = await me.$$eval('.sq.to', x => x.map(c => c.dataset.sq))
        if (!to.length) continue
        await me.click(`[data-sq=${to[rnd(to.length)]}]`)
        break
      }
      await me.waitForTimeout(30)
      if (await me.isVisible('#ask')) await me.click('#ask .btn >> nth=0')
      await Promise.all([plies(w, n + 1), plies(k, n + 1)])
      assert.equal(await boardOf(w), await boardOf(k), 'telas diferentes no lance ' + n)
    }
  },
  async 'tempo esgota sozinho nas duas telas'(b, e) {
    const [w, k] = await room(b, e, '3 min + 2 s')
    await play(w, k, 'e2e4 e7e5')
    // Adianta o relógio do servidor local em 3 minutos.
    if (process.env.BASE) return
    await fetch(BASE + '/avancar?ms=181000')
    await status(w, 'Você perdeu: tempo'); await status(k, 'Você venceu: tempo')
    assert.equal(await k.textContent('#top time'), '0:00')
  },
  async 'contra o computador, voltar lance, dois no celular, sem internet'(b, e) {
    const ctx = await b.newContext(phone), p = await ctx.newPage()
    p.on('pageerror', x => e.push(x))
    await p.goto(BASE); await p.waitForFunction(() => navigator.serviceWorker?.controller, null, { timeout: 8000 })
    await ctx.setOffline(true); await p.reload()
    await p.click('#vs-ai'); await p.click('#setup >> text=Pretas'); await p.click('#setup >> text=Fácil'); await p.click('#setup .primary')
    await plies(p, 1); await status(p, 'Sua vez'); await tap(p, 'e7e5').catch(() => {}); await plies(p, 3)
    await act(p, 'Voltar lance'); await plies(p, 1)
    await p.reload(); await p.click('#resume'); await status(p, 'Sua vez')
    await act(p, 'Desistir'); await choose(p, 'Desistir'); await status(p, 'Você perdeu')
    await act(p, 'Jogar de novo'); await status(p, 'Sua vez')
    await p.click('#game [data-home]'); await p.click('#vs-local'); await p.click('#setup .primary')
    for (const m of 'e2e4 e7e5 f1c4 b8c6 d1h5 g8f6 h5f7'.split(' ')) await tap(p, m)
    await status(p, 'Brancas vencem: xeque-mate')
    await p.click('#game [data-home]'); await p.fill('#code', 'ABCDEF'); await p.click('#join button')
    await p.waitForFunction(() => /Sem conexão/.test(document.querySelector('#toast').textContent))
  },
}

;(async () => {
  const server = spawn('node', [__dirname + '/server.mjs'], { env: { ...process.env, PORT }, stdio: ['ignore', 'pipe', 'inherit'] })
  await new Promise(r => server.stdout.once('data', r))
  const browser = await chromium.launch(process.env.BASE && {
    proxy: process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY, bypass: new URL(BASE).hostname } : undefined,
    args: [`--host-resolver-rules=MAP ${new URL(BASE).hostname} 127.0.0.1`, `--unsafely-treat-insecure-origin-as-secure=${BASE}`],
  })
  let bad = 0
  const list = Object.entries(tests).filter(([n]) => !only || n.includes(only))
  const clockTest = list.filter(([n]) => n.startsWith('tempo'))
  const run = async ([name, f]) => {
    const errors = []
    try { await f(browser, errors); assert.deepEqual(errors, []); console.log('ok   ', name) } catch (x) { bad++; console.log('FALHA', name, '\n', x.stack.slice(0, 900), errors) }
  }
  await Promise.all(list.filter(t => !clockTest.includes(t)).map(run))
  for (const t of clockTest) await run(t)
  await browser.close()
  server.kill()
  process.exit(bad ? 1 : 0)
})()
