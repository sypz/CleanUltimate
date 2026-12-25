# Xadrez

PWA de xadrez: salas online por link, contra o computador e dois no mesmo celular.

- `src/core.js`: regras (FIDE), empates e relógio. Roda igual no servidor e no celular.
- `src/rooms.js`: lógica das salas; o servidor valida cada lance.
- `supabase/`: banco e função `room`. `src/config.js` aponta para o projeto.
- `npm run dev`: abre em http://localhost:5173 com salas em memória.
- `npm test`, `npm run e2e` (Playwright) e `node test/fuzz.mjs 200 | python3 test/fuzz.py` (`pip install chess`).

Ao mudar `core.js` ou `rooms.js`, publique também a função `room` (index.ts, deno.json e os dois arquivos lado a lado).
