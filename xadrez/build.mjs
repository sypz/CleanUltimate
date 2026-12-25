import { build } from 'esbuild'
import { Resvg } from '@resvg/resvg-js'
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { svg } from './src/pieces.js'
await rm('dist', { recursive: true, force: true })
await mkdir('dist', { recursive: true })
await cp('public', 'dist', { recursive: true })
await cp('node_modules/@fontsource-variable/bricolage-grotesque/files/bricolage-grotesque-latin-wght-normal.woff2', 'dist/font.woff2')
await build({
  entryPoints: ['src/app.js', 'src/worker.js'], outdir: 'dist', bundle: true, minify: true,
  format: 'iife', target: ['safari16', 'chrome110'], legalComments: 'none',
})
const icon = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 150 150"><path d="M0 0h150v150H0z"/><g transform="translate(25 25)" fill="#fff">${svg('n', 'w').replace(/<\/?svg[^>]*>/g, '').replace('class="cut"', 'fill="none" stroke="#000" stroke-width="5" stroke-linecap="round"').replace('class="eye"', 'fill="#000"')}</g></svg>`
for (const s of [180, 192, 512]) await writeFile(`dist/icon-${s}.png`, new Resvg(icon, { fitTo: { mode: 'width', value: s } }).render().asPng())
// A versão do cache muda sozinha quando qualquer arquivo muda.
const hash = createHash('sha256')
for (const f of ['app.js', 'worker.js', 'index.html', 'style.css']) hash.update(await readFile('dist/' + f))
await writeFile('dist/sw.js', (await readFile('public/sw.js', 'utf8')).replace('__V__', hash.digest('hex').slice(0, 12)))
