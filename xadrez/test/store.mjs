export function memoryStore() {
  const rows = new Map()
  return {
    rows,
    async create(code, room) {
      if (rows.has(code)) return false
      rows.set(code, { room: JSON.stringify(room), version: 1 })
      return true
    },
    async load(code) {
      const r = rows.get(code)
      return r ? { room: JSON.parse(r.room), version: r.version } : null
    },
    async save(code, room, version) {
      await new Promise(r => setTimeout(r, 0))
      if (rows.get(code).version !== version) return false
      rows.set(code, { room: JSON.stringify(room), version: version + 1 })
      return true
    },
  }
}
