// The board, derived from OpenCode's messages: what the map draws and the rows under it.
// Nothing here writes state; the message store is the source of truth.
import type { AgentRun, Board, BoardNote, Entry, StationId } from './types'
import { classifyTool } from './classify'
import type { Setup } from './lib/setup'
import { shortModel } from './lib/label'

/** A message from OpenCode's store, narrowed to what the map reads. */
export type Message = {
  id: string
  type: string
  time?: { created?: number }
  model?: { id?: string; providerID?: string }
  /** What the answer took, as OpenCode reports it: the figures the map reads to fill the core. */
  tokens?: { input?: number; output?: number; reasoning?: number; cache?: { read?: number; write?: number } }
  finish?: string
  text?: string
  content?: Part[]
  /** The subagent whose loop made the call; absent for the main loop. */
  agentId?: string
}

type Part = {
  type?: string
  id?: string
  name?: string
  time?: { created?: number; ran?: number; completed?: number }
  state?: { status?: string; input?: Record<string, unknown> }
}

const RUNNING = new Set(['streaming', 'running', 'pending'])
const FAILED = new Set(['error', 'failed'])

const statusOf = (status: string | undefined): Entry['status'] => {
  if (status === undefined) return 'ok'
  if (RUNNING.has(status)) return 'run'
  return FAILED.has(status) ? 'err' : 'ok'
}

const when = (value: number | undefined, fallback: number): number => (typeof value === 'number' ? value : fallback)

/** The board as the messages show it. `now` is not read here; the drawing reads it. */
export function boardOf(messages: readonly Message[], setup: Setup): Board {
  const entries: Entry[] = []
  const counts: Partial<Record<StationId, number>> = {}
  const faults: Partial<Record<StationId, number>> = {}
  const agents = new Set<string>()
  let model: string | undefined
  let switchedAt: number | undefined
  let step = 0

  const add = (entry: Entry): void => {
    entries.push(entry)
    counts[entry.station] = (counts[entry.station] ?? 0) + 1
    if (entry.status === 'err' || entry.status === 'block') faults[entry.station] = (faults[entry.station] ?? 0) + 1
    if (entry.agentId !== undefined && entry.status === 'run') agents.add(entry.agentId)
  }

  for (const message of messages) {
    const createdAt = when(message.time?.created, 0)
    const agentId = message.agentId
    if (message.type === 'user') {
      if (agentId !== undefined) continue
      add({ id: `you:${message.id}`, station: 'you', label: setup.t.newMessage, from: 'inbound', startedAt: createdAt, endedAt: createdAt, status: 'ok' })
      continue
    }
    if (message.type !== 'assistant') continue

    const id = message.model?.id
    const name = shortModel(id ?? 'model')
    const isSwitch = agentId === undefined && model !== undefined && id !== model
    if (isSwitch) switchedAt = createdAt
    if (agentId === undefined) model = id
    const index = agentId === undefined ? ++step : undefined
    const finish = message.finish
    const mark: Entry['mark'] = isSwitch ? 'switch' : finish === 'abort' || finish === 'cancel' ? 'abort' : finish === 'stop' ? 'done' : undefined
    add({
      id: `model:${message.id}`,
      station: 'model',
      label: `${name} · ${setup.t.step(index ?? 1)}${agentId === undefined ? '' : ` · ${setup.t.subagent}`}`,
      from: agentId === undefined ? 'core' : 'agents',
      startedAt: createdAt,
      endedAt: finish === undefined ? undefined : createdAt,
      status: finish === 'error' ? 'err' : finish === undefined ? 'run' : 'ok',
      ...(agentId !== undefined ? { agentId } : {}),
      ...(mark === undefined ? {} : { mark }),
    })

    let partIndex = 0
    for (const part of message.content ?? []) {
      if (part.type !== 'tool' || part.name === undefined) continue
      const input = part.state?.input ?? {}
      const seen = classifyTool(part.name, input, setup)
      const startedAt = when(part.time?.created, createdAt)
      const endedAt = part.time?.completed ?? part.time?.ran
      const status = statusOf(part.state?.status)
      // A call that is queued but not started yet: listed, but not lit, until it runs.
      const waiting = part.state?.status === 'queued'
      add({
        id: `tool:${message.id}:${part.id ?? partIndex++}`,
        station: seen.station,
        label: seen.label,
        from: agentId === undefined ? 'core' : 'agents',
        startedAt,
        endedAt: status === 'run' ? undefined : when(endedAt, startedAt),
        status,
        ...(agentId !== undefined ? { agentId } : {}),
        ...(seen.server !== undefined ? { server: seen.server } : {}),
        ...(seen.write === true ? { write: true } : {}),
        ...(waiting ? { waiting: true } : {}),
      })
    }
  }

  entries.sort((a, b) => a.startedAt - b.startedAt)
  return {
    entries,
    counts,
    faults,
    agents: [...agents],
    ...(model !== undefined ? { model } : {}),
    ...(switchedAt === undefined ? {} : { switchedAt }),
    ...(step > 0 ? { step } : {}),
  }
}

