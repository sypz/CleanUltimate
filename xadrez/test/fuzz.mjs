// Gera partidas aleatórias com o nosso motor; test/fuzz.py confere cada posição com python-chess.
import { at, autoEnd, canMate, claimable } from '../src/core.js'
let seed = Number(process.argv[3] || 1)
const rnd = n => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return Math.floor(seed / 2 ** 32 * n) }
for (let g = 0; g < Number(process.argv[2] || 300); g++) {
  const moves = [], plies = []
  let end = null
  while (!end && moves.length < 700) {
    const legal = at(moves).chess._moves()
    const lans = legal.map(m => String.fromCharCode(97 + (m.from & 7)) + (8 - (m.from >> 4)) + String.fromCharCode(97 + (m.to & 7)) + (8 - (m.to >> 4)) + (m.promotion || ''))
    // Metade das partidas embaralha peças, para provocar repetições e 75 lances.
    const quiet = g % 2 && moves.length > 40 ? legal.map((m, i) => (m.piece !== 'p' && !m.captured ? lans[i] : null)).filter(Boolean) : []
    const back = g % 4 === 3 && moves.length > 41 && moves.at(-2).slice(2, 4) + moves.at(-2).slice(0, 2)
    const pick = back && quiet.includes(back) && rnd(3) ? back : quiet.length ? quiet[rnd(quiet.length)] : lans[rnd(lans.length)]
    const ply = { legal: lans.sort().join(' '), claim: claimable(moves), w: canMate(at(moves).chess, 'w'), b: canMate(at(moves).chess, 'b') }
    moves.push(pick)
    plies.push(ply)
    end = autoEnd(moves)
    ply.after = at(moves).entries.at(-1).fen
    ply.san = at(moves).entries.at(-1).san
  }
  console.log(JSON.stringify({ moves, plies, end }))
}
