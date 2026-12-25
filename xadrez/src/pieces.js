// Peças desenhadas para este app (viewBox 0 0 100 100). "cut" são os detalhes na cor oposta.
const base = '<path d="M17 93v-6q0-7 8-8h50q8 1 8 8v6z"/>'
const shapes = {
  p: `<path d="M39 54h22c1 11 9 17 13 25H26c4-8 12-14 13-25z"/><path d="M31 47h38v8H31z"/><circle cx="50" cy="33" r="15.5"/>${base}`,
  r: `<path d="M33 40h34l4 39H29z"/><path d="M22 12h14v9h8v-9h12v9h8v-9h14v21l-9 9H31l-9-9z"/><path class="cut" d="M35 42h30M33 68h34"/>${base}`,
  n: `<path d="M28 79c-1-16 17-21 18-34-6 5-12 5-17 11-4 6-12 4-14-3-1-5 1-8 4-12l14-21 1-14 13 9c23 2 36 21 34 45 0 8-1 14-3 19z"/><path class="cut" d="M58 24c11 7 16 20 14 38"/><circle class="eye" cx="38" cy="32" r="4"/>${base}`,
  b: `<path d="M40 66h20c1 6 5 9 9 13H31c4-4 8-7 9-13z"/><path d="M50 16c15 11 22 21 22 31 0 8-5 13-9 15H37c-4-2-9-7-9-15 0-10 7-20 22-31z"/><path d="M33 61h34v7H33z"/><circle cx="50" cy="11" r="6"/><path class="cut" d="M59 27L48 45"/>${base}`,
  q: `<path d="M27 79L11 33l19 17 5-32 15 28 15-28 5 32 19-17-16 46z"/><circle cx="11" cy="29" r="6"/><circle cx="35" cy="14" r="6"/><circle cx="65" cy="14" r="6"/><circle cx="89" cy="29" r="6"/><path class="cut" d="M28 67q22-6 44 0"/>${base}`,
  k: `<path d="M31 79C13 66 9 53 16 44c8-10 26-9 34 5 8-14 26-15 34-5 7 9 3 22-15 35z"/><path d="M45 5h10v9h10v9H55v14H45V23H35v-9h10z"/><path class="cut" d="M31 69q19-6 38 0M50 51v13"/>${base}`,
}
export const names = { p: 'peão', r: 'torre', n: 'cavalo', b: 'bispo', q: 'dama', k: 'rei' }
// As peças e as casas são <img>: o modo escuro forçado de alguns navegadores
// (Brave, Dark Reader) repinta HTML e SVG, deixando as duas cores iguais, mas não mexe em imagens.
// Pretas: bloco preto com contorno branco só por fora. Brancas: o inverso.
export function markup(type, color) {
  const [fill, cut] = color === 'w' ? ['#fff', '#000'] : ['#000', '#fff']
  const halo = color === 'b' ? `<g stroke="#fff" stroke-width="10">${shapes[type]}</g>` : ''
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-6 -6 112 112" fill="${fill}" stroke="#000" stroke-width="4.5" stroke-linejoin="round" stroke-linecap="round"><style>.cut{fill:none;stroke:${cut};stroke-width:5}.eye{fill:${cut};stroke:none}</style>${halo}<g>${shapes[type]}</g></svg>`
}
const uri = s => 'data:image/svg+xml,' + encodeURIComponent(s)
export const svg = (type, color) =>
  `<img class="piece ${color}" src="${uri(markup(type, color))}" alt="" draggable="false">`
export const tile = color =>
  uri(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1" preserveAspectRatio="none"><path fill="${color}" d="M0 0h1v1H0z"/></svg>`)
