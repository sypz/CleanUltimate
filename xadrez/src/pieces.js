// Peças desenhadas para este app (viewBox 0 0 100 100).
const base = '<path d="M22 90h56v-7q0-6-8-7H30q-8 1-8 7z"/>'
const shapes = {
  p: `<path d="M34 77c2-12 9-17 10-28h12c1 11 8 16 10 28z"/><path d="M36 50h28v-5H36z"/><circle cx="50" cy="32" r="14"/>${base}`,
  r: `<path d="M31 77l4-36h30l4 36z"/><path d="M27 41V18h11v8h7v-8h10v8h7v-8h11v23z"/>${base}`,
  n: `<path d="M30 77c0-14 15-19 16-32-6 5-13 5-17 11-3 5-10 3-12-3-1-4 1-7 4-11l12-19 2-13 11 9c20 2 31 17 29 37 0 9-1 15-2 21z"/><circle class="eye" cx="41" cy="32" r="3"/>${base}`,
  b: `<path d="M35 77c1-8 6-12 7-20h16c1 8 6 12 7 20z"/><path d="M50 18c13 10 19 19 19 27 0 7-6 12-19 12s-19-5-19-12c0-8 6-17 19-27z"/><circle cx="50" cy="14" r="5"/><path class="cut" d="M50 30v16M42 38h16"/>${base}`,
  q: `<path d="M32 77l-15-44 17 15 4-26 12 23 12-23 4 26 17-15-15 44z"/><circle cx="16" cy="29" r="5"/><circle cx="37" cy="18" r="5"/><circle cx="63" cy="18" r="5"/><circle cx="84" cy="29" r="5"/>${base}`,
  k: `<path d="M34 77c-13-12-19-22-14-31 6-9 21-7 30 4 9-11 24-13 30-4 5 9-1 19-14 31z"/><path d="M46 42V26h-9v-8h9V9h8v9h9v8h-9v16z"/>${base}`,
}
export const names = { p: 'peão', r: 'torre', n: 'cavalo', b: 'bispo', q: 'dama', k: 'rei' }
export const svg = (type, color) =>
  `<svg class="piece ${color}" viewBox="0 0 100 100" aria-hidden="true">${shapes[type]}</svg>`
