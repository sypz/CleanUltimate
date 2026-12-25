import { handle } from './rooms.js'

const URL_ = Deno.env.get('SUPABASE_URL')!
const SECRET = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const auth = { apikey: SECRET, authorization: `Bearer ${SECRET}`, 'content-type': 'application/json' }
const cors = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'content-type, apikey, authorization',
  'access-control-allow-methods': 'POST, OPTIONS',
  'access-control-max-age': '86400',
}

async function rest(path: string, method = 'GET', body?: unknown, headers = {}) {
  const res = await fetch(`${URL_}/rest/v1/${path}`, {
    method, headers: { ...auth, ...headers }, body: body && JSON.stringify(body),
  })
  if (!res.ok) throw new Error(`banco ${res.status}: ${await res.text()}`)
  return res.json()
}

const store = {
  create: (code: string, room: unknown) => rest('rpc/create_room', 'POST', { p_code: code, p_room: room }),
  load: async (code: string) => (await rest(`rooms?code=eq.${code}&select=room,version`))[0] ?? null,
  save: async (code: string, room: unknown, version: number) =>
    (await rest(`rooms?code=eq.${code}&version=eq.${version}&select=version`, 'PATCH',
      { room, version: version + 1, updated_at: new Date().toISOString() },
      { prefer: 'return=representation' })).length === 1,
}

const notify = (code: string, v: number) =>
  fetch(`${URL_}/realtime/v1/api/broadcast`, {
    method: 'POST', headers: auth,
    body: JSON.stringify({ messages: [{ topic: `sala-${code}`, event: 'mudou', payload: { v }, private: false }] }),
  }).then(async r => { if (!r.ok) console.error('aviso', r.status, await r.text()) }, e => console.error('aviso', e))

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors })
  const reply = (status: number, body: unknown) => Response.json(body, { status, headers: { ...cors, 'cache-control': 'no-store' } })
  if (req.method !== 'POST') return reply(405, { error: 'pedido' })
  try {
    const text = await req.text()
    if (text.length > 2000) return reply(413, { error: 'pedido' })
    let data
    try { data = JSON.parse(text) } catch { return reply(400, { error: 'pedido' }) }
    const { status, body, changed } = await handle(data, store)
    // @ts-ignore EdgeRuntime existe no Supabase
    if (changed) EdgeRuntime.waitUntil(notify(body.code, body.version))
    return reply(status, body)
  } catch (e) {
    console.error(e)
    return reply(500, { error: 'servidor' })
  }
})
