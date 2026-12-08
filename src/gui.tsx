// Lot Map for OpenCode Desktop: the same board, drawn as the original's SVG, in a panel beside the chat.
import { Command, MenuItem, Panel, Plugin } from '@opencode/plugin/gui'
import type { MountedSession, PanelTab, SessionPanelMenuItem } from '@opencode/plugin/gui'
import { For, Show, createEffect, createMemo, createSignal, onCleanup } from 'solid-js'

import { boardOf, compactionAtOf, contextOf, notesOf } from './board'
import type { Message } from './board'
import type { AgentRun, StationId } from './types'
import { drawMap } from './lib/draw'
import { STATIONS, setupFrom } from './lib/setup'
import type { Setup } from './lib/setup'
import { feedLines, nowLine, tallyLine, tintOf } from './rows'
import { DARK, LIGHT } from './lib/palette'
import { goUsageOf } from './lib/usage'
import type { GoUsage } from './lib/usage'

/** How often the panel asks the local server for the month's usage. */
const USAGE_REFRESH_MS = 5 * 60_000

/** The server's client has the experimental usage endpoint, which the installed client types omit. */
type UsageClient = {
  experimental?: {
    usage?: {
      limits?: (input: { location: { directory: string } }) => Promise<{ data?: unknown }>
    }
  }
}

/** The panel's tab id; the host keys it as `${plugin}:map`. */
const TAB = 'map'
/** The sessions the map was turned off in, so `keepClosed` keeps it shut when the session is entered again. */
const CLOSED = 'opencode-lot-map:closed'
/** How many of the newest turned-off sessions are kept. */
const CLOSED_LIMIT = 200

function shutList(): string[] {
  try {
    const value: unknown = JSON.parse(window.localStorage.getItem(CLOSED) ?? '[]')
    return Array.isArray(value) ? value.filter((id): id is string => typeof id === 'string') : []
  } catch {
    return []
  }
}

function rememberShut(sessionID: string, shut: boolean): void {
  try {
    const ids = shutList().filter(id => id !== sessionID)
    if (shut) ids.push(sessionID)
    window.localStorage.setItem(CLOSED, JSON.stringify(ids.slice(-CLOSED_LIMIT)))
  } catch {
    // Without storage the map still opens; only `keepClosed` is forgotten.
  }
}

const MONO = 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace'

const cssOf = (setup: Setup): string => {
  const size = setup.textSize === 'caption' ? '10px' : setup.textSize === 'body' ? '14px' : '12px'
  const ground = setup.paneBackground === 'theme' || setup.paneBackground === 'transparent' ? '' : `background: ${setup.paneBackground};`
  const c = { ...(setup.theme === 'light' ? LIGHT : DARK), ...setup.colors }
  return `
.lot-map { display: flex; flex-direction: column; gap: 6px; height: 100%; overflow: auto; padding: 8px 10px; font: ${size}/1.45 ${MONO}; ${ground} }
.lot-map .usage { display: flex; gap: 8px; font-weight: 600; letter-spacing: .04em; }
.lot-map .usage .used { color: ${c.accent}; flex: 1 1 0; }
.lot-map .usage .remaining { color: ${c.dim}; flex: 0 0 auto; text-align: center; }
.lot-map .usage .forecast { color: ${c.ash}; flex: 1 1 0; text-align: right; }
.lot-map .map svg { display: block; width: 100%; height: auto; max-width: 460px; margin: 0 auto; }
.lot-map .row { display: flex; gap: 8px; align-items: baseline; }
.lot-map .row .words { flex: 1 1 auto; min-width: 0; white-space: pre; overflow: hidden; text-overflow: ellipsis; }
.lot-map .row .time { flex: 0 0 auto; white-space: pre; opacity: .6; }
.lot-map .muted { opacity: .6; }
.lot-map .row.clickable { cursor: pointer; }
.lot-map .detail { white-space: pre-wrap; overflow-wrap: anywhere; opacity: .75; }
.lot-map .map [data-station] { cursor: pointer; }
.lot-map .clickable:focus-visible, .lot-map [data-station]:focus-visible { outline: 1px solid currentColor; outline-offset: 2px; }
`
}

/** `fill` asks for as many rows as the panel can scroll through; the map itself keeps its own size. */
const feedRowsOf = (setup: Setup): number => (setup.logRows === 'fill' ? 24 : setup.logRows)

/** Enter and Space do what a click does, so the panel's clickable parts work from the keyboard. */
function activate(event: KeyboardEvent, run: () => void): void {
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault()
    run()
  }
}

/**
 * Starts the drawing's animations at zero. An inline SVG shares the page's timeline, so the `begin` offsets the drawing
 * bakes in would otherwise be long past; reset to zero, they play the moment the board was read and run on from there.
 */
