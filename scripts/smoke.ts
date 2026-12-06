// Offline smoke test: a made-up session through the same board and drawing the panel uses.
import { boardOf, contextOf, mcpSummary, notesOf } from '../src/board'
import type { Message } from '../src/board'
import { paintBraille, rowsOf } from '../src/lib/braille'
import { setupFrom } from '../src/lib/setup'
import { feedLines, nowLine, tallyLine } from '../src/rows'

const setup = setupFrom({ coreName: 'OPENCODE' })
const now = Date.now()
const tokens = { input: 4200, output: 900, reasoning: 0, cache: { read: 31000, write: 2600 } }
const messages: Message[] = [
  { id: 'u1', type: 'user', time: { created: now - 9000 }, text: 'read the config' },
  {
    id: 'a1',
    type: 'assistant',
    time: { created: now - 8000 },
    model: { id: 'deepseek-v4.1-flash', providerID: 'opencode-go' },
    tokens,
    content: [
      { type: 'tool', id: 't1', name: 'read', time: { created: now - 7000, completed: now - 6500 }, state: { status: 'completed', input: { filePath: '/repo/src/config.ts' } } },
      { type: 'tool', id: 't2', name: 'bash', time: { created: now - 6000, completed: now - 5000 }, state: { status: 'completed', input: { command: 'rg TODO src' } } },
      { type: 'tool', id: 't3', name: 'webfetch', time: { created: now - 4000 }, state: { status: 'running', input: { url: 'https://example.com/x' } } },
      { type: 'tool', id: 't5', name: 'sharp-search_fetch', time: { created: now - 3500, completed: now - 3000 }, state: { status: 'completed', input: { url: 'https://example.com/y' } } },
      { type: 'tool', id: 't6', name: 'chrome-devtools_click', time: { created: now - 3200 }, state: { status: 'running', input: {} } },
      { type: 'tool', id: 't8', name: 'skill', time: { created: now - 3100, completed: now - 2900 }, state: { status: 'completed', input: { id: 'code-review' } } },
      { type: 'tool', id: 't9', name: 'subagent', time: { created: now - 2800 }, state: { status: 'running', input: { agent: 'general', description: 'Standards review v0.4.0..v0.5.0' } } },
      { type: 'tool', id: 't10', name: 'subagent', time: { created: now - 2750 }, state: { status: 'streaming', input: { agent: 'explore', description: 'Dependency audit across the tree' } } },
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
const percent = contextOf(messages, 200_000)
const drawn = percent === undefined ? board : { ...board, context: percent }
const size = { columns: 76, rows: 21 }
const rows = rowsOf(paintBraille(drawn, now, setup, size.columns, size.rows, notesOf(drawn)))
console.log(rows.join('\n'))
console.log('---')
const nowRow = nowLine(drawn, setup)
console.log(`${nowRow.what}${' '.repeat(Math.max(1, 76 - nowRow.what.length - nowRow.meter.length))}${nowRow.meter}`)
console.log(tallyLine(drawn, setup))
for (const row of feedLines(drawn, setup, 6)) {
  const left = ` ${row.station} ${row.text}`
  console.log(`${row.mark}${left}${' '.repeat(Math.max(1, 76 - row.mark.length - left.length - row.took.length))}${row.took}`)
}
console.log('---')
console.log('counts', board.counts)
console.log('faults', board.faults)
console.log('mcp', mcpSummary(board))
