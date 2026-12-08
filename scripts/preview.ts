// A local preview server for the map: the same board and drawing as the panel, in a browser.
// Usage: tsx scripts/preview.ts [sessionID] [--port 4317]
import { spawn } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { DatabaseSync } from 'node:sqlite'
import { homedir } from 'node:os'
import { join } from 'node:path'

import { boardOf, mcpSummary, notesOf } from '../src/board'
import type { Message } from '../src/board'
import { drawMap } from '../src/lib/draw'
import { foldRows } from '../src/lib/feed'
import { setupFrom } from '../src/lib/setup'
import { goUsageOf } from '../src/lib/usage'
import type { GoUsage } from '../src/lib/usage'

const args = process.argv.slice(2)
const portIndex = args.indexOf('--port')
const port = portIndex >= 0 ? Number(args[portIndex + 1]) : 4317
const sessionID = args.find((arg, i) => !arg.startsWith('--') && i !== portIndex + 1 && i !== portIndex)

const db = new DatabaseSync(join(homedir(), '.local/share/opencode/opencode.db'), { readOnly: true })
const setup = setupFrom({ coreName: 'OPENCODE', theme: 'dark' })

/** The preview reads the very same Go allowance the panel does, from the running local server. */
async function usageOf(): Promise<GoUsage | undefined> {
  try {
    const service = JSON.parse(readFileSync(join(homedir(), '.config/opencode/service.json'), 'utf8')) as { password?: string }
    if (typeof service.password !== 'string') return undefined
    const auth = Buffer.from(`opencode:${service.password}`).toString('base64')
    const url = new URL('/api/experimental/usage/limits', process.env.OPENCODE_USAGE_URL ?? 'http://127.0.0.1:28894')
    url.searchParams.set('location[directory]', homedir())
    const response = await fetch(url, { headers: { authorization: `Basic ${auth}` } })
    if (!response.ok) return undefined
    const body = await response.json() as { data?: unknown }
    return goUsageOf(body.data)
  } catch {
    return undefined
  }
}

function latestSession(): string {
  const row = db.prepare('select id from session_v2 order by time_updated desc limit 1').get() as { id: string } | undefined
  if (row === undefined) throw new Error('no session in the store')
  return row.id
}

async function state(id: string): Promise<{ svg: string; feed: string[]; usage?: GoUsage }> {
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
  const usage = await usageOf()
  return { svg: drawMap(board, Date.now(), setup, notesOf(board), undefined, usage?.rolling), feed: [`MCP: ${mcpSummary(board)}`, ...feed], usage }
}

const page = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>lot-map preview</title>
<style>
  html, body { margin: 0; height: 100%; background: #15161c; color: #ece7da; font: 14px/1.45 ui-monospace, SFMono-Regular, Menlo, monospace; }
  main { display: flex; gap: 28px; align-items: flex-start; justify-content: center; padding: 24px; }
  #map { width: 460px; flex: none; }
  #usage { display: flex; gap: 16px; width: 460px; font-weight: 600; letter-spacing: .04em; }
  #usage .used { color: #e1ac6e; flex: 1 1 0; }
  #usage .remaining { color: #6b7280; flex: 0 0 auto; text-align: center; }
  #usage .forecast { color: #9ba1ab; flex: 1 1 0; text-align: right; }
  #map svg { width: 100%; height: auto; display: block; }
  #feed { min-width: 260px; color: #c2bdaf; padding-top: 8px; }
  #feed div { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  #feed div:first-child { color: #ece7da; margin-bottom: 8px; }
  h1 { font-size: 13px; font-weight: 600; letter-spacing: .08em; text-transform: uppercase; color: #a29e91; margin: 0 0 6px; }
  a { color: #9bbcf5; }
</style></head>
<body><main><div><h1>lot-map · live preview</h1><div id="usage"><span class="used">…</span><span class="remaining">…</span><span class="forecast">…</span></div><div id="map"></div></div><div id="feed"></div></main>
<script>
  async function tick() {
    const id = new URLSearchParams(location.search).get('s');
    const r = await fetch('/state' + (id ? '?s=' + encodeURIComponent(id) : ''));
    if (!r.ok) return;
    const { svg, feed, usage } = await r.json();
    document.getElementById('usage').innerHTML = [
      ['used', usage ? usage.used + '% used' : '…'],
      ['remaining', usage ? usage.days + 'd left' : '…'],
      ['forecast', usage ? usage.forecast + '% forecast' : '…'],
    ].map(([cls, text]) => '<span class="' + cls + '">' + text + '</span>').join('');
    document.getElementById('map').innerHTML = svg;
    document.getElementById('feed').innerHTML = '<h1>now</h1>' + feed.map(x => '<div>' + x.replace(/[&<>]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;'}[c])) + '</div>').join('');
  }
  tick();
  setInterval(tick, 1500);
</script></body></html>`

const server = createServer(async (request, response) => {
  const url = new URL(request.url ?? '/', `http://127.0.0.1:${port}`)
  try {
    if (url.pathname === '/state') {
      const id = url.searchParams.get('s') ?? sessionID ?? latestSession()
      response.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' }).end(JSON.stringify(await state(id)))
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