function restart(svg: SVGSVGElement): void {
  try {
    svg.pauseAnimations()
    svg.setCurrentTime(0)
    svg.unpauseAnimations()
  } catch {
    // An engine without SMIL shows a still picture, which is still the right moment.
  }
}

/** The map, the line of now and the rows under it, from the session's own messages. */
function LotMap(props: { session: MountedSession; setup: Setup }) {
  const data = () => props.session.server.data
  const root = () => props.session.id
  const [revision, setRevision] = createSignal(0)
  const [openRow, setOpenRow] = createSignal<string | undefined>()
  const [focus, setFocus] = createSignal<StationId | undefined>()
  const [usage, setUsage] = createSignal<GoUsage>()

  // The month's allowance is the server's own Go account state, not something in the transcript.
  createEffect(() => {
    const location = props.session.location
    if (location === undefined) {
      setUsage(undefined)
      return
    }
    const directory = location.directory
    let cancelled = false
    const load = (): void => {
      const client = props.session.server.client as unknown as UsageClient
      const limits = client.experimental?.usage?.limits
      if (limits === undefined) {
        if (!cancelled) setUsage(undefined)
        return
      }
      void limits({ location: { directory } })
        .then(response => { if (!cancelled) setUsage(goUsageOf(response?.data)) })
        .catch(() => { if (!cancelled) setUsage(undefined) })
    }
    load()
    const timer = setInterval(load, USAGE_REFRESH_MS)
    onCleanup(() => { cancelled = true; clearInterval(timer) })
  })

  const usageText = createMemo(() => {
    const current = usage()
    return current === undefined
      ? { used: '…', days: '…', forecast: '…' }
      : { used: `${current.used}% used`, days: `${current.days}d left`, forecast: `${current.forecast}% forecast` }
  })

  const toggleStation = (target: EventTarget | null): void => {
    if (!(target instanceof Element)) return
    const id = target.closest('[data-station]')?.getAttribute('data-station')
    const station = STATIONS.find(s => s.id === id)?.id
    if (station !== undefined) setFocus(value => (value === station ? undefined : station))
  }

  const stop = data().listen(() => setRevision(value => value + 1))
  onCleanup(stop)

  const sessions = createMemo(() => [...new Set([root(), data().session.root(root()), ...data().session.family(root())])])

  const messages = createMemo(() => {
    revision()
    const out: Message[] = []
    for (const id of sessions()) {
      const agentId = id === root() ? undefined : id
      for (const message of data().session.message.list(id) ?? []) out.push({ ...(message as unknown as Message), ...(agentId === undefined ? {} : { agentId }) })
    }
    return out
  })

  // Child sessions still at work: one running, or one created but not started yet.
  const agents = createMemo(() => {
    revision()
    const out: AgentRun[] = []
    for (const id of data().session.family(root())) {
      if (id === root()) continue
      const running = data().session.status(id) === 'running'
      if (!running && (data().session.message.list(id) ?? []).length > 0) continue
      out.push({ id, label: data().session.get(id)?.title ?? id, running })
    }
    return out
  })

  // Load history the first time the panel opens; live changes arrive as events.
  createEffect(() => {
    for (const id of sessions()) void data().session.message.sync(id).catch(() => undefined)
    void data().location.model.sync(props.session.location).catch(() => undefined)
  })

  // The model the newest answer of the main loop ran on, and the window its context is measured against.
  const modelId = createMemo(() => {
    const all = messages()
    for (let i = all.length - 1; i >= 0; i--) {
      const message = all[i]
      if (message?.type === 'assistant' && message.agentId === undefined && message.model?.id !== undefined) return message.model.id
    }
    return undefined
  })
  const window = createMemo(() => {
    const id = modelId()
    if (id === undefined) return undefined
    const models = data().location.model.list(props.session.location) ?? []
    return models.find(model => model.modelID === id || model.id === id)?.limit.context
  })

  const board = createMemo(() => {
    const drawn = boardOf(messages(), props.setup)
    const percent = contextOf(messages(), window())
    const compacted = compactionAtOf(messages(), window())
    return {
      ...drawn,
      ...(percent === undefined ? {} : { context: percent }),
      ...(compacted === undefined ? {} : { compactedAt: compacted }),
    }
  })
  const notes = createMemo(() => notesOf(board(), agents()))
  const nowRow = createMemo(() => nowLine(board(), props.setup))
  const tally = createMemo(() => tallyLine(board(), props.setup))
  // Clicking a station filters the feed to it; the map and the lines above still show the whole session.
  const feed = createMemo(() => {
    const station = focus()
    const boardNow = board()
    const rows = feedLines(station === undefined ? boardNow : { ...boardNow, entries: boardNow.entries.filter(e => e.station === station) }, props.setup, feedRowsOf(props.setup))
    return rows
  })

  // The drawing, remade when the board changes; the browser plays its animations from there.
  const svg = createMemo(() => drawMap(board(), Date.now(), props.setup, notes(), focus(), usage()?.rolling))

  let host: HTMLDivElement | undefined
  createEffect(() => {
    const source = svg()
    if (host === undefined) return
    host.innerHTML = source
    const drawing = host.querySelector('svg')
    if (drawing instanceof SVGSVGElement) restart(drawing)
  })

  return (
    <div class="lot-map" aria-label={props.setup.t.title}>
      <style>{cssOf(props.setup)}</style>
      <div class="usage">
        <span class="used">{usageText().used}</span>
        <span class="remaining">{usageText().days}</span>
        <span class="forecast">{usageText().forecast}</span>
      </div>
      <div
        class="map"
        ref={el => { host = el }}
        onClick={event => toggleStation(event.target)}
        onKeyDown={event => activate(event, () => toggleStation(event.target))}
      />
      <Show when={focus() !== undefined}>
        <div
          class="row clickable muted"
          role="button"
          tabindex="0"
          onClick={() => setFocus(undefined)}
          onKeyDown={event => activate(event, () => setFocus(undefined))}
        >
          <span class="words">{props.setup.t.stations[focus()!]}</span>
          <span class="time">✕</span>
        </div>
      </Show>
      <div class="row">
        <span class="words">{nowRow().what}</span>
        <span class="time">{nowRow().meter}</span>
      </div>
      <div class="muted">{tally()}</div>
      <Show when={feed().length > 0} fallback={<div class="muted">{props.setup.t.nothingYet}</div>}>
        <For each={feed()}>
          {row => (
            <>
              <div
                class="row clickable"
                role="button"
                tabindex="0"
                style={{ opacity: row.status === 'ok' ? 0.6 : 1 }}
                onClick={() => setOpenRow(id => (id === row.entryId ? undefined : row.entryId))}
                onKeyDown={event => activate(event, () => setOpenRow(id => (id === row.entryId ? undefined : row.entryId)))}
              >
                <span class="words" style={{ color: tintOf(row.id, props.setup) }}>{`${openRow() === row.entryId ? '▾' : '▸'} ${row.mark} ${row.station} ${row.text}`}</span>
                <span class="time">{row.took}</span>
              </div>
              <Show when={openRow() === row.entryId}>
                <div class="detail">{row.text}</div>
              </Show>
            </>
          )}
        </For>
      </Show>
    </div>
  )
}

