// Offline check against a real session: read OpenCode's store and run the same board the panel draws.
import { DatabaseSync } from 'node:sqlite'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { boardOf, mcpSummary } from '../src/board'
import type { Message } from '../src/board'
import { setupFrom } from '../src/lib/setup'

const sid = process.argv[2]
if (sid === undefined) {
  console.error('usage: tsx scripts/live.ts <sessionID>')
  process.exit(1)
}

const db = new DatabaseSync(join(homedir(), '.local/share/opencode/opencode.db'), { readOnly: true })
const rows = db.prepare('select id, type, time_created, data from session_message where session_id = ? order by time_created').all(sid) as any[]
const parts = db.prepare('select message_id, ordinal, data from session_part where session_id = ? order by message_id, ordinal').all(sid) as any[]

const byMessage = new Map<string, any[]>()
for (const part of parts) {
  const list = byMessage.get(part.message_id) ?? []
  list.push(JSON.parse(part.data))
  byMessage.set(part.message_id, list)
}

const messages: Message[] = rows.map(row => {
  const data = JSON.parse(row.data)
  return {
    id: row.id,
    type: row.type,
    time: { created: row.time_created },
    text: data.text,
    ...(data.model !== undefined ? { model: data.model } : {}),
    ...(data.finish !== undefined ? { finish: data.finish } : {}),
    content: byMessage.get(row.id) ?? [],
  }
})

const setup = setupFrom({ coreName: 'OPENCODE' })
const board = boardOf(messages, setup)
console.log('messages', messages.length, 'entries', board.entries.length)
console.log('mcp:', mcpSummary(board))
console.log('stations:', board.counts)
for (const entry of board.entries.filter(e => e.server !== undefined).slice(-8)) {
  console.log(`${entry.status.padEnd(4)} ${entry.server} -> ${entry.label}`)
}