/**
 * How full the context window is, 0 to 100, from the newest answer of the main loop: what it read and what it wrote.
 * Nothing without a window to measure against.
 */
export function contextOf(messages: readonly Message[], window: number | undefined): number | undefined {
  if (window === undefined || window <= 0) return undefined
  for (let i = messages.length - 1; i >= 0; i--) {
    const message = messages[i]
    if (message?.type !== 'assistant' || message.agentId !== undefined || message.tokens === undefined) continue
    const { input, output, cache } = message.tokens
    const used = (input ?? 0) + (output ?? 0) + (cache?.read ?? 0) + (cache?.write ?? 0)
    return used > 0 ? Math.min(100, Math.round((used / window) * 100)) : undefined
  }
  return undefined
}

/**
 * When the main loop's context last shrank sharply, which is what a compaction looks like in its token figures.
 * Only a drop on the same model counts: a change of model can carry a different window and a smaller number.
 */
export function compactionAtOf(messages: readonly Message[], window: number | undefined): number | undefined {
  if (window === undefined || window <= 0) return undefined
  let previous: { model: string | undefined; used: number } | undefined
  let found: number | undefined
  for (const message of messages) {
    if (message.type !== 'assistant' || message.agentId !== undefined || message.tokens === undefined) continue
    const { input, output, cache } = message.tokens
    const used = (input ?? 0) + (output ?? 0) + (cache?.read ?? 0) + (cache?.write ?? 0)
    const model = message.model?.id
    if (previous !== undefined && used > 0 && model === previous.model && previous.used >= window * 0.25 && used * 100 < previous.used * 60) {
      found = when(message.time?.created, 0)
    }
    if (used > 0) previous = { model, used }
  }
  return found
}

/** Which MCP server is being used: the one running, else the servers seen so far, newest count first. */
export function mcpSummary(board: Board): string {
  const calls = board.entries.filter(entry => entry.server !== undefined)
  if (calls.length === 0) return 'none'
  const running = calls.filter(entry => entry.status === 'run').pop()
  if (running !== undefined) return `${running.server}: ${running.label.replace(/^.*?:\s*/, '')}`
  const counts = new Map<string, number>()
  for (const entry of calls) counts.set(entry.server!, (counts.get(entry.server!) ?? 0) + 1)
  return [...counts]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([server, n]) => (n > 1 ? `${server} ×${n}` : server))
    .join(' · ')
}

/** What each station writes beside its count: the name of its running call, else the last one seen. */
export function notesOf(board: Board, agents: readonly AgentRun[] = []): BoardNote[] {
  const running = new Map<StationId, Entry>()
  const last = new Map<StationId, Entry>()
  for (const entry of board.entries) {
    last.set(entry.station, entry)
    if (entry.status === 'run') running.set(entry.station, entry)
  }
  const notes: BoardNote[] = []
  for (const [station, entry] of last) {
    // The child sessions at work, each named by its task: running ones hot, waiting ones dim.
    if (station === 'agents' && agents.length > 0) {
      const parts = agents.map(a => ({ text: a.label, hot: a.running }))
      notes.push({ station, text: parts.map(part => part.text).join(', '), parts })
      continue
    }
    // Several agents can run at once: list their full tasks, hot while running and dim while waiting.
    if (station === 'agents') {
      const active = board.entries.filter(e => e.station === 'agents' && (e.status === 'run' || e.waiting === true))
      const source = active.length > 0 ? active : [entry]
      const parts = source.map(e => ({ text: e.label, hot: e.status === 'run' && e.waiting !== true }))
      if (parts.length > 0) {
        notes.push({ station, text: parts.map(part => part.text).join(', '), parts })
        continue
      }
    }
    // The MCP server is the name worth carrying; the feed row names the tool too.
    const shown = running.get(station) ?? entry
    // The model's name already stands in the core, so its note keeps only the step and whether a subagent ran it.
    const at = station === 'model' ? shown.label.indexOf(' · ') : -1
    const text = shown.server ?? (at >= 0 ? shown.label.slice(at + 3) : shown.label)
    notes.push(shown.server === undefined ? { station, text } : { station, text, server: shown.server })
  }
  return notes
}
