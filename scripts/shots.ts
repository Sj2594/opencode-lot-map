// Renders the README pictures from a made-up session: the desktop map and the braille panel, as PNGs.
// Usage: npx tsx scripts/shots.ts   (needs Chrome or Chromium; set CHROME to its path if it is not found)
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

import { boardOf, contextOf, notesOf } from '../src/board'
import type { Message } from '../src/board'
import { paintBraille, runsOf } from '../src/lib/braille'
import { drawMap } from '../src/lib/draw'
import { setupFrom } from '../src/lib/setup'
import { feedLines, nowLine, tallyLine, tintOf } from '../src/rows'

const CHROME = [
  process.env.CHROME,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
].filter((path): path is string => path !== undefined && path !== '')

const chrome = CHROME.find(path => {
  try {
    execFileSync(path, ['--version'], { stdio: 'ignore' })
    return true
  } catch {
    return false
  }
})
if (chrome === undefined) throw new Error('Chrome not found: set CHROME to the browser you want to use')

const docs = 'docs'
mkdirSync(docs, { recursive: true })
const scratch = mkdtempSync(join(tmpdir(), 'lot-map-shots-'))

/** Chrome draws the page at `width` x `height`, at twice the pixels, and leaves the picture at `out`. */
function shoot(page: string, out: string, width: number, height: number): void {
  try {
    execFileSync(
      chrome,
      [
        '--headless=new',
        '--disable-gpu',
        '--hide-scrollbars',
        '--no-first-run',
        '--no-default-browser-check',
        `--user-data-dir=${join(scratch, 'profile')}`,
        `--window-size=${width},${height}`,
        '--force-device-scale-factor=2',
        '--default-background-color=00000000',
        `--screenshot=${join(process.cwd(), out)}`,
        pathToFileURL(page).href,
      ],
      { stdio: 'ignore' },
    )
  } catch (error) {
    console.error(`could not render ${out}`, error)
    process.exitCode = 1
  }
}

// A fixed second keeps the pictures the same each time; the Agents note takes turns by the second.
const now = 1_700_000_000_000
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

const setup = setupFrom({ coreName: 'OPENCODE', theme: 'dark' })
const board = boardOf(messages, setup)
const percent = contextOf(messages, 200_000)
const drawn = percent === undefined ? board : { ...board, context: percent }

// --- the desktop map ---------------------------------------------------------------------------
const svg = join(scratch, 'lot-map.svg')
writeFileSync(svg, drawMap(drawn, now, setup, notesOf(drawn)))
shoot(svg, join(docs, 'lot-map.png'), 920, 860)

// --- the braille panel -------------------------------------------------------------------------
const width = 76
const cells = paintBraille(drawn, now, setup, width, 21, notesOf(drawn))
const nowRow = nowLine(drawn, setup)
const between = (left: string, right: string): string => ' '.repeat(Math.max(1, width - left.length - right.length))
const escaped = (text: string): string => text.replace(/[<>&]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' })[c] as string)
const inked = (text: string, color: string | undefined): string => `<span style="color:${color ?? '#ece7da'}">${escaped(text)}</span>`
const map = runsOf(cells)
  .map(line => line.map(run => inked(run.text, run.color)).join(''))
  .join('\n')
const feed = feedLines(drawn, setup, 6).map(row => {
  const left = ` ${row.station} ${row.text}`
  return `${escaped(row.mark)}${inked(left, tintOf(row.id, setup))}${between(`${row.mark}${left}`, row.took)}${escaped(row.took)}`
})
const lines = [
  map,
  '',
  escaped(`${nowRow.what}${between(nowRow.what, nowRow.meter)}${nowRow.meter}`),
  escaped(tallyLine(drawn, setup)),
  ...feed,
]
const html = join(scratch, 'terminal.html')
writeFileSync(
  html,
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><style>
html, body { margin: 0; background: #15161c; }
pre { margin: 0; padding: 20px 22px; color: #ece7da; font: 13px/1.35 ui-monospace, Consolas, monospace; }
</style></head><body><pre>${lines.join('\n')}</pre></body></html>`,
)
shoot(html, join(docs, 'terminal.png'), 660, 600)

rmSync(scratch, { recursive: true, force: true })
console.log(`wrote ${join(docs, 'lot-map.png')} and ${join(docs, 'terminal.png')}`)
