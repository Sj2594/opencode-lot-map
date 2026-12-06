// The memory path routing, checked without the plugin installed: the fixture file, its neighbours, and the board.
import { fileURLToPath } from 'node:url'
import { boardOf, notesOf } from '../src/board'
import type { Message } from '../src/board'
import { setupFrom } from '../src/lib/setup'

const setup = setupFrom({ memoryPaths: ['memory/'] })
const now = Date.now()
const at = (name: string): string => fileURLToPath(new URL(`../${name}`, import.meta.url))
const read = (id: string, path: string): Message => ({
  id,
  type: 'assistant',
  time: { created: now },
  content: [{ type: 'tool', id: `t-${id}`, name: 'read', time: { created: now, completed: now + 1 }, state: { status: 'completed', input: { path } } }],
})

const board = boardOf(
  [
    read('win', at('memory/notes.md')),
    read('unix', at('memory/notes.md').replaceAll('\\', '/')),
    read('not', at('notmemory/notes.md')),
    read('my', at('mymemory/notes.md')),
  ],
  setup,
)
const memory = board.counts.memory ?? 0
const files = board.counts.files ?? 0
const note = notesOf(board).find(n => n.station === 'memory')?.text
const ok = memory === 2 && files === 2 && note === 'memory/notes.md'

console.log(`memory ${memory}, files ${files}, note ${note ?? 'none'}`)
if (!ok) {
  console.error('memory path routing changed')
  process.exit(1)
}
