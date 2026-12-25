// Gera os ícones do app: node test/icons.cjs
const { chromium } = require('playwright')
;(async () => {
  const { svg } = await import('../src/pieces.js')
  const b = await chromium.launch()
  for (const s of [180, 192, 512]) {
    const p = await b.newPage({ viewport: { width: s, height: s } })
    await p.setContent(`<style>body{margin:0;background:conic-gradient(#55896f 25%,#dfe6d3 0 50%,#55896f 0 75%,#dfe6d3 0);display:grid;place-items:center;height:100vh}svg{width:66%;fill:#f6bd3f;stroke:#16302b;stroke-width:4;stroke-linejoin:round}.eye{fill:#16302b;stroke:none}</style>${svg('n', 'w')}`)
    await p.screenshot({ path: `${__dirname}/../public/icon-${s}.png` })
  }
  await b.close()
})()