export default Plugin.define({
  setup(ctx) {
    const options = (ctx.options ?? {}) as Record<string, unknown>
    // An explicit motion choice wins; otherwise the OS setting decides how much the map moves.
    const osReduced = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true
    const setup = setupFrom({
      ...options,
      ...(osReduced && options.motion === undefined ? { motion: 'reduced' } : {}),
      coreName: typeof options.coreName === 'string' && options.coreName !== '' ? options.coreName : 'OPENCODE',
      terminalView: 'braille',
    })
    const key = `${ctx.id}:${TAB}`

    // The map opens by itself when a session is entered, unless `openAtStart` is off or `keepClosed` remembers it shut.
    let entered: string | undefined
    createEffect(() => {
      const session = ctx.sessions.current()
      if (session === undefined) {
        entered = undefined
        return
      }
      if (session.id === entered) return
      entered = session.id
      if (!setup.openAtStart) return
      if (setup.keepClosed && shutList().includes(session.id)) return
      ctx.layout.open(key, session)
    })

    // A tab the person closed by hand is remembered for `keepClosed`; the effect above opens only when a session is entered.
    let openedFor: string | undefined
    createEffect(() => {
      const session = ctx.sessions.current()
      if (session === undefined) return
      if (ctx.layout.state(key, session) !== 'closed') {
        openedFor = session.id
        return
      }
      if (openedFor !== session.id) return
      openedFor = undefined
      if (setup.keepClosed) rememberShut(session.id, true)
    })

    const open = (): void => {
      const session = ctx.sessions.current()
      if (session === undefined) return
      rememberShut(session.id, false)
      ctx.layout.open(key, session)
    }
    const tab: PanelTab = { id: TAB, title: setup.t.title, closable: 'hover' }

    ctx.add(Panel, {
      id: TAB,
      region: 'side',
      width: 360,
      list: input => (input.open.includes(TAB) ? [tab] : []),
      render: props => <LotMap session={props.session} setup={setup} />,
    })

    ctx.add(MenuItem, (): SessionPanelMenuItem => {
      const session = ctx.sessions.current()
      return {
        menu: 'session.panel',
        id: 'open',
        title: setup.t.title,
        description: setup.t.command,
        opened: session !== undefined && ctx.layout.state(key, session) !== 'closed',
        run: open,
      }
    })

    ctx.add(Command, () => ({
      id: 'open',
      title: setup.t.title,
      description: setup.t.command,
      group: setup.t.title,
      slash: { name: 'lot-map' },
      run: open,
    }))
  },
})
