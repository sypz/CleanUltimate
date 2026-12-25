import { bestMove } from './engine.js'
onmessage = ({ data }) => postMessage({ id: data.id, move: bestMove(data.moves, data.level) })
