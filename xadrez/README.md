# Xadrez

PWA de xadrez: salas online por link, contra o computador e dois no mesmo celular.

- `src/core.js`: regras (FIDE), empates e relógio. Roda igual no servidor e no celular.
- `src/rooms.js`: lógica das salas; o servidor valida cada lance.
- `supabase/`: banco e função `room`. `src/config.js` aponta para o projeto.
- `npm run dev`: abre em http://localhost:5173 com salas em memória.
- `npm test`, `npm run e2e` (Playwright) e `node test/fuzz.mjs 200 | python3 test/fuzz.py` (`pip install chess`).

A função importa `rooms.js`/`core.js` deste repositório por commit fixo. Mudou algum deles? Atualize o commit em
`supabase/functions/room/deno.json` e publique a função de novo.
