export type StationId =
  | 'you' | 'model' | 'memory' | 'files' | 'shell'
  | 'web' | 'browser' | 'agents' | 'skills'

export type Status = 'run' | 'ok' | 'err' | 'block'

/** What a station writes beside its count: the MCP server at work, else the name of its running or last call. */
export type BoardNote = {
  station: StationId
  text: string
  /** A list of names on one station, each hot while its call runs and dim while it waits. */
  parts?: readonly { text: string; hot: boolean }[]
  /** The MCP server the call belongs to, when it is known: the note is drawn in the MCP colour. */
  server?: string
}

/** A child session at work: its task, and whether it has started. */
export type AgentRun = {
  id: string
  label: string
  running: boolean
}

/** One action on the map. Labels carry names and record numbers, never the text of a memory. */
export type Entry = {
  id: string
  station: StationId
  label: string
  /** Where the pulse starts: the core, the agents station, or the station itself (a signal coming in). */
  from: 'core' | 'agents' | 'inbound'
  startedAt: number
  endedAt?: number
  status: Status
  /** The subagent whose loop made the call; absent for the main loop. */
  agentId?: string
  /** The background task the call started; the row stays open until that task reports back. */
  task?: string
  /** The MCP server the call belongs to, when it is known. */
  server?: string
  /** A shell call whose write is unmistakable, so the feed can mark it. */
  write?: boolean
  /** A call that is queued but not started yet: listed, but not lit, on the map. */
  waiting?: boolean
  /** A moment the map marks: the model changed, the answer is ready, or the turn was interrupted. */
  mark?: 'switch' | 'done' | 'abort'
  /** With `contextCost`: about how many tokens the context grew by with this call's answer. A number, never content. */
  tokens?: number
  /** The growth was one step's, shared evenly with the other calls of that step: shown with `~`. */
  shared?: boolean
}

export type Board = {
  entries: Entry[]
  counts: Partial<Record<StationId, number>>
  model?: string
  step?: number
  /** How many of the memory station's count a hook brought unasked. */
  pushed?: number
  /** Errors and refusals per station since the person's last message. */
  faults?: Partial<Record<StationId, number>>
  /** Subagents whose loops are still going. */
  agents?: string[]
  /** How full the context window is, 0 to 100. */
  context?: number
  /** With `contextCost`: about how many tokens each station's calls added to the context this session. */
  spent?: Partial<Record<StationId, number>>
  /** When the model last changed. */
  switchedAt?: number
  /** When the context last shrank sharply, the sign of a compaction. */
  compactedAt?: number
  /** The row of the feed the person opened to read whole: its entry's id. */
  open?: string
  /** The editor's pane folded to its line of now; kept between sessions as well. */
  minimized?: boolean
  /** How wide the editor draws the map, in CSS pixels; absent, as wide as the pane. Kept between sessions as well. */
  zoom?: number
}
