// Offline smoke test: a made-up session through the same board and drawing the panel uses.
import { boardOf, mcpNote, mcpSummary } from '../src/board'
import type { Message } from '../src/board'
import { paintBraille, rowsOf } from '../src/lib/braille'
import { setupFrom } from '../src/lib/setup'
import { foldRows } from '../src/lib/feed'

const setup = setupFrom({ coreName: 'OPENCODE' })
const now = Date.now()
const messages: Message[] = [
  { id: 'u1', type: 'user', time: { created: now - 9000 }, text: 'read the config' },
  {
    id: 'a1',
    type: 'assistant',
    time: { created: now - 8000 },
    model: { id: 'deepseek-v4.1-flash', providerID: 'opencode-go' },
    content: [
      { type: 'tool', id: 't1', name: 'read', time: { created: now - 7000, completed: now - 6500 }, state: { status: 'completed', input: { filePath: '/repo/src/config.ts' } } },
      { type: 'tool', id: 't2', name: 'bash', time: { created: now - 6000, completed: now - 5000 }, state: { status: 'completed', input: { command: 'rg TODO src' } } },
      { type: 'tool', id: 't3', name: 'webfetch', time: { created: now - 4000 }, state: { status: 'running', input: { url: 'https://example.com/x' } } },
      { type: 'tool', id: 't5', name: 'sharp-search_fetch', time: { created: now - 3500, completed: now - 3000 }, state: { status: 'completed', input: { url: 'https://example.com/y' } } },
      { type: 'tool', id: 't6', name: 'chrome-devtools_click', time: { created: now - 3200 }, state: { status: 'running', input: {} } },
      { type: 'tool', id: 't7', name: 'execute', time: { created: now - 3000, completed: now - 2500 }, state: { status: 'completed', input: { code: 'const r = await tools["sharp-search"].search({ query: "x" })' } } },
    ],
  },
  { id: 'u2', type: 'user', time: { created: now - 3000 }, text: 'now the tests' },
  {
    id: 'a2',
    type: 'assistant',
    time: { created: now - 2000 },
    model: { id: 'deepseek-v4.1-flash', providerID: 'opencode-go' },
    content: [
      { type: 'tool', id: 't4', name: 'bash', time: { created: now - 1000, completed: now - 400 }, state: { status: 'error', input: { command: 'npm test' } } },
    ],
  },
]

const board = boardOf(messages, setup)
const size = { columns: 76, rows: 21 }
const rows = rowsOf(paintBraille(board, now, setup, size.columns, size.rows, mcpNote(board)))
console.log(rows.join('\n'))
console.log('---')
console.log('counts', board.counts)
console.log('faults', board.faults)
console.log('mcp', mcpSummary(board))
for (const row of foldRows(board.entries, 6)) console.log(`${setup.t.stations[row.entry.station]}: ${row.entry.label}`)
