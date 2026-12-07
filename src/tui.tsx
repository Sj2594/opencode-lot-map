/** @jsxImportSource @opentui/solid */
// Lot Map for OpenCode: the session's work as a braille map in a panel beside the chat.
import { Plugin, usePlugin } from '@opencode/plugin/tui'
import type { Context, PanelInput } from '@opencode/plugin/tui/context'
import { ErrorBoundary, For, Show, createEffect, createMemo, createSignal, onCleanup } from 'solid-js'

import { boardOf, compactionAtOf, contextOf, notesOf } from './board'
import type { Message } from './board'
import type { AgentRun } from './types'
import { brailleSize, paintBraille, runsOf } from './lib/braille'
import { setupFrom } from './lib/setup'
import type { Setup } from './lib/setup'
import { feedLines, nowLine, tallyLine, tintOf } from './rows'

const PANEL = 'lot-map.map'
/** How often the map moves while a call runs. */
const FRAME_MS = 125
/** Rows the host gives a panel; the braille map draws within them. */
const PANEL_ROWS = 32
/** Rows under the map: the line of now, the counts, and the feed, as the original lot-map keeps them. */
const FEED_ROWS = 6

function MapPanel(props: { panel: PanelInput; setup: Setup }) {
  const context = usePlugin()
  const [now, setNow] = createSignal(Date.now())
  const [revision, setRevision] = createSignal(0)

  const timer = setInterval(() => setNow(Date.now()), FRAME_MS)
  const stop = context.data.listen(() => setRevision(value => value + 1))
  onCleanup(() => {
    clearInterval(timer)
    stop()
  })

  context.keymap.layer(() => ({
    commands: [{ id: 'lot-map.fullscreen', title: 'Lot Map: full screen', bind: 'f', run: () => props.panel.toggleFullscreen() }],
  }))

  const sessionID = () => props.panel.sessionID
  const sessions = createMemo(() => {
    const root = sessionID()
    return [...new Set([root, context.data.session.root(root), ...context.data.session.family(root)])]
  })

  const messages = createMemo(() => {
    revision()
    const root = sessionID()
    const out: Message[] = []
    for (const id of sessions()) {
      const agentId = id === root ? undefined : id
      for (const message of context.data.session.message.list(id) ?? []) out.push({ ...(message as unknown as Message), ...(agentId === undefined ? {} : { agentId }) })
    }
    return out
  })

  // Child sessions still at work: one running, or one created but not started yet.
  const agents = createMemo(() => {
    revision()
    const out: AgentRun[] = []
    for (const id of context.data.session.family(sessionID())) {
      if (id === sessionID()) continue
      const running = context.data.session.status(id) === 'running'
      if (!running && (context.data.session.message.list(id) ?? []).length > 0) continue
      out.push({ id, label: context.data.session.get(id)?.title ?? id, running })
    }
    return out
  })

  // Load history the first time the panel opens; live changes arrive as events.
  createEffect(() => {
    for (const id of sessions()) void context.data.session.message.sync(id).catch(() => undefined)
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
  createEffect(() => {
    void context.data.location.model.sync(context.location ?? context.data.location.default()).catch(() => undefined)
  })
  const window = createMemo(() => {
    const id = modelId()
    if (id === undefined) return undefined
    const models = context.data.location.model.list(context.location ?? context.data.location.default()) ?? []
    return models.find(model => model.modelID === id || model.id === id)?.limit.context
  })
  /** The room a row has inside the panel's padding. */
  const rowWidth = (): number => Math.max(0, (props.panel.width || 0) - 2)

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
  const size = createMemo(() => brailleSize(Math.max(20, (props.panel.width || 0) - 2), PANEL_ROWS))
  const lines = createMemo(() => {
    const cells = size()
    if (cells === undefined) return []
    return runsOf(paintBraille(board(), now(), props.setup, cells.columns, cells.rows, notes()))
  })
  const feed = createMemo(() => feedLines(board(), props.setup, FEED_ROWS))
  const nowRow = createMemo(() => nowLine(board(), props.setup))
  const tally = createMemo(() => tallyLine(board(), props.setup))
  /** The blank between a row's words and its time, so the times line up at the right. */
  const between = (left: string, right: string): string => ' '.repeat(Math.max(1, rowWidth() - left.length - right.length))
  /** The words cut at the panel's edge, so a long one neither wraps nor pushes the time about. */
  const fit = (left: string, right: string): string => {
    const room = Math.max(0, rowWidth() - right.length - 1)
    return left.length <= room ? left : `${left.slice(0, Math.max(0, room - 1))}…`
  }

  const base = () => context.theme.text.base
  const muted = () => context.theme.text.muted

  return (
    <box flexDirection="column" width="100%" paddingLeft={1} paddingRight={1}>
      <Show when={lines().length > 0} fallback={<text fg={muted()}>The panel is too narrow for the map. Press f for full screen.</text>}>
        <For each={lines()}>
          {line => (
            <text>
              {line.length === 0 ? ' ' : line.map(run => <span {...{ fg: run.color ?? base() }}>{run.text}</span>)}
            </text>
          )}
        </For>
      </Show>
      <text>
        <span {...{ fg: base() }}>{fit(nowRow().what, nowRow().meter)}</span>
        <span {...{ fg: muted() }}>{`${between(fit(nowRow().what, nowRow().meter), nowRow().meter)}${nowRow().meter}`}</span>
      </text>
      <text fg={muted()}>{tally()}</text>
      <Show when={feed().length > 0} fallback={<text fg={muted()}>{props.setup.t.nothingYet}</text>}>
        <For each={feed()}>
          {row => {
            const left = fit(` ${row.station} ${row.text}`, row.took)
            return (
              <text>
                <span {...{ fg: row.status === 'ok' ? muted() : base() }}>{row.mark}</span>
                <span {...{ fg: tintOf(row.id, props.setup) ?? (row.status === 'ok' ? muted() : base()) }}>{left}</span>
                <span {...{ fg: muted() }}>{`${between(`${row.mark}${left}`, row.took)}${row.took}`}</span>
              </text>
            )
          }}
        </For>
      </Show>
    </box>
  )
}

/** The sessions the map was turned off in, so `keepClosed` can keep it shut when the session is entered again. */
const CLOSED = 'lot-map.closed'
/** How many of the newest turned-off sessions are kept. */
const CLOSED_LIMIT = 200

/**
 * Shows the map when a session is entered, so it is there without `/lot-map`. `openAtStart` off keeps it for the
 * command. With `keepClosed` on, a session the person closed it in stays shut until the command opens it again.
 */
function AutoOpen(props: { context: Context; setup: Setup; shut: () => readonly string[]; remember: (sessionID: string, shut: boolean) => void }) {
  let entered: string | undefined
  let shown: string | undefined

  createEffect(() => {
    const route = props.context.ui.router.current()
    const panel = props.context.ui.panel.current()
    const session = route.type === 'session' ? route.sessionID : undefined

    if (session !== undefined && panel?.name === PANEL && panel.sessionID === session) shown = session

    // It was open here and is now closed: the close mark, for `keepClosed` to remember.
    if (session !== undefined && session === entered && shown === session && panel === undefined) {
      shown = undefined
      props.remember(session, true)
    }

    if (session === entered) return
    entered = session
    shown = undefined
    if (session === undefined || !props.setup.openAtStart) return
    if (props.setup.keepClosed && props.shut().includes(session)) return
    if (props.context.ui.panel.open(PANEL)) shown = session
  })

  return null
}

export default Plugin.define({
  id: 'lot-map',
  setup(context) {
    const options = (context.options ?? {}) as Record<string, unknown>
    const setup = setupFrom({
      ...options,
      coreName: typeof options.coreName === 'string' && options.coreName !== '' ? options.coreName : 'OPENCODE',
      terminalView: 'braille',
    })
    const [closed, setClosed] = context.storage.store(CLOSED, { initial: { sessions: [] as string[] } })
    const remember = (sessionID: string, shut: boolean): void => {
      if (closed.sessions.includes(sessionID) === shut) return
      void setClosed(draft => {
        if (shut) {
          draft.sessions.push(sessionID)
          if (draft.sessions.length > CLOSED_LIMIT) draft.sessions.splice(0, draft.sessions.length - CLOSED_LIMIT)
          return
        }
        const at = draft.sessions.indexOf(sessionID)
        if (at >= 0) draft.sessions.splice(at, 1)
      })
    }

    const unregister = context.ui.slot({
      append: 'session.panel',
      render: panel => (
        <Show when={panel.name === PANEL}>
          <ErrorBoundary fallback={<text fg={context.theme.text.muted}>lot-map: the map could not be drawn.</text>}>
            <MapPanel panel={panel} setup={setup} />
          </ErrorBoundary>
        </Show>
      ),
    })
    const unregisterAuto = context.ui.slot({
      append: 'app',
      render: () => <AutoOpen context={context} setup={setup} shut={() => closed.sessions} remember={remember} />,
    })

    context.keymap.layer(() => ({
      mode: 'global',
      commands: [
        {
          id: 'lot-map.open',
          title: setup.t.title,
          description: setup.t.command,
          group: setup.t.title,
          bind: 'alt+m',
          palette: true,
          slash: { name: 'lot-map' },
          run: () => {
            const route = context.ui.router.current()
            if (route.type !== 'session') return
            const panel = context.ui.panel.current()
            if (panel?.name === PANEL && panel.sessionID === route.sessionID) {
              context.ui.panel.close()
              return
            }
            remember(route.sessionID, false)
            context.ui.panel.open(PANEL)
          },
        },
      ],
    }))

    return () => {
      unregister()
      unregisterAuto()
    }
  },
})
