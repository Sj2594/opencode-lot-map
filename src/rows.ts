// The lines under the map, as the original lot-map draws them: the line of now with its meter, the counts, and the
// feed rows with their mark and their time at the right. Nothing here touches the engine.
import type { Board, StationId } from './types'
import { formatMs } from './lib/classify'
import { foldRows, nowParts } from './lib/feed'
import { DARK, LIGHT } from './lib/palette'
import { STATIONS } from './lib/setup'
import type { Setup } from './lib/setup'

/** A row of the feed: the mark, the station's name, the words, and the time kept at the right. */
export type FeedLine = {
  /** The entry the row came from, for a panel that lets the person open it whole. */
  entryId: string
  mark: string
  id: StationId
  station: string
  text: string
  took: string
  status: 'run' | 'ok' | 'err' | 'block'
  /** A row of one moment, which took no time: its time is a dash. */
  isMoment: boolean
  /** A shell call whose write is unmistakable, marked with `✎`. */
  write?: boolean
}

/** The colour a station's name and rows take: its own, so the map and the feed read as one. */
export function tintOf(id: StationId, setup: Setup): string | undefined {
  const c = { ...(setup.theme === 'light' ? LIGHT : DARK), ...setup.colors }
  if (id === 'model') return c.accent
  if (id === 'memory') return c.mem
  if (id === 'files') return c.file
  if (id === 'agents') return c.agent
  if (id === 'skills') return c.skill
  return undefined
}

/** What runs now, and the figures kept at the right: how full the context is, and the model. */
export function nowLine(board: Board, setup: Setup): { what: string; meter: string } {
  return nowParts(board, setup.t)
}

/** The counts of the session, one station after another: `You 1 · Model 7 · Files 6`. */
export function tallyLine(board: Board, setup: Setup): string {
  const parts = STATIONS.filter(s => (board.counts[s.id] ?? 0) > 0).map(s => `${setup.t.stations[s.id]} ${board.counts[s.id]}`)
  return parts.length === 0 ? setup.t.noCounts : parts.join(' · ')
}

/** The feed's station column, wide enough for the longest station name of the language. */
export function stationColumn(setup: Setup): number {
  return Math.max(8, ...Object.values(setup.t.stations).map(name => name.length))
}

/** The newest rows under the map: `● Model   haiku 5.5 · step 2 · subagent   running`. */
export function feedLines(board: Board, setup: Setup, max: number): FeedLine[] {
  const column = stationColumn(setup)
  return foldRows(board.entries, max).map(row => {
    const entry = row.entry
    const isSwitch = entry.mark === 'switch'
    const isDone = entry.mark === 'done'
    const isAbort = entry.mark === 'abort'
    const mark = isSwitch ? '◆' : isAbort ? '✕' : isDone ? '✓' : entry.status === 'run' ? '●' : entry.status === 'ok' ? '·' : '✕'
    const suffix = isDone ? ` · ${setup.t.answerReady}` : isAbort ? ` · ${setup.t.turnAborted}` : ''
    const took = entry.endedAt === undefined ? setup.t.running : row.tookMs > 0 ? formatMs(row.tookMs, setup.t) : '—'
    return {
      entryId: entry.id,
      mark,
      id: entry.station,
      station: setup.t.stations[entry.station].padEnd(column),
      text: `${entry.write === true ? '✎ ' : ''}${entry.label}${row.times > 1 ? `  +${row.times - 1}` : ''}${suffix}`,
      took,
      status: entry.status,
      isMoment: took === '—',
      ...(entry.write === true ? { write: true } : {}),
    }
  })
}
