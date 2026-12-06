// Lot Map for OpenCode: the session's work as a braille map in a panel beside the chat.
import { Plugin, usePlugin } from '@opencode/plugin/tui'
import type { PanelInput } from '@opencode/plugin/tui/context'
import { ErrorBoundary, For, Show, createEffect, createMemo, createSignal, onCleanup } from 'solid-js'

import { boardOf, mcpNote } from './board'
import type { Message } from './board'
import { brailleSize, paintBraille, runsOf } from './lib/braille'
import { describeNow, foldRows } from './lib/feed'
import { setupFrom } from './lib/setup'
import type { Setup } from './lib/setup'

const PANEL = 'lot-map.map'
/** How often the map moves while a call runs. */
const FRAME_MS = 125
/** Rows the host gives a panel; the braille map draws within them. */
const PANEL_ROWS = 32
const FEED_ROWS = 8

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

  // Load history the first time the panel opens; live changes arrive as events.
  createEffect(() => {
    for (const id of sessions()) void context.data.session.message.sync(id).catch(() => undefined)
  })

  const board = createMemo(() => boardOf(messages(), props.setup))
  const note = createMemo(() => mcpNote(board()))
  const size = createMemo(() => brailleSize(Math.max(20, (props.panel.width || 0) - 4), PANEL_ROWS))
  const lines = createMemo(() => {
    const cells = size()
    if (cells === undefined) return []
    return runsOf(paintBraille(board(), now(), props.setup, cells.columns, cells.rows, note()))
  })
  const feed = createMemo(() => foldRows(board().entries, FEED_ROWS))

  const base = () => context.theme.text.base
  const muted = () => context.theme.text.muted

  return (
    <box flexDirection="column" width="100%" border borderStyle="rounded" borderColor={muted()} title=" lot-map " paddingLeft={1} paddingRight={1}>
      <Show when={lines().length > 0} fallback={<text fg={muted()}>The panel is too narrow for the map. Press f for full screen.</text>}>
        <For each={lines()}>
          {line => (
            <text>
              {line.length === 0 ? ' ' : line.map(run => <span {...{ fg: run.color ?? base() }}>{run.text}</span>)}
            </text>
          )}
        </For>
      </Show>
      <text fg={muted()}>{' '}</text>
      <text fg={base()}>{describeNow(board(), props.setup.t)}</text>
      <For each={feed()}>
        {row => (
          <text>
            <span {...{ fg: base() }}>{props.setup.t.stations[row.entry.station]}</span>
            <span {...{ fg: muted() }}>{`: ${row.entry.label}${row.times > 1 ? ` +${row.times - 1}` : ''}`}</span>
          </text>
        )}
      </For>
    </box>
  )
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

    context.keymap.layer(() => ({
      mode: 'global',
      commands: [
        {
          id: 'lot-map.open',
          title: 'Lot Map',
          group: 'Lot Map',
          palette: true,
          slash: { name: 'lot-map' },
          run: () => {
            context.ui.panel.open(PANEL)
          },
        },
      ],
    }))

    return unregister
  },
})
