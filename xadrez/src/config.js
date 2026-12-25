const local = ['localhost', '127.0.0.1'].includes(location.hostname)
const PROJECT = 'wetnbslqcwlehhrfumpb.supabase.co'
// Chave publicável: feita para ficar no navegador, não dá acesso ao banco.
export const KEY = local ? '' : 'sb_publishable_DPYCrjnMXq3V-h_9zmjmQQ_-54Xnq7Y'
export const API = local ? '/room' : `https://${PROJECT}/functions/v1/room`
export const REALTIME = local ? '' : `wss://${PROJECT}/realtime/v1/websocket?apikey=${KEY}&vsn=1.0.0`
