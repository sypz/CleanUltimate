import { build } from 'esbuild'
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
await rm('dist', { recursive: true, force: true })
await mkdir('dist', { recursive: true })
await cp('public', 'dist', { recursive: true })
await cp('node_modules/@fontsource-variable/bricolage-grotesque/files/bricolage-grotesque-latin-wght-normal.woff2', 'dist/font.woff2')
await build({
  entryPoints: ['src/app.js', 'src/worker.js'], outdir: 'dist', bundle: true, minify: true,
  format: 'iife', target: ['safari16', 'chrome110'], legalComments: 'none',
})
// A versão do cache muda sozinha quando qualquer arquivo muda.
const hash = createHash('sha256')
for (const f of ['app.js', 'worker.js', 'index.html', 'style.css']) hash.update(await readFile('dist/' + f))
await writeFile('dist/sw.js', (await readFile('public/sw.js', 'utf8')).replace('__V__', hash.digest('hex').slice(0, 12)))
