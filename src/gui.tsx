// Lot Map for OpenCode Desktop: the same board, drawn as the original's SVG, in a panel beside the chat.
import { Command, MenuItem, Panel, Plugin } from '@opencode/plugin/gui'
import type { MountedSession, PanelTab, SessionPanelMenuItem } from '@opencode/plugin/gui'
import { For, Show, createEffect, createMemo, createSignal, onCleanup } from 'solid-js'

import { boardOf, contextOf, notesOf } from './board'
import type { Message } from './board'
import type { AgentRun } from './types'
import { drawMap } from './lib/draw'
import { setupFrom } from './lib/setup'
import type { Setup } from './lib/setup'
import { feedLines, nowLine, tallyLine, tintOf } from './rows'

/** The panel's tab id; the host keys it as `${plugin}:map`. */
const TAB = 'map'
/** Rows under the map: the line of now, the counts, and the feed, as the original lot-map keeps them. */
const FEED_ROWS = 8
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

const CSS = `
.lot-map { display: flex; flex-direction: column; gap: 6px; height: 100%; overflow: auto; padding: 8px 10px; font: 12px/1.45 ${MONO}; }
.lot-map .map svg { display: block; width: 100%; height: auto; max-width: 460px; margin: 0 auto; }
.lot-map .row { display: flex; gap: 8px; align-items: baseline; }
.lot-map .row .words { flex: 1 1 auto; min-width: 0; white-space: pre; overflow: hidden; text-overflow: ellipsis; }
.lot-map .row .time { flex: 0 0 auto; white-space: pre; opacity: .6; }
.lot-map .muted { opacity: .6; }
`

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
    return percent === undefined ? drawn : { ...drawn, context: percent }
  })
  const notes = createMemo(() => notesOf(board(), agents()))
  const nowRow = createMemo(() => nowLine(board(), props.setup))
  const tally = createMemo(() => tallyLine(board(), props.setup))
  const feed = createMemo(() => feedLines(board(), props.setup, FEED_ROWS))

  // The drawing, remade when the board changes; the browser plays its animations from there.
  const svg = createMemo(() => drawMap(board(), Date.now(), props.setup, notes()))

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
      <style>{CSS}</style>
      <div class="map" ref={el => { host = el }} />
      <div class="row">
        <span class="words">{nowRow().what}</span>
        <span class="time">{nowRow().meter}</span>
      </div>
      <div class="muted">{tally()}</div>
      <Show when={feed().length > 0} fallback={<div class="muted">{props.setup.t.nothingYet}</div>}>
        <For each={feed()}>
          {row => (
            <div class="row" style={{ opacity: row.status === 'ok' ? 0.6 : 1 }}>
              <span class="words" style={{ color: tintOf(row.id, props.setup) }}>{`${row.mark} ${row.station} ${row.text}`}</span>
              <span class="time">{row.took}</span>
            </div>
          )}
        </For>
      </Show>
    </div>
  )
}

export default Plugin.define({
  setup(ctx) {
    const options = (ctx.options ?? {}) as Record<string, unknown>
    const setup = setupFrom({
      ...options,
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
