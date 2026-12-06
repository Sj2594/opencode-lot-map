// A local preview server for the map: the same board and drawing as the panel, in a browser.
// Usage: tsx scripts/preview.ts [sessionID] [--port 4317]
import { spawn } from 'node:child_process'
import { createServer } from 'node:http'
import { DatabaseSync } from 'node:sqlite'
import { homedir } from 'node:os'
import { join } from 'node:path'

import { boardOf, mcpSummary, notesOf } from '../src/board'
import type { Message } from '../src/board'
import { drawMap } from '../src/lib/draw'
import { foldRows } from '../src/lib/feed'
import { setupFrom } from '../src/lib/setup'

const args = process.argv.slice(2)
const portIndex = args.indexOf('--port')
const port = portIndex >= 0 ? Number(args[portIndex + 1]) : 4317
const sessionID = args.find((arg, i) => !arg.startsWith('--') && i !== portIndex + 1 && i !== portIndex)

const db = new DatabaseSync(join(homedir(), '.local/share/opencode/opencode.db'), { readOnly: true })
const setup = setupFrom({ coreName: 'OPENCODE', theme: 'dark' })

function latestSession(): string {
  const row = db.prepare('select id from session_v2 order by time_updated desc limit 1').get() as { id: string } | undefined
  if (row === undefined) throw new Error('no session in the store')
  return row.id
}

function state(id: string): { svg: string; feed: string[] } {
  const rows = db.prepare('select id, type, time_created, data from session_message where session_id = ? order by time_created').all(id) as any[]
  const parts = db.prepare('select message_id, ordinal, data from session_part where session_id = ? order by message_id, ordinal').all(id) as any[]
  const byMessage = new Map<string, any[]>()
  for (const part of parts) {
    const list = byMessage.get(part.message_id) ?? []
    list.push(JSON.parse(part.data))
    byMessage.set(part.message_id, list)
  }
  const messages: Message[] = rows.map(row => {
    const data = JSON.parse(row.data)
    return { id: row.id, type: row.type, time: { created: row.time_created }, text: data.text, model: data.model, finish: data.finish, content: byMessage.get(row.id) ?? [] }
  })
  const board = boardOf(messages, setup)
  const feed = foldRows(board.entries, 12).map(row => `${setup.t.stations[row.entry.station]}: ${row.entry.label}${row.times > 1 ? ` +${row.times - 1}` : ''}`)
  return { svg: drawMap(board, Date.now(), setup, notesOf(board)), feed: [`MCP: ${mcpSummary(board)}`, ...feed] }
}

const page = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>lot-map preview</title>
<style>
  html, body { margin: 0; height: 100%; background: #15161c; color: #ece7da; font: 14px/1.45 ui-monospace, SFMono-Regular, Menlo, monospace; }
  main { display: flex; gap: 28px; align-items: flex-start; justify-content: center; padding: 24px; }
  #map { width: 460px; flex: none; }
  #map svg { width: 100%; height: auto; display: block; }
  #feed { min-width: 260px; color: #c2bdaf; padding-top: 8px; }
  #feed div { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  #feed div:first-child { color: #ece7da; margin-bottom: 8px; }
  h1 { font-size: 13px; font-weight: 600; letter-spacing: .08em; text-transform: uppercase; color: #a29e91; margin: 0 0 6px; }
  a { color: #9bbcf5; }
</style></head>
<body><main><div><h1>lot-map · live preview</h1><div id="map"></div></div><div id="feed"></div></main>
<script>
  async function tick() {
    const id = new URLSearchParams(location.search).get('s');
    const r = await fetch('/state' + (id ? '?s=' + encodeURIComponent(id) : ''));
    if (!r.ok) return;
    const { svg, feed } = await r.json();
    document.getElementById('map').innerHTML = svg;
    document.getElementById('feed').innerHTML = '<h1>now</h1>' + feed.map(x => '<div>' + x.replace(/[&<>]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;'}[c])) + '</div>').join('');
  }
  tick();
  setInterval(tick, 1500);
</script></body></html>`

const server = createServer((request, response) => {
  const url = new URL(request.url ?? '/', `http://127.0.0.1:${port}`)
  try {
    if (url.pathname === '/state') {
      const id = url.searchParams.get('s') ?? sessionID ?? latestSession()
      response.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' }).end(JSON.stringify(state(id)))
      return
    }
    response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(page)
  } catch (error) {
    response.writeHead(500, { 'content-type': 'text/plain' }).end(String(error))
  }
})

server.listen(port, '127.0.0.1', () => {
  const address = `http://127.0.0.1:${port}/`
  console.log(`lot-map preview: ${address} (session ${sessionID ?? latestSession()})`)
  if (!args.includes('--no-open')) spawn('cmd', ['/c', 'start', '', address], { detached: true, stdio: 'ignore' }).unref()
})
